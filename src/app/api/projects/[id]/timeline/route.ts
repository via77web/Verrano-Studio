import { z } from "zod";
import { ApiError, dbError, json, parseBody, requireProject, route } from "@/lib/api";
import { TimelineSchema, timelineDurationMs } from "@/lib/domain/timeline";
import { buildTimelineFromScenes, rowsToTimeline, timelineToRpc, type ClipRow, type TrackRow } from "@/lib/timeline/build";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ProjectRow } from "@/lib/api";

async function rebuild(supabase: SupabaseClient, project: ProjectRow) {
  const { data: scenes, error } = await supabase.from("scenes")
    .select("id, duration_ms, transition, on_screen_text, selected_variation_id, scene_variations!scene_variations_scene_id_fkey(id, asset_id, media_assets(duration_ms))")
    .eq("project_id", project.id).order("position");
  if (error) dbError(error);
  let logo: string | null = null;
  if (project.brand_kit_id) {
    const { data: kit } = await supabase.from("brand_kits").select("primary_logo_asset_id").eq("id", project.brand_kit_id).maybeSingle();
    logo = kit?.primary_logo_asset_id ?? null;
  }
  type V = { id: string; asset_id: string | null; media_assets: { duration_ms: number | null } | null };
  return buildTimelineFromScenes((scenes ?? []).map((s) => {
    const vars = (s.scene_variations ?? []) as unknown as V[];
    const v = vars.find((x) => x.id === s.selected_variation_id) ?? null;
    return { id: s.id, durationMs: s.duration_ms, transition: s.transition, onScreenText: s.on_screen_text,
      assetId: v?.asset_id ?? null, assetDurationMs: v?.media_assets?.duration_ms ?? null };
  }), { logoAssetId: logo });
}

export const GET = route<{ id: string }>(async (_req, { supabase, params }) => {
  const project = await requireProject(supabase, params.id);
  const [{ data: tracks, error: e1 }, { data: clips, error: e2 }] = await Promise.all([
    supabase.from("timeline_tracks").select("*").eq("project_id", project.id),
    supabase.from("timeline_clips").select("*").eq("project_id", project.id),
  ]);
  if (e1) dbError(e1);
  if (e2) dbError(e2);
  if (!tracks?.length) {
    const { timeline, missingSceneIds } = await rebuild(supabase, project);
    return json({ timeline, missingSceneIds, fresh: true });
  }
  const parsed = TimelineSchema.safeParse(rowsToTimeline(tracks as TrackRow[], clips as ClipRow[]));
  if (!parsed.success) throw new ApiError(500, "Saved timeline is invalid; rebuild it from the storyboard.", "invalid_timeline");
  return json({ timeline: parsed.data, missingSceneIds: [], fresh: false });
});

const SaveSchema = z.object({ timeline: TimelineSchema, label: z.string().max(120).optional() });

export const PUT = route<{ id: string }>(async (req, { supabase, params }) => {
  const project = await requireProject(supabase, params.id);
  const { timeline } = await parseBody(req, SaveSchema);
  // every referenced asset must belong to this workspace
  const ids = [...new Set(timeline.tracks.flatMap((t) => t.clips.flatMap((c) => ("assetId" in c ? [c.assetId] : []))))];
  if (ids.length) {
    const { data } = await supabase.from("media_assets").select("id").eq("workspace_id", project.workspace_id).in("id", ids);
    if ((data ?? []).length !== ids.length) throw new ApiError(400, "The timeline references media that is not in this workspace");
  }
  const { error } = await supabase.rpc("save_timeline", { p_project: project.id, p_tracks: timelineToRpc(timeline) });
  if (error) dbError(error);
  await supabase.from("projects").update({ updated_at: new Date().toISOString() }).eq("id", project.id);
  return json({ ok: true, durationMs: timelineDurationMs(timeline) });
}, { limit: 240 });

/** Rebuild from the storyboard's selected clips (does not save until the editor saves). */
export const POST = route<{ id: string }>(async (_req, { supabase, params }) => {
  const project = await requireProject(supabase, params.id);
  return json(await rebuild(supabase, project));
});
