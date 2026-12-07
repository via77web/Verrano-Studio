import { dbError, json, requireProject, route } from "@/lib/api";

export const GET = route<{ id: string }>(async (_req, { supabase, params }) => {
  const project = await requireProject(supabase, params.id);
  const { data, error } = await supabase.from("project_versions").select("id, version, label, created_at").eq("project_id", project.id).order("version", { ascending: false });
  if (error) dbError(error);
  return json({ versions: data });
});
