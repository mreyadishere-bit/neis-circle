begin;

-- A choice must be one of the six options actually issued to this account.
-- Keep the offered set server-side; never trust a client-supplied free-form ID.
create table if not exists public.circle_anonymous_identity_options (
  circle_id uuid not null,
  user_id uuid not null,
  anonymous_id text not null check (anonymous_id ~ '^[0-9]{3}$'),
  issued_at timestamptz not null default now(),
  primary key(circle_id,user_id,anonymous_id),
  unique(circle_id,anonymous_id)
);
alter table public.circle_anonymous_identity_options enable row level security;
revoke all on public.circle_anonymous_identity_options from public,anon,authenticated;

create or replace function public.neis_anonymous_identity_options()
returns text[]
language plpgsql volatile security definer
set search_path=pg_catalog,public,auth
as $function$
declare
  actor uuid:=auth.uid();
  target_circle uuid;
  existing_id text;
  choices text[];
begin
  if actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  target_circle:=public.neis_anonymous_circle_id();

  if not exists(
    select 1 from public.circle_members cm
    where cm.circle_id=target_circle and cm.user_id=actor
      and cm.status in ('active','muted')
  ) then raise exception 'anonymous_circle_members_only' using errcode='42501'; end if;

  perform pg_advisory_xact_lock(hashtextextended('neis.anonymous.identity:'||target_circle::text,0));

  select i.anonymous_id into existing_id
  from public.circle_anonymous_identities i
  where i.circle_id=target_circle and i.user_id=actor;
  if existing_id is not null then return array[existing_id]; end if;

  delete from public.circle_anonymous_identity_options
  where issued_at<=now()-interval '15 minutes';
  delete from public.circle_anonymous_identity_options
  where circle_id=target_circle and user_id=actor;

  select array_agg(candidate order by random()) into choices
  from (
    select lpad(n::text,3,'0') as candidate
    from generate_series(0,999) n
    where not exists(
      select 1 from public.circle_anonymous_identities i
      where i.circle_id=target_circle and i.anonymous_id=lpad(n::text,3,'0')
    )
    and not exists(
      select 1 from public.circle_anonymous_identity_options o
      where o.circle_id=target_circle and o.anonymous_id=lpad(n::text,3,'0')
    )
    order by random()
    limit 6
  ) available;

  if coalesce(cardinality(choices),0)<6 then
    raise exception 'anonymous_id_capacity_reached';
  end if;

  insert into public.circle_anonymous_identity_options(circle_id,user_id,anonymous_id)
  select target_circle,actor,choice from unnest(choices) as choice;
  return choices;
end;
$function$;

create or replace function public.neis_anonymous_identity_choose(p_anonymous_id text)
returns text
language plpgsql volatile security definer
set search_path=pg_catalog,public,auth
as $function$
declare
  actor uuid:=auth.uid();
  target_circle uuid;
  existing_id text;
begin
  if actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if p_anonymous_id is null or p_anonymous_id !~ '^[0-9]{3}$' then
    raise exception 'invalid_anonymous_id' using errcode='22023';
  end if;
  target_circle:=public.neis_anonymous_circle_id();

  if not exists(
    select 1 from public.circle_members cm
    where cm.circle_id=target_circle and cm.user_id=actor
      and cm.status in ('active','muted')
  ) then raise exception 'anonymous_circle_members_only' using errcode='42501'; end if;

  perform pg_advisory_xact_lock(hashtextextended('neis.anonymous.identity:'||target_circle::text,0));

  select i.anonymous_id into existing_id
  from public.circle_anonymous_identities i
  where i.circle_id=target_circle and i.user_id=actor;
  if existing_id is not null then
    if existing_id<>p_anonymous_id then raise exception 'anonymous_id_immutable' using errcode='42501'; end if;
    return existing_id;
  end if;

  if not exists(
    select 1 from public.circle_anonymous_identity_options o
    where o.circle_id=target_circle and o.user_id=actor
      and o.anonymous_id=p_anonymous_id
      and o.issued_at>now()-interval '15 minutes'
  ) then raise exception 'anonymous_id_not_offered_or_expired' using errcode='22023'; end if;

  insert into public.circle_anonymous_identities(circle_id,user_id,anonymous_id)
  values(target_circle,actor,p_anonymous_id);

  delete from public.circle_anonymous_identity_options
  where circle_id=target_circle and user_id=actor;

  return p_anonymous_id;
end;
$function$;

revoke all on function public.neis_anonymous_identity_options() from public,anon;
revoke all on function public.neis_anonymous_identity_choose(text) from public,anon;
grant execute on function public.neis_anonymous_identity_options() to authenticated;
grant execute on function public.neis_anonymous_identity_choose(text) to authenticated;

commit;
notify pgrst,'reload schema';
