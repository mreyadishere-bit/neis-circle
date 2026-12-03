do $function$
declare
  target_user uuid;
  target_state text;
begin
  select u.id,p.account_status
    into target_user,target_state
  from auth.users u
  join public.profiles p on p.id=u.id
  where lower(u.email)=lower('jb5368248@gmail.com')
    and u.deleted_at is null
  for update of p;
  if not found then raise exception 'notification_suppression_target_not_found'; end if;
  if target_state <> 'deactivated' then
    raise exception 'notification_suppression_target_not_deactivated';
  end if;

  insert into public.push_preferences(
    user_id,messages,replies,circles,social,announcements,reactions,sound,updated_at
  ) values(target_user,false,false,false,false,false,false,false,now())
  on conflict(user_id) do update set
    messages=false,replies=false,circles=false,social=false,
    announcements=false,reactions=false,sound=false,updated_at=now();

  update public.push_devices
     set enabled=false,updated_at=now()
   where user_id=target_user and enabled=true;

  update public.web_push_subscriptions
     set enabled=false,updated_at=now()
   where user_id=target_user and enabled=true;

  update public.email_notification_outbox
     set status='failed',attempts=5,last_error='recipient_account_deactivated',
         processed_at=coalesce(processed_at,now())
   where user_id=target_user and status in ('pending','failed','sending')
     and attempts<5;

  update public.push_notification_outbox
     set status='failed',attempts=5,last_error='recipient_account_deactivated',
         next_attempt_at=now()
   where user_id=target_user and status in ('pending','failed','sending')
     and attempts<5;

  update public.web_push_outbox
     set status='failed',attempts=5,last_error='recipient_account_deactivated',
         next_attempt_at=now()
   where user_id=target_user and status in ('pending','failed','sending')
     and attempts<5;
end;
$function$;

select 'ACCOUNT_NOTIFICATION_SUPPRESSION=APPLIED';
