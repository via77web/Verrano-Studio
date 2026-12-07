"use client";
import { useCallback, useEffect, useState } from "react";
import { Film, Image as ImageIcon, Music, Plus } from "lucide-react";
import { api } from "@/lib/client-api";
import { UploadButton } from "@/components/media/uploader";
import { useAssetUrl } from "@/components/media/use-asset-url";
import { timelineDurationMs } from "@/lib/domain/timeline";
import { MAX_TIMELINE_MS } from "@/lib/domain/cinematic";
import { addClipToTrack, makeAudioClipAt, makeOverlayClip, makeVideoClip, useEditor } from "./store";

interface Asset { id: string; kind: string; origin: string; duration_ms: number | null; original_filename: string | null; generation_metadata: { prompt?: string; not_ai?: boolean; own_media?: boolean } | null; created_at: string }

export function AssetPanel({ projectId }: { projectId: string }) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [tab, setTab] = useState<"video" | "image" | "audio">("video");
  const load = useCallback(() => api<{ assets: Asset[] }>(`/api/media?projectId=${projectId}`).then((r) => setAssets(r.assets)).catch(() => undefined), [projectId]);
  useEffect(() => { void load(); }, [load]);
  const commit = useEditor((s) => s.commit);
  const playhead = useEditor((s) => s.playheadMs);

  function add(a: Asset) {
    commit((t) => {
      if (a.kind === "video") {
        const end = timelineDurationMs(t);
        const dur = Math.min(a.duration_ms ?? 5000, MAX_TIMELINE_MS - end);
        if (dur < 100) return t;
        return addClipToTrack(t, "video", makeVideoClip(a.id, end, dur));
      }
      if (a.kind === "logo" || a.kind === "image") return addClipToTrack(t, a.kind === "logo" ? "logo" : "overlay", makeOverlayClip(a.id, playhead));
      if (a.kind === "audio") {
        const total = Math.max(1000, timelineDurationMs(t) - playhead);
        return addClipToTrack(t, "music", makeAudioClipAt(a.id, playhead, Math.min(a.duration_ms ?? total, total)));
      }
      return t;
    });
  }

  const shown = assets.filter((a) => (tab === "image" ? a.kind === "image" || a.kind === "logo" : a.kind === tab) && a.origin !== "render");
  return (
    <div className="p-3 space-y-3">
      <div className="grid grid-cols-3 gap-1" role="tablist">
        {([["video", Film, "Clips"], ["image", ImageIcon, "Images"], ["audio", Music, "Audio"]] as const).map(([k, I, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`flex items-center justify-center gap-1.5 h-7 rounded-sm text-[12px] ${tab === k ? "bg-ink-800 text-ink-100" : "text-ink-400 hover:text-ink-100"}`}><I className="size-3.5" />{l}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1">
        {tab === "video" && <UploadButton kind="video" projectId={projectId} label="Upload clip" onUploaded={() => void load()} />}
        {tab === "image" && <><UploadButton kind="logo" projectId={projectId} label="Logo" onUploaded={() => void load()} /><UploadButton kind="image" projectId={projectId} label="Image" onUploaded={() => void load()} /></>}
        {tab === "audio" && <><UploadButton kind="audio" audioCategory="music" projectId={projectId} label="Music" onUploaded={() => void load()} /><UploadButton kind="audio" audioCategory="voiceover" projectId={projectId} label="Voiceover" onUploaded={() => void load()} /></>}
      </div>
      {tab === "audio" && <p className="text-[11px] text-ink-500">Use only music and voices you have a licence for. Voice cloning requires the speaker&apos;s consent.</p>}
      <ul className="space-y-1.5">
        {shown.map((a) => <AssetRow key={a.id} a={a} onAdd={() => add(a)} />)}
        {!shown.length && <li className="text-[12px] text-ink-500">Nothing here yet.</li>}
      </ul>
    </div>
  );
}

function AssetRow({ a, onAdd }: { a: Asset; onAdd: () => void }) {
  const url = useAssetUrl(a.kind === "audio" ? null : a.id);
  return (
    <li className="flex items-center gap-2 p-1.5 rounded-sm border border-ink-800 bg-ink-900 hover:border-ink-600">
      <div className="size-12 shrink-0 bg-ink-950 rounded-sm overflow-hidden grid place-items-center">
        {a.kind === "video" && url ? <video src={url} muted preload="metadata" className="size-full object-cover" /> :
          // eslint-disable-next-line @next/next/no-img-element
          (a.kind === "image" || a.kind === "logo") && url ? <img src={url} alt="" className="size-full object-contain" /> :
          <Music className="size-4 text-ink-500" />}
      </div>
      <div className="min-w-0 flex-1 text-[12px]">
        <div className="truncate text-ink-200">{a.original_filename ?? a.generation_metadata?.prompt?.slice(0, 60) ?? a.kind}</div>
        <div className="text-ink-500 timecode">{a.origin}{a.duration_ms ? ` · ${(a.duration_ms / 1000).toFixed(1)}s` : ""}{a.generation_metadata?.own_media ? " · your media" : a.generation_metadata?.not_ai ? " · test pattern" : ""}</div>
      </div>
      <button onClick={onAdd} aria-label="Add to timeline" title="Add to timeline" className="p-1.5 rounded-sm text-ink-300 hover:text-ink-100 hover:bg-ink-800"><Plus className="size-4" /></button>
    </li>
  );
}
