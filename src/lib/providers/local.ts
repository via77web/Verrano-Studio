import type { GenerationInput, ModelCapabilities, ProviderResult, ProviderStatus, VideoProvider } from "./types";
import { ProviderError } from "./types";

/**
 * Free, on-this-computer clips from the user's own media (not AI). Runs FFmpeg in the worker.
 *  - a photo becomes a moving shot (slow zoom or pan, picked from the scene's camera movement)
 *  - a video clip is trimmed and framed to the scene
 *  - with an "after" photo or clip, the shot wipes from before to after part-way through
 */
export const LOCAL_MODELS: ModelCapabilities[] = [
  {
    providerId: "local", modelId: "local/photo-motion", displayName: "Your photos and clips (free, on this computer)",
    mode: "image_to_video", durations: [2, 3, 4, 5, 6, 7, 8, 9, 10], resolutions: ["720p", "1080p"], defaultResolution: "1080p",
    aspectRatios: ["16:9", "9:16", "1:1", "4:5", "21:9"], firstFrame: true, lastFrame: true, referenceImages: false,
    nativeAudio: false, seed: false, negativePrompt: false, qualityRank: 1, localOnly: true,
  },
];

const RATIOS: Record<string, number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1, "4:5": 4 / 5, "21:9": 21 / 9 };
const SHORT_EDGE: Record<string, number> = { "720p": 720, "1080p": 1080 };

export function frameFor(resolution: string, aspect: string): { w: number; h: number } {
  const short = SHORT_EDGE[resolution] ?? 1080;
  const r = RATIOS[aspect] ?? 16 / 9;
  const even = (n: number) => Math.round(n / 2) * 2;
  return r >= 1 ? { w: even(short * r), h: short } : { w: short, h: even(short / r) };
}

export type Motion = "zoom_in" | "zoom_out" | "pan_left" | "pan_right" | "tilt_up" | "tilt_down" | "still";

/** Camera movement from the storyboard → photo motion. */
export function motionFor(cameraMovement: string | undefined): Motion {
  switch (cameraMovement) {
    case "dolly_out": case "crane": case "drone": return "zoom_out";
    case "pan_left": return "pan_left";
    case "pan_right": case "tracking": case "orbit": return "pan_right";
    case "tilt_up": return "tilt_up";
    case "tilt_down": return "tilt_down";
    case "static": return "still";
    default: return "zoom_in"; // dolly_in, slow_push, macro, handheld, steadicam, unset
  }
}

const FPS = 30;

/** zoompan expressions; `on` is the output frame number, N the total frames. */
function zoompan(m: Motion, n: number, w: number, h: number): string {
  const p = `(on/${Math.max(1, n - 1)})`;
  const cx = "iw/2-(iw/zoom/2)", cy = "ih/2-(ih/zoom/2)";
  const z = { zoom_in: `1+0.12*${p}`, zoom_out: `1.12-0.12*${p}`, still: `1+0.02*${p}` }[m as "zoom_in"] ?? "1.12";
  const x = m === "pan_left" ? `(iw-iw/zoom)*(1-${p})` : m === "pan_right" ? `(iw-iw/zoom)*${p}` : cx;
  const y = m === "tilt_up" ? `(ih-ih/zoom)*(1-${p})` : m === "tilt_down" ? `(ih-ih/zoom)*${p}` : cy;
  return `zoompan=z='${z}':x='${x}':y='${y}':d=1:s=${w}x${h}:fps=${FPS}`;
}

export interface LocalMedia { path: string; isVideo: boolean }

/** One input's filter chain → a [label] stream of exactly `d` seconds at w×h, 30 fps. */
function chain(idx: number, media: LocalMedia, motion: Motion, d: number, w: number, h: number, label: string): string {
  const n = Math.round(d * FPS);
  if (media.isVideo) {
    return `[${idx}:v]scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h},setsar=1,fps=${FPS},` +
      `tpad=stop_mode=clone:stop_duration=${d},trim=duration=${d},setpts=PTS-STARTPTS,scale=out_range=tv,format=yuv420p[${label}]`;
  }
  // Upscale 2× before zoompan so slow moves stay smooth.
  return `[${idx}:v]scale=${w * 2}:${h * 2}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w * 2}:${h * 2},setsar=1,` +
    `${zoompan(motion, n, w, h)},trim=duration=${d},setpts=PTS-STARTPTS,scale=out_range=tv,format=yuv420p[${label}]`;
}

function inputArgs(m: LocalMedia, d: number): string[] {
  return m.isVideo ? ["-t", String(d + 1), "-i", m.path] : ["-loop", "1", "-framerate", String(FPS), "-t", String(d), "-i", m.path];
}

/** FFmpeg argv for a local clip. Pure, exported for tests. */
export function localFfmpegArgs(input: GenerationInput, outPath: string, first: LocalMedia, last?: LocalMedia): string[] {
  const { w, h } = frameFor(input.resolution, input.aspectRatio);
  const d = input.durationS;
  const motion = motionFor(input.motion);
  const args = ["-y", "-hide_banner", "-loglevel", "error", ...inputArgs(first, d)];
  let graph: string;
  if (last) {
    // Before → after: hold "before", wipe across at ~40% of the shot, finish on "after".
    args.push(...inputArgs(last, d));
    const wipe = Math.min(1.2, d * 0.25);
    const offset = Math.max(0.5, d * 0.4);
    graph = `${chain(0, first, motion, d, w, h, "a")};${chain(1, last, motion, d, w, h, "b")};` +
      `[a][b]xfade=transition=wipeleft:duration=${wipe.toFixed(2)}:offset=${offset.toFixed(2)},trim=duration=${d},setpts=PTS-STARTPTS[v]`;
  } else {
    graph = chain(0, first, motion, d, w, h, "v");
  }
  return [
    ...args, "-filter_complex", graph, "-map", "[v]", "-an", "-t", String(d), "-r", String(FPS),
    "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-color_range", "tv", "-movflags", "+faststart", outPath,
  ];
}

export class LocalProvider implements VideoProvider {
  id = "local";
  displayName = "Your photos and clips (free)";
  models = LOCAL_MODELS;
  allowedResultHosts: string[] = [];

  isConfigured(): boolean {
    return true;
  }
  buildRequest(input: GenerationInput): Record<string, unknown> {
    return { model: input.modelId, duration: input.durationS, aspect_ratio: input.aspectRatio, resolution: input.resolution, motion: motionFor(input.motion), note: "made from your own media on this computer, not AI" };
  }
  async submit(): Promise<{ requestId: string }> {
    throw new ProviderError("Local clips are made in the worker", "permanent", "local_only");
  }
  async status(): Promise<ProviderStatus> {
    return { state: "completed", rawStatus: "LOCAL" };
  }
  async result(): Promise<ProviderResult> {
    throw new ProviderError("Local clips are made in the worker", "permanent", "local_only");
  }
  async cancel(): Promise<void> {}
}
