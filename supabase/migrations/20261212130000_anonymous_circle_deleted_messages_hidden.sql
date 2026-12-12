begin;

-- Keep the same retained tombstone used by ordinary Circle message deletion,
-- but never return deleted rows from the Anonymous chat history API.
create or replace function public.neis_anonymous_chat_read(p_limit integer default 200)
returns jsonb
language plpgsql
stable
security definer
set search_path=pg_catalog,public,auth
as $function$
declare
  actor uuid:=auth.uid();
  target_circle uuid;
  result jsonb;
begin
  if actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  target_circle:=public.neis_anonymous_circle_id();

  if not exists(
    select 1 from public.circle_anonymous_identities i
    where i.circle_id=target_circle and i.user_id=actor
  ) or not exists(
    select 1 from public.circle_members cm
    where cm.circle_id=target_circle and cm.user_id=actor
      and cm.status in ('active','muted')
  ) then
    raise exception 'anonymous_identity_required' using errcode='42501';
  end if;

  select coalesce(
    jsonb_agg(public.neis_anonymous_chat_message_json(m.id) order by m.created_at asc),
    '[]'::jsonb
  ) into result
  from (
    select cm.id,cm.created_at
    from public.circle_messages cm
    where cm.circle_id=target_circle
      and cm.deleted_at is null
    order by cm.created_at desc
    limit greatest(1,least(coalesce(p_limit,200),200))
  ) m;

  return result;
end;
$function$;

-- Return only an acknowledgement to the deleting client. The generic Realtime
-- refresh makes every other open Anonymous chat reload the filtered history.
create or replace function public.neis_anonymous_chat_delete(p_message_id bigint)
returns jsonb
language plpgsql
volatile
security definer
set search_path=pg_catalog,public,auth
as $function$
declare
  actor uuid:=auth.uid();
  target_circle uuid;
  target_sender uuid;
  actor_role text;
begin
  if actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  target_circle:=public.neis_anonymous_circle_id();

  select m.sender_id into target_sender
  from public.circle_messages m
  where m.id=p_message_id
    and m.circle_id=target_circle
    and m.deleted_at is null
  for update;
  if target_sender is null then raise exception 'message_not_found' using errcode='P0002'; end if;

  if not public.is_admin() and not exists(
    select 1 from public.circle_members cm
    join public.circle_anonymous_identities i
      on i.circle_id=cm.circle_id and i.user_id=cm.user_id
    where cm.circle_id=target_circle and cm.user_id=actor
      and cm.status in ('active','muted')
  ) then
    raise exception 'anonymous_active_member_required' using errcode='42501';
  end if;

  actor_role:=public.neis_anonymous_circle_current_role(target_circle);
  if target_sender<>actor
     and coalesce(actor_role,'') not in ('owner','admin','moderator')
     and not public.is_admin() then
    raise exception 'message_delete_not_allowed' using errcode='42501';
  end if;

  update public.circle_messages
  set body='[deleted]',deleted_at=now(),
      pinned_at=null,pinned_by=null,pin_expires_at=null
  where id=p_message_id
    and circle_id=target_circle
    and deleted_at is null;

  if not found then raise exception 'message_not_found' using errcode='P0002'; end if;

  return jsonb_build_object('id',p_message_id,'deleted',true);
end;
$function$;

commit;
notify pgrst,'reload schema';
