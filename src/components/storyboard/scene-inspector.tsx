"use client";
import { useState } from "react";
import { Check, Copy, Sparkles, Trash2, Wand2, X } from "lucide-react";
import { api, ClientApiError } from "@/lib/client-api";
import { Badge, Button, Field, Input, Notice, Select, Textarea } from "@/components/ui/primitives";
import { CAMERA_LABELS, CAMERA_MOVEMENTS, LENSES, LIGHTING_PRESETS, SHOT_TYPES, TRANSITIONS, VISUAL_STYLES } from "@/lib/domain/cinematic";
import { formatMicros } from "@/lib/money";
import { useAssetUrl } from "@/components/media/use-asset-url";
import { UploadButton } from "@/components/media/uploader";
import { cn } from "@/lib/cn";
import { statusTone } from "./scene-card";
import type { JobDTO, ProjectDTO, SceneDTO, VariationDTO } from "./types";
import type { ModelOption } from "./studio";

const label = (s: string) => s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export function SceneInspector({ scene, project, models, jobs, enhanceModes, directorAvailable, free = false, totalMs, onChanged, onGenerate, onDeleted }: {
  scene: SceneDTO; project: ProjectDTO; models: ModelOption[]; jobs: JobDTO[]; enhanceModes: { id: string; label: string }[];
  directorAvailable: boolean; free?: boolean; totalMs: number; onChanged: () => void; onGenerate: () => void; onDeleted: () => void;
}) {
  const [draft, setDraft] = useState({
    title: scene.title, durationS: scene.duration_ms / 1000, mode: scene.mode, visualDescription: scene.visual_description,
    prompt: scene.prompt, negativePrompt: scene.negative_prompt, movement: scene.camera.movement ?? "static", lens: scene.camera.lens ?? "35mm",
    shot: scene.camera.shot ?? "medium", lighting: scene.lighting ?? "", style: scene.style ?? "", voiceover: scene.voiceover ?? "",
    onScreenText: scene.on_screen_text ?? "", transition: scene.transition, modelId: scene.model_id ?? "", lockedElements: scene.locked_elements.join(", "),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enhanceMode, setEnhanceMode] = useState(enhanceModes[0]?.id ?? "improve");
  const [enhancing, setEnhancing] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify({
    title: scene.title, durationS: scene.duration_ms / 1000, mode: scene.mode, visualDescription: scene.visual_description,
    prompt: scene.prompt, negativePrompt: scene.negative_prompt, movement: scene.camera.movement ?? "static", lens: scene.camera.lens ?? "35mm",
    shot: scene.camera.shot ?? "medium", lighting: scene.lighting ?? "", style: scene.style ?? "", voiceover: scene.voiceover ?? "",
    onScreenText: scene.on_screen_text ?? "", transition: scene.transition, modelId: scene.model_id ?? "", lockedElements: scene.locked_elements.join(", "),
  });
  const set = <K extends keyof typeof draft>(k: K, v: (typeof draft)[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const maxDuration = (60_000 - (totalMs - scene.duration_ms)) / 1000;
  const eligibleModels = models.filter((m) => m.mode === draft.mode);

  async function save() {
    setSaving(true); setError(null);
    try {
      await api(`/api/scenes/${scene.id}`, {
        method: "PATCH",
        json: {
          title: draft.title, durationMs: Math.round(draft.durationS * 1000), mode: draft.mode, visualDescription: draft.visualDescription,
          prompt: draft.prompt, negativePrompt: draft.negativePrompt,
          camera: { movement: draft.movement, lens: draft.lens, shot: draft.shot },
          lighting: draft.lighting || null, style: draft.style || null, voiceover: draft.voiceover || null,
          onScreenText: draft.onScreenText || null, transition: draft.transition, modelId: draft.modelId || null,
          lockedElements: draft.lockedElements.split(",").map((s) => s.trim()).filter(Boolean),
        },
      });
      onChanged();
    } catch (e) { setError(e instanceof ClientApiError ? e.message : (e as Error).message); }
    finally { setSaving(false); }
  }

  async function patch(json: Record<string, unknown>) {
    setError(null);
    try { await api(`/api/scenes/${scene.id}`, { method: "PATCH", json }); onChanged(); }
    catch (e) { setError((e as Error).message); }
  }

  async function enhance() {
    setEnhancing(true); setError(null);
    try {
      const r = await api<{ prompt: string }>("/api/prompt/enhance", { method: "POST", json: { prompt: draft.prompt || draft.visualDescription, mode: enhanceMode, modelHint: models.find((m) => m.id === draft.modelId)?.name } });
      set("prompt", r.prompt);
    } catch (e) { setError((e as Error).message); }
    finally { setEnhancing(false); }
  }

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center gap-2">
        <Input value={draft.title} onChange={(e) => set("title", e.target.value)} className="font-medium" aria-label="Scene title" />
        <Button size="sm" variant="ghost" title="Duplicate" aria-label="Duplicate scene" onClick={async () => { try { await api(`/api/scenes/${scene.id}`, { method: "POST" }); onChanged(); } catch (e) { setError((e as Error).message); } }}><Copy className="size-3.5" /></Button>
        <Button size="sm" variant="ghost" title="Delete" aria-label="Delete scene" onClick={async () => { if (!window.confirm("Delete this scene? Its generated clips stay in the media library.")) return; await api(`/api/scenes/${scene.id}`, { method: "DELETE" }); onDeleted(); }}><Trash2 className="size-3.5" /></Button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Field label="Duration" hint={`max ${maxDuration.toFixed(1)}s`}>
          <Input type="number" step={0.5} min={0.5} max={maxDuration} value={draft.durationS} onChange={(e) => set("durationS", Number(e.target.value))} />
        </Field>
        <Field label="Mode">
          <Select value={draft.mode} onChange={(e) => { set("mode", e.target.value as typeof draft.mode); set("modelId", ""); }}>
            <option value="text_to_video">Text to video</option>
            <option value="image_to_video">From my photo or clip</option>
          </Select>
        </Field>
      </div>

      <Field label="Visual description"><Textarea rows={3} value={draft.visualDescription} onChange={(e) => set("visualDescription", e.target.value)} /></Field>
      {!(free && draft.mode === "image_to_video") && <>
      <Field label="Generation prompt" hint="sent to the model with camera, lighting and continuity added">
        <Textarea rows={6} value={draft.prompt} onChange={(e) => set("prompt", e.target.value)} />
      </Field>
      {!free && <div className="flex gap-2">
        <Select value={enhanceMode} onChange={(e) => setEnhanceMode(e.target.value)} disabled={!directorAvailable} aria-label="Enhancement mode">
          {enhanceModes.map((m) => <option key={m.id} value={m.id}>{label(m.id)}</option>)}
        </Select>
        <Button size="sm" onClick={enhance} loading={enhancing} disabled={!directorAvailable} title={directorAvailable ? enhanceModes.find((m) => m.id === enhanceMode)?.label : "Needs ANTHROPIC_API_KEY"}><Sparkles className="size-3.5" />Enhance</Button>
      </div>}
      <Field label="Negative prompt"><Input value={draft.negativePrompt} onChange={(e) => set("negativePrompt", e.target.value)} placeholder="blurry, warped lines" /></Field>
      </>}

      <div className="grid grid-cols-3 gap-2">
        <Field label="Camera"><Select value={draft.movement} onChange={(e) => set("movement", e.target.value)}>{CAMERA_MOVEMENTS.map((m) => <option key={m} value={m}>{CAMERA_LABELS[m]}</option>)}</Select></Field>
        <Field label="Lens"><Select value={draft.lens} onChange={(e) => set("lens", e.target.value)}>{LENSES.map((m) => <option key={m} value={m}>{m.replace("_", " ")}</option>)}</Select></Field>
        <Field label="Shot"><Select value={draft.shot} onChange={(e) => set("shot", e.target.value)}>{SHOT_TYPES.map((m) => <option key={m} value={m}>{label(m)}</option>)}</Select></Field>
        <Field label="Lighting"><Select value={draft.lighting} onChange={(e) => set("lighting", e.target.value)}><option value="">Default</option>{LIGHTING_PRESETS.map((m) => <option key={m} value={m}>{label(m)}</option>)}</Select></Field>
        <Field label="Style"><Select value={draft.style} onChange={(e) => set("style", e.target.value)}><option value="">Project style</option>{VISUAL_STYLES.map((m) => <option key={m} value={m}>{label(m)}</option>)}</Select></Field>
        <Field label="Transition out"><Select value={draft.transition} onChange={(e) => set("transition", e.target.value)}>{TRANSITIONS.map((m) => <option key={m} value={m}>{label(m)}</option>)}</Select></Field>
      </div>

      <Field label="On-screen text" hint="rendered as crisp graphics, not AI"><Input value={draft.onScreenText} onChange={(e) => set("onScreenText", e.target.value)} maxLength={300} /></Field>
      <Field label="Voiceover line"><Textarea rows={2} value={draft.voiceover} onChange={(e) => set("voiceover", e.target.value)} /></Field>
      <Field label="Locked elements" hint="comma separated"><Input value={draft.lockedElements} onChange={(e) => set("lockedElements", e.target.value)} placeholder="window positions, tap, cabinet handles" /></Field>
      <Field label="Model">
        <Select value={draft.modelId} onChange={(e) => set("modelId", e.target.value)}>
          <option value="">{free ? (draft.mode === "image_to_video" ? "Automatic (your photo or clip)" : "Automatic (AI on this Mac if installed)") : `Automatic (${project.quality_tier})`}</option>
          {eligibleModels.map((m) => <option key={m.id} value={m.id}>{m.name} · {m.durations.join("/")}s{m.devOnly ? " · not AI" : ""}</option>)}
        </Select>
      </Field>

      {free && draft.mode === "text_to_video" && !eligibleModels.some((m) => !m.devOnly) && (
        <Notice tone="warn">This scene has no photo or clip, so it will be a coloured test pattern. Upload a photo or clip below.</Notice>
      )}
      <FramePicker scene={scene} projectId={project.id} onSet={(k, id) => {
        const toPhoto = Boolean(id) && k === "firstFrameAssetId" && scene.mode !== "image_to_video";
        if (toPhoto) { set("mode", "image_to_video"); set("modelId", ""); }
        void patch(toPhoto ? { [k]: id, mode: "image_to_video", modelId: null } : { [k]: id });
      }} />

      {error && <Notice tone="err">{error}</Notice>}
      <div className="flex gap-2 sticky bottom-0 bg-ink-900/95 py-2 -mx-4 px-4 border-t border-ink-800">
        <Button variant={dirty ? "primary" : "secondary"} disabled={!dirty} loading={saving} onClick={save}>Save changes</Button>
        <Button onClick={async () => { if (dirty) await save(); onGenerate(); }}><Wand2 className="size-3.5" />{scene.scene_variations.length ? "Regenerate" : "Generate"}</Button>
      </div>

      <section>
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-300 mb-2">Takes</h3>
        {!scene.scene_variations.length && <p className="text-[12px] text-ink-500">No takes yet.</p>}
        <ul className="space-y-2">
          {[...scene.scene_variations].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((v) => (
            <Take key={v.id} v={v} job={jobs.find((j) => j.variation_id === v.id)} selected={scene.selected_variation_id === v.id} onChanged={onChanged} onError={setError} />
          ))}
        </ul>
      </section>
    </div>
  );
}

function Take({ v, job, selected, onChanged, onError }: { v: VariationDTO; job?: JobDTO; selected: boolean; onChanged: () => void; onError: (m: string) => void }) {
  const url = useAssetUrl(v.asset_id);
  const meta = v.media_assets?.generation_metadata as { native_resolution?: string; not_ai?: boolean; own_media?: boolean; reframed_at_render?: boolean } | null;
  const active = job && ["queued", "preparing", "generating", "processing"].includes(job.status);
  async function review(review: "approved" | "rejected", select = false) {
    try { await api(`/api/variations/${v.id}`, { method: "PATCH", json: { review, select } }); onChanged(); }
    catch (e) { onError((e as Error).message); }
  }
  return (
    <li className={cn("border rounded-md overflow-hidden", selected ? "border-brass-500" : "border-ink-800")}>
      {url ? <video src={url} controls playsInline preload="metadata" className="w-full bg-ink-950 max-h-56" /> : (
        <div className="h-20 grid place-items-center text-[12px] text-ink-500 bg-ink-950">{active ? (job?.stage ?? "Working…") : job?.status === "failed" ? "Failed" : "No footage"}</div>
      )}
      <div className="px-2.5 py-2 text-[12px] space-y-1.5">
        <div className="flex flex-wrap items-center gap-1">
          {job && <Badge tone={statusTone(job.status)}>{active ? job.stage ?? job.status : job.status}</Badge>}
          {selected && <Badge tone="brass">In timeline</Badge>}
          {v.review !== "pending" && <Badge tone={v.review === "approved" ? "ok" : "err"}>{v.review}</Badge>}
          {meta?.own_media ? <Badge tone="ok">Your photo or clip</Badge> : meta?.not_ai ? <Badge tone="warn">Test pattern · not AI</Badge> : null}
          {meta?.native_resolution && <Badge title="Native generation resolution">{meta.native_resolution}</Badge>}
          {meta?.reframed_at_render && <Badge tone="warn" title="Generated at the nearest native ratio and centre-cropped at render">Reframed</Badge>}
        </div>
        <div className="text-ink-500 truncate" title={v.prompt}>{v.model_id}</div>
        {job && <div className="timecode text-ink-400">est {formatMicros(job.estimated_cost_micros)}{job.actual_cost_micros !== null && <> · actual {formatMicros(job.actual_cost_micros)}</>}</div>}
        {job?.status === "failed" && <p className="text-err">{job.error_message}</p>}
        <div className="flex gap-1.5">
          {v.asset_id && !selected && <Button size="sm" onClick={() => review("approved", true)}><Check className="size-3.5" />Use this take</Button>}
          {v.asset_id && v.review !== "rejected" && <Button size="sm" variant="ghost" onClick={() => review("rejected")}><X className="size-3.5" />Reject</Button>}
          {active && job && <Button size="sm" variant="danger" onClick={async () => { await api(`/api/jobs/${job.id}/cancel`, { method: "POST" }); onChanged(); }}>Cancel</Button>}
        </div>
      </div>
    </li>
  );
}

function FramePicker({ scene, projectId, onSet }: { scene: SceneDTO; projectId: string; onSet: (k: "firstFrameAssetId" | "lastFrameAssetId", id: string | null) => void }) {
  const first = useAssetUrl(scene.first_frame_asset_id);
  const last = useAssetUrl(scene.last_frame_asset_id);
  return (
    <div className="grid grid-cols-2 gap-2">
      {([["Photo or clip (before)", "firstFrameAssetId", first, scene.first_frame_asset_id], ["After photo (optional, wipes in)", "lastFrameAssetId", last, scene.last_frame_asset_id]] as const).map(([title, key, url, id]) => (
        <div key={key} className="space-y-1">
          <div className="text-[11px] uppercase tracking-[0.06em] text-ink-300">{title}</div>
          <div className="aspect-video bg-ink-950 border border-ink-800 rounded-sm overflow-hidden">
            {url && isVideoUrl(url) ? <video src={url} muted loop playsInline autoPlay className="size-full object-cover" aria-label={title} />
              /* eslint-disable-next-line @next/next/no-img-element */
              : url ? <img src={url} alt={title} className="size-full object-cover" /> : null}
          </div>
          <div className="flex gap-1">
            <UploadButton kind="media" projectId={projectId} referenceRole={key === "firstFrameAssetId" ? "before" : "after"} label={id ? "Replace" : "Upload"} onUploaded={(aid) => onSet(key, aid)} />
            {id && <Button size="sm" variant="ghost" onClick={() => onSet(key, null)}>Clear</Button>}
          </div>
        </div>
      ))}
    </div>
  );
}

function isVideoUrl(url: string): boolean {
  try { return /\.(mp4|mov|m4v|webm)$/i.test(new URL(url).pathname); } catch { return false; }
}
