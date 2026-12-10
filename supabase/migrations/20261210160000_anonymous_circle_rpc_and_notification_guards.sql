begin;

-- Existing Circle moderation RPCs return the raw circle_messages composite row.
-- Keep them working for ordinary Circles, but reject Anonymous rows until their
-- alias-projected equivalents are implemented.
create or replace function public.neis_circle_delete_message(p_message_id bigint)
returns public.circle_messages
language plpgsql volatile security definer
set search_path=pg_catalog,public,auth
as $function$
declare existing public.circle_messages%rowtype;
begin
  if auth.uid() is null or p_message_id is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  select * into existing from public.circle_messages where id=p_message_id for update;
  if not found then raise exception 'Message not found' using errcode='P0002'; end if;
  if public.neis_is_anonymous_circle(existing.circle_id) then
    raise exception 'anonymous_safe_api_required' using errcode='42501';
  end if;
  if not public.neis_circle_can_manage_message(existing.circle_id,existing.sender_id) then
    raise exception 'Not allowed to delete this message' using errcode='42501';
  end if;
  if existing.deleted_at is not null then return existing; end if;
  update public.circle_messages
  set body='[deleted]',deleted_at=now(),pinned_at=null,pinned_by=null,pin_expires_at=null
  where id=p_message_id returning * into existing;
  return existing;
end;
$function$;

create or replace function public.neis_circle_edit_message(p_message_id bigint,p_body text)
returns public.circle_messages
language plpgsql volatile security definer
set search_path=pg_catalog,public,auth
as $function$
declare existing public.circle_messages%rowtype;
begin
  if auth.uid() is null or p_message_id is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 4000 then
    raise exception 'Message must be between 1 and 4000 characters' using errcode='22023';
  end if;
  select * into existing from public.circle_messages where id=p_message_id for update;
  if not found then raise exception 'Message not found' using errcode='P0002'; end if;
  if public.neis_is_anonymous_circle(existing.circle_id) then
    raise exception 'anonymous_safe_api_required' using errcode='42501';
  end if;
  if existing.sender_id<>auth.uid() or existing.deleted_at is not null then
    raise exception 'Only the author can edit an active message' using errcode='42501';
  end if;
  update public.circle_messages set body=btrim(p_body),edited_at=now()
  where id=p_message_id returning * into existing;
  return existing;
end;
$function$;

create or replace function public.pin_circle_message(message_id_input bigint,duration_minutes_input integer default null)
returns public.circle_messages
language plpgsql security definer
set search_path=pg_catalog,public,auth
as $function$
declare
  v_message public.circle_messages%rowtype;
  v_is_main_admin boolean:=false;
  v_can_pin boolean:=false;
  v_expires timestamptz:=null;
begin
  if auth.uid() is null then raise exception 'Not authorized' using errcode='42501'; end if;
  select * into v_message from public.circle_messages
  where id=message_id_input and deleted_at is null;
  if not found then raise exception 'Message not found' using errcode='P0002'; end if;
  if public.neis_is_anonymous_circle(v_message.circle_id) then
    raise exception 'anonymous_safe_api_required' using errcode='42501';
  end if;

  select exists(
    select 1 from auth.users u join public.profiles p on p.id=u.id
    where u.id=auth.uid() and lower(coalesce(u.email,''))='mreyadishere@gmail.com'
      and p.role='admin' and coalesce(p.account_status,'active')='active'
  ) into v_is_main_admin;

  select (
    exists(select 1 from public.circles c where c.id=v_message.circle_id and c.owner_id=auth.uid())
    or exists(select 1 from public.circle_members cm where cm.circle_id=v_message.circle_id
      and cm.user_id=auth.uid() and cm.status='active' and cm.role in ('owner','admin'))
  ) into v_can_pin;

  if not (v_is_main_admin or v_can_pin) then
    raise exception 'Only the Circle owner, Circle admins, or the main admin can pin messages' using errcode='42501';
  end if;
  if duration_minutes_input is not null then
    if duration_minutes_input<5 or duration_minutes_input>43200 then
      raise exception 'Pin duration must be between 5 minutes and 30 days' using errcode='22023';
    end if;
    v_expires:=now()+make_interval(mins=>duration_minutes_input);
  end if;
  update public.circle_messages
  set pinned_at=now(),pinned_by=auth.uid(),pin_expires_at=v_expires
  where id=message_id_input returning * into v_message;
  return v_message;
end;
$function$;

create or replace function public.unpin_circle_message(message_id_input bigint)
returns public.circle_messages
language plpgsql security definer
set search_path=pg_catalog,public,auth
as $function$
declare
  v_message public.circle_messages%rowtype;
  v_is_main_admin boolean:=false;
  v_can_pin boolean:=false;
