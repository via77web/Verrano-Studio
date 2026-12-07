# AI Provider Integrations

Verified on **2026-12-07** against official documentation. Re-verify before changing pricing or parameters: providers change these often. Prices are stored in the `ai_models.pricing` column (administrator-editable), not hard-coded in the UI.

## 1. Provider interface (`src/lib/providers/types.ts`)

Every adapter implements `VideoProvider`:

| Field / method | Purpose |
|---|---|
| `id`, `displayName` | Provider ID (`fal`, `dev`) |
| `models: ModelCapabilities[]` | Model ID, modes (`text_to_video`, `image_to_video`), supported durations, native resolutions, aspect ratios, first-frame / last-frame / reference-image support, native audio, seed, negative prompt |
| `submit(input)` | Submit a job, returns `{ requestId }` |
| `status(requestId, modelId)` | `{ state: 'queued' \| 'running' \| 'completed' \| 'failed', queuePosition?, logs? }` |
| `result(requestId, modelId)` | `{ videoUrl, contentType, fileSize? }` |
| `cancel(requestId, modelId)` | Best-effort cancellation |
| `classifyError(err)` | `recoverable` (retry with backoff) or `permanent` |

Cost estimation is separate (`src/lib/cost/estimate.ts`) and reads pricing from the database.

## 2. Integrated in Phase 1: fal.ai

- Docs: <https://fal.ai/docs/documentation/model-apis/inference/queue.md>, <https://fal.ai/docs/documentation/model-apis/inference/webhooks.md>
- Auth: `Authorization: Key $FAL_KEY` — server/worker only.
- Queue base `https://queue.fal.run`.
  - Submit `POST /{model_id}` (optionally `?fal_webhook=<url>`)
  - Status `GET /{owner}/{app}/requests/{id}/status` — `IN_QUEUE` (with `queue_position`), `IN_PROGRESS`, `COMPLETED`
  - Result `GET /{owner}/{app}/requests/{id}`
  - Cancel `PUT /{owner}/{app}/requests/{id}/cancel`
  - Status/result/cancel use only `owner/app` — including the endpoint path returns 405. The adapter derives this and prefers URLs returned by submit.
- Webhooks: payload `{ request_id, status: 'OK' | 'ERROR', payload }`. Signature: headers `X-Fal-Webhook-Request-Id`, `-User-Id`, `-Timestamp`, `-Signature` (hex). Message = `request_id \n user_id \n timestamp \n sha256_hex(raw_body)`, ED25519 against keys from `https://rest.fal.ai/.well-known/jwks.json` (cache ≤ 24 h), timestamp tolerance ±300 s. Deliveries can repeat → handler is idempotent. Implemented in `src/lib/security/fal-webhook.ts`; the webhook only nudges the worker to poll, the worker still reads the authoritative result from the queue API.
- Licensing: fal's terms allow commercial use of outputs subject to each model's terms. Model safety checkers stay enabled (disabling requires account authorisation).

### Models enabled

| Model ID | Mode | Durations | Aspect | Native res | Extras | Price (verified 2026-12-07) |
|---|---|---|---|---|---|---|
| `fal-ai/kling-video/v2.5-turbo/pro/text-to-video` | T2V | 5, 10 s | 16:9, 9:16, 1:1 | 1080p | negative prompt, cfg_scale | $0.35 / 5 s + $0.07 per extra s (= $0.07/s) |
| `fal-ai/kling-video/v2.5-turbo/pro/image-to-video` | I2V | 5, 10 s | from image | 1080p | first frame `image_url`, last frame `tail_image_url`, negative prompt | same |
| `fal-ai/veo3.1/fast` | T2V | 4, 6, 8 s | 16:9, 9:16 | 720p, 1080p, 4K | native audio, seed, negative prompt | 720p/1080p $0.10/s silent, $0.15/s audio; 4K $0.30 / $0.35 |
| `fal-ai/veo3.1/fast/image-to-video` | I2V | 4, 6, 8 s | auto, 16:9, 9:16 | 720p, 1080p, 4K | native audio, seed; image ≥ 720p, 16:9 or 9:16 | same as above |

Aspect ratios a model cannot produce natively (4:5, 21:9, and 1:1 on Veo) are generated at the nearest native ratio and **reframed (centre-crop) at render time**; the UI labels this. Resolutions above native are **upscaled with Lanczos in FFmpeg, not AI** and labelled "upscaled". FPS above source is **frame-rate converted (duplicated frames), not interpolated**.

### Model router (`src/lib/providers/router.ts`)

Inputs: mode (T2V / I2V), scene duration, aspect, quality tier, need for audio, budget per second. Tiers:

| Tier | Preference |
|---|---|
| Economy | cheapest eligible per-second (Kling 2.5 Turbo) |
| Balanced | Kling 2.5 Turbo, Veo 3.1 Fast 720p if audio wanted |
| Professional | Veo 3.1 Fast 1080p |
| Cinematic | Veo 3.1 Fast 1080p with audio; 4K when export ≥ 1440p |
| Custom | the user's explicit model |

Only enabled models in `ai_models` whose provider has credentials are eligible. The generated duration is the smallest supported duration ≥ the scene duration; the timeline trims the excess (cost reflects the generated length).

## 3. AI Director: Anthropic Claude

- Model `claude-opus-5-5`, `client.messages.parse` with `output_config.format = zodOutputFormat(ProductionPlanSchema)`.
- Key `ANTHROPIC_API_KEY`, server only. Token usage is logged to `usage_logs` with cost.
- Refusals (`stop_reason: "refusal"`) are surfaced to the user as a clear message, never as an empty plan.

## 4. Evaluated, not yet integrated (Phase 2)

These need their own verification pass (current docs, pricing, rate limits, licence) before integration; none is assumed to work.

| Provider | Access route to evaluate | Notes |
|---|---|---|
| Google Veo direct | Gemini API / Vertex AI (`veo-3.1-*`) | Already reachable through fal; direct access adds reference-image and extension features. |
| OpenAI video (Sora) | OpenAI API | Check current availability and terms. |
| Runway | Runway developer API | Gen-4 family, image-to-video. |
| Kling direct | Kling official API | fal already covers Kling. |
| Luma | Luma Dream Machine API | Ray models. |
| MiniMax Hailuo, Seedance, Wan, Vidu | Mostly via fal / Replicate | Cheapest route is usually through fal; add as fal models. |
| Replicate | Replicate predictions API | Second aggregator for redundancy. |
| ElevenLabs / OpenAI TTS | Voiceover (Phase 2) | Consent required for cloning. |

Adding a fal-hosted model = one `ModelCapabilities` entry + one `ai_models` row + an input mapper. Adding a new provider = one adapter implementing `VideoProvider`.

## 5. Credentials needed to test

| Variable | Unlocks |
|---|---|
| `FAL_KEY` | Real video generation (acceptance test 5) |
| `ANTHROPIC_API_KEY` | AI Director + prompt enhancement |
| Supabase URL / publishable key / service role key | Auth, persistence, storage, worker |

Without them the app runs with the dev test-pattern provider and template-based storyboards (non-AI, clearly labelled).
