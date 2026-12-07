import { z } from "zod";

/** ai_models.pricing JSON, micro-USD per generated second. */
export const ModelPricingSchema = z.object({
  per_second: z.record(z.string(), z.object({ silent: z.number().int().min(0), audio: z.number().int().min(0).optional() })),
});
export type ModelPricing = z.infer<typeof ModelPricingSchema>;

export interface SceneCostInput {
  pricing: ModelPricing;
  generatedSeconds: number;
  resolution: string;
  withAudio: boolean;
  variations?: number;
}

export function perSecondMicros(pricing: ModelPricing, resolution: string, withAudio: boolean): number {
  const tier = pricing.per_second[resolution] ?? pricing.per_second["default"] ?? Object.values(pricing.per_second)[0];
  if (!tier) throw new Error("Model has no pricing configured");
  if (withAudio) {
    if (tier.audio === undefined) throw new Error("Model has no audio pricing");
    return tier.audio;
  }
  return tier.silent;
}

export function estimateSceneMicros(i: SceneCostInput): number {
  const variations = Math.max(1, Math.floor(i.variations ?? 1));
  return Math.round(perSecondMicros(i.pricing, i.resolution, i.withAudio) * i.generatedSeconds) * variations;
}

export interface ProjectEstimate {
  scenes: { sceneId: string; modelId: string; generatedSeconds: number; micros: number }[];
  generationMicros: number;
  renderMicros: number;
  totalMicros: number;
}

export function sumEstimate(scenes: ProjectEstimate["scenes"], renderMicros = 0): ProjectEstimate {
  const generationMicros = scenes.reduce((a, s) => a + s.micros, 0);
  return { scenes, generationMicros, renderMicros, totalMicros: generationMicros + renderMicros };
}
