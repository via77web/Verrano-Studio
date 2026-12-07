import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { getProvider } from "@/lib/providers/registry";
import { devFfmpegArgs, devProviderAllowed } from "@/lib/providers/dev";
import { localFfmpegArgs, type LocalMedia } from "@/lib/providers/local";
import { ltxArgs, ltxBinary, ltxDir } from "@/lib/providers/ltx";
import { CloudflareAiProvider } from "@/lib/providers/cloudflare";
import { ProviderError, type GenerationInput } from "@/lib/providers/types";
import { safeDownload } from "@/lib/security/safe-fetch";
import { AspectRatioSchema } from "@/lib/domain/cinematic";
import { probe, run } from "./ffmpeg/probe";
import { spawn } from "node:child_process";

/** Run a long local command (the AI model) in its own folder, keeping the tail of its output for errors. */
function runIn(cmd: string, args: string[], cwd: string, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let tail = "";
    const keep = (d: Buffer) => { tail = (tail + d.toString()).slice(-4000); };
    child.stdout.on("data", keep); child.stderr.on("data", keep);
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.on("error", (e) => { clearTimeout(timer); reject(new ProviderError(`Could not start the AI model: ${e.message}`, "permanent", "ltx_start")); });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new ProviderError(`The AI model stopped (${code ?? signal}). ${/memory|Metal|OOM/i.test(tail) ? "It ran out of memory: close other apps or use a shorter clip." : ""} ${tail.trim().split("\n").slice(-3).join(" ")}`.trim(), "permanent", "ltx_failed"));
    });
  });
}
import { downloadTo, signedUrl, uploadFile, type WorkerContext } from "./context";

/** What the API stores in generation_jobs.request_payload (no secrets, no signed URLs). */
export const GenerationPayloadSchema = z.object({
  input: z.object({
    modelId: z.string(),
    prompt: z.string(),
    negativePrompt: z.string().optional(),
    durationS: z.number(),
    aspectRatio: AspectRatioSchema,
    resolution: z.enum(["720p", "1080p", "4k"]),
    generateAudio: z.boolean(),
    seed: z.number().int().optional(),
    motion: z.string().optional(),
  }),
  firstFrameAssetId: z.string().uuid().nullable(),
  lastFrameAssetId: z.string().uuid().nullable(),
  perSecondMicros: z.number().int().min(0),
  providerRequest: z.record(z.string(), z.unknown()),
  reframed: z.boolean(),
});
export type GenerationPayload = z.infer<typeof GenerationPayloadSchema>;

export interface GenerationJobRow {
  id: string; workspace_id: string; project_id: string; scene_id: string; variation_id: string;
  provider_id: string; model_id: string; status: string; provider_request_id: string | null;
  request_payload: unknown; attempts: number; max_attempts: number; submit_started_at: string | null;
  timeout_at: string | null; cancel_requested: boolean; estimated_cost_micros: number; created_by: string | null;
}

const MAX_RESULT_BYTES = 500 * 1024 * 1024;

export function backoffMs(attempt: number, baseMs = 5_000, capMs = 120_000): number {
  const exp = Math.min(capMs, baseMs * 2 ** Math.max(0, attempt));
  return Math.round(exp / 2 + Math.random() * (exp / 2)); // equal jitter
}
const at = (ms: number) => new Date(Date.now() + ms).toISOString();

async function update(ctx: WorkerContext, id: string, patch: Record<string, unknown>) {
  const { error } = await ctx.db.from("generation_jobs").update({ ...patch, locked_by: null, locked_until: null }).eq("id", id);
  if (error) throw new Error(`Job update failed: ${error.message}`);
}

async function fail(ctx: WorkerContext, job: GenerationJobRow, status: "failed" | "cancelled", code: string, message: string) {
  const { error } = await ctx.db.rpc("fail_generation_job", { p_job: job.id, p_status: status, p_code: code, p_message: message });
  if (error) throw new Error(`fail_generation_job: ${error.message}`);
  ctx.log("warn", "generation job ended", { job: job.id, status, code, message });
}

async function assetUrl(ctx: WorkerContext, job: GenerationJobRow, assetId: string | null): Promise<string | undefined> {
  if (!assetId) return undefined;
  const { data, error } = await ctx.db.from("media_assets").select("storage_path, workspace_id, kind").eq("id", assetId).single();
  if (error || !data) throw new ProviderError("Reference image not found", "permanent", "missing_image");
  if (data.workspace_id !== job.workspace_id) throw new ProviderError("Reference image belongs to another workspace", "permanent", "forbidden_asset");
  return signedUrl(ctx.db, data.storage_path, 3600);
}

