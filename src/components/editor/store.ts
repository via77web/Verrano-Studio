"use client";
import { create } from "zustand";
import {
  AudioClipPropsSchema, OverlayClipPropsSchema, TextClipPropsSchema, TRACK_ACCEPTS, VideoClipPropsSchema,
  timelineDurationMs, type Clip, type Timeline, type Track,
} from "@/lib/domain/timeline";
import { MAX_TIMELINE_MS } from "@/lib/domain/cinematic";

const HISTORY_LIMIT = 100;
let seq = 0;
export const newId = (p: string) => `${p}_${Date.now().toString(36)}${(seq++).toString(36)}`;

export interface EditorState {
  timeline: Timeline;
  past: Timeline[];
  future: Timeline[];
  selectedClipId: string | null;
  playheadMs: number;
  playing: boolean;
  pxPerSecond: number;
  snapping: boolean;
  dirty: boolean;
  revision: number;
  load: (t: Timeline) => void;
  /** Apply an edit as one undoable step. */
  commit: (fn: (t: Timeline) => Timeline) => void;
  /** Live edit during a drag; call commit-less, then `endGesture` to record one undo step. */
  preview: (fn: (t: Timeline) => Timeline) => void;
  beginGesture: () => void;
  endGesture: () => void;
  undo: () => void;
  redo: () => void;
  select: (id: string | null) => void;
  setPlayhead: (ms: number) => void;
  setPlaying: (p: boolean) => void;
  setZoom: (pxPerSecond: number) => void;
  toggleSnapping: () => void;
  markSaved: (revision: number) => void;
}

const clone = (t: Timeline): Timeline => structuredClone(t);
let gestureStart: Timeline | null = null;

export const useEditor = create<EditorState>((set, get) => ({
  timeline: { tracks: [] },
  past: [], future: [],
  selectedClipId: null,
  playheadMs: 0, playing: false, pxPerSecond: 40, snapping: true, dirty: false, revision: 0,
  load: (t) => set({ timeline: t, past: [], future: [], dirty: false, selectedClipId: null, playheadMs: 0 }),
  commit: (fn) => {
    const before = get().timeline;
    const after = normalise(fn(clone(before)));
    set((s) => ({ timeline: after, past: [...s.past, before].slice(-HISTORY_LIMIT), future: [], dirty: true, revision: s.revision + 1 }));
  },
  preview: (fn) => set((s) => ({ timeline: normalise(fn(clone(s.timeline))), dirty: true, revision: s.revision + 1 })),
  beginGesture: () => { gestureStart = get().timeline; },
  endGesture: () => {
    if (!gestureStart) return;
    const start = gestureStart;
    gestureStart = null;
    if (JSON.stringify(start) === JSON.stringify(get().timeline)) return;
    set((s) => ({ past: [...s.past, start].slice(-HISTORY_LIMIT), future: [] }));
  },
  undo: () => set((s) => s.past.length ? { timeline: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.timeline, ...s.future], dirty: true, revision: s.revision + 1 } : s),
  redo: () => set((s) => s.future.length ? { timeline: s.future[0], future: s.future.slice(1), past: [...s.past, s.timeline], dirty: true, revision: s.revision + 1 } : s),
  select: (id) => set({ selectedClipId: id }),
  setPlayhead: (ms) => set({ playheadMs: Math.max(0, Math.min(MAX_TIMELINE_MS, Math.round(ms))) }),
  setPlaying: (p) => set({ playing: p }),
  setZoom: (px) => set({ pxPerSecond: Math.max(8, Math.min(400, px)) }),
  toggleSnapping: () => set((s) => ({ snapping: !s.snapping })),
  markSaved: (revision) => set((s) => (s.revision === revision ? { dirty: false } : s)),
}));

/** Keep every clip inside 0–60 s, integer ms, sorted. */
export function normalise(t: Timeline): Timeline {
  for (const track of t.tracks) {
    track.clips = track.clips
      .map((c) => {
        const startMs = Math.max(0, Math.min(MAX_TIMELINE_MS - 100, Math.round(c.startMs)));
        const durationMs = Math.max(100, Math.min(MAX_TIMELINE_MS - startMs, Math.round(c.durationMs)));
        return { ...c, startMs, durationMs } as Clip;
      })
      .sort((a, b) => a.startMs - b.startMs);
  }
  return t;
}

export function findClip(t: Timeline, id: string | null): { track: Track; clip: Clip } | null {
  if (!id) return null;
  for (const track of t.tracks) {
    const clip = track.clips.find((c) => c.id === id);
    if (clip) return { track, clip };
  }
  return null;
}

