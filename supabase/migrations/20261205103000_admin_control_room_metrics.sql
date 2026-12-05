-- Accurate Admin Control Room metrics, UTC daily snapshots and owner-only diagnostics.
-- Additive only: existing student content and authentication records are never modified.
begin;

create table if not exists public.neis_admin_daily_metrics (
  snapshot_date date primary key,
  recorded_at timestamptz not null default now(),
  total_users bigint not null default 0 check (total_users >= 0),
  total_profiles bigint not null default 0 check (total_profiles >= 0),
  new_users bigint not null default 0 check (new_users >= 0),
  total_posts bigint not null default 0 check (total_posts >= 0),
  total_circles bigint not null default 0 check (total_circles >= 0),
  total_messages bigint not null default 0 check (total_messages >= 0),
  total_articles bigint not null default 0 check (total_articles >= 0),
  pending_gallery bigint not null default 0 check (pending_gallery >= 0),
  pending_reports bigint not null default 0 check (pending_reports >= 0),
  database_bytes bigint not null default 0 check (database_bytes >= 0),
  storage_bytes bigint not null default 0 check (storage_bytes >= 0),
  storage_unmeasured_objects bigint not null default 0 check (storage_unmeasured_objects >= 0),
  per_table_counts jsonb not null default '{}'::jsonb
    check (jsonb_typeof(per_table_counts) = 'object')
);

create index if not exists neis_admin_daily_metrics_recorded_idx
  on public.neis_admin_daily_metrics(recorded_at desc);

alter table public.neis_admin_daily_metrics enable row level security;
alter table public.neis_admin_daily_metrics force row level security;
revoke all on public.neis_admin_daily_metrics from public, anon, authenticated;