/** Download → validate → store → settle. Idempotent on job id. */
async function ingest(ctx: WorkerContext, job: GenerationJobRow, payload: GenerationPayload, localFile: string, meta: Record<string, unknown>) {
  const p = await probe(localFile);
  if (!p.video || !p.durationMs || p.durationMs < 500) throw new ProviderError("Provider returned an invalid or empty video", "permanent", "invalid_output");
  const storagePath = `${job.workspace_id}/generated/${job.project_id}/${job.id}.mp4`;
  const size = await uploadFile(ctx.db, storagePath, localFile, "video/mp4");
  const { data: asset, error } = await ctx.db.from("media_assets").upsert({
    workspace_id: job.workspace_id, project_id: job.project_id, kind: "video", origin: "generated",
    storage_path: storagePath, mime_type: "video/mp4", size_bytes: size,
    width: p.video.width, height: p.video.height, duration_ms: p.durationMs, fps: p.video.fps, has_audio: Boolean(p.audio),
    rights_confirmed: true, created_by: job.created_by,
    generation_metadata: {
      provider: job.provider_id, model: job.model_id, prompt: payload.input.prompt, negative_prompt: payload.input.negativePrompt ?? "",
      settings: payload.providerRequest, generated_duration_s: payload.input.durationS, reframed_at_render: payload.reframed,
      native_resolution: `${p.video.width}x${p.video.height}`, ...meta,
    },
  }, { onConflict: "storage_path" }).select("id").single();
  if (error || !asset) throw new Error(`media_assets insert failed: ${error?.message}`);
  const actual = Math.round(payload.perSecondMicros * payload.input.durationS);
  const { error: e2 } = await ctx.db.rpc("complete_generation_job", { p_job: job.id, p_asset: asset.id, p_actual_micros: actual });
  if (e2) throw new Error(`complete_generation_job: ${e2.message}`);
  ctx.log("info", "generation completed", { job: job.id, asset: asset.id, actual_micros: actual });
}

