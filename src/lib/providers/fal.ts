import {
  ProviderError, type GenerationInput, type ModelCapabilities, type ProviderResult, type ProviderStatus, type VideoProvider,
} from "./types";

/**
 * fal.ai queue API adapter.
 * Docs (verified 2026-12-07): https://fal.ai/docs/documentation/model-apis/inference/queue.md
 */
const QUEUE_BASE = "https://queue.fal.run";

export const FAL_MODELS: ModelCapabilities[] = [
  {
    providerId: "fal", modelId: "fal-ai/kling-video/v2.5-turbo/pro/text-to-video", displayName: "Kling 2.5 Turbo Pro",
    mode: "text_to_video", durations: [5, 10], resolutions: ["1080p"], defaultResolution: "1080p",
    aspectRatios: ["16:9", "9:16", "1:1"], firstFrame: false, lastFrame: false, referenceImages: false,
    nativeAudio: false, seed: false, negativePrompt: true, qualityRank: 3,
  },
  {
    providerId: "fal", modelId: "fal-ai/kling-video/v2.5-turbo/pro/image-to-video", displayName: "Kling 2.5 Turbo Pro (image)",
    mode: "image_to_video", durations: [5, 10], resolutions: ["1080p"], defaultResolution: "1080p",
    aspectRatios: ["16:9", "9:16", "1:1"], firstFrame: true, lastFrame: true, referenceImages: false,
    nativeAudio: false, seed: false, negativePrompt: true, qualityRank: 3,
  },
  {
    providerId: "fal", modelId: "fal-ai/veo3.1/fast", displayName: "Veo 3.1 Fast",
    mode: "text_to_video", durations: [4, 6, 8], resolutions: ["720p", "1080p", "4k"], defaultResolution: "1080p",
    aspectRatios: ["16:9", "9:16"], firstFrame: false, lastFrame: false, referenceImages: false,
    nativeAudio: true, seed: true, negativePrompt: true, qualityRank: 4,
  },
  {
    providerId: "fal", modelId: "fal-ai/veo3.1/fast/image-to-video", displayName: "Veo 3.1 Fast (image)",
    mode: "image_to_video", durations: [4, 6, 8], resolutions: ["720p", "1080p", "4k"], defaultResolution: "1080p",
    aspectRatios: ["16:9", "9:16"], firstFrame: true, lastFrame: false, referenceImages: false,
    nativeAudio: true, seed: true, negativePrompt: true, qualityRank: 4,
  },
];

/** Status/result/cancel URLs use only owner/app (endpoint path → 405). */
export function falAppPath(modelId: string): string {
  const [owner, app] = modelId.split("/");
  if (!owner || !app) throw new ProviderError(`Invalid fal model id: ${modelId}`, "permanent", "invalid_model");
  return `${owner}/${app}`;
}

const RATIO: Record<string, number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1, "4:5": 4 / 5, "21:9": 21 / 9 };

/** Closest native ratio in shape (log distance); the render step reframes to the exact target. */
function nearestAspect(cap: ModelCapabilities, aspect: GenerationInput["aspectRatio"]): string {
  if (cap.aspectRatios.includes(aspect)) return aspect;
  const want = Math.log(RATIO[aspect] ?? 16 / 9);
  return [...cap.aspectRatios].sort((a, b) => Math.abs(Math.log(RATIO[a]) - want) - Math.abs(Math.log(RATIO[b]) - want))[0] ?? "16:9";
}

export class FalProvider implements VideoProvider {
  id = "fal";
  displayName = "fal.ai";
  models = FAL_MODELS;
  /** Suffix-matched. Extra hosts can be added with RESULT_HOST_ALLOWLIST if fal changes its CDN. */
  allowedResultHosts = ["fal.media", "fal.run", "fal.ai"];

  constructor(private readonly key: string | undefined = process.env.FAL_KEY, private readonly fetchImpl: typeof fetch = fetch) {}

  isConfigured(): boolean {
    return Boolean(this.key);
  }

  private cap(modelId: string): ModelCapabilities {
    const cap = this.models.find((m) => m.modelId === modelId);
    if (!cap) throw new ProviderError(`Unknown fal model ${modelId}`, "permanent", "unknown_model");
    return cap;
  }

