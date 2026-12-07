# Video Generation and Rendering Pipeline

## Generation (per scene)

1. **Plan**: scene duration, mode (text/image to video), camera, lens, lighting, style, Visual Bible, locked elements.
2. **Route** (`src/lib/providers/router.ts`): filter models by mode and frame needs, then score = quality rank × tier value − cost − trimmed waste, with bonuses for native audio and native aspect ratio. The dev test pattern is chosen only if nothing else is available.
3. **Prompt** (`src/lib/director/prompt-builder.ts`): base prompt + camera/lens/shot phrases + lighting + style/look + setting, materials, palette + continuity rules + locked elements + Structure Lock. Always ends "No on-screen text or logos" (text is rendered by FFmpeg).
4. **Estimate**: per-second price × generated seconds (rounded up to a duration the model supports) × variations.
5. **Approve and enqueue**: user approves a maximum; `enqueue_generation` reserves credit.
6. **Worker**: claims with a lease; signs reference image URLs (short-lived); submits to fal.ai with an optional webhook; polls with jittered exponential backoff; on completion downloads through the SSRF-safe downloader (https, allow-listed hosts, public IPs only, size cap, redirect re-validation), checks magic bytes and ffprobe, uploads to Storage, then `complete_generation_job`.
7. **Failure handling**: recoverable errors (network, 429, 5xx) retry up to 5 times; permanent errors fail and refund. If a submit may have reached the provider but no request id came back, the job is marked `submission_unknown` and refunded rather than resubmitted blindly. Jobs past their timeout are failed and refunded.

## Rendering (export)

`src/worker/ffmpeg/graph.ts` turns a timeline into one FFmpeg filtergraph:

- **Canvas**: black `color` source at the export size and fps, exact programme duration.
- **Video clips**: trim from the in point, speed via `setpts`, scale with Lanczos then crop (fill) or pad (fit), `fps` conversion, fades and transitions via alpha (`crossfade`, `fade_black`), `geq` alpha wipe, and slide via animated overlay x.
- **Text**: `drawtext` from text files (no shell escaping issues), box, colour, size and position relative to frame, fade in/out.
- **Overlays**: logos and graphics scaled to a % of width, positioned and faded; brand watermark from the kit's icon or logo with its position and opacity.
- **Audio**: clip audio, music and voice-over with `adelay`, volume, fades, `amix`; music is ducked under voice-over with `sidechaincompress`; `loudnorm` to −16 LUFS integrated.
- **Encode**: libx264, yuv420p, CRF by quality (draft/standard/high) or a fixed bitrate, AAC, `+faststart`.

## Validation

`src/worker/ffmpeg/probe.ts` checks container, codec, pixel format, dimensions, frame rate, duration (±100 ms), audio stream, then decodes the whole file (`-f null`). Results are stored in `exports.validation` and shown in the export panel.

## Honest labelling

| Operation | What it really is |
| --- | --- |
| 1440p/4K export from 1080p footage | Lanczos upscaling, not AI super-resolution |
| 60 fps export from 24/30 fps footage | duplicated frames, not interpolation |
| 1:1, 4:5, 21:9 from a model that only makes 16:9/9:16 | generated at the nearest native ratio, then reframed |
| Test pattern provider | FFmpeg pattern, not AI, development only |
