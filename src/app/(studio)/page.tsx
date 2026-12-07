import Link from "next/link";
import { requireSession } from "@/lib/session";
import { Badge, Button, Empty, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { formatMicros } from "@/lib/money";
import { directorConfigured } from "@/lib/director/director";
import { freeLocalMode } from "@/lib/free-mode";
import { availableModelCapabilities } from "@/lib/providers/registry";

export const metadata = { title: "Home" };

export default async function Home() {
  const { supabase, workspace } = await requireSession();
  const [{ data: projects }, { data: bal }, { data: jobs }] = await Promise.all([
    supabase.from("projects").select("id, name, aspect_ratio, target_duration_s, plan_status, updated_at").eq("workspace_id", workspace.id).order("updated_at", { ascending: false }).limit(6),
    supabase.from("workspace_balances").select("*").eq("workspace_id", workspace.id).maybeSingle(),
    supabase.from("generation_jobs").select("id, status").eq("workspace_id", workspace.id).in("status", ["queued", "preparing", "generating", "processing"]),
  ]);
  const models = availableModelCapabilities();
  const realModels = models.filter((m) => !m.devOnly);
  return (
    <div className="px-8 py-7 max-w-6xl">
      <PageHeader title="Studio" description="Idea → direction → storyboard → generation → edit → export."
        actions={<Link href="/create"><Button variant="primary">New video</Button></Link>} />

      <div className="grid grid-cols-4 max-lg:grid-cols-2 gap-px bg-ink-800 border border-ink-800 rounded-md overflow-hidden mb-8">
        {[
          ["Credits", formatMicros(bal?.balance_micros ?? 0)],
          ["Spent", formatMicros(bal?.spent_micros ?? 0)],
          ["Running jobs", String(jobs?.length ?? 0)],
          ["Video models", realModels.length ? `${realModels.length} ready` : "None configured"],
        ].map(([k, v]) => (
          <div key={k} className="bg-ink-900 px-4 py-3">
            <div className="text-[11px] uppercase tracking-[0.08em] text-ink-400">{k}</div>
            <div className="mt-1 text-lg timecode text-ink-100">{v}</div>
          </div>
        ))}
      </div>

      {!freeLocalMode() && (!realModels.length || !directorConfigured()) && (
        <div className="mb-8 border border-warn/30 bg-warn/5 rounded-md px-4 py-3 text-[13px] text-ink-200 space-y-1">
          {!realModels.length && <p><Badge tone="warn">Setup</Badge> No AI video provider key is set. Add <code className="timecode">FAL_KEY</code> to generate real footage{models.some((m) => m.devOnly) ? "; the test-pattern provider (not AI) is on for local testing" : ""}.</p>}
          {!directorConfigured() && <p><Badge tone="warn">Setup</Badge> The AI Director needs <code className="timecode">ANTHROPIC_API_KEY</code>. Template storyboards work without it.</p>}
        </div>
      )}

      <SectionTitle actions={<Link href="/projects" className="text-[12px] text-ink-400 hover:text-ink-100">All projects</Link>}>Recent projects</SectionTitle>
      {!projects?.length ? (
        <Empty title="No projects yet" action={<Link href="/create"><Button variant="primary">Create your first video</Button></Link>}>
          Describe an idea, pick a template, or start a before-and-after transformation.
        </Empty>
      ) : (
        <ul className="grid grid-cols-3 max-lg:grid-cols-2 max-sm:grid-cols-1 gap-3">
          {projects.map((p) => (
            <li key={p.id}>
              <Link href={`/projects/${p.id}`} className="block border border-ink-800 rounded-md bg-ink-900 hover:border-ink-600 transition-colors px-4 py-3">
                <div className="text-[14px] font-medium truncate">{p.name}</div>
                <div className="mt-2 flex items-center gap-1.5 text-[12px] text-ink-400">
                  <Badge>{p.aspect_ratio}</Badge><Badge>{p.target_duration_s}s</Badge>
                  <Badge tone={p.plan_status === "approved" ? "ok" : p.plan_status === "draft" ? "brass" : "neutral"}>{p.plan_status === "none" ? "No storyboard" : p.plan_status}</Badge>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
