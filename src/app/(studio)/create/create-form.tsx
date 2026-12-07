"use client";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Sparkles, LayoutTemplate, SplitSquareHorizontal } from "lucide-react";
import { api, ClientApiError } from "@/lib/client-api";
import { Button, Field, Input, Notice, PageHeader, Select, Textarea, Badge } from "@/components/ui/primitives";
import { ASPECT_RATIOS, DURATION_PRESETS_S, type AspectRatio, type QualityTier } from "@/lib/domain/cinematic";
import { cn } from "@/lib/cn";

interface TemplateOption { slug: string; name: string; category: string; durationS: number; aspectRatio: AspectRatio; description: string }

const TIERS: { id: QualityTier; label: string; note: string }[] = [
  { id: "economy", label: "Economy", note: "Lowest cost per second" },
  { id: "balanced", label: "Balanced", note: "Good quality, sensible cost" },
  { id: "professional", label: "Professional", note: "Highest-quality model at 1080p" },
  { id: "cinematic", label: "Cinematic", note: "Top model with native audio" },
];

const ASPECT_NOTES: Record<AspectRatio, string> = { "16:9": "YouTube, cinematic", "9:16": "Reels, TikTok, Shorts", "1:1": "Social feed", "4:5": "Instagram, Facebook", "21:9": "Widescreen" };

