"use client";
import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { api, ClientApiError } from "@/lib/client-api";
import { useAssetUrl } from "@/components/media/use-asset-url";
import { UploadButton } from "@/components/media/uploader";
import { Button, Empty, Field, Input, Notice, SectionTitle, Select, Textarea } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";

type Position = "top-left" | "top-right" | "bottom-left" | "bottom-right";
interface Kit {
  name: string; primaryLogoAssetId: string | null; secondaryLogoAssetId: string | null; iconAssetId: string | null;
  primaryColors: string[]; secondaryColors: string[]; fontHeading: string | null; fontBody: string | null;
  toneOfVoice: string | null; guidelines: string | null; website: string | null; contactDetails: string | null;
  tagline: string | null; defaultCta: string | null; watermark: { enabled: boolean; position: Position; opacity: number };
}
interface Row {
  id: string; name: string; primary_logo_asset_id: string | null; secondary_logo_asset_id: string | null; icon_asset_id: string | null;
  primary_colors: string[]; secondary_colors: string[]; font_heading: string | null; font_body: string | null; tone_of_voice: string | null;
  guidelines: string | null; website: string | null; contact_details: string | null; tagline: string | null; default_cta: string | null;
  watermark: Kit["watermark"];
}
const EMPTY: Kit = {
  name: "New brand kit", primaryLogoAssetId: null, secondaryLogoAssetId: null, iconAssetId: null, primaryColors: ["#C9A227"], secondaryColors: [],
  fontHeading: null, fontBody: null, toneOfVoice: null, guidelines: null, website: null, contactDetails: null, tagline: null, defaultCta: null,
  watermark: { enabled: false, position: "bottom-right", opacity: 0.8 },
};
const rowToKit = (r: Row): Kit => ({
  name: r.name, primaryLogoAssetId: r.primary_logo_asset_id, secondaryLogoAssetId: r.secondary_logo_asset_id, iconAssetId: r.icon_asset_id,
  primaryColors: r.primary_colors, secondaryColors: r.secondary_colors, fontHeading: r.font_heading, fontBody: r.font_body,
  toneOfVoice: r.tone_of_voice, guidelines: r.guidelines, website: r.website, contactDetails: r.contact_details, tagline: r.tagline,
  defaultCta: r.default_cta, watermark: r.watermark,
});
const nz = (s: string) => (s.trim() ? s : null);

function LogoSlot({ label, id, onChange }: { label: string; id: string | null; onChange: (id: string | null) => void }) {
  const url = useAssetUrl(id);
  return (
    <div className="border border-ink-800 rounded-md p-3 bg-ink-900">
      <div className="text-[11px] uppercase tracking-[0.08em] text-ink-400 mb-2">{label}</div>
      <div className="h-20 grid place-items-center bg-[repeating-conic-gradient(#1c1c1f_0_25%,#141416_0_50%)] bg-[length:16px_16px] rounded-sm mb-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt={label} className="max-h-16 max-w-full object-contain" /> : <span className="text-[12px] text-ink-500">None</span>}
      </div>
      <div className="flex gap-2">
        <UploadButton kind="logo" label={id ? "Replace" : "Upload"} onUploaded={onChange} />
        {id && <Button size="sm" variant="ghost" onClick={() => onChange(null)}>Remove</Button>}
      </div>
    </div>
  );
}

function Colours({ label, value, onChange }: { label: string; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <Field label={label} hint="Up to six">
      <div className="flex flex-wrap items-center gap-2">
        {value.map((c, i) => (
          <span key={i} className="inline-flex items-center gap-1 border border-ink-700 rounded-sm pl-1 pr-1.5 h-8">
            <input type="color" aria-label={`${label} ${i + 1}`} value={c} onChange={(e) => onChange(value.map((x, j) => (j === i ? e.target.value.toUpperCase() : x)))} className="size-6 bg-transparent cursor-pointer" />
            <span className="timecode text-[12px]">{c}</span>
            <button type="button" aria-label="Remove colour" onClick={() => onChange(value.filter((_, j) => j !== i))} className="text-ink-500 hover:text-ink-200"><X className="size-3" /></button>
          </span>
        ))}
        {value.length < 6 && <Button type="button" size="sm" variant="ghost" onClick={() => onChange([...value, "#FFFFFF"])}><Plus className="size-3.5" />Add</Button>}
      </div>
    </Field>
  );
}

