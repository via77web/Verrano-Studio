"use client";
import { useEffect, useMemo, useRef } from "react";
import { useEditor } from "./store";
import { useAssetUrl } from "@/components/media/use-asset-url";
import { timelineDurationMs, type AudioClip, type Clip, type OverlayClip, type TextClip, type VideoClip } from "@/lib/domain/timeline";

/**
 * Browser preview. It is an approximation for editing (layers are HTML video/img/text); the export is rendered
 * frame-accurately by FFmpeg on the worker. Playback is driven by one clock so all layers stay in sync.
 */
export function Preview({ aspect }: { aspect: string }) {
  const timeline = useEditor((s) => s.timeline);
  const playhead = useEditor((s) => s.playheadMs);
  const playing = useEditor((s) => s.playing);
  const setPlayhead = useEditor((s) => s.setPlayhead);
  const setPlaying = useEditor((s) => s.setPlaying);
  const total = timelineDurationMs(timeline);
  const [w, h] = aspect.split(":").map(Number);

  // clock
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const s = useEditor.getState();
      const next = s.playheadMs + (now - last);
      last = now;
      if (next >= total) { setPlayhead(total); setPlaying(false); return; }
      setPlayhead(next);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, total, setPlayhead, setPlaying]);

  const picture = useMemo(() => timeline.tracks.filter((t) => t.kind === "video" || t.kind === "image").flatMap((t) => t.clips.map((c) => ({ c, muted: t.muted, vol: t.volume }))), [timeline]);
  const texts = useMemo(() => timeline.tracks.filter((t) => (t.kind === "text" || t.kind === "captions") && !t.muted).flatMap((t) => t.clips) as TextClip[], [timeline]);
  const overlays = useMemo(() => timeline.tracks.filter((t) => ["logo", "graphics", "overlay"].includes(t.kind) && !t.muted).flatMap((t) => t.clips) as OverlayClip[], [timeline]);
  const audio = useMemo(() => timeline.tracks.filter((t) => ["music", "voiceover", "sfx"].includes(t.kind)).flatMap((t) => t.clips.map((c) => ({ c: c as AudioClip, muted: t.muted, vol: t.volume }))), [timeline]);
  const active = (c: Clip) => playhead >= c.startMs && playhead < c.startMs + c.durationMs;

  return (
    <div className="relative w-full h-full grid place-items-center bg-ink-950 overflow-hidden">
      <div className="relative bg-black shadow-[0_0_0_1px_var(--color-ink-800)] max-w-full max-h-full" style={{ aspectRatio: `${w} / ${h}`, height: w >= h ? undefined : "100%", width: w >= h ? "100%" : undefined }}>
        <div className="absolute inset-0 overflow-hidden" style={{ containerType: "size" }}>
          {picture.map(({ c, muted, vol }, i) => (
            <VideoLayer key={c.id} clip={c as VideoClip} z={i} visible={active(c)} playhead={playhead} playing={playing} muted={muted} trackVolume={vol} />
          ))}
          {overlays.filter(active).map((o) => <OverlayLayer key={o.id} clip={o} playhead={playhead} />)}
          {texts.filter(active).map((t) => <TextLayer key={t.id} clip={t} playhead={playhead} />)}
          {audio.map(({ c, muted, vol }) => <AudioLayer key={c.id} clip={c} playhead={playhead} playing={playing} muted={muted} trackVolume={vol} />)}
          {!picture.length && <div className="absolute inset-0 grid place-items-center text-[13px] text-ink-500">Add clips from the left panel</div>}
        </div>
      </div>
    </div>
  );
}

function fadeOpacity(clip: { startMs: number; durationMs: number }, playhead: number, inMs: number, outMs: number) {
  const t = playhead - clip.startMs;
  let o = 1;
  if (inMs > 0 && t < inMs) o = Math.min(o, t / inMs);
  if (outMs > 0 && t > clip.durationMs - outMs) o = Math.min(o, (clip.durationMs - t) / outMs);
  return Math.max(0, Math.min(1, o));
}

