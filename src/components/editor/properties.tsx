"use client";
import { Field, Input, Select, Textarea } from "@/components/ui/primitives";
import type { Clip } from "@/lib/domain/timeline";
import { findClip, formatTimecode, useEditor } from "./store";

function Num({ label, value, onChange, min, max, step = 1, suffix }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; suffix?: string }) {
  return (
    <Field label={label} hint={suffix}>
      <div className="flex items-center gap-2">
        <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="flex-1 accent-[var(--color-brass-500)]" aria-label={label} />
        <Input type="number" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-20 h-7 text-xs" aria-label={`${label} value`} />
      </div>
    </Field>
  );
}

export function Properties() {
  const timeline = useEditor((s) => s.timeline);
  const selected = useEditor((s) => s.selectedClipId);
  const commit = useEditor((s) => s.commit);
  const found = findClip(timeline, selected);
  if (!found) return <div className="p-4 text-[13px] text-ink-400">Select a clip on the timeline to edit its properties.</div>;
  const { clip, track } = found;

  /** Each property change is one undo step. */
  const update = (fn: (c: Clip) => void) => commit((t) => { const f = findClip(t, clip.id); if (f) fn(f.clip); return t; });

  return (
    <div className="p-4 space-y-4 text-[13px]">
      <div>
        <div className="text-[11px] uppercase tracking-[0.08em] text-ink-400">{track.name} · {clip.kind}</div>
        <div className="timecode text-ink-200 mt-1">{formatTimecode(clip.startMs)} → {formatTimecode(clip.startMs + clip.durationMs)}</div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Start (s)"><Input type="number" step={0.04} min={0} value={(clip.startMs / 1000).toFixed(2)} onChange={(e) => update((c) => { c.startMs = Number(e.target.value) * 1000; })} /></Field>
        <Field label="Duration (s)"><Input type="number" step={0.04} min={0.1} value={(clip.durationMs / 1000).toFixed(2)} onChange={(e) => update((c) => { c.durationMs = Number(e.target.value) * 1000; })} /></Field>
      </div>

      {(clip.kind === "video" || clip.kind === "image") && (
        <>
          {clip.kind === "video" && <Field label="Source in (s)"><Input type="number" step={0.04} min={0} value={(clip.inMs / 1000).toFixed(2)} onChange={(e) => update((c) => { if (c.kind === "video") c.inMs = Math.max(0, Number(e.target.value) * 1000); })} /></Field>}
          <Num label="Speed" suffix="×" min={0.25} max={4} step={0.05} value={clip.props.speed} onChange={(v) => update((c) => { if (c.kind === "video" || c.kind === "image") c.props.speed = v; })} />
          <Num label="Opacity" min={0} max={1} step={0.05} value={clip.props.opacity} onChange={(v) => update((c) => { if (c.kind === "video" || c.kind === "image") c.props.opacity = v; })} />
          {clip.kind === "video" && <Num label="Volume" min={0} max={2} step={0.05} value={clip.props.volume} onChange={(v) => update((c) => { if (c.kind === "video") c.props.volume = v; })} />}
          <div className="grid grid-cols-2 gap-2">
            <Field label="Fit"><Select value={clip.props.fit} onChange={(e) => update((c) => { if (c.kind === "video" || c.kind === "image") c.props.fit = e.target.value as "cover" | "contain"; })}><option value="cover">Fill (crop)</option><option value="contain">Fit (letterbox)</option></Select></Field>
            <Field label="Transition in">
              <Select value={clip.props.transitionIn.type} onChange={(e) => update((c) => { if (c.kind === "video" || c.kind === "image") c.props.transitionIn = { type: e.target.value as "cut", durationMs: e.target.value === "cut" ? 0 : Math.max(300, c.props.transitionIn.durationMs || 500) }; })}>
                <option value="cut">Cut</option><option value="crossfade">Crossfade</option><option value="fade_black">Dip from black</option><option value="wipe_left">Wipe</option><option value="slide_left">Slide</option>
              </Select>
            </Field>
          </div>
          {clip.props.transitionIn.type !== "cut" && <Num label="Transition length" suffix="ms" min={100} max={3000} step={50} value={clip.props.transitionIn.durationMs} onChange={(v) => update((c) => { if (c.kind === "video" || c.kind === "image") c.props.transitionIn.durationMs = v; })} />}
          <div className="grid grid-cols-2 gap-2">
            <Field label="Fade in (ms)"><Input type="number" min={0} max={5000} step={100} value={clip.props.fadeInMs} onChange={(e) => update((c) => { if (c.kind === "video" || c.kind === "image") c.props.fadeInMs = Number(e.target.value); })} /></Field>
            <Field label="Fade out (ms)"><Input type="number" min={0} max={5000} step={100} value={clip.props.fadeOutMs} onChange={(e) => update((c) => { if (c.kind === "video" || c.kind === "image") c.props.fadeOutMs = Number(e.target.value); })} /></Field>
          </div>
          <div className="pt-2 border-t border-ink-800 space-y-2">
            <div className="text-[11px] uppercase tracking-[0.08em] text-ink-400">Colour</div>
            <Num label="Brightness" min={-0.5} max={0.5} step={0.01} value={clip.props.colour.brightness} onChange={(v) => update((c) => { if (c.kind === "video" || c.kind === "image") c.props.colour.brightness = v; })} />
            <Num label="Contrast" min={0.5} max={1.5} step={0.01} value={clip.props.colour.contrast} onChange={(v) => update((c) => { if (c.kind === "video" || c.kind === "image") c.props.colour.contrast = v; })} />
            <Num label="Saturation" min={0} max={2} step={0.01} value={clip.props.colour.saturation} onChange={(v) => update((c) => { if (c.kind === "video" || c.kind === "image") c.props.colour.saturation = v; })} />
          </div>
        </>
      )}

      {clip.kind === "text" && (
        <>
          <Field label="Text"><Textarea rows={3} maxLength={300} value={clip.props.text} onChange={(e) => update((c) => { if (c.kind === "text") c.props.text = e.target.value || " "; })} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Colour"><Input type="color" value={clip.props.color} onChange={(e) => update((c) => { if (c.kind === "text") c.props.color = e.target.value.toUpperCase(); })} className="h-8 p-1" /></Field>
            <Field label="Animation"><Select value={clip.props.animation} onChange={(e) => update((c) => { if (c.kind === "text") c.props.animation = e.target.value as "none" | "fade"; })}><option value="fade">Fade</option><option value="none">None</option></Select></Field>
          </div>
          <Num label="Size" suffix="% of height" min={1} max={20} step={0.5} value={clip.props.fontSizePct} onChange={(v) => update((c) => { if (c.kind === "text") c.props.fontSizePct = v; })} />
          <Num label="Horizontal" min={0} max={1} step={0.01} value={clip.props.x} onChange={(v) => update((c) => { if (c.kind === "text") c.props.x = v; })} />
          <Num label="Vertical" min={0} max={1} step={0.01} value={clip.props.y} onChange={(v) => update((c) => { if (c.kind === "text") c.props.y = v; })} />
          <label className="flex items-center gap-2 text-ink-300"><input type="checkbox" checked={clip.props.box} onChange={(e) => update((c) => { if (c.kind === "text") c.props.box = e.target.checked; })} className="accent-[var(--color-brass-500)]" />Background box</label>
        </>
      )}

      {clip.kind === "overlay" && (
        <>
          <Num label="Width" suffix="% of frame" min={1} max={100} step={1} value={clip.props.widthPct} onChange={(v) => update((c) => { if (c.kind === "overlay") c.props.widthPct = v; })} />
          <Num label="Horizontal" min={0} max={1} step={0.01} value={clip.props.x} onChange={(v) => update((c) => { if (c.kind === "overlay") c.props.x = v; })} />
          <Num label="Vertical" min={0} max={1} step={0.01} value={clip.props.y} onChange={(v) => update((c) => { if (c.kind === "overlay") c.props.y = v; })} />
          <Num label="Opacity" min={0} max={1} step={0.05} value={clip.props.opacity} onChange={(v) => update((c) => { if (c.kind === "overlay") c.props.opacity = v; })} />
          <p className="text-[12px] text-ink-500">Logos keep their original proportions; width sets the scale.</p>
        </>
      )}

      {clip.kind === "audio" && (
        <>
          <Num label="Volume" min={0} max={2} step={0.05} value={clip.props.volume} onChange={(v) => update((c) => { if (c.kind === "audio") c.props.volume = v; })} />
          <Field label="Source in (s)"><Input type="number" step={0.1} min={0} value={(clip.inMs / 1000).toFixed(1)} onChange={(e) => update((c) => { if (c.kind === "audio") c.inMs = Math.max(0, Number(e.target.value) * 1000); })} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Fade in (ms)"><Input type="number" min={0} max={10000} step={100} value={clip.props.fadeInMs} onChange={(e) => update((c) => { if (c.kind === "audio") c.props.fadeInMs = Number(e.target.value); })} /></Field>
            <Field label="Fade out (ms)"><Input type="number" min={0} max={10000} step={100} value={clip.props.fadeOutMs} onChange={(e) => update((c) => { if (c.kind === "audio") c.props.fadeOutMs = Number(e.target.value); })} /></Field>
          </div>
          {track.kind === "music" && <label className="flex items-center gap-2 text-ink-300"><input type="checkbox" checked={clip.props.duckUnderVoice} onChange={(e) => update((c) => { if (c.kind === "audio") c.props.duckUnderVoice = e.target.checked; })} className="accent-[var(--color-brass-500)]" />Duck under voiceover (applied on export)</label>}
        </>
      )}
    </div>
  );
}
