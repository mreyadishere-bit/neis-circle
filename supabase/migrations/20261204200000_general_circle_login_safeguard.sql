-- NEIS Circle — idempotent General Circle backfill, signup trigger and login safeguard.
-- This migration is intended for the active production database only after its target
-- has been verified. It does not alter existing membership rows or moderation bans.
begin;

do $$
declare
  target_circle uuid;
  migration_owner uuid;
begin
  -- Coordinate the backfill with concurrent login RPC calls.
  perform pg_advisory_xact_lock(hashtext('neis.general-circle.ensure'));

  select p.id into migration_owner
  from public.profiles p
  where public.account_is_allowed(p.id)
  order by case when p.role='admin' then 0 else 1 end, p.created_at nulls last, p.id
  limit 1;

  select c.id into target_circle
  from public.circles c
  where lower(btrim(c.name)) in ('general circle','general')
  order by case when lower(btrim(c.name))='general circle' then 0 else 1 end,
           c.created_at nulls last, c.id
  limit 1;

  if target_circle is null and migration_owner is not null then
    insert into public.circles(owner_id,name,description,category,privacy)
    values (
      migration_owner,
      'General Circle',
      'The official community hub for everyone on NEIS Circle.',
      'Community',
      'public'
    )
    returning id into target_circle;
  elsif target_circle is not null then
    update public.circles
    set name='General Circle',
        description=coalesce(
          nullif(btrim(description),''),
          'The official community hub for everyone on NEIS Circle.'
        ),
        privacy='public'
    where id=target_circle;
  end if;

  if target_circle is not null then
    insert into public.circle_members(circle_id,user_id,role,status)
    select
      target_circle,
      p.id,
      case when p.id=(select c.owner_id from public.circles c where c.id=target_circle)
           then 'owner' else 'member' end,
      'active'
    from public.profiles p
    where public.account_is_allowed(p.id)
    on conflict(circle_id,user_id) do nothing;
  end if;
end;
$$;

create or replace function public.ensure_general_circle_membership()
returns uuid
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  actor uuid := auth.uid();
  target_circle uuid;
  target_owner uuid;
begin
  if actor is null then
    raise exception 'authentication_required';
  end if;
  if not public.account_is_allowed(actor) then
    raise exception 'account_not_allowed';
  end if;

  -- Serialize first-time creation so two simultaneous logins cannot create duplicates.
  perform pg_advisory_xact_lock(hashtext('neis.general-circle.ensure'));

  select c.id,c.owner_id
  into target_circle,target_owner
  from public.circles c
  where lower(btrim(c.name))='general circle'
  order by c.created_at nulls last,c.id
  limit 1;

  if target_circle is null then
    select p.id into target_owner
    from public.profiles p
    where public.account_is_allowed(p.id)
    order by case when p.role='admin' then 0 else 1 end,p.created_at nulls last,p.id
    limit 1;

    if target_owner is null then
      raise exception 'general_circle_owner_unavailable';
    end if;

    insert into public.circles(owner_id,name,description,category,privacy)
    values(
      target_owner,
      'General Circle',
      'The official community hub for everyone on NEIS Circle.',
      'Community',
      'public'
    )
    returning id into target_circle;
  end if;

  insert into public.circle_members(circle_id,user_id,role,status)
  values(
    target_circle,
    actor,
    case when target_owner=actor then 'owner' else 'member' end,
    'active'
  )
  on conflict(circle_id,user_id) do nothing;

  return target_circle;
end;
$$;

revoke all on function public.ensure_general_circle_membership() from public,anon;
grant execute on function public.ensure_general_circle_membership() to authenticated;

create or replace function public.auto_join_general_circle()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_circle uuid;
  target_owner uuid;
begin
  if not public.account_is_allowed(new.id) then
    return new;
  end if;

  select c.id,c.owner_id into target_circle,target_owner
  from public.circles c
  where lower(btrim(c.name))='general circle'
  order by c.created_at nulls last,c.id
  limit 1;

  if target_circle is not null then
    insert into public.circle_members(circle_id,user_id,role,status)
    values(
      target_circle,
      new.id,
      case when target_owner=new.id then 'owner' else 'member' end,
      'active'
    )
    on conflict(circle_id,user_id) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.auto_join_general_circle() from public,anon,authenticated;
drop trigger if exists auto_join_general_circle_after_profile_insert on public.profiles;
create trigger auto_join_general_circle_after_profile_insert
after insert on public.profiles
for each row execute function public.auto_join_general_circle();

commit;
