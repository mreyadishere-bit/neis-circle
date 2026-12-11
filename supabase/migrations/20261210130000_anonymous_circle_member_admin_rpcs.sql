begin;

-- Member-management RPCs are stricter than the presentation layer: only the
-- Circle owner or an ACTIVE Circle admin may list, promote, demote, or remove
-- members. A muted admin must not retain management access through direct RPCs.
create or replace function public.neis_anonymous_actor_is_active_manager()
returns boolean
language sql
stable
security definer
set search_path=pg_catalog,public,auth
as $function$
  select auth.uid() is not null and (
    exists(
      select 1 from public.circles c
      where c.id=public.neis_anonymous_circle_id()
        and c.owner_id=auth.uid()
    )
    or exists(
      select 1 from public.circle_members cm
      where cm.circle_id=public.neis_anonymous_circle_id()
        and cm.user_id=auth.uid()
        and cm.status='active'
        and cm.role in ('owner','admin')
    )
  );
$function$;

revoke all on function public.neis_anonymous_actor_is_active_manager() from public,anon,authenticated;

create or replace function public.neis_anonymous_member_directory()
returns table(anonymous_id text, role text, status text, joined_at timestamptz, is_protected boolean)
language plpgsql stable security definer
set search_path=pg_catalog,public,auth
as $function$
declare target_circle uuid;
begin
  if auth.uid() is null then raise exception 'authentication_required' using errcode='42501'; end if;
  target_circle:=public.neis_anonymous_circle_id();
  if not public.neis_anonymous_actor_is_active_manager() then
    raise exception 'circle_admin_required' using errcode='42501';
  end if;
  return query
    select i.anonymous_id,
      coalesce(cm.role,'owner'),
      coalesce(cm.status,'active'),
      coalesce(cm.joined_at,c.created_at),
      (i.user_id=c.owner_id or public.neis_account_is_protected_admin(i.user_id,null))
    from public.circle_anonymous_identities i
    join public.circles c on c.id=i.circle_id
    left join public.circle_members cm
      on cm.circle_id=i.circle_id and cm.user_id=i.user_id
    where i.circle_id=target_circle
      and (cm.status in ('active','muted') or i.user_id=c.owner_id)
    order by coalesce(cm.joined_at,c.created_at) asc nulls last,i.anonymous_id;
end;
$function$;

create or replace function public.neis_anonymous_member_set_role(p_anonymous_id text,p_role text)
returns text
language plpgsql volatile security definer
set search_path=pg_catalog,public,auth
as $function$
declare
  target_circle uuid;
  target_user uuid;
  current_role text;
  owner_user uuid;
begin
  if auth.uid() is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if p_anonymous_id is null or p_anonymous_id !~ '^[0-9]{3}$'
     or p_role is null or p_role not in ('member','admin') then
    raise exception 'invalid_anonymous_member_action' using errcode='22023';
  end if;
  target_circle:=public.neis_anonymous_circle_id();
  if not public.neis_anonymous_actor_is_active_manager() then
    raise exception 'circle_admin_required' using errcode='42501';
  end if;

  select c.owner_id into owner_user from public.circles c where c.id=target_circle;
  select i.user_id into target_user from public.circle_anonymous_identities i
    where i.circle_id=target_circle and i.anonymous_id=p_anonymous_id;
  if target_user is null then raise exception 'anonymous_id_not_found' using errcode='P0002'; end if;

  if target_user=owner_user or public.neis_account_is_protected_admin(target_user,null) then
    raise exception 'protected_member_role' using errcode='42501';
  end if;

  select cm.role into current_role from public.circle_members cm
    where cm.circle_id=target_circle and cm.user_id=target_user
      and cm.status in ('active','muted')
    for update;
  if current_role is null then raise exception 'anonymous_member_not_active' using errcode='P0002'; end if;
  if current_role='owner' then raise exception 'protected_member_role' using errcode='42501'; end if;

  update public.circle_members set role=p_role
    where circle_id=target_circle and user_id=target_user;
  return p_role;
end;
$function$;

create or replace function public.neis_anonymous_member_remove(p_anonymous_id text)
returns boolean
language plpgsql volatile security definer
set search_path=pg_catalog,public,auth
as $function$
declare
  target_circle uuid;
  target_user uuid;
  current_role text;
  owner_user uuid;
begin
  if auth.uid() is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if p_anonymous_id is null or p_anonymous_id !~ '^[0-9]{3}$' then
    raise exception 'invalid_anonymous_id' using errcode='22023';
  end if;
  target_circle:=public.neis_anonymous_circle_id();
  if not public.neis_anonymous_actor_is_active_manager() then
    raise exception 'circle_admin_required' using errcode='42501';
  end if;

  select c.owner_id into owner_user from public.circles c where c.id=target_circle;
  select i.user_id into target_user from public.circle_anonymous_identities i
    where i.circle_id=target_circle and i.anonymous_id=p_anonymous_id;
  if target_user is null then raise exception 'anonymous_id_not_found' using errcode='P0002'; end if;

  if target_user=owner_user or public.neis_account_is_protected_admin(target_user,null) then
    raise exception 'protected_member_role' using errcode='42501';
  end if;

  select cm.role into current_role from public.circle_members cm
    where cm.circle_id=target_circle and cm.user_id=target_user
      and cm.status in ('active','muted')
    for update;
  if current_role is null then raise exception 'anonymous_member_not_active' using errcode='P0002'; end if;
  if current_role='owner' then raise exception 'protected_member_role' using errcode='42501'; end if;

  -- Keep the identity mapping; leave/rejoin must restore the same alias.
  delete from public.circle_members where circle_id=target_circle and user_id=target_user;
  return found;
end;
$function$;

revoke all on function public.neis_anonymous_member_directory() from public,anon;
revoke all on function public.neis_anonymous_member_set_role(text,text) from public,anon;
revoke all on function public.neis_anonymous_member_remove(text) from public,anon;
grant execute on function public.neis_anonymous_member_directory() to authenticated;
grant execute on function public.neis_anonymous_member_set_role(text,text) to authenticated;
grant execute on function public.neis_anonymous_member_remove(text) to authenticated;

commit;
notify pgrst,'reload schema';
