create table if not exists policies (
  id            uuid primary key default gen_random_uuid(),
  source        text not null,
  external_id   text not null,
  title         text not null,

  summary          text,
  eligibility_text text,
  criteria_text    text,
  support_text     text,
  income_text      text,
  etc_text         text,

  apply_method_text text,
  document_text     text,
  screening_text    text,

  is_nationwide  boolean not null default false,
  region_sidos   text[]  not null default '{}',
  region_sigungu text,
  region_codes   text[]  not null default '{}',

  categories    text[] not null default '{}',
  audiences     text[] not null default '{}',
  raw_category  text,

  age_min       int,
  age_max       int,
  eligibility_codes jsonb not null default '{}'::jsonb,

  org_name       text,
  org_type       text,
  keywords       text,
  apply_period   text,
  biz_period_etc text,
  source_url     text,

  raw           jsonb not null,
  source_registered_at timestamptz,
  source_updated_at    timestamptz,
  fetched_at    timestamptz not null default now(),

  unique (source, external_id)
);

create index if not exists policies_source_registered_at_idx
  on policies (source_registered_at desc);

alter table policies add column if not exists created_at timestamptz not null default now();

alter table policies add column if not exists notify_checked_at timestamptz default now();
alter table policies alter column notify_checked_at drop default;

create index if not exists policies_notify_pending_idx
  on policies (created_at) where notify_checked_at is null;

drop index if exists policies_created_at_idx;

alter table policies add column if not exists apply_end date;

-- null while open. 'ended': the source says it is closed. 'delisted': the source no longer lists it.
alter table policies add column if not exists closed_reason text
  check (closed_reason in ('ended', 'delisted'));

create table if not exists profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  birth_year      int,
  gender          text,
  region_sido     text,
  region_sigungu  text,
  income_bracket  text,
  situations      text[] not null default '{}',
  household       text[] not null default '{}',
  business_status text,
  interests       text[] not null default '{job,housing}',
  updated_at      timestamptz not null default now()
);

alter table profiles add column if not exists nickname text;

alter table profiles add column if not exists privacy_agreed_at timestamptz;
alter table profiles add column if not exists sensitive_agreed_at timestamptz;

alter table profiles add column if not exists telegram_chat_id text;
alter table profiles add column if not exists telegram_notify_min_score int;

do $$ begin
  alter table profiles add constraint profiles_telegram_notify_min_score_check
    check (telegram_notify_min_score is null or telegram_notify_min_score between 1 and 5);
exception when duplicate_object then null;
end $$;

create unique index if not exists profiles_telegram_chat_id_idx
  on profiles (telegram_chat_id) where telegram_chat_id is not null;

create table if not exists verdicts (
  id                uuid primary key default gen_random_uuid(),
  policy_id         uuid not null references policies (id) on delete cascade,
  profile_signature text not null,
  verdict           text not null,
  decided_by        text not null,
  reason            text,
  quote             text,
  quote_verified    boolean not null default false,
  blockers          text[] not null default '{}',
  checks            text[] not null default '{}',
  created_at        timestamptz not null default now(),

  unique (policy_id, profile_signature)
);

create index if not exists verdicts_signature_policy_idx
  on verdicts (profile_signature, policy_id);

-- Verdicts are shared by everyone with the same conditions, so they must not say who asked first.
alter table verdicts drop column if exists requested_by;

-- A verdict answers for the policy as it was read, so an edit to anything it read drops it.
-- The columns are the ones used by sourceSections() in prompt.ts and by checkGate() in gate.ts.
create or replace function drop_stale_verdicts()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  delete from verdicts where policy_id = new.id;
  return null;
end;
$$;

create or replace trigger policies_drop_stale_verdicts
  after update on policies
  for each row
  when (
    (old.title, old.summary, old.org_name, old.eligibility_text, old.criteria_text, old.support_text,
     old.income_text, old.etc_text, old.apply_period, old.biz_period_etc,
     old.age_min, old.age_max, old.is_nationwide, old.region_sidos, old.region_sigungu,
     old.audiences, old.eligibility_codes)
    is distinct from
    (new.title, new.summary, new.org_name, new.eligibility_text, new.criteria_text, new.support_text,
     new.income_text, new.etc_text, new.apply_period, new.biz_period_etc,
     new.age_min, new.age_max, new.is_nationwide, new.region_sidos, new.region_sigungu,
     new.audiences, new.eligibility_codes)
  )
  execute function drop_stale_verdicts();

create table if not exists scraps (
  user_id    uuid not null references auth.users (id) on delete cascade,
  policy_id  uuid not null references policies (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, policy_id)
);

create table if not exists sync_runs (
  id             uuid primary key default gen_random_uuid(),
  source         text not null,
  started_at     timestamptz not null default now(),
  finished_at    timestamptz,
  last_page      int,
  fetched_count  int not null default 0,
  upserted_count int not null default 0,
  error          text
);

