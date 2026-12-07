# Security

| Risk | Control |
| --- | --- |
| Cross-tenant data access | RLS on every tenant table; API routes use the user's session client; tests prove Bob cannot read, update, insert into, or spend from Alice's workspace |
| Privilege escalation | `is_platform_admin` guarded by trigger; admin RPC checks the flag; worker RPCs revoked from users |
| Double charging / free credit | Ledger writes only through RPCs, unique idempotency keys, advisory lock per workspace, spend limit checks include open reservations, terminal jobs never re-settled |
| Secrets | `SUPABASE_SERVICE_ROLE_KEY`, `FAL_KEY`, `ANTHROPIC_API_KEY` are server/worker only (`server-only` imports); provider request bodies stored without secrets; signed media URLs are short-lived and never stored |
| SSRF via provider result URLs | https only, no credentials or custom ports, host allow-list (suffix match), DNS resolution must be public (no RFC1918, loopback, link-local, CGNAT, ULA), redirects re-validated, size cap and timeout |
| Malicious uploads | Signed direct uploads into the workspace folder; server re-reads the first bytes and checks magic numbers against the declared kind; size limits per kind; safe extensions; rights confirmation recorded |
| Forged webhooks | fal.ai ED25519 signatures verified against the published JWKS, ±300 s timestamp window, events de-duplicated in `webhook_events` |
| Abuse / runaway cost | Per-user rate limits on API routes, explicit approval with a maximum, per-project spend limits, provider concurrency caps |
| Clickjacking and sniffing | `X-Frame-Options: DENY`, `nosniff`, strict referrer, permissions policy |
| Content rights | Upload rights confirmation; prompts never ask models to render brand text or logos (added deterministically by FFmpeg) |

## Known limits (Phase 1)

- Rate limiting is in-memory per process; use Redis or Postgres-backed limits when running several web instances.
- No virus scanning of uploads (only type and size checks).
- Email confirmation is off in the local Supabase config; turn it on for any shared deployment.

## Reporting

This is a private project. Report issues to the project owner directly.
