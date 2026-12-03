-- Suppress every future notification delivery to accounts that are not active.
-- Existing notifications are intentionally retained; this only prevents new rows/dispatch jobs.
create schema if not exists private;

create or replace function private.suppress_delivery_for_inactive_account()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  account_state text;
begin
  select coalesce(p.account_status,'active')
    into account_state
  from public.profiles p
  where p.id=new.user_id;

  if found and account_state <> 'active' then
    return null;
  end if;
  return new;
end;
$function$;

revoke all on function private.suppress_delivery_for_inactive_account()
from public, anon, authenticated, service_role;

drop trigger if exists notifications_suppress_inactive_recipient on public.notifications;
create trigger notifications_suppress_inactive_recipient
before insert on public.notifications
for each row execute function private.suppress_delivery_for_inactive_account();

drop trigger if exists email_outbox_suppress_inactive_recipient on public.email_notification_outbox;
create trigger email_outbox_suppress_inactive_recipient
before insert on public.email_notification_outbox
for each row execute function private.suppress_delivery_for_inactive_account();

drop trigger if exists mobile_push_outbox_suppress_inactive_recipient on public.push_notification_outbox;
create trigger mobile_push_outbox_suppress_inactive_recipient
before insert on public.push_notification_outbox
for each row execute function private.suppress_delivery_for_inactive_account();

drop trigger if exists web_push_outbox_suppress_inactive_recipient on public.web_push_outbox;
create trigger web_push_outbox_suppress_inactive_recipient
before insert on public.web_push_outbox
for each row execute function private.suppress_delivery_for_inactive_account();

create or replace function private.keep_inactive_account_push_endpoint_disabled()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
begin
  if exists (
    select 1
    from public.profiles p
    where p.id=new.user_id
      and coalesce(p.account_status,'active') <> 'active'
  ) then
    new.enabled := false;
    new.updated_at := now();
  end if;
  return new;
end;
$function$;

revoke all on function private.keep_inactive_account_push_endpoint_disabled()
from public, anon, authenticated, service_role;

drop trigger if exists push_devices_keep_inactive_disabled on public.push_devices;
create trigger push_devices_keep_inactive_disabled
before insert or update on public.push_devices
for each row execute function private.keep_inactive_account_push_endpoint_disabled();

drop trigger if exists web_push_keep_inactive_disabled on public.web_push_subscriptions;
create trigger web_push_keep_inactive_disabled
before insert or update on public.web_push_subscriptions
for each row execute function private.keep_inactive_account_push_endpoint_disabled();
