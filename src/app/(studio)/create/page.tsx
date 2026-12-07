import { requireSession } from "@/lib/session";
import { TEMPLATES } from "@/lib/director/templates";
import { directorConfigured } from "@/lib/director/director";
import { freeLocalMode } from "@/lib/free-mode";
import { CreateForm } from "./create-form";

export const metadata = { title: "Create video" };

export default async function CreatePage({ searchParams }: { searchParams: Promise<{ template?: string; mode?: string }> }) {
  const sp = await searchParams;
  const { supabase, workspace } = await requireSession();
  const { data: kits } = await supabase.from("brand_kits").select("id, name").eq("workspace_id", workspace.id).order("name");
  return (
    <CreateForm
      brandKits={kits ?? []}
      templates={TEMPLATES.map((t) => ({ slug: t.slug, name: t.name, category: t.category, durationS: t.durationS, aspectRatio: t.aspectRatio, description: t.description }))}
      directorAvailable={directorConfigured()}
      initialTemplate={sp.template ?? null}
      free={freeLocalMode()}
    />
  );
}