/** Split a clip at the given programme time (non-destructive: both halves reference the same asset). */
export function splitClip(t: Timeline, id: string, atMs: number): Timeline {
  for (const track of t.tracks) {
    const i = track.clips.findIndex((c) => c.id === id);
    if (i < 0) continue;
    const c = track.clips[i];
    const offset = atMs - c.startMs;
    if (offset < 100 || offset > c.durationMs - 100) return t;
    const left = { ...c, durationMs: offset } as Clip;
    const right = structuredClone(c) as Clip;
    right.id = newId("c");
    right.startMs = atMs;
    right.durationMs = c.durationMs - offset;
    if (right.kind === "video") {
      right.inMs = right.inMs + Math.round(offset * right.props.speed);
      right.props.transitionIn = { type: "cut", durationMs: 0 };
      right.props.fadeInMs = 0;
      (left as typeof right).props.fadeOutMs = 0;
    }
    if (right.kind === "audio") right.inMs = right.inMs + offset;
    track.clips.splice(i, 1, left, right);
    return t;
  }
  return t;
}

export function deleteClip(t: Timeline, id: string, ripple: boolean): Timeline {
  for (const track of t.tracks) {
    const i = track.clips.findIndex((c) => c.id === id);
    if (i < 0) continue;
    const [removed] = track.clips.splice(i, 1);
    if (ripple && (track.kind === "video" || track.kind === "image")) {
      // Close the gap: the next clip moves to where the removed one started (clips may overlap for crossfades).
      const later = track.clips.filter((c) => c.startMs > removed.startMs);
      if (later.length) {
        const shift = Math.min(...later.map((c) => c.startMs)) - removed.startMs;
        for (const c of later) c.startMs = Math.max(0, c.startMs - shift);
      }
    }
    return t;
  }
  return t;
}

export function duplicateClip(t: Timeline, id: string): { t: Timeline; newId: string | null } {
  for (const track of t.tracks) {
    const c = track.clips.find((x) => x.id === id);
    if (!c) continue;
    const end = Math.max(...track.clips.map((x) => x.startMs + x.durationMs));
    if (end + c.durationMs > MAX_TIMELINE_MS) return { t, newId: null };
    const copy = structuredClone(c) as Clip;
    copy.id = newId("c");
    copy.startMs = end;
    track.clips.push(copy);
    return { t, newId: copy.id };
  }
  return { t, newId: null };
}

export function addClipToTrack(t: Timeline, kind: Track["kind"], clip: Clip): Timeline {
  let track = t.tracks.find((x) => x.kind === kind);
  if (!track) {
    track = { id: newId("trk"), kind, name: kind[0].toUpperCase() + kind.slice(1), muted: false, locked: false, volume: 1, clips: [] };
    t.tracks.push(track);
  }
  if (!TRACK_ACCEPTS[kind].includes(clip.kind)) return t;
  track.clips.push(clip);
  return t;
}

export function makeVideoClip(assetId: string, startMs: number, durationMs: number, sceneId: string | null = null): Clip {
  return { id: newId("v"), kind: "video", assetId, sceneId, startMs, durationMs, inMs: 0, props: VideoClipPropsSchema.parse({}) };
}
export function makeTextClip(text: string, startMs: number, durationMs = 3000): Clip {
  return { id: newId("t"), kind: "text", startMs, durationMs, props: TextClipPropsSchema.parse({ text }) };
}
export function makeOverlayClip(assetId: string, startMs: number, durationMs = 4000): Clip {
  return { id: newId("o"), kind: "overlay", assetId, startMs, durationMs, props: OverlayClipPropsSchema.parse({}) };
}
export function makeAudioClipAt(assetId: string, startMs: number, durationMs: number): Clip {
  return { id: newId("a"), kind: "audio", assetId, startMs, durationMs, inMs: 0, props: AudioClipPropsSchema.parse({ fadeInMs: 300, fadeOutMs: 1000 }) };
}

/** Snap a time to nearby clip edges / playhead within `thresholdMs`. */
export function snapMs(t: Timeline, ms: number, playheadMs: number, thresholdMs: number, ignoreId?: string): number {
  let best = ms;
  let bestD = thresholdMs;
  const points = [0, playheadMs, timelineDurationMs(t)];
  for (const tr of t.tracks) for (const c of tr.clips) if (c.id !== ignoreId) points.push(c.startMs, c.startMs + c.durationMs);
  for (const p of points) {
    const d = Math.abs(p - ms);
    if (d < bestD) { best = p; bestD = d; }
  }
  return best;
}

export function formatTimecode(ms: number, fps = 30): string {
  const totalFrames = Math.round((ms / 1000) * fps);
  const f = totalFrames % fps;
  const s = Math.floor(totalFrames / fps);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}:${String(f).padStart(2, "0")}`;
}
