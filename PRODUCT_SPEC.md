# Product Specification — Phase 1 MVP

## Who it is for

Small businesses, agencies and makers who need short, branded, cinematic videos (ads, reels, product films, before/after transformations such as architectural vinyl wrapping) without a production crew.

## Core promise

A brief goes in; an editable production plan, storyboard and finished MP4 come out. Nothing paid happens without an exact estimate and explicit approval. Every claim the product makes about quality is honest: upscaling is labelled Lanczos (not AI), frame-rate conversion is labelled duplicated frames, non-native aspect ratios are labelled reframed.

## Phase 1 scope (built)

1. **Accounts**: email/password sign-up; each user gets a private workspace (owner role). Platform admins manage models, pricing and credits.
2. **Create Video**: name, brief, duration 1–60 s, aspect ratio (16:9, 9:16, 1:1, 4:5, 21:9), quality tier (Economy, Balanced, Professional, Cinematic, Custom), optional spend limit, brand kit, transformation mode with Structure Lock.
3. **AI Director** (Claude Opus 5.5, structured outputs): concept, audience, objective, story structure, visual direction, style, grading, sound and music direction, CTA, a Visual Bible (palette, materials, environment, subjects, continuity rules), and a scene list with shot, camera movement, lens, lighting, prompts, voice-over, on-screen text and transitions. Durations are normalised to the exact target; scenes longer than 8 s become continuation shots. 16 templates give the same structure without an API call.
4. **Storyboard Studio**: scene cards with drag-and-drop ordering, inspector for every field, locked elements, prompt enhancement (6 modes), add / duplicate / delete, variations per scene with a chosen take, version snapshots and restore.
5. **Generation**: per-scene model routing, cost estimate per scene and total, approval with a maximum, idempotent submission, progress (queued → preparing → generating → processing → completed), cancel, automatic retries for recoverable errors, refunds on failure.
6. **Timeline editor**: tracks for video, text, logo/graphics, music and voice-over; move, trim, split, ripple delete, duplicate, snap, zoom, keyboard shortcuts, undo/redo, autosave, clip properties (speed, volume, fades, transitions, text style and position, overlay position/opacity), preview player.
7. **Brand kits**: three logo slots, primary/secondary colours, fonts, tone of voice, guidelines, tagline, CTA, website, contact, watermark position and opacity.
8. **Media library**: uploads with rights confirmation and magic-byte verification, generated clips, exports; preview, download, delete.
9. **Export**: MP4 H.264/AAC, 720p/1080p/1440p/4K, 24/25/30/60 fps, draft/standard/high quality, captions burned in, optional brand watermark. Every export is validated (container, codec, pixel format, dimensions, fps, duration, audio, full decode).
10. **Usage and credits**: balance, charged, reserved; full ledger; generation history; per-project spend limit.

## Out of scope for Phase 1

Stripe billing, team invitations, AI voice-over and music generation, auto-captions from speech, additional providers (Runway, Luma, Pika, MiniMax, Seedance, Wan, Sora), AI upscaling and frame interpolation, cloud deployment. See DEVELOPMENT_ROADMAP.md.

## Success criteria

- A 30 s, 6-scene video goes from brief to validated MP4 in one sitting.
- No double charge under retries, double clicks or worker crashes (ledger tests).
- No tenant can read another tenant's data (RLS tests).
- Every export passes ffprobe validation and a full decode.
