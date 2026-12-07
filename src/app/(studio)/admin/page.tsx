import { notFound } from "next/navigation";
import { requireSession } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { Badge, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { formatMicros } from "@/lib/money";
import { CreditAdjust, ModelControls } from "./admin-controls";

export const metadata = { title: "Administration" };

export default async function AdminPage() {
  const { profile } = await requireSession();
  if (!profile.is_platform_admin) notFound();
  // Platform admin confirmed above; the service-role client is used only for read-only cross-workspace views.
  const db = createAdminClient();
  const [{ data: workspaces }, { data: balances }, { data: models }, { data: failed }, { data: renders }] = await Promise.all([
    db.from("workspaces").select("id, name, created_at").order("created_at").limit(200),
    db.from("workspace_balances").select("*"),
    db.from("ai_models").select("id, display_name, provider_id, mode, enabled, pricing, pricing_source, pricing_verified_at").order("id"),
    db.from("generation_jobs").select("id, workspace_id, model_id, status, error_code, error_message, attempts, updated_at").eq("status", "failed").order("updated_at", { ascending: false }).limit(50),
    db.from("render_jobs").select("id, workspace_id, status, stage, attempts, error_message, created_at").order("created_at", { ascending: false }).limit(30),
  ]);
  const bal = new Map((balances ?? []).map((b) => [b.workspace_id as string, b]));
  return (
    <div className="px-8 py-7 max-w-6xl">
      <PageHeader title="Administration" description="Platform admin only. Credit changes are written to the ledger and the audit log with an idempotency key." />

      <SectionTitle>Workspaces and credits</SectionTitle>
      <table className="w-full text-[13px] mb-4"><thead className="text-ink-400 text-left"><tr><th className="py-1 font-normal">Workspace</th><th className="font-normal text-right">Balance</th><th className="font-normal text-right">Charged</th><th className="font-normal text-right">Reserved</th></tr></thead><tbody>
        {(workspaces ?? []).map((w) => { const b = bal.get(w.id); return (
          <tr key={w.id} className="border-b border-ink-850"><td className="py-1.5">{w.name} <span className="timecode text-ink-500 text-[11px]">{w.id}</span></td>
            <td className="text-right timecode">{formatMicros(b?.balance_micros ?? 0)}</td><td className="text-right timecode">{formatMicros(b?.spent_micros ?? 0)}</td><td className="text-right timecode">{formatMicros(b?.reserved_micros ?? 0)}</td></tr>
        ); })}
      </tbody></table>
      <div className="mb-10"><CreditAdjust workspaces={(workspaces ?? []).map((w) => ({ id: w.id, name: w.name }))} /></div>

      <SectionTitle>Models and pricing</SectionTitle>
      <div className="mb-10"><ModelControls models={models ?? []} /></div>

      <SectionTitle>Failed generations</SectionTitle>
      <table className="w-full text-[13px] mb-10"><tbody>
        {(failed ?? []).map((j) => (
          <tr key={j.id} className="border-b border-ink-850 align-top"><td className="py-1.5 timecode text-ink-400 w-44">{new Date(j.updated_at).toLocaleString("en-GB")}</td><td><Badge tone="err">{j.status}</Badge></td><td className="text-ink-300">{j.model_id}</td><td className="text-ink-400">{j.error_code}: {j.error_message}</td><td className="timecode text-right">{j.attempts}×</td></tr>
        ))}
        {!failed?.length && <tr><td className="py-2 text-ink-500">No failed generations.</td></tr>}
      </tbody></table>

      <SectionTitle>Render queue</SectionTitle>
      <table className="w-full text-[13px]"><tbody>
        {(renders ?? []).map((r) => (
          <tr key={r.id} className="border-b border-ink-850"><td className="py-1.5 timecode text-ink-400 w-44">{new Date(r.created_at).toLocaleString("en-GB")}</td><td><Badge tone={r.status === "succeeded" ? "ok" : r.status === "failed" ? "err" : "info"}>{r.status}</Badge></td><td className="text-ink-300">{r.stage}</td><td className="text-ink-400">{r.error_message}</td></tr>
        ))}
        {!renders?.length && <tr><td className="py-2 text-ink-500">No renders yet.</td></tr>}
      </tbody></table>
    </div>
  );
}