export function CreateForm({ brandKits, templates, directorAvailable, initialTemplate, free = false }: {
  brandKits: { id: string; name: string }[]; templates: TemplateOption[]; directorAvailable: boolean; initialTemplate: string | null; free?: boolean;
}) {
  const router = useRouter();
  const init = templates.find((t) => t.slug === initialTemplate);
  const [name, setName] = useState(init ? init.name : "");
  const [brief, setBrief] = useState("");
  const [subject, setSubject] = useState("");
  const [template, setTemplate] = useState<string>(init?.slug ?? "");
  const [duration, setDuration] = useState<number>(init?.durationS ?? 30);
  const [aspect, setAspect] = useState<AspectRatio>(init?.aspectRatio ?? "16:9");
  const [tier, setTier] = useState<QualityTier>("balanced");
  const [brandKitId, setBrandKitId] = useState<string>("");
  const [transform, setTransform] = useState(Boolean(init && init.category === "Transformation"));
  const [structureLock, setStructureLock] = useState(true);
  const [transformNotes, setTransformNotes] = useState("");
  const [spendLimit, setSpendLimit] = useState<string>("25");
  const [source, setSource] = useState<"ai_director" | "template">(directorAvailable ? "ai_director" : "template");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const byCategory = useMemo(() => {
    const m = new Map<string, TemplateOption[]>();
    for (const t of templates) m.set(t.category, [...(m.get(t.category) ?? []), t]);
    return [...m.entries()];
  }, [templates]);

  function pickTemplate(slug: string) {
    setTemplate(slug);
    const t = templates.find((x) => x.slug === slug);
    if (t) {
      setDuration(t.durationS); setAspect(t.aspectRatio);
      if (!name) setName(t.name);
      if (t.category === "Transformation") setTransform(true);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (source === "template" && !template) { setError("Choose a template, or switch to the AI Director."); return; }
    if (source === "ai_director" && brief.trim().length < 10) { setError("Describe the video in a sentence or two so the AI Director has something to work with."); return; }
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>("/api/projects", {
        method: "POST",
        json: {
          name: name.trim() || "Untitled video", brief: brief.trim(), targetDurationS: duration, aspectRatio: aspect, qualityTier: tier,
          brandKitId: brandKitId || null, spendLimitUsd: free || spendLimit === "" ? null : Number(spendLimit),
          transformation: transform ? { structureLock, notes: transformNotes } : null,
        },
      });
      try {
        await api(`/api/projects/${id}/director`, { method: "POST", json: { source, templateSlug: template || undefined, subject } });
      } catch (err) {
        // project exists; show the storyboard page with the error rather than losing the project
        router.push(`/projects/${id}?directorError=${encodeURIComponent((err as Error).message)}`);
        return;
      }
      router.push(`/projects/${id}`);
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : "Could not create the project.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="px-8 py-7 max-w-6xl">
      <PageHeader title="Create video" description={free ? "Pick a template, then add your own photos and clips to each scene. Everything is made on this computer, for free." : "Describe the idea. The AI Director turns it into a storyboard you can edit before any credits are spent."}
        actions={<Button type="submit" variant="primary" loading={busy}>{source === "ai_director" ? "Direct storyboard" : "Build storyboard"}</Button>} />
      <div className="grid grid-cols-[1fr_340px] max-lg:grid-cols-1 gap-8">
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Storyboard source">
            {[
              { id: "ai_director" as const, icon: Sparkles, title: "AI Director", body: directorAvailable ? "Creative concept, script, shots, camera and lighting from your brief." : free ? "Not in the free version." : "Needs ANTHROPIC_API_KEY on the server.", disabled: !directorAvailable },
              { id: "template" as const, icon: LayoutTemplate, title: "Template", body: "A proven scene structure you fill in. No AI call.", disabled: false },
            ].map((o) => (
              <button type="button" key={o.id} role="radio" aria-checked={source === o.id} disabled={o.disabled} onClick={() => setSource(o.id)}
                className={cn("text-left border rounded-md px-4 py-3 transition-colors disabled:opacity-50",
                  source === o.id ? "border-brass-500 bg-brass-500/5" : "border-ink-700 hover:border-ink-600 bg-ink-900")}>
                <div className="flex items-center gap-2 text-[14px] font-medium"><o.icon className="size-4 text-brass-500" />{o.title}</div>
                <p className="mt-1 text-[12px] text-ink-400">{o.body}</p>
              </button>
            ))}
          </div>

          <Field label="Project name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Office kitchen wrap — spring campaign" maxLength={160} /></Field>
          <Field label="Brief" hint={`${brief.length}/4000`}>
            <Textarea rows={5} value={brief} onChange={(e) => setBrief(e.target.value)} maxLength={4000}
              placeholder="Create a 60-second premium commercial showing how an outdated office kitchen is transformed using architectural vinyl wrapping." />
          </Field>
          {source === "template" && <Field label="Subject" hint="Used to fill the template's shots"><Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="a 1990s office kitchen with beige laminate cabinets" maxLength={300} /></Field>}

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-300">Template {source === "ai_director" && <span className="normal-case tracking-normal text-ink-500">(optional structure for the Director)</span>}</span>
              {template && <button type="button" className="text-[12px] text-ink-400 hover:text-ink-100" onClick={() => setTemplate("")}>Clear</button>}
            </div>
            <div className="space-y-3 max-h-80 overflow-auto scroll-quiet pr-1">
              {byCategory.map(([cat, list]) => (
                <div key={cat}>
                  <div className="text-[11px] text-ink-500 mb-1">{cat}</div>
                  <div className="grid grid-cols-2 max-sm:grid-cols-1 gap-1.5">
                    {list.map((t) => (
                      <button type="button" key={t.slug} onClick={() => pickTemplate(t.slug)}
                        className={cn("text-left px-3 py-2 rounded-sm border text-[13px] transition-colors",
                          template === t.slug ? "border-brass-500 bg-brass-500/5" : "border-ink-800 bg-ink-900 hover:border-ink-600")}>
                        <div className="flex justify-between gap-2"><span className="truncate">{t.name}</span><span className="timecode text-ink-500">{t.durationS}s · {t.aspectRatio}</span></div>
                        <div className="text-[12px] text-ink-500 truncate">{t.description}</div>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <aside className="space-y-5">
          <Field label="Duration" hint={`${duration} s · max 60`}>
            <div className="flex flex-wrap gap-1">
              {DURATION_PRESETS_S.map((d) => (
                <button type="button" key={d} onClick={() => setDuration(d)} className={cn("h-7 px-2.5 rounded-sm border text-[12px] timecode", duration === d ? "border-brass-500 text-brass-400" : "border-ink-700 text-ink-300 hover:border-ink-600")}>{d}s</button>
              ))}
              <Input type="number" min={1} max={60} value={duration} onChange={(e) => setDuration(Math.max(1, Math.min(60, Number(e.target.value) || 1)))} className="w-16 h-7" aria-label="Custom duration in seconds" />
            </div>
          </Field>
          <Field label="Aspect ratio">
            <div className="grid grid-cols-5 gap-1">
              {ASPECT_RATIOS.map((a) => {
                const [w, h] = a.split(":").map(Number);
                return (
                  <button type="button" key={a} onClick={() => setAspect(a)} title={ASPECT_NOTES[a]}
                    className={cn("flex flex-col items-center gap-1 py-2 rounded-sm border text-[11px] timecode", aspect === a ? "border-brass-500 text-brass-400" : "border-ink-700 text-ink-300 hover:border-ink-600")}>
                    <span className="border border-current rounded-[2px]" style={{ width: (w / Math.max(w, h)) * 22, height: (h / Math.max(w, h)) * 22 }} />
                    {a}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-[12px] text-ink-500">{ASPECT_NOTES[aspect]}</p>
          </Field>
          {!free && <Field label="Generation mode">
            <div className="space-y-1">
              {TIERS.map((t) => (
                <label key={t.id} className={cn("flex items-center justify-between px-3 py-2 rounded-sm border cursor-pointer text-[13px]", tier === t.id ? "border-brass-500 bg-brass-500/5" : "border-ink-800 hover:border-ink-600")}>
                  <span><input type="radio" name="tier" className="sr-only" checked={tier === t.id} onChange={() => setTier(t.id)} />{t.label}</span>
                  <span className="text-[12px] text-ink-500">{t.note}</span>
                </label>
              ))}
            </div>
          </Field>}
          <Field label="Brand kit">
            <Select value={brandKitId} onChange={(e) => setBrandKitId(e.target.value)}>
              <option value="">None</option>
              {brandKits.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
            </Select>
          </Field>
          <div className="border border-ink-800 rounded-md p-3 space-y-3">
            <label className="flex items-center justify-between text-[13px] cursor-pointer">
              <span className="flex items-center gap-2"><SplitSquareHorizontal className="size-4 text-brass-500" />Before-and-after transformation</span>
              <input type="checkbox" checked={transform} onChange={(e) => setTransform(e.target.checked)} className="accent-[var(--color-brass-500)]" />
            </label>
            {transform && (
              <>
                <label className="flex items-start gap-2 text-[12px] text-ink-300 cursor-pointer">
                  <input type="checkbox" checked={structureLock} onChange={(e) => setStructureLock(e.target.checked)} className="mt-0.5 accent-[var(--color-brass-500)]" />
                  <span><span className="text-ink-100">Structure Lock</span> — keep room geometry, windows, appliances, handles, furniture and camera composition; change only surfaces.</span>
                </label>
                <Textarea rows={3} value={transformNotes} onChange={(e) => setTransformNotes(e.target.value)} placeholder="Wrap the cabinet doors in matte charcoal woodgrain vinyl; worktops stay white." maxLength={2000} />
                <p className="text-[12px] text-ink-500">{free ? "On the storyboard, add a before photo and an after photo to a scene. The after photo wipes in over the before." : "Upload before/after photos on the storyboard to drive image-to-video shots."}</p>
              </>
            )}
          </div>
          {free ? (
            <p className="text-[12px] text-ink-500 flex gap-1.5"><Badge tone="brass">Free</Badge>No online services. Nothing is charged.</p>
          ) : (<>
            <Field label="Project spending limit" hint="USD, blank for none">
              <Input type="number" min={0} step="0.5" value={spendLimit} onChange={(e) => setSpendLimit(e.target.value)} />
            </Field>
            <p className="text-[12px] text-ink-500 flex gap-1.5"><Badge tone="brass">No spend yet</Badge>You approve the cost of each generation first.</p>
          </>)}
          {error && <Notice tone="err">{error}</Notice>}
        </aside>
      </div>
    </form>
  );
}
