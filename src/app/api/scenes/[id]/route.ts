import { z } from "zod";
import { ApiError, dbError, json, parseBody, route } from "@/lib/api";
import { ScenePatchSchema, scenePatchToRow } from "@/lib/scenes";
import type { SupabaseClient } from "@supabase/supabase-js";

async function loadScene(supabase: SupabaseClient, id: string) {
  if (!z.uuid().safeParse(id).success) throw new ApiError(400, "Invalid scene id");
  const { data, error } = await supabase.from("scenes").select("*").eq("id", id).maybeSingle();
  if (error) dbError(error);
  if (!data) throw new ApiError(404, "Scene not found", "not_found");
  return data;
}

async function assertAssetsInWorkspace(supabase: SupabaseClient, projectId: string, assetIds: (string | null | undefined)[], clipIds: (string | null | undefined)[] = []) {
  const ids = assetIds.filter((x): x is string => Boolean(x));
  if (!ids.length) return;
  const { data: project } = await supabase.from("projects").select("workspace_id").eq("id", projectId).single();
  const { data } = await supabase.from("media_assets").select("id, workspace_id, kind").in("id", ids);
  for (const id of ids) {
    const a = data?.find((x) => x.id === id);
    if (!a || a.workspace_id !== project?.workspace_id) throw new ApiError(400, "Reference asset not found in this workspace");
    const clipOk = a.kind === "video" && clipIds.includes(id);
    if (a.kind !== "image" && a.kind !== "logo" && !clipOk) throw new ApiError(400, "Scene media must be a photo or a video clip");
  }
}

export const PATCH = route<{ id: string }>(async (req, { supabase, params }) => {
  const scene = await loadScene(supabase, params.id);
  const b = await parseBody(req, ScenePatchSchema);
  if (b.durationMs !== undefined) {
    const { data: others } = await supabase.from("scenes").select("id, duration_ms").eq("project_id", scene.project_id);
    const total = (others ?? []).reduce((a, s) => a + (s.id === scene.id ? b.durationMs! : s.duration_ms), 0);
    if (total > 60_000) throw new ApiError(400, `The storyboard would be ${(total / 1000).toFixed(1)} s. The maximum is 60 s.`, "over_duration");
  }
  await assertAssetsInWorkspace(supabase, scene.project_id, [b.firstFrameAssetId, b.lastFrameAssetId, ...(b.referenceAssetIds ?? [])], [b.firstFrameAssetId, b.lastFrameAssetId]);
  if (b.selectedVariationId) {
    const { data: v } = await supabase.from("scene_variations").select("scene_id").eq("id", b.selectedVariationId).maybeSingle();
    if (v?.scene_id !== scene.id) throw new ApiError(400, "That variation belongs to another scene");
  }
  const { error } = await supabase.from("scenes").update(scenePatchToRow(b)).eq("id", scene.id);
  if (error) dbError(error);
  return json({ ok: true });
});

export const DELETE = route<{ id: string }>(async (_req, { supabase, params }) => {
  const scene = await loadScene(supabase, params.id);
  const { error } = await supabase.from("scenes").delete().eq("id", scene.id);
  if (error) dbError(error);
  const { data: rest } = await supabase.from("scenes").select("id").eq("project_id", scene.project_id).order("position");
  await supabase.rpc("reorder_scenes", { p_project: scene.project_id, p_ids: (rest ?? []).map((r) => r.id) });
  return json({ ok: true });
});

/** Duplicate */
export const POST = route<{ id: string }>(async (_req, { supabase, params }) => {
  const s = await loadScene(supabase, params.id);
  const { data: all } = await supabase.from("scenes").select("id, duration_ms").eq("project_id", s.project_id).order("position");
  const total = (all ?? []).reduce((a, x) => a + x.duration_ms, 0);
  if (total + s.duration_ms > 60_000) throw new ApiError(400, "Duplicating would exceed 60 seconds", "over_duration");
  if ((all ?? []).length >= 24) throw new ApiError(400, "A project can have at most 24 scenes");
  const { id: _id, created_at: _c, updated_at: _u, selected_variation_id: _sv, position: _p, ...copy } = s;
  void _id; void _c; void _u; void _sv; void _p;
  const { data: created, error } = await supabase.from("scenes").insert({ ...copy, title: `${s.title} (copy)`, position: 5000 }).select("id").single();
  if (error) dbError(error);
  const ids = (all ?? []).map((x) => x.id);
  ids.splice(ids.indexOf(s.id) + 1, 0, created.id);
  await supabase.rpc("reorder_scenes", { p_project: s.project_id, p_ids: ids });
  return json({ id: created.id }, { status: 201 });
});
