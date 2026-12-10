begin;

-- Central predicate used by RLS policies. It reveals only whether a Circle is
-- the reserved Anonymous Circle; it never returns an account or member identity.
create or replace function public.neis_is_anonymous_circle(p_circle_id uuid)
returns boolean
language sql stable security definer
set search_path=pg_catalog,public
as $function$
  select coalesce(exists(
    select 1 from public.circles c
    where c.id=p_circle_id and lower(btrim(c.name))='anonymous'
  ),false);
$function$;
revoke all on function public.neis_is_anonymous_circle(uuid) from public,anon;
grant execute on function public.neis_is_anonymous_circle(uuid) to anon,authenticated;

create or replace function public.neis_is_anonymous_post(p_post_id uuid)
returns boolean language sql stable security definer
set search_path=pg_catalog,public
as $function$
  select coalesce(exists(
    select 1 from public.posts p
    where p.id=p_post_id and public.neis_is_anonymous_circle(p.circle_id)
  ),false);
$function$;

create or replace function public.neis_is_anonymous_comment(p_comment_id uuid)
returns boolean language sql stable security definer
set search_path=pg_catalog,public
as $function$
  select coalesce(exists(
    select 1 from public.comments cm
    join public.posts p on p.id=cm.post_id
    where cm.id=p_comment_id and public.neis_is_anonymous_circle(p.circle_id)
  ),false);
$function$;

create or replace function public.neis_is_anonymous_circle_message(p_message_id bigint)
returns boolean language sql stable security definer
set search_path=pg_catalog,public
as $function$
  select coalesce(exists(
    select 1 from public.circle_messages m
    where m.id=p_message_id and public.neis_is_anonymous_circle(m.circle_id)
  ),false);
$function$;

revoke all on function public.neis_is_anonymous_post(uuid) from public,anon;
revoke all on function public.neis_is_anonymous_comment(uuid) from public,anon;
revoke all on function public.neis_is_anonymous_circle_message(bigint) from public,anon;
grant execute on function public.neis_is_anonymous_post(uuid) to anon,authenticated;
grant execute on function public.neis_is_anonymous_comment(uuid) to anon,authenticated;
grant execute on function public.neis_is_anonymous_circle_message(bigint) to authenticated;

-- A member can retrieve only their own Anonymous membership metadata without
-- receiving any other member's user_id or profile.
create or replace function public.neis_anonymous_my_membership()
returns table(circle_id uuid, role text, status text, joined_at timestamptz, anonymous_id text)
language sql stable security definer
set search_path=pg_catalog,public,auth
as $function$
  select c.id,
    coalesce(cm.role::text,'owner'),
    coalesce(cm.status::text,'active'),
    coalesce(cm.joined_at,c.created_at),
    i.anonymous_id
  from public.circles c
  left join public.circle_members cm
    on cm.circle_id=c.id and cm.user_id=auth.uid()
  left join public.circle_anonymous_identities i
    on i.circle_id=c.id and i.user_id=auth.uid()
  where lower(btrim(c.name))='anonymous'
    and (c.owner_id=auth.uid() or cm.status in ('active','muted'));
$function$;

create or replace function public.neis_anonymous_join()
returns table(circle_id uuid, role text, status text, joined_at timestamptz, anonymous_id text)
language plpgsql volatile security definer
set search_path=pg_catalog,public,auth
as $function$
declare
  actor uuid:=auth.uid();
  target_circle uuid;
  owner_user uuid;
  member_status text;
begin
  if actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if not public.account_is_allowed(actor) then raise exception 'account_access_disabled' using errcode='42501'; end if;
  target_circle:=public.neis_anonymous_circle_id();
  select c.owner_id into owner_user from public.circles c where c.id=target_circle;

  insert into public.circle_members(circle_id,user_id,role,status)
  values(target_circle,actor,case when owner_user=actor then 'owner' else 'member' end,'active')
  on conflict(circle_id,user_id) do nothing;

  select m.status::text into member_status
  from public.circle_members m where m.circle_id=target_circle and m.user_id=actor;
  if member_status is null or member_status not in ('active','muted') then
    raise exception 'anonymous_membership_not_allowed' using errcode='42501';
  end if;

  return query select m.circle_id,m.role::text,m.status::text,m.joined_at,i.anonymous_id
    from public.circle_members m
    left join public.circle_anonymous_identities i
      on i.circle_id=m.circle_id and i.user_id=m.user_id
    where m.circle_id=target_circle and m.user_id=actor;
