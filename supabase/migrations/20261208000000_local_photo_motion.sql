-- Free, on-device clips made from the user's own photos and footage (not AI).
insert into public.ai_providers (id, display_name, enabled, max_concurrency, docs_url, verified_at) values
  ('local', 'Your photos and clips (on this computer)', true, 2, null, null)
on conflict (id) do nothing;

insert into public.ai_models (id, provider_id, display_name, mode, enabled, pricing, pricing_source, pricing_verified_at) values
  ('local/photo-motion', 'local', 'Photo and clip motion (free, not AI)', 'image_to_video', true,
   '{"per_second":{"default":{"silent":0,"audio":0}}}', 'local ffmpeg', null)
on conflict (id) do nothing;
