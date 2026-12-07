-- VERRANO initial schema
-- Money: integer micro-USD (1 USD = 1_000_000). Time: milliseconds unless suffixed.

create extension if not exists pgcrypto;

-- ───────────────────────────── enums ─────────────────────────────
create type public.workspace_role as enum ('owner', 'admin', 'editor', 'viewer');
create type public.job_status as enum ('draft','queued','preparing','generating','processing','rendering','completed','failed','cancelled');
create type public.generation_mode as enum ('text_to_video', 'image_to_video');
create type public.asset_kind as enum ('video', 'image', 'audio', 'logo', 'font', 'other');
create type public.asset_origin as enum ('upload', 'generated', 'render');
create type public.credit_kind as enum ('grant', 'reserve', 'release', 'charge', 'adjust');
create type public.variation_review as enum ('pending', 'approved', 'rejected');

-- ───────────────────────────── helpers ─────────────────────────────
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ───────────────────────────── tenancy ─────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  is_platform_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.workspace_role not null default 'editor',
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_members_user_idx on public.workspace_members(user_id);

-- security definer so RLS policies can call it without recursion
create or replace function public.is_workspace_member(p_workspace uuid, p_min_role public.workspace_role default 'viewer')
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace
      and m.user_id = auth.uid()
      and case p_min_role
            when 'viewer' then true
            when 'editor' then m.role in ('owner','admin','editor')
            when 'admin'  then m.role in ('owner','admin')
            when 'owner'  then m.role = 'owner'
          end
  );
$$;

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_platform_admin from public.profiles where id = auth.uid()), false);
$$;

-- ───────────────────────────── catalogue ─────────────────────────────
create table public.ai_providers (
  id text primary key,
  display_name text not null,
  enabled boolean not null default true,
  max_concurrency int not null default 4 check (max_concurrency > 0),
  docs_url text,
  verified_at date,
  created_at timestamptz not null default now()
);

create table public.ai_models (
  id text primary key,                              -- provider model id, e.g. fal-ai/veo3.1/fast
  provider_id text not null references public.ai_providers(id),
  display_name text not null,
  mode public.generation_mode not null,
  enabled boolean not null default true,
  -- pricing: { "per_second": { "<resolution|default>": { "silent": micros, "audio": micros } } }
  pricing jsonb not null,
  pricing_source text,
  pricing_verified_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- ───────────────────────────── brand kits ─────────────────────────────
create table public.brand_kits (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  primary_logo_asset_id uuid,
  secondary_logo_asset_id uuid,
  icon_asset_id uuid,
  primary_colors text[] not null default '{}',
  secondary_colors text[] not null default '{}',
  font_heading text,
  font_body text,
  tone_of_voice text,
  guidelines text,
  website text,
  contact_details text,
  tagline text,
  default_cta text,
  watermark jsonb not null default '{"enabled":false,"position":"bottom-right","opacity":0.8}',
  intro jsonb,
  outro jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index brand_kits_workspace_idx on public.brand_kits(workspace_id);

-- ───────────────────────────── media ─────────────────────────────
create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid,
  kind public.asset_kind not null,
  origin public.asset_origin not null,
  storage_path text not null unique,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  width int,
  height int,
  duration_ms int,
  fps numeric(6,3),
  has_audio boolean,
  original_filename text,
  rights_confirmed boolean not null default false,
  generation_metadata jsonb,                         -- provider, model, prompt, settings
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index media_assets_workspace_idx on public.media_assets(workspace_id, created_at desc);
create index media_assets_project_idx on public.media_assets(project_id);

alter table public.brand_kits
  add constraint brand_kits_primary_logo_fk foreign key (primary_logo_asset_id) references public.media_assets(id) on delete set null,
  add constraint brand_kits_secondary_logo_fk foreign key (secondary_logo_asset_id) references public.media_assets(id) on delete set null,
  add constraint brand_kits_icon_fk foreign key (icon_asset_id) references public.media_assets(id) on delete set null;

-- ───────────────────────────── templates ─────────────────────────────
create table public.templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade, -- null = system template
  slug text not null,
  name text not null,
  category text not null,
  description text not null default '',
  duration_s int not null check (duration_s between 1 and 60),
  aspect_ratio text not null,
  structure jsonb not null,                          -- scenes skeleton
  created_at timestamptz not null default now(),
  unique (workspace_id, slug)
);

-- ───────────────────────────── projects ─────────────────────────────
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  brief text not null default '',
  target_duration_s int not null default 30 check (target_duration_s between 1 and 60),
  aspect_ratio text not null default '16:9' check (aspect_ratio in ('16:9','9:16','1:1','4:5','21:9')),
  quality_tier text not null default 'balanced' check (quality_tier in ('economy','balanced','professional','cinematic','custom')),
  default_model_id text references public.ai_models(id),
  brand_kit_id uuid references public.brand_kits(id) on delete set null,
  template_id uuid references public.templates(id) on delete set null,
  plan jsonb,                                        -- current approved/working production plan
  plan_status text not null default 'none' check (plan_status in ('none','draft','approved')),
  visual_bible jsonb not null default '{}',
  spend_limit_micros bigint check (spend_limit_micros is null or spend_limit_micros >= 0),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index projects_workspace_idx on public.projects(workspace_id, updated_at desc);

alter table public.media_assets
  add constraint media_assets_project_fk foreign key (project_id) references public.projects(id) on delete set null;

create table public.project_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  version int not null,
  label text not null,
  snapshot jsonb not null,                           -- plan + scenes + timeline
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (project_id, version)
);

