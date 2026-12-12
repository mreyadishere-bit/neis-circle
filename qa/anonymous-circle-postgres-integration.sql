\set ON_ERROR_STOP on

-- Preserve the established caller-scoped Circle role lookup and its ACL.
begin;
set local role authenticated;
do $circle_role_contract$
declare
  target_circle uuid := '20000000-0000-4000-8000-000000000001';
begin
  if not has_function_privilege('authenticated','public.neis_anonymous_circle_current_role(uuid)','EXECUTE')
     or has_function_privilege('anon','public.neis_anonymous_circle_current_role(uuid)','EXECUTE') then
    raise exception 'anonymous Circle role grants do not restrict execution to authenticated';
  end if;
  perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
  if public.neis_anonymous_circle_current_role(target_circle) is distinct from 'owner' then
    raise exception 'Circle owner role lookup failed';
  end if;
  perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
  if public.neis_anonymous_circle_current_role(target_circle) is distinct from 'admin' then
    raise exception 'active Circle admin role lookup failed';
  end if;
  perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
  if public.neis_anonymous_circle_current_role(target_circle) is distinct from 'admin' then
    raise exception 'muted Circle admin role lookup compatibility changed';
  end if;
  perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
  if public.neis_anonymous_circle_current_role(target_circle) is distinct from 'member' then
    raise exception 'ordinary Circle member role lookup failed';
  end if;
  perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000009',true);
  if public.neis_anonymous_circle_current_role(target_circle) is not null then
    raise exception 'non-member received a Circle role';
  end if;
end;
$circle_role_contract$;
commit;

-- Verify that every broadcast function attached by the following trigger
-- migration exists before exercising post notifications.
do $broadcast_function_contract$
begin
  if to_regclass('public.notification_broadcast_settings') is null
     or to_regprocedure('public.get_notification_broadcast_settings()') is null
     or to_regprocedure('public.set_notification_broadcast_setting(text,boolean,boolean)') is null
     or not has_function_privilege('authenticated','public.get_notification_broadcast_settings()','EXECUTE')
     or has_function_privilege('anon','public.get_notification_broadcast_settings()','EXECUTE')
     or not has_function_privilege('authenticated','public.set_notification_broadcast_setting(text,boolean,boolean)','EXECUTE')
     or has_function_privilege('anon','public.set_notification_broadcast_setting(text,boolean,boolean)','EXECUTE') then
    raise exception 'notification broadcast settings table or protected RPCs were not restored';
  end if;

  if to_regprocedure('public.broadcast_new_post()') is null
     or to_regprocedure('public.broadcast_new_circle()') is null
     or to_regprocedure('public.broadcast_new_meeting()') is null then
    raise exception 'legacy notification broadcast functions were not restored';
  end if;
end;
$broadcast_function_contract$;

-- Exercise the restored legacy post broadcaster and the Anonymous trigger guard.
insert into public.notification_broadcast_settings(event_key,site_enabled,email_enabled)
values ('new_public_post',true,false),('new_circle_post',true,false)
on conflict (event_key) do update
  set site_enabled=excluded.site_enabled,email_enabled=excluded.email_enabled;

insert into public.posts(id,circle_id,author_id,kind,title,body) values
 ('30000000-0000-4000-8000-000000000003',null,'10000000-0000-4000-8000-000000000006','Discussion','Public broadcast test','Public body'),
 ('30000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000006','Discussion','Ordinary Circle broadcast test','Circle body'),
 ('30000000-0000-4000-8000-000000000005','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000006','Discussion','Anonymous broadcast test','Must not notify');

