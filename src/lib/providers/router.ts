import type { AspectRatio, QualityTier } from "@/lib/domain/cinematic";
import { perSecondMicros, type ModelPricing } from "@/lib/cost/estimate";
import { pickGenerationDuration, type GenerationMode, type ModelCapabilities, type NativeResolution } from "./types";

export interface RouteRequest {
  mode: GenerationMode;
  sceneDurationS: number;
  aspectRatio: AspectRatio;
  tier: QualityTier;
  wantAudio: boolean;
  exportResolution: "720p" | "1080p" | "1440p" | "4k";
  customModelId?: string | null;
  needsLastFrame?: boolean;
}

export interface RouteChoice {
  model: ModelCapabilities;
  generatedDurationS: number;
  resolution: NativeResolution;
  withAudio: boolean;
  perSecondMicros: number;
  reframed: boolean;
  reasons: string[];
}

export interface Candidate { cap: ModelCapabilities; pricing: ModelPricing }

function targetResolution(tier: QualityTier, exportRes: RouteRequest["exportResolution"], cap: ModelCapabilities): NativeResolution {
  const want: NativeResolution =
    tier === "economy" ? "720p" :
    tier === "cinematic" && (exportRes === "4k" || exportRes === "1440p") ? "4k" :
    tier === "balanced" ? (exportRes === "720p" ? "720p" : "1080p") : "1080p";
  if (cap.resolutions.includes(want)) return want;
  return cap.defaultResolution;
}

/**
 * Pick the best model for a scene. Deterministic: score = quality preference for the tier
 * minus a cost penalty, with hard filters for mode, frames and audio.
 */
export function routeScene(req: RouteRequest, candidates: Candidate[]): RouteChoice {
  const eligible = candidates.filter(({ cap }) =>
    cap.mode === req.mode && (!req.needsLastFrame || cap.lastFrame));
  if (eligible.length === 0) throw new Error(`No available model supports ${req.mode.replace(/_/g, " ")}${req.needsLastFrame ? " with a last frame" : ""}`);

  if (req.tier === "custom" || req.customModelId) {
    const pick = eligible.find((c) => c.cap.modelId === req.customModelId);
    if (!pick) throw new Error(`Selected model ${req.customModelId ?? "(none)"} is not available for ${req.mode.replace(/_/g, " ")}`);
    return describe(pick, req, ["Model chosen manually"]);
  }

  // Value of one quality rank, in micro-USD per scene: how much extra the tier will pay for a better model.
  const rankValue = { economy: 50_000, balanced: 500_000, professional: 2_000_000, cinematic: 5_000_000 }[req.tier];
  const scored = eligible.map((c) => {
    const choice = describe(c, req, []);
    const cost = choice.perSecondMicros * choice.generatedDurationS;
    let score = c.cap.qualityRank * rankValue - cost;
    if (req.wantAudio && c.cap.nativeAudio) score += rankValue / 2;
    if (choice.reframed) score -= rankValue / 5; // native ratio preferred
    // waste: generating seconds we will trim away
    score -= (choice.generatedDurationS - req.sceneDurationS) * choice.perSecondMicros;
    if (c.cap.devOnly) score -= 1e12; // only if nothing else is available
    if (c.cap.localOnly) score -= 1e9; // own-media clips: chosen manually, or when no AI model fits
    if (c.cap.manualOnly) score -= 2e9; // e.g. AI that would change the person's own photo
    return { c, score };
  }).sort((a, b) => b.score - a.score);

  const best = scored[0].c;
  const reasons = [
    `${req.tier} tier`,
    req.wantAudio && best.cap.nativeAudio ? "native audio" : null,
    best.cap.devOnly ? "no AI provider configured: dev test pattern" : null,
    best.cap.localOnly ? "your own photo or clip, made on this computer (free, not AI)" : null,
    best.cap.onDevice ? "open-source AI on this computer (free)" : null,
  ].filter((x): x is string => Boolean(x));
  return describe(best, req, reasons);
}

function describe({ cap, pricing }: Candidate, req: RouteRequest, reasons: string[]): RouteChoice {
  const resolution = targetResolution(req.tier, req.exportResolution, cap);
  const withAudio = req.wantAudio && cap.nativeAudio;
  const generatedDurationS = pickGenerationDuration(cap, req.sceneDurationS);
  return {
    model: cap,
    generatedDurationS,
    resolution,
    withAudio,
    perSecondMicros: perSecondMicros(pricing, resolution, withAudio),
    reframed: !cap.aspectRatios.includes(req.aspectRatio),
    reasons,
  };
}
