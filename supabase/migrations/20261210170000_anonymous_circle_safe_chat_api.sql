begin;

-- Internal projection helper: callers only receive aliases and message content.
-- It deliberately omits sender_id, pinned_by, profile fields and reaction user IDs.
create or replace function public.neis_anonymous_chat_message_json(p_message_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path=pg_catalog,public,auth
as $function$
declare
  msg public.circle_messages%rowtype;
  sender_alias text;
  pin_alias text;
  reaction_rows jsonb;
begin
  select * into msg
  from public.circle_messages m
  where m.id=p_message_id
    and public.neis_is_anonymous_circle(m.circle_id);
  if not found then return null; end if;

  select i.anonymous_id into sender_alias
  from public.circle_anonymous_identities i
  where i.circle_id=msg.circle_id and i.user_id=msg.sender_id;

  if sender_alias is null then return null; end if;

  if msg.pinned_by is not null then
    select i.anonymous_id into pin_alias
    from public.circle_anonymous_identities i
    where i.circle_id=msg.circle_id and i.user_id=msg.pinned_by;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'emoji',r.emoji,
        'count',r.reaction_count,
        'mine',r.mine
      ) order by r.emoji
    ),
    '[]'::jsonb
  )
  into reaction_rows
  from (
    select mr.emoji,count(*)::integer as reaction_count,
      bool_or(mr.user_id=auth.uid()) as mine
    from public.message_reactions mr
    where mr.circle_message_id=msg.id
    group by mr.emoji
  ) r;

  return jsonb_build_object(
    'id',msg.id,
    'anonymous_id',sender_alias,
    'is_mine',msg.sender_id=auth.uid(),
    'body',case when position('[[NEIS_CIRCLE_VOICE_V1]]' in coalesce(msg.body,''))=1 then 'Voice message (audio playback is unavailable in Anonymous)' else msg.body end,
    'reply_to_id',msg.reply_to_id,
    'created_at',msg.created_at,
    'edited_at',msg.edited_at,
    'deleted_at',msg.deleted_at,
    'pinned_at',msg.pinned_at,
    'pin_expires_at',msg.pin_expires_at,
    'pinned_by_anonymous_id',pin_alias,
    'reactions',reaction_rows
  );
end;
$function$;
revoke all on function public.neis_anonymous_chat_message_json(bigint) from public,anon,authenticated;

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
    order by cm.created_at desc
    limit greatest(1,least(coalesce(p_limit,200),200))
  ) m;

  return result;
end;
$function$;

