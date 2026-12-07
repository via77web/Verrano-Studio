-- Free open-source AI video (LTX via MLX) running on this computer. One clip at a time: it uses most of the memory.
insert into public.ai_providers (id, display_name, enabled, max_concurrency, docs_url, verified_at) values
  ('ltx', 'AI on this Mac (LTX, free)', true, 1, 'https://github.com/dgrauet/ltx-2-mlx', null)
on conflict (id) do nothing;

insert into public.ai_models (id, provider_id, display_name, mode, enabled, pricing, pricing_source, pricing_verified_at) values
  ('ltx/ltx-2.3', 'ltx', 'AI on this Mac (LTX, free)', 'text_to_video', true,
   '{"per_second":{"default":{"silent":0,"audio":0}}}', 'on device', null),
  ('ltx/ltx-2.3-image', 'ltx', 'AI on this Mac: animate photo (LTX, free)', 'image_to_video', true,
   '{"per_second":{"default":{"silent":0,"audio":0}}}', 'on device', null)
on conflict (id) do nothing;
