# Deployment

Phase 1 targets **local use**. Cloud deployment is documented at the end for later.

## Local (recommended now)

| Piece | How it runs |
| --- | --- |
| Postgres, Auth, Storage, API gateway | `npx supabase start` (Docker). Config in `supabase/config.jsonc`, migrations in `supabase/migrations/` are applied automatically. |
| Web app | `npm run dev` (or `npm run build && npm start`) on http://localhost:3000 |
| Worker | `npm run worker`: polls the job tables, calls providers, runs FFmpeg |
| FFmpeg | Must be on PATH with `ffprobe`. macOS: `brew install ffmpeg-full` (the plain `ffmpeg` formula has no `drawtext`, so on-screen text and captions fail; the Dock launcher puts `/opt/homebrew/opt/ffmpeg-full/bin` first on PATH). Ubuntu: `apt install ffmpeg`. Windows: use WSL 2 (recommended) |

Only `realtime`, `studio`, `imgproxy`, `edge-runtime`, `logflare`, `vector`, `supavisor`, `mailpit` and `postgres-meta` are unused; to save memory:

```bash
npx supabase start -x realtime,imgproxy,studio,edge-runtime,logflare,vector,supavisor,mailpit,postgres-meta
```

Keep `studio` if you want the Supabase dashboard on http://127.0.0.1:54323.

### Environment

Copy `.env.example` to `.env.local`. Required: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (the local `SECRET_KEY`). Optional: `FAL_KEY`, `ANTHROPIC_API_KEY`, `PUBLIC_WEBHOOK_BASE_URL`, `FONT_FILE`.

### Webhooks locally

Not needed. The worker polls fal.ai with backoff. If you expose the app through an https tunnel, set `PUBLIC_WEBHOOK_BASE_URL` and results arrive sooner via `/api/webhooks/fal` (ED25519-verified).

### Data

Everything lives in the Docker volumes of the local Supabase stack. `npx supabase stop` keeps data; `npx supabase stop --no-backup` or `npm run db:reset` wipes it.

## Cloudflare + Supabase (hosted)

Three parts: the web app on Cloudflare Workers (OpenNext), the FFmpeg/AI worker in a Cloudflare Container that only runs while there is work, and Supabase for the database, sign-in and file storage. AI clips use Cloudflare Workers AI (`lightricks/ltx-2-3-fast`, billed per second by Cloudflare; prices are in migration `20261208000200`).

Needs: Workers Paid plan ($5/month, required for Containers), a Supabase project, Docker on the machine that deploys (Wrangler builds the container image).

1. **Supabase**: `npx supabase link --project-ref <ref>` then `npx supabase db push` (applies all migrations, including the `media` bucket). Create your user by signing up once, then in Supabase → Authentication → Providers → Email turn **off** "Allow new users to sign up". Add the site URL (`https://verrano-studio.<subdomain>.workers.dev` or your domain) under Authentication → URL Configuration.
2. **Render service** (`cloud/render`):
   ```bash
   for s in SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY WAKE_SECRET CLOUDFLARE_ACCOUNT_ID CLOUDFLARE_AI_TOKEN; do npx wrangler secret put $s -c cloud/render/wrangler.jsonc; done
   npx wrangler deploy -c cloud/render/wrangler.jsonc
   ```
   A cron checks Supabase every minute and starts the container only when jobs are queued; the worker exits after 90 idle seconds (`WORKER_EXIT_WHEN_IDLE_S`). Instance size defaults to `standard-2` (1 vCPU, 6 GiB).
3. **Web app**: put `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.production` (they are built into the page code), then
   ```bash
   for s in SUPABASE_SERVICE_ROLE_KEY CLOUDFLARE_ACCOUNT_ID CLOUDFLARE_AI_TOKEN WAKE_SECRET RENDER_WAKE_URL; do npx wrangler secret put $s; done
   npm run cf:deploy
   ```
   `RENDER_WAKE_URL` is `https://verrano-render.<subdomain>.workers.dev/wake`. `VERRANO_HOSTED=true` and `VERRANO_FREE_LOCAL=false` are set in `wrangler.jsonc`. The proxy runs as Node middleware, which OpenNext marks experimental.

## Other hosts


- **Supabase project**: `npx supabase link` then `npx supabase db push`. Create the `media` bucket via the migration (it is idempotent).
- **Web**: Vercel or any Node host. Set the same environment variables; `NODE_ENV=production` disables the test-pattern provider.
- **Worker**: the `Dockerfile` in this repo builds a worker image with FFmpeg and fonts. Run one or more replicas (Fly.io, Railway, ECS, a VM). Leases make multiple workers safe.
- **Webhooks**: set `PUBLIC_WEBHOOK_BASE_URL` to the public origin.
- **Billing**: Stripe Checkout + webhooks will write `grant` rows to the same ledger.
