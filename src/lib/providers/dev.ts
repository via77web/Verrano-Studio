import type { GenerationInput, ModelCapabilities, ProviderResult, ProviderStatus, VideoProvider } from "./types";
import { ProviderError } from "./types";

/**
 * DEVELOPMENT ONLY. Renders an FFmpeg test pattern (or a slow pan over the first-frame image)
 * so the pipeline can be exercised without paid API calls. It is not AI, costs nothing, is labelled
 * "not AI" everywhere, and is refused in production builds unless VERRANO_LOCAL=true
 * (set only by the Mac Dock launcher, which serves the app on this computer alone).
 */
export const DEV_MODELS: ModelCapabilities[] = [
  {
    providerId: "dev", modelId: "dev/test-pattern", displayName: "Test pattern (not AI)", mode: "text_to_video",
    durations: [2, 3, 4, 5, 6, 8, 10], resolutions: ["720p", "1080p"], defaultResolution: "720p",
    aspectRatios: ["16:9", "9:16", "1:1", "4:5", "21:9"], firstFrame: false, lastFrame: false, referenceImages: false,
    nativeAudio: true, seed: false, negativePrompt: false, qualityRank: 0, devOnly: true,
  },
  {
    providerId: "dev", modelId: "dev/test-pattern-image", displayName: "Image pan test (not AI)", mode: "image_to_video",
    durations: [2, 3, 4, 5, 6, 8, 10], resolutions: ["720p", "1080p"], defaultResolution: "720p",
    aspectRatios: ["16:9", "9:16", "1:1", "4:5", "21:9"], firstFrame: true, lastFrame: false, referenceImages: false,
    nativeAudio: false, seed: false, negativePrompt: false, qualityRank: 0, devOnly: true,
  },
];

export function devProviderAllowed(): boolean {
  const localOnly = process.env.NODE_ENV !== "production" || process.env.VERRANO_LOCAL === "true";
  return localOnly && process.env.ENABLE_DEV_TEST_PROVIDER === "true";
}

const SIZES: Record<string, Record<string, string>> = {
  "720p": { "16:9": "1280x720", "9:16": "720x1280", "1:1": "720x720", "4:5": "720x900", "21:9": "1680x720" },
  "1080p": { "16:9": "1920x1080", "9:16": "1080x1920", "1:1": "1080x1080", "4:5": "1080x1350", "21:9": "2520x1080" },
};

/** ffmpeg argv for a dev clip. Pure, exported for tests. */
export function devFfmpegArgs(input: GenerationInput, outPath: string, imagePath?: string): string[] {
  const size = SIZES[input.resolution]?.[input.aspectRatio] ?? SIZES["720p"]["16:9"];
  const [w, h] = size.split("x").map(Number);
  const d = String(input.durationS);
  if (input.modelId === "dev/test-pattern-image") {
    if (!imagePath) throw new ProviderError("Image pan test needs a first frame image", "permanent", "missing_image");
    const frames = Math.round(input.durationS * 30);
    return [
      "-y", "-hide_banner", "-loglevel", "error", "-loop", "1", "-i", imagePath,
      "-vf", `scale=${w * 2}:${h * 2}:force_original_aspect_ratio=increase,crop=${w * 2}:${h * 2},zoompan=z='min(zoom+0.0008,1.15)':d=${frames}:s=${w}x${h}:fps=30,format=yuv420p`,
      "-t", d, "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-movflags", "+faststart", outPath,
    ];
  }
  return [
    "-y", "-hide_banner", "-loglevel", "error",
    "-f", "lavfi", "-i", `testsrc2=size=${w}x${h}:rate=30:duration=${d}`,
    "-f", "lavfi", "-i", `sine=frequency=440:sample_rate=48000:duration=${d}`,
    "-vf", "drawbox=x=0:y=ih-ih/8:w=iw:h=ih/8:color=black@0.6:t=fill,format=yuv420p",
    "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart", outPath,
  ];
}

export class DevProvider implements VideoProvider {
  id = "dev";
  displayName = "Dev test pattern (not AI)";
  models = DEV_MODELS;
  allowedResultHosts: string[] = [];

  isConfigured(): boolean {
    return devProviderAllowed();
  }

  buildRequest(input: GenerationInput): Record<string, unknown> {
    return { model: input.modelId, duration: input.durationS, aspect_ratio: input.aspectRatio, resolution: input.resolution, note: "dev test pattern, not AI" };
  }

  async submit(): Promise<{ requestId: string }> {
    throw new ProviderError("Dev provider runs locally in the worker", "permanent", "local_only");
  }
  async status(): Promise<ProviderStatus> {
    return { state: "completed", rawStatus: "LOCAL" };
  }
  async result(): Promise<ProviderResult> {
    throw new ProviderError("Dev provider runs locally in the worker", "permanent", "local_only");
  }
  async cancel(): Promise<void> {}
}
