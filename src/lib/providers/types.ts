import type { AspectRatio } from "@/lib/domain/cinematic";

export type GenerationMode = "text_to_video" | "image_to_video";
export type NativeResolution = "720p" | "1080p" | "4k";

export interface ModelCapabilities {
  providerId: string;
  modelId: string;
  displayName: string;
  mode: GenerationMode;
  /** Durations (seconds) the model can generate in one request. */
  durations: number[];
  resolutions: NativeResolution[];
  defaultResolution: NativeResolution;
  /** Aspect ratios produced natively. Others are reframed at render time. */
  aspectRatios: AspectRatio[];
  firstFrame: boolean;
  lastFrame: boolean;
  referenceImages: boolean;
  nativeAudio: boolean;
  seed: boolean;
  negativePrompt: boolean;
  /** Higher = better visual quality, used by the router. */
  qualityRank: number;
  /** True for non-AI development providers. Never selectable in production. */
  devOnly?: boolean;
  /** Free, runs on this computer from the user's own media. Only auto-picked when nothing else fits. */
  localOnly?: boolean;
  /** Runs on this computer (free, no network). */
  onDevice?: boolean;
  /** Only used when picked by hand on the scene (or when nothing else fits). */
  manualOnly?: boolean;
}

export interface GenerationInput {
  modelId: string;
  prompt: string;
  negativePrompt?: string;
  durationS: number;
  aspectRatio: AspectRatio;
  resolution: NativeResolution;
  generateAudio: boolean;
  seed?: number;
  /** Short-lived signed URLs, never stored. */
  firstFrameUrl?: string;
  lastFrameUrl?: string;
  webhookUrl?: string;
  /** Storyboard camera movement (used by local photo motion). */
  motion?: string;
}

export type ProviderJobState = "queued" | "running" | "completed" | "failed";

export interface ProviderStatus {
  state: ProviderJobState;
  queuePosition?: number;
  rawStatus: string;
  logs?: string[];
  error?: string;
}

export interface ProviderResult {
  videoUrl: string;
  contentType?: string;
  fileSize?: number;
  seed?: number;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly kind: "recoverable" | "permanent",
    public readonly code: string,
    public readonly httpStatus?: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export interface VideoProvider {
  id: string;
  displayName: string;
  models: ModelCapabilities[];
  isConfigured(): boolean;
  /** Provider-native request body (no secrets). Stored for traceability. */
  buildRequest(input: GenerationInput): Record<string, unknown>;
  submit(input: GenerationInput): Promise<{ requestId: string }>;
  status(requestId: string, modelId: string): Promise<ProviderStatus>;
  result(requestId: string, modelId: string): Promise<ProviderResult>;
  cancel(requestId: string, modelId: string): Promise<void>;
  /** Hosts the result URL may come from (for the safe downloader). */
  allowedResultHosts: string[];
}

/** Smallest supported duration ≥ wanted; or the longest available. */
export function pickGenerationDuration(cap: Pick<ModelCapabilities, "durations">, wantedS: number): number {
  const sorted = [...cap.durations].sort((a, b) => a - b);
  return sorted.find((d) => d >= wantedS - 1e-6) ?? sorted[sorted.length - 1];
}
