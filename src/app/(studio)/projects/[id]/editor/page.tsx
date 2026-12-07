import { notFound } from "next/navigation";
import { requireSession } from "@/lib/session";
import { VideoEditor } from "@/components/editor/editor";

export const metadata = { title: "Video editor" };

export default async function EditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireSession();
  const { data: project } = await supabase.from("projects").select("id, name, aspect_ratio").eq("id", id).maybeSingle();
  if (!project) notFound();
  const { data: committed } = await supabase.rpc("project_committed_micros", { p_project: id });
  return <VideoEditor projectId={id} projectName={project.name} aspect={project.aspect_ratio} committedMicros={Number(committed ?? 0)} />;
}
