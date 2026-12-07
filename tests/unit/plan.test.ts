import { describe, expect, it } from "vitest";
import { normaliseSceneDurations, splitLongScenes, MAX_SINGLE_SHOT_S } from "@/lib/domain/plan";

const sc = (d: number, i = 0) => ({ duration_seconds: d, title: `S${i}`, generation_prompt: "p", transition_out: "crossfade" });
const sum = (xs: { duration_seconds: number }[]) => xs.reduce((a, b) => a + b.duration_seconds, 0);

describe("normaliseSceneDurations", () => {
  it("sums exactly to the target in half-second steps", () => {
    for (const target of [5, 15, 30, 45, 60, 37.5]) {
      const out = normaliseSceneDurations([sc(3), sc(7), sc(2.2), sc(9)], target);
      expect(sum(out)).toBe(target);
      for (const s of out) expect((s.duration_seconds * 2) % 1).toBe(0);
    }
  });
  it("keeps scenes at least 2 s when there is room", () => {
    const out = normaliseSceneDurations([sc(0.2), sc(20), sc(20)], 30);
    expect(Math.min(...out.map((s) => s.duration_seconds))).toBeGreaterThanOrEqual(2);
  });
  it("drops scenes that cannot fit and caps at 60 s", () => {
    expect(normaliseSceneDurations(Array.from({ length: 10 }, () => sc(1)), 6)).toHaveLength(3);
    expect(sum(normaliseSceneDurations([sc(50), sc(50)], 120))).toBe(60);
  });
  it("treats invalid durations as 1 s", () => {
    expect(sum(normaliseSceneDurations([sc(Number.NaN), sc(-3), sc(4)], 10))).toBe(10);
  });
});

describe("splitLongScenes", () => {
  it("splits scenes longer than the max shot and preserves total duration", () => {
    const out = splitLongScenes([sc(20, 1), sc(5, 2)]);
    expect(out).toHaveLength(4);
    expect(sum(out)).toBe(25);
    expect(out.every((s) => s.duration_seconds <= MAX_SINGLE_SHOT_S)).toBe(true);
    expect(out[0].transition_out).toBe("cut");
    expect(out[2].transition_out).toBe("crossfade");
    expect(out[1].generation_prompt).toMatch(/Continuation/);
  });
});
