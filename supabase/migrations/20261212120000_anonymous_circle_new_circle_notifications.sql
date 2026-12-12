begin;

-- New public Circles should generate an in-app notification for other users.
-- Keep the separate email-broadcast preference exactly as configured.
insert into public.notification_broadcast_settings(event_key,site_enabled,email_enabled)
values ('new_circle',true,false)
on conflict (event_key) do update
  set site_enabled=true,
      updated_at=now();

commit;