create or replace function public.neis_anonymous_chat_send(p_body text,p_reply_to_id bigint default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path=pg_catalog,public,auth
as $function$
declare
  actor uuid:=auth.uid();
  target_circle uuid;
  new_id bigint;
begin
  if actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 4000 then
    raise exception 'message_length_invalid' using errcode='22023';
  end if;
  target_circle:=public.neis_anonymous_circle_id();

  if not exists(
    select 1 from public.circle_members cm
    join public.circle_anonymous_identities i
      on i.circle_id=cm.circle_id and i.user_id=cm.user_id
    where cm.circle_id=target_circle and cm.user_id=actor and cm.status='active'
  ) then raise exception 'anonymous_active_member_required' using errcode='42501'; end if;

  if p_reply_to_id is not null and not exists(
    select 1 from public.circle_messages m
    where m.id=p_reply_to_id and m.circle_id=target_circle
  ) then raise exception 'reply_target_not_found' using errcode='P0002'; end if;

  insert into public.circle_messages(circle_id,sender_id,body,reply_to_id)
  values(target_circle,actor,btrim(p_body),p_reply_to_id)
  returning id into new_id;

  return public.neis_anonymous_chat_message_json(new_id);
end;
$function$;

create or replace function public.neis_anonymous_chat_edit(p_message_id bigint,p_body text)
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
begin
  if actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 4000 then
    raise exception 'message_length_invalid' using errcode='22023';
  end if;
  target_circle:=public.neis_anonymous_circle_id();

  select m.sender_id into target_sender
  from public.circle_messages m
  where m.id=p_message_id and m.circle_id=target_circle and m.deleted_at is null
  for update;
  if target_sender is null then raise exception 'message_not_found' using errcode='P0002'; end if;
  if target_sender<>actor then raise exception 'message_edit_not_allowed' using errcode='42501'; end if;
  if not exists(
    select 1 from public.circle_members cm
    join public.circle_anonymous_identities i
      on i.circle_id=cm.circle_id and i.user_id=cm.user_id
    where cm.circle_id=target_circle and cm.user_id=actor and cm.status='active'
  ) then raise exception 'anonymous_active_member_required' using errcode='42501'; end if;

  update public.circle_messages
  set body=btrim(p_body),edited_at=now()
  where id=p_message_id and circle_id=target_circle;

  return public.neis_anonymous_chat_message_json(p_message_id);
end;
$function$;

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
  where m.id=p_message_id and m.circle_id=target_circle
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
  set body='[deleted]',deleted_at=coalesce(deleted_at,now()),
      pinned_at=null,pinned_by=null,pin_expires_at=null
  where id=p_message_id and circle_id=target_circle;

  return public.neis_anonymous_chat_message_json(p_message_id);
end;
$function$;

create or replace function public.neis_anonymous_chat_toggle_reaction(p_message_id bigint,p_emoji text)
returns jsonb
language plpgsql
volatile
security definer
set search_path=pg_catalog,public,auth
as $function$
declare
  actor uuid:=auth.uid();
  target_circle uuid;
  existing_id bigint;
begin
  if actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if p_emoji is null or char_length(p_emoji) not between 1 and 16 then
    raise exception 'invalid_reaction' using errcode='22023';
  end if;
  target_circle:=public.neis_anonymous_circle_id();

  if not exists(
    select 1 from public.circle_members cm
    join public.circle_anonymous_identities i
      on i.circle_id=cm.circle_id and i.user_id=cm.user_id
    where cm.circle_id=target_circle and cm.user_id=actor and cm.status='active'
  ) then raise exception 'anonymous_active_member_required' using errcode='42501'; end if;

  if not exists(
    select 1 from public.circle_messages m
    where m.id=p_message_id and m.circle_id=target_circle and m.deleted_at is null
  ) then raise exception 'message_not_found' using errcode='P0002'; end if;

  select mr.id into existing_id
  from public.message_reactions mr
  where mr.circle_message_id=p_message_id and mr.user_id=actor and mr.emoji=p_emoji;

  if existing_id is not null then
    delete from public.message_reactions where id=existing_id;
  else
    insert into public.message_reactions(circle_message_id,user_id,emoji)
    values(p_message_id,actor,p_emoji);
  end if;

  return public.neis_anonymous_chat_message_json(p_message_id);
end;
$function$;

create or replace function public.neis_anonymous_chat_pin(p_message_id bigint,p_duration_minutes integer default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path=pg_catalog,public,auth
as $function$
declare
  actor uuid:=auth.uid();
  target_circle uuid;
  actor_role text;
  expires_at timestamptz;
begin
  if actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  target_circle:=public.neis_anonymous_circle_id();
  actor_role:=public.neis_anonymous_circle_current_role(target_circle);
  if coalesce(actor_role,'') not in ('owner','admin')
     or not exists(
       select 1 from public.circle_members cm
       join public.circle_anonymous_identities i
         on i.circle_id=cm.circle_id and i.user_id=cm.user_id
       where cm.circle_id=target_circle and cm.user_id=actor
         and cm.status='active' and cm.role in ('owner','admin')
     ) then
    raise exception 'circle_admin_required' using errcode='42501';
  end if;
  if p_duration_minutes is not null and p_duration_minutes not between 5 and 43200 then
    raise exception 'invalid_pin_duration' using errcode='22023';
  end if;
  if not exists(select 1 from public.circle_messages m where m.id=p_message_id and m.circle_id=target_circle and m.deleted_at is null) then
    raise exception 'message_not_found' using errcode='P0002';
  end if;
  if p_duration_minutes is not null then expires_at:=now()+make_interval(mins=>p_duration_minutes); end if;
  update public.circle_messages
  set pinned_at=now(),pinned_by=actor,pin_expires_at=expires_at
  where id=p_message_id and circle_id=target_circle;
  return public.neis_anonymous_chat_message_json(p_message_id);
end;
$function$;

create or replace function public.neis_anonymous_chat_unpin(p_message_id bigint)
returns jsonb
language plpgsql
volatile
security definer
set search_path=pg_catalog,public,auth
as $function$
declare
  actor uuid:=auth.uid();
  target_circle uuid;
  actor_role text;
begin
  if actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  target_circle:=public.neis_anonymous_circle_id();
  actor_role:=public.neis_anonymous_circle_current_role(target_circle);
  if coalesce(actor_role,'') not in ('owner','admin')
     or not exists(
       select 1 from public.circle_members cm
       join public.circle_anonymous_identities i
         on i.circle_id=cm.circle_id and i.user_id=cm.user_id
       where cm.circle_id=target_circle and cm.user_id=actor
         and cm.status='active' and cm.role in ('owner','admin')
     ) then
    raise exception 'circle_admin_required' using errcode='42501';
  end if;
  update public.circle_messages
  set pinned_at=null,pinned_by=null,pin_expires_at=null
  where id=p_message_id and circle_id=target_circle;
  if not found then raise exception 'message_not_found' using errcode='P0002'; end if;
  return public.neis_anonymous_chat_message_json(p_message_id);
end;
$function$;

-- The earlier privacy gate exposed a table-shaped self-membership result. Replace its
-- return contract explicitly; PostgreSQL cannot CREATE OR REPLACE across return types.
drop function if exists public.neis_anonymous_my_membership();

create or replace function public.neis_anonymous_my_membership()
returns jsonb
language plpgsql
stable
security definer
set search_path=pg_catalog,public,auth
as $function$
declare
  actor uuid:=auth.uid();
  target_circle uuid;
  member_status text;
  own_alias text;
begin
  if actor is null then
    raise exception 'authentication_required' using errcode='42501';
  end if;

  target_circle:=public.neis_anonymous_circle_id();

  select cm.status,i.anonymous_id
    into member_status,own_alias
  from public.circle_members cm
  join public.circle_anonymous_identities i
    on i.circle_id=cm.circle_id and i.user_id=cm.user_id
  where cm.circle_id=target_circle
    and cm.user_id=actor
    and cm.status in ('active','muted');

  if member_status is null or own_alias is null then
    return jsonb_build_object(
      'is_member',false,
      'status',null,
      'anonymous_id',null
    );
  end if;

  return jsonb_build_object(
    'is_member',true,
    'status',member_status,
    'anonymous_id',own_alias
  );
end;
$function$;

revoke all on function public.neis_anonymous_my_membership() from public,anon;
grant execute on function public.neis_anonymous_my_membership() to authenticated;

revoke all on function public.neis_anonymous_chat_read(integer) from public,anon;
revoke all on function public.neis_anonymous_chat_send(text,bigint) from public,anon;
revoke all on function public.neis_anonymous_chat_edit(bigint,text) from public,anon;
revoke all on function public.neis_anonymous_chat_delete(bigint) from public,anon;
revoke all on function public.neis_anonymous_chat_toggle_reaction(bigint,text) from public,anon;
revoke all on function public.neis_anonymous_chat_pin(bigint,integer) from public,anon;
revoke all on function public.neis_anonymous_chat_unpin(bigint) from public,anon;

grant execute on function public.neis_anonymous_chat_read(integer) to authenticated;
grant execute on function public.neis_anonymous_chat_send(text,bigint) to authenticated;
grant execute on function public.neis_anonymous_chat_edit(bigint,text) to authenticated;
grant execute on function public.neis_anonymous_chat_delete(bigint) to authenticated;
grant execute on function public.neis_anonymous_chat_toggle_reaction(bigint,text) to authenticated;
grant execute on function public.neis_anonymous_chat_pin(bigint,integer) to authenticated;
grant execute on function public.neis_anonymous_chat_unpin(bigint) to authenticated;

commit;
notify pgrst,'reload schema';
