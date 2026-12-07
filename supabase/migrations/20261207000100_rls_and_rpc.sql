-- Row Level Security, RPCs, storage policies

alter table public.generation_jobs add column cancel_requested boolean not null default false;

-- ───────────────────────────── access helpers ─────────────────────────────
create or replace function public.project_workspace(p_project uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select workspace_id from public.projects where id = p_project;
$$;

create or replace function public.can_access_project(p_project uuid, p_min_role public.workspace_role default 'viewer')
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_workspace_member(public.project_workspace(p_project), p_min_role);
$$;

-- ───────────────────────────── enable RLS everywhere ─────────────────────────────
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','workspaces','workspace_members','ai_providers','ai_models','app_settings','brand_kits',
    'media_assets','templates','projects','project_versions','scenes','scene_variations','generation_jobs',
    'render_jobs','exports','timeline_tracks','timeline_clips','captions','audio_assets','reference_images',
    'subscriptions','credit_transactions','usage_logs','audit_logs','webhook_events'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- profiles
create policy profiles_self_select on public.profiles for select using (id = auth.uid() or public.is_platform_admin());
create policy profiles_self_update on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
-- prevent self-promotion to platform admin
create or replace function public.guard_profile_admin() returns trigger language plpgsql as $$
begin
  if new.is_platform_admin is distinct from old.is_platform_admin and not public.is_platform_admin()
     and current_user not in ('postgres','service_role','supabase_admin') then
    raise exception 'not allowed to change platform admin flag';
  end if;
  return new;
end $$;
create trigger t_profiles_guard before update on public.profiles for each row execute function public.guard_profile_admin();

-- workspaces / members
create policy ws_select on public.workspaces for select using (public.is_workspace_member(id));
create policy ws_update on public.workspaces for update using (public.is_workspace_member(id, 'admin'));
create policy wsm_select on public.workspace_members for select using (public.is_workspace_member(workspace_id));
create policy wsm_manage on public.workspace_members for all
  using (public.is_workspace_member(workspace_id, 'admin'))
  with check (public.is_workspace_member(workspace_id, 'admin'));

-- catalogue
create policy providers_read on public.ai_providers for select to authenticated using (true);
create policy providers_admin on public.ai_providers for all using (public.is_platform_admin()) with check (public.is_platform_admin());
create policy models_read on public.ai_models for select to authenticated using (true);
create policy models_admin on public.ai_models for all using (public.is_platform_admin()) with check (public.is_platform_admin());
create policy settings_admin on public.app_settings for all using (public.is_platform_admin()) with check (public.is_platform_admin());

create policy templates_read on public.templates for select to authenticated
  using (workspace_id is null or public.is_workspace_member(workspace_id));
create policy templates_write on public.templates for all
  using (workspace_id is not null and public.is_workspace_member(workspace_id, 'editor'))
  with check (workspace_id is not null and public.is_workspace_member(workspace_id, 'editor'));

-- workspace-scoped content
create policy brand_kits_read on public.brand_kits for select using (public.is_workspace_member(workspace_id));
create policy brand_kits_write on public.brand_kits for all
  using (public.is_workspace_member(workspace_id, 'editor')) with check (public.is_workspace_member(workspace_id, 'editor'));

create policy media_read on public.media_assets for select using (public.is_workspace_member(workspace_id));
create policy media_insert on public.media_assets for insert
  with check (public.is_workspace_member(workspace_id, 'editor') and origin = 'upload'
              and storage_path like workspace_id::text || '/%');
create policy media_delete on public.media_assets for delete using (public.is_workspace_member(workspace_id, 'editor'));

create policy projects_read on public.projects for select using (public.is_workspace_member(workspace_id));
create policy projects_write on public.projects for all
  using (public.is_workspace_member(workspace_id, 'editor')) with check (public.is_workspace_member(workspace_id, 'editor'));

-- project-scoped content
create policy pv_read on public.project_versions for select using (public.can_access_project(project_id));
create policy pv_insert on public.project_versions for insert with check (public.can_access_project(project_id, 'editor'));

create policy scenes_read on public.scenes for select using (public.can_access_project(project_id));
create policy scenes_write on public.scenes for all
  using (public.can_access_project(project_id, 'editor')) with check (public.can_access_project(project_id, 'editor'));

create policy variations_read on public.scene_variations for select
  using (exists (select 1 from public.scenes s where s.id = scene_id and public.can_access_project(s.project_id)));
create policy variations_review on public.scene_variations for update
  using (exists (select 1 from public.scenes s where s.id = scene_id and public.can_access_project(s.project_id, 'editor')));

create policy tracks_read on public.timeline_tracks for select using (public.can_access_project(project_id));
create policy tracks_write on public.timeline_tracks for all
  using (public.can_access_project(project_id, 'editor')) with check (public.can_access_project(project_id, 'editor'));
create policy clips_read on public.timeline_clips for select using (public.can_access_project(project_id));
create policy clips_write on public.timeline_clips for all
  using (public.can_access_project(project_id, 'editor')) with check (public.can_access_project(project_id, 'editor'));
create policy captions_read on public.captions for select using (public.can_access_project(project_id));
create policy captions_write on public.captions for all
  using (public.can_access_project(project_id, 'editor')) with check (public.can_access_project(project_id, 'editor'));
create policy refimg_read on public.reference_images for select using (public.can_access_project(project_id));
create policy refimg_write on public.reference_images for all
  using (public.can_access_project(project_id, 'editor')) with check (public.can_access_project(project_id, 'editor'));
create policy audio_read on public.audio_assets for select using (public.is_workspace_member(workspace_id));

-- jobs, exports, money: read-only to members; writes only through RPCs / service role
create policy gen_jobs_read on public.generation_jobs for select using (public.is_workspace_member(workspace_id));
create policy render_jobs_read on public.render_jobs for select using (public.is_workspace_member(workspace_id));
create policy exports_read on public.exports for select using (public.is_workspace_member(workspace_id));
create policy credits_read on public.credit_transactions for select using (public.is_workspace_member(workspace_id));
create policy subs_read on public.subscriptions for select using (public.is_workspace_member(workspace_id));
create policy usage_read on public.usage_logs for select using (public.is_workspace_member(workspace_id, 'admin') or public.is_platform_admin());
create policy audit_read on public.audit_logs for select using (public.is_workspace_member(workspace_id, 'admin') or public.is_platform_admin());
-- webhook_events: no policies → service role only

-- ───────────────────────────── signup bootstrap ─────────────────────────────
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  ws uuid;
  starter bigint;
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)));

  insert into public.workspaces (name, created_by)
  values (coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)) || '''s studio', new.id)
  returning id into ws;

  insert into public.workspace_members (workspace_id, user_id, role) values (ws, new.id, 'owner');

  select coalesce((value->>'micros')::bigint, 0) into starter from public.app_settings where key = 'starter_credit';
  if coalesce(starter, 0) > 0 then
    insert into public.credit_transactions (workspace_id, kind, amount_micros, idempotency_key, note)
    values (ws, 'grant', starter, 'starter:' || ws, 'Starter credit');
  end if;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────────────────────────── enqueue generation ─────────────────────────────
-- Atomically: authorise, check spend limit + balance, create variation + job + reservation.
-- Same idempotency key twice returns the existing job (no second reservation).
create or replace function public.enqueue_generation(
  p_scene uuid,
  p_model text,
  p_estimated_micros bigint,
  p_request jsonb,
  p_prompt text,
  p_negative_prompt text,
  p_idempotency_key text,
  p_timeout_minutes int default 30
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_project uuid;
  v_ws uuid;
  v_limit bigint;
  v_committed bigint;
  v_balance bigint;
  v_provider text;
  v_variation uuid;
  v_job uuid;
begin
  if p_estimated_micros < 0 then raise exception 'invalid estimate'; end if;

  select id into v_job from public.generation_jobs where idempotency_key = p_idempotency_key;
  if v_job is not null then return v_job; end if;

  select s.project_id, p.workspace_id, p.spend_limit_micros
    into v_project, v_ws, v_limit
  from public.scenes s join public.projects p on p.id = s.project_id
  where s.id = p_scene;
  if v_project is null then raise exception 'scene not found'; end if;
  if not public.is_workspace_member(v_ws, 'editor') then raise exception 'forbidden' using errcode = '42501'; end if;

  select m.provider_id into v_provider from public.ai_models m
    join public.ai_providers pr on pr.id = m.provider_id
   where m.id = p_model and m.enabled and pr.enabled;
  if v_provider is null then raise exception 'model not available'; end if;

  -- serialise spend decisions per workspace
  perform pg_advisory_xact_lock(hashtextextended(v_ws::text, 0));

  v_committed := public.project_committed_micros(v_project);
  if v_limit is not null and v_committed + p_estimated_micros > v_limit then
    raise exception 'project spend limit exceeded' using errcode = 'P0001', detail = 'SPEND_LIMIT';
  end if;

  select coalesce(sum(amount_micros), 0) into v_balance from public.credit_transactions where workspace_id = v_ws;
  if v_balance < p_estimated_micros then
    raise exception 'insufficient credits' using errcode = 'P0001', detail = 'INSUFFICIENT_CREDITS';
  end if;

  insert into public.scene_variations (scene_id, model_id, prompt, negative_prompt, settings)
  values (p_scene, p_model, p_prompt, coalesce(p_negative_prompt, ''), p_request)
  returning id into v_variation;

  insert into public.generation_jobs (workspace_id, project_id, scene_id, variation_id, provider_id, model_id,
       request_payload, idempotency_key, estimated_cost_micros, timeout_at, created_by, stage)
  values (v_ws, v_project, p_scene, v_variation, v_provider, p_model,
       p_request, p_idempotency_key, p_estimated_micros, now() + make_interval(mins => p_timeout_minutes), auth.uid(), 'Queued')
  returning id into v_job;

  insert into public.credit_transactions (workspace_id, kind, amount_micros, idempotency_key, generation_job_id, project_id, created_by, note)
  values (v_ws, 'reserve', -p_estimated_micros, 'reserve:' || v_job, v_job, v_project, auth.uid(), 'Scene generation reservation');

  insert into public.audit_logs (workspace_id, actor_id, action, target_type, target_id, metadata)
  values (v_ws, auth.uid(), 'generation.enqueued', 'generation_job', v_job::text,
          jsonb_build_object('model', p_model, 'estimated_micros', p_estimated_micros));
  return v_job;
end $$;

-- user-initiated cancel
create or replace function public.request_generation_cancel(p_job uuid) returns void
language plpgsql security definer set search_path = public as $$
declare j public.generation_jobs;
begin
  select * into j from public.generation_jobs where id = p_job for update;
  if j.id is null or not public.is_workspace_member(j.workspace_id, 'editor') then raise exception 'forbidden' using errcode = '42501'; end if;
  if j.status in ('completed','failed','cancelled') then return; end if;
  if j.provider_request_id is null and j.submit_started_at is null then
    update public.generation_jobs set status = 'cancelled', stage = 'Cancelled', completed_at = now() where id = p_job;
    insert into public.credit_transactions (workspace_id, kind, amount_micros, idempotency_key, generation_job_id, project_id, note)
    values (j.workspace_id, 'release', j.estimated_cost_micros, 'release:' || p_job, p_job, j.project_id, 'Cancelled before submission')
    on conflict (idempotency_key) do nothing;
  else
    update public.generation_jobs set cancel_requested = true, next_poll_at = now() where id = p_job;
  end if;
end $$;

-- ───────────────────────────── worker-only RPCs ─────────────────────────────
create or replace function public.claim_generation_jobs(p_worker text, p_limit int default 4, p_lease_seconds int default 120)
returns setof public.generation_jobs
language plpgsql security definer set search_path = public as $$
begin
  return query
  with candidates as (
    select j.id from public.generation_jobs j
    join public.ai_providers pr on pr.id = j.provider_id
    where j.status in ('queued','preparing','generating','processing')
      and j.next_poll_at <= now()
      and (j.locked_until is null or j.locked_until < now())
      and (j.status <> 'queued' or (
            select count(*) from public.generation_jobs x
             where x.provider_id = j.provider_id and x.status in ('preparing','generating','processing')
          ) < pr.max_concurrency)
    order by j.next_poll_at
    limit p_limit
    for update of j skip locked
  )
  update public.generation_jobs g
     set locked_by = p_worker, locked_until = now() + make_interval(secs => p_lease_seconds)
    from candidates c where g.id = c.id
  returning g.*;
end $$;

create or replace function public.claim_render_job(p_worker text, p_lease_seconds int default 900)
returns setof public.render_jobs
language plpgsql security definer set search_path = public as $$
begin
  return query
  with c as (
    select id from public.render_jobs
     where status in ('queued','rendering') and next_run_at <= now()
       and (locked_until is null or locked_until < now())
     order by created_at limit 1 for update skip locked
  )
  update public.render_jobs r set locked_by = p_worker, locked_until = now() + make_interval(secs => p_lease_seconds),
         status = 'rendering', attempts = r.attempts + 1, stage = 'Preparing assets'
    from c where r.id = c.id
  returning r.*;
end $$;

-- settle a completed generation: release the reservation, charge actual cost (both idempotent)
create or replace function public.complete_generation_job(p_job uuid, p_asset uuid, p_actual_micros bigint)
returns void language plpgsql security definer set search_path = public as $$
declare j public.generation_jobs;
begin
  select * into j from public.generation_jobs where id = p_job for update;
  if j.id is null then raise exception 'job not found'; end if;
  -- terminal jobs are never settled again: a late result after a failure, timeout or cancel is not charged
  if j.status in ('completed','failed','cancelled') then return; end if;
  update public.scene_variations set asset_id = p_asset where id = j.variation_id;
  update public.scenes set selected_variation_id = coalesce(selected_variation_id, j.variation_id) where id = j.scene_id;
  update public.generation_jobs set status = 'completed', stage = 'Completed', actual_cost_micros = p_actual_micros,
         completed_at = now(), locked_by = null, locked_until = null, error_code = null, error_message = null
   where id = p_job;
  insert into public.credit_transactions (workspace_id, kind, amount_micros, idempotency_key, generation_job_id, project_id, note)
  values (j.workspace_id, 'release', j.estimated_cost_micros, 'release:' || p_job, p_job, j.project_id, 'Reservation released')
  on conflict (idempotency_key) do nothing;
  insert into public.credit_transactions (workspace_id, kind, amount_micros, idempotency_key, generation_job_id, project_id, note)
  values (j.workspace_id, 'charge', -p_actual_micros, 'charge:' || p_job, p_job, j.project_id, 'Scene generation')
  on conflict (idempotency_key) do nothing;
  insert into public.usage_logs (workspace_id, project_id, service, operation, quantity, unit, cost_micros, metadata)
  values (j.workspace_id, j.project_id, j.provider_id, 'video_generation', 1, 'clip', p_actual_micros,
          jsonb_build_object('model', j.model_id, 'job', p_job));
end $$;

-- fail or cancel: release reservation, never charge
create or replace function public.fail_generation_job(p_job uuid, p_status public.job_status, p_code text, p_message text)
returns void language plpgsql security definer set search_path = public as $$
declare j public.generation_jobs;
begin
  if p_status not in ('failed','cancelled') then raise exception 'invalid terminal status'; end if;
  select * into j from public.generation_jobs where id = p_job for update;
  if j.id is null or j.status in ('completed','failed','cancelled') then return; end if;
  update public.generation_jobs set status = p_status, stage = initcap(p_status::text), error_code = p_code,
         error_message = left(p_message, 2000), completed_at = now(), locked_by = null, locked_until = null
   where id = p_job;
  insert into public.credit_transactions (workspace_id, kind, amount_micros, idempotency_key, generation_job_id, project_id, note)
  values (j.workspace_id, 'release', j.estimated_cost_micros, 'release:' || p_job, p_job, j.project_id, 'Released: ' || p_code)
  on conflict (idempotency_key) do nothing;
end $$;

-- ───────────────────────────── renders ─────────────────────────────
create or replace function public.enqueue_render(p_project uuid, p_settings jsonb, p_timeline jsonb, p_idempotency_key text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_ws uuid; v_job uuid;
begin
  select id into v_job from public.render_jobs where idempotency_key = p_idempotency_key;
  if v_job is not null then return v_job; end if;
  v_ws := public.project_workspace(p_project);
  if v_ws is null or not public.is_workspace_member(v_ws, 'editor') then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.render_jobs (workspace_id, project_id, settings, timeline_snapshot, idempotency_key, created_by, stage)
  values (v_ws, p_project, p_settings, p_timeline, p_idempotency_key, auth.uid(), 'Queued')
  returning id into v_job;
  insert into public.audit_logs (workspace_id, actor_id, action, target_type, target_id)
  values (v_ws, auth.uid(), 'render.enqueued', 'render_job', v_job::text);
  return v_job;
end $$;

-- ───────────────────────────── timeline save (runs as the caller, RLS applies) ─────────────────────────────
create or replace function public.save_timeline(p_project uuid, p_tracks jsonb)
returns void language plpgsql security invoker set search_path = public as $$
declare t jsonb; c jsonb; v_track uuid; i int := 0;
begin
  if not public.can_access_project(p_project, 'editor') then raise exception 'forbidden' using errcode = '42501'; end if;
  delete from public.timeline_tracks where project_id = p_project;
  for t in select * from jsonb_array_elements(p_tracks) loop
    insert into public.timeline_tracks (project_id, kind, name, position, muted, locked, volume)
    values (p_project, t->>'kind', t->>'name', i, coalesce((t->>'muted')::boolean, false),
            coalesce((t->>'locked')::boolean, false), coalesce((t->>'volume')::numeric, 1))
    returning id into v_track;
    for c in select * from jsonb_array_elements(coalesce(t->'clips', '[]'::jsonb)) loop
      insert into public.timeline_clips (track_id, project_id, asset_id, scene_id, start_ms, duration_ms, in_ms, props)
      values (v_track, p_project, nullif(c->>'assetId','')::uuid, nullif(c->>'sceneId','')::uuid,
              (c->>'startMs')::int, (c->>'durationMs')::int, coalesce((c->>'inMs')::int, 0), coalesce(c->'props', '{}'::jsonb));
    end loop;
    i := i + 1;
  end loop;
end $$;

create or replace function public.reorder_scenes(p_project uuid, p_ids uuid[])
returns void language plpgsql security invoker set search_path = public as $$
declare k int;
begin
  if not public.can_access_project(p_project, 'editor') then raise exception 'forbidden' using errcode = '42501'; end if;
  -- two-step to avoid transient duplicates if a unique index is added later
  update public.scenes set position = position + 10000 where project_id = p_project;
  for k in 1 .. coalesce(array_length(p_ids, 1), 0) loop
    update public.scenes set position = k - 1 where id = p_ids[k] and project_id = p_project;
  end loop;
end $$;

-- ───────────────────────────── admin ─────────────────────────────
create or replace function public.admin_adjust_credits(p_workspace uuid, p_amount_micros bigint, p_note text, p_idempotency_key text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.credit_transactions (workspace_id, kind, amount_micros, idempotency_key, note, created_by)
  values (p_workspace, case when p_amount_micros >= 0 then 'grant'::public.credit_kind else 'adjust'::public.credit_kind end,
          p_amount_micros, p_idempotency_key, p_note, auth.uid())
  on conflict (idempotency_key) do nothing;
  insert into public.audit_logs (workspace_id, actor_id, action, metadata)
  values (p_workspace, auth.uid(), 'credits.adjusted', jsonb_build_object('amount_micros', p_amount_micros, 'note', p_note));
end $$;

-- ───────────────────────────── grants ─────────────────────────────
revoke all on function public.claim_generation_jobs(text, int, int) from public;
revoke all on function public.claim_render_job(text, int) from public;
revoke all on function public.complete_generation_job(uuid, uuid, bigint) from public;
revoke all on function public.fail_generation_job(uuid, public.job_status, text, text) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.claim_generation_jobs(text, int, int) from anon, authenticated;
    revoke all on function public.claim_render_job(text, int) from anon, authenticated;
    revoke all on function public.complete_generation_job(uuid, uuid, bigint) from anon, authenticated;
    revoke all on function public.fail_generation_job(uuid, public.job_status, text, text) from anon, authenticated;
    revoke all on function public.admin_adjust_credits(uuid, bigint, text, text) from anon;
    revoke all on function public.enqueue_generation(uuid, text, bigint, jsonb, text, text, text, int) from anon;
    revoke all on function public.enqueue_render(uuid, jsonb, jsonb, text) from anon;
  end if;
end $$;

-- ───────────────────────────── storage ─────────────────────────────
-- Private bucket; object path = <workspace_id>/<...>. Size + MIME limits enforced by the bucket.
do $$ begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('media', 'media', false, 524288000,
            array['video/mp4','video/quicktime','video/webm','image/png','image/jpeg','image/webp','audio/mpeg','audio/wav','audio/x-wav','audio/mp4','audio/aac'])
    on conflict (id) do nothing;

    execute $p$create policy media_obj_read on storage.objects for select to authenticated
      using (bucket_id = 'media' and public.is_workspace_member(((storage.foldername(name))[1])::uuid))$p$;
    execute $p$create policy media_obj_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'media' and public.is_workspace_member(((storage.foldername(name))[1])::uuid, 'editor'))$p$;
    execute $p$create policy media_obj_delete on storage.objects for delete to authenticated
      using (bucket_id = 'media' and public.is_workspace_member(((storage.foldername(name))[1])::uuid, 'editor'))$p$;
  end if;
end $$;
