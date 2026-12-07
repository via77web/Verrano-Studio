"use client";
import { useState } from "react";
import { ChevronDown, Lock } from "lucide-react";
import { api } from "@/lib/client-api";
import { Badge, Button, Field, Input, Notice, Textarea } from "@/components/ui/primitives";
import { formatMicros, MICROS_PER_USD } from "@/lib/money";
import { UploadButton } from "@/components/media/uploader";
import type { ProjectDTO } from "./types";

const list = (v: string) => v.split(",").map((s) => s.trim()).filter(Boolean);

/** Creative direction summary + Visual Bible (continuity) + spend limit. */
export function PlanPanel({ project, projectId, onSaved }: { project: ProjectDTO; projectId: string; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const vb = project.visual_bible ?? {};
  const [palette, setPalette] = useState((vb.palette ?? []).join(", "));
  const [materials, setMaterials] = useState((vb.materials ?? []).join(", "));
  const [environment, setEnvironment] = useState(vb.environment ?? "");
  const [rules, setRules] = useState((vb.continuity_rules ?? []).join("\n"));
  const [locked, setLocked] = useState((vb.locked ?? []).join(", "));
  const [structureLock, setStructureLock] = useState(Boolean(vb.structureLock));
  const [limit, setLimit] = useState(project.spend_limit_micros === null ? "" : String(project.spend_limit_micros / MICROS_PER_USD));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const p = project.plan;

  async function save() {
    setBusy(true); setError(null);
    try {
      await api(`/api/projects/${projectId}`, {
        method: "PATCH",
        json: {
          spendLimitUsd: limit === "" ? null : Number(limit),
          visualBible: { palette: list(palette), materials: list(materials), environment, continuity_rules: rules.split("\n").map((s) => s.trim()).filter(Boolean), locked: list(locked), structureLock },
        },
      });
      onSaved();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <section className="border border-ink-800 rounded-md bg-ink-900">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="w-full flex items-center gap-3 px-4 py-3 text-left">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-300">Creative direction & Visual Bible</div>
          <div className="mt-1 text-[13px] text-ink-200 truncate">{p?.concept ?? project.brief ?? "No plan yet"}</div>
        </div>
        {structureLock && <Badge tone="brass"><Lock className="size-3" />Structure Lock</Badge>}
        {project.spend_limit_micros !== null && <Badge>Limit {formatMicros(project.spend_limit_micros)}</Badge>}
        <ChevronDown className={`size-4 text-ink-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="border-t border-ink-800 px-4 py-4 grid grid-cols-2 max-lg:grid-cols-1 gap-6">
          <dl className="text-[13px] space-y-2">
            {p ? ([
              ["Audience", p.target_audience], ["Objective", p.objective], ["Structure", p.story_structure], ["Visual direction", p.visual_direction],
              ["Colour grade", p.colour_grading], ["Emotion", p.emotional_direction], ["Sound", p.sound_design], ["Music", p.music_direction], ["Call to action", p.call_to_action],
            ] as const).map(([k, v]) => (
              <div key={k} className="grid grid-cols-[120px_1fr] gap-2"><dt className="text-ink-400">{k}</dt><dd className="text-ink-200">{v || "—"}</dd></div>
            )) : <p className="text-ink-400">Create a storyboard to see the creative direction.</p>}
          </dl>
          <div className="space-y-3">
            <Field label="Environment"><Input value={environment} onChange={(e) => setEnvironment(e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Palette"><Input value={palette} onChange={(e) => setPalette(e.target.value)} placeholder="charcoal, brass, warm white" /></Field>
              <Field label="Materials"><Input value={materials} onChange={(e) => setMaterials(e.target.value)} placeholder="matte woodgrain vinyl" /></Field>
            </div>
            <Field label="Locked elements" hint="never change between shots"><Input value={locked} onChange={(e) => setLocked(e.target.value)} placeholder="window positions, appliances, handles" /></Field>
            <Field label="Continuity rules" hint="one per line"><Textarea rows={3} value={rules} onChange={(e) => setRules(e.target.value)} /></Field>
            <label className="flex items-start gap-2 text-[12px] text-ink-300">
              <input type="checkbox" checked={structureLock} onChange={(e) => setStructureLock(e.target.checked)} className="mt-0.5 accent-[var(--color-brass-500)]" />
              <span><span className="text-ink-100">Structure Lock</span> — prompts insist geometry, fixtures and camera composition stay unchanged. Generative video cannot guarantee this; compare takes and use image-to-video with your own before/after photos for the closest match.</span>
            </label>
            <div className="flex items-end gap-2">
              <Field label="Spending limit (USD)" className="w-40"><Input type="number" min={0} step="0.5" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="None" /></Field>
              <Button variant="primary" onClick={save} loading={busy}>Save</Button>
            </div>
            <div className="flex flex-wrap gap-2 pt-2 border-t border-ink-800">
              <span className="text-[12px] text-ink-400 w-full">Reference library</span>
              {(["before", "after", "material", "texture"] as const).map((role) => (
                <UploadButton key={role} kind="image" projectId={projectId} referenceRole={role} label={`${role[0].toUpperCase()}${role.slice(1)} image`} onUploaded={() => onSaved()} />
              ))}
            </div>
            {error && <Notice tone="err">{error}</Notice>}
          </div>
        </div>
      )}
    </section>
  );
}
