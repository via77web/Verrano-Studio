import { json, requireProject, route } from "@/lib/api";

/** Everything the storyboard needs, polled every few seconds while jobs run. */
export const GET = route<{ id: string }>(async (_req, { supabase, params }) => {
  const project = await requireProject(supabase, params.id);
  const [scenes, jobs, balance, committed] = await Promise.all([
    supabase.from("scenes").select("*, scene_variations!scene_variations_scene_id_fkey(id, asset_id, model_id, prompt, review, created_at, media_assets(duration_ms, width, height, generation_metadata))").eq("project_id", project.id).order("position"),
    supabase.from("generation_jobs").select("id, scene_id, variation_id, model_id, status, stage, provider_status, queue_position, estimated_cost_micros, actual_cost_micros, error_code, error_message, created_at, completed_at").eq("project_id", project.id).order("created_at", { ascending: false }).limit(200),
    supabase.from("workspace_balances").select("balance_micros, spent_micros, reserved_micros").eq("workspace_id", project.workspace_id).maybeSingle(),
    supabase.rpc("project_committed_micros", { p_project: project.id }),
  ]);
  return json({
    project,
    scenes: scenes.data ?? [],
    jobs: jobs.data ?? [],
    balance: balance.data,
    projectCommittedMicros: Number(committed.data ?? 0),
  });
}, { limit: 240 });
