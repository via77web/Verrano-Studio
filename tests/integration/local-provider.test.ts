import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { localFfmpegArgs } from "@/lib/providers/local";
import { probe, run } from "@/worker/ffmpeg/probe";

const dir = mkdtempSync(join(tmpdir(), "local-"));
const make = (name: string, args: string[]) => { const p = join(dir, name); execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...args, p]); return p; };
const before = make("before.jpg", ["-f", "lavfi", "-i", "testsrc2=size=1600x1200:rate=1", "-frames:v", "1"]);
const after = make("after.png", ["-f", "lavfi", "-i", "smptehdbars=size=2000x1400", "-frames:v", "1"]);
const clip = make("clip.mp4", ["-f", "lavfi", "-i", "mandelbrot=size=1280x720:rate=30", "-t", "3"]);
const base = { modelId: "local/photo-motion", prompt: "x", resolution: "1080p" as const, generateAudio: false };
writeFileSync(join(dir, ".keep"), "");

describe("local photo-motion provider", () => {
  it("turns a photo into a zooming 1080p clip of the exact length", async () => {
    const out = join(dir, "photo.mp4");
    await run("ffmpeg", localFfmpegArgs({ ...base, durationS: 4, aspectRatio: "16:9", motion: "dolly_in" }, out, { path: before, isVideo: false }));
    const p = await probe(out);
    expect([p.video?.width, p.video?.height]).toEqual([1920, 1080]);
    expect(Math.abs((p.durationMs ?? 0) - 4000)).toBeLessThan(100);
  });
  it("wipes from a before photo to an after photo (vertical 9:16, pan)", async () => {
    const out = join(dir, "wipe.mp4");
    await run("ffmpeg", localFfmpegArgs({ ...base, durationS: 5, aspectRatio: "9:16", motion: "pan_left" }, out, { path: before, isVideo: false }, { path: after, isVideo: false }));
    const p = await probe(out);
    expect([p.video?.width, p.video?.height]).toEqual([1080, 1920]);
    expect(Math.abs((p.durationMs ?? 0) - 5000)).toBeLessThan(100);
  });
  it("frames a short video clip and holds its last frame to fill the scene", async () => {
    const out = join(dir, "clip-out.mp4");
    await run("ffmpeg", localFfmpegArgs({ ...base, durationS: 5, aspectRatio: "1:1" }, out, { path: clip, isVideo: true }, { path: after, isVideo: false }));
    const p = await probe(out);
    expect([p.video?.width, p.video?.height]).toEqual([1080, 1080]);
    expect(Math.abs((p.durationMs ?? 0) - 5000)).toBeLessThan(100);
  });
});
