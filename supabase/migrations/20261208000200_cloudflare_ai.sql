-- Cloudflare Workers AI video (third-party models billed per second by Cloudflare).
-- Prices from developers.cloudflare.com/ai/models/lightricks/ltx-2-3-fast (checked 2026-12-08), in micro-USD per second.
insert into public.ai_providers (id, display_name, enabled, max_concurrency, docs_url, verified_at) values
  ('cloudflare', 'Cloudflare Workers AI', true, 3, 'https://developers.cloudflare.com/ai/models/lightricks/ltx-2-3-fast/', '2026-12-08')
on conflict (id) do nothing;

insert into public.ai_models (id, provider_id, display_name, mode, enabled, pricing, pricing_source, pricing_verified_at) values
  ('lightricks/ltx-2-3-fast', 'cloudflare', 'LTX 2.3 Fast (Cloudflare)', 'text_to_video', true,
   '{"per_second":{"720p":{"silent":30000,"audio":30000},"1080p":{"silent":60000,"audio":60000}}}',
   'https://developers.cloudflare.com/ai/models/lightricks/ltx-2-3-fast/', '2026-12-08'),
  ('lightricks/ltx-2-3-fast:image', 'cloudflare', 'LTX 2.3 Fast from photo (Cloudflare)', 'image_to_video', true,
   '{"per_second":{"720p":{"silent":30000,"audio":30000},"1080p":{"silent":60000,"audio":60000}}}',
   'https://developers.cloudflare.com/ai/models/lightricks/ltx-2-3-fast/', '2026-12-08')
on conflict (id) do nothing;
