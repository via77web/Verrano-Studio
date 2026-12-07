import { spawn } from "node:child_process";

export interface ProbeResult {
  durationMs: number | null;
  video: { codec: string; width: number; height: number; fps: number | null; pixFmt: string | null } | null;
  audio: { codec: string; sampleRate: number; channels: number } | null;
  formatName: string;
  sizeBytes: number | null;
}

export function run(cmd: string, args: string[], opts: { timeoutMs?: number } = {}): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => { stdout += d; if (stdout.length > 5_000_000) child.kill("SIGKILL"); });
    child.stderr.on("data", (d) => { stderr += d; if (stderr.length > 200_000) stderr = stderr.slice(-100_000); });
    const timer = opts.timeoutMs ? setTimeout(() => child.kill("SIGKILL"), opts.timeoutMs) : null;
    child.on("error", (e: NodeJS.ErrnoException) => reject(e.code === "ENOENT"
      ? new Error(`${cmd} is not installed on this computer. VERRANO needs FFmpeg to make and export videos: install it (macOS: brew install ffmpeg-full), then restart VERRANO.`)
      : e));
    child.on("close", (code, signal) => {
      if (timer) clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${cmd} exited with ${code ?? signal}: ${stderr.trim().slice(-2000)}`));
    });
  });
}

function parseRate(r: string | undefined): number | null {
  if (!r) return null;
  const [n, d] = r.split("/").map(Number);
  if (!n || !d) return null;
  return Math.round((n / d) * 1000) / 1000;
}

export async function probe(path: string): Promise<ProbeResult> {
  const { stdout } = await run("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", path], { timeoutMs: 60_000 });
  const j = JSON.parse(stdout) as {
    format?: { duration?: string; format_name?: string; size?: string };
    streams?: { codec_type?: string; codec_name?: string; width?: number; height?: number; avg_frame_rate?: string; r_frame_rate?: string; pix_fmt?: string; sample_rate?: string; channels?: number; duration?: string }[];
  };
  const v = j.streams?.find((s) => s.codec_type === "video");
  const a = j.streams?.find((s) => s.codec_type === "audio");
  const dur = Number(j.format?.duration ?? v?.duration ?? NaN);
  return {
    durationMs: Number.isFinite(dur) ? Math.round(dur * 1000) : null,
    video: v ? { codec: v.codec_name ?? "", width: v.width ?? 0, height: v.height ?? 0, fps: parseRate(v.avg_frame_rate) ?? parseRate(v.r_frame_rate), pixFmt: v.pix_fmt ?? null } : null,
    audio: a ? { codec: a.codec_name ?? "", sampleRate: Number(a.sample_rate ?? 0), channels: a.channels ?? 0 } : null,
    formatName: j.format?.format_name ?? "",
    sizeBytes: j.format?.size ? Number(j.format.size) : null,
  };
}

export interface ExportValidation {
  ok: boolean;
  checks: { name: string; ok: boolean; detail: string }[];
  probe: ProbeResult;
}

/** Validate a rendered export before it is marked complete. */
export async function validateExport(path: string, expect: { durationMs: number; width: number; height: number; fps: number }): Promise<ExportValidation> {
  const p = await probe(path);
  const frameMs = 1000 / expect.fps;
  const checks = [
    { name: "container", ok: /mp4|mov/.test(p.formatName), detail: p.formatName },
    { name: "video_codec", ok: p.video?.codec === "h264", detail: p.video?.codec ?? "none" },
    { name: "pixel_format", ok: p.video?.pixFmt === "yuv420p", detail: p.video?.pixFmt ?? "none" },
    { name: "dimensions", ok: p.video?.width === expect.width && p.video?.height === expect.height, detail: `${p.video?.width}x${p.video?.height}` },
    { name: "frame_rate", ok: p.video?.fps !== null && Math.abs((p.video?.fps ?? 0) - expect.fps) < 0.01, detail: String(p.video?.fps) },
    { name: "duration", ok: p.durationMs !== null && Math.abs(p.durationMs - expect.durationMs) <= Math.max(2 * frameMs, 50), detail: `${p.durationMs} ms (expected ${expect.durationMs})` },
    { name: "audio_stream", ok: p.audio?.codec === "aac" && p.audio.channels === 2, detail: p.audio ? `${p.audio.codec} ${p.audio.channels}ch` : "none" },
  ];
  // decode the whole file once: catches truncated or corrupt output
  try {
    await run("ffmpeg", ["-v", "error", "-xerror", "-i", path, "-f", "null", "-"], { timeoutMs: 300_000 });
    checks.push({ name: "decodes_cleanly", ok: true, detail: "full decode without errors" });
  } catch (e) {
    checks.push({ name: "decodes_cleanly", ok: false, detail: (e as Error).message.slice(0, 300) });
  }
  return { ok: checks.every((c) => c.ok), checks, probe: p };
}
