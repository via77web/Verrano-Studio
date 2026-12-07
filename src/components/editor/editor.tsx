"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Copy, Download, Magnet, PanelLeft, PanelRight, Pause, Play, Redo2, Scissors, SkipBack, Trash2, Type, Undo2, ZoomIn, ZoomOut, RefreshCw,
} from "lucide-react";
import { api, ClientApiError } from "@/lib/client-api";
import { Badge, Button, Notice } from "@/components/ui/primitives";
import { TimelineSchema, timelineDurationMs, type Timeline } from "@/lib/domain/timeline";
import { formatMicros } from "@/lib/money";
import { cn } from "@/lib/cn";
import { addClipToTrack, deleteClip, duplicateClip, findClip, formatTimecode, makeTextClip, splitClip, useEditor } from "./store";
import { Preview } from "./preview";
import { TimelineView } from "./timeline-view";
import { Properties } from "./properties";
import { AssetPanel } from "./asset-panel";
import { ExportPanel } from "./export-panel";

export function VideoEditor({ projectId, projectName, aspect, committedMicros }: { projectId: string; projectName: string; aspect: string; committedMicros: number }) {
  const s = useEditor();
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "unsaved" | "error">("saved");
  const [left, setLeft] = useState(true);
  const [right, setRight] = useState(true);
  const [timelineH, setTimelineH] = useState(260);
  const [sceneTitles, setSceneTitles] = useState<Record<string, string>>({});
  const [showExport, setShowExport] = useState(false);
  const saving = useRef(false);
  const shownSave = saveState === "saved" && s.dirty ? "unsaved" : saveState;

  const applyTimeline = useCallback((r: { timeline: Timeline; missingSceneIds: string[]; fresh: boolean }) => {
    useEditor.getState().load(TimelineSchema.parse(r.timeline));
    setMissing(r.missingSceneIds);
    if (r.fresh) useEditor.setState({ dirty: true, revision: 1 }); // first open: save the assembled timeline
    setLoaded(true);
  }, []);
  const loadTimeline = useCallback(() =>
    api<{ timeline: Timeline; missingSceneIds: string[]; fresh: boolean }>(`/api/projects/${projectId}/timeline`)
      .then(applyTimeline)
      .catch((e: Error) => setError(e.message)), [projectId, applyTimeline]);

  useEffect(() => {
    void loadTimeline();
    api<{ scenes: { id: string; title: string; position: number }[] }>(`/api/projects/${projectId}/status`).then((d) => {
      setSceneTitles(Object.fromEntries(d.scenes.map((x) => [x.id, `${x.position + 1}. ${x.title}`])));
    }).catch(() => undefined);
  }, [loadTimeline, projectId]);

  // autosave (debounced); the server validates the full timeline on every save
  useEffect(() => {
    if (!loaded || !s.dirty) return;
    const rev = s.revision;
    const id = setTimeout(async () => {
      if (saving.current) return;
      saving.current = true;
      setSaveState("saving");
      try {
        await api(`/api/projects/${projectId}/timeline`, { method: "PUT", json: { timeline: useEditor.getState().timeline } });
        useEditor.getState().markSaved(rev);
        setSaveState(useEditor.getState().dirty ? "unsaved" : "saved");
      } catch (e) {
        setSaveState("error");
        setError(e instanceof ClientApiError ? e.message : (e as Error).message);
      } finally { saving.current = false; }
    }, 1200);
    return () => clearTimeout(id);
  }, [s.revision, s.dirty, loaded, projectId]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (useEditor.getState().dirty) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  // keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag)) return;
      const st = useEditor.getState();
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) st.redo(); else st.undo(); }
      else if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); st.redo(); }
      else if (e.key === " ") { e.preventDefault(); st.setPlaying(!st.playing); }
      else if (e.key.toLowerCase() === "s" && !mod && st.selectedClipId) st.commit((t) => splitClip(t, st.selectedClipId!, st.playheadMs));
      else if ((e.key === "Delete" || e.key === "Backspace") && st.selectedClipId) { st.commit((t) => deleteClip(t, st.selectedClipId!, e.shiftKey)); st.select(null); }
      else if (mod && e.key.toLowerCase() === "d" && st.selectedClipId) { e.preventDefault(); st.commit((t) => duplicateClip(t, st.selectedClipId!).t); }
      else if (e.key === "ArrowLeft") st.setPlayhead(st.playheadMs - (e.shiftKey ? 1000 : 1000 / 30));
      else if (e.key === "ArrowRight") st.setPlayhead(st.playheadMs + (e.shiftKey ? 1000 : 1000 / 30));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const total = timelineDurationMs(s.timeline);
  const sel = findClip(s.timeline, s.selectedClipId);

  async function rebuild() {
    if (!window.confirm("Rebuild the timeline from the storyboard's selected takes? Your timeline edits are replaced (undo is available).")) return;
    try {
      const r = await api<{ timeline: Timeline; missingSceneIds: string[] }>(`/api/projects/${projectId}/timeline`, { method: "POST" });
      s.commit(() => TimelineSchema.parse(r.timeline));
      setMissing(r.missingSceneIds);
    } catch (e) { setError((e as Error).message); }
  }

  function dragTimelineHeight(e: React.PointerEvent) {
    const startY = e.clientY; const startH = timelineH;
    const move = (ev: PointerEvent) => setTimelineH(Math.max(140, Math.min(window.innerHeight - 240, startH - (ev.clientY - startY))));
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  }

  return (
    <div className="h-full grid" style={{ gridTemplateRows: `48px 1fr 6px ${timelineH}px` }}>
      {/* top toolbar */}
      <header className="flex items-center gap-2 px-3 border-b border-ink-800 bg-ink-900/70">
        <Link href={`/projects/${projectId}`} className="text-[12px] text-ink-400 hover:text-ink-100">Storyboard</Link>
        <span className="text-ink-600">/</span>
        <h1 className="text-[14px] font-medium truncate max-w-56">{projectName}</h1>
        <Badge tone={shownSave === "saved" ? "ok" : shownSave === "error" ? "err" : "neutral"} title="Autosave">
          {shownSave === "saved" ? "Saved" : shownSave === "saving" ? "Saving…" : shownSave === "error" ? "Save failed" : "Unsaved"}
        </Badge>
        <div className="flex items-center gap-0.5 ml-2">
          <Button size="sm" variant="ghost" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!s.past.length} onClick={s.undo}><Undo2 className="size-4" /></Button>
          <Button size="sm" variant="ghost" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!s.future.length} onClick={s.redo}><Redo2 className="size-4" /></Button>
          <span className="w-px h-5 bg-ink-700 mx-1" />
          <Button size="sm" variant="ghost" aria-label="Toggle left panel" onClick={() => setLeft((v) => !v)}><PanelLeft className="size-4" /></Button>
          <Button size="sm" variant="ghost" aria-label="Toggle right panel" onClick={() => setRight((v) => !v)}><PanelRight className="size-4" /></Button>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-[12px] text-ink-400 hidden lg:inline">Generation spend <span className="timecode text-ink-200">{formatMicros(committedMicros)}</span></span>
          <Button size="sm" onClick={rebuild}><RefreshCw className="size-3.5" />Rebuild from storyboard</Button>
          <Button size="sm" variant="primary" onClick={() => setShowExport(true)} disabled={total <= 0}><Download className="size-3.5" />Export</Button>
        </div>
      </header>

      <div className="min-h-0 grid" style={{ gridTemplateColumns: `${left ? "260px" : "0px"} 1fr ${right ? "300px" : "0px"}` }}>
        <aside className={cn("min-h-0 overflow-auto scroll-quiet border-r border-ink-800 bg-ink-900/40", !left && "hidden")}>
          <AssetPanel projectId={projectId} />
        </aside>
        <main className="min-h-0 grid grid-rows-[1fr_40px] bg-ink-950">
          <div className="min-h-0 p-4">{error && <div className="mb-2"><Notice tone="err">{error}</Notice></div>}
            {missing.length > 0 && <div className="mb-2"><Notice tone="warn">{missing.length} storyboard scene(s) have no selected take yet and are not on the timeline.</Notice></div>}
            {loaded ? <Preview aspect={aspect} /> : <div className="text-[13px] text-ink-400">Loading timeline…</div>}
          </div>
          <div className="flex items-center justify-center gap-2 border-t border-ink-800 text-[12px]">
            <Button size="sm" variant="ghost" aria-label="Go to start" onClick={() => s.setPlayhead(0)}><SkipBack className="size-4" /></Button>
            <Button size="sm" variant="secondary" aria-label={s.playing ? "Pause" : "Play"} onClick={() => s.setPlaying(!s.playing)}>{s.playing ? <Pause className="size-4" /> : <Play className="size-4" />}</Button>
            <span className="timecode text-ink-200">{formatTimecode(s.playheadMs)}</span>
            <span className="timecode text-ink-500">/ {formatTimecode(total)}</span>
            <span className="text-ink-600 ml-3">Preview is approximate; exports render frame-accurately.</span>
          </div>
        </main>
        <aside className={cn("min-h-0 overflow-auto scroll-quiet border-l border-ink-800 bg-ink-900/40", !right && "hidden")}>
          {showExport ? <ExportPanel projectId={projectId} aspect={aspect} onClose={() => setShowExport(false)} /> : <Properties />}
        </aside>
      </div>

      <div onPointerDown={dragTimelineHeight} className="cursor-row-resize bg-ink-850 hover:bg-brass-500/40 border-y border-ink-800" role="separator" aria-orientation="horizontal" aria-label="Resize timeline" />

      <section className="min-h-0 grid grid-rows-[34px_1fr]">
        <div className="flex items-center gap-1 px-2 border-b border-ink-800 bg-ink-900">
          <Button size="sm" variant="ghost" title="Split at playhead (S)" disabled={!sel} onClick={() => s.commit((t) => splitClip(t, s.selectedClipId!, s.playheadMs))}><Scissors className="size-3.5" />Split</Button>
          <Button size="sm" variant="ghost" title="Duplicate (Ctrl+D)" disabled={!sel} onClick={() => s.commit((t) => duplicateClip(t, s.selectedClipId!).t)}><Copy className="size-3.5" />Duplicate</Button>
          <Button size="sm" variant="ghost" title="Delete (Del); Shift+Del closes the gap" disabled={!sel} onClick={() => { s.commit((t) => deleteClip(t, s.selectedClipId!, false)); s.select(null); }}><Trash2 className="size-3.5" />Delete</Button>
          <Button size="sm" variant="ghost" title="Add text at playhead" onClick={() => s.commit((t) => addClipToTrack(t, "text", makeTextClip("Your text", s.playheadMs)))}><Type className="size-3.5" />Text</Button>
          <span className="w-px h-5 bg-ink-700 mx-1" />
          <Button size="sm" variant={s.snapping ? "secondary" : "ghost"} aria-pressed={s.snapping} onClick={s.toggleSnapping}><Magnet className="size-3.5" />Snap</Button>
          <div className="ml-auto flex items-center gap-1">
            <Button size="sm" variant="ghost" aria-label="Zoom out" onClick={() => s.setZoom(s.pxPerSecond / 1.4)}><ZoomOut className="size-3.5" /></Button>
            <input type="range" min={8} max={400} value={s.pxPerSecond} onChange={(e) => s.setZoom(Number(e.target.value))} aria-label="Timeline zoom" className="w-28 accent-[var(--color-brass-500)]" />
            <Button size="sm" variant="ghost" aria-label="Zoom in" onClick={() => s.setZoom(s.pxPerSecond * 1.4)}><ZoomIn className="size-3.5" /></Button>
          </div>
        </div>
        <div className="min-h-0"><TimelineView sceneTitles={sceneTitles} /></div>
      </section>
    </div>
  );
}
