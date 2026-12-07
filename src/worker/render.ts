import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { ExportSettingsSchema, TimelineSchema } from "@/lib/domain/timeline";
import { buildRenderGraph, type ProbedAsset } from "./ffmpeg/graph";
import { probe, run, validateExport } from "./ffmpeg/probe";
import { downloadTo, uploadFile, type WorkerContext } from "./context";
import { backoffMs } from "./generation";

export interface RenderJobRow {
  id: string; workspace_id: string; project_id: string; settings: unknown; timeline_snapshot: unknown;
  attempts: number; max_attempts: number; created_by: string | null;
}

async function setStage(ctx: WorkerContext, id: string, stage: string) {
  await ctx.db.from("render_jobs").update({ stage }).eq("id", id);
}

export function collectAssetIds(timeline: ReturnType<typeof TimelineSchema.parse>): string[] {
  const ids = new Set<string>();
  for (const t of timeline.tracks) for (const c of t.clips) if ("assetId" in c) ids.add(c.assetId);
  return [...ids];
}

export async function processRenderJob(ctx: WorkerContext, job: RenderJobRow): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "render-"));
  try {
    const settings = ExportSettingsSchema.parse(job.settings);
    const timeline = TimelineSchema.parse(job.timeline_snapshot);

    const { data: project } = await ctx.db.from("projects").select("brand_kit_id").eq("id", job.project_id).single();
    let watermarkAssetId: string | null = null;
    let watermark: { position: "top-left" | "top-right" | "bottom-left" | "bottom-right"; opacity: number } | null = null;
    if (settings.watermark && project?.brand_kit_id) {
      const { data: kit } = await ctx.db.from("brand_kits").select("icon_asset_id, primary_logo_asset_id, watermark").eq("id", project.brand_kit_id).single();
      watermarkAssetId = kit?.icon_asset_id ?? kit?.primary_logo_asset_id ?? null;
      const w = kit?.watermark as { position?: string; opacity?: number } | null;
      if (w && ["top-left", "top-right", "bottom-left", "bottom-right"].includes(w.position ?? "")) {
        watermark = { position: w.position as "top-left", opacity: Math.min(1, Math.max(0.1, Number(w.opacity ?? 0.6))) };
      }
    }

    const ids = collectAssetIds(timeline);
    if (watermarkAssetId) ids.push(watermarkAssetId);
    const { data: rows, error } = await ctx.db.from("media_assets").select("id, workspace_id, kind, storage_path").in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
    if (error) throw new Error(error.message);
    const assets: Record<string, ProbedAsset> = {};
    await setStage(ctx, job.id, `Fetching ${ids.length} assets`);
    for (const id of ids) {
      const row = rows?.find((r) => r.id === id);
      // tenant isolation: a timeline can only reference its own workspace's media
      if (!row || row.workspace_id !== job.workspace_id) throw new Error(`Asset ${id} is not available to this project`);
      const local = join(dir, `${id}`);
      await downloadTo(ctx.db, row.storage_path, local);
      const p = await probe(local);
      assets[id] = {
        path: local, kind: row.kind === "logo" ? "logo" : row.kind as ProbedAsset["kind"], hasAudio: Boolean(p.audio),
        durationMs: p.durationMs, width: p.video?.width ?? null, height: p.video?.height ?? null, fps: p.video?.fps ?? null,
      };
    }

    const out = join(dir, "export.mp4");
    // Copy the font under a plain name: system fonts such as "Arial Bold.ttf" contain spaces that drawtext refuses.
    const fontFile = join(dir, `font${extname(ctx.fontFile).toLowerCase() || ".ttf"}`);
    await copyFile(ctx.fontFile, fontFile);
    const graph = buildRenderGraph({ timeline, settings, assets, fontFile, workDir: dir, outPath: out, watermarkAssetId, watermark });
    for (const f of graph.textFiles) await writeFile(f.path, f.content, "utf8");

    await setStage(ctx, job.id, "Rendering with FFmpeg");
    const started = Date.now();
    await run("ffmpeg", graph.args, { timeoutMs: 30 * 60_000 });

    await setStage(ctx, job.id, "Validating output");
    const validation = await validateExport(out, { durationMs: graph.durationMs, width: graph.width, height: graph.height, fps: settings.fps });
    if (!validation.ok) {
      const failed = validation.checks.filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail}`).join("; ");
      throw new Error(`Output validation failed: ${failed}`);
    }

    await setStage(ctx, job.id, "Uploading");
    const storagePath = `${job.workspace_id}/exports/${job.project_id}/${job.id}.mp4`;
    const size = await uploadFile(ctx.db, storagePath, out, "video/mp4");
    const { data: asset, error: aErr } = await ctx.db.from("media_assets").upsert({
      workspace_id: job.workspace_id, project_id: job.project_id, kind: "video", origin: "render", storage_path: storagePath,
      mime_type: "video/mp4", size_bytes: size, width: graph.width, height: graph.height, duration_ms: validation.probe.durationMs,
      fps: settings.fps, has_audio: true, rights_confirmed: true, created_by: job.created_by,
      generation_metadata: { render_job: job.id, notes: graph.notes },
    }, { onConflict: "storage_path" }).select("id").single();
    if (aErr || !asset) throw new Error(`media_assets: ${aErr?.message}`);

    const { error: eErr } = await ctx.db.from("exports").upsert({
      workspace_id: job.workspace_id, project_id: job.project_id, render_job_id: job.id, asset_id: asset.id, format: settings.format,
      width: graph.width, height: graph.height, fps: settings.fps, duration_ms: validation.probe.durationMs ?? graph.durationMs,
      validation: { checks: validation.checks, notes: graph.notes, render_seconds: Math.round((Date.now() - started) / 1000) },
    }, { onConflict: "render_job_id" });
    if (eErr) throw new Error(`exports: ${eErr.message}`);

    await ctx.db.from("render_jobs").update({ status: "completed", stage: "Completed", completed_at: new Date().toISOString(), locked_by: null, locked_until: null, error_message: null }).eq("id", job.id);
    await ctx.db.from("usage_logs").insert({ workspace_id: job.workspace_id, project_id: job.project_id, service: "ffmpeg", operation: "render",
      quantity: graph.durationMs / 1000, unit: "second", cost_micros: 0, metadata: { render_job: job.id, settings } });
    ctx.log("info", "render completed", { job: job.id, durationMs: graph.durationMs });
  } catch (e) {
    const msg = (e as Error).message.slice(0, 2000);
    const retry = job.attempts < job.max_attempts && !/validation failed|not available|no video or image/i.test(msg);
    await ctx.db.from("render_jobs").update(retry
      ? { status: "queued", stage: "Retrying after error", error_message: msg, next_run_at: new Date(Date.now() + backoffMs(job.attempts, 10_000)).toISOString(), locked_by: null, locked_until: null }
      : { status: "failed", stage: "Failed", error_message: msg, completed_at: new Date().toISOString(), locked_by: null, locked_until: null },
    ).eq("id", job.id);
    ctx.log("error", "render failed", { job: job.id, retry, error: msg });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
