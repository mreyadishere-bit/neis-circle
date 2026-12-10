begin;

-- Fail visibly if this Supabase deployment does not expose the documented
-- private Broadcast primitives. Do not silently fall back to raw row changes.
do $verify_realtime$
begin
  if to_regclass('realtime.messages') is null
     or to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null
     or to_regprocedure('realtime.topic()') is null then
    raise exception 'Anonymous private Realtime requires realtime.messages, realtime.send(jsonb,text,text,boolean), and realtime.topic()';
  end if;
end;
$verify_realtime$;

-- Realtime authorization helper. It returns only a boolean and never returns
-- a member UUID, profile, or alias mapping.
create or replace function public.neis_anonymous_chat_realtime_allowed()
returns boolean
language sql
stable
security definer
set search_path=pg_catalog,public,auth,realtime
as $function$
  select auth.uid() is not null
    and exists(
      select 1
      from public.circles c
      join public.circle_anonymous_identities i
        on i.circle_id=c.id and i.user_id=auth.uid()
      join public.circle_members cm
        on cm.circle_id=c.id and cm.user_id=auth.uid()
      where lower(btrim(c.name))='anonymous'
        and realtime.topic()='neis:anonymous-circle:'||c.id::text
        and cm.status in ('active','muted')
    );
$function$;

revoke all on function public.neis_anonymous_chat_realtime_allowed() from public,anon;
grant execute on function public.neis_anonymous_chat_realtime_allowed() to authenticated;

-- Restrictive topic guard ensures any other permissive realtime.messages
-- policy cannot grant access to an Anonymous topic.
drop policy if exists neis_anonymous_chat_topics_require_membership on realtime.messages;
create policy neis_anonymous_chat_topics_require_membership
on realtime.messages as restrictive
for select to authenticated
using (
  realtime.topic() not like 'neis:anonymous-circle:%'
  or (
    extension='broadcast'
    and public.neis_anonymous_chat_realtime_allowed()
  )
);

-- The matching permissive policy grants only private Broadcast delivery to
-- current members who already hold an Anonymous identity.
drop policy if exists neis_anonymous_chat_broadcast_read on realtime.messages;
create policy neis_anonymous_chat_broadcast_read
on realtime.messages
for select to authenticated
using (
  extension='broadcast'
  and public.neis_anonymous_chat_realtime_allowed()
);

-- Broadcast contains only a generic refresh signal. Clients must call
-- neis_anonymous_chat_read() to receive the alias-projected message list.
create or replace function public.neis_anonymous_chat_realtime_notify()
returns trigger
language plpgsql
security definer
set search_path=pg_catalog,public,realtime
as $function$
declare
  target_circle uuid;
  target_message_id bigint;
begin
  if tg_table_name='circle_messages' then
    if tg_op='DELETE' then target_circle:=old.circle_id;
    else target_circle:=new.circle_id;
    end if;
  elsif tg_table_name='message_reactions' then
    if tg_op='DELETE' then target_message_id:=old.circle_message_id;
    else target_message_id:=new.circle_message_id;
    end if;
    if target_message_id is not null then
      select m.circle_id into target_circle
      from public.circle_messages m
      where m.id=target_message_id;
    end if;
  elsif tg_table_name='circle_members' then
    if tg_op='DELETE' then target_circle:=old.circle_id;
    else target_circle:=new.circle_id;
    end if;
  elsif tg_table_name='circle_anonymous_identities' then
    if tg_op='DELETE' then target_circle:=old.circle_id;
    else target_circle:=new.circle_id;
    end if;
  end if;

  if target_circle is not null
     and public.neis_is_anonymous_circle(target_circle) then
    begin
      perform realtime.send(
        payload => jsonb_build_object('kind','refresh'),
        event => 'anonymous_chat_changed',
        topic => 'neis:anonymous-circle:'||target_circle::text,
        private => true
      );
    exception when others then
      -- Realtime is an acceleration layer, not a dependency for message writes.
      -- The client keeps a low-frequency RPC fallback if the broadcast is unavailable.
      raise warning 'Anonymous private Realtime broadcast unavailable: %',sqlerrm;
    end;
  end if;

  if tg_op='DELETE' then return old; end if;
  return new;
end;
$function$;

revoke all on function public.neis_anonymous_chat_realtime_notify() from public,anon,authenticated;

drop trigger if exists neis_anonymous_chat_realtime_messages on public.circle_messages;
create trigger neis_anonymous_chat_realtime_messages
after insert or update or delete on public.circle_messages
for each row execute function public.neis_anonymous_chat_realtime_notify();

drop trigger if exists neis_anonymous_chat_realtime_reactions on public.message_reactions;
create trigger neis_anonymous_chat_realtime_reactions
after insert or delete on public.message_reactions
for each row execute function public.neis_anonymous_chat_realtime_notify();

drop trigger if exists neis_anonymous_chat_realtime_members on public.circle_members;
create trigger neis_anonymous_chat_realtime_members
after insert or update or delete on public.circle_members
for each row execute function public.neis_anonymous_chat_realtime_notify();

drop trigger if exists neis_anonymous_chat_realtime_identities on public.circle_anonymous_identities;
create trigger neis_anonymous_chat_realtime_identities
after insert or delete on public.circle_anonymous_identities
for each row execute function public.neis_anonymous_chat_realtime_notify();

commit;
notify pgrst,'reload schema';
