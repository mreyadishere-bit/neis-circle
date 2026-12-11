begin;

-- Membership is the circle_members row. The anonymous alias is a separate,
-- permanent identity which may still be unassigned on first entry.
-- Existing installations may still have the earlier table-returning contract.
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
  member_role text;
  own_alias text;
begin
  if actor is null then
    raise exception 'authentication_required' using errcode='42501';
  end if;

  target_circle:=public.neis_anonymous_circle_id();

  select cm.status::text,cm.role::text,i.anonymous_id
    into member_status,member_role,own_alias
  from public.circle_members cm
  left join public.circle_anonymous_identities i
    on i.circle_id=cm.circle_id and i.user_id=cm.user_id
  where cm.circle_id=target_circle
    and cm.user_id=actor
    and cm.status in ('active','muted')
  limit 1;

  if member_status is null then
    return jsonb_build_object(
      'is_member',false,
      'status',null,
      'role',null,
      'anonymous_id',null
    );
  end if;

  return jsonb_build_object(
    'is_member',true,
    'status',member_status,
    'role',member_role,
    'anonymous_id',own_alias
  );
end;
$function$;

revoke all on function public.neis_anonymous_my_membership() from public,anon;
grant execute on function public.neis_anonymous_my_membership() to authenticated;

-- Keep the standard Circle notification category, target route and preference
-- handling, but only use generic copy. No sender, alias, profile or message
-- preview is inserted into the notification or the resulting push outbox.
create or replace function public.notify_anonymous_circle_chat_message()
returns trigger
language plpgsql
security definer
set search_path=pg_catalog,public
as $function$
begin
  insert into public.notifications(
    user_id,type,title,body,entity_type,entity_id,route
  )
  select
    cm.user_id,
    'circle_message',
    'New message in Anonymous',
    'A new anonymous message is waiting.',
    'circle_message',
    new.id::text,
    'circles/'||new.circle_id::text||'/chat?message='||new.id::text
  from public.circle_members cm
  where cm.circle_id=new.circle_id
    and cm.status='active'
    and cm.user_id<>new.sender_id
    and not exists(
      select 1 from public.notifications n
      where n.user_id=cm.user_id
        and n.type='circle_message'
        and n.entity_type='circle_message'
        and n.entity_id=new.id::text
    );

  return new;
end;
$function$;

revoke all on function public.notify_anonymous_circle_chat_message() from public,anon,authenticated;

drop trigger if exists circle_messages_notify_anonymous_members on public.circle_messages;
create trigger circle_messages_notify_anonymous_members
after insert on public.circle_messages
for each row
when (public.neis_is_anonymous_circle(new.circle_id))
execute function public.notify_anonymous_circle_chat_message();

commit;
notify pgrst,'reload schema';