  buildRequest(input: GenerationInput): Record<string, unknown> {
    const cap = this.cap(input.modelId);
    const body: Record<string, unknown> = { prompt: input.prompt };
    if (input.negativePrompt && cap.negativePrompt) body.negative_prompt = input.negativePrompt;

    if (input.modelId.startsWith("fal-ai/kling-video/")) {
      body.duration = String(input.durationS);
      if (cap.mode === "text_to_video") body.aspect_ratio = nearestAspect(cap, input.aspectRatio);
      if (cap.mode === "image_to_video") {
        if (!input.firstFrameUrl) throw new ProviderError("Image-to-video needs a first frame image", "permanent", "missing_image");
        body.image_url = input.firstFrameUrl;
        if (input.lastFrameUrl) body.tail_image_url = input.lastFrameUrl;
      }
    } else if (input.modelId.startsWith("fal-ai/veo3.1/")) {
      body.duration = `${input.durationS}s`;
      body.resolution = cap.resolutions.includes(input.resolution) ? input.resolution : cap.defaultResolution;
      body.generate_audio = input.generateAudio;
      if (input.seed !== undefined) body.seed = input.seed;
      if (cap.mode === "image_to_video") {
        if (!input.firstFrameUrl) throw new ProviderError("Image-to-video needs a first frame image", "permanent", "missing_image");
        body.image_url = input.firstFrameUrl;
        body.aspect_ratio = cap.aspectRatios.includes(input.aspectRatio) ? input.aspectRatio : "auto";
      } else {
        body.aspect_ratio = nearestAspect(cap, input.aspectRatio);
      }
    } else {
      throw new ProviderError(`No input mapper for ${input.modelId}`, "permanent", "unknown_model");
    }
    return body;
  }

  private async call(url: string, init: RequestInit): Promise<unknown> {
    if (!this.key) throw new ProviderError("FAL_KEY is not configured", "permanent", "not_configured");
    let res: Response;
    try {
      res = await this.fetchImpl(url, {
        ...init,
        headers: { Authorization: `Key ${this.key}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(30_000),
      });
    } catch (e) {
      throw new ProviderError(`Network error contacting fal.ai: ${(e as Error).message}`, "recoverable", "network");
    }
    const text = await res.text();
    let json: unknown = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON error body */ }
    if (!res.ok) {
      const detail = typeof json === "object" && json && "detail" in json ? JSON.stringify((json as { detail: unknown }).detail) : text.slice(0, 500);
      const recoverable = res.status === 429 || res.status >= 500;
      throw new ProviderError(`fal.ai ${res.status}: ${detail}`, recoverable ? "recoverable" : "permanent", `http_${res.status}`, res.status);
    }
    return json;
  }

  async submit(input: GenerationInput): Promise<{ requestId: string }> {
    const body = this.buildRequest(input);
    const url = new URL(`${QUEUE_BASE}/${input.modelId}`);
    if (input.webhookUrl) url.searchParams.set("fal_webhook", input.webhookUrl);
    const json = (await this.call(url.toString(), { method: "POST", body: JSON.stringify(body) })) as { request_id?: string };
    if (!json?.request_id) throw new ProviderError("fal.ai did not return a request_id", "permanent", "bad_response");
    return { requestId: json.request_id };
  }

  async status(requestId: string, modelId: string): Promise<ProviderStatus> {
    const json = (await this.call(`${QUEUE_BASE}/${falAppPath(modelId)}/requests/${encodeURIComponent(requestId)}/status?logs=1`, { method: "GET" })) as {
      status?: string; queue_position?: number; logs?: { message?: string }[]; error?: string;
    };
    const raw = json?.status ?? "UNKNOWN";
    const logs = (json?.logs ?? []).map((l) => l.message ?? "").filter(Boolean).slice(-5);
    switch (raw) {
      case "IN_QUEUE": return { state: "queued", rawStatus: raw, queuePosition: json.queue_position, logs };
      case "IN_PROGRESS": return { state: "running", rawStatus: raw, logs };
      case "COMPLETED": return json.error ? { state: "failed", rawStatus: raw, error: json.error, logs } : { state: "completed", rawStatus: raw, logs };
      default: return { state: "running", rawStatus: raw, logs };
    }
  }

  async result(requestId: string, modelId: string): Promise<ProviderResult> {
    const json = (await this.call(`${QUEUE_BASE}/${falAppPath(modelId)}/requests/${encodeURIComponent(requestId)}`, { method: "GET" })) as {
      video?: { url?: string; content_type?: string; file_size?: number }; seed?: number;
    };
    const url = json?.video?.url;
    if (!url) throw new ProviderError("fal.ai result has no video url", "permanent", "no_video");
    return { videoUrl: url, contentType: json.video?.content_type, fileSize: json.video?.file_size, seed: json.seed };
  }

  async cancel(requestId: string, modelId: string): Promise<void> {
    try {
      await this.call(`${QUEUE_BASE}/${falAppPath(modelId)}/requests/${encodeURIComponent(requestId)}/cancel`, { method: "PUT" });
    } catch (e) {
      // 400 ALREADY_COMPLETED / 404 NOT_FOUND are acceptable outcomes of a best-effort cancel
      if (e instanceof ProviderError && (e.httpStatus === 400 || e.httpStatus === 404)) return;
      throw e;
    }
  }
}
