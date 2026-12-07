"use client";
import { useCallback, useEffect, useState } from "react";
import { Download, Trash2, Music, Film, ImageIcon } from "lucide-react";
import { api, ClientApiError } from "@/lib/client-api";
import { useAssetUrl, fetchAssetUrl } from "@/components/media/use-asset-url";
import { UploadButton } from "@/components/media/uploader";
import { Badge, Button, Empty, Notice } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";

interface Asset {
  id: string; kind: "video" | "image" | "audio" | "logo"; origin: string; mime_type: string; size_bytes: number;
  width: number | null; height: number | null; duration_ms: number | null; original_filename: string | null; created_at: string;
}
const FILTERS = [["", "All"], ["video", "Video"], ["image", "Images"], ["logo", "Logos"], ["audio", "Audio"]] as const;

function fmtBytes(n: number) { return n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`; }
function fmtDur(ms: number | null) { return ms == null ? "" : `${(ms / 1000).toFixed(1)} s`; }

function Thumb({ a }: { a: Asset }) {
  const url = useAssetUrl(a.kind === "audio" ? null : a.id);
  if (a.kind === "audio") return <div className="grid place-items-center h-full text-ink-500"><Music className="size-6" /></div>;
  if (!url) return <div className="grid place-items-center h-full text-ink-600">{a.kind === "video" ? <Film className="size-6" /> : <ImageIcon className="size-6" />}</div>;
  if (a.kind === "video") return <video src={url} muted playsInline preload="metadata" className="h-full w-full object-cover" onMouseEnter={(e) => void e.currentTarget.play().catch(() => {})} onMouseLeave={(e) => { e.currentTarget.pause(); e.currentTarget.currentTime = 0; }} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={a.original_filename ?? ""} className={cn("h-full w-full", a.kind === "logo" ? "object-contain p-3" : "object-cover")} />;
}

export function MediaLibrary() {
  const [kind, setKind] = useState<string>("");
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => api<{ assets: Asset[] }>(`/api/media${kind ? `?kind=${kind}` : ""}`)
    .then((r) => { setAssets(r.assets); setErr(null); })
    .catch((e: Error) => setErr(e.message)), [kind]);
  useEffect(() => { void load(); }, [load]);

  async function remove(a: Asset) {
    if (!window.confirm(`Delete ${a.original_filename ?? "this file"}? Clips on a timeline that use it will be removed from the next render.`)) return;
    try { await api(`/api/assets/${a.id}`, { method: "DELETE" }); setAssets((x) => x?.filter((y) => y.id !== a.id) ?? null); }
    catch (e) { setErr(e instanceof ClientApiError ? e.message : (e as Error).message); }
  }
  async function download(a: Asset) {
    const r = await api<{ url: string }>(`/api/assets/${a.id}?download=1`);
    window.location.href = r.url;
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-5">
        <div role="tablist" className="flex gap-px bg-ink-800 rounded-sm p-px">
          {FILTERS.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)}
              className={cn("h-7 px-3 text-[12px] rounded-[3px]", kind === k ? "bg-ink-700 text-ink-100" : "text-ink-400 hover:text-ink-200")}>{label}</button>
          ))}
        </div>
        <div className="ml-auto flex gap-2">
          <UploadButton kind="image" label="Image" onUploaded={() => void load()} />
          <UploadButton kind="logo" label="Logo" onUploaded={() => void load()} />
          <UploadButton kind="video" label="Video" onUploaded={() => void load()} />
          <UploadButton kind="audio" label="Audio" audioCategory="music" onUploaded={() => void load()} />
        </div>
      </div>
      {err && <Notice tone="err">{err}</Notice>}
      {assets && !assets.length && <Empty title="Nothing here yet">Upload reference images, logos, footage or music, or generate scenes in a project.</Empty>}
      {!assets && !err && <div className="text-ink-500 text-[13px]">Loading…</div>}
      <ul className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">
        {assets?.map((a) => (
          <li key={a.id} className="group border border-ink-800 rounded-md overflow-hidden bg-ink-900">
            <div className="aspect-video bg-ink-950 relative"><Thumb a={a} /></div>
            <div className="px-3 py-2">
              <div className="text-[12.5px] truncate" title={a.original_filename ?? undefined}>{a.original_filename ?? `${a.kind} ${a.id.slice(0, 8)}`}</div>
              <div className="mt-1 flex items-center gap-1.5 text-[11px] text-ink-400">
                <Badge tone={a.origin === "generated" ? "brass" : "neutral"}>{a.origin}</Badge>
                <span className="timecode">{[a.width && a.height ? `${a.width}×${a.height}` : "", fmtDur(a.duration_ms), fmtBytes(a.size_bytes)].filter(Boolean).join(" · ")}</span>
              </div>
              <div className="mt-2 flex gap-1 opacity-70 group-hover:opacity-100">
                <Button size="sm" variant="ghost" aria-label="Download" onClick={() => void download(a)}><Download className="size-3.5" /></Button>
                <Button size="sm" variant="ghost" aria-label="Open preview" onClick={() => void fetchAssetUrl(a.id).then((u) => window.open(u, "_blank", "noopener"))}>Open</Button>
                <Button size="sm" variant="ghost" aria-label="Delete" className="ml-auto" onClick={() => void remove(a)}><Trash2 className="size-3.5" /></Button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
