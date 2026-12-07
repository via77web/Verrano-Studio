import { wakeWorker } from "@/lib/wake-worker";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError, dbError, json, parseBody, requireProject, route } from "@/lib/api";
import { prepareScenes } from "@/lib/generation/prepare";
import { usdToMicros } from "@/lib/money";

const Body = z.object({
  sceneIds: z.array(z.uuid()).min(1).max(24),
  /** The user's explicit approval: the batch is refused if the estimate exceeds it. */
  approvedMaxUsd: z.number().min(0).max(10_000),
  /** Client-generated key so a double click or retry never enqueues twice. */
  requestKey: z.string().min(8).max(100).default(() => randomUUID()),
  variations: z.number().int().min(1).max(4).default(1),
});

export const POST = route<{ id: string }>(async (req, { supabase, params }) => {
  const project = await requireProject(supabase, params.id);
  const b = await parseBody(req, Body);
  const prepared = await prepareScenes(supabase, project, b.sceneIds);
  const total = prepared.reduce((a, p) => a + p.estimateMicros * b.variations, 0);
  if (total > usdToMicros(b.approvedMaxUsd)) {
    throw new ApiError(402, `Estimated cost changed to more than you approved. Review the new estimate.`, "estimate_exceeds_approval", { estimateMicros: total });
  }
  const jobs: { sceneId: string; jobId: string }[] = [];
  for (const p of prepared) {
    for (let v = 0; v < b.variations; v++) {
      const { data, error } = await supabase.rpc("enqueue_generation", {
        p_scene: p.scene.id, p_model: p.route.model.modelId, p_estimated_micros: p.estimateMicros,
        p_request: p.payload, p_prompt: p.prompt, p_negative_prompt: p.negativePrompt,
        p_idempotency_key: `${b.requestKey}:${p.scene.id}:${v}`, p_timeout_minutes: 45,
      });
      if (error) {
        if (jobs.length) {
          // partial success is real: report what was queued rather than hiding it
          return json({ jobs, error: error.message, partial: true }, { status: 207 });
        }
        dbError(error);
      }
      jobs.push({ sceneId: p.scene.id, jobId: data as string });
    }
  }
  if (project.plan_status !== "approved") await supabase.from("projects").update({ plan_status: "approved" }).eq("id", project.id);
  await wakeWorker();
  return json({ jobs }, { status: 202 });
}, { limit: 20 });
