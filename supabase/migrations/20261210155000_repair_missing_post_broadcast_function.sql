begin;

-- Restore the existing notification fan-out used by normal public/Circle
-- posts. Some self-hosted OVH databases contain the notification matrix table
-- but are missing this trigger function even though the 20261006 migration
-- defined it. Keep the established behavior; the following Anonymous guard
-- migration decides which posts are allowed to reach this trigger.
create or replace function public.broadcast_new_post()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  event_name text := case when new.circle_id is null then 'new_public_post' else 'new_circle_post' end;
  site_on boolean;
  email_on boolean;
  author_name text;
  circle_name text;
begin
  select site_enabled,email_enabled into site_on,email_on
  from public.notification_broadcast_settings where event_key=event_name;

  if coalesce(site_on,false) is not true and coalesce(email_on,false) is not true then return new; end if;

  select coalesce(nullif(p.full_name,''),nullif(p.username,''),'A student')
    into author_name from public.profiles p where p.id=new.author_id;

  if new.circle_id is null then
    if coalesce(site_on,false) then
      insert into public.notifications(user_id,actor_id,type,title,body,entity_type,entity_id,route)
      select p.id,new.author_id,'new_post',
             'New post',
             coalesce(author_name,'A student')||': '||left(coalesce(nullif(new.title,''),nullif(new.body,''),'New post'),140),
             'post',new.id::text,'post/'||new.id::text
      from public.profiles p
      where p.id<>new.author_id and coalesce(p.account_status,'active')='active';
    end if;

    if coalesce(email_on,false) then
      insert into public.email_notification_outbox(user_id,event_key,event_type,subject,preview,action_path)
      select u.id,
             'new-public-post:'||new.id::text||':'||u.id::text,
             'new_post',
             'New post: '||coalesce(nullif(new.title,''),'NEIS Circle'),
             left(coalesce(nullif(new.body,''),'A new post is available on NEIS Circle.'),240),
             '/#/post/'||new.id::text
      from auth.users u
      join public.profiles p on p.id=u.id
      where u.id<>new.author_id
        and coalesce(p.account_status,'active')='active'
        and u.email is not null and u.email_confirmed_at is not null
      on conflict (event_key) do nothing;
    end if;
  else
    select c.name into circle_name from public.circles c where c.id=new.circle_id;

    if coalesce(site_on,false) then
      insert into public.notifications(user_id,actor_id,type,title,body,entity_type,entity_id,route)
      select cm.user_id,new.author_id,'circle_post',
             'New post in '||coalesce(circle_name,'Circle'),
             coalesce(author_name,'A student')||': '||left(coalesce(nullif(new.title,''),nullif(new.body,''),'New post'),140),
             'post',new.id::text,
             'circles/'||new.circle_id::text||'/home?post='||new.id::text
      from public.circle_members cm
      where cm.circle_id=new.circle_id
        and cm.status='active'
        and cm.user_id<>new.author_id;
    end if;

    if coalesce(email_on,false) then
      insert into public.email_notification_outbox(user_id,event_key,event_type,subject,preview,action_path)
      select u.id,
             'new-circle-post:'||new.id::text||':'||u.id::text,
             'new_circle_post',
             'New post in '||coalesce(circle_name,'Circle'),
             left(coalesce(nullif(new.title,''),nullif(new.body,''),'A new Circle post is available.'),240),
             '/#/circles/'||new.circle_id::text||'/home?post='||new.id::text
      from public.circle_members cm
      join auth.users u on u.id=cm.user_id
      join public.profiles p on p.id=cm.user_id
      where cm.circle_id=new.circle_id
        and cm.status='active'
        and cm.user_id<>new.author_id
        and coalesce(p.account_status,'active')='active'
        and u.email is not null and u.email_confirmed_at is not null
      on conflict (event_key) do nothing;
    end if;
  end if;

  return new;
end;
$$;

create or replace function public.broadcast_new_circle()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $broadcast_circle$
declare site_on boolean; email_on boolean;
begin
  if coalesce(new.privacy,'public') <> 'public' then
    return new;
  end if;

  select site_enabled,email_enabled into site_on,email_on
  from public.notification_broadcast_settings where event_key='new_circle';

  if coalesce(site_on,false) then
    insert into public.notifications(user_id,actor_id,type,title,body,entity_type,entity_id,route)
    select p.id,new.owner_id,'new_circle',
           'New Circle: '||coalesce(nullif(new.name,''),'Circle'),
           left(coalesce(nullif(new.description,''),'A new Circle was created.'),180),
           'circle',new.id::text,'circles/'||new.id::text||'/home'
    from public.profiles p
    where p.id<>new.owner_id and coalesce(p.account_status,'active')='active';
  end if;

  if coalesce(email_on,false) then
    insert into public.email_notification_outbox(user_id,event_key,event_type,subject,preview,action_path)
    select u.id,
           'circle-created:'||new.id::text||':'||u.id::text,
           'new_circle',
           'New Circle: '||coalesce(nullif(new.name,''),'Circle'),
           left(coalesce(nullif(new.description,''),'A new Circle was created.'),240),
           '/#/circles/'||new.id::text||'/home'
    from auth.users u
    join public.profiles p on p.id=u.id
    where u.id<>new.owner_id
      and coalesce(p.account_status,'active')='active'
      and u.email is not null and u.email_confirmed_at is not null
    on conflict (event_key) do nothing;
  end if;
  return new;
end;
$broadcast_circle$;

create or replace function public.broadcast_new_meeting()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $broadcast_meeting$
declare site_on boolean; email_on boolean; circle_name text;
begin
  select site_enabled,email_enabled into site_on,email_on
  from public.notification_broadcast_settings where event_key='new_meeting';
  select c.name into circle_name from public.circles c where c.id=new.circle_id;

  if coalesce(site_on,false) then
    insert into public.notifications(user_id,actor_id,type,title,body,entity_type,entity_id,route)
    select cm.user_id,new.creator_id,'circle_meeting',
           'New meeting in '||coalesce(circle_name,'Circle'),
           left(coalesce(nullif(new.title,''),'A new meeting was scheduled.'),180),
           'meeting',new.id::text,
           'circles/'||new.circle_id::text||'/meetings?meeting='||new.id::text
    from public.circle_members cm
    where cm.circle_id=new.circle_id
      and cm.status='active'
      and cm.user_id<>new.creator_id;
  end if;

  if coalesce(email_on,false) then
    insert into public.email_notification_outbox(user_id,event_key,event_type,subject,preview,action_path)
    select u.id,
           'meeting-created:'||new.id::text||':'||u.id::text,
           'new_meeting',
           'New meeting in '||coalesce(circle_name,'Circle'),
           left(coalesce(nullif(new.title,''),'A new meeting was scheduled.'),240),
           '/#/circles/'||new.circle_id::text||'/meetings?meeting='||new.id::text
    from public.circle_members cm
    join auth.users u on u.id=cm.user_id
    join public.profiles p on p.id=cm.user_id
    where cm.circle_id=new.circle_id
      and cm.status='active'
      and cm.user_id<>new.creator_id
      and coalesce(p.account_status,'active')='active'
      and u.email is not null and u.email_confirmed_at is not null
    on conflict (event_key) do nothing;
  end if;
  return new;
end;
$broadcast_meeting$;

revoke all on function public.broadcast_new_post() from public,anon,authenticated;
revoke all on function public.broadcast_new_circle() from public,anon,authenticated;
revoke all on function public.broadcast_new_meeting() from public,anon,authenticated;

commit;
