import { frameSize } from "@/lib/domain/cinematic";
import {
  timelineDurationMs, type AudioClip, type ExportSettings, type ImageClip, type OverlayClip, type TextClip,
  type Timeline, type VideoClip,
} from "@/lib/domain/timeline";

export interface ProbedAsset {
  path: string;
  kind: "video" | "image" | "audio" | "logo";
  hasAudio: boolean;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
}

export interface GraphInput {
  timeline: Timeline;
  settings: ExportSettings;
  assets: Record<string, ProbedAsset>;
  fontFile: string;
  workDir: string;
  outPath: string;
  watermarkAssetId?: string | null;
  watermark?: { position: "top-left" | "top-right" | "bottom-left" | "bottom-right"; opacity: number } | null;
}

export interface GraphOutput {
  args: string[];
  textFiles: { path: string; content: string }[];
  durationMs: number;
  width: number;
  height: number;
  notes: string[];
}

const SAFE_PATH = /^[A-Za-z0-9_\-./]+$/;
function safePath(p: string): string {
  if (!SAFE_PATH.test(p)) throw new Error(`Unsafe path for ffmpeg: ${p}`);
  return p;
}
const s3 = (ms: number) => (ms / 1000).toFixed(3);
const hex = (c: string) => `0x${c.replace("#", "")}`;

/** atempo accepts 0.5–2; chain to reach 0.25–4. */
export function atempoChain(speed: number): string[] {
  const out: string[] = [];
  let s = speed;
  while (s > 2) { out.push("atempo=2"); s /= 2; }
  while (s < 0.5) { out.push("atempo=0.5"); s /= 0.5; }
  if (Math.abs(s - 1) > 1e-6) out.push(`atempo=${s.toFixed(4)}`);
  return out;
}

/**
 * Build an FFmpeg argv (never a shell string) that renders the timeline.
 * Picture: black canvas, then each clip composited at its timeline position (later clips on top), so
 * crossfades are alpha fades over the previous clip. Text and logos are deterministic overlays.
 * Audio: every source is positioned with adelay and mixed; music ducks under voiceover; loudness normalised.
 */
