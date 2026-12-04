-- NEIS Circle — official General Circle enrollment and NEIS-only Study access.
begin;

-- Reuse the current General/General Circle record when it exists. Otherwise create
-- one owned by an existing administrator (or the earliest profile as a safe fallback).
do $$
declare
  target_circle uuid;
  initial_owner uuid;
  migration_actor uuid;
begin
  select p.id into migration_actor
  from public.profiles p
  where public.account_is_allowed(p.id)
  order by case when p.role='admin' then 0 else 1 end, p.created_at nulls last
  limit 1;

  if migration_actor is not null then
    perform set_config('request.jwt.claim.sub',migration_actor::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',migration_actor::text,'role','authenticated')::text,true);
  end if;

  select c.id into target_circle
  from public.circles c
  where lower(btrim(c.name)) in ('general circle','general')
  order by case when lower(btrim(c.name))='general circle' then 0 else 1 end, c.created_at nulls last
  limit 1;

  if target_circle is null then
    initial_owner:=migration_actor;

    if initial_owner is not null then
      insert into public.circles(owner_id,name,description,category,privacy)
      values(
        initial_owner,
        'General Circle',
        'The official community hub for everyone on NEIS Circle.',
        'Community',
        'public'
      )
      returning id into target_circle;
    end if;
  elsif migration_actor is not null then
    update public.circles
    set name='General Circle',
        description=coalesce(nullif(btrim(description),''),'The official community hub for everyone on NEIS Circle.'),
        privacy='public'
    where id=target_circle;
  end if;

  if target_circle is not null then
    insert into public.circle_members(circle_id,user_id,role,status)
    select target_circle,p.id,
           case when p.id=(select owner_id from public.circles where id=target_circle) then 'owner' else 'member' end,
           'active'
    from public.profiles p
    where public.account_is_allowed(p.id)
    on conflict(circle_id,user_id) do nothing;
  end if;
end;
$$;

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
  order by c.created_at nulls last
  limit 1;

  if target_circle is not null then
    insert into public.circle_members(circle_id,user_id,role,status)
    values(target_circle,new.id,case when target_owner=new.id then 'owner' else 'member' end,'active')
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

-- Study resources and saved/helpful actions are restricted at the database layer too;
-- hiding the navigation item is not treated as an access-control boundary.
create or replace function public.study_access_is_neis()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id=(select auth.uid())
      and btrim(regexp_replace(
        lower(regexp_replace(coalesce(p.school_name,'NEIS'), '[^[:alnum:]]+', ' ', 'g')),
        '\\s+', ' ', 'g'
      )) in ('neis','nile egyptian international school','nile egyptian international schools')
      and coalesce(p.account_status,'active')='active'
  );
$$;

revoke all on function public.study_access_is_neis() from public,anon;
grant execute on function public.study_access_is_neis() to authenticated;

drop policy if exists study_resources_read on public.study_resources;
create policy study_resources_read on public.study_resources
for select to authenticated
using (public.study_access_is_neis());

drop policy if exists study_resources_create on public.study_resources;
create policy study_resources_create on public.study_resources
for insert to authenticated
with check (author_id=(select auth.uid()) and public.study_access_is_neis());

drop policy if exists study_resources_update on public.study_resources;
create policy study_resources_update on public.study_resources
for update to authenticated
using ((author_id=(select auth.uid()) or public.is_admin()) and public.study_access_is_neis())
with check ((author_id=(select auth.uid()) or public.is_admin()) and public.study_access_is_neis());

drop policy if exists study_resources_delete on public.study_resources;
create policy study_resources_delete on public.study_resources
for delete to authenticated
using ((author_id=(select auth.uid()) or public.is_admin()) and public.study_access_is_neis());

drop policy if exists study_actions_read_own on public.study_resource_actions;
create policy study_actions_read_own on public.study_resource_actions
for select to authenticated
using (user_id=(select auth.uid()) and public.study_access_is_neis());

drop policy if exists study_actions_create_own on public.study_resource_actions;
create policy study_actions_create_own on public.study_resource_actions
for insert to authenticated
with check (user_id=(select auth.uid()) and public.study_access_is_neis());

drop policy if exists study_actions_update_own on public.study_resource_actions;
create policy study_actions_update_own on public.study_resource_actions
for update to authenticated
using (user_id=(select auth.uid()) and public.study_access_is_neis())
with check (user_id=(select auth.uid()) and public.study_access_is_neis());

drop policy if exists study_actions_delete_own on public.study_resource_actions;
create policy study_actions_delete_own on public.study_resource_actions
for delete to authenticated
using (user_id=(select auth.uid()) and public.study_access_is_neis());

commit;