-- ───────────────────────────── scenes ─────────────────────────────
create table public.scenes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  position int not null check (position >= 0),
  title text not null default '',
  duration_ms int not null check (duration_ms between 500 and 60000),
  mode public.generation_mode not null default 'text_to_video',
  visual_description text not null default '',
  prompt text not null default '',
  negative_prompt text not null default '',
  camera jsonb not null default '{}',                -- movement, lens, shot
  lighting text,
  style text,
  voiceover text,
  on_screen_text text,
  transition text not null default 'cut',
  model_id text references public.ai_models(id),
  first_frame_asset_id uuid references public.media_assets(id) on delete set null,
  last_frame_asset_id uuid references public.media_assets(id) on delete set null,
  reference_asset_ids uuid[] not null default '{}',
  selected_variation_id uuid,
  locked_elements text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index scenes_project_idx on public.scenes(project_id, position);

create table public.scene_variations (
  id uuid primary key default gen_random_uuid(),
  scene_id uuid not null references public.scenes(id) on delete cascade,
  asset_id uuid references public.media_assets(id) on delete set null,
  model_id text not null references public.ai_models(id),
  prompt text not null,
  negative_prompt text not null default '',
  settings jsonb not null,                           -- full provider input, minus signed URLs
  review public.variation_review not null default 'pending',
  created_at timestamptz not null default now()
);
create index scene_variations_scene_idx on public.scene_variations(scene_id, created_at desc);

alter table public.scenes
  add constraint scenes_selected_variation_fk foreign key (selected_variation_id) references public.scene_variations(id) on delete set null;

-- ───────────────────────────── jobs ─────────────────────────────
create table public.generation_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  scene_id uuid not null references public.scenes(id) on delete cascade,
  variation_id uuid not null unique references public.scene_variations(id) on delete cascade,
  provider_id text not null references public.ai_providers(id),
  model_id text not null references public.ai_models(id),
  status public.job_status not null default 'queued',
  stage text,
  provider_request_id text,
  provider_status text,
  queue_position int,
  request_payload jsonb not null,
  idempotency_key text not null unique,
  estimated_cost_micros bigint not null check (estimated_cost_micros >= 0),
  actual_cost_micros bigint,
  attempts int not null default 0,
  max_attempts int not null default 5,
  next_poll_at timestamptz not null default now(),
  locked_by text,
  locked_until timestamptz,
  submit_started_at timestamptz,
  submitted_at timestamptz,
  completed_at timestamptz,
  timeout_at timestamptz,
  error_code text,
  error_message text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index generation_jobs_claim_idx on public.generation_jobs(next_poll_at) where status in ('queued','preparing','generating','processing');
create index generation_jobs_project_idx on public.generation_jobs(project_id, created_at desc);
create unique index generation_jobs_provider_req_idx on public.generation_jobs(provider_id, provider_request_id) where provider_request_id is not null;

create table public.render_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  status public.job_status not null default 'queued',
  stage text,
  settings jsonb not null,
  timeline_snapshot jsonb not null,
  idempotency_key text not null unique,
  estimated_cost_micros bigint not null default 0,
  attempts int not null default 0,
  max_attempts int not null default 3,
  next_run_at timestamptz not null default now(),
  locked_by text,
  locked_until timestamptz,
  error_message text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
create index render_jobs_claim_idx on public.render_jobs(next_run_at) where status in ('queued','rendering');
create index render_jobs_project_idx on public.render_jobs(project_id, created_at desc);

create table public.exports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  render_job_id uuid not null unique references public.render_jobs(id) on delete cascade,
  asset_id uuid not null references public.media_assets(id) on delete cascade,
  format text not null,
  width int not null,
  height int not null,
  fps numeric(6,3) not null,
  duration_ms int not null,
  validation jsonb not null,
  created_at timestamptz not null default now()
);
create index exports_project_idx on public.exports(project_id, created_at desc);

-- ───────────────────────────── timeline ─────────────────────────────
create table public.timeline_tracks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  kind text not null check (kind in ('video','image','voiceover','music','sfx','text','captions','logo','graphics','overlay')),
  name text not null,
  position int not null,
  muted boolean not null default false,
  locked boolean not null default false,
  volume numeric(4,3) not null default 1 check (volume between 0 and 2),
  unique (project_id, position)
);

