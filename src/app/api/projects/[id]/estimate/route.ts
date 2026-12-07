import { z } from "zod";
import { json, parseBody, requireProject, route } from "@/lib/api";
import { prepareScenes } from "@/lib/generation/prepare";
import { sumEstimate } from "@/lib/cost/estimate";

const Body = z.object({ sceneIds: z.array(z.uuid()).min(1).max(24) });

export const POST = route<{ id: string }>(async (req, { supabase, params }) => {
  const project = await requireProject(supabase, params.id);
  const { sceneIds } = await parseBody(req, Body);
  const prepared = await prepareScenes(supabase, project, sceneIds);
  const est = sumEstimate(prepared.map((p) => ({ sceneId: p.scene.id, modelId: p.route.model.modelId, generatedSeconds: p.route.generatedDurationS, micros: p.estimateMicros })));
  const [{ data: committed }, { data: balance }] = await Promise.all([
    supabase.rpc("project_committed_micros", { p_project: project.id }),
    supabase.from("workspace_balances").select("balance_micros").eq("workspace_id", project.workspace_id).maybeSingle(),
  ]);
  return json({
    ...est,
    perScene: prepared.map((p) => ({
      sceneId: p.scene.id, title: p.scene.title, model: p.route.model.displayName, modelId: p.route.model.modelId,
      devOnly: Boolean(p.route.model.devOnly), localOnly: Boolean(p.route.model.localOnly), generatedSeconds: p.route.generatedDurationS, sceneSeconds: p.scene.duration_ms / 1000,
      resolution: p.route.resolution, audio: p.route.withAudio, reframed: p.route.reframed, reasons: p.route.reasons,
      micros: p.estimateMicros, prompt: p.prompt, negativePrompt: p.negativePrompt,
    })),
    projectCommittedMicros: Number(committed ?? 0),
    spendLimitMicros: project.spend_limit_micros,
    balanceMicros: Number(balance?.balance_micros ?? 0),
  });
});
