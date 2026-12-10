begin;

-- Reserve aliases for every account that has ever appeared in Anonymous
-- content, not just current members. This keeps historical authors/repliers/
-- reactors recognizable by alias after they leave.
do $anonymous_history_backfill$
declare
  target_circle uuid;
  member_row record;
  candidate text;
  identity_count integer;
begin
  target_circle:=public.neis_anonymous_circle_id();
  perform pg_advisory_xact_lock(hashtextextended('neis.anonymous.identity:'||target_circle::text,0));

  select count(*) into identity_count
  from (
    select cm.sender_id as user_id
    from public.circle_messages cm where cm.circle_id=target_circle
    union
    select cm.pinned_by
    from public.circle_messages cm where cm.circle_id=target_circle and cm.pinned_by is not null
    union
    select p.author_id
    from public.posts p where p.circle_id=target_circle
    union
    select c.author_id
    from public.comments c join public.posts p on p.id=c.post_id
    where p.circle_id=target_circle
    union
    select mr.user_id
    from public.message_reactions mr join public.circle_messages cm on cm.id=mr.circle_message_id
    where cm.circle_id=target_circle
    union
    select r.user_id
    from public.reactions r join public.posts p on p.id=r.post_id
    where p.circle_id=target_circle
    union
    select cl.user_id
    from public.comment_likes cl
    join public.comments c on c.id=cl.comment_id
    join public.posts p on p.id=c.post_id
    where p.circle_id=target_circle
    union
    select ch.creator_id
    from public.comment_creator_hearts ch
    join public.comments c on c.id=ch.comment_id
    join public.posts p on p.id=c.post_id
    where p.circle_id=target_circle
    union
    select cm.user_id
    from public.circle_members cm
    where cm.circle_id=target_circle and cm.status in ('active','muted')
    union
    select c.owner_id
    from public.circles c
    where c.id=target_circle and c.owner_id is not null
  ) historical_identities
  where user_id is not null;

  if identity_count>1000 then
    raise exception 'anonymous_id_capacity_reached: historical identities exceed the 000-999 range';
  end if;

  for member_row in
    select distinct identities.user_id
    from (
      select cm.sender_id as user_id from public.circle_messages cm where cm.circle_id=target_circle
      union select cm.pinned_by from public.circle_messages cm where cm.circle_id=target_circle and cm.pinned_by is not null
      union select p.author_id from public.posts p where p.circle_id=target_circle
      union select c.author_id from public.comments c join public.posts p on p.id=c.post_id where p.circle_id=target_circle
      union select mr.user_id from public.message_reactions mr join public.circle_messages cm on cm.id=mr.circle_message_id where cm.circle_id=target_circle
      union select r.user_id from public.reactions r join public.posts p on p.id=r.post_id where p.circle_id=target_circle
      union select cl.user_id from public.comment_likes cl join public.comments c on c.id=cl.comment_id join public.posts p on p.id=c.post_id where p.circle_id=target_circle
      union select ch.creator_id from public.comment_creator_hearts ch join public.comments c on c.id=ch.comment_id join public.posts p on p.id=c.post_id where p.circle_id=target_circle
      union select cm.user_id from public.circle_members cm where cm.circle_id=target_circle and cm.status in ('active','muted')
      union select c.owner_id from public.circles c where c.id=target_circle and c.owner_id is not null
    ) identities
    where identities.user_id is not null
      and not exists(
        select 1 from public.circle_anonymous_identities i
        where i.circle_id=target_circle and i.user_id=identities.user_id
      )
    order by identities.user_id
  loop
    select lpad(n::text,3,'0') into candidate
    from generate_series(0,999) n
    where not exists(
      select 1 from public.circle_anonymous_identities i
      where i.circle_id=target_circle and i.anonymous_id=lpad(n::text,3,'0')
    )
    and not exists(
      select 1 from public.circle_anonymous_identity_options o
      where o.circle_id=target_circle and o.anonymous_id=lpad(n::text,3,'0')
    )
    order by random()
    limit 1;

    if candidate is null then
      raise exception 'anonymous_id_capacity_reached';
    end if;

    insert into public.circle_anonymous_identities(circle_id,user_id,anonymous_id)
    values(target_circle,member_row.user_id,candidate);
  end loop;
end;
$anonymous_history_backfill$;

-- Remove old identity-bearing in-app notifications only when they point to
-- Anonymous messages, posts, comments, or Circle-chat summaries.
delete from public.notifications n
where
  (n.entity_type='circle_message' and exists(
    select 1 from public.circle_messages m
    where m.circle_id=public.neis_anonymous_circle_id()
      and m.id::text=n.entity_id
  ))
  or
  (n.entity_type='circle_chat' and n.entity_id=public.neis_anonymous_circle_id()::text)
  or
  (n.entity_type='post' and exists(
    select 1 from public.posts p
    where p.circle_id=public.neis_anonymous_circle_id()
      and p.id::text=n.entity_id
  ))
  or
  (n.entity_type='comment' and exists(
    select 1 from public.comments c
    join public.posts p on p.id=c.post_id
    where p.circle_id=public.neis_anonymous_circle_id()
      and c.id::text=n.entity_id
  ));

-- Cancel any queued email for Anonymous chat/post destinations; do not touch
-- messages, email jobs, or notifications for any other Circle.
do $anonymous_email_cleanup$
begin
  if to_regclass('public.email_notification_outbox') is not null then
    delete from public.email_notification_outbox o
    where (
      o.action_path like '%/circles/'||public.neis_anonymous_circle_id()::text||'/%'
      or exists(
        select 1 from public.posts p
        where p.circle_id=public.neis_anonymous_circle_id()
          and o.action_path like '%'||p.id::text||'%'
      )
    )
      and o.status in ('pending','failed','sending');
  end if;
end;
$anonymous_email_cleanup$;

commit;
notify pgrst,'reload schema';
