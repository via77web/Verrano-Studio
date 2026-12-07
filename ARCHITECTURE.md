# VERRANO — Architecture Blueprint

## 1. Shape of the system

```
┌──────────────────────────── Browser (Next.js client) ────────────────────────────┐
│ Create Video · AI Director · Storyboard Studio · Timeline Editor · Brand Kits     │
│ Zustand editor store (undo/redo, autosave) · polls job status every 4 s           │
└───────────────▲───────────────────────────────────────────────▲──────────────────┘
                │ HTTPS (cookies, Supabase session)              │ signed upload / download URLs
┌───────────────┴───────── Next.js 16 (local now) ──────────────┐│
│ Route handlers (/api/*): validate (Zod) → authorise → enqueue  ││
│ AI Director (Claude Opus 5.5, structured output)               ││
│ Provider webhooks (/api/webhooks/fal, ED25519 verified)        ││
│ NEVER runs FFmpeg, NEVER waits on generation                   ││
└───────────────┬───────────────────────────────────────────────┘│
                │ SQL (RLS as the user) / RPC (security definer)  │
┌───────────────▼────────────── Supabase ───────────────────────▼──┐
│ Postgres: tenants, projects, scenes, jobs, ledger, timelines      │
│ Auth (email + password)      Storage: private "media" bucket      │
│ Row Level Security on every tenant table                          │
└───────────────▲───────────────────────────────────────────────────┘
                │ service-role key (server-only)
┌───────────────┴────────── Worker (long-running Node + FFmpeg) ───┐
│ claim_generation_job / claim_render_job (FOR UPDATE SKIP LOCKED)  │
│ Provider adapters → fal.ai queue (submit / status / result)       │
│ Safe downloader → ffprobe validation → Storage                    │
│ Timeline → FFmpeg filtergraph → MP4 → ffprobe validation → export │
└───────────────────────────────────────────────────────────────────┘
```

## 2. Key decisions and reasoning

| Decision | Choice | Why |
|---|---|---|
| Web framework | Next.js 16 App Router, React 19, strict TS | Spec requirement; server route handlers keep keys server-side. `proxy.ts` (Next 16 replacement for `middleware.ts`) refreshes the Supabase session. |
| Database/Auth/Storage | Supabase (Postgres 15+, Auth, Storage) | Spec requirement; RLS gives tenant isolation enforced in the database, not only in app code. |
| Job orchestration | **Postgres-backed durable queue** (`generation_jobs`, `render_jobs` + `claim_*` functions using `FOR UPDATE SKIP LOCKED`) | Durable, transactional with the credit ledger, no extra Redis to operate in Phase 1. Swappable for BullMQ/Inngest later behind `src/worker/queue.ts`. |
| First video provider | **fal.ai** queue API | One verified, documented, commercially licensed API key unlocks several top models (Kling 2.5 Turbo Pro, Veo 3.1 Fast) with submit/status/result/cancel and signed webhooks. See AI_PROVIDER_INTEGRATIONS.md. |
| AI Director LLM | Anthropic Claude Opus 5.5 with structured outputs (Zod schema) | Produces a schema-valid production plan; server re-normalises durations so the plan always sums to the target. |
| Rendering | FFmpeg (native filtergraph built from the timeline JSON) in the worker container | Deterministic, frame-accurate, no serverless time limits. Remotion is deferred to Phase 2 for animated motion graphics; FFmpeg `drawtext`/`overlay` cover Phase 1 brand overlays deterministically. |
| Money | Integer **micro-USD** everywhere (`bigint` in SQL) | No float drift; prices like $0.168/s are exact. UI shows dollars. |
| Credit ledger | Append-only `credit_transactions` with UNIQUE `idempotency_key` | Retries of the same job can never double-reserve or double-charge. |
| Progress | Real provider queue status (`IN_QUEUE`, `IN_PROGRESS`) + our stage names | Spec forbids invented percentages. |
| Dev test provider | `dev-test-pattern` adapter renders FFmpeg test patterns | Lets the full pipeline be exercised without paid calls. **Hard-disabled when `NODE_ENV=production`**, labelled "Test pattern — not AI" everywhere, zero cost. |

## 3. Module map

```
src/
  app/                      Next.js routes (UI + /api)
  proxy.ts                  Session refresh + auth gate
  lib/
    env.ts                  Zod-validated environment (server/client split)
    money.ts                micro-USD helpers
    supabase/               server, browser, admin (service role) clients
    domain/                 Zod schemas: production plan, scene, timeline, export settings
    providers/              VideoProvider interface, fal adapter, dev adapter, registry, router
    director/               Claude director, cinematic prompt builder, templates
    cost/                   estimator (pricing from DB, not hard-coded in UI)
    timeline/               storyboard → timeline builder, validation (≤ 60 s)
    security/               safe URL fetch, file sniffing, rate limit, fal webhook verify
  worker/
    index.ts                poll loop, graceful shutdown
    generation.ts           submit / poll / ingest / settle
    render.ts               load timeline → ffmpeg → validate → upload → export row
    ffmpeg/graph.ts         pure function: timeline + probes → ffmpeg argv
    ffmpeg/probe.ts         ffprobe wrapper
supabase/migrations/        schema, RLS, RPCs, storage policies, seeds
tests/                      unit, integration (ffmpeg), database (RLS + ledger)
```

## 4. Request flows

**Brief → plan.** `POST /api/projects/:id/director` → Claude structured output → `normalisePlan()` (durations sum to target, ≤ 60 s, enums valid) → stored as a new `project_versions` row and as `scenes`. The user edits before any spend.

**Generate scenes.** `POST /api/projects/:id/generate` with scene ids and an explicit `approvedMaxUsd`. Server estimates each scene with DB pricing, then calls the `enqueue_generation` RPC per scene, which in one transaction checks membership, project spend limit and balance, inserts `scene_variations` + `generation_jobs`, and writes a `reserve` ledger row keyed `reserve:<job_id>`.

**Worker generation.** Claims job → marks `preparing` and stamps `submit_started_at` → submits to fal (with `fal_webhook` if `PUBLIC_WEBHOOK_BASE_URL` set) → stores `provider_request_id` → polls status with backoff (webhook just nudges `next_poll_at = now()`) → on `COMPLETED` fetches result, downloads from an allow-listed host with size cap, ffprobes, uploads to Storage, creates `media_assets`, settles ledger (`release:<job>` + `charge:<job>`). On failure: `release:<job>` only. If a worker crashed between submit and saving the request id, the job is **not** resubmitted automatically (it is failed as `submission_unknown` and refunded) — no hidden double spend.

**Render.** `POST /api/projects/:id/exports` → `render_jobs` row (and ledger reservation for render cost if configured) → worker downloads assets, builds the filtergraph, runs FFmpeg with an argv array (never a shell), validates the output with ffprobe (duration ±1 frame, codec, dimensions, audio stream), uploads, writes `exports`. Downloads are short-lived signed URLs.

## 5. Scaling path

- Worker is stateless; run N replicas. Provider concurrency limits are enforced by `claim_generation_job(p_provider_limits)` counting in-flight jobs per provider.
- Swap the Postgres queue for a dedicated orchestrator if throughput demands it; the job tables stay the source of truth.
- Object storage can move to Cloudflare R2 behind `src/lib/storage.ts` (only signed URL + put/get are used).

## 6. What is intentionally not in Phase 1

Multiple providers beyond fal, TTS/music generation, auto-captions (the caption/text track exists and renders), AI upscaling, Stripe billing, team invites UI. See DEVELOPMENT_ROADMAP.md.
