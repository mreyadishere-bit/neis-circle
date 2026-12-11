begin;

-- Restore the original notification broadcast controls for self-hosted
-- databases that are missing the 20261006 notification matrix migration.
create table if not exists public.notification_broadcast_settings (
  event_key text primary key,
  site_enabled boolean not null default true,
  email_enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid null references public.profiles(id) on delete set null,
  constraint notification_broadcast_settings_known_event check (event_key in (
    'new_public_post',
    'new_circle_post',
    'new_article',
    'new_opportunity',
    'new_study_resource',
    'new_gallery',
    'new_circle',
    'new_meeting'
  ))
);

alter table public.notification_broadcast_settings enable row level security;
revoke all on table public.notification_broadcast_settings from anon, authenticated;

insert into public.notification_broadcast_settings(event_key,site_enabled,email_enabled)
values
  ('new_public_post',true,false),
  ('new_circle_post',true,false),
  ('new_article',true,true),
  ('new_opportunity',true,true),
  ('new_study_resource',true,true),
  ('new_gallery',false,false),
  ('new_circle',false,false),
  ('new_meeting',true,false)
on conflict (event_key) do nothing;

create or replace function public.get_notification_broadcast_settings()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $get_notification_broadcast_settings$
begin
  if auth.uid() is null or not exists (
    select 1
    from auth.users u
    join public.profiles p on p.id=u.id
    where u.id=auth.uid()
      and lower(coalesce(u.email,''))='mreyadishere@gmail.com'
      and p.role='admin'
      and coalesce(p.account_status,'active')='active'
  ) then
    raise exception 'not_authorized';
  end if;

  return coalesce((
    select jsonb_object_agg(
      event_key,
      jsonb_build_object('site',site_enabled,'email',email_enabled)
      order by event_key
    )
    from public.notification_broadcast_settings
  ), '{}'::jsonb);
end;
$get_notification_broadcast_settings$;

create or replace function public.set_notification_broadcast_setting(
  event_key_input text,
  site_enabled_input boolean,
  email_enabled_input boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $set_notification_broadcast_setting$
declare result jsonb;
begin
  if auth.uid() is null or not exists (
    select 1
    from auth.users u
    join public.profiles p on p.id=u.id
    where u.id=auth.uid()
      and lower(coalesce(u.email,''))='mreyadishere@gmail.com'
      and p.role='admin'
      and coalesce(p.account_status,'active')='active'
  ) then
    raise exception 'not_authorized';
  end if;

  if event_key_input not in (
    'new_public_post','new_circle_post','new_article','new_opportunity',
    'new_study_resource','new_gallery','new_circle','new_meeting'
  ) then
    raise exception 'unknown_notification_event';
  end if;

  insert into public.notification_broadcast_settings(
    event_key,site_enabled,email_enabled,updated_at,updated_by
  )
  values (
    event_key_input,coalesce(site_enabled_input,false),coalesce(email_enabled_input,false),now(),auth.uid()
  )
  on conflict (event_key) do update
    set site_enabled=excluded.site_enabled,
        email_enabled=excluded.email_enabled,
        updated_at=now(),
        updated_by=auth.uid();

  select jsonb_build_object('site',site_enabled,'email',email_enabled)
    into result
  from public.notification_broadcast_settings
  where event_key=event_key_input;

  return result;
end;
$set_notification_broadcast_setting$;

revoke all on function public.get_notification_broadcast_settings() from public, anon;
revoke all on function public.set_notification_broadcast_setting(text,boolean,boolean) from public, anon;
grant execute on function public.get_notification_broadcast_settings() to authenticated;
grant execute on function public.set_notification_broadcast_setting(text,boolean,boolean) to authenticated;

commit;
