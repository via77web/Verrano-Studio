"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, ClientApiError } from "@/lib/client-api";
import { Badge, Button, Field, Input, Notice, Select, Textarea } from "@/components/ui/primitives";

export function CreditAdjust({ workspaces }: { workspaces: { id: string; name: string }[] }) {
  const router = useRouter();
  const [ws, setWs] = useState(workspaces[0]?.id ?? "");
  const [amount, setAmount] = useState("10");
  const [note, setNote] = useState("Local testing credit");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setMsg(null);
      try {
        await api("/api/admin/credits", { method: "POST", json: { workspaceId: ws, amountUsd: Number(amount), note, requestKey: crypto.randomUUID() } });
        setMsg({ tone: "ok", text: `Adjusted by $${Number(amount).toFixed(2)}.` }); router.refresh();
      } catch (x) { setMsg({ tone: "err", text: x instanceof ClientApiError ? x.message : (x as Error).message }); }
      finally { setBusy(false); }
    }}>
      <Field label="Workspace"><Select value={ws} onChange={(e) => setWs(e.target.value)}>{workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select></Field>
      <Field label="Amount (USD, negative to deduct)"><Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-32" /></Field>
      <Field label="Reason"><Input value={note} onChange={(e) => setNote(e.target.value)} minLength={3} maxLength={300} className="w-72" /></Field>
      <Button type="submit" loading={busy}>Apply</Button>
      {msg && <div className="w-full"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
    </form>
  );
}

interface ModelRow { id: string; display_name: string; provider_id: string; mode: string; enabled: boolean; pricing: unknown; pricing_source: string | null; pricing_verified_at: string | null }

function ModelLine({ m }: { m: ModelRow }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [json, setJson] = useState(JSON.stringify(m.pricing, null, 2));
  const [source, setSource] = useState(m.pricing_source ?? "");
  const [err, setErr] = useState<string | null>(null);
  const path = `/api/admin/models/${m.id.split("/").map(encodeURIComponent).join("/")}`;
  async function patch(body: unknown) {
    setErr(null);
    try { await api(path, { method: "PATCH", json: body }); router.refresh(); setOpen(false); }
    catch (x) { setErr(x instanceof ClientApiError ? x.message : (x as Error).message); }
  }
  return (
    <li className="border-b border-ink-850 py-2">
      <div className="flex items-center gap-3 text-[13px]">
        <Badge tone={m.enabled ? "ok" : "neutral"}>{m.enabled ? "On" : "Off"}</Badge>
        <span>{m.display_name}</span><span className="timecode text-ink-500 text-[11px]">{m.id}</span>
        <span className="text-ink-500 text-[12px]">{m.mode}</span>
        <span className="ml-auto text-[12px] text-ink-500">Prices checked {m.pricing_verified_at ?? "never"}</span>
        <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)}>Pricing</Button>
        <Button size="sm" variant="secondary" onClick={() => void patch({ enabled: !m.enabled })}>{m.enabled ? "Disable" : "Enable"}</Button>
      </div>
      {open && (
        <div className="mt-2 grid grid-cols-[1fr_280px] gap-3">
          <Field label="Pricing JSON (micro-USD per generated second)" hint={'{"per_second":{"720p":{"silent":100000,"audio":150000}}}'}><Textarea rows={6} value={json} onChange={(e) => setJson(e.target.value)} className="timecode text-[12px]" /></Field>
          <div className="flex flex-col gap-2">
            <Field label="Source URL"><Input value={source} onChange={(e) => setSource(e.target.value)} /></Field>
            <Button size="sm" onClick={() => { let parsed: unknown; try { parsed = JSON.parse(json); } catch { setErr("Pricing is not valid JSON"); return; } void patch({ pricing: parsed, pricingSource: source || undefined }); }}>Save pricing</Button>
          </div>
        </div>
      )}
      {err && <p role="alert" className="text-err text-[12px] mt-1">{err}</p>}
    </li>
  );
}

export function ModelControls({ models }: { models: ModelRow[] }) {
  return <ul>{models.map((m) => <ModelLine key={m.id} m={m} />)}</ul>;
}