do $post_broadcast_contract$
begin
  if not exists (
    select 1 from public.notifications
    where entity_type='post'
      and entity_id='30000000-0000-4000-8000-000000000003'
      and type='new_post'
      and user_id='10000000-0000-4000-8000-000000000002'
  ) then
    raise exception 'public post broadcast regression';
  end if;

  if not exists (
    select 1 from public.notifications
    where entity_type='post'
      and entity_id='30000000-0000-4000-8000-000000000004'
      and type='circle_post'
      and user_id='10000000-0000-4000-8000-000000000002'
  ) then
    raise exception 'ordinary Circle post broadcast regression';
  end if;

  if exists (
    select 1 from public.notifications
    where entity_type='post'
      and entity_id='30000000-0000-4000-8000-000000000005'
  ) then
    raise exception 'Anonymous post broadcast leaked actor/post identity';
  end if;
end;
$post_broadcast_contract$;

-- A newly created public Circle must notify other users in the site inbox.
insert into public.circles(id,owner_id,name,description,category,privacy)
values (
  '20000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000006',
  'Notification contract circle',
  'Public Circle broadcast test',
  'Community',
  'public'
);

do $new_circle_broadcast_contract$
begin
  if not exists (
    select 1 from public.notifications n
    where n.user_id='10000000-0000-4000-8000-000000000002'
      and n.type='new_circle'
      and n.entity_type='circle'
      and n.entity_id='20000000-0000-4000-8000-000000000003'
      and n.actor_id='10000000-0000-4000-8000-000000000006'
      and n.title='New Circle: Notification contract circle'
      and n.body='Public Circle broadcast test'
      and n.route='circles/20000000-0000-4000-8000-000000000003/home'
  ) then
    raise exception 'new public Circle did not create an in-site notification for other users';
  end if;

  if exists (
    select 1 from public.notifications n
    where n.entity_type='circle'
      and n.entity_id='20000000-0000-4000-8000-000000000003'
      and n.user_id='10000000-0000-4000-8000-000000000006'
  ) then
    raise exception 'Circle creator received a notification for their own Circle';
  end if;

  if not exists (
    select 1 from public.notification_broadcast_settings
    where event_key='new_circle' and site_enabled=true
  ) then
    raise exception 'new Circle in-site broadcasts are disabled';
  end if;
end;
$new_circle_broadcast_contract$;

-- Insert sensitive rows after the privacy policies are installed.
insert into public.reports(
  id,status,target_type,target_id,reason,details,reporter_id,
  reported_user_id_snapshot,reported_display_name_snapshot,reported_username_snapshot,
  reported_email_snapshot,reported_content_snapshot
) values (
  '90000000-0000-4000-8000-000000000001','open','circle_message','1001',
  'test report','reported in Anonymous',
  '10000000-0000-4000-8000-000000000004',
  '10000000-0000-4000-8000-000000000006',
  'Historical Author','historical-author','historical-author@example.test',
  'Private anonymous content'
);

insert into storage.objects(bucket_id,name,owner_id) values
 ('circle-audio','10000000-0000-4000-8000-000000000004/20000000-0000-4000-8000-000000000001/anon.webm','10000000-0000-4000-8000-000000000004'),
 ('circle-audio','10000000-0000-4000-8000-000000000004/20000000-0000-4000-8000-000000000002/normal.webm','10000000-0000-4000-8000-000000000004');

-- An unauthenticated PostgREST role cannot discover the Anonymous Circle,
-- its members/messages, or execute any authenticated identity/chat RPC.
begin;
set local role anon;
select set_config('realtime.topic','neis:anonymous-circle:20000000-0000-4000-8000-000000000001',true);
do $anon_role_privacy$
begin
  if exists(select 1 from public.circles where name='Anonymous') then
    raise exception 'anon role discovered the Anonymous Circle';
  end if;
  if exists(select 1 from public.circle_members where circle_id='20000000-0000-4000-8000-000000000001') then
    raise exception 'anon role discovered Anonymous memberships';
  end if;
  if exists(select 1 from public.circle_messages where circle_id='20000000-0000-4000-8000-000000000001') then
    raise exception 'anon role discovered Anonymous messages';
  end if;
  if exists(select 1 from public.posts where circle_id='20000000-0000-4000-8000-000000000001') then
    raise exception 'anon role discovered Anonymous posts';
  end if;
  if has_table_privilege('anon','public.circle_anonymous_identities','SELECT')
     or has_table_privilege('anon','public.circle_anonymous_identity_options','SELECT') then
    raise exception 'anon role has direct access to private alias tables';
  end if;
  if has_function_privilege('anon','public.neis_anonymous_chat_read(integer)','EXECUTE')
     or has_function_privilege('anon','public.neis_anonymous_identity_options()','EXECUTE')
     or has_function_privilege('anon','public.neis_main_admin_lookup_anonymous_id(text)','EXECUTE') then
    raise exception 'anon role can execute authenticated Anonymous identity/chat RPCs';
  end if;
  if exists(select 1 from realtime.messages where topic=realtime.topic()) then
    raise exception 'anon role read private Anonymous Realtime Broadcast rows';
  end if;
