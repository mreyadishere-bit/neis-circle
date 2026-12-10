begin;

-- Exactly one Circle may own the reserved Anonymous identity namespace.
create unique index if not exists circles_one_anonymous_circle_name
on public.circles ((lower(btrim(name))))
where lower(btrim(name))='anonymous';

-- Permanent, private identity mapping for the single Circle named "Anonymous".
-- The mapping intentionally survives leave/rejoin and is never readable directly
-- by authenticated clients. All reads/writes go through narrow SECURITY DEFINER RPCs.
create table if not exists public.circle_anonymous_identities (
  circle_id uuid not null references public.circles(id) on delete cascade,
  user_id uuid not null,
  anonymous_id text not null check (anonymous_id ~ '^[0-9]{3}$'),
  assigned_at timestamptz not null default now(),
  primary key (circle_id,user_id),
  unique (circle_id,anonymous_id)
);

alter table public.circle_anonymous_identities enable row level security;
revoke all on public.circle_anonymous_identities from public,anon,authenticated;

create or replace function public.neis_anonymous_circle_id()
returns uuid
language plpgsql
stable
security definer
set search_path=pg_catalog,public
as $function$
declare
  target_id uuid;
  matches integer;
begin
  select count(*),(array_agg(c.id))[1] into matches,target_id
  from public.circles c
  where lower(btrim(c.name))='anonymous';
  if matches=0 then raise exception 'anonymous_circle_not_found'; end if;
  if matches<>1 then raise exception 'anonymous_circle_name_not_unique'; end if;
  return target_id;
end;
$function$;

revoke all on function public.neis_anonymous_circle_id() from public,anon,authenticated;

create or replace function public.neis_anonymous_identity_options()
returns text[]
language plpgsql
security definer
set search_path=pg_catalog,public,auth
as $function$
declare
  actor uuid:=auth.uid();
  target_circle uuid;
  existing_id text;
  choices text[];
begin
  if actor is null then raise exception 'authentication_required'; end if;
  target_circle:=public.neis_anonymous_circle_id();

  if not exists(
    select 1 from public.circle_members cm
    where cm.circle_id=target_circle and cm.user_id=actor
      and cm.status in ('active','muted')
  ) then raise exception 'anonymous_circle_members_only'; end if;

  select i.anonymous_id into existing_id
  from public.circle_anonymous_identities i
  where i.circle_id=target_circle and i.user_id=actor;
  if existing_id is not null then return array[existing_id]; end if;

  perform pg_advisory_xact_lock(hashtextextended('neis.anonymous.identity:'||target_circle::text,0));
  select array_agg(candidate order by random()) into choices
  from (
    select lpad(n::text,3,'0') as candidate
    from generate_series(0,999) n
    where not exists(
      select 1 from public.circle_anonymous_identities i
      where i.circle_id=target_circle and i.anonymous_id=lpad(n::text,3,'0')
    )
    order by random()
    limit 6
  ) available;

  if coalesce(cardinality(choices),0)<6 then
    raise exception 'anonymous_id_capacity_reached';
  end if;
  return choices;
end;
$function$;

create or replace function public.neis_anonymous_identity_choose(p_anonymous_id text)
returns text
language plpgsql
security definer
set search_path=pg_catalog,public,auth
as $function$
declare
  actor uuid:=auth.uid();
  target_circle uuid;
  existing_id text;
begin
  if actor is null then raise exception 'authentication_required'; end if;
  if p_anonymous_id is null or p_anonymous_id !~ '^[0-9]{3}$' then
    raise exception 'invalid_anonymous_id';
  end if;
  target_circle:=public.neis_anonymous_circle_id();

  if not exists(
    select 1 from public.circle_members cm
    where cm.circle_id=target_circle and cm.user_id=actor
      and cm.status in ('active','muted')
  ) then raise exception 'anonymous_circle_members_only'; end if;

  -- Serialize allocations for this Circle; the unique index is a second guard.
  perform pg_advisory_xact_lock(hashtextextended('neis.anonymous.identity:'||target_circle::text,0));

  select i.anonymous_id into existing_id
  from public.circle_anonymous_identities i
  where i.circle_id=target_circle and i.user_id=actor;
  if existing_id is not null then return existing_id; end if;

  if exists(
    select 1 from public.circle_anonymous_identities i
    where i.circle_id=target_circle and i.anonymous_id=p_anonymous_id
  ) then raise exception 'anonymous_id_unavailable'; end if;

  insert into public.circle_anonymous_identities(circle_id,user_id,anonymous_id)
  values(target_circle,actor,p_anonymous_id)
  on conflict(circle_id,user_id) do nothing;

  select i.anonymous_id into existing_id
  from public.circle_anonymous_identities i
  where i.circle_id=target_circle and i.user_id=actor;
  return existing_id;
end;
$function$;

revoke all on function public.neis_anonymous_identity_options() from public,anon;
revoke all on function public.neis_anonymous_identity_choose(text) from public,anon;
grant execute on function public.neis_anonymous_identity_options() to authenticated;
grant execute on function public.neis_anonymous_identity_choose(text) to authenticated;

-- Existing members receive permanent IDs in one serialized migration pass.
-- If the Circle has not been created yet, the backfill safely waits for a later
-- migration/run; the RPCs remain unavailable until exactly one Circle exists.
do $backfill$
declare
  target_circle uuid;
  circle_count integer;
  member_row record;
  candidate text;
begin
  select count(*),(array_agg(c.id))[1] into circle_count,target_circle
  from public.circles c
  where lower(btrim(c.name))='anonymous';

  if circle_count>1 then raise exception 'anonymous_circle_name_not_unique'; end if;
  if circle_count=1 then
    perform pg_advisory_xact_lock(hashtextextended('neis.anonymous.identity:'||target_circle::text,0));

    if (
      select count(*)
      from (
        select cm.user_id
        from public.circle_members cm
        where cm.circle_id=target_circle and cm.status in ('active','muted')
        union
        select c.owner_id
        from public.circles c
        where c.id=target_circle and c.owner_id is not null
      ) all_circle_members
    )>1000 then
      raise exception 'anonymous_id_capacity_reached';
    end if;

    for member_row in
      select all_circle_members.user_id
      from (
        select cm.user_id
        from public.circle_members cm
        where cm.circle_id=target_circle and cm.status in ('active','muted')
        union
        select c.owner_id
        from public.circles c
        where c.id=target_circle and c.owner_id is not null
      ) all_circle_members
      order by all_circle_members.user_id
    loop
      if not exists(
        select 1 from public.circle_anonymous_identities i
        where i.circle_id=target_circle and i.user_id=member_row.user_id
      ) then
        select lpad(n::text,3,'0') into candidate
        from generate_series(0,999) n
        where not exists(
          select 1 from public.circle_anonymous_identities i
          where i.circle_id=target_circle and i.anonymous_id=lpad(n::text,3,'0')
        )
        order by random()
        limit 1;

        if candidate is null then raise exception 'anonymous_id_capacity_reached'; end if;
        insert into public.circle_anonymous_identities(circle_id,user_id,anonymous_id)
        values(target_circle,member_row.user_id,candidate);
      end if;
    end loop;
  end if;
end;
$backfill$;

notify pgrst,'reload schema';
commit;
