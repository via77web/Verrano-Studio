import { requireSession } from "@/lib/session";
import { Badge, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { formatMicros } from "@/lib/money";

export const metadata = { title: "Usage and credits" };

export default async function UsagePage() {
  const { supabase, workspace } = await requireSession();
  const [{ data: bal }, { data: tx }, { data: usage }] = await Promise.all([
    supabase.from("workspace_balances").select("*").eq("workspace_id", workspace.id).maybeSingle(),
    supabase.from("credit_transactions").select("id, kind, amount_micros, note, created_at, project_id").eq("workspace_id", workspace.id).order("created_at", { ascending: false }).limit(200),
    supabase.from("usage_logs").select("service, operation, cost_micros, created_at").eq("workspace_id", workspace.id).order("created_at", { ascending: false }).limit(100),
  ]);
  return (
    <div className="px-8 py-7 max-w-5xl">
      <PageHeader title="Usage and credits" description="An append-only ledger: reservations when you approve a generation, then a release and the actual charge when it finishes. Retries never charge twice." />
      <div className="grid grid-cols-3 gap-px bg-ink-800 border border-ink-800 rounded-md overflow-hidden mb-8">
        {[["Available", bal?.balance_micros], ["Charged", bal?.spent_micros], ["Reserved for running jobs", bal?.reserved_micros]].map(([k, v]) => (
          <div key={k as string} className="bg-ink-900 px-4 py-3"><div className="text-[11px] uppercase tracking-[0.08em] text-ink-400">{k}</div><div className="mt-1 text-lg timecode">{formatMicros(v as number ?? 0)}</div></div>
        ))}
      </div>
      <SectionTitle>Ledger</SectionTitle>
      <table className="w-full text-[13px] mb-8">
        <tbody>
          {(tx ?? []).map((t) => (
            <tr key={t.id} className="border-b border-ink-850">
              <td className="py-1.5 timecode text-ink-400 w-44">{new Date(t.created_at).toLocaleString("en-GB")}</td>
              <td><Badge tone={t.kind === "charge" ? "brass" : t.kind === "grant" ? "ok" : "neutral"}>{t.kind}</Badge></td>
              <td className="text-ink-300">{t.note}</td>
              <td className={`text-right timecode ${t.amount_micros < 0 ? "text-ink-200" : "text-ok"}`}>{formatMicros(t.amount_micros, { precise: true })}</td>
            </tr>
          ))}
          {!tx?.length && <tr><td className="py-3 text-ink-500">No transactions yet. Credits are added by a platform administrator (Stripe billing arrives in Phase 3).</td></tr>}
        </tbody>
      </table>
      <SectionTitle>Service usage (admins)</SectionTitle>
      <table className="w-full text-[13px]"><tbody>
        {(usage ?? []).map((u, i) => (
          <tr key={i} className="border-b border-ink-850"><td className="py-1.5 timecode text-ink-400 w-44">{new Date(u.created_at).toLocaleString("en-GB")}</td><td>{u.service}</td><td className="text-ink-400">{u.operation}</td><td className="text-right timecode">{formatMicros(u.cost_micros, { precise: true })}</td></tr>
        ))}
      </tbody></table>
    </div>
  );
}