end;
$function$;

create or replace function public.neis_anonymous_leave()
returns boolean
language plpgsql volatile security definer
set search_path=pg_catalog,public,auth
as $function$
declare
  actor uuid:=auth.uid();
  target_circle uuid;
  owner_user uuid;
begin
  if actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  target_circle:=public.neis_anonymous_circle_id();
  select c.owner_id into owner_user from public.circles c where c.id=target_circle;
  if owner_user=actor then raise exception 'circle_owner_cannot_leave' using errcode='42501'; end if;
  delete from public.circle_members where circle_id=target_circle and user_id=actor;
  return found;
end;
$function$;

create or replace function public.neis_anonymous_member_count()
returns integer
language sql stable security definer
set search_path=pg_catalog,public
as $function$
  select count(*)::integer
  from (
    select cm.user_id
    from public.circle_members cm
    where cm.circle_id=public.neis_anonymous_circle_id()
      and cm.status in ('active','muted')
    union
    select c.owner_id
    from public.circles c
    where c.id=public.neis_anonymous_circle_id() and c.owner_id is not null
  ) active_members;
$function$;

create or replace function public.neis_anonymous_circle_info()
returns table(
  id uuid,
  name text,
  description text,
  category text,
  privacy text,
  banner_url text,
  created_at timestamptz,
  is_owner boolean,
  member_count integer
)
language sql stable security definer
set search_path=pg_catalog,public,auth
as $function$
  select c.id,c.name,c.description,c.category,c.privacy,c.banner_url,c.created_at,
    (c.owner_id=auth.uid()),
    public.neis_anonymous_member_count()
  from public.circles c
  where c.id=public.neis_anonymous_circle_id();
$function$;

revoke all on function public.neis_anonymous_circle_info() from public,anon;
grant execute on function public.neis_anonymous_circle_info() to authenticated;

revoke all on function public.neis_anonymous_my_membership() from public,anon;
revoke all on function public.neis_anonymous_join() from public,anon;
revoke all on function public.neis_anonymous_leave() from public,anon;
revoke all on function public.neis_anonymous_member_count() from public,anon;
grant execute on function public.neis_anonymous_my_membership() to authenticated;
grant execute on function public.neis_anonymous_join() to authenticated;
grant execute on function public.neis_anonymous_leave() to authenticated;
grant execute on function public.neis_anonymous_member_count() to authenticated;

-- Do not expose circles.owner_id for Anonymous through the ordinary table API.
alter table public.circles enable row level security;
drop policy if exists circles_block_anonymous_identity on public.circles;
create policy circles_block_anonymous_identity
on public.circles as restrictive for select to anon,authenticated
using (not public.neis_is_anonymous_circle(id));

drop policy if exists circles_block_anonymous_direct_writes on public.circles;
create policy circles_block_anonymous_direct_writes
on public.circles as restrictive for all to authenticated
using (not public.neis_is_anonymous_circle(id))
with check (not public.neis_is_anonymous_circle(id));

-- No raw membership row from Anonymous may be selected, even by a platform
-- administrator. The alias-only directory is the sole member-list endpoint.
alter table public.circle_members enable row level security;
do $drop_circle_member_select$
declare p record;
begin
  for p in select policyname from pg_policies
    where schemaname='public' and tablename='circle_members' and cmd in ('SELECT','ALL')
  loop
    execute format('drop policy %I on public.circle_members',p.policyname);
  end loop;
end
$drop_circle_member_select$;
create policy circle_members_select_non_anonymous
on public.circle_members for select to authenticated
using (
  not public.neis_is_anonymous_circle(circle_id)
  and (user_id=auth.uid() or public.neis_circle_can_read_members(circle_id))
);

-- Restrictive policy ANDs with every existing write policy, preventing direct
-- UUID-based membership mutations for Anonymous while preserving other Circles.
drop policy if exists circle_members_block_anonymous_direct_writes on public.circle_members;
create policy circle_members_block_anonymous_direct_writes
on public.circle_members as restrictive for all to authenticated
using (not public.neis_is_anonymous_circle(circle_id))
with check (not public.neis_is_anonymous_circle(circle_id));

-- Raw Circle messages are available only for ordinary Circles. Anonymous
-- messages must use the future alias-projected RPC; realtime row payloads are
-- blocked by the same RLS rule.
alter table public.circle_messages enable row level security;
do $drop_circle_message_policies$
declare p record;
begin
  for p in select policyname from pg_policies
    where schemaname='public' and tablename='circle_messages'
  loop
    execute format('drop policy %I on public.circle_messages',p.policyname);
  end loop;
