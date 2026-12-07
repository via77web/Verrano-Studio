# Testing

| Suite | Command | Needs | Covers |
| --- | --- | --- | --- |
| Unit | `npm test` | nothing | duration normalisation and shot splitting, router choices by tier/audio/frames/aspect, cost maths, money formatting, fal request mapping and HTTP error classes, webhook ED25519 verification (generated keys, tamper, stale, wrong key), upload magic bytes, SSRF rules, rate limiting, timeline build and DB round trip, split / ripple delete / duplicate / snap, 60 s limit, prompt builder continuity and Structure Lock |
| Database | `npm run test:db` | a plain local Postgres 15+ (`TEST_PG_HOST`, `TEST_PG_PORT`, `TEST_PG_USER`; default socket `/tmp`, port 54339) | migrations apply, sign-up trigger, RLS isolation between two users, ledger writes blocked, admin flag guard, worker RPCs blocked for users, insufficient credits, admin grants idempotent, reservation idempotency, settle once, failure/cancel refunds, spend limit, queue leasing and provider concurrency |
| Integration | `npm run test:integration` | FFmpeg + ffprobe | real 60 s render with crossfades, text, logo, music and voice-over ducking; 9:16 1080p 24 fps with trim, speed, slide and wipe; both pass full validation |
| Lint / types | `npm run lint`, `npm run typecheck` | nothing | ESLint (Next + React hooks rules), TypeScript strict |
| Build | `npm run build` | nothing | production build of all routes |

The database suite creates a throwaway database, loads `tests/db/supabase-stub.sql` (a minimal `auth` schema and roles), applies the real migrations, and drops the database afterwards.

## Results at hand-over (2026-12-07)

- 39 unit tests, 14 database tests, 2 integration renders: all passing.
- Lint and typecheck clean; production build succeeds.
- End-to-end smoke on a real local Supabase stack (Docker): sign-up → admin credit → project → template storyboard (6 scenes) → generate with the test pattern provider (repeat request returned the same jobs) → timeline → 15 s 720p export → validated (all 8 checks) → signed download.

## Not yet tested (needs credentials or paid calls)

- Live fal.ai generation (Kling, Veo): request shapes are unit-tested against the documented API; a first real call needs `FAL_KEY` and approval.
- AI Director with Claude: schema and normalisation are tested; a live call needs `ANTHROPIC_API_KEY`.
- Browser UI interaction tests (Playwright) are planned for Phase 2.
