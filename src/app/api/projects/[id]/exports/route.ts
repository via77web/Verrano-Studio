import { wakeWorker } from "@/lib/wake-worker";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError, dbError, json, parseBody, requireProject, route } from "@/lib/api";
import { ExportSettingsSchema, TimelineSchema, timelineDurationMs } from "@/lib/domain/timeline";

const Body = z.object({ settings: ExportSettingsSchema, timeline: TimelineSchema, requestKey: z.string().min(8).max(100).default(() => randomUUID()) });

export const GET = route<{ id: string }>(async (_req, { supabase, params }) => {
  const project = await requireProject(supabase, params.id);
  const [jobs, exports] = await Promise.all([
    supabase.from("render_jobs").select("id, status, stage, settings, error_message, attempts, created_at, completed_at").eq("project_id", project.id).order("created_at", { ascending: false }).limit(50),
    supabase.from("exports").select("id, render_job_id, asset_id, format, width, height, fps, duration_ms, validation, created_at, media_assets(size_bytes)").eq("project_id", project.id).order("created_at", { ascending: false }).limit(50),
  ]);
  if (jobs.error) dbError(jobs.error);
  if (exports.error) dbError(exports.error);
  return json({ jobs: jobs.data, exports: exports.data });
});

export const POST = route<{ id: string }>(async (req, { supabase, params }) => {
  const project = await requireProject(supabase, params.id);
  const b = await parseBody(req, Body);
  if (timelineDurationMs(b.timeline) <= 0) throw new ApiError(400, "Add at least one video clip to the timeline before exporting");
  if (b.settings.aspectRatio !== project.aspect_ratio) {
    // allowed (reframing), but recorded so the export history is explicit
  }
  const { data, error } = await supabase.rpc("enqueue_render", {
    p_project: project.id, p_settings: b.settings, p_timeline: b.timeline, p_idempotency_key: `render:${b.requestKey}`,
  });
  if (error) dbError(error);
  await wakeWorker();
  return json({ jobId: data }, { status: 202 });
}, { limit: 20 });