export function buildRenderGraph(g: GraphInput): GraphOutput {
  const { timeline, settings } = g;
  const { width: W, height: H } = frameSize(settings.aspectRatio, settings.resolution);
  const FPS = settings.fps;
  const T = timelineDurationMs(timeline);
  if (T <= 0) throw new Error("The timeline has no video or image clips");
  const notes: string[] = [];

  const args: string[] = ["-y", "-hide_banner", "-loglevel", "error", "-nostdin"];
  const filters: string[] = [];
  const textFiles: GraphOutput["textFiles"] = [];
  let inputIndex = 0;
  const addInput = (pre: string[], path: string) => { args.push(...pre, "-i", safePath(path)); return inputIndex++; };
  const asset = (id: string) => {
    const a = g.assets[id];
    if (!a) throw new Error(`Asset ${id} is missing for render`);
    return a;
  };

  filters.push(`color=c=black:s=${W}x${H}:r=${FPS}:d=${s3(T)},format=yuv420p[base0]`);
  let base = "base0";
  let layer = 0;

  const audioLabels: { label: string; role: "clip" | "music" | "voice" | "sfx" }[] = [];
  const pictureTracks = timeline.tracks.filter((t) => t.kind === "video" || t.kind === "image");

  for (const track of pictureTracks) {
    const clips = [...track.clips].sort((a, b) => a.startMs - b.startMs) as (VideoClip | ImageClip)[];
    clips.forEach((clip, idx) => {
      const a = asset(clip.assetId);
      const p = clip.props;
      const dur = clip.durationMs;
      const isImage = clip.kind === "image" || a.kind === "image";
      const inMs = clip.kind === "video" ? clip.inMs : 0;
      const srcDurMs = Math.round(dur * p.speed);
      let i: number;
      const chain: string[] = [];
      if (isImage) {
        i = addInput(["-loop", "1", "-framerate", String(FPS), "-t", s3(dur)], a.path);
        chain.push(`[${i}:v]setpts=PTS-STARTPTS`);
      } else {
        if (a.durationMs !== null && inMs + srcDurMs > a.durationMs + 50) {
          notes.push(`Clip ${clip.id} asks for more footage than its source has; it will end early.`);
        }
        i = addInput([], a.path);
        chain.push(`[${i}:v]trim=start=${s3(inMs)}:duration=${s3(srcDurMs)}`, `setpts=(PTS-STARTPTS)/${p.speed}`);
      }
      chain.push(p.fit === "cover"
        ? `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H}`
        : `scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black`);
      chain.push("setsar=1", `fps=${FPS}`);
      const c = p.colour;
      if (c.brightness !== 0 || c.contrast !== 1 || c.saturation !== 1) {
        chain.push(`eq=brightness=${c.brightness}:contrast=${c.contrast}:saturation=${c.saturation}`);
      }
      chain.push("format=yuva420p");
      const tr = p.transitionIn;
      const trS = s3(tr.durationMs);
      if (tr.type !== "cut" && tr.durationMs > 0 && idx > 0) {
        if (tr.type === "crossfade") chain.push(`fade=t=in:st=0:d=${trS}:alpha=1`);
        else if (tr.type === "fade_black") chain.push(`fade=t=in:st=0:d=${trS}:color=black`);
        else if (tr.type === "wipe_left") chain.push(`geq=lum='p(X,Y)':cb='cb(X,Y)':cr='cr(X,Y)':a='if(lte(X,W*T/${trS}),255,0)':enable='lt(t,${trS})'`);
        // slide_left is handled in the overlay position below
      }
      if (p.fadeInMs > 0) chain.push(`fade=t=in:st=0:d=${s3(p.fadeInMs)}:color=black`);
      if (p.fadeOutMs > 0) chain.push(`fade=t=out:st=${s3(Math.max(0, dur - p.fadeOutMs))}:d=${s3(p.fadeOutMs)}:color=black`);
      if (p.opacity < 1) chain.push(`colorchannelmixer=aa=${p.opacity}`);
      chain.push(`setpts=PTS+${s3(clip.startMs)}/TB`);
      const label = `pv${layer}`;
      filters.push(`${chain.join(",")}[${label}]`);
      const x = tr.type === "slide_left" && tr.durationMs > 0 && idx > 0
        ? `'if(lt(t-${s3(clip.startMs)},${trS}),${W}*(1-(t-${s3(clip.startMs)})/${trS}),0)'`
        : "0";
      const next = `base${++layer}`;
      filters.push(`[${base}][${label}]overlay=x=${x}:y=0:eof_action=pass:enable='between(t,${s3(clip.startMs)},${s3(clip.startMs + dur)})'[${next}]`);
      base = next;

      // clip audio
      if (clip.kind === "video" && a.hasAudio && !track.muted && p.volume * track.volume > 0) {
        const nextClip = clips[idx + 1];
        const overlapOut = nextClip && nextClip.startMs < clip.startMs + dur ? clip.startMs + dur - nextClip.startMs : 0;
        const ach = [`[${i}:a]atrim=start=${s3(inMs)}:duration=${s3(srcDurMs)}`, "asetpts=PTS-STARTPTS", ...atempoChain(p.speed),
          "aresample=48000", "aformat=channel_layouts=stereo", `volume=${(p.volume * track.volume).toFixed(3)}`];
        const fin = Math.max(idx > 0 ? tr.durationMs : 0, p.fadeInMs);
        const fout = Math.max(overlapOut, p.fadeOutMs);
        if (fin > 0) ach.push(`afade=t=in:st=0:d=${s3(fin)}`);
        if (fout > 0) ach.push(`afade=t=out:st=${s3(Math.max(0, dur - fout))}:d=${s3(fout)}`);
        ach.push(`adelay=${clip.startMs}|${clip.startMs}`);
        const al = `ca${audioLabels.length}`;
        filters.push(`${ach.join(",")}[${al}]`);
        audioLabels.push({ label: al, role: "clip" });
      }
    });
  }

  // text overlays
  const fontFile = safePath(g.fontFile);
  for (const track of timeline.tracks.filter((t) => (t.kind === "text" || t.kind === "captions") && !t.muted)) {
    for (const clip of track.clips as TextClip[]) {
      if (!settings.burnCaptions && track.kind === "captions") continue;
      const p = clip.props;
      const tf = `${g.workDir}/text_${textFiles.length}.txt`;
      textFiles.push({ path: safePath(tf), content: p.text });
      const a = s3(clip.startMs);
      const b = s3(Math.min(clip.startMs + clip.durationMs, T));
      const f = s3(p.animation === "fade" ? Math.min(p.fadeMs, clip.durationMs / 2) : 0);
      const alpha = p.animation === "fade" && p.fadeMs > 0
        ? `'if(lt(t,${a}+${f}),(t-${a})/${f},if(gt(t,${b}-${f}),(${b}-t)/${f},1))'`
        : "1";
      const size = Math.max(8, Math.round((H * p.fontSizePct) / 100));
      const parts = [
        `drawtext=fontfile=${fontFile}`, `textfile=${tf}`, `fontsize=${size}`, `fontcolor=${hex(p.color)}`,
        `x=(w*${p.x})-text_w/2`, `y=(h*${p.y})-text_h/2`, `line_spacing=${Math.round(size * 0.25)}`,
        `alpha=${alpha}`, `enable='between(t,${a},${b})'`,
      ];
      if (p.box) parts.push("box=1", `boxcolor=${hex(p.boxColor)}@${p.boxOpacity}`, `boxborderw=${Math.round(size * 0.4)}`);
      const next = `base${++layer}`;
      filters.push(`[${base}]${parts.join(":")}[${next}]`);
      base = next;
    }
  }

  // logo / graphics overlays (+ optional watermark)
  const overlayClips: OverlayClip[] = timeline.tracks
    .filter((t) => (t.kind === "logo" || t.kind === "graphics" || t.kind === "overlay") && !t.muted)
    .flatMap((t) => t.clips as OverlayClip[]);
  if (settings.watermark && g.watermarkAssetId) {
    overlayClips.push({ id: "watermark", kind: "overlay", assetId: g.watermarkAssetId, startMs: 0, durationMs: T,
      props: { x: g.watermark?.position.endsWith("left") ? 0.08 : 0.92, y: g.watermark?.position.startsWith("top") ? 0.08 : 0.92, widthPct: 10, opacity: g.watermark?.opacity ?? 0.6, fadeMs: 0 } });
  }
  for (const clip of overlayClips) {
    const a = asset(clip.assetId);
    const p = clip.props;
    const dur = Math.min(clip.durationMs, T - clip.startMs);
    if (dur <= 0) continue;
    const i = addInput(["-loop", "1", "-framerate", String(FPS), "-t", s3(dur)], a.path);
    const w = Math.max(2, Math.round((W * p.widthPct) / 100 / 2) * 2);
    const ch = [`[${i}:v]scale=${w}:-2:flags=lanczos`, "format=rgba"];
    if (p.opacity < 1) ch.push(`colorchannelmixer=aa=${p.opacity}`);
    if (p.fadeMs > 0) {
      const f = s3(Math.min(p.fadeMs, dur / 2));
      ch.push(`fade=t=in:st=0:d=${f}:alpha=1`, `fade=t=out:st=${s3(dur - Math.min(p.fadeMs, dur / 2))}:d=${f}:alpha=1`);
    }
    ch.push(`setpts=PTS-STARTPTS+${s3(clip.startMs)}/TB`);
    const lbl = `ov${layer}`;
    filters.push(`${ch.join(",")}[${lbl}]`);
    const next = `base${++layer}`;
    filters.push(`[${base}][${lbl}]overlay=x=W*${p.x}-w/2:y=H*${p.y}-h/2:eof_action=pass:enable='between(t,${s3(clip.startMs)},${s3(clip.startMs + dur)})'[${next}]`);
    base = next;
  }
  filters.push(`[${base}]trim=duration=${s3(T)},setpts=PTS-STARTPTS,scale=out_range=tv,format=yuv420p[vout]`);

  // audio tracks
  for (const track of timeline.tracks.filter((t) => ["music", "voiceover", "sfx"].includes(t.kind) && !t.muted)) {
    for (const clip of track.clips as AudioClip[]) {
      const a = asset(clip.assetId);
      if (!a.hasAudio && a.kind !== "audio") continue;
      const p = clip.props;
      const dur = Math.min(clip.durationMs, T - clip.startMs);
      if (dur <= 0) continue;
      const i = addInput([], a.path);
      const ch = [`[${i}:a]atrim=start=${s3(clip.inMs)}:duration=${s3(dur)}`, "asetpts=PTS-STARTPTS", "aresample=48000",
        "aformat=channel_layouts=stereo", `volume=${(p.volume * track.volume).toFixed(3)}`];
      if (p.fadeInMs > 0) ch.push(`afade=t=in:st=0:d=${s3(Math.min(p.fadeInMs, dur))}`);
      if (p.fadeOutMs > 0) ch.push(`afade=t=out:st=${s3(Math.max(0, dur - p.fadeOutMs))}:d=${s3(Math.min(p.fadeOutMs, dur))}`);
      ch.push(`adelay=${clip.startMs}|${clip.startMs}`);
      const role = track.kind === "music" ? "music" : track.kind === "voiceover" ? "voice" : "sfx";
      const lbl = `ta${audioLabels.length}`;
      filters.push(`${ch.join(",")}[${lbl}]`);
      audioLabels.push({ label: lbl, role });
    }
  }

  const mixInputs: string[] = [];
  const voices = audioLabels.filter((x) => x.role === "voice");
  const music = audioLabels.filter((x) => x.role === "music");
  const duck = voices.length > 0 && music.length > 0 && timeline.tracks.some((t) => t.kind === "music" && t.clips.some((c) => c.kind === "audio" && c.props.duckUnderVoice));
  const mix = (labels: string[], out: string) => {
    if (labels.length === 1) filters.push(`[${labels[0]}]anull[${out}]`);
    else filters.push(`${labels.map((l) => `[${l}]`).join("")}amix=inputs=${labels.length}:normalize=0:duration=longest[${out}]`);
  };
  if (duck) {
    mix(voices.map((v) => v.label), "vomix");
    mix(music.map((m) => m.label), "mumix");
    filters.push("[vomix]asplit=2[vo1][vo2]", "[mumix][vo1]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[mudk]");
    mixInputs.push("vo2", "mudk");
    notes.push("Music ducks automatically under the voiceover.");
  } else {
    mixInputs.push(...voices.map((v) => v.label), ...music.map((m) => m.label));
  }
  mixInputs.push(...audioLabels.filter((x) => x.role === "clip" || x.role === "sfx").map((x) => x.label));

  if (mixInputs.length === 0) {
    filters.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${s3(T)}[aout]`);
  } else {
    mix(mixInputs, "amixed");
    filters.push(`[amixed]apad,atrim=duration=${s3(T)},loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[aout]`);
  }

  const crf = { draft: 26, standard: 20, high: 17 }[settings.quality];
  const preset = { draft: "veryfast", standard: "medium", high: "slow" }[settings.quality];
  const rate = settings.videoBitrateKbps
    ? ["-b:v", `${settings.videoBitrateKbps}k`, "-maxrate", `${Math.round(settings.videoBitrateKbps * 1.5)}k`, "-bufsize", `${settings.videoBitrateKbps * 2}k`]
    : ["-crf", String(crf)];

  args.push(
    "-filter_complex", filters.join(";"),
    "-map", "[vout]", "-map", "[aout]",
    "-c:v", "libx264", "-preset", preset, ...rate, "-profile:v", "high", "-pix_fmt", "yuv420p", "-color_range", "tv", "-r", String(FPS),
    "-c:a", "aac", "-b:a", `${settings.audioBitrateKbps}k`, "-ar", "48000", "-ac", "2",
    "-t", s3(T), "-movflags", "+faststart", safePath(g.outPath),
  );

  // honest labelling of up-scaling / frame-rate conversion
  const videoSources = pictureTracks.flatMap((t) => t.clips).map((c) => ("assetId" in c ? g.assets[c.assetId] : undefined)).filter(Boolean) as ProbedAsset[];
  const shortSide = Math.min(W, H);
  if (videoSources.some((v) => v.width && v.height && Math.min(v.width, v.height) < shortSide)) notes.push("Some footage is upscaled (Lanczos, not AI) to the export resolution.");
  if (videoSources.some((v) => v.fps && v.fps + 0.5 < FPS)) notes.push(`Some footage is frame-rate converted to ${FPS} fps by duplicating frames (not interpolated).`);

  return { args, textFiles, durationMs: T, width: W, height: H, notes };
}