-- Called by the database scheduler as postgres, or from an authenticated admin RPC.
-- Direct authenticated table access is never granted.
create or replace function public.neis_record_admin_daily_metrics(p_include_technical boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog, public, auth, storage
as $snapshot$
declare
  day_utc date := (now() at time zone 'UTC')::date;
  day_start timestamptz := ((now() at time zone 'UTC')::date)::timestamp at time zone 'UTC';
  day_end timestamptz := ((((now() at time zone 'UTC')::date + 1)::timestamp) at time zone 'UTC');
  v_users bigint;
  v_profiles bigint;
  v_new_users bigint;
  v_posts bigint;
  v_circles bigint;
  v_messages bigint;
  v_articles bigint;
  v_pending_gallery bigint;
  v_pending_reports bigint;
  v_database_bytes bigint := 0;
  v_storage_bytes bigint := 0;
  v_storage_unmeasured bigint := 0;
  v_table_counts jsonb := '{}'::jsonb;
  t record;
  v_count bigint;
  existing_row public.neis_admin_daily_metrics%rowtype;
begin
  if auth.uid() is not null then
    if auth.role() <> 'authenticated' or not public.is_admin() then
      raise exception 'administrator_required' using errcode = '42501';
    end if;
    if coalesce(p_include_technical,false) and not public.neis_admin_is_owner() then
      raise exception 'main_admin_only' using errcode = '42501';
    end if;
  elsif session_user <> 'postgres' or p_include_technical is not true then
    raise exception 'host_maintenance_required' using errcode = '42501';
  end if;

  select count(*) into v_users
    from auth.users u where u.deleted_at is null;
  select count(*) into v_profiles from public.profiles;
  select count(*) into v_new_users
    from auth.users u
    where u.deleted_at is null and u.created_at >= day_start and u.created_at < day_end;
  select count(*) into v_posts from public.posts;
  select count(*) into v_circles from public.circles;
  select
    (select count(*) from public.messages) +
    (select count(*) from public.circle_messages)
    into v_messages;
  select count(*) into v_articles from public.articles;
  select count(*) into v_pending_gallery
    from public.gallery_items g where coalesce(g.approved,false)=false;
  select count(*) into v_pending_reports
    from public.reports r
    where lower(coalesce(r.status::text,'')) not in ('resolved','dismissed','closed');

  if p_include_technical then
    select pg_database_size(current_database())::bigint into v_database_bytes;
    select
      coalesce(sum(
        case when coalesce(o.metadata->>'size','') ~ '^[0-9]{1,18}$'
          then (o.metadata->>'size')::bigint else 0 end
      ),0)::bigint,
      count(*) filter (
        where not (coalesce(o.metadata->>'size','') ~ '^[0-9]{1,18}$')
      )::bigint
    into v_storage_bytes,v_storage_unmeasured
    from storage.objects o;

    -- Exact COUNT(*) for each top-level base/partitioned table. Partition
    -- children are excluded because counting their parent includes their rows.
    for t in
      select n.nspname,c.relname,c.oid
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid=c.relnamespace
      where c.relkind in ('r','p')
        and n.nspname in ('public','auth','storage')
        and not exists(select 1 from pg_catalog.pg_inherits i where i.inhrelid=c.oid)
      order by n.nspname,c.relname
    loop
      execute format('select count(*)::bigint from %I.%I',t.nspname,t.relname)
        into v_count;
      v_table_counts:=v_table_counts||jsonb_build_object(t.nspname||'.'||t.relname,v_count);
    end loop;
  else
    -- Preserve the last owner/host technical sample; standard admins never
    -- trigger full-schema COUNT(*) scans or receive infrastructure diagnostics.
    select * into existing_row
    from public.neis_admin_daily_metrics
    where snapshot_date=day_utc;
    if found then
      v_database_bytes:=existing_row.database_bytes;
      v_storage_bytes:=existing_row.storage_bytes;
      v_storage_unmeasured:=existing_row.storage_unmeasured_objects;
      v_table_counts:=existing_row.per_table_counts;
    end if;
  end if;

  insert into public.neis_admin_daily_metrics(
    snapshot_date,recorded_at,total_users,total_profiles,new_users,total_posts,
    total_circles,total_messages,total_articles,pending_gallery,pending_reports,
    database_bytes,storage_bytes,storage_unmeasured_objects,per_table_counts
  ) values (
    day_utc,now(),v_users,v_profiles,v_new_users,v_posts,v_circles,v_messages,
    v_articles,v_pending_gallery,v_pending_reports,v_database_bytes,v_storage_bytes,
    v_storage_unmeasured,v_table_counts
  )
  on conflict(snapshot_date) do update set
    recorded_at=excluded.recorded_at,
    total_users=excluded.total_users,
    total_profiles=excluded.total_profiles,
    new_users=excluded.new_users,
    total_posts=excluded.total_posts,
    total_circles=excluded.total_circles,
    total_messages=excluded.total_messages,
    total_articles=excluded.total_articles,
    pending_gallery=excluded.pending_gallery,
    pending_reports=excluded.pending_reports,
    database_bytes=excluded.database_bytes,
    storage_bytes=excluded.storage_bytes,
    storage_unmeasured_objects=excluded.storage_unmeasured_objects,
    per_table_counts=excluded.per_table_counts;

  return jsonb_build_object(
    'snapshot_date',day_utc,
    'recorded_at',now(),
    'total_users',v_users,
    'total_profiles',v_profiles,
    'new_users',v_new_users,
    'total_posts',v_posts,
    'total_circles',v_circles,
    'total_messages',v_messages,
    'total_articles',v_articles,
    'pending_gallery',v_pending_gallery,
    'pending_reports',v_pending_reports
  ) || case when p_include_technical then jsonb_build_object(
    'database_bytes',v_database_bytes,
    'storage_bytes',v_storage_bytes,
    'storage_unmeasured_objects',v_storage_unmeasured,
    'per_table_counts',v_table_counts
  ) else '{}'::jsonb end;
end;
$snapshot$;

revoke all on function public.neis_record_admin_daily_metrics(boolean) from public,anon,authenticated;
grant execute on function public.neis_record_admin_daily_metrics(boolean) to postgres;

create or replace function public.main_admin_control_room_metrics()
returns jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog, public, auth
as $metrics$
declare
  today_row public.neis_admin_daily_metrics%rowtype;
  history jsonb;
  technical jsonb := '{}'::jsonb;
begin
  if auth.uid() is null or auth.role()<>'authenticated' or not public.is_admin() then
    raise exception 'administrator_required' using errcode='42501';
  end if;

  -- Admin-visit fallback: today's row is always refreshed from live database counts.
  perform public.neis_record_admin_daily_metrics(false);

  select * into today_row
  from public.neis_admin_daily_metrics
  where snapshot_date=(now() at time zone 'UTC')::date;

  select coalesce(jsonb_agg(jsonb_build_object(
    'date',h.snapshot_date,
    'recorded_at',h.recorded_at,
    'total_users',h.total_users,
    'total_profiles',h.total_profiles,
    'new_users',h.new_users,
    'total_posts',h.total_posts,
    'total_circles',h.total_circles,
    'total_messages',h.total_messages,
    'total_articles',h.total_articles,
    'pending_gallery',h.pending_gallery,
    'pending_reports',h.pending_reports
  ) || case when public.neis_admin_is_owner() and h.database_bytes>0
                 and h.per_table_counts<>'{}'::jsonb then jsonb_build_object(
    'technical_ready',true,
    'database_bytes',h.database_bytes,'storage_bytes',h.storage_bytes,
    'storage_unmeasured_objects',h.storage_unmeasured_objects
  ) else jsonb_build_object('technical_ready',false) end order by h.snapshot_date),'[]'::jsonb)
  into history
  from (
    select * from public.neis_admin_daily_metrics
    where snapshot_date >= (now() at time zone 'UTC')::date - 89
    order by snapshot_date desc limit 90
  ) h;

  if public.neis_admin_is_owner() then
    technical := jsonb_build_object('technical_ready',
      today_row.database_bytes>0 and today_row.per_table_counts<>'{}'::jsonb);
    if today_row.database_bytes>0 and today_row.per_table_counts<>'{}'::jsonb then
      technical := technical || jsonb_build_object(
        'database_bytes',today_row.database_bytes,
        'storage_bytes',today_row.storage_bytes,
        'per_table_counts',today_row.per_table_counts
      );
    end if;
  end if;

  return jsonb_build_object(
    'today',jsonb_build_object(
      'date',today_row.snapshot_date,
      'recorded_at',today_row.recorded_at,
      'total_users',today_row.total_users,
      'total_profiles',today_row.total_profiles,
      'new_users',today_row.new_users,
      'total_posts',today_row.total_posts,
      'total_circles',today_row.total_circles,
      'total_messages',today_row.total_messages,
      'total_articles',today_row.total_articles,
      'pending_gallery',today_row.pending_gallery,
      'pending_reports',today_row.pending_reports
    ) || technical,
    'history',history,
    'timezone','UTC',
    'last_updated',today_row.recorded_at
  );
end;
$metrics$;

revoke all on function public.main_admin_control_room_metrics() from public,anon;
grant execute on function public.main_admin_control_room_metrics() to authenticated;

-- Upgrade existing Super-Admin-parity RPCs to owner-only wrappers. The original
-- implementations are retained privately for compatibility and are not executable
-- directly by browser roles. Main Admin remains the single owner of critical controls.
do $rename_owner_rpcs$
begin
  if to_regprocedure('public.main_admin_server_usage()') is not null
     and to_regprocedure('public.main_admin_server_usage_superadmin_legacy()') is null then
    alter function public.main_admin_server_usage() rename to main_admin_server_usage_superadmin_legacy;
  end if;
  if to_regprocedure('public.main_admin_database_storage()') is not null
     and to_regprocedure('public.main_admin_database_storage_superadmin_legacy()') is null then
    alter function public.main_admin_database_storage() rename to main_admin_database_storage_superadmin_legacy;
  end if;
  if to_regprocedure('public.main_admin_auth_overview()') is not null
     and to_regprocedure('public.main_admin_auth_overview_superadmin_legacy()') is null then
    alter function public.main_admin_auth_overview() rename to main_admin_auth_overview_superadmin_legacy;
  end if;
  if to_regprocedure('public.main_admin_auth_users(text,text,text,integer,integer,text,text)') is not null
     and to_regprocedure('public.main_admin_auth_users_superadmin_legacy(text,text,text,integer,integer,text,text)') is null then
    alter function public.main_admin_auth_users(text,text,text,integer,integer,text,text)
      rename to main_admin_auth_users_superadmin_legacy;
  end if;
  if to_regprocedure('public.main_admin_auth_user_detail(uuid)') is not null
     and to_regprocedure('public.main_admin_auth_user_detail_superadmin_legacy(uuid)') is null then
    alter function public.main_admin_auth_user_detail(uuid) rename to main_admin_auth_user_detail_superadmin_legacy;
  end if;
  if to_regprocedure('public.neis_admin_users(text)') is not null
     and to_regprocedure('public.neis_admin_users_superadmin_legacy(text)') is null then
    alter function public.neis_admin_users(text) rename to neis_admin_users_superadmin_legacy;
  end if;
  if to_regprocedure('public.neis_admin_set_regular_admin(uuid,boolean)') is not null
     and to_regprocedure('public.neis_admin_set_regular_admin_superadmin_legacy(uuid,boolean)') is null then
    alter function public.neis_admin_set_regular_admin(uuid,boolean)
      rename to neis_admin_set_regular_admin_superadmin_legacy;
  end if;
  if to_regprocedure('public.neis_admin_delete_account(uuid,text)') is not null
     and to_regprocedure('public.neis_admin_delete_account_superadmin_legacy(uuid,text)') is null then
    alter function public.neis_admin_delete_account(uuid,text) rename to neis_admin_delete_account_superadmin_legacy;
  end if;
end;
$rename_owner_rpcs$;

create or replace function public.main_admin_server_usage()
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,auth
as $owner$
begin
  if auth.uid() is null or auth.role()<>'authenticated' or not public.neis_admin_is_owner() then
    raise exception 'main_admin_only' using errcode='42501';
  end if;
  return public.main_admin_server_usage_superadmin_legacy();
end;
$owner$;

create or replace function public.main_admin_database_storage()
returns jsonb language plpgsql volatile security definer
set search_path=pg_catalog,public,auth
as $owner$
declare
  result jsonb;
  history jsonb;
  previous_bytes bigint;
  previous_day date;
  current_snapshot public.neis_admin_daily_metrics%rowtype;
begin
  if auth.uid() is null or auth.role()<>'authenticated' or not public.neis_admin_is_owner() then
    raise exception 'main_admin_only' using errcode='42501';
  end if;

  perform public.neis_record_admin_daily_metrics(true);
  select * into current_snapshot from public.neis_admin_daily_metrics
    where snapshot_date=(now() at time zone 'UTC')::date;

  select database_bytes,snapshot_date into previous_bytes,previous_day
    from public.neis_admin_daily_metrics
    where snapshot_date<(now() at time zone 'UTC')::date
    order by snapshot_date desc limit 1;

  result := public.main_admin_database_storage_superadmin_legacy();

  select coalesce(jsonb_agg(jsonb_build_object(
    'day',h.snapshot_date,'bytes',h.database_bytes,'at',h.recorded_at
  ) order by h.snapshot_date),'[]'::jsonb)
  into history
  from (
    select snapshot_date,database_bytes,recorded_at
    from public.neis_admin_daily_metrics
    where snapshot_date >= (now() at time zone 'UTC')::date - 89
    order by snapshot_date desc limit 90
  ) h;

  return result || jsonb_build_object(
    'database_bytes',current_snapshot.database_bytes,
    'storage_bytes',current_snapshot.storage_bytes,
    'storage_unmeasured_objects',current_snapshot.storage_unmeasured_objects,
    'per_table_counts',current_snapshot.per_table_counts,
    'history',history,
    'snapshot_date',current_snapshot.snapshot_date,
    'snapshot_recorded_at',current_snapshot.recorded_at,
    'previous_day',previous_day,
    'previous_bytes',previous_bytes,
    'daily_change_bytes',case when previous_bytes is null then null else current_snapshot.database_bytes-previous_bytes end
  );
end;
$owner$;

create or replace function public.main_admin_auth_overview()
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,auth
as $owner$
begin
  if auth.uid() is null or auth.role()<>'authenticated' or not public.neis_admin_is_owner() then
    raise exception 'main_admin_only' using errcode='42501';
  end if;
  return public.main_admin_auth_overview_superadmin_legacy();
end;
$owner$;

create or replace function public.main_admin_auth_users(
  p_search text,p_filter text,p_sort text,p_limit integer,p_offset integer,
  p_search_field text,p_provider text
) returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,auth
as $owner$
begin
  if auth.uid() is null or auth.role()<>'authenticated' or not public.neis_admin_is_owner() then
    raise exception 'main_admin_only' using errcode='42501';
  end if;
  return public.main_admin_auth_users_superadmin_legacy(
    p_search,p_filter,p_sort,p_limit,p_offset,p_search_field,p_provider
  );
end;
$owner$;

create or replace function public.main_admin_auth_user_detail(p_user_id uuid)
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,auth
as $owner$
begin
  if auth.uid() is null or auth.role()<>'authenticated' or not public.neis_admin_is_owner() then
    raise exception 'main_admin_only' using errcode='42501';
  end if;
  return public.main_admin_auth_user_detail_superadmin_legacy(p_user_id);
end;
$owner$;

create or replace function public.neis_admin_users(p_search text default '')
returns jsonb language plpgsql stable security definer
set search_path=pg_catalog,public,auth
as $owner$
begin
  if auth.uid() is null or auth.role()<>'authenticated' or not public.neis_admin_is_owner() then
    raise exception 'main_admin_only' using errcode='42501';
  end if;
  return public.neis_admin_users_superadmin_legacy(p_search);
end;
$owner$;

create or replace function public.neis_admin_set_regular_admin(p_user_id uuid,p_make_admin boolean)
returns boolean language plpgsql volatile security definer
set search_path=pg_catalog,public,auth
as $owner$
begin
  if auth.uid() is null or auth.role()<>'authenticated' or not public.neis_admin_is_owner() then
    raise exception 'main_admin_only' using errcode='42501';
  end if;
  return public.neis_admin_set_regular_admin_superadmin_legacy(p_user_id,p_make_admin);
end;
$owner$;

create or replace function public.neis_admin_delete_account(p_user_id uuid,p_confirmation text)
returns boolean language plpgsql volatile security definer
set search_path=pg_catalog,public,auth
as $owner$
begin
  if auth.uid() is null or auth.role()<>'authenticated' or not public.neis_admin_is_owner() then
    raise exception 'main_admin_only' using errcode='42501';
  end if;
  return public.neis_admin_delete_account_superadmin_legacy(p_user_id,p_confirmation);
end;
$owner$;

-- Legacy implementations have been retained for dependency safety but cannot be
-- called directly by browser/API roles.
revoke all on function public.main_admin_server_usage_superadmin_legacy() from public,anon,authenticated;
revoke all on function public.main_admin_database_storage_superadmin_legacy() from public,anon,authenticated;
revoke all on function public.main_admin_auth_overview_superadmin_legacy() from public,anon,authenticated;
revoke all on function public.main_admin_auth_users_superadmin_legacy(text,text,text,integer,integer,text,text) from public,anon,authenticated;
revoke all on function public.main_admin_auth_user_detail_superadmin_legacy(uuid) from public,anon,authenticated;
revoke all on function public.neis_admin_users_superadmin_legacy(text) from public,anon,authenticated;
revoke all on function public.neis_admin_set_regular_admin_superadmin_legacy(uuid,boolean) from public,anon,authenticated;
revoke all on function public.neis_admin_delete_account_superadmin_legacy(uuid,text) from public,anon,authenticated;

revoke all on function public.main_admin_server_usage() from public,anon,authenticated;
revoke all on function public.main_admin_database_storage() from public,anon,authenticated;
revoke all on function public.main_admin_auth_overview() from public,anon,authenticated;
revoke all on function public.main_admin_auth_users(text,text,text,integer,integer,text,text) from public,anon,authenticated;
revoke all on function public.main_admin_auth_user_detail(uuid) from public,anon,authenticated;
revoke all on function public.neis_admin_users(text) from public,anon,authenticated;
revoke all on function public.neis_admin_set_regular_admin(uuid,boolean) from public,anon,authenticated;
revoke all on function public.neis_admin_delete_account(uuid,text) from public,anon,authenticated;

grant execute on function public.main_admin_server_usage() to authenticated;
grant execute on function public.main_admin_database_storage() to authenticated;
grant execute on function public.main_admin_auth_overview() to authenticated;
grant execute on function public.main_admin_auth_users(text,text,text,integer,integer,text,text) to authenticated;
grant execute on function public.main_admin_auth_user_detail(uuid) to authenticated;
grant execute on function public.neis_admin_users(text) to authenticated;
grant execute on function public.neis_admin_set_regular_admin(uuid,boolean) to authenticated;
grant execute on function public.neis_admin_delete_account(uuid,text) to authenticated;

-- A host-owned systemd timer calls the private snapshot function daily (UTC).

commit;
notify pgrst,'reload schema';
