import { z } from "zod";

export const ASPECT_RATIOS = ["16:9", "9:16", "1:1", "4:5", "21:9"] as const;
export type AspectRatio = (typeof ASPECT_RATIOS)[number];
export const AspectRatioSchema = z.enum(ASPECT_RATIOS);

export const RESOLUTIONS = ["720p", "1080p", "1440p", "4k"] as const;
export type Resolution = (typeof RESOLUTIONS)[number];

export const FRAME_RATES = [24, 25, 30, 60] as const;
export type FrameRate = (typeof FRAME_RATES)[number];

export const DURATION_PRESETS_S = [5, 10, 15, 20, 30, 45, 60] as const;
export const MAX_TIMELINE_MS = 60_000;

export const QUALITY_TIERS = ["economy", "balanced", "professional", "cinematic", "custom"] as const;
export type QualityTier = (typeof QUALITY_TIERS)[number];

export const CAMERA_MOVEMENTS = [
  "static", "dolly_in", "dolly_out", "pan_left", "pan_right", "tilt_up", "tilt_down", "tracking",
  "orbit", "crane", "handheld", "steadicam", "drone", "macro", "slow_push",
] as const;
export type CameraMovement = (typeof CAMERA_MOVEMENTS)[number];

export const CAMERA_LABELS: Record<CameraMovement, string> = {
  static: "Static tripod", dolly_in: "Dolly in", dolly_out: "Dolly out", pan_left: "Pan left",
  pan_right: "Pan right", tilt_up: "Tilt up", tilt_down: "Tilt down", tracking: "Tracking shot",
  orbit: "Orbit shot", crane: "Crane shot", handheld: "Handheld", steadicam: "Steadicam",
  drone: "Drone", macro: "Macro movement", slow_push: "Slow cinematic push",
};

/** How each movement is phrased in a generation prompt when the provider has no native camera control. */
export const CAMERA_PROMPTS: Record<CameraMovement, string> = {
  static: "locked-off static tripod shot, no camera movement",
  dolly_in: "smooth dolly-in moving steadily toward the subject",
  dolly_out: "smooth dolly-out pulling back to reveal the space",
  pan_left: "slow horizontal pan to the left",
  pan_right: "slow horizontal pan to the right",
  tilt_up: "slow tilt up",
  tilt_down: "slow tilt down",
  tracking: "lateral tracking shot following the subject at constant distance",
  orbit: "slow orbit around the subject",
  crane: "crane shot rising smoothly above the scene",
  handheld: "subtle handheld camera with natural micro-movement",
  steadicam: "fluid steadicam glide",
  drone: "aerial drone shot with smooth forward motion",
  macro: "macro close-up with very slow drift across surface detail",
  slow_push: "very slow cinematic push-in",
};

export const LENSES = ["14mm", "24mm", "35mm", "50mm", "85mm", "100mm_macro"] as const;
export type Lens = (typeof LENSES)[number];
export const LENS_PROMPTS: Record<Lens, string> = {
  "14mm": "14mm ultra-wide lens, expansive perspective",
  "24mm": "24mm wide lens",
  "35mm": "35mm cinematic lens, natural perspective",
  "50mm": "50mm standard lens",
  "85mm": "85mm portrait lens, compressed background, shallow depth of field",
  "100mm_macro": "100mm macro lens, extreme surface detail",
};

export const VISUAL_STYLES = [
  "photorealistic", "luxury_commercial", "architectural_photography", "corporate_documentary",
  "cinematic_realism", "product_photography", "film_noir", "lifestyle_advertising", "editorial_fashion",
  "minimalist", "3d_animation", "motion_graphics",
] as const;
export type VisualStyle = (typeof VISUAL_STYLES)[number];
export const STYLE_PROMPTS: Record<VisualStyle, string> = {
  photorealistic: "photorealistic, true-to-life detail",
  luxury_commercial: "luxury commercial aesthetic, refined, premium materials, immaculate styling",
  architectural_photography: "architectural photography, verticals corrected, clean lines, balanced exposure",
  corporate_documentary: "corporate documentary look, natural and credible",
  cinematic_realism: "cinematic realism, filmic contrast, natural motion",
  product_photography: "high-end product photography, controlled reflections, crisp edges",
  film_noir: "film noir, deep shadows, hard light, monochrome feel",
  lifestyle_advertising: "lifestyle advertising, warm and aspirational",
  editorial_fashion: "editorial fashion photography, bold composition",
  minimalist: "minimalist, uncluttered composition, negative space",
  "3d_animation": "high quality 3D animation render",
  motion_graphics: "clean motion graphics style",
};

export const LIGHTING_PRESETS = [
  "natural_daylight", "golden_hour", "soft_studio", "dramatic_contrast", "commercial_product",
  "warm_interior", "cool_cinematic", "overcast", "night_ambient",
] as const;
export type LightingPreset = (typeof LIGHTING_PRESETS)[number];
export const LIGHTING_PROMPTS: Record<LightingPreset, string> = {
  natural_daylight: "natural daylight through windows",
  golden_hour: "warm golden hour light, long soft shadows",
  soft_studio: "soft diffused studio lighting",
  dramatic_contrast: "dramatic high-contrast lighting",
  commercial_product: "commercial product lighting with clean highlights",
  warm_interior: "warm interior lighting, inviting ambience",
  cool_cinematic: "cool cinematic lighting, teal shadows",
  overcast: "even overcast daylight",
  night_ambient: "night-time ambient light, practical lamps",
};

export const TRANSITIONS = ["cut", "crossfade", "fade_black", "wipe_left", "slide_left"] as const;
export type Transition = (typeof TRANSITIONS)[number];

export const SHOT_TYPES = ["establishing", "wide", "medium", "close_up", "detail", "insert", "reveal"] as const;

export const CameraSchema = z.object({
  movement: z.enum(CAMERA_MOVEMENTS),
  lens: z.enum(LENSES),
  shot: z.enum(SHOT_TYPES),
});
export type Camera = z.infer<typeof CameraSchema>;

export const AdvancedLookSchema = z.object({
  depthOfField: z.enum(["deep", "medium", "shallow"]).default("medium"),
  filmGrain: z.number().min(0).max(1).default(0),
  contrast: z.number().min(-1).max(1).default(0),
  saturation: z.number().min(-1).max(1).default(0),
  exposure: z.number().min(-1).max(1).default(0),
  colourTemperatureK: z.number().int().min(2500).max(9000).default(5600),
});
export type AdvancedLook = z.infer<typeof AdvancedLookSchema>;

const SHORT_SIDE: Record<Resolution, number> = { "720p": 720, "1080p": 1080, "1440p": 1440, "4k": 2160 };
const RATIO: Record<AspectRatio, [number, number]> = {
  "16:9": [16, 9], "9:16": [9, 16], "1:1": [1, 1], "4:5": [4, 5], "21:9": [21, 9],
};

/** Output frame size; both sides even (required by yuv420p / H.264). */
export function frameSize(aspect: AspectRatio, resolution: Resolution): { width: number; height: number } {
  const short = SHORT_SIDE[resolution];
  const [w, h] = RATIO[aspect];
  const even = (n: number) => Math.round(n / 2) * 2;
  if (w >= h) return { width: even((short * w) / h), height: short };
  return { width: short, height: even((short * h) / w) };
}
