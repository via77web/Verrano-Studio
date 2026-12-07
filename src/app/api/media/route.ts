import { dbError, json, route } from "@/lib/api";
import { currentWorkspace } from "@/lib/workspace";

export const GET = route(async (req, { supabase, user }) => {
  const ws = await currentWorkspace(supabase, user);
  const url = new URL(req.url);
  const kind = url.searchParams.get("kind");
  const projectId = url.searchParams.get("projectId");
  let q = supabase.from("media_assets")
    .select("id, kind, origin, mime_type, size_bytes, width, height, duration_ms, has_audio, original_filename, project_id, generation_metadata, created_at")
    .eq("workspace_id", ws.id).order("created_at", { ascending: false }).limit(300);
  if (kind && ["video", "image", "audio", "logo"].includes(kind)) q = q.eq("kind", kind);
  if (projectId && /^[0-9a-f-]{36}$/.test(projectId)) q = q.or(`project_id.eq.${projectId},project_id.is.null`);
  const { data, error } = await q;
  if (error) dbError(error);
  return json({ assets: data });
});