create index if not exists sync_runs_source_started_at_idx
  on sync_runs (source, started_at desc);

create table if not exists verdict_runs (
  id                uuid primary key default gen_random_uuid(),
  requested_by      uuid references auth.users (id) on delete set null,
  was_anonymous     boolean not null default true,
  profile_signature text,

  requested         int not null default 0,
  cached            int not null default 0,
  gate_blocked      int not null default 0,
  ai_called         int not null default 0,
  ai_failed         int not null default 0,

  prompt_tokens     int not null default 0,
  output_tokens     int not null default 0,

  cache_error       boolean not null default false,
  save_error        boolean not null default false,
  duration_ms       int not null default 0,
  created_at        timestamptz not null default now()
);

create index if not exists verdict_runs_user_created_at_idx
  on verdict_runs (requested_by, created_at desc);

create index if not exists verdict_runs_created_at_idx
  on verdict_runs (created_at desc);

create table if not exists telegram_link_tokens (
  token      text primary key,
  profile_id uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null,
  used_at    timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists telegram_link_tokens_profile_id_idx
  on telegram_link_tokens (profile_id);

create table if not exists telegram_notified (
  policy_id  uuid not null references policies (id) on delete cascade,
  profile_id uuid not null references auth.users (id) on delete cascade,
  sent_at    timestamptz not null default now(),
  primary key (policy_id, profile_id)
);

create table if not exists notify_runs (
  id             uuid primary key default gen_random_uuid(),
  started_at     timestamptz not null default now(),
  finished_at    timestamptz,
  policies_found int not null default 0,
  checked        int not null default 0,
  recipients     int not null default 0,
  ai_called      int not null default 0,
  ai_failed      int not null default 0,
  sent           int not null default 0,
  send_failed    int not null default 0,
  prompt_tokens  int not null default 0,
  output_tokens  int not null default 0,
  error          text
);

alter table notify_runs add column if not exists checked int not null default 0;
alter table notify_runs drop column if exists cursor_before;
alter table notify_runs drop column if exists cursor_after;

create index if not exists notify_runs_started_at_idx
  on notify_runs (started_at desc);

create table if not exists ai_quota (
  key  text not null,
  day  date not null,
  used int  not null default 0,
  primary key (key, day)
);

create table if not exists admin_alerts (
  key text not null,
  day date not null,
  primary key (key, day)
);

create table if not exists app_settings (
  id            boolean primary key default true check (id),
  require_login boolean not null default false,
  ai_enabled    boolean not null default true
);

insert into app_settings (id, require_login)
values (true, false)
on conflict (id) do nothing;

alter table app_settings add column if not exists ai_enabled boolean not null default true;

alter table policies      enable row level security;
alter table profiles      enable row level security;
alter table verdicts      enable row level security;
alter table scraps        enable row level security;
alter table sync_runs     enable row level security;
alter table app_settings  enable row level security;
alter table verdict_runs  enable row level security;
alter table telegram_link_tokens enable row level security;
alter table telegram_notified    enable row level security;
alter table notify_runs          enable row level security;
alter table ai_quota             enable row level security;
alter table admin_alerts         enable row level security;

-- New Supabase projects grant nothing on new tables, so say it here. The policies below decide which rows.
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant select on policies, sync_runs to anon, authenticated;
grant select on profiles to authenticated;
grant select, insert, update, delete on scraps to authenticated;

drop policy if exists policies_read_all on policies;
create policy policies_read_all on policies
  for select to anon, authenticated using (true);

drop policy if exists sync_runs_read_all on sync_runs;
create policy sync_runs_read_all on sync_runs
  for select to anon, authenticated using (true);

drop policy if exists profiles_own on profiles;
drop policy if exists profiles_select_own on profiles;
create policy profiles_select_own on profiles
  for select to authenticated using (auth.uid() = id);

revoke insert, update, delete on profiles from anon, authenticated;

drop policy if exists verdicts_own on verdicts;

drop policy if exists scraps_own on scraps;
create policy scraps_own on scraps
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create or replace function admin_user_counts()
returns table (
  total              bigint,
  anon               bigint,
  identified         bigint,
  anon_profiled      bigint,
  identified_profiled bigint
)
language sql
security definer
set search_path = public, auth
as $$
  select
    count(*),
    count(*) filter (where u.is_anonymous),
    count(*) filter (where not u.is_anonymous),
    count(*) filter (where u.is_anonymous and p.id is not null),
    count(*) filter (where not u.is_anonymous and p.id is not null)
  from auth.users u
  left join public.profiles p on p.id = u.id;
$$;

revoke execute on function admin_user_counts() from public, anon, authenticated;
grant execute on function admin_user_counts() to service_role;

create or replace function admin_usage_stats()
returns table (
  span          text,
  runs          bigint,
  requested     bigint,
  cached        bigint,
  gate_blocked  bigint,
  ai_called     bigint,
  ai_failed     bigint,
  prompt_tokens bigint,
  output_tokens bigint,
  cache_errors  bigint,
  save_errors   bigint,
  p50_ms        int,
  p95_ms        int
)
language sql
security definer
set search_path = public
as $$
  with spans as (
    select 'all'::text as span, '-infinity'::timestamptz as since
    union all select 'week', now() - interval '7 days'
    union all select 'today', date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'
  )
  select
    s.span,
    count(r.id),
    coalesce(sum(r.requested), 0),
    coalesce(sum(r.cached), 0),
    coalesce(sum(r.gate_blocked), 0),
    coalesce(sum(r.ai_called), 0),
    coalesce(sum(r.ai_failed), 0),
    coalesce(sum(r.prompt_tokens), 0),
    coalesce(sum(r.output_tokens), 0),
    count(r.id) filter (where r.cache_error),
    count(r.id) filter (where r.save_error),
    coalesce(percentile_disc(0.5) within group (order by r.duration_ms), 0)::int,
    coalesce(percentile_disc(0.95) within group (order by r.duration_ms), 0)::int
  from spans s
  left join verdict_runs r on r.created_at >= s.since
  group by s.span;
$$;

revoke execute on function admin_usage_stats() from public, anon, authenticated;
grant execute on function admin_usage_stats() to service_role;

create or replace function admin_top_callers(limit_n int default 10)
returns table (
  email_masked  text,
  runs          bigint,
  ai_called     bigint,
  cached        bigint,
  total_tokens  bigint,
  last_at       timestamptz
)
language sql
security definer
set search_path = public, auth
as $$
  select
    regexp_replace(u.email, '^(.).*@', '\1***@') as email_masked,
    count(r.id),
    coalesce(sum(r.ai_called), 0),
    coalesce(sum(r.cached), 0),
    coalesce(sum(r.prompt_tokens + r.output_tokens), 0),
    max(r.created_at)
  from verdict_runs r
  join auth.users u on u.id = r.requested_by
  where not r.was_anonymous and u.email is not null
  group by u.email
  order by coalesce(sum(r.ai_called), 0) desc, count(r.id) desc
  limit greatest(1, least(limit_n, 50));
$$;

revoke execute on function admin_top_callers(int) from public, anon, authenticated;
grant execute on function admin_top_callers(int) to service_role;

create or replace function reserve_ai_calls(p_user text, p_want int, p_user_limit int, p_global_limit int)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  today   date := (now() at time zone 'Asia/Seoul')::date;
  taken   int;
  granted int;
begin
  if p_want <= 0 then
    return 0;
  end if;

  insert into ai_quota (key, day) values ('global', today) on conflict do nothing;
  select used into taken from ai_quota where key = 'global' and day = today for update;
  granted := least(p_want, greatest(0, p_global_limit - taken));

  if p_user is not null then
    insert into ai_quota (key, day) values (p_user, today) on conflict do nothing;
    select used into taken from ai_quota where key = p_user and day = today for update;
    granted := least(granted, greatest(0, p_user_limit - taken));
    update ai_quota set used = used + granted where key = p_user and day = today;
  end if;

  update ai_quota set used = used + granted where key = 'global' and day = today;
  return granted;
end;
$$;

revoke execute on function reserve_ai_calls(text, int, int, int) from public, anon, authenticated;
grant execute on function reserve_ai_calls(text, int, int, int) to service_role;

-- Two statements in the order reserve_ai_calls() locks the rows, so the two cannot deadlock.
create or replace function refund_ai_calls(p_user text, p_count int)
returns void
language sql
security definer
set search_path = public
as $$
  update ai_quota set used = greatest(0, used - p_count)
  where key = 'global' and day = (now() at time zone 'Asia/Seoul')::date;
  update ai_quota set used = greatest(0, used - p_count)
  where key = p_user and day = (now() at time zone 'Asia/Seoul')::date;
$$;

revoke execute on function refund_ai_calls(text, int) from public, anon, authenticated;
grant execute on function refund_ai_calls(text, int) to service_role;

-- An anonymous user only exists to hold scraps: without any, an idle one has nothing to keep.
create or replace function delete_idle_anonymous_users(p_before timestamptz)
returns int
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  removed int;
begin
  delete from auth.users u
  where u.is_anonymous
    and u.created_at < p_before
    and not exists (select 1 from public.scraps s where s.user_id = u.id)
    and not exists (
      select 1 from auth.sessions s
      where s.user_id = u.id
        and greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'UTC') >= p_before
    );
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke execute on function delete_idle_anonymous_users(timestamptz) from public, anon, authenticated;
grant execute on function delete_idle_anonymous_users(timestamptz) to service_role;