end
$drop_circle_message_policies$;

create policy circle_messages_select_non_anonymous
on public.circle_messages for select to authenticated
using (
  not public.neis_is_anonymous_circle(circle_id)
  and (public.circle_role(circle_id) is not null or exists(select 1 from public.circles c where c.id=circle_messages.circle_id and c.owner_id=auth.uid()) or public.is_admin())
);

create policy circle_messages_insert_non_anonymous
on public.circle_messages for insert to authenticated
with check (
  not public.neis_is_anonymous_circle(circle_id)
  and sender_id=auth.uid()
  and (
    exists(
      select 1 from public.circle_members cm
      where cm.circle_id=circle_messages.circle_id
        and cm.user_id=auth.uid() and cm.status='active'
    )
    or exists(select 1 from public.circles c where c.id=circle_messages.circle_id and c.owner_id=auth.uid())
    or public.is_admin()
  )
);

create policy circle_messages_update_non_anonymous
on public.circle_messages for update to authenticated
using (
  not public.neis_is_anonymous_circle(circle_id)
  and (
    sender_id=auth.uid()
    or public.circle_role(circle_id) in ('owner','admin','moderator')
    or exists(select 1 from public.circles c where c.id=circle_messages.circle_id and c.owner_id=auth.uid())
    or public.is_admin()
  )
)
with check (
  not public.neis_is_anonymous_circle(circle_id)
  and (
    sender_id=auth.uid()
    or public.circle_role(circle_id) in ('owner','admin','moderator')
    or exists(select 1 from public.circles c where c.id=circle_messages.circle_id and c.owner_id=auth.uid())
    or public.is_admin()
  )
);

create policy circle_messages_delete_non_anonymous
on public.circle_messages for delete to authenticated
using (
  not public.neis_is_anonymous_circle(circle_id)
  and (
    sender_id=auth.uid()
    or public.circle_role(circle_id) in ('owner','admin','moderator')
    or exists(select 1 from public.circles c where c.id=circle_messages.circle_id and c.owner_id=auth.uid())
    or public.is_admin()
  )
);

-- Anonymous has no meetings tab; keep raw creator UUIDs out of direct meeting APIs.
alter table public.circle_meetings enable row level security;
drop policy if exists circle_meetings_block_anonymous_direct_access on public.circle_meetings;
create policy circle_meetings_block_anonymous_direct_access
on public.circle_meetings as restrictive for all to authenticated
using (not public.neis_is_anonymous_circle(circle_id))
with check (not public.neis_is_anonymous_circle(circle_id));

-- Hide Anonymous posts/comments from every direct PostgREST query.
alter table public.posts enable row level security;
do $drop_post_policies$
declare p record;
begin
  for p in select policyname from pg_policies
    where schemaname='public' and tablename='posts' and cmd in ('SELECT','INSERT','UPDATE','DELETE','ALL')
  loop
    execute format('drop policy %I on public.posts',p.policyname);
  end loop;
end
$drop_post_policies$;

create policy posts_select_non_anonymous
on public.posts for select to anon,authenticated
using (not public.neis_is_anonymous_circle(circle_id));
create policy posts_insert_non_anonymous
on public.posts for insert to authenticated
with check (author_id=auth.uid() and not public.neis_is_anonymous_circle(circle_id));
create policy posts_update_non_anonymous
on public.posts for update to authenticated
using (
  not public.neis_is_anonymous_circle(circle_id)
  and (author_id=auth.uid() or public.is_admin())
)
with check (
  not public.neis_is_anonymous_circle(circle_id)
  and (author_id=auth.uid() or public.is_admin())
);
create policy posts_delete_non_anonymous
on public.posts for delete to authenticated
using (
  not public.neis_is_anonymous_circle(circle_id)
  and (author_id=auth.uid() or public.is_admin())
);

alter table public.comments enable row level security;
do $drop_comment_policies$
declare p record;
begin
  for p in select policyname from pg_policies
    where schemaname='public' and tablename='comments' and cmd in ('SELECT','INSERT','UPDATE','DELETE','ALL')
  loop
    execute format('drop policy %I on public.comments',p.policyname);
  end loop;
end
$drop_comment_policies$;

