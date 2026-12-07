# VERRANO — AI Video Studio

Plan, generate, edit and export 5–60 second videos from a brief, images or a script. An AI Director (Claude) writes a production plan and storyboard; scenes are generated with fal.ai models (Kling 2.5 Turbo Pro, Veo 3.1 Fast); a timeline editor assembles them; FFmpeg renders a validated MP4.

Phase 1 (this code) runs **entirely on your own machine**: Next.js app + local Supabase in Docker + a Node worker running FFmpeg.

## What works today

| Area | Status |
| --- | --- |
| Sign-up / sign-in, private workspace per user | Done (Supabase Auth, RLS on every table) |
| Create Video: brief, duration (≤60 s), aspect ratio, quality tier, spend limit, before/after transformation mode with Structure Lock | Done |
| AI Director: concept, audience, visual bible, scene-by-scene plan with camera/lens/lighting | Done (needs `ANTHROPIC_API_KEY`); 16 templates work without it |
| Storyboard Studio: drag-and-drop scene cards, per-scene inspector, duplicate/delete/regenerate, prompt enhancement, version snapshots | Done |
| Generation: model router by tier, exact cost estimate, explicit approval, idempotent queue, retries, cancel, variations | Done |
| Timeline editor: video/text/logo/music/voice-over tracks, trim, split, ripple delete, snap, undo/redo, autosave, keyboard shortcuts | Done |
| Brand kits: logos, colours, fonts, tone, CTA, watermark | Done |
| Export: MP4 H.264, 16:9 / 9:16 / 1:1 / 4:5 / 21:9, 720p–4K, 24–60 fps, captions burned in, ffprobe + full-decode validation | Done |
| Credits: append-only ledger (reserve → release + charge), spend limits, admin adjustments | Done |
| Stripe billing, cloud deployment, more providers, AI voice-over/music | Later phases (see DEVELOPMENT_ROADMAP.md) |

## Run it locally

Requirements: Node 22+, Docker Desktop (for Supabase), FFmpeg 6+ with `ffprobe` on your PATH.

```bash
npm install
npx supabase start            # first run downloads the Docker images
npx supabase status -o env    # copy the keys into .env.local (see .env.example)
cp .env.example .env.local    # then fill in the three Supabase values
npm run dev                   # http://localhost:3000
npm run worker                # in a second terminal: generation + rendering
```

1. Open http://localhost:3000, sign up (local email confirmation is off).
2. Make yourself an administrator and give your workspace test credit:
   ```bash
   docker exec supabase_db_verrano psql -U postgres -c "update public.profiles set is_platform_admin = true"
   ```
   Then **Administration → Workspaces and credits** in the app.
3. **Create Video**, pick a template, open the storyboard, press **Generate**, then **Edit video** and **Export**.

Without `FAL_KEY` the router uses the free **test pattern provider (not AI)** so you can try the whole flow at no cost. Add `FAL_KEY` (and `ANTHROPIC_API_KEY` for the AI Director) when you want real footage. Every paid generation shows its exact estimate and needs your approval first.

## Put VERRANO on your Mac Dock

After the setup above works once (`.env.local` filled in, Docker Desktop installed):

```bash
npm run app:install
```

This builds the app, creates `~/Applications/VERRANO.app` with the VERRANO icon and adds it to your Dock. Clicking it starts Docker, local Supabase, the web app and the worker if they are not already running, then opens the studio. Logs are in `~/Library/Logs/VERRANO`. Stop everything with `npm run app:stop` (add `-- --all` to stop Supabase too). If you move the project folder, run `npm run app:install` again.

Optional: for a window without browser tabs, open http://localhost:3000 in Safari and choose **File → Add to Dock** (or **Install VERRANO** in Chrome). That icon opens the window but does not start the services, so use the launcher first.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` / `npm run worker` | App and background worker |
| `npm run lint` / `npm run typecheck` | ESLint, TypeScript strict |
| `npm test` | Unit tests (planning, router, costs, fal mapping, webhook signatures, timeline editing, SSRF and upload sniffing) |
| `npm run test:db` | Migrations, RLS isolation, credit ledger and queue tests on a throwaway Postgres (see TESTING.md) |
| `npm run test:integration` | Real FFmpeg renders (60 s with transitions, text, logo, music ducking; 9:16 1080p 24 fps) |
| `npm run build` | Production build |
| `npm run db:reset` | Re-create the local database from migrations |

## Documentation

- [PRODUCT_SPEC.md](PRODUCT_SPEC.md): what the product does, Phase 1 scope
- [ARCHITECTURE.md](ARCHITECTURE.md): system shape, decisions, flows
- [AI_PROVIDER_INTEGRATIONS.md](AI_PROVIDER_INTEGRATIONS.md): verified provider APIs, pricing, router
- [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md): tables, RLS, RPCs, ledger
- [VIDEO_RENDERING_PIPELINE.md](VIDEO_RENDERING_PIPELINE.md): generation and FFmpeg rendering
- [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md): UI tokens and components
- [SECURITY.md](SECURITY.md), [TESTING.md](TESTING.md), [DEPLOYMENT.md](DEPLOYMENT.md), [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md)