function VideoLayer({ clip, z, visible, playhead, playing, muted, trackVolume }: { clip: VideoClip; z: number; visible: boolean; playhead: number; playing: boolean; muted: boolean; trackVolume: number }) {
  const url = useAssetUrl(clip.assetId);
  const ref = useRef<HTMLVideoElement>(null);
  const p = clip.props;
  const local = ((playhead - clip.startMs) * p.speed + clip.inMs) / 1000;

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.playbackRate = p.speed;
    v.volume = Math.min(1, p.volume * trackVolume);
    v.muted = muted;
    if (!visible) { if (!v.paused) v.pause(); return; }
    if (playing) {
      if (Math.abs(v.currentTime - local) > 0.25) v.currentTime = local;
      if (v.paused) void v.play().catch(() => undefined);
    } else {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - local) > 0.04) v.currentTime = local;
    }
  }, [visible, playing, local, p.speed, p.volume, trackVolume, muted]);

  const tr = p.transitionIn;
  const tIn = tr.type === "crossfade" || tr.type === "fade_black" ? tr.durationMs : 0;
  const opacity = p.opacity * fadeOpacity(clip, playhead, Math.max(tIn, p.fadeInMs), p.fadeOutMs);
  const slide = tr.type === "slide_left" && playhead - clip.startMs < tr.durationMs ? (1 - (playhead - clip.startMs) / tr.durationMs) * 100 : 0;
  const wipe = tr.type === "wipe_left" && playhead - clip.startMs < tr.durationMs ? ((playhead - clip.startMs) / tr.durationMs) * 100 : 100;
  const c = p.colour;
  return (
    <video ref={ref} src={url ?? undefined} preload="auto" playsInline
      className="absolute inset-0 size-full"
      style={{
        zIndex: z, visibility: visible ? "visible" : "hidden", opacity, objectFit: p.fit,
        transform: slide ? `translateX(${slide}%)` : undefined, clipPath: wipe < 100 ? `inset(0 ${100 - wipe}% 0 0)` : undefined,
        filter: `brightness(${1 + c.brightness}) contrast(${c.contrast}) saturate(${c.saturation})`,
      }} />
  );
}

function TextLayer({ clip, playhead }: { clip: TextClip; playhead: number }) {
  const p = clip.props;
  const o = p.animation === "fade" ? fadeOpacity(clip, playhead, p.fadeMs, p.fadeMs) : 1;
  return (
    <div className="absolute z-[900] whitespace-pre text-center font-semibold leading-tight" style={{
      left: `${p.x * 100}%`, top: `${p.y * 100}%`, transform: "translate(-50%, -50%)", opacity: o,
      fontSize: `${p.fontSizePct}cqh`, color: p.color,
      background: p.box ? `color-mix(in srgb, ${p.boxColor} ${p.boxOpacity * 100}%, transparent)` : undefined,
      padding: p.box ? `${p.fontSizePct * 0.4}cqh` : undefined,
    }}>{p.text}</div>
  );
}

function OverlayLayer({ clip, playhead }: { clip: OverlayClip; playhead: number }) {
  const url = useAssetUrl(clip.assetId);
  const p = clip.props;
  if (!url) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" className="absolute z-[800] h-auto" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${p.widthPct}%`, transform: "translate(-50%, -50%)", opacity: p.opacity * fadeOpacity(clip, playhead, p.fadeMs, p.fadeMs) }} />;
}

function AudioLayer({ clip, playhead, playing, muted, trackVolume }: { clip: AudioClip; playhead: number; playing: boolean; muted: boolean; trackVolume: number }) {
  const url = useAssetUrl(clip.assetId);
  const ref = useRef<HTMLAudioElement>(null);
  const visible = playhead >= clip.startMs && playhead < clip.startMs + clip.durationMs;
  const local = (playhead - clip.startMs + clip.inMs) / 1000;
  const p = clip.props;
  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    a.muted = muted;
    a.volume = Math.min(1, p.volume * trackVolume * fadeOpacity(clip, playhead, p.fadeInMs, p.fadeOutMs));
    if (!visible || !playing) { if (!a.paused) a.pause(); if (!playing && visible) a.currentTime = local; return; }
    if (Math.abs(a.currentTime - local) > 0.3) a.currentTime = local;
    if (a.paused) void a.play().catch(() => undefined);
  }, [visible, playing, local, muted, trackVolume, p.volume, p.fadeInMs, p.fadeOutMs, clip, playhead]);
  return <audio ref={ref} src={url ?? undefined} preload="auto" />;
}