export async function processGenerationJob(ctx: WorkerContext, job: GenerationJobRow): Promise<void> {
  const parsed = GenerationPayloadSchema.safeParse(job.request_payload);
  if (!parsed.success) return fail(ctx, job, "failed", "invalid_payload", parsed.error.message);
  const payload = parsed.data;
  const provider = getProvider(job.provider_id);

  try {
    if (job.cancel_requested) {
      if (job.provider_request_id) await provider.cancel(job.provider_request_id, job.model_id).catch(() => undefined);
      return fail(ctx, job, "cancelled", "user_cancelled", "Cancelled by user");
    }
    if (job.timeout_at && new Date(job.timeout_at).getTime() < Date.now()) {
      if (job.provider_request_id) await provider.cancel(job.provider_request_id, job.model_id).catch(() => undefined);
      return fail(ctx, job, "failed", "timeout", "The provider did not finish in time. No charge was made.");
    }

    // Free clips from the user's own photos and footage: run FFmpeg here.
    if (provider.id === "local") {
      if (!payload.firstFrameAssetId) return fail(ctx, job, "failed", "missing_image", "Add a photo or clip to this scene first.");
      await update(ctx, job.id, { status: "generating", stage: "Making your clip on this computer", submitted_at: new Date().toISOString() });
      const dir = await mkdtemp(join(tmpdir(), "gen-"));
      try {
        const fetchMedia = async (assetId: string, name: string): Promise<LocalMedia> => {
          const { data } = await ctx.db.from("media_assets").select("storage_path, workspace_id, kind").eq("id", assetId).single();
          if (!data || data.workspace_id !== job.workspace_id) throw new ProviderError("Photo or clip not found. It may have been deleted.", "permanent", "missing_image");
          const path = join(dir, name);
          await downloadTo(ctx.db, data.storage_path, path);
          return { path, isVideo: data.kind === "video" };
        };
        const first = await fetchMedia(payload.firstFrameAssetId, "first");
        const last = payload.lastFrameAssetId ? await fetchMedia(payload.lastFrameAssetId, "last") : undefined;
        const out = join(dir, "out.mp4");
        await run("ffmpeg", localFfmpegArgs(payload.input as GenerationInput, out, first, last), { timeoutMs: 300_000 });
        await ingest(ctx, job, payload, out, { not_ai: true, own_media: true });
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
      return;
    }

    // Open-source AI on this Mac (LTX via MLX): run the CLI here, then fit the clip to the scene.
    if (provider.id === "ltx") {
      const bin = ltxBinary();
      if (!bin || !provider.isConfigured()) return fail(ctx, job, "failed", "not_configured", "The on-Mac AI model is not installed. Set VERRANO_LTX_DIR in .env.local.");
      await update(ctx, job.id, { status: "generating", stage: "AI is making this clip on your Mac (a few minutes)", submitted_at: new Date().toISOString() });
      const dir = await mkdtemp(join(tmpdir(), "ltx-"));
      try {
        const frame = async (assetId: string | null, name: string): Promise<string | undefined> => {
          if (!assetId) return undefined;
          const { data } = await ctx.db.from("media_assets").select("storage_path, workspace_id, kind").eq("id", assetId).single();
          if (!data || data.workspace_id !== job.workspace_id) throw new ProviderError("Photo not found. It may have been deleted.", "permanent", "missing_image");
          if (data.kind === "video") throw new ProviderError("The AI model needs a photo, not a video clip.", "permanent", "clip_not_supported");
          const p = join(dir, name);
          await downloadTo(ctx.db, data.storage_path, p);
          return p;
        };
        const first = await frame(payload.firstFrameAssetId, "first.png");
        const last = await frame(payload.lastFrameAssetId, "last.png");
        const raw = join(dir, "raw.mp4");
        const input = payload.input as GenerationInput;
        await runIn(bin, ltxArgs(input, raw, { first, last }), ltxDir()!, 45 * 60_000);
        // Scale/crop to the scene frame, 30 fps, and hold the last frame if the scene is longer.
        const out = join(dir, "out.mp4");
        await run("ffmpeg", localFfmpegArgs(input, out, { path: raw, isVideo: true }), { timeoutMs: 300_000 });
        await ingest(ctx, job, payload, out, { ai_on_device: true, engine: "ltx-2-mlx" });
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
      return;
    }

    // Cloudflare Workers AI: one synchronous call returns the video URL.
    if (provider instanceof CloudflareAiProvider) {
      await update(ctx, job.id, { status: "generating", stage: "Cloudflare AI is making this clip", submitted_at: new Date().toISOString(), submit_started_at: new Date().toISOString() });
      const input: GenerationInput = {
        ...(payload.input as GenerationInput),
        firstFrameUrl: await assetUrl(ctx, job, payload.firstFrameAssetId),
        lastFrameUrl: await assetUrl(ctx, job, payload.lastFrameAssetId),
      };
      let videoUrl: string;
      try { videoUrl = await provider.generate(input); }
      catch (e) {
        // 429/5xx: Cloudflare refused before generating. Requeue with backoff; anything else fails and is refunded.
        if (e instanceof ProviderError && e.kind === "recoverable" && job.attempts + 1 < job.max_attempts) {
          await update(ctx, job.id, { status: "queued", stage: `Cloudflare busy, retrying (${e.code})`, submit_started_at: null,
            attempts: job.attempts + 1, next_poll_at: at(backoffMs(job.attempts)) });
          return;
        }
        throw e;
      }
      const dir = await mkdtemp(join(tmpdir(), "cf-"));
      try {
        const raw = join(dir, "raw.mp4");
        const extra = (process.env.RESULT_HOST_ALLOWLIST ?? "").split(",").map((s) => s.trim()).filter(Boolean);
        await safeDownload(videoUrl, raw, { allowHosts: [...provider.allowedResultHosts, ...extra], maxBytes: MAX_RESULT_BYTES });
        await ingest(ctx, job, payload, raw, { engine: "cloudflare-workers-ai" });
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
      return;
    }

    // Local development provider: run FFmpeg here.
    if (provider.id === "dev") {
      if (!devProviderAllowed()) return fail(ctx, job, "failed", "dev_disabled", "The test-pattern provider is disabled in production.");
      await update(ctx, job.id, { status: "generating", stage: "Rendering test pattern (not AI)", submitted_at: new Date().toISOString() });
      const dir = await mkdtemp(join(tmpdir(), "gen-"));
      try {
        const out = join(dir, "out.mp4");
        let image: string | undefined;
        if (payload.firstFrameAssetId) {
          const { data } = await ctx.db.from("media_assets").select("storage_path, workspace_id").eq("id", payload.firstFrameAssetId).single();
          if (!data || data.workspace_id !== job.workspace_id) throw new ProviderError("Reference image not found", "permanent", "missing_image");
          image = join(dir, "frame");
          await downloadTo(ctx.db, data.storage_path, image);
        }
        await run("ffmpeg", devFfmpegArgs(payload.input as GenerationInput, out, image), { timeoutMs: 120_000 });
        await ingest(ctx, job, payload, out, { not_ai: true });
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
      return;
    }

    if (!provider.isConfigured()) return fail(ctx, job, "failed", "not_configured", `${provider.displayName} is not configured on this server.`);

    if (!job.provider_request_id) {
      if (job.submit_started_at) {
        // A previous worker may have submitted and crashed before saving the request id.
        // We never resubmit blindly (that could double spend); refund and ask the user to retry.
        return fail(ctx, job, "failed", "submission_unknown", "Submission was interrupted. No charge was made; please regenerate.");
      }
      await update(ctx, job.id, { status: "preparing", stage: "Submitting to provider", submit_started_at: new Date().toISOString() });
      const input: GenerationInput = {
        ...payload.input,
        firstFrameUrl: await assetUrl(ctx, job, payload.firstFrameAssetId),
        lastFrameUrl: await assetUrl(ctx, job, payload.lastFrameAssetId),
        webhookUrl: process.env.PUBLIC_WEBHOOK_BASE_URL ? `${process.env.PUBLIC_WEBHOOK_BASE_URL.replace(/\/$/, "")}/api/webhooks/${provider.id}` : undefined,
      };
      try {
        const { requestId } = await provider.submit(input);
        await update(ctx, job.id, { status: "generating", stage: "Waiting in provider queue", provider_request_id: requestId,
          submitted_at: new Date().toISOString(), next_poll_at: at(10_000) });
        ctx.log("info", "submitted", { job: job.id, requestId });
      } catch (e) {
        // HTTP 429/5xx means the provider rejected the request: safe to retry. Anything ambiguous is not.
        if (e instanceof ProviderError && e.kind === "recoverable" && e.httpStatus && job.attempts + 1 < job.max_attempts) {
          await update(ctx, job.id, { status: "queued", stage: `Provider busy, retrying (${e.code})`, submit_started_at: null,
            attempts: job.attempts + 1, next_poll_at: at(backoffMs(job.attempts)) });
          return;
        }
        throw e;
      }
      return;
    }

    const st = await provider.status(job.provider_request_id, job.model_id);
    if (st.state === "queued" || st.state === "running") {
      const stage = st.state === "queued" ? `In provider queue${st.queuePosition !== undefined ? ` (position ${st.queuePosition + 1})` : ""}` : "Generating footage";
      await update(ctx, job.id, { status: "generating", stage, provider_status: st.rawStatus, queue_position: st.queuePosition ?? null,
        next_poll_at: at(st.state === "queued" ? 10_000 : 8_000) });
      return;
    }
    if (st.state === "failed") return fail(ctx, job, "failed", "provider_failed", st.error ?? "The provider reported a failure.");

    await update(ctx, job.id, { status: "processing", stage: "Downloading and validating clip", provider_status: st.rawStatus });
    const result = await provider.result(job.provider_request_id, job.model_id);
    const dir = await mkdtemp(join(tmpdir(), "gen-"));
    try {
      const file = join(dir, "clip.mp4");
      await safeDownload(result.videoUrl, file, { allowHosts: provider.allowedResultHosts, maxBytes: MAX_RESULT_BYTES });
      await ingest(ctx, job, payload, file, { provider_request_id: job.provider_request_id, seed: result.seed ?? null });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  } catch (e) {
    const err = e as Error;
    const recoverable = !(e instanceof ProviderError) || e.kind === "recoverable";
    if (recoverable && job.attempts + 1 < job.max_attempts && job.provider_request_id) {
      ctx.log("warn", "recoverable error; will retry", { job: job.id, error: err.message });
      await update(ctx, job.id, { attempts: job.attempts + 1, next_poll_at: at(backoffMs(job.attempts)), error_message: err.message.slice(0, 500) });
      return;
    }
    const code = e instanceof ProviderError ? e.code : "worker_error";
    await fail(ctx, job, "failed", code, err.message);
  }
}