create table public.timeline_clips (
  id uuid primary key default gen_random_uuid(),
  track_id uuid not null references public.timeline_tracks(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  asset_id uuid references public.media_assets(id) on delete set null,
  scene_id uuid references public.scenes(id) on delete set null,
  start_ms int not null check (start_ms >= 0 and start_ms <= 60000),
  duration_ms int not null check (duration_ms > 0 and duration_ms <= 60000),
  in_ms int not null default 0 check (in_ms >= 0),
  props jsonb not null default '{}',                 -- speed, opacity, fades, transform, text, keyframes
  created_at timestamptz not null default now()
);
create index timeline_clips_track_idx on public.timeline_clips(track_id, start_ms);
create index timeline_clips_project_idx on public.timeline_clips(project_id);

create table public.captions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  language text not null default 'en',
  start_ms int not null,
  end_ms int not null check (end_ms > start_ms),
  text text not null,
  created_at timestamptz not null default now()
);
create index captions_project_idx on public.captions(project_id, start_ms);

create table public.audio_assets (
  asset_id uuid primary key references public.media_assets(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  category text not null check (category in ('voiceover','music','sfx','ambient')),
  license text not null,                             -- licence / source attestation
  consent_reference text,                            -- required for cloned voices
  created_at timestamptz not null default now()
);

create table public.reference_images (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  asset_id uuid not null references public.media_assets(id) on delete cascade,
  role text not null check (role in ('before','after','material','colour','texture','logo','character','product','environment','other')),
  notes text,
  locked boolean not null default false,
  created_at timestamptz not null default now()
);
create index reference_images_project_idx on public.reference_images(project_id);

-- ───────────────────────────── money ─────────────────────────────
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  provider text not null default 'stripe',
  external_id text unique,
  plan text not null,
  status text not null,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.credit_transactions (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  kind public.credit_kind not null,
  amount_micros bigint not null,                     -- signed: grants/releases positive, reserves/charges negative
  idempotency_key text not null unique,
  generation_job_id uuid references public.generation_jobs(id) on delete set null,
  render_job_id uuid references public.render_jobs(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((kind in ('grant','release') and amount_micros >= 0) or (kind in ('reserve','charge') and amount_micros <= 0) or kind = 'adjust')
);
create index credit_transactions_workspace_idx on public.credit_transactions(workspace_id, created_at desc);

create table public.usage_logs (
  id bigint generated always as identity primary key,
  workspace_id uuid references public.workspaces(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  service text not null,                             -- anthropic, fal, ffmpeg
  operation text not null,
  quantity numeric not null default 0,
  unit text not null,
  cost_micros bigint not null default 0,
  metadata jsonb,
  created_at timestamptz not null default now()
);
create index usage_logs_workspace_idx on public.usage_logs(workspace_id, created_at desc);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  workspace_id uuid references public.workspaces(id) on delete set null,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_type text,
  target_id text,
  metadata jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_workspace_idx on public.audit_logs(workspace_id, created_at desc);

create table public.webhook_events (
  provider_id text not null,
  request_id text not null,
  received_at timestamptz not null default now(),
  payload_status text,
  primary key (provider_id, request_id)
);

-- ───────────────────────────── updated_at triggers ─────────────────────────────
create trigger t_profiles_u before update on public.profiles for each row execute function public.touch_updated_at();
create trigger t_workspaces_u before update on public.workspaces for each row execute function public.touch_updated_at();
create trigger t_brand_kits_u before update on public.brand_kits for each row execute function public.touch_updated_at();
create trigger t_projects_u before update on public.projects for each row execute function public.touch_updated_at();
create trigger t_scenes_u before update on public.scenes for each row execute function public.touch_updated_at();
create trigger t_gen_jobs_u before update on public.generation_jobs for each row execute function public.touch_updated_at();
create trigger t_render_jobs_u before update on public.render_jobs for each row execute function public.touch_updated_at();
create trigger t_ai_models_u before update on public.ai_models for each row execute function public.touch_updated_at();

-- ───────────────────────────── views ─────────────────────────────
create or replace view public.workspace_balances with (security_invoker = true) as
  select w.id as workspace_id,
         coalesce(sum(c.amount_micros), 0)::bigint as balance_micros,
         coalesce(-sum(c.amount_micros) filter (where c.kind = 'charge'), 0)::bigint as spent_micros,
         coalesce(-sum(c.amount_micros) filter (where c.kind in ('reserve')), 0)::bigint
           - coalesce(sum(c.amount_micros) filter (where c.kind = 'release'), 0)::bigint as reserved_micros
  from public.workspaces w
  left join public.credit_transactions c on c.workspace_id = w.id
  group by w.id;

-- project spend = charges + open reservations
-- security invoker: RLS on credit_transactions limits callers to their own workspaces
create or replace function public.project_committed_micros(p_project uuid) returns bigint
language sql stable security invoker set search_path = public as $$
  select coalesce(-sum(amount_micros), 0)::bigint
  from public.credit_transactions
  where project_id = p_project and kind in ('reserve','release','charge');
$$;
