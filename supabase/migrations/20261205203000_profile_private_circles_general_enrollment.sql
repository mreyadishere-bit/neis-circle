begin;

-- Return only the target profile's Circles that this signed-in viewer may see.
-- This is deliberately server-filtered as well as filtered again by the UI.
create or replace function public.profile_visible_circles(target_profile_id uuid)
returns table(
  id uuid,owner_id uuid,name text,description text,category text,
  privacy text,banner_url text,created_at timestamptz
)
language sql
stable
security definer
set search_path=public,auth
as $function$
  select c.id,c.owner_id,c.name,c.description,c.category,c.privacy,c.banner_url,c.created_at
  from public.circles c
  where auth.uid() is not null
    and (
      coalesce(
        c.owner_id,
        case when coalesce(to_jsonb(c)->>'created_by','') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
             then (to_jsonb(c)->>'created_by')::uuid else null end
      )=target_profile_id
      or exists(
        select 1 from public.circle_members target_member
        where target_member.circle_id=c.id
          and target_member.user_id=target_profile_id
          and target_member.status in ('active','muted')
      )
    )
    and (
      lower(coalesce(c.privacy,'public')) <> 'private'
      or target_profile_id=auth.uid()
      or coalesce(
        c.owner_id,
        case when coalesce(to_jsonb(c)->>'created_by','') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
             then (to_jsonb(c)->>'created_by')::uuid else null end
      )=auth.uid()
      or exists(
        select 1 from public.circle_members viewer_member
        where viewer_member.circle_id=c.id
          and viewer_member.user_id=auth.uid()
          and viewer_member.status in ('active','muted')
      )
    )
  order by c.created_at desc nulls last,c.name;
$function$;

revoke all on function public.profile_visible_circles(uuid) from public,anon;
grant execute on function public.profile_visible_circles(uuid) to authenticated;

-- Authenticated Circle reads: public Circles remain discoverable; private
-- Circles require membership/ownership. The restrictive guard protects this
-- boundary even if a future permissive SELECT policy is accidentally broad.
alter table public.circles enable row level security;

drop policy if exists circles_profile_visible_read on public.circles;
create policy circles_profile_visible_read
on public.circles
for select
to authenticated
using (
  lower(coalesce(privacy,'public')) <> 'private'
  or owner_id=auth.uid()
  or coalesce(public.is_admin(),false)
  or exists(
    select 1 from public.circle_members cm
    where cm.circle_id=circles.id
      and cm.user_id=auth.uid()
      and cm.status in ('active','muted')
  )
);

drop policy if exists circles_private_visibility_guard on public.circles;
create policy circles_private_visibility_guard
on public.circles
as restrictive
for select
to authenticated
using (
  lower(coalesce(privacy,'public')) <> 'private'
  or owner_id=auth.uid()
  or coalesce(public.is_admin(),false)
  or exists(
    select 1 from public.circle_members cm
    where cm.circle_id=circles.id
      and cm.user_id=auth.uid()
      and cm.status in ('active','muted')
  )
);

-- Apply the same strict boundary to membership rows, independently of any
-- other permissive SELECT policy that may already exist on circle_members.
alter table public.circle_members enable row level security;
drop policy if exists circle_members_private_visibility_guard on public.circle_members;
create policy circle_members_private_visibility_guard
on public.circle_members
as restrictive
for select
to authenticated
using (
  user_id=auth.uid()
  or public.neis_circle_can_read_members(circle_id)
);

-- Backfill every currently allowed profile to the one official General Circle.
-- ON CONFLICT DO NOTHING deliberately preserves existing membership states.
do $backfill$
declare
  target_circle uuid;
  target_owner uuid;
  fallback_owner uuid;
