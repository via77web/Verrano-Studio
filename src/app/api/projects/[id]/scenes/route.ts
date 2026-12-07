import { z } from "zod";
import { ApiError, dbError, json, parseBody, requireProject, route } from "@/lib/api";
import { ScenePatchSchema, scenePatchToRow } from "@/lib/scenes";

const AddSchema = ScenePatchSchema.extend({ afterPosition: z.number().int().min(-1).optional() });
const ReorderSchema = z.object({ orderedIds: z.array(z.uuid()).min(1).max(60) });

/** Add a scene (blank or from fields). */
export const POST = route<{ id: string }>(async (req, { supabase, params }) => {
  const project = await requireProject(supabase, params.id);
  const b = await parseBody(req, AddSchema);
  const { data: scenes } = await supabase.from("scenes").select("id, position, duration_ms").eq("project_id", project.id).order("position");
  const list = scenes ?? [];
  if (list.length >= 24) throw new ApiError(400, "A project can have at most 24 scenes");
  const total = list.reduce((a, s) => a + s.duration_ms, 0);
  const durationMs = b.durationMs ?? 4000;
  if (total + durationMs > 60_000) throw new ApiError(400, `Adding this scene would exceed 60 seconds (currently ${(total / 1000).toFixed(1)} s).`, "over_duration");
  const insertAt = b.afterPosition === undefined ? list.length : b.afterPosition + 1;
  // make room
  const ids = list.map((s) => s.id);
  const { data: created, error } = await supabase.from("scenes").insert({
    project_id: project.id, position: 1000 + insertAt, title: "New scene", duration_ms: durationMs,
    ...scenePatchToRow({ ...b, durationMs }),
  }).select("id").single();
  if (error) dbError(error);
  ids.splice(insertAt, 0, created.id);
  const { error: rErr } = await supabase.rpc("reorder_scenes", { p_project: project.id, p_ids: ids });
  if (rErr) dbError(rErr);
  return json({ id: created.id }, { status: 201 });
});

/** Reorder scenes (drag and drop). */
export const PUT = route<{ id: string }>(async (req, { supabase, params }) => {
  const project = await requireProject(supabase, params.id);
  const b = await parseBody(req, ReorderSchema);
  const { data: scenes } = await supabase.from("scenes").select("id").eq("project_id", project.id);
  const known = new Set((scenes ?? []).map((s) => s.id));
  if (b.orderedIds.length !== known.size || !b.orderedIds.every((id) => known.has(id))) throw new ApiError(400, "Scene list is out of date. Refresh and try again.", "stale");
  const { error } = await supabase.rpc("reorder_scenes", { p_project: project.id, p_ids: b.orderedIds });
  if (error) dbError(error);
  return json({ ok: true });
});
