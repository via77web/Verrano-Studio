# Database Schema

Postgres (Supabase). Migrations: `supabase/migrations/` (init → RLS and RPCs → seed catalogue). Money is always integer **micro-USD** (`bigint`, 1 USD = 1,000,000).

## Tables

| Group | Tables |
| --- | --- |
| Identity and tenancy | `profiles` (display name, `is_platform_admin`), `workspaces`, `workspace_members` (owner / admin / editor / viewer) |
| Catalogue | `ai_providers` (enabled, `max_concurrency`, docs, verified date), `ai_models` (mode, pricing JSON, source, verified date), `app_settings` |
| Brand and media | `brand_kits`, `media_assets` (kind, origin upload/generated/render, storage path, probe metadata), `reference_images`, `audio_assets`, `templates` |
| Projects | `projects` (brief, duration, aspect, tier, plan JSON, visual bible, spend limit, brand kit), `project_versions` (snapshots), `scenes`, `scene_variations` |
| Jobs | `generation_jobs` (idempotency key, provider request id, status, attempts, lease, timeout, cancel flag, estimate/actual cost), `render_jobs`, `exports` (validation JSON) |
| Timeline | `timeline_tracks`, `timeline_clips` (start, duration, in point, props JSON incl. clip kind), `captions` |
| Money and audit | `credit_transactions` (append-only ledger), `subscriptions` (Phase 3), `usage_logs`, `audit_logs`, `webhook_events` (dedupe) |

Views and functions: `workspace_balances` (security invoker), `project_committed_micros()` (charges + open reservations, security invoker), `is_workspace_member(ws, min_role)`, `is_platform_admin()`.

## Credit ledger

Append-only. Each row has a **unique `idempotency_key`**, so retries cannot double-write.

| Event | Rows |
| --- | --- |
| Admin grant / adjustment | `grant` (+) or `adjust` (±), key `admin:<request>` |
| Generation approved | `reserve` (−estimate), key `reserve:<job>` |
| Generation completed | `release` (+estimate) and `charge` (−actual), keys `release:<job>`, `charge:<job>` |
| Failed / cancelled / timed out | `release` (+estimate) only |

Balance = sum of all rows. A late result after a job is terminal is never settled. Spend checks run under a per-workspace advisory lock.

## Row Level Security

Enabled on every tenant table. Reads require workspace membership; writes require `editor` or above; workspace rename requires `admin`. The ledger, jobs, usage and audit tables have no user write policies: they change only through RPCs. Users cannot set `is_platform_admin` (trigger guard). Storage objects are private; the first path segment must be the workspace id.

## RPCs

| Function | Caller | Purpose |
| --- | --- | --- |
| `enqueue_generation` | user | authorise, check spend limit and balance, create variation + job + reservation (idempotent) |
| `request_generation_cancel` | user | cancel now (refund) or flag for the worker |
| `enqueue_render` | user | queue an export with a timeline snapshot (idempotent) |
| `save_timeline`, `reorder_scenes` | user (invoker) | atomic timeline save, scene ordering |
| `admin_adjust_credits` | platform admin | grant/deduct with audit log |
| `claim_generation_jobs`, `claim_render_job` | worker only | lease jobs with `FOR UPDATE SKIP LOCKED`, respecting provider concurrency |
| `complete_generation_job`, `fail_generation_job` | worker only | settle the ledger exactly once |

Worker RPCs are revoked from `anon` and `authenticated`.
