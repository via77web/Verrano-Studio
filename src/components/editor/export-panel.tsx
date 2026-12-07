"use client";
import { useCallback, useEffect, useState } from "react";
import { Download } from "lucide-react";
import { api, ClientApiError } from "@/lib/client-api";
import { Badge, Button, Field, Notice, Select } from "@/components/ui/primitives";
import { ASPECT_RATIOS, RESOLUTIONS, frameSize, type AspectRatio, type Resolution } from "@/lib/domain/cinematic";
import { timelineDurationMs } from "@/lib/domain/timeline";
import { fetchAssetUrl } from "@/components/media/use-asset-url";
import { useEditor } from "./store";

interface RenderJob { id: string; status: string; stage: string | null; error_message: string | null; created_at: string; settings: { resolution: string; fps: number; aspectRatio: string } }
interface ExportRow { id: string; render_job_id: string; asset_id: string; width: number; height: number; fps: number; duration_ms: number; created_at: string; validation: { notes?: string[] }; media_assets: { size_bytes: number } | null }

export function ExportPanel({ projectId, aspect, onClose }: { projectId: string; aspect: string; onClose: () => void }) {
  const [aspectRatio, setAspect] = useState<AspectRatio>(aspect as AspectRatio);
  const [resolution, setResolution] = useState<Resolution>("1080p");
  const [fps, setFps] = useState(30);
  const [quality, setQuality] = useState<"draft" | "standard" | "high">("standard");
  const [watermark, setWatermark] = useState(false);
  const [jobs, setJobs] = useState<RenderJob[]>([]);
  const [exportsList, setExports] = useState<ExportRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api<{ jobs: RenderJob[]; exports: ExportRow[] }>(`/api/projects/${projectId}/exports`);
    setJobs(r.jobs); setExports(r.exports);
    return r.jobs.some((j) => ["queued", "rendering"].includes(j.status));
  }, [projectId]);

  useEffect(() => {
    let live = true; let t: ReturnType<typeof setTimeout>;
    const tick = async () => { const running = await load().catch(() => false); if (live) t = setTimeout(tick, running ? 3000 : 15000); };
    void tick();
    return () => { live = false; clearTimeout(t); };
  }, [load]);

  async function start() {
    setBusy(true); setError(null);
    try {
      const st = useEditor.getState();
      await api(`/api/projects/${projectId}/exports`, { method: "POST", json: { timeline: st.timeline, settings: { format: "mp4_h264", aspectRatio, resolution, fps, quality, watermark, burnCaptions: true }, requestKey: crypto.randomUUID() } });
      await load();
    } catch (e) { setError(e instanceof ClientApiError ? e.message : (e as Error).message); }
    finally { setBusy(false); }
  }

  const size = frameSize(aspectRatio, resolution);
  const total = timelineDurationMs(useEditor.getState().timeline);
  return (
    <div className="p-4 space-y-4 text-[13px]">
      <div className="flex items-center justify-between"><h2 className="text-[14px] font-medium">Export</h2><button className="text-[12px] text-ink-400 hover:text-ink-100" onClick={onClose}>Back to properties</button></div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Format"><Select disabled value="mp4"><option value="mp4">MP4 · H.264 · AAC</option></Select></Field>
        <Field label="Aspect"><Select value={aspectRatio} onChange={(e) => setAspect(e.target.value as AspectRatio)}>{ASPECT_RATIOS.map((a) => <option key={a}>{a}</option>)}</Select></Field>
        <Field label="Resolution"><Select value={resolution} onChange={(e) => setResolution(e.target.value as Resolution)}>{RESOLUTIONS.map((r) => <option key={r} value={r}>{r === "4k" ? "4K" : r}</option>)}</Select></Field>
        <Field label="Frame rate"><Select value={fps} onChange={(e) => setFps(Number(e.target.value))}>{[24, 25, 30, 60].map((f) => <option key={f} value={f}>{f} fps</option>)}</Select></Field>
        <Field label="Quality"><Select value={quality} onChange={(e) => setQuality(e.target.value as typeof quality)}><option value="draft">Draft (fast)</option><option value="standard">Standard</option><option value="high">High</option></Select></Field>
        <label className="flex items-end gap-2 pb-2 text-ink-300"><input type="checkbox" checked={watermark} onChange={(e) => setWatermark(e.target.checked)} className="accent-[var(--color-brass-500)]" />Brand watermark</label>
      </div>
      <p className="text-[12px] text-ink-500"><span className="timecode text-ink-300">{size.width}×{size.height}</span> · <span className="timecode">{(total / 1000).toFixed(2)}s</span>. Footage below this size is upscaled with Lanczos (not AI); higher frame rates duplicate frames (not interpolation). Output is checked for duration, codec, size, audio and a clean decode before it is marked complete.</p>
      {aspectRatio !== aspect && <Notice tone="warn">Exporting at {aspectRatio} reframes {aspect} footage.</Notice>}
      {error && <Notice tone="err">{error}</Notice>}
      <Button variant="primary" className="w-full" loading={busy} onClick={start}>Render MP4</Button>

      <div className="pt-3 border-t border-ink-800">
        <h3 className="text-[11px] uppercase tracking-[0.08em] text-ink-400 mb-2">Export history</h3>
        <ul className="space-y-2">
          {jobs.map((j) => {
            const ex = exportsList.find((e) => e.render_job_id === j.id);
            return (
              <li key={j.id} className="border border-ink-800 rounded-sm p-2 space-y-1">
                <div className="flex items-center gap-1.5">
                  <Badge tone={j.status === "completed" ? "ok" : j.status === "failed" ? "err" : "info"}>{j.status === "rendering" || j.status === "queued" ? j.stage ?? j.status : j.status}</Badge>
                  <span className="timecode text-[11px] text-ink-400">{j.settings.aspectRatio} · {j.settings.resolution} · {j.settings.fps}fps</span>
                </div>
                {j.error_message && <p className="text-[12px] text-err">{j.error_message}</p>}
                {ex && (
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="timecode text-ink-400">{ex.width}×{ex.height} · {(ex.duration_ms / 1000).toFixed(2)}s · {((ex.media_assets?.size_bytes ?? 0) / 1e6).toFixed(1)} MB</span>
                    <Button size="sm" onClick={async () => { const r = await api<{ url: string }>(`/api/assets/${ex.asset_id}?download=1`); window.location.href = r.url; }}><Download className="size-3.5" />Download</Button>
                  </div>
                )}
                {ex?.validation.notes?.map((n) => <p key={n} className="text-[11px] text-ink-500">{n}</p>)}
                {ex && <PreviewLink assetId={ex.asset_id} />}
              </li>
            );
          })}
          {!jobs.length && <li className="text-[12px] text-ink-500">No exports yet.</li>}
        </ul>
      </div>
    </div>
  );
}

function PreviewLink({ assetId }: { assetId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  if (url) return <video src={url} controls className="w-full rounded-sm bg-black" />;
  return <button className="text-[12px] text-brass-400 hover:underline" onClick={async () => setUrl(await fetchAssetUrl(assetId))}>Play export</button>;
}
