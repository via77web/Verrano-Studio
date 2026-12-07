import { z } from "zod";
import { MAX_TIMELINE_MS, AspectRatioSchema, RESOLUTIONS } from "./cinematic";

const Ms = z.number().int().min(0).max(MAX_TIMELINE_MS);
const Unit = z.number().min(0).max(1);

export const TransitionSchema = z.object({
  type: z.enum(["cut", "crossfade", "fade_black", "wipe_left", "slide_left"]),
  durationMs: z.number().int().min(0).max(3000),
});

export const VideoClipPropsSchema = z.object({
  speed: z.number().min(0.25).max(4).default(1),
  volume: z.number().min(0).max(2).default(1),
  opacity: z.number().min(0).max(1).default(1),
  fadeInMs: z.number().int().min(0).max(5000).default(0),
  fadeOutMs: z.number().int().min(0).max(5000).default(0),
  fit: z.enum(["cover", "contain"]).default("cover"),
  transitionIn: TransitionSchema.default({ type: "cut", durationMs: 0 }),
  colour: z.object({
    brightness: z.number().min(-0.5).max(0.5).default(0),
    contrast: z.number().min(0.5).max(1.5).default(1),
    saturation: z.number().min(0).max(2).default(1),
  }).default({ brightness: 0, contrast: 1, saturation: 1 }),
});
export type VideoClipProps = z.infer<typeof VideoClipPropsSchema>;

export const TextClipPropsSchema = z.object({
  text: z.string().min(1).max(300),
  x: Unit.default(0.5),
  y: Unit.default(0.85),
  fontSizePct: z.number().min(1).max(20).default(5), // % of frame height
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#FFFFFF"),
  box: z.boolean().default(false),
  boxColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#000000"),
  boxOpacity: Unit.default(0.5),
  animation: z.enum(["none", "fade"]).default("fade"),
  fadeMs: z.number().int().min(0).max(2000).default(300),
});
export type TextClipProps = z.infer<typeof TextClipPropsSchema>;

export const OverlayClipPropsSchema = z.object({
  x: Unit.default(0.9),
  y: Unit.default(0.1),
  widthPct: z.number().min(1).max(100).default(15),
  opacity: Unit.default(1),
  fadeMs: z.number().int().min(0).max(2000).default(300),
});
export type OverlayClipProps = z.infer<typeof OverlayClipPropsSchema>;

export const AudioClipPropsSchema = z.object({
  volume: z.number().min(0).max(2).default(1),
  fadeInMs: z.number().int().min(0).max(10000).default(0),
  fadeOutMs: z.number().int().min(0).max(10000).default(0),
  duckUnderVoice: z.boolean().default(true),
});
export type AudioClipProps = z.infer<typeof AudioClipPropsSchema>;

const ClipBase = {
  id: z.string().min(1).max(64),
  startMs: Ms,
  durationMs: z.number().int().min(100).max(MAX_TIMELINE_MS),
};

export const VideoClipSchema = z.object({
  ...ClipBase, kind: z.literal("video"), assetId: z.uuid(), sceneId: z.uuid().nullable().default(null),
  inMs: z.number().int().min(0).max(600_000).default(0), props: VideoClipPropsSchema,
});
export const ImageClipSchema = z.object({
  ...ClipBase, kind: z.literal("image"), assetId: z.uuid(), props: VideoClipPropsSchema,
});
export const TextClipSchema = z.object({ ...ClipBase, kind: z.literal("text"), props: TextClipPropsSchema });
export const OverlayClipSchema = z.object({ ...ClipBase, kind: z.literal("overlay"), assetId: z.uuid(), props: OverlayClipPropsSchema });
export const AudioClipSchema = z.object({
  ...ClipBase, kind: z.literal("audio"), assetId: z.uuid(),
  inMs: z.number().int().min(0).max(3_600_000).default(0), props: AudioClipPropsSchema,
});

export const ClipSchema = z.discriminatedUnion("kind", [VideoClipSchema, ImageClipSchema, TextClipSchema, OverlayClipSchema, AudioClipSchema]);
export type Clip = z.infer<typeof ClipSchema>;
export type VideoClip = z.infer<typeof VideoClipSchema>;
export type ImageClip = z.infer<typeof ImageClipSchema>;
export type TextClip = z.infer<typeof TextClipSchema>;
export type OverlayClip = z.infer<typeof OverlayClipSchema>;
export type AudioClip = z.infer<typeof AudioClipSchema>;

export const TRACK_KINDS = ["video", "image", "voiceover", "music", "sfx", "text", "captions", "logo", "graphics", "overlay"] as const;
export type TrackKind = (typeof TRACK_KINDS)[number];

/** Which clip kinds each track accepts. */
export const TRACK_ACCEPTS: Record<TrackKind, Clip["kind"][]> = {
  video: ["video", "image"], image: ["image"], voiceover: ["audio"], music: ["audio"], sfx: ["audio"],
  text: ["text"], captions: ["text"], logo: ["overlay"], graphics: ["overlay"], overlay: ["overlay"],
};

export const TrackSchema = z.object({
  id: z.string().min(1).max(64),
  kind: z.enum(TRACK_KINDS),
  name: z.string().min(1).max(60),
  muted: z.boolean().default(false),
  locked: z.boolean().default(false),
  volume: z.number().min(0).max(2).default(1),
  clips: z.array(ClipSchema).max(200),
});
export type Track = z.infer<typeof TrackSchema>;

export const TimelineSchema = z.object({
  tracks: z.array(TrackSchema).max(20),
}).superRefine((tl, ctx) => {
  for (const [ti, t] of tl.tracks.entries()) {
    for (const [ci, c] of t.clips.entries()) {
      if (!TRACK_ACCEPTS[t.kind].includes(c.kind)) {
        ctx.addIssue({ code: "custom", path: ["tracks", ti, "clips", ci], message: `${c.kind} clip not allowed on ${t.kind} track` });
      }
      if (c.startMs + c.durationMs > MAX_TIMELINE_MS) {
        ctx.addIssue({ code: "custom", path: ["tracks", ti, "clips", ci], message: "Clip extends past the 60 second limit" });
      }
    }
  }
});
export type Timeline = z.infer<typeof TimelineSchema>;

export function timelineDurationMs(tl: Timeline): number {
  let end = 0;
  for (const t of tl.tracks) {
    if (!["video", "image"].includes(t.kind)) continue; // picture defines length
    for (const c of t.clips) end = Math.max(end, c.startMs + c.durationMs);
  }
  return Math.min(end, MAX_TIMELINE_MS);
}

export const ExportSettingsSchema = z.object({
  format: z.enum(["mp4_h264"]).default("mp4_h264"),
  aspectRatio: AspectRatioSchema,
  resolution: z.enum(RESOLUTIONS).default("1080p"),
  fps: z.union([z.literal(24), z.literal(25), z.literal(30), z.literal(60)]).default(30),
  quality: z.enum(["draft", "standard", "high"]).default("standard"),
  videoBitrateKbps: z.number().int().min(500).max(80_000).nullable().default(null),
  audioBitrateKbps: z.number().int().min(64).max(320).default(192),
  watermark: z.boolean().default(false),
  burnCaptions: z.boolean().default(true),
});
export type ExportSettings = z.infer<typeof ExportSettingsSchema>;
