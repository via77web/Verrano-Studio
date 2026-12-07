import type { GenerationInput, ModelCapabilities, ProviderResult, ProviderStatus, VideoProvider } from "./types";
import { ProviderError } from "./types";

/**
 * AI video through Cloudflare Workers AI (third-party models billed per second by Cloudflare).
 * The call is synchronous: the worker posts the request and gets a video URL back.
 *
 * Settings: CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_AI_TOKEN (a token with Workers AI rights).
 * Prices (micro-USD per second) live in the ai_models catalogue; see the migration.
 */
const COMMON = {
  providerId: "cloudflare", durations: [6, 8, 10], resolutions: ["720p", "1080p"] as ModelCapabilities["resolutions"],
  defaultResolution: "1080p" as const, aspectRatios: ["16:9", "9:16"] as ModelCapabilities["aspectRatios"],
  referenceImages: false, nativeAudio: true, seed: false, negativePrompt: false, qualityRank: 3,
};

export const CLOUDFLARE_MODELS: ModelCapabilities[] = [
  { ...COMMON, modelId: "lightricks/ltx-2-3-fast", displayName: "LTX 2.3 Fast (Cloudflare)", mode: "text_to_video", firstFrame: false, lastFrame: false },
  { ...COMMON, modelId: "lightricks/ltx-2-3-fast:image", displayName: "LTX 2.3 Fast from photo (Cloudflare)", mode: "image_to_video", firstFrame: true, lastFrame: true },
];

/** Catalogue id → Workers AI model name (image mode is the same model with image_uri). */
export function cfModelName(modelId: string): string {
  return modelId.replace(/:image$/, "");
}

export function cfResolution(resolution: string, aspect: string): string {
  const portrait = aspect === "9:16";
  if (resolution === "720p") return portrait ? "720x1280" : "1280x720";
  return portrait ? "1080x1920" : "1920x1080";
}

/** Request body for POST /accounts/{id}/ai/run. Pure, exported for tests. */
export function cfRequest(input: GenerationInput): { model: string; input: Record<string, unknown> } {
  const body: Record<string, unknown> = {
    prompt: input.prompt, duration: input.durationS, resolution: cfResolution(input.resolution, input.aspectRatio),
    fps: 24, generate_audio: input.generateAudio,
  };
  if (input.firstFrameUrl) body.image_uri = input.firstFrameUrl;
  if (input.lastFrameUrl) body.last_frame_uri = input.lastFrameUrl;
  return { model: cfModelName(input.modelId), input: body };
}

/** Finds the video URL in the response, which may be wrapped in `result`. */
export function cfVideoUrl(json: unknown): string | null {
  const o = json as { result?: { video?: string; result?: { video?: string } }; video?: string };
  return o?.result?.video ?? o?.result?.result?.video ?? o?.video ?? null;
}

export class CloudflareAiProvider implements VideoProvider {
  id = "cloudflare";
  displayName = "Cloudflare Workers AI";
  models = CLOUDFLARE_MODELS;
  /** Result hosts vary by partner; the download still goes through the SSRF-safe fetcher. Extra hosts: RESULT_HOST_ALLOWLIST. */
  allowedResultHosts = ["cloudflare.com", "cloudflarestorage.com", "r2.dev", "ltx.io", "lightricks.com", "ltx.video"];

  constructor(
    private readonly account = process.env.CLOUDFLARE_ACCOUNT_ID,
    private readonly token = process.env.CLOUDFLARE_AI_TOKEN,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  isConfigured(): boolean {
    return Boolean(this.account && this.token);
  }
  buildRequest(input: GenerationInput): Record<string, unknown> {
    const r = cfRequest({ ...input, firstFrameUrl: input.firstFrameUrl ? "<signed-url>" : undefined, lastFrameUrl: input.lastFrameUrl ? "<signed-url>" : undefined });
    return { model: r.model, ...r.input };
  }

  /** Runs one clip and returns the video URL. Called by the worker. */
  async generate(input: GenerationInput, timeoutMs = 15 * 60_000): Promise<string> {
    if (!this.isConfigured()) throw new ProviderError("Cloudflare AI is not set up on this server.", "permanent", "not_configured");
    const res = await this.fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${this.account}/ai/run`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(cfRequest(input)),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    let json: unknown = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    if (!res.ok) {
      const msg = (json as { errors?: { message?: string }[] })?.errors?.[0]?.message ?? text.slice(0, 300);
      // 429/5xx before generation started: safe to retry. Anything else is final.
      throw new ProviderError(`Cloudflare AI: ${msg}`, res.status === 429 || res.status >= 500 ? "recoverable" : "permanent", `cf_${res.status}`, res.status);
    }
    const url = cfVideoUrl(json);
    if (!url) throw new ProviderError("Cloudflare AI returned no video", "permanent", "invalid_output");
    return url;
  }

  async submit(): Promise<{ requestId: string }> {
    throw new ProviderError("Cloudflare AI clips are made in the worker", "permanent", "sync_only");
  }
  async status(): Promise<ProviderStatus> {
    return { state: "completed", rawStatus: "SYNC" };
  }
  async result(): Promise<ProviderResult> {
    throw new ProviderError("Cloudflare AI clips are made in the worker", "permanent", "sync_only");
  }
  async cancel(): Promise<void> {}
}