begin
  perform pg_advisory_xact_lock(hashtext('neis.general-circle.ensure'));

  select p.id into fallback_owner
  from public.profiles p
  where public.account_is_allowed(p.id)
  order by case when p.role='admin' then 0 else 1 end,p.created_at nulls last,p.id
  limit 1;

  select c.id,c.owner_id into target_circle,target_owner
  from public.circles c
  where lower(btrim(c.name)) in ('general circle','general')
  order by case when lower(btrim(c.name))='general circle' then 0 else 1 end,
           c.created_at nulls last,c.id
  limit 1;

  if target_circle is null then
    target_owner:=fallback_owner;
    if target_owner is null then raise exception 'general_circle_owner_unavailable'; end if;
    insert into public.circles(owner_id,name,description,category,privacy)
    values(target_owner,'General Circle',
      'The official community hub for everyone on NEIS Circle.','Community','public')
    returning id into target_circle;
  else
    target_owner:=coalesce(target_owner,fallback_owner);
    update public.circles
    set name='General Circle',
        owner_id=coalesce(owner_id,target_owner),
        description=coalesce(nullif(btrim(description),''),'The official community hub for everyone on NEIS Circle.'),
        privacy='public'
    where id=target_circle
    returning owner_id into target_owner;
  end if;

  insert into public.circle_members(circle_id,user_id,role,status)
  select target_circle,p.id,
         case when p.id=target_owner then 'owner' else 'member' end,
         'active'
  from public.profiles p
  where public.account_is_allowed(p.id)
  on conflict(circle_id,user_id) do nothing;
end;
$backfill$;

-- Reassert the login fallback as an idempotent, serialized enrollment RPC.
create or replace function public.ensure_general_circle_membership()
returns uuid
language plpgsql
security definer
set search_path=public,auth
as $function$
declare
  actor uuid:=auth.uid();
  target_circle uuid;
  target_owner uuid;
  fallback_owner uuid;
begin
  if actor is null then raise exception 'authentication_required'; end if;
  if not public.account_is_allowed(actor) then raise exception 'account_not_allowed'; end if;

  perform pg_advisory_xact_lock(hashtext('neis.general-circle.ensure'));

  select p.id into fallback_owner
  from public.profiles p
  where public.account_is_allowed(p.id)
  order by case when p.role='admin' then 0 else 1 end,p.created_at nulls last,p.id
  limit 1;

  select c.id,c.owner_id into target_circle,target_owner
  from public.circles c
  where lower(btrim(c.name))='general circle'
  order by c.created_at nulls last,c.id
  limit 1;

  if target_circle is null then
    target_owner:=coalesce(fallback_owner,actor);
    insert into public.circles(owner_id,name,description,category,privacy)
    values(target_owner,'General Circle',
      'The official community hub for everyone on NEIS Circle.','Community','public')
    returning id into target_circle;
  elsif target_owner is null then
    target_owner:=coalesce(fallback_owner,actor);
    update public.circles set owner_id=target_owner where id=target_circle;
  end if;

  insert into public.circle_members(circle_id,user_id,role,status)
  values(target_circle,actor,case when target_owner=actor then 'owner' else 'member' end,'active')
  on conflict(circle_id,user_id) do nothing;
  return target_circle;
end;
$function$;

revoke all on function public.ensure_general_circle_membership() from public,anon;
grant execute on function public.ensure_general_circle_membership() to authenticated;

-- Profile INSERT is the automatic signup path; onboarding also calls the RPC
-- as a safe fallback for existing profile rows and interrupted registration.
create or replace function public.auto_join_general_circle()
returns trigger
language plpgsql
security definer
set search_path=public
as $function$
declare
  target_circle uuid;
  target_owner uuid;
begin
  if not public.account_is_allowed(new.id) then return new; end if;
  perform pg_advisory_xact_lock(hashtext('neis.general-circle.ensure'));

  select c.id,c.owner_id into target_circle,target_owner
  from public.circles c
  where lower(btrim(c.name))='general circle'
  order by c.created_at nulls last,c.id
  limit 1;

  if target_circle is null then
    insert into public.circles(owner_id,name,description,category,privacy)
    values(new.id,'General Circle',
      'The official community hub for everyone on NEIS Circle.','Community','public')
    returning id into target_circle;
    target_owner:=new.id;
  elsif target_owner is null then
    update public.circles set owner_id=new.id where id=target_circle;
    target_owner:=new.id;
  end if;

  insert into public.circle_members(circle_id,user_id,role,status)
  values(target_circle,new.id,case when target_owner=new.id then 'owner' else 'member' end,'active')
  on conflict(circle_id,user_id) do nothing;
  return new;
end;
$function$;

revoke all on function public.auto_join_general_circle() from public,anon,authenticated;
drop trigger if exists auto_join_general_circle_after_profile_insert on public.profiles;
create trigger auto_join_general_circle_after_profile_insert
after insert on public.profiles
for each row execute function public.auto_join_general_circle();

notify pgrst,'reload schema';
commit;
