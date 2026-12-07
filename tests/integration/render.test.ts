import { mkdtempSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { devFfmpegArgs } from "@/lib/providers/dev";
import { buildTimelineFromScenes, makeAudioClip } from "@/lib/timeline/build";
import { ExportSettingsSchema, TimelineSchema, type Timeline } from "@/lib/domain/timeline";
import { buildRenderGraph, type ProbedAsset } from "@/worker/ffmpeg/graph";
import { probe, run, validateExport } from "@/worker/ffmpeg/probe";

/**
 * Real FFmpeg renders (no mocks): eight test-pattern clips → 60-second timeline with crossfades,
 * text, logo, music + voiceover with ducking → validated H.264 MP4.
 */
const FONT = ["/usr/share/fonts/opentype/inter/Inter-SemiBold.otf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"].find(existsSync)!;
const dir = mkdtempSync(join(tmpdir(), "verrano-render-"));
const assets: Record<string, ProbedAsset> = {};
const ids = Array.from({ length: 8 }, (_, i) => `00000000-0000-4000-8000-00000000000${i}`);
const LOGO = "00000000-0000-4000-8000-0000000000a1";
const MUSIC = "00000000-0000-4000-8000-0000000000a2";
const VOICE = "00000000-0000-4000-8000-0000000000a3";

async function asProbed(id: string, path: string, kind: ProbedAsset["kind"]) {
  const p = await probe(path);
  assets[id] = { path, kind, hasAudio: Boolean(p.audio), durationMs: p.durationMs, width: p.video?.width ?? null, height: p.video?.height ?? null, fps: p.video?.fps ?? null };
}

beforeAll(async () => {
  await Promise.all(ids.map(async (id, i) => {
    const out = join(dir, `clip${i}.mp4`);
    await run("ffmpeg", devFfmpegArgs({ modelId: "dev/test-pattern", prompt: "", durationS: 8, aspectRatio: "16:9", resolution: "720p", generateAudio: true }, out));
    await asProbed(id, out, "video");
  }));
  const logo = join(dir, "logo.png");
  await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0xC8A24A:s=400x160,format=rgba", "-frames:v", "1", logo]);
  await asProbed(LOGO, logo, "logo");
  const music = join(dir, "music.m4a");
  await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=220:duration=70", "-c:a", "aac", music]);
  await asProbed(MUSIC, music, "audio");
  const voice = join(dir, "voice.m4a");
  await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=660:duration=10", "-c:a", "aac", voice]);
  await asProbed(VOICE, voice, "audio");
}, 120_000);

describe("FFmpeg render pipeline", () => {
  it("renders a validated 60-second MP4 with transitions, text, logo, music and voiceover", async () => {
    const scenes = ids.map((id, i) => ({
      id: `10000000-0000-4000-8000-00000000000${i}`, durationMs: 7500, transition: i % 2 ? "crossfade" : "cut",
      onScreenText: i === 7 ? "VERRANO Wraps\nverrano.example" : i === 0 ? "Before" : null, assetId: id, assetDurationMs: 8000,
    }));
    const { timeline, missingSceneIds } = buildTimelineFromScenes(scenes, { logoAssetId: LOGO });
    expect(missingSceneIds).toEqual([]);
    const music = timeline.tracks.find((t) => t.kind === "music")!;
    music.clips.push(makeAudioClip(MUSIC, 0, 60_000));
    timeline.tracks.find((t) => t.kind === "voiceover")!.clips.push(makeAudioClip(VOICE, 5_000, 8_000));
    const tl: Timeline = TimelineSchema.parse(timeline);
    const settings = ExportSettingsSchema.parse({ aspectRatio: "16:9", resolution: "720p", fps: 30, quality: "draft" });
    const out = join(dir, "final60.mp4");
    const g = buildRenderGraph({ timeline: tl, settings, assets, fontFile: FONT, workDir: dir, outPath: out });
    expect(g.durationMs).toBe(60_000);
    for (const f of g.textFiles) writeFileSync(f.path, f.content);
    await run("ffmpeg", g.args, { timeoutMs: 600_000 });
    const v = await validateExport(out, { durationMs: g.durationMs, width: g.width, height: g.height, fps: 30 });
    expect(v.checks.filter((c) => !c.ok)).toEqual([]);
    expect(v.ok).toBe(true);
  }, 600_000);

  it("reframes to 9:16 at 1080p / 24 fps and applies trims, speed and slide transitions", async () => {
    const tl = TimelineSchema.parse({
      tracks: [{
        id: "v", kind: "video", name: "Video", clips: [
          { id: "a", kind: "video", assetId: ids[0], startMs: 0, durationMs: 3000, inMs: 1000, props: { speed: 1.5 } },
          { id: "b", kind: "video", assetId: ids[1], startMs: 2500, durationMs: 3000, inMs: 0, props: { transitionIn: { type: "slide_left", durationMs: 500 }, fit: "contain" } },
          { id: "c", kind: "video", assetId: ids[2], startMs: 5000, durationMs: 2000, inMs: 0, props: { transitionIn: { type: "wipe_left", durationMs: 500 }, fadeOutMs: 500 } },
        ],
      }],
    });
    const settings = ExportSettingsSchema.parse({ aspectRatio: "9:16", resolution: "1080p", fps: 24, quality: "draft" });
    const out = join(dir, "vertical.mp4");
    const g = buildRenderGraph({ timeline: tl, settings, assets, fontFile: FONT, workDir: dir, outPath: out });
    await run("ffmpeg", g.args, { timeoutMs: 300_000 });
    const v = await validateExport(out, { durationMs: 7000, width: 1080, height: 1920, fps: 24 });
    expect(v.checks.filter((c) => !c.ok)).toEqual([]);
    expect(g.notes.join(" ")).toMatch(/upscaled/);
  }, 300_000);
});
