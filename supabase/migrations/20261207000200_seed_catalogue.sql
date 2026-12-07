-- Provider / model catalogue. Prices verified 2026-12-07 from fal.ai model pages; micro-USD per second.
insert into public.ai_providers (id, display_name, enabled, max_concurrency, docs_url, verified_at) values
  ('fal', 'fal.ai', true, 4, 'https://fal.ai/docs/documentation/model-apis/inference/queue.md', '2026-12-07'),
  ('dev', 'Dev test pattern (not AI)', true, 2, null, null)
on conflict (id) do nothing;

insert into public.ai_models (id, provider_id, display_name, mode, enabled, pricing, pricing_source, pricing_verified_at) values
  ('fal-ai/kling-video/v2.5-turbo/pro/text-to-video', 'fal', 'Kling 2.5 Turbo Pro', 'text_to_video', true,
   '{"per_second":{"default":{"silent":70000}}}',
   'https://fal.ai/models/fal-ai/kling-video/v2.5-turbo/pro/text-to-video/llms.txt', '2026-12-07'),
  ('fal-ai/kling-video/v2.5-turbo/pro/image-to-video', 'fal', 'Kling 2.5 Turbo Pro (image)', 'image_to_video', true,
   '{"per_second":{"default":{"silent":70000}}}',
   'https://fal.ai/models/fal-ai/kling-video/v2.5-turbo/pro/image-to-video/llms.txt', '2026-12-07'),
  ('fal-ai/veo3.1/fast', 'fal', 'Veo 3.1 Fast', 'text_to_video', true,
   '{"per_second":{"720p":{"silent":100000,"audio":150000},"1080p":{"silent":100000,"audio":150000},"4k":{"silent":300000,"audio":350000}}}',
   'https://fal.ai/models/fal-ai/veo3.1/fast/llms.txt', '2026-12-07'),
  ('fal-ai/veo3.1/fast/image-to-video', 'fal', 'Veo 3.1 Fast (image)', 'image_to_video', true,
   '{"per_second":{"720p":{"silent":100000,"audio":150000},"1080p":{"silent":100000,"audio":150000},"4k":{"silent":300000,"audio":350000}}}',
   'https://fal.ai/models/fal-ai/veo3.1/fast/image-to-video/llms.txt', '2026-12-07'),
  ('dev/test-pattern', 'dev', 'Test pattern (not AI)', 'text_to_video', true,
   '{"per_second":{"default":{"silent":0}}}', 'local ffmpeg', null),
  ('dev/test-pattern-image', 'dev', 'Image pan test (not AI)', 'image_to_video', true,
   '{"per_second":{"default":{"silent":0}}}', 'local ffmpeg', null)
on conflict (id) do nothing;

insert into public.app_settings (key, value) values
  ('starter_credit', '{"micros": 0}'),
  ('render_cost', '{"per_export_micros": 0}')
on conflict (key) do nothing;
