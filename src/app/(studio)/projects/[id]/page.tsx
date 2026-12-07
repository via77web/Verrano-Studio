import { freeLocalMode } from "@/lib/free-mode";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/session";
import { StoryboardStudio } from "@/components/storyboard/studio";
import { directorConfigured, ENHANCE_MODES } from "@/lib/director/director";
import { availableModelCapabilities } from "@/lib/providers/registry";
import { TEMPLATES } from "@/lib/director/templates";

export const metadata = { title: "Storyboard" };

export default async function StoryboardPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ directorError?: string }> }) {
  const { id } = await params;
  const { directorError } = await searchParams;
  const { supabase } = await requireSession();
  const { data: project } = await supabase.from("projects").select("id").eq("id", id).maybeSingle();
  if (!project) notFound();
  const models = availableModelCapabilities().map((m) => ({ id: m.modelId, name: m.displayName, mode: m.mode, durations: m.durations, devOnly: Boolean(m.devOnly), lastFrame: m.lastFrame }));
  return (
    <StoryboardStudio
      projectId={id}
      models={models}
      directorAvailable={directorConfigured()}
      free={freeLocalMode()}
      enhanceModes={Object.entries(ENHANCE_MODES).map(([k, v]) => ({ id: k, label: v }))}
      templates={TEMPLATES.map((t) => ({ slug: t.slug, name: t.name }))}
      initialError={directorError ?? null}
    />
  );
}