end;
$anon_role_privacy$;
commit;

-- A member can use the projected API but cannot query UUID-bearing rows directly.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
do $member_privacy$
declare
  history jsonb;
  sent jsonb;
  edited jsonb;
  reacted jsonb;
  deleted_result jsonb;
  own_id text;
  message_id bigint;
  visible_count integer;
  affected_rows integer;
begin
  if exists(select 1 from public.circles where name='Anonymous') then
    raise exception 'raw circles API exposed the Anonymous Circle';
  end if;
  if exists(select 1 from public.circle_members where circle_id='20000000-0000-4000-8000-000000000001') then
    raise exception 'raw circle_members API exposed Anonymous memberships';
  end if;
  if exists(select 1 from public.circle_messages where circle_id='20000000-0000-4000-8000-000000000001') then
    raise exception 'raw circle_messages API exposed Anonymous message rows';
  end if;
  if exists(select 1 from public.posts where circle_id='20000000-0000-4000-8000-000000000001') then
    raise exception 'raw posts API exposed Anonymous posts';
  end if;
  if exists(select 1 from public.comments c join public.posts p on p.id=c.post_id
            where p.circle_id='20000000-0000-4000-8000-000000000001') then
    raise exception 'raw comments API exposed Anonymous comments';
  end if;
  if exists(select 1 from public.message_reactions mr join public.circle_messages m on m.id=mr.circle_message_id
            where m.circle_id='20000000-0000-4000-8000-000000000001') then
    raise exception 'raw message reactions API exposed Anonymous reactors';
  end if;
  if exists(select 1 from public.reactions r join public.posts p on p.id=r.post_id
            where p.circle_id='20000000-0000-4000-8000-000000000001') then
    raise exception 'raw post reactions API exposed Anonymous reactors';
  end if;
  if exists(select 1 from public.comment_likes cl join public.comments c on c.id=cl.comment_id
            join public.posts p on p.id=c.post_id
            where p.circle_id='20000000-0000-4000-8000-000000000001') then
    raise exception 'raw comment likes API exposed Anonymous reactors';
  end if;
  if exists(select 1 from public.comment_creator_hearts ch join public.comments c on c.id=ch.comment_id
            join public.posts p on p.id=c.post_id
            where p.circle_id='20000000-0000-4000-8000-000000000001') then
    raise exception 'raw creator hearts API exposed Anonymous identities';
  end if;
  if has_table_privilege('authenticated','public.circle_anonymous_identities','SELECT')
     or has_table_privilege('authenticated','public.circle_anonymous_identity_options','SELECT') then
    raise exception 'authenticated role has direct access to private alias tables';
  end if;

  -- Direct writes that would let a client impersonate a member or inject a UUID
  -- must fail; mutations are available only through permission-checking RPCs.
  begin
    insert into public.circle_messages(circle_id,sender_id,body)
    values('20000000-0000-4000-8000-000000000001',auth.uid(),'raw insert attempt');
    raise exception 'direct Anonymous circle_messages insert was accepted';
  exception when insufficient_privilege then null;
  end;
  update public.circle_members set role='admin'
  where circle_id='20000000-0000-4000-8000-000000000001'
    and user_id='10000000-0000-4000-8000-000000000005';
  get diagnostics affected_rows = row_count;
  if affected_rows<>0 then
    raise exception 'direct Anonymous circle_members role update changed % rows',affected_rows;
  end if;

  delete from public.circle_messages
  where circle_id='20000000-0000-4000-8000-000000000001' and id=1001;
  get diagnostics affected_rows = row_count;
  if affected_rows<>0 then
    raise exception 'direct Anonymous circle_messages delete removed % rows',affected_rows;
  end if;

  history:=public.neis_anonymous_chat_read(50);
  if jsonb_typeof(history)<>'array' or jsonb_array_length(history)<1 then
    raise exception 'alias-projected chat history is empty';
  end if;
  if not exists(
    select 1 from jsonb_array_elements(history) item
    where item ? 'anonymous_id' and not (item ? 'sender_id') and not (item ? 'user_id')
  ) then
    raise exception 'chat history did not return an alias-only message object';
  end if;
  if history::text ~* '"sender_id"|"pinned_by"|"user_id"' then
    raise exception 'chat history contains a raw identity field';
  end if;

  -- Ordinary members cannot call the admin directory; own identity comes from
  -- the self-only membership RPC.
  begin
    perform public.neis_anonymous_member_directory();
    raise exception 'ordinary member unexpectedly accessed the member directory';
  exception when insufficient_privilege then null;
  end;
  own_id:=public.neis_anonymous_my_membership()->>'anonymous_id';
  if own_id is null or length(own_id)<>3 then
    raise exception 'self-only membership RPC did not return the member alias';
  end if;

  sent:=public.neis_anonymous_chat_send('Integration test message',null);
  if sent is null or sent->>'anonymous_id'<>own_id then
    raise exception 'chat send did not return the sender alias';
  end if;
  if sent ? 'sender_id' or sent ? 'user_id' or sent ? 'pinned_by' then
    raise exception 'chat send returned a raw identity field';
  end if;
  message_id:=(sent->>'id')::bigint;
  if not exists(
    select 1 from public.notifications n
    where n.user_id='10000000-0000-4000-8000-000000000002'
      and n.type='circle_message'
      and n.entity_type='circle_message'
      and n.entity_id=message_id::text
      and n.actor_id is null
      and n.title='New message in Anonymous'
      and n.body='A new anonymous message is waiting.'
      and n.route='circles/20000000-0000-4000-8000-000000000001/chat?message='||message_id::text
  ) then
    raise exception 'Anonymous message did not create a generic notification for active members';
  end if;
  if exists(
    select 1 from public.notifications n
    where n.user_id='10000000-0000-4000-8000-000000000004'
      and n.type='circle_message'
      and n.entity_id=message_id::text
  ) then
    raise exception 'Anonymous sender received a notification for their own message';
  end if;

  edited:=public.neis_anonymous_chat_edit(message_id,'Edited integration test message');
  if edited->>'body'<>'Edited integration test message' then
    raise exception 'alias-safe message edit failed';
  end if;
  reacted:=public.neis_anonymous_chat_toggle_reaction(message_id,'🔥');
  if reacted is null or reacted ? 'user_id' then
    raise exception 'alias-safe reaction API failed or exposed user identity';
  end if;

  deleted_result:=public.neis_anonymous_chat_delete(message_id);
  if deleted_result->>'id'<>message_id::text or deleted_result->>'deleted'<>'true' then
    raise exception 'Anonymous delete did not return a minimal deletion acknowledgement';
  end if;
  if exists(
    select 1 from jsonb_array_elements(public.neis_anonymous_chat_read(50)) item
    where item->>'id'=message_id::text
  ) then
    raise exception 'deleted Anonymous message remained in chat history';
  end if;
  if not exists(
    select 1 from public.circle_messages
    where id=message_id and deleted_at is not null and body='[deleted]'
  ) then
    raise exception 'Anonymous delete did not preserve the standard internal tombstone';
  end if;

  perform set_config('realtime.topic','neis:anonymous-circle:20000000-0000-4000-8000-000000000001',true);
  select count(*) into visible_count from realtime.messages
  where topic=realtime.topic() and extension='broadcast';
  if visible_count<1 or not public.neis_anonymous_chat_realtime_allowed() then
    raise exception 'active member could not read private Anonymous Broadcast after delete';
  end if;

  if exists(select 1 from storage.objects
            where bucket_id='circle-audio'
              and name like '%/20000000-0000-4000-8000-000000000001/%') then
    raise exception 'Anonymous voice object was directly visible';
  end if;
  if not exists(select 1 from storage.objects
                where bucket_id='circle-audio'
                  and name like '%/20000000-0000-4000-8000-000000000002/%') then
    raise exception 'ordinary Circle audio behavior was not preserved';
  end if;

  select count(*) into visible_count
  from public.profile_visible_circles('10000000-0000-4000-8000-000000000001')
  where lower(name)='anonymous';
  if visible_count<>0 then
    raise exception 'profile-visible Circle lookup exposed Anonymous membership';
  end if;

  begin
    perform public.neis_circle_edit_message(1001,'attempt raw edit');
    raise exception 'legacy raw edit RPC unexpectedly accepted an Anonymous message';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.pin_circle_message(1001,null);
    raise exception 'legacy raw pin RPC unexpectedly accepted an Anonymous message';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.get_circle_poll_option_voters(
      '50000000-0000-4000-8000-000000000001',
      '60000000-0000-4000-8000-000000000001'
    );
    raise exception 'legacy poll voter RPC unexpectedly accepted an Anonymous poll';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.update_circle_banner('20000000-0000-4000-8000-000000000001',null);
    raise exception 'legacy Circle composite RPC unexpectedly returned Anonymous identity';
  exception when insufficient_privilege then null;
  end;