export function BrandKits() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [sel, setSel] = useState<string | "new" | null>(null);
  const [kit, setKit] = useState<Kit>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const apply = useCallback((list: Row[], selectId?: string) => {
    setRows(list);
    const pick = list.find((k) => k.id === selectId) ?? list[0];
    if (pick) { setSel(pick.id); setKit(rowToKit(pick)); } else { setSel(null); }
  }, []);
  async function load(selectId?: string) {
    apply((await api<{ brandKits: Row[] }>("/api/brand-kits")).brandKits, selectId);
  }
  useEffect(() => {
    api<{ brandKits: Row[] }>("/api/brand-kits").then((r) => apply(r.brandKits)).catch((e: Error) => setMsg({ tone: "err", text: e.message }));
  }, [apply]);

  const set = <K extends keyof Kit>(k: K, v: Kit[K]) => setKit((x) => ({ ...x, [k]: v }));

  async function save() {
    setBusy(true); setMsg(null);
    try {
      if (sel === "new") { const r = await api<{ id: string }>("/api/brand-kits", { method: "POST", json: kit }); await load(r.id); }
      else if (sel) { await api(`/api/brand-kits/${sel}`, { method: "PUT", json: kit }); await load(sel); }
      setMsg({ tone: "ok", text: "Saved." });
    } catch (e) { setMsg({ tone: "err", text: e instanceof ClientApiError ? e.message : (e as Error).message }); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!sel || sel === "new" || !window.confirm(`Delete “${kit.name}”? Projects using it keep their settings but lose the kit link.`)) return;
    await api(`/api/brand-kits/${sel}`, { method: "DELETE" });
    await load();
  }

  return (
    <div className="grid grid-cols-[220px_1fr] gap-8">
      <aside>
        <ul className="flex flex-col gap-px mb-3">
          {rows?.map((r) => (
            <li key={r.id}>
              <button onClick={() => { setSel(r.id); setKit(rowToKit(r)); setMsg(null); }}
                className={cn("w-full text-left h-9 px-3 rounded-sm text-[13px] flex items-center gap-2", sel === r.id ? "bg-ink-800 text-ink-100" : "text-ink-300 hover:bg-ink-850")}>
                <span className="flex -space-x-1">{r.primary_colors.slice(0, 3).map((c) => <span key={c} className="size-3 rounded-full border border-ink-950" style={{ background: c }} />)}</span>
                <span className="truncate">{r.name}</span>
              </button>
            </li>
          ))}
        </ul>
        <Button size="sm" variant="secondary" onClick={() => { setSel("new"); setKit(EMPTY); setMsg(null); }}><Plus className="size-3.5" />New brand kit</Button>
      </aside>

      {!sel ? (
        <Empty title="No brand kits yet" action={<Button onClick={() => { setSel("new"); setKit(EMPTY); }}>Create a brand kit</Button>}>Add your logo, colours and tone so every video stays on brand.</Empty>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="flex flex-col gap-6">
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          <Field label="Name"><Input value={kit.name} onChange={(e) => set("name", e.target.value)} required maxLength={120} /></Field>

          <section>
            <SectionTitle>Logos</SectionTitle>
            <div className="grid grid-cols-3 gap-3">
              <LogoSlot label="Primary logo" id={kit.primaryLogoAssetId} onChange={(v) => set("primaryLogoAssetId", v)} />
              <LogoSlot label="Secondary logo" id={kit.secondaryLogoAssetId} onChange={(v) => set("secondaryLogoAssetId", v)} />
              <LogoSlot label="Icon" id={kit.iconAssetId} onChange={(v) => set("iconAssetId", v)} />
            </div>
          </section>

          <section className="grid grid-cols-2 gap-4">
            <Colours label="Primary colours" value={kit.primaryColors} onChange={(v) => set("primaryColors", v)} />
            <Colours label="Secondary colours" value={kit.secondaryColors} onChange={(v) => set("secondaryColors", v)} />
            <Field label="Heading font" hint="Name only; rendering uses the worker's installed font"><Input value={kit.fontHeading ?? ""} onChange={(e) => set("fontHeading", nz(e.target.value))} /></Field>
            <Field label="Body font"><Input value={kit.fontBody ?? ""} onChange={(e) => set("fontBody", nz(e.target.value))} /></Field>
            <Field label="Tagline"><Input value={kit.tagline ?? ""} onChange={(e) => set("tagline", nz(e.target.value))} /></Field>
            <Field label="Default call to action"><Input value={kit.defaultCta ?? ""} onChange={(e) => set("defaultCta", nz(e.target.value))} placeholder="Book a free consultation" /></Field>
            <Field label="Website"><Input value={kit.website ?? ""} onChange={(e) => set("website", nz(e.target.value))} /></Field>
            <Field label="Contact details"><Input value={kit.contactDetails ?? ""} onChange={(e) => set("contactDetails", nz(e.target.value))} /></Field>
          </section>

          <Field label="Tone of voice" hint="The AI Director uses this when writing captions and on-screen text"><Textarea rows={3} value={kit.toneOfVoice ?? ""} onChange={(e) => set("toneOfVoice", nz(e.target.value))} /></Field>
          <Field label="Brand guidelines"><Textarea rows={4} value={kit.guidelines ?? ""} onChange={(e) => set("guidelines", nz(e.target.value))} /></Field>

          <section>
            <SectionTitle>Watermark</SectionTitle>
            <div className="flex flex-wrap items-end gap-4">
              <label className="flex items-center gap-2 text-[13px] h-9"><input type="checkbox" checked={kit.watermark.enabled} onChange={(e) => set("watermark", { ...kit.watermark, enabled: e.target.checked })} />Add primary logo as a watermark on export</label>
              <Field label="Position"><Select value={kit.watermark.position} onChange={(e) => set("watermark", { ...kit.watermark, position: e.target.value as Position })}>
                {(["top-left", "top-right", "bottom-left", "bottom-right"] as const).map((p) => <option key={p} value={p}>{p.replace("-", " ")}</option>)}
              </Select></Field>
              <Field label={`Opacity ${Math.round(kit.watermark.opacity * 100)}%`}><input type="range" min={0.1} max={1} step={0.05} value={kit.watermark.opacity} onChange={(e) => set("watermark", { ...kit.watermark, opacity: Number(e.target.value) })} className="w-40 accent-brass-500" /></Field>
            </div>
          </section>

          <div className="flex gap-2 pt-2 border-t border-ink-800">
            <Button type="submit" loading={busy}>{sel === "new" ? "Create brand kit" : "Save changes"}</Button>
            {sel !== "new" && <Button type="button" variant="danger" onClick={() => void remove()}><Trash2 className="size-3.5" />Delete</Button>}
          </div>
        </form>
      )}
    </div>
  );
}
