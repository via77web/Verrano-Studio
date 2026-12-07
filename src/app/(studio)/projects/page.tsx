import Link from "next/link";
import { requireSession } from "@/lib/session";
import { Badge, Button, Empty, PageHeader } from "@/components/ui/primitives";

export const metadata = { title: "Projects" };

export default async function Projects({ searchParams }: { searchParams: Promise<{ open?: string }> }) {
  const { open } = await searchParams;
  const { supabase, workspace } = await requireSession();
  const { data: projects } = await supabase.from("projects").select("id, name, brief, aspect_ratio, target_duration_s, quality_tier, plan_status, updated_at").eq("workspace_id", workspace.id).order("updated_at", { ascending: false });
  const suffix = open === "editor" ? "/editor" : "";
  return (
    <div className="px-8 py-7 max-w-6xl">
      <PageHeader title="Projects" description={open ? `Choose a project to open its ${open === "editor" ? "video editor" : "storyboard"}.` : "Every project keeps its storyboard, generated clips, timeline and exports."}
        actions={<Link href="/create"><Button variant="primary">New video</Button></Link>} />
      {!projects?.length ? <Empty title="No projects yet" action={<Link href="/create"><Button variant="primary">Create a video</Button></Link>} /> : (
        <table className="w-full text-[13px]">
          <thead className="text-left text-[11px] uppercase tracking-[0.06em] text-ink-400 border-b border-ink-800">
            <tr><th className="py-2 font-medium">Name</th><th className="font-medium">Format</th><th className="font-medium">Tier</th><th className="font-medium">Storyboard</th><th className="font-medium text-right">Updated</th></tr>
          </thead>
          <tbody>
            {projects.map((p) => (
              <tr key={p.id} className="border-b border-ink-850 hover:bg-ink-900">
                <td className="py-2.5 pr-4"><Link className="font-medium hover:text-brass-400" href={`/projects/${p.id}${suffix}`}>{p.name}</Link><div className="text-ink-500 truncate max-w-md">{p.brief}</div></td>
                <td><Badge>{p.aspect_ratio}</Badge> <span className="timecode text-ink-300">{p.target_duration_s}s</span></td>
                <td className="capitalize text-ink-300">{p.quality_tier}</td>
                <td><Badge tone={p.plan_status === "approved" ? "ok" : p.plan_status === "draft" ? "brass" : "neutral"}>{p.plan_status}</Badge></td>
                <td className="text-right text-ink-400 timecode">{new Date(p.updated_at).toLocaleDateString("en-GB")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