end;
$member_privacy$;
commit;

-- A platform admin may moderate the report but does not learn the reported account.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000008',true);
do $non_main_admin_report$
declare
  report_row record;
  rows_visible integer;
begin
  select count(*) into rows_visible from public.reports;
  if rows_visible<>0 then
    raise exception 'non-main admin read the raw Anonymous report row';
  end if;
  select * into report_row
  from public.admin_report_details()
  where target_type='circle_message' and target_id='1001';
  if not found then raise exception 'admin report details did not preserve moderation access'; end if;
  if report_row.reported_user_id is not null
     or report_row.reported_display_name is not null
     or report_row.reported_username is not null
     or report_row.reported_email is not null
     or report_row.reported_phone is not null
     or report_row.reported_email_verified
     or report_row.reported_phone_validated then
    raise exception 'non-main admin received real identity data for an Anonymous report';
  end if;
end;
$non_main_admin_report$;
commit;

-- The main admin alone can resolve an alias to its account identity.
begin;
select set_config('qa.lookup_alias',(
  select anonymous_id from public.circle_anonymous_identities
  where user_id='10000000-0000-4000-8000-000000000005'
),true);
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
do $lookup_denied$
begin
  begin
    perform public.neis_main_admin_lookup_anonymous_id(current_setting('qa.lookup_alias'));
    raise exception 'Circle admin unexpectedly resolved an Anonymous identity';
  exception when insufficient_privilege then null;
  end;