begin
  if auth.uid() is null then raise exception 'Not authorized' using errcode='42501'; end if;
  select * into v_message from public.circle_messages where id=message_id_input;
  if not found then raise exception 'Message not found' using errcode='P0002'; end if;
  if public.neis_is_anonymous_circle(v_message.circle_id) then
    raise exception 'anonymous_safe_api_required' using errcode='42501';
  end if;

  select exists(
    select 1 from auth.users u join public.profiles p on p.id=u.id
    where u.id=auth.uid() and lower(coalesce(u.email,''))='mreyadishere@gmail.com'
      and p.role='admin' and coalesce(p.account_status,'active')='active'
  ) into v_is_main_admin;

  select (
    exists(select 1 from public.circles c where c.id=v_message.circle_id and c.owner_id=auth.uid())
    or exists(select 1 from public.circle_members cm where cm.circle_id=v_message.circle_id
      and cm.user_id=auth.uid() and cm.status='active' and cm.role in ('owner','admin'))
  ) into v_can_pin;

  if not (v_is_main_admin or v_can_pin) then
    raise exception 'Only the Circle owner, Circle admins, or the main admin can unpin messages' using errcode='42501';
  end if;
  update public.circle_messages
  set pinned_at=null,pinned_by=null,pin_expires_at=null
  where id=message_id_input returning * into v_message;
  return v_message;
end;
$function$;

revoke all on function public.neis_circle_delete_message(bigint) from public,anon;
revoke all on function public.neis_circle_edit_message(bigint,text) from public,anon;
revoke all on function public.pin_circle_message(bigint,integer) from public,anon;
revoke all on function public.unpin_circle_message(bigint) from public,anon;
grant execute on function public.neis_circle_delete_message(bigint) to authenticated;
grant execute on function public.neis_circle_edit_message(bigint,text) to authenticated;
grant execute on function public.pin_circle_message(bigint,integer) to authenticated;
grant execute on function public.unpin_circle_message(bigint) to authenticated;

-- Notifications include actor UUIDs, profile names, and message/post previews.
-- Suppress those legacy notification triggers for Anonymous content.
drop trigger if exists circle_messages_notify_members on public.circle_messages;
create trigger circle_messages_notify_members
after insert on public.circle_messages
for each row
when (not public.neis_is_anonymous_circle(new.circle_id))
execute function public.notify_circle_chat_message();

drop trigger if exists message_reactions_notify_owner on public.message_reactions;
drop trigger if exists message_reactions_notify_owner_insert on public.message_reactions;
drop trigger if exists message_reactions_notify_owner_delete on public.message_reactions;
create trigger message_reactions_notify_owner_insert
after insert on public.message_reactions
for each row
when (new.dm_message_id is not null or not public.neis_is_anonymous_circle_message(new.circle_message_id))
execute function public.notify_message_reaction();

-- Preserve the original delete behavior for DMs and ordinary Circles. The
-- reaction notification function deletes the matching inbox item on DELETE.
drop trigger if exists message_reactions_notify_owner_delete on public.message_reactions;
create trigger message_reactions_notify_owner_delete
after delete on public.message_reactions
for each row
when (old.dm_message_id is not null or not public.neis_is_anonymous_circle_message(old.circle_message_id))
execute function public.notify_message_reaction();

-- Other interaction triggers also resolve actor UUIDs to profile names. Keep
-- them intact for ordinary content while suppressing events for Anonymous.
drop trigger if exists reactions_notify_post_owner on public.reactions;
create trigger reactions_notify_post_owner
after insert on public.reactions
for each row
when (not public.neis_is_anonymous_post(new.post_id))
execute function public.notify_post_reaction();

drop trigger if exists reactions_enqueue_author_like_email on public.reactions;
create trigger reactions_enqueue_author_like_email
after insert on public.reactions
for each row
when (not public.neis_is_anonymous_post(new.post_id))
execute function public.enqueue_public_post_like_email();

drop trigger if exists comment_likes_notify on public.comment_likes;
create trigger comment_likes_notify
after insert on public.comment_likes
for each row
when (not public.neis_is_anonymous_comment(new.comment_id))
execute function public.notify_comment_like_interaction();

drop trigger if exists comment_creator_hearts_notify on public.comment_creator_hearts;
create trigger comment_creator_hearts_notify
after insert on public.comment_creator_hearts
for each row
when (not public.neis_is_anonymous_comment(new.comment_id))
execute function public.notify_comment_creator_heart_interaction();

drop trigger if exists posts_broadcast_new_content on public.posts;
create trigger posts_broadcast_new_content
after insert on public.posts
for each row
when (new.circle_id is null or not public.neis_is_anonymous_circle(new.circle_id))
execute function public.broadcast_new_post();

-- The reserved Anonymous Circle is not a public Circle announcement, and its
-- meetings are disabled. Suppress both notification/email fan-outs at source.
drop trigger if exists circles_broadcast_new_content on public.circles;
create trigger circles_broadcast_new_content
after insert on public.circles
for each row
when (coalesce(lower(btrim(new.name)),'') <> 'anonymous')
execute function public.broadcast_new_circle();

drop trigger if exists circle_meetings_broadcast_new_content on public.circle_meetings;
create trigger circle_meetings_broadcast_new_content
after insert on public.circle_meetings
for each row
when (not public.neis_is_anonymous_circle(new.circle_id))
execute function public.broadcast_new_meeting();

drop trigger if exists posts_notify_new on public.posts;

drop trigger if exists comments_notify_reply on public.comments;
create trigger comments_notify_reply
after insert on public.comments
for each row
when (not public.neis_is_anonymous_post(new.post_id))
execute function public.notify_post_comment();

drop trigger if exists comments_notify_edit on public.comments;
create trigger comments_notify_edit
after update of body on public.comments
for each row
when (old.body is distinct from new.body and not public.neis_is_anonymous_post(new.post_id))
execute function public.notify_post_comment_edit();

commit;
notify pgrst,'reload schema';