create policy comments_select_non_anonymous
on public.comments for select to anon,authenticated
using (not public.neis_is_anonymous_post(post_id));
create policy comments_insert_non_anonymous
on public.comments for insert to authenticated
with check (author_id=auth.uid() and not public.neis_is_anonymous_post(post_id));
create policy comments_update_non_anonymous
on public.comments for update to authenticated
using (author_id=auth.uid() and not public.neis_is_anonymous_post(post_id))
with check (author_id=auth.uid() and not public.neis_is_anonymous_post(post_id));
create policy comments_delete_non_anonymous
on public.comments for delete to authenticated
using (
  not public.neis_is_anonymous_post(post_id)
  and (
    author_id=auth.uid()
    or public.is_admin()
    or exists(
      select 1 from public.posts p
      where p.id=comments.post_id and p.circle_id is not null
        and public.circle_role(p.circle_id) in ('owner','admin','moderator')
    )
  )
);

-- Reaction rows contain the reacting account UUID. Keep DM reactions unchanged,
-- but remove Anonymous Circle reaction reads and writes from the raw table API.
alter table public.message_reactions enable row level security;
drop policy if exists "participants read dm message reactions" on public.message_reactions;
drop policy if exists "circle members read message reactions" on public.message_reactions;
drop policy if exists "participants react to dm messages" on public.message_reactions;
drop policy if exists "circle members react to messages" on public.message_reactions;
drop policy if exists "users remove own message reactions" on public.message_reactions;

create policy "participants read dm message reactions"
on public.message_reactions for select to authenticated
using (
  dm_message_id is not null
  and exists(
    select 1 from public.messages m
    join public.conversation_members cm on cm.conversation_id=m.conversation_id
    where m.id=message_reactions.dm_message_id
      and cm.user_id=auth.uid() and cm.hidden_at is null
  )
);
create policy "circle members read message reactions"
on public.message_reactions for select to authenticated
using (
  circle_message_id is not null
  and exists(
    select 1 from public.circle_messages m
    where m.id=message_reactions.circle_message_id
      and not public.neis_is_anonymous_circle(m.circle_id)
      and (public.circle_role(m.circle_id) is not null or exists(select 1 from public.circles c where c.id=m.circle_id and c.owner_id=auth.uid()) or public.is_admin())
  )
);
create policy "participants react to dm messages"
on public.message_reactions for insert to authenticated
with check (
  user_id=auth.uid() and dm_message_id is not null
  and exists(
    select 1 from public.messages m
    join public.conversation_members cm on cm.conversation_id=m.conversation_id
    where m.id=message_reactions.dm_message_id
      and cm.user_id=auth.uid() and cm.hidden_at is null
  )
);
create policy "circle members react to messages"
on public.message_reactions for insert to authenticated
with check (
  user_id=auth.uid() and circle_message_id is not null
  and exists(
    select 1 from public.circle_messages m
    where m.id=message_reactions.circle_message_id
      and not public.neis_is_anonymous_circle(m.circle_id)
      and (public.circle_role(m.circle_id) is not null or exists(select 1 from public.circles c where c.id=m.circle_id and c.owner_id=auth.uid()) or public.is_admin())
  )
);
create policy "users remove own message reactions"
on public.message_reactions for delete to authenticated
using (
  user_id=auth.uid()
  and (
    dm_message_id is not null
    or not public.neis_is_anonymous_circle_message(circle_message_id)
  )
);

-- Comment likes expose the reacting user UUID, so they are similarly excluded
-- when the parent post belongs to Anonymous.
alter table public.comment_likes enable row level security;
drop policy if exists "comment likes read" on public.comment_likes;
drop policy if exists "comment likes insert own" on public.comment_likes;
drop policy if exists "comment likes delete own" on public.comment_likes;
create policy "comment likes read"
on public.comment_likes for select to anon,authenticated
using (
  not public.neis_is_anonymous_comment(comment_id)
);
create policy "comment likes insert own"
on public.comment_likes for insert to authenticated
with check (
  user_id=auth.uid()
  and not public.neis_is_anonymous_comment(comment_id)
);
create policy "comment likes delete own"
on public.comment_likes for delete to authenticated
using (
  user_id=auth.uid()
  and not public.neis_is_anonymous_comment(comment_id)
);


-- Ordinary post reactions include user_id. Do not allow this side table to
-- become an identity side-channel for an Anonymous post.
alter table public.reactions enable row level security;
do $drop_post_reaction_policies$
declare p record;
begin
  for p in select policyname from pg_policies
    where schemaname='public' and tablename='reactions'
      and cmd in ('SELECT','INSERT','UPDATE','DELETE','ALL')
  loop
    execute format('drop policy %I on public.reactions',p.policyname);
  end loop;