end;
$lookup_denied$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','25b556a3-ec6f-49e7-ac6c-1b09720e3bfd',true);
do $lookup_allowed$
declare result jsonb;
begin
  result:=public.neis_main_admin_lookup_anonymous_id(current_setting('qa.lookup_alias'));
  if result->>'email'<>'member-b@example.test'
     or result->>'user_id'<>'10000000-0000-4000-8000-000000000005' then
    raise exception 'main-admin alias lookup returned the wrong account';
  end if;
end;
$lookup_allowed$;
commit;

-- Active Circle admins can manage the alias-only directory; muted admins cannot.
begin;
select set_config('qa.target_alias',(
  select anonymous_id from public.circle_anonymous_identities
  where user_id='10000000-0000-4000-8000-000000000005'
),true);
select set_config('qa.owner_alias',(
  select anonymous_id from public.circle_anonymous_identities
  where user_id='10000000-0000-4000-8000-000000000001'
),true);
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
do $active_manager$
declare
  target_alias text:=current_setting('qa.target_alias');
  owner_alias text:=current_setting('qa.owner_alias');
  changed boolean;
begin
  if not exists(select 1 from public.neis_anonymous_member_directory() where anonymous_id=target_alias) then
    raise exception 'alias-only member directory omitted an active member';
  end if;
  if public.neis_anonymous_member_set_role(target_alias,'admin')<>'admin' then
    raise exception 'member promotion did not succeed';
  end if;
  perform public.neis_anonymous_member_set_role(target_alias,'member');
  changed:=public.neis_anonymous_member_remove(target_alias);
  if not changed then raise exception 'member removal did not report success'; end if;
  begin
    perform public.neis_anonymous_member_set_role(owner_alias,'member');
    raise exception 'Circle owner identity was not protected';
  exception when insufficient_privilege then null;
  end;
