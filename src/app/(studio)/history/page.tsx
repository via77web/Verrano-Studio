import Link from "next/link";
import { requireSession } from "@/lib/session";
import { Badge, Empty, PageHeader } from "@/components/ui/primitives";
import { formatMicros } from "@/lib/money";

export const metadata = { title: "Generation history" };

export default async function HistoryPage() {
  const { supabase, workspace } = await requireSession();
  const { data: jobs } = await supabase.from("generation_jobs")
    .select("id, project_id, model_id, status, stage, estimated_cost_micros, actual_cost_micros, error_message, created_at, completed_at, attempts, projects(name), scene_variations(prompt)")
    .eq("workspace_id", workspace.id).order("created_at", { ascending: false }).limit(200);
  return (
    <div className="px-8 py-7 max-w-6xl">
      <PageHeader title="Generation history" description="Every generation with the model, prompt and settings that produced it." />
      {!jobs?.length ? <Empty title="No generations yet" /> : (
        <table className="w-full text-[13px]">
          <thead className="text-left text-[11px] uppercase tracking-[0.06em] text-ink-400 border-b border-ink-800">
            <tr><th className="py-2 font-medium">When</th><th className="font-medium">Project</th><th className="font-medium">Model · prompt</th><th className="font-medium">Status</th><th className="font-medium text-right">Estimate</th><th className="font-medium text-right">Actual</th></tr>
          </thead>
          <tbody>
            {jobs.map((j) => {
              const proj = j.projects as unknown as { name: string } | null;
              const v = j.scene_variations as unknown as { prompt: string } | null;
              return (
                <tr key={j.id} className="border-b border-ink-850 align-top">
                  <td className="py-2 timecode text-ink-400 whitespace-nowrap pr-3">{new Date(j.created_at).toLocaleString("en-GB")}</td>
                  <td className="py-2 pr-3"><Link className="hover:text-brass-400" href={`/projects/${j.project_id}`}>{proj?.name}</Link></td>
                  <td className="py-2 pr-3 max-w-md"><div className="timecode text-[11px] text-ink-400">{j.model_id}</div><div className="text-ink-300 line-clamp-2">{v?.prompt}</div></td>
                  <td className="py-2"><Badge tone={j.status === "completed" ? "ok" : j.status === "failed" ? "err" : j.status === "cancelled" ? "warn" : "info"}>{j.status}</Badge>{j.error_message && <div className="text-[12px] text-err mt-1 max-w-56">{j.error_message}</div>}</td>
                  <td className="py-2 text-right timecode">{formatMicros(j.estimated_cost_micros)}</td>
                  <td className="py-2 text-right timecode">{j.actual_cost_micros === null ? "—" : formatMicros(j.actual_cost_micros)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
