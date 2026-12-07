"use client";
import { useRef } from "react";
import { Eye, EyeOff, Lock, Unlock, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/cn";
import { MAX_TIMELINE_MS } from "@/lib/domain/cinematic";
import type { Clip, Track } from "@/lib/domain/timeline";
import { formatTimecode, snapMs, useEditor } from "./store";

const TRACK_H = 44;
const HEADER_W = 148;
const COLORS: Record<string, string> = {
  video: "bg-[#2c4a63] border-[#4a7ba3]", image: "bg-[#2c4a63] border-[#4a7ba3]", text: "bg-[#4a3f63] border-[#7d6aa8]",
  captions: "bg-[#4a3f63] border-[#7d6aa8]", logo: "bg-[#5b4a2a] border-brass-600", graphics: "bg-[#5b4a2a] border-brass-600",
  overlay: "bg-[#5b4a2a] border-brass-600", music: "bg-[#2d5245] border-[#4f8f78]", voiceover: "bg-[#3d5a2d] border-[#6c9c4f]",
  sfx: "bg-[#2d5245] border-[#4f8f78]",
};

export function TimelineView({ sceneTitles }: { sceneTitles: Record<string, string> }) {
  const s = useEditor();
  const scroller = useRef<HTMLDivElement>(null);
  const pps = s.pxPerSecond;
  const widthPx = (MAX_TIMELINE_MS / 1000) * pps;
  const msFromX = (clientX: number) => {
    const el = scroller.current!;
    const rect = el.getBoundingClientRect();
    return ((clientX - rect.left + el.scrollLeft - HEADER_W) / pps) * 1000;
  };
  const ticks: number[] = [];
  const step = pps >= 80 ? 1 : pps >= 30 ? 2 : pps >= 15 ? 5 : 10;
  for (let t = 0; t <= 60; t += step) ticks.push(t);

  function startDrag(e: React.PointerEvent, clip: Clip, track: Track, mode: "move" | "trim-start" | "trim-end") {
    if (track.locked) return;
    e.stopPropagation();
    e.preventDefault();
    s.select(clip.id);
    s.beginGesture();
    const startX = e.clientX;
    const orig = { startMs: clip.startMs, durationMs: clip.durationMs, inMs: "inMs" in clip ? clip.inMs : 0 };
    const speed = clip.kind === "video" ? clip.props.speed : 1;
    const thresh = (8 / pps) * 1000;
    const move = (ev: PointerEvent) => {
      const dMs = ((ev.clientX - startX) / pps) * 1000;
      s.preview((t) => {
        const c = t.tracks.flatMap((x) => x.clips).find((x) => x.id === clip.id);
        if (!c) return t;
        const st = useEditor.getState();
        const snap = (ms: number) => (st.snapping ? snapMs(t, ms, st.playheadMs, thresh, clip.id) : ms);
        if (mode === "move") {
          let start = snap(orig.startMs + dMs);
          const endSnap = snap(orig.startMs + dMs + orig.durationMs) - orig.durationMs;
          if (Math.abs(endSnap - (orig.startMs + dMs)) < Math.abs(start - (orig.startMs + dMs))) start = endSnap;
          c.startMs = Math.max(0, Math.min(MAX_TIMELINE_MS - c.durationMs, start));
        } else if (mode === "trim-start") {
          const newStart = Math.max(0, Math.min(orig.startMs + orig.durationMs - 100, snap(orig.startMs + dMs)));
          const delta = newStart - orig.startMs;
          const newIn = orig.inMs + delta * speed;
          if ("inMs" in c && newIn < 0) return t; // cannot reveal footage before the source start
          c.startMs = newStart;
          c.durationMs = orig.durationMs - delta;
          if ("inMs" in c) c.inMs = Math.round(newIn);
        } else {
          c.durationMs = Math.max(100, Math.min(MAX_TIMELINE_MS - c.startMs, snap(orig.startMs + orig.durationMs + dMs) - orig.startMs));
        }
        return t;
      });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      s.endGesture();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  return (
    <div ref={scroller} className="relative h-full overflow-auto scroll-quiet select-none bg-ink-900" onPointerDown={(e) => {
      if ((e.target as HTMLElement).closest("[data-clip]")) return;
      const ms = msFromX(e.clientX);
      if (ms >= 0) { s.setPlayhead(ms); s.select(null); }
    }}>
      <div style={{ width: widthPx + HEADER_W }} className="relative">
        {/* ruler */}
        <div className="sticky top-0 z-20 flex h-6 bg-ink-900 border-b border-ink-800">
          <div className="sticky left-0 z-30 shrink-0 bg-ink-900 border-r border-ink-800 timecode text-[11px] text-brass-400 px-2 leading-6" style={{ width: HEADER_W }}>{formatTimecode(s.playheadMs)}</div>
          <div className="relative flex-1">
            {ticks.map((t) => (
              <div key={t} className="absolute top-0 h-full border-l border-ink-700 text-[10px] text-ink-500 pl-1 timecode" style={{ left: t * pps }}>{t}s</div>
            ))}
          </div>
        </div>
        {s.timeline.tracks.map((track) => (
          <div key={track.id} className="flex border-b border-ink-850" style={{ height: TRACK_H }}>
            <div className="sticky left-0 z-10 shrink-0 flex items-center gap-1 px-2 bg-ink-900 border-r border-ink-800 text-[12px]" style={{ width: HEADER_W }}>
              <span className="flex-1 truncate text-ink-200">{track.name}</span>
              <IconToggle on={!track.muted} label={track.muted ? "Unmute track" : "Mute track"} onClick={() => s.commit((t) => { t.tracks.find((x) => x.id === track.id)!.muted = !track.muted; return t; })}
                icons={["video", "image", "text", "captions", "logo", "graphics", "overlay"].includes(track.kind) ? [Eye, EyeOff] : [Volume2, VolumeX]} />
              <IconToggle on={!track.locked} label={track.locked ? "Unlock track" : "Lock track"} onClick={() => s.commit((t) => { t.tracks.find((x) => x.id === track.id)!.locked = !track.locked; return t; })} icons={[Unlock, Lock]} />
            </div>
            <div className={cn("relative flex-1", track.muted && "opacity-50")}>
              {track.clips.map((clip) => {
                const left = (clip.startMs / 1000) * pps;
                const width = Math.max(4, (clip.durationMs / 1000) * pps);
                const label = clip.kind === "text" ? clip.props.text : clip.kind === "video" && clip.sceneId ? sceneTitles[clip.sceneId] ?? "Clip" : clip.kind === "audio" ? "Audio" : clip.kind === "overlay" ? "Logo / graphic" : "Clip";
                const transition = clip.kind === "video" && clip.props.transitionIn.type !== "cut" ? clip.props.transitionIn : null;
                return (
                  <div key={clip.id} data-clip role="button" tabIndex={0} aria-label={`${label}, ${formatTimecode(clip.startMs)} for ${(clip.durationMs / 1000).toFixed(2)} seconds`}
                    onKeyDown={(e) => { if (e.key === "Enter") s.select(clip.id); }}
                    onPointerDown={(e) => startDrag(e, clip, track, "move")}
                    className={cn("absolute top-1 bottom-1 rounded-sm border text-[11px] text-ink-100 overflow-hidden cursor-grab active:cursor-grabbing",
                      COLORS[track.kind] ?? "bg-ink-700 border-ink-500", s.selectedClipId === clip.id && "ring-2 ring-brass-500 z-10")}
                    style={{ left, width }}>
                    {transition && <div className="absolute inset-y-0 left-0 bg-white/15 border-r border-white/30" style={{ width: (transition.durationMs / 1000) * pps }} title={`${transition.type} ${transition.durationMs} ms`} />}
                    <span className="relative px-1.5 leading-[34px] whitespace-nowrap">{label}</span>
                    <div onPointerDown={(e) => startDrag(e, clip, track, "trim-start")} className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize hover:bg-brass-500/60" aria-hidden />
                    <div onPointerDown={(e) => startDrag(e, clip, track, "trim-end")} className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize hover:bg-brass-500/60" aria-hidden />
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        {/* playhead */}
        <div className="pointer-events-none absolute top-0 bottom-0 z-20 w-px bg-brass-500" style={{ left: HEADER_W + (s.playheadMs / 1000) * pps }}>
          <div className="absolute -top-0 -left-1.5 size-3 rotate-45 bg-brass-500" />
        </div>
        {/* 60 s limit */}
        <div className="pointer-events-none absolute top-0 bottom-0 w-px bg-err/50" style={{ left: HEADER_W + 60 * pps }} />
      </div>
    </div>
  );
}

function IconToggle({ on, onClick, icons: [OnIcon, OffIcon], label }: { on: boolean; onClick: () => void; icons: [React.ElementType, React.ElementType]; label: string }) {
  const I = on ? OnIcon : OffIcon;
  return <button aria-label={label} title={label} onClick={onClick} className="p-1 rounded-sm text-ink-400 hover:text-ink-100 hover:bg-ink-800"><I className="size-3.5" /></button>;
}