end;
$active_manager$;
reset role;
do $identity_reserved_after_remove$
begin
  if not exists(
    select 1 from public.circle_anonymous_identities
    where user_id='10000000-0000-4000-8000-000000000005'
      and anonymous_id=current_setting('qa.target_alias')
  ) then
    raise exception 'member removal deleted or changed the permanent alias';
  end if;
end;
$identity_reserved_after_remove$;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000005',true);
do $member_rejoin$
declare joined_alias text;
begin
  select anonymous_id into joined_alias from public.neis_anonymous_join();
  if joined_alias<>current_setting('qa.target_alias') then
    raise exception 'rejoin did not restore the original alias';
  end if;
end;
$member_rejoin$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
do $muted_admin$
begin
  begin
    perform public.neis_anonymous_member_directory();
    raise exception 'muted Circle admin retained member-management access';
  exception when insufficient_privilege then null;
  end;
end;
$muted_admin$;
commit;

-- A joined account with no alias must still be recognized as a member.
insert into public.circle_members(circle_id,user_id,role,status)
values('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000009','member','active');

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000009',true);
do $membership_without_alias$
declare membership jsonb;
begin
  membership:=public.neis_anonymous_my_membership();
  if membership->>'is_member'<>'true'
     or membership->>'status'<>'active'
     or membership->>'role'<>'member'
     or membership->>'anonymous_id' is not null then
    raise exception 'active membership without an alias was not recognized independently';
  end if;
end;
$membership_without_alias$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000009',true);
select (public.neis_anonymous_identity_options())[1] as expired_choice \gset
commit;

update public.circle_anonymous_identity_options
set issued_at=now()-interval '16 minutes'
where circle_id='20000000-0000-4000-8000-000000000001'
  and user_id='10000000-0000-4000-8000-000000000009'
  and anonymous_id=:'expired_choice';

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000009',true);
select set_config('qa.expired_choice',:'expired_choice',true);
do $choice_tokens$
declare
  offered text[];
  chosen text;
  rejoined text;
begin
  begin
    perform public.neis_anonymous_identity_choose(current_setting('qa.expired_choice'));
    raise exception 'expired anonymous ID offer was accepted';
  exception when invalid_parameter_value then null;
  end;

  offered:=public.neis_anonymous_identity_options();
  if cardinality(offered)<>6 then
    raise exception 'new member did not receive exactly six available ID choices';
  end if;
  chosen:=public.neis_anonymous_identity_choose(offered[1]);
  if chosen<>offered[1] then raise exception 'identity choice did not persist'; end if;
  if not public.neis_anonymous_leave() then raise exception 'intentional leave failed'; end if;
  select anonymous_id into rejoined from public.neis_anonymous_join();
  if rejoined<>chosen then raise exception 'leave/rejoin did not retain the assigned alias'; end if;
  begin
    perform public.neis_anonymous_identity_choose(offered[2]);
    raise exception 'an assigned alias was not immutable';
  exception when insufficient_privilege then null;
  end;
