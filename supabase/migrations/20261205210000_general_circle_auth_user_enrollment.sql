begin;

-- Backfill every non-deleted Auth account, including accounts without a
-- completed profile/onboarding row. Existing membership rows remain untouched.
do $backfill$
declare
  target_circle uuid;
  target_owner uuid;
begin
  perform pg_advisory_xact_lock(hashtext('neis.general-circle.ensure'));

  select c.id,c.owner_id into target_circle,target_owner
  from public.circles c
  where lower(btrim(c.name)) in ('general circle','general')
  order by case when lower(btrim(c.name))='general circle' then 0 else 1 end,
           c.created_at nulls last,c.id
  limit 1;

  if target_circle is null then
    select p.id into target_owner
    from public.profiles p
    join auth.users u on u.id=p.id and u.deleted_at is null
    where p.role='admin'
    order by p.created_at nulls last,p.id limit 1;
    target_owner:=coalesce(target_owner,
      (select u.id from auth.users u where u.deleted_at is null order by u.created_at,u.id limit 1));
    if target_owner is null then raise exception 'general_circle_owner_unavailable'; end if;

    insert into public.circles(owner_id,name,description,category,privacy)
    values(target_owner,'General Circle',
      'The official community hub for everyone on NEIS Circle.','Community','public')
    returning id into target_circle;
  else
    update public.circles
    set name='General Circle',
        description=coalesce(nullif(btrim(description),''),'The official community hub for everyone on NEIS Circle.'),
        privacy='public'
    where id=target_circle;
  end if;

  -- A subset of older Auth accounts have not yet acquired a profile row.
  -- The profile fields are nullable/defaulted except id and full_name; keep the
  -- onboarding gate closed (`onboarding_complete` stays false by default) so the user completes their own identity details.
  insert into public.profiles(id,full_name)
  select u.id,
         coalesce(nullif(btrim(u.raw_user_meta_data->>'full_name'),''),
                  nullif(btrim(u.raw_user_meta_data->>'name'),''),
                  'NEIS Student')
  from auth.users u
  left join public.profiles p on p.id=u.id
  where u.deleted_at is null and p.id is null
  on conflict(id) do nothing;

  insert into public.circle_members(circle_id,user_id,role,status)
  select target_circle,u.id,
         case when u.id=target_owner then 'owner' else 'member' end,
         'active'
  from auth.users u
  where u.deleted_at is null
  on conflict(circle_id,user_id) do nothing;
end;
$backfill$;

-- Auth-user insert trigger: joins the account before any profile/onboarding
-- row is required. The profile trigger and login RPC remain safe fallbacks.
create or replace function public.auto_join_general_circle_auth_user()
returns trigger
language plpgsql
security definer
set search_path=public,auth
as $function$
declare
  target_circle uuid;
  target_owner uuid;
begin
  if new.deleted_at is not null then return new; end if;
  perform pg_advisory_xact_lock(hashtext('neis.general-circle.ensure'));

  select c.id,c.owner_id into target_circle,target_owner
  from public.circles c
  where lower(btrim(c.name))='general circle'
  order by c.created_at nulls last,c.id limit 1;

  if target_circle is null then
    select p.id into target_owner
    from public.profiles p
    join auth.users u on u.id=p.id and u.deleted_at is null
    where p.role='admin'
    order by p.created_at nulls last,p.id limit 1;
    target_owner:=coalesce(target_owner,new.id);

    insert into public.circles(owner_id,name,description,category,privacy)
    values(target_owner,'General Circle',
      'The official community hub for everyone on NEIS Circle.','Community','public')
    returning id into target_circle;
  elsif target_owner is null then
    update public.circles set owner_id=new.id where id=target_circle;
    target_owner:=new.id;
  end if;

  -- Keep the FK from circle_members.user_id to profiles.id intact.
  -- Profile-created enrollment runs immediately inside this same transaction.
  insert into public.profiles(id,full_name)
  select new.id,
         coalesce(nullif(btrim(new.raw_user_meta_data->>'full_name'),''),
                  nullif(btrim(new.raw_user_meta_data->>'name'),''),
                  'NEIS Student')
  where not exists(select 1 from public.profiles p where p.id=new.id)
  on conflict(id) do nothing;

  insert into public.circle_members(circle_id,user_id,role,status)
  values(target_circle,new.id,case when target_owner=new.id then 'owner' else 'member' end,'active')
  on conflict(circle_id,user_id) do nothing;
  return new;
end;
$function$;

revoke all on function public.auto_join_general_circle_auth_user() from public,anon,authenticated;
drop trigger if exists auto_join_general_circle_after_auth_insert on auth.users;
create trigger auto_join_general_circle_after_auth_insert
after insert on auth.users
for each row execute function public.auto_join_general_circle_auth_user();

notify pgrst,'reload schema';
commit;
