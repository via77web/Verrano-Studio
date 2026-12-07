import { describe, expect, it } from "vitest";
import { frameFor, LOCAL_MODELS, motionFor } from "@/lib/providers/local";
import { DEV_MODELS } from "@/lib/providers/dev";
import { FAL_MODELS } from "@/lib/providers/fal";
import { routeScene, type Candidate } from "@/lib/providers/router";

const free = { per_second: { default: { silent: 0, audio: 0 } } };
const req = { mode: "image_to_video" as const, sceneDurationS: 5, aspectRatio: "16:9" as const, tier: "balanced" as const, wantAudio: false, exportResolution: "1080p" as const };

describe("local photo-motion helpers", () => {
  it("sizes frames from the short edge, always even", () => {
    expect(frameFor("1080p", "16:9")).toEqual({ w: 1920, h: 1080 });
    expect(frameFor("1080p", "9:16")).toEqual({ w: 1080, h: 1920 });
    expect(frameFor("720p", "1:1")).toEqual({ w: 720, h: 720 });
    const f = frameFor("720p", "4:5");
    expect(f.w % 2 + f.h % 2).toBe(0);
  });
  it("maps storyboard camera moves to photo motion", () => {
    expect(motionFor("dolly_out")).toBe("zoom_out");
    expect(motionFor("pan_left")).toBe("pan_left");
    expect(motionFor("orbit")).toBe("pan_right");
    expect(motionFor("tilt_up")).toBe("tilt_up");
    expect(motionFor("static")).toBe("still");
    expect(motionFor(undefined)).toBe("zoom_in");
  });
});

describe("routing with own media", () => {
  const local: Candidate[] = LOCAL_MODELS.map((cap) => ({ cap, pricing: free }));
  const dev: Candidate[] = DEV_MODELS.map((cap) => ({ cap, pricing: free }));
  it("free mode: a photo scene uses the local model, not the test pattern", () => {
    const r = routeScene(req, [...dev, ...local]);
    expect(r.model.modelId).toBe("local/photo-motion");
    expect(r.perSecondMicros).toBe(0);
  });
  it("paid mode: AI models still win unless local is chosen manually", () => {
    const fal: Candidate[] = FAL_MODELS.map((cap) => ({ cap, pricing: { per_second: { default: { silent: 70_000 } } } }));
    expect(routeScene(req, [...local, ...fal]).model.localOnly).toBeFalsy();
    expect(routeScene({ ...req, tier: "custom", customModelId: "local/photo-motion" }, [...local, ...fal]).model.modelId).toBe("local/photo-motion");
  });
});

describe("LTX on-device AI", async () => {
  const { LTX_MODELS, ltxArgs, ltxFrames, ltxSize } = await import("@/lib/providers/ltx");
  const ltx: Candidate[] = LTX_MODELS.map((cap) => ({ cap, pricing: free }));
  const local: Candidate[] = LOCAL_MODELS.map((cap) => ({ cap, pricing: free }));
  const dev: Candidate[] = DEV_MODELS.map((cap) => ({ cap, pricing: free }));
  it("uses the model's 8k+1 frame grid and caps clip length", () => {
    expect(ltxFrames(4, 5)).toBe(97);
    expect(ltxFrames(2, 5)).toBe(49);
    expect(ltxFrames(9, 5)).toBe(121);
    expect((ltxFrames(3, 5) - 1) % 8).toBe(0);
  });
  it("sizes are multiples of 32", () => {
    for (const a of ["16:9", "9:16", "1:1", "4:5", "21:9"]) for (const q of ["fast", "hq"]) {
      const { w, h } = ltxSize(a, q);
      expect(w % 32 + h % 32).toBe(0);
    }
  });
  it("builds the CLI call with first and last frames", () => {
    const a = ltxArgs({ ...req, modelId: "ltx/ltx-2.3-image", prompt: "kitchen", durationS: 4, resolution: "1080p", generateAudio: false }, "/o.mp4", { first: "/a.png", last: "/b.png" });
    expect(a.slice(0, 3)).toEqual(["generate", "--model", "dgrauet/ltx-2.3-mlx-q8"]);
    expect(a).toContain("--low-ram");
    expect(a.join(" ")).toContain("--image /a.png 0 1.0 guide --image /b.png last 1.0 guide");
    expect(a.slice(-2)).toEqual(["-o", "/o.mp4"]);
  });
  it("free mode: AI replaces the test pattern for text scenes, photo motion stays the default for photos", () => {
    expect(routeScene({ ...req, mode: "text_to_video" }, [...dev, ...local, ...ltx]).model.modelId).toBe("ltx/ltx-2.3");
    expect(routeScene(req, [...dev, ...local, ...ltx]).model.modelId).toBe("local/photo-motion");
    expect(routeScene({ ...req, tier: "custom", customModelId: "ltx/ltx-2.3-image" }, [...local, ...ltx]).model.modelId).toBe("ltx/ltx-2.3-image");
  });
});