end;
$choice_tokens$;
commit;

-- Private topics admit current members only; platform-admin status is not a bypass.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000008',true);
select set_config('realtime.topic','neis:anonymous-circle:20000000-0000-4000-8000-000000000001',true);
do $realtime_denied$
declare rows_visible integer;
begin
  if public.neis_anonymous_chat_realtime_allowed() then
    raise exception 'non-member unexpectedly authorized for the private topic';
  end if;
  select count(*) into rows_visible from realtime.messages where topic=realtime.topic();
  if rows_visible<>0 then raise exception 'non-member read private Anonymous Broadcast rows'; end if;
end;
$realtime_denied$;
commit;

-- Preserve ordinary Circle message and membership notification behavior.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
do $ordinary_circle$
declare new_message_id bigint;
begin
  insert into public.circle_messages(circle_id,sender_id,body)
  values('20000000-0000-4000-8000-000000000002',auth.uid(),'Ordinary Circle message')
  returning id into new_message_id;
  if new_message_id is null then raise exception 'ordinary Circle message insert failed'; end if;
  if (select count(*) from public.circle_messages
      where circle_id='20000000-0000-4000-8000-000000000002')<1 then
    raise exception 'ordinary Circle message read behavior was not preserved';
  end if;
end;
$ordinary_circle$;
commit;

insert into public.circle_members(circle_id,user_id,role,status)
values('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000008','member','active')
on conflict do nothing;

do $trigger_privacy$
begin
  if exists(
    select 1 from qa.trigger_audit
    where trigger_name in ('notify_circle_chat_message','notify_circle_membership_change')
      and table_name in ('circle_messages','circle_members')
      and operation in ('INSERT','DELETE')
  ) then
    -- Only ordinary Circle activity above should have entered this audit table.
    if not exists(select 1 from public.circle_messages where circle_id='20000000-0000-4000-8000-000000000002') then
      raise exception 'notification audit has no ordinary Circle event to preserve';
    end if;
  end if;
  if not exists(
    select 1 from qa.trigger_audit
    where trigger_name='notify_circle_chat_message' and table_name='circle_messages' and operation='INSERT'
  ) then
    raise exception 'ordinary Circle chat notification trigger did not run';
  end if;
  if (select count(*) from qa.trigger_audit
      where trigger_name='notify_circle_chat_message' and table_name='circle_messages')<>1 then
    raise exception 'Anonymous chat invoked the ordinary Circle identity notification trigger';
  end if;
  if (select count(*) from qa.trigger_audit
      where trigger_name='notify_circle_membership_change' and table_name='circle_members')<>1 then
    raise exception 'Anonymous membership invoked the legacy identity notification trigger';
  end if;
end;
$trigger_privacy$;

do $generic_realtime_payload$
begin
  if not exists(
    select 1 from realtime.messages
    where topic='neis:anonymous-circle:20000000-0000-4000-8000-000000000001'
      and extension='broadcast'
      and event='anonymous_chat_changed'
      and payload='{"kind":"refresh"}'::jsonb
      and is_private=true
  ) then
    raise exception 'private Realtime did not emit the generic identity-free refresh payload';
  end if;
  if exists(
    select 1 from realtime.messages
    where topic='neis:anonymous-circle:20000000-0000-4000-8000-000000000001'
      and (payload ? 'user_id' or payload ? 'sender_id' or payload ? 'anonymous_id')
  ) then
    raise exception 'private Realtime payload contains an identity field';
  end if;
end;
$generic_realtime_payload$;

select 'ANONYMOUS_POSTGRES_RLS_RPC_REALTIME_INTEGRATION=PASS' as result;
