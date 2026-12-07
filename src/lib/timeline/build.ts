import { MAX_TIMELINE_MS, type Transition } from "@/lib/domain/cinematic";
import {
  AudioClipPropsSchema, OverlayClipPropsSchema, TextClipPropsSchema, VideoClipPropsSchema,
  type Clip, type Timeline, type Track,
} from "@/lib/domain/timeline";

export interface SceneForTimeline {
  id: string;
  durationMs: number;
  transition: Transition | string;
  onScreenText: string | null;
  assetId: string | null; // selected variation's asset
  assetDurationMs: number | null;
}

export interface BrandForTimeline {
  logoAssetId: string | null;
  website?: string | null;
  primaryColor?: string | null;
}

const TRANSITION_MS = 500;

let counter = 0;
const nid = (p: string) => `${p}_${Date.now().toString(36)}${(counter++).toString(36)}`;

/**
 * Lay scenes end to end on the main video track. A crossfade into scene N overlaps the previous clip by
 * TRANSITION_MS, so the programme stays exactly the storyboard length. Scenes without footage are skipped
 * (their gap is closed) and reported so the UI can explain it.
 */
export function buildTimelineFromScenes(scenes: SceneForTimeline[], brand?: BrandForTimeline | null): { timeline: Timeline; missingSceneIds: string[] } {
  const video: Clip[] = [];
  const text: Clip[] = [];
  const missing: string[] = [];
  let cursor = 0;
  let prevTransition: string = "cut";

  for (const s of scenes) {
    if (!s.assetId) { missing.push(s.id); continue; }
    const wantsXfade = video.length > 0 && (prevTransition === "crossfade" || prevTransition === "fade_black" || prevTransition === "wipe_left" || prevTransition === "slide_left");
    const overlap = wantsXfade ? TRANSITION_MS : 0;
    const start = Math.max(0, cursor - overlap);
    const available = s.assetDurationMs ?? s.durationMs;
    const duration = Math.min(s.durationMs + overlap, available, MAX_TIMELINE_MS - start);
    if (duration < 100) break;
    video.push({
      id: nid("v"), kind: "video", assetId: s.assetId, sceneId: s.id, startMs: start, durationMs: duration, inMs: 0,
      props: VideoClipPropsSchema.parse({
        transitionIn: { type: wantsXfade ? (prevTransition as Transition) : "cut", durationMs: overlap },
      }),
    });
    if (s.onScreenText?.trim()) {
      text.push({
        id: nid("t"), kind: "text", startMs: start + overlap, durationMs: Math.max(500, duration - overlap),
        props: TextClipPropsSchema.parse({ text: s.onScreenText.trim().slice(0, 300), y: 0.82, fontSizePct: 6, box: true }),
      });
    }
    cursor = start + duration;
    prevTransition = s.transition;
  }

  // Fade the programme out if the last scene asks for it
  const last = video[video.length - 1];
  if (last && last.kind === "video" && prevTransition === "fade_black") last.props.fadeOutMs = Math.min(800, last.durationMs);

  const tracks: Track[] = [
    { id: nid("trk"), kind: "video", name: "Video", muted: false, locked: false, volume: 1, clips: video },
    { id: nid("trk"), kind: "text", name: "Text", muted: false, locked: false, volume: 1, clips: text },
  ];

  if (brand?.logoAssetId && video.length) {
    const end = cursor;
    const closing = Math.min(4000, end);
    tracks.push({
      id: nid("trk"), kind: "logo", name: "Logo", muted: false, locked: false, volume: 1,
      clips: [{ id: nid("l"), kind: "overlay", assetId: brand.logoAssetId, startMs: end - closing, durationMs: closing,
        props: OverlayClipPropsSchema.parse({ x: 0.5, y: 0.42, widthPct: 30 }) }],
    });
  }
  tracks.push({ id: nid("trk"), kind: "music", name: "Music", muted: false, locked: false, volume: 1, clips: [] });
  tracks.push({ id: nid("trk"), kind: "voiceover", name: "Voiceover", muted: false, locked: false, volume: 1, clips: [] });
  return { timeline: { tracks }, missingSceneIds: missing };
}

export function makeAudioClip(assetId: string, startMs: number, durationMs: number): Clip {
  return { id: nid("a"), kind: "audio", assetId, startMs, durationMs, inMs: 0, props: AudioClipPropsSchema.parse({ fadeInMs: 500, fadeOutMs: 1500 }) };
}

/** DB rows (timeline_tracks + timeline_clips) → Timeline. */
export interface TrackRow { id: string; kind: string; name: string; position: number; muted: boolean; locked: boolean; volume: number | string }
export interface ClipRow { id: string; track_id: string; asset_id: string | null; scene_id: string | null; start_ms: number; duration_ms: number; in_ms: number; props: Record<string, unknown> }

export function rowsToTimeline(tracks: TrackRow[], clips: ClipRow[]): unknown {
  return {
    tracks: [...tracks].sort((a, b) => a.position - b.position).map((t) => ({
      id: t.id, kind: t.kind, name: t.name, muted: t.muted, locked: t.locked, volume: Number(t.volume),
      // A clip whose media was deleted (asset_id set null by the FK) is dropped rather than breaking the timeline.
      clips: clips.filter((c) => c.track_id === t.id && (c.asset_id !== null || (c.props as { kind?: string }).kind === "text")).sort((a, b) => a.start_ms - b.start_ms).map((c) => {
        const { kind, ...props } = c.props as { kind?: string };
        return {
          id: c.id, kind, startMs: c.start_ms, durationMs: c.duration_ms, inMs: c.in_ms,
          ...(c.asset_id ? { assetId: c.asset_id } : {}), ...(kind === "video" ? { sceneId: c.scene_id } : {}),
          props,
        };
      }),
    })),
  };
}

/** Timeline → JSON payload for the save_timeline RPC (clip kind is kept inside props). */
export function timelineToRpc(tl: Timeline) {
  return tl.tracks.map((t) => ({
    kind: t.kind, name: t.name, muted: t.muted, locked: t.locked, volume: t.volume,
    clips: t.clips.map((c) => ({
      assetId: "assetId" in c ? c.assetId : null,
      sceneId: c.kind === "video" ? c.sceneId : null,
      startMs: c.startMs, durationMs: c.durationMs, inMs: "inMs" in c ? c.inMs : 0,
      props: { kind: c.kind, ...c.props },
    })),
  }));
}
