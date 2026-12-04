begin;

-- Administrators may edit any discussion comment. Authors retain their own edit permission.
drop policy if exists comments_update_author_admin on public.comments;
create policy comments_update_author_admin
on public.comments
for update to authenticated
using (author_id=auth.uid() or public.is_admin())
with check (author_id=auth.uid() or public.is_admin());
grant update on public.comments to authenticated;

-- Keep the article-comment rule explicitly aligned with discussion comments.
drop policy if exists article_comments_update_owner_admin on public.article_comments;
create policy article_comments_update_owner_admin on public.article_comments
for update to authenticated
using (author_id=auth.uid() or public.is_admin())
with check (author_id=auth.uid() or public.is_admin());
grant update on public.article_comments to authenticated;

-- Circle cover URLs are separate from the Circle's public name and description.
alter table public.circles
  add column if not exists banner_url text;

create or replace function public.update_circle_banner(
  target_circle uuid,
  banner_url_input text
)
returns public.circles
language plpgsql
security definer
set search_path=pg_catalog,public,auth
as $$
declare
  v_actor uuid:=auth.uid();
  v_circle public.circles%rowtype;
  v_banner text:=nullif(btrim(coalesce(banner_url_input,'')),'');
begin
  if v_actor is null then
    raise exception 'authentication_required' using errcode='42501';
  end if;
  if v_banner is not null and (
    char_length(v_banner)>2048 or v_banner !~* '^https://[^[:space:]]+$'
  ) then
    raise exception 'invalid_circle_banner_url' using errcode='22023';
  end if;

  select c.* into v_circle
  from public.circles c
  where c.id=target_circle
  for update;
  if not found then
    raise exception 'circle_not_found' using errcode='P0002';
  end if;

  if not (
    coalesce(public.is_admin(),false)
    or v_circle.owner_id=v_actor
    or exists (
      select 1
      from public.circle_members cm
      where cm.circle_id=v_circle.id
        and cm.user_id=v_actor
        and cm.status='active'
        and cm.role in ('owner','admin')
    )
  ) then
    raise exception 'circle_banner_admin_or_owner_required' using errcode='42501';
  end if;

  update public.circles c
  set banner_url=v_banner
  where c.id=v_circle.id
  returning c.* into v_circle;

  return v_circle;
end;
$$;

revoke all on function public.update_circle_banner(uuid,text) from public,anon;
grant execute on function public.update_circle_banner(uuid,text) to authenticated;

-- Every client-side multi-image upload writes the same upload_batch_id and
-- upload_batch_size for all rows in that submission.
alter table public.gallery_items
  add column if not exists upload_batch_id uuid;
alter table public.gallery_items
  add column if not exists upload_batch_size integer not null default 1;

update public.gallery_items
set upload_batch_id=gen_random_uuid()
where upload_batch_id is null;

alter table public.gallery_items
  alter column upload_batch_id set default gen_random_uuid(),
  alter column upload_batch_id set not null,
  alter column upload_batch_size set default 1;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid='public.gallery_items'::regclass
      and conname='gallery_items_upload_batch_size_positive'
  ) then
    alter table public.gallery_items
      add constraint gallery_items_upload_batch_size_positive
      check (upload_batch_size between 1 and 20);
  end if;
end
$$;

create index if not exists gallery_items_upload_batch_idx
  on public.gallery_items(upload_batch_id,approved);

-- The live database may predate the optional broadcast-settings matrix.
-- If present, enable its in-app Gallery channel and preserve the email preference.
-- If absent, the trigger below defaults to in-app notifications and no email.
do $gallery_notification_setting$
begin
  if to_regclass('public.notification_broadcast_settings') is not null then
    execute $statement$
      insert into public.notification_broadcast_settings(event_key,site_enabled,email_enabled)
      values('new_gallery',true,false)
      on conflict(event_key) do update
        set site_enabled=true,updated_at=now()
    $statement$;
  end if;
end
$gallery_notification_setting$;

-- One broadcast for the whole batch, only after every expected row exists and
-- every image in that batch has been approved/live in Gallery.
create or replace function public.broadcast_gallery_approval()
returns trigger
language plpgsql
security definer
set search_path=public,auth
as $$
declare
  site_on boolean;
  email_on boolean;
  v_batch_id uuid:=new.upload_batch_id;
  v_expected integer:=greatest(1,coalesce(new.upload_batch_size,1));
  v_total integer:=0;
  v_approved integer:=0;
  v_uploader_name text;
  v_message text;
begin
  if new.approved is not true then
    return new;
  end if;
  if tg_op='UPDATE' and old.approved is true then
    return new;
  end if;
  if v_batch_id is null then
    return new;
  end if;

  -- Serialize overlapping approval operations for the same upload batch.
  perform pg_advisory_xact_lock(hashtextextended(v_batch_id::text,0));

  select count(*)::integer,
         count(*) filter (where gi.approved is true)::integer
    into v_total,v_approved
  from public.gallery_items gi
  where gi.upload_batch_id=v_batch_id;

  if v_total<>v_expected or v_approved<>v_expected then
    return new;
  end if;

  select coalesce(nullif(btrim(p.full_name),''),nullif(btrim(p.username),''),'A student')
    into v_uploader_name
  from public.profiles p
  where p.id=new.author_id;
  v_uploader_name:=coalesce(v_uploader_name,'A student');

  if v_expected=1 then
    v_message:=v_uploader_name||' uploaded an image to the gallery';
  else
    v_message:=v_uploader_name||' uploaded '||v_expected::text||' images to the gallery';
  end if;

  -- Enable in-app notices by default. Honor the site's broadcast matrix if
  -- this optional table exists, but do not fail Gallery approval if it does not.
  site_on:=true;
  email_on:=false;
  if to_regclass('public.notification_broadcast_settings') is not null then
    execute
      'select site_enabled,email_enabled from public.notification_broadcast_settings where event_key=$1'
      into site_on,email_on
      using 'new_gallery';
    site_on:=coalesce(site_on,true);
    email_on:=coalesce(email_on,false);
  end if;

  if site_on then
    insert into public.notifications(user_id,actor_id,type,title,body,entity_type,entity_id,route)
    select p.id,new.author_id,'new_gallery','New gallery upload',left(v_message,180),
           'gallery_batch',v_batch_id::text,'gallery'
    from public.profiles p
    where p.id<>new.author_id
      and coalesce(p.account_status,'active')='active'
      and not exists (
        select 1
        from public.notifications existing
        where existing.user_id=p.id
          and existing.type='new_gallery'
          and existing.entity_type='gallery_batch'
          and existing.entity_id=v_batch_id::text
      );
  end if;

  if coalesce(email_on,false) then
    insert into public.email_notification_outbox(user_id,event_key,event_type,subject,preview,action_path)
    select u.id,
           'gallery-approved-batch:'||v_batch_id::text||':'||u.id::text,
           'new_gallery',
           'New gallery upload on NEIS Circle',
           left(v_message,240),
           '/#/gallery'
    from auth.users u
    join public.profiles p on p.id=u.id
    where u.id<>new.author_id
      and coalesce(p.account_status,'active')='active'
      and u.email is not null
      and u.email_confirmed_at is not null
    on conflict (event_key) do nothing;
  end if;

  return new;
end;
$$;

revoke all on function public.broadcast_gallery_approval() from public,anon,authenticated;

commit;
