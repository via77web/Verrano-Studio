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
