# Development Roadmap

## Phase 1 — MVP (done, local)

Auth and workspaces, Create Video, AI Director and templates, Storyboard Studio, text-to-video and image-to-video via fal.ai (Kling 2.5 Turbo Pro, Veo 3.1 Fast), router and estimates, credit ledger, multi-scene generation, timeline editor, brand kits, media library, MP4 export with validation, admin. See TESTING.md for what is verified.

**Next steps to use it for real**: add `FAL_KEY` and `ANTHROPIC_API_KEY`, run one approved paid generation per model to confirm live behaviour, then tune router weights and prompts on real output.

## Phase 2 — Quality and control

- More providers behind the same interface: Runway, Luma, MiniMax/Hailuo, Seedance, Wan, Pika; per-provider health and fallback.
- First/last frame chaining between scenes for continuity; reference-image consistency.
- AI voice-over (ElevenLabs or similar), music generation or licensed library, auto-captions from speech.
- AI upscaling and frame interpolation as clearly labelled paid options.
- Keyframes for position/scale/opacity, colour grading LUTs, more transitions.
- Resumable uploads (TUS) for large files; thumbnails and waveform previews.
- Playwright UI tests; visual regression on export frames.

## Phase 3 — Business

- Stripe subscriptions and credit packs writing to the existing ledger.
- Team workspaces with invitations and roles (schema already supports roles).
- Cloud deployment: hosted Supabase, Vercel web, containerised workers with autoscaling.
- Shared templates marketplace, approval workflows for agencies, client review links.

## Phase 4 — Scale

Distributed rendering (scene-parallel encodes + concat), GPU workers, CDN delivery, analytics on export performance.