end
$drop_post_reaction_policies$;

create policy reactions_select_non_anonymous
on public.reactions for select to authenticated
using (not public.neis_is_anonymous_post(post_id));

create policy reactions_insert_non_anonymous
on public.reactions for insert to authenticated
with check (
  user_id=auth.uid()
  and not public.neis_is_anonymous_post(post_id)
);

create policy reactions_delete_non_anonymous
on public.reactions for delete to authenticated
using (
  user_id=auth.uid()
  and not public.neis_is_anonymous_post(post_id)
);

-- Creator hearts also reveal the post author's real identity via creator_id.
alter table public.comment_creator_hearts enable row level security;
do $drop_creator_heart_policies$
declare p record;
begin
  for p in select policyname from pg_policies
    where schemaname='public' and tablename='comment_creator_hearts'
      and cmd in ('SELECT','INSERT','UPDATE','DELETE','ALL')
  loop
    execute format('drop policy %I on public.comment_creator_hearts',p.policyname);
  end loop;
end
$drop_creator_heart_policies$;

create policy comment_creator_hearts_select_non_anonymous
on public.comment_creator_hearts for select to authenticated
using (not public.neis_is_anonymous_comment(comment_id));

create policy comment_creator_hearts_insert_non_anonymous
on public.comment_creator_hearts for insert to authenticated
with check (
  creator_id=auth.uid()
  and not public.neis_is_anonymous_comment(comment_id)
);

create policy comment_creator_hearts_delete_non_anonymous
on public.comment_creator_hearts for delete to authenticated
using (
  creator_id=auth.uid()
  and not public.neis_is_anonymous_comment(comment_id)
);


-- Remove already queued in-app notifications that carried real sender names,
-- UUIDs, or previews for content in this Circle.
delete from public.notifications n
where
  (n.entity_type='circle_message' and n.entity_id ~ '^[0-9]+
 and exists(
    select 1 from public.circle_messages m
    where m.id=n.entity_id::bigint and public.neis_is_anonymous_circle(m.circle_id)
  ))
  or (n.entity_type='message_reaction' and n.entity_id ~ '^[0-9]+
  or (n.entity_type='post' and exists(
    select 1 from public.posts p
    where p.id=public.try_uuid(n.entity_id)
      and public.neis_is_anonymous_circle(p.circle_id)
  ))
  or (n.entity_type='comment' and exists(
    select 1 from public.comments cm
    join public.posts p on p.id=cm.post_id
    where cm.id=public.try_uuid(n.entity_id)
      and public.neis_is_anonymous_circle(p.circle_id)
  ));

-- Remove queued email previews/routes for Anonymous posts and replies.
delete from public.email_notification_outbox e
where
  (e.event_type='new_circle_post'
    and e.action_path like '%circles/'||public.neis_anonymous_circle_id()::text||'/%')
  or exists(
    select 1 from public.posts p
    where public.neis_is_anonymous_circle(p.circle_id)
      and position(p.id::text in coalesce(e.action_path,''))>0
  );

commit;
notify pgrst,'reload schema';
 and exists(
    select 1 from public.message_reactions mr
    join public.circle_messages m on m.id=mr.circle_message_id
    where mr.id=n.entity_id::bigint
      and public.neis_is_anonymous_circle(m.circle_id)
  ))
  or (n.entity_type='post' and exists(
    select 1 from public.posts p
    where p.id=public.try_uuid(n.entity_id)
      and public.neis_is_anonymous_circle(p.circle_id)
  ))
  or (n.entity_type='comment' and exists(
    select 1 from public.comments cm
    join public.posts p on p.id=cm.post_id
    where cm.id=public.try_uuid(n.entity_id)
      and public.neis_is_anonymous_circle(p.circle_id)
  ));

-- Remove queued email previews/routes for Anonymous posts and replies.
delete from public.email_notification_outbox e
where
  (e.event_type='new_circle_post'
    and e.action_path like '%circles/'||public.neis_anonymous_circle_id()::text||'/%')
  or exists(
    select 1 from public.posts p
    where public.neis_is_anonymous_circle(p.circle_id)
      and position(p.id::text in coalesce(e.action_path,''))>0
  );

commit;
notify pgrst,'reload schema';
