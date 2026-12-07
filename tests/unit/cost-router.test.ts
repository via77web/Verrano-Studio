import { describe, expect, it } from "vitest";
import { estimateSceneMicros, perSecondMicros, sumEstimate } from "@/lib/cost/estimate";
import { routeScene, type Candidate } from "@/lib/providers/router";
import { FAL_MODELS } from "@/lib/providers/fal";
import { DEV_MODELS } from "@/lib/providers/dev";
import { pickGenerationDuration } from "@/lib/providers/types";
import { formatMicros, usdToMicros } from "@/lib/money";

const kling = { per_second: { "1080p": { silent: 70_000 } } };
const veo = { per_second: { "720p": { silent: 100_000, audio: 150_000 }, "1080p": { silent: 100_000, audio: 150_000 }, "4k": { silent: 300_000, audio: 350_000 } } };
const cands: Candidate[] = FAL_MODELS.map((cap) => ({ cap, pricing: cap.modelId.includes("kling") ? kling : veo }));

describe("money", () => {
  it("converts and formats", () => {
    expect(usdToMicros(0.07)).toBe(70_000);
    expect(usdToMicros(1.234567)).toBe(1_234_567);
    expect(formatMicros(350_000)).toBe("$0.35");
    expect(formatMicros(12_500_000)).toBe("$12.50");
    expect(() => usdToMicros(Number.NaN)).toThrow();
  });
});

describe("cost estimate", () => {
  it("uses resolution and audio tiers", () => {
    expect(perSecondMicros(veo, "4k", true)).toBe(350_000);
    expect(perSecondMicros(veo, "unknown", false)).toBe(100_000);
    expect(() => perSecondMicros(kling, "1080p", true)).toThrow(/audio/);
    expect(estimateSceneMicros({ pricing: kling, generatedSeconds: 5, resolution: "1080p", withAudio: false, variations: 2 })).toBe(700_000);
    expect(sumEstimate([{ sceneId: "a", modelId: "m", generatedSeconds: 5, micros: 350_000 }], 10).totalMicros).toBe(350_010);
  });
});

describe("router", () => {
  it("rounds durations up to what the model can generate", () => {
    expect(pickGenerationDuration({ durations: [5, 10] }, 6)).toBe(10);
    expect(pickGenerationDuration({ durations: [4, 6, 8] }, 3)).toBe(4);
    expect(pickGenerationDuration({ durations: [4, 6, 8] }, 12)).toBe(8);
  });
  it("economy prefers the cheaper model for the whole shot", () => {
    const r = routeScene({ mode: "text_to_video", sceneDurationS: 5, aspectRatio: "16:9", tier: "economy", wantAudio: false, exportResolution: "1080p" }, cands);
    expect(r.model.modelId).toContain("kling");
    expect(r.generatedDurationS).toBe(5);
  });
  it("cinematic with audio picks Veo with audio at 4k", () => {
    const r = routeScene({ mode: "text_to_video", sceneDurationS: 6, aspectRatio: "16:9", tier: "cinematic", wantAudio: true, exportResolution: "4k" }, cands);
    expect(r.model.modelId).toBe("fal-ai/veo3.1/fast");
    expect(r.withAudio).toBe(true);
    expect(r.resolution).toBe("4k");
    expect(r.perSecondMicros).toBe(350_000);
  });
  it("needs a last frame → Kling image-to-video only", () => {
    const r = routeScene({ mode: "image_to_video", sceneDurationS: 5, aspectRatio: "16:9", tier: "cinematic", wantAudio: false, exportResolution: "1080p", needsLastFrame: true }, cands);
    expect(r.model.modelId).toContain("kling-video/v2.5-turbo/pro/image-to-video");
  });
  it("flags reframing for non-native aspect ratios", () => {
    const r = routeScene({ mode: "text_to_video", sceneDurationS: 4, aspectRatio: "1:1", tier: "professional", wantAudio: false, exportResolution: "1080p", customModelId: "fal-ai/veo3.1/fast" }, cands);
    expect(r.reframed).toBe(true);
  });
  it("custom model must exist", () => {
    expect(() => routeScene({ mode: "text_to_video", sceneDurationS: 4, aspectRatio: "16:9", tier: "custom", wantAudio: false, exportResolution: "1080p", customModelId: "nope" }, cands)).toThrow();
  });
  it("never prefers the dev provider when a real one exists", () => {
    const dev = DEV_MODELS.map((cap) => ({ cap, pricing: { per_second: { default: { silent: 0, audio: 0 } } } }));
    const r = routeScene({ mode: "text_to_video", sceneDurationS: 5, aspectRatio: "16:9", tier: "economy", wantAudio: false, exportResolution: "1080p" }, [...dev, ...cands]);
    expect(r.model.devOnly).toBeFalsy();
  });
});
