import { existsSync } from "node:fs";
import { join } from "node:path";
import type { AspectRatio } from "@/lib/domain/cinematic";
import type { ModelCapabilities, ProviderResult, ProviderStatus, VideoProvider, GenerationInput } from "./types";
import { ProviderError } from "./types";

/**
 * Free, open-source AI video (LTX) running on this Mac through the MLX port
 * github.com/dgrauet/ltx-2-mlx. No network calls and no charges: the worker runs the CLI.
 *
 * Settings (.env.local):
 *   VERRANO_LTX_DIR      folder of the ltx-2-mlx checkout (required; enables the provider)
 *   VERRANO_LTX_MODEL    weight pack, default dgrauet/ltx-2.3-mlx-q8
 *   VERRANO_LTX_PIPELINE CLI mode flag, default --distilled (fastest)
 *   VERRANO_LTX_LOW_RAM  "false" to turn off --low-ram (default on, for 24 GB Macs)
 *   VERRANO_LTX_QUALITY  "fast" (about 768 px) or "hq" (about 1280 px), default fast
 *   VERRANO_LTX_MAX_S    longest clip it generates (default 5 s); longer scenes hold the last frame
 */
const BASE = {
  providerId: "ltx", durations: [2, 3, 4, 5, 6, 7, 8, 9, 10], resolutions: ["720p", "1080p"] as ModelCapabilities["resolutions"],
  defaultResolution: "1080p" as const, aspectRatios: ["16:9", "9:16", "1:1", "4:5", "21:9"] as AspectRatio[],
  referenceImages: false, nativeAudio: false, seed: true, negativePrompt: false, qualityRank: 2, onDevice: true,
};

export const LTX_MODELS: ModelCapabilities[] = [
  { ...BASE, modelId: "ltx/ltx-2.3", displayName: "AI on this Mac (LTX, free)", mode: "text_to_video", firstFrame: false, lastFrame: false },
  // Animating a photo with AI changes it, so for photo scenes it is picked by hand; photo motion stays the default.
  { ...BASE, modelId: "ltx/ltx-2.3-image", displayName: "AI on this Mac: animate photo (LTX, free)", mode: "image_to_video", firstFrame: true, lastFrame: true, manualOnly: true },
];

export const LTX_FPS = 24;

/** Generation size: multiples of 32, about 768 px (fast) or 1280 px (hq) on the long edge. */
export function ltxSize(aspect: string, quality: string = process.env.VERRANO_LTX_QUALITY ?? "fast"): { w: number; h: number } {
  const hq = quality === "hq";
  const table: Record<string, [number, number]> = hq
    ? { "16:9": [1280, 704], "9:16": [704, 1280], "1:1": [960, 960], "4:5": [768, 960], "21:9": [1344, 576] }
    : { "16:9": [768, 448], "9:16": [448, 768], "1:1": [576, 576], "4:5": [512, 640], "21:9": [896, 384] };
  const [w, h] = table[aspect] ?? table["16:9"];
  return { w, h };
}

/** Frame count on the model's 8k+1 grid that covers `seconds` (capped by VERRANO_LTX_MAX_S). */
export function ltxFrames(seconds: number, maxS = Number(process.env.VERRANO_LTX_MAX_S ?? 5)): number {
  const s = Math.max(1, Math.min(seconds, maxS > 0 ? maxS : 5));
  return Math.ceil((s * LTX_FPS - 1) / 8) * 8 + 1;
}

export function ltxDir(): string | null {
  const d = process.env.VERRANO_LTX_DIR?.trim();
  return d ? d : null;
}

export function ltxBinary(dir = ltxDir()): string | null {
  return dir ? join(dir, ".venv", "bin", "ltx-2-mlx") : null;
}

/** CLI argv for one clip. Pure, exported for tests. */
export function ltxArgs(input: GenerationInput, outPath: string, frames: { first?: string; last?: string } = {}): string[] {
  const { w, h } = ltxSize(input.aspectRatio);
  const args = ["generate", "--model", process.env.VERRANO_LTX_MODEL || "dgrauet/ltx-2.3-mlx-q8"];
  if (process.env.VERRANO_LTX_LOW_RAM !== "false") args.push("--low-ram");
  args.push(process.env.VERRANO_LTX_PIPELINE || "--distilled");
  args.push("--prompt", input.prompt, "-f", String(ltxFrames(input.durationS)), "--frame-rate", String(LTX_FPS), "-W", String(w), "-H", String(h));
  if (input.seed !== undefined) args.push("--seed", String(input.seed));
  if (frames.first && frames.last) args.push("--image", frames.first, "0", "1.0", "guide", "--image", frames.last, "last", "1.0", "guide");
  else if (frames.first) args.push("--image", frames.first);
  args.push("-o", outPath);
  return args;
}

export class LtxProvider implements VideoProvider {
  id = "ltx";
  displayName = "AI on this Mac (LTX, free)";
  models = LTX_MODELS;
  allowedResultHosts: string[] = [];

  isConfigured(): boolean {
    const bin = ltxBinary();
    return Boolean(bin && existsSync(bin));
  }
  buildRequest(input: GenerationInput): Record<string, unknown> {
    const { w, h } = ltxSize(input.aspectRatio);
    return { model: process.env.VERRANO_LTX_MODEL || "dgrauet/ltx-2.3-mlx-q8", frames: ltxFrames(input.durationS), fps: LTX_FPS, width: w, height: h, note: "open-source AI on this Mac, free" };
  }
  async submit(): Promise<{ requestId: string }> {
    throw new ProviderError("LTX clips are made in the worker", "permanent", "local_only");
  }
  async status(): Promise<ProviderStatus> {
    return { state: "completed", rawStatus: "LOCAL" };
  }
  async result(): Promise<ProviderResult> {
    throw new ProviderError("LTX clips are made in the worker", "permanent", "local_only");
  }
  async cancel(): Promise<void> {}
}
