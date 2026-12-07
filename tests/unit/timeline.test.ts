import { describe, expect, it } from "vitest";
import { buildTimelineFromScenes, rowsToTimeline, timelineToRpc } from "@/lib/timeline/build";
import { TimelineSchema, timelineDurationMs } from "@/lib/domain/timeline";
import { deleteClip, duplicateClip, findClip, splitClip, snapMs, formatTimecode, makeTextClip, addClipToTrack } from "@/components/editor/store";
import { buildGenerationPrompt } from "@/lib/director/prompt-builder";

const A = "11111111-1111-4111-8111-111111111111";
const S1 = "21111111-1111-4111-8111-111111111111", S2 = "31111111-1111-4111-8111-111111111111", S3 = "41111111-1111-4111-8111-111111111111";
const scenes = [
  { id: S1, durationMs: 5000, transition: "crossfade", onScreenText: "Before", assetId: A, assetDurationMs: 5000 },
  { id: S2, durationMs: 5000, transition: "cut", onScreenText: null, assetId: A, assetDurationMs: 10000 },
  { id: S3, durationMs: 4000, transition: "fade_black", onScreenText: null, assetId: null, assetDurationMs: null },
];

describe("buildTimelineFromScenes", () => {
  it("lays clips end to end with crossfade overlap and reports missing footage", () => {
    const { timeline, missingSceneIds } = buildTimelineFromScenes(scenes, { logoAssetId: A });
    expect(missingSceneIds).toEqual([S3]);
    const video = timeline.tracks.find((t) => t.kind === "video")!.clips;
    expect(video).toHaveLength(2);
    expect(video[1].startMs).toBe(4500);
    expect(timelineDurationMs(timeline)).toBe(10000);
    expect(timeline.tracks.find((t) => t.kind === "logo")!.clips).toHaveLength(1);
    expect(TimelineSchema.safeParse(timeline).success).toBe(true);
  });
  it("round-trips through the database row format", () => {
    const { timeline } = buildTimelineFromScenes(scenes);
    const rpc = timelineToRpc(timeline);
    const trackRows = rpc.map((t, i) => ({ id: `t${i}`, kind: t.kind, name: t.name, position: i, muted: t.muted, locked: t.locked, volume: String(t.volume) }));
    const clipRows = rpc.flatMap((t, i) => t.clips.map((c, j) => ({ id: `c${i}_${j}`, track_id: `t${i}`, asset_id: c.assetId, scene_id: c.sceneId, start_ms: c.startMs, duration_ms: c.durationMs, in_ms: c.inMs, props: c.props as Record<string, unknown> })));
    const back = TimelineSchema.parse(rowsToTimeline(trackRows, clipRows));
    expect(timelineDurationMs(back)).toBe(timelineDurationMs(timeline));
    expect(back.tracks.find((t) => t.kind === "text")!.clips[0]).toMatchObject({ kind: "text" });
  });
});

describe("timeline schema", () => {
  it("rejects programmes over 60 seconds", () => {
    const { timeline } = buildTimelineFromScenes([{ id: S1, durationMs: 30000, transition: "cut", onScreenText: null, assetId: A, assetDurationMs: 30000 }]);
    const tl = structuredClone(timeline);
    tl.tracks[1].clips.push({ ...makeTextClip("late", 59_000, 3000) });
    expect(TimelineSchema.safeParse(tl).success).toBe(false);
  });
});

describe("editor operations", () => {
  const fresh = () => buildTimelineFromScenes(scenes).timeline;
  it("splits a clip into two that cover the same span", () => {
    const t = fresh();
    const id = t.tracks[0].clips[1].id;
    splitClip(t, id, 7000);
    const clips = t.tracks[0].clips;
    expect(clips).toHaveLength(3);
    expect(clips[1].durationMs + clips[2].durationMs).toBe(5500); // includes the 500 ms crossfade overlap
    expect(clips[2].startMs).toBe(7000);
    expect((clips[2] as { inMs: number }).inMs).toBe(2500);
  });
  it("ignores splits too close to an edge", () => {
    const t = fresh();
    splitClip(t, t.tracks[0].clips[0].id, 50);
    expect(t.tracks[0].clips).toHaveLength(2);
  });
  it("ripple delete closes the gap", () => {
    const t = fresh();
    const [first, second] = t.tracks[0].clips;
    deleteClip(t, first.id, true);
    expect(findClip(t, second.id)!.clip.startMs).toBe(0);
  });
  it("duplicates to the end of the track unless it would exceed 60 s", () => {
    const t = fresh();
    const r = duplicateClip(t, t.tracks[0].clips[0].id);
    expect(findClip(t, r.newId)!.clip.startMs).toBe(10000);
  });
  it("rejects clips on the wrong track kind", () => {
    const t = fresh();
    addClipToTrack(t, "video", makeTextClip("nope", 0));
    expect(t.tracks[0].clips.some((c) => c.kind === "text")).toBe(false);
  });
  it("snaps to clip edges and formats timecode", () => {
    expect(snapMs(fresh(), 4560, 0, 100)).toBe(4500);
    expect(formatTimecode(61_500, 30)).toBe("01:01:15");
  });
});

describe("prompt builder", () => {
  it("adds camera, continuity and structure lock, and never asks for text", () => {
    const r = buildGenerationPrompt({
      basePrompt: "Kitchen cabinets wrapped in matte black vinyl",
      camera: { movement: "slow_push_in" as never }, lighting: null, style: null,
      bible: { materials: ["matte black vinyl"], locked: ["the brass handles"], structureLock: true },
      providerId: "fal", modelId: "fal-ai/kling-video/v2.5-turbo/pro/text-to-video",
    });
    expect(r.prompt).toMatch(/Continuity: .*keep the brass handles exactly unchanged/);
    expect(r.prompt).toMatch(/preserve the exact room geometry/);
    expect(r.prompt).toMatch(/No on-screen text or logos\.$/);
    expect(r.prompt.length).toBeLessThanOrEqual(1800);
    expect(r.negativePrompt).toMatch(/watermark/);
  });
});
