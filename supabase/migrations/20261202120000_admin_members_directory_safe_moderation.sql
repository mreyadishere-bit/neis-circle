-- Allow active NEIS administrators to block regular member accounts,
-- while protecting every administrator at both moderation RPC layers.
begin;

create or replace function public.neis_account_is_protected_admin(
  p_user_id uuid,
  p_email text default null
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $function$
  select
    p_user_id = '25b556a3-ec6f-49e7-ac6c-1b09720e3bfd'::uuid
    or exists (
      select 1
      from public.profiles p
      where p.id = p_user_id
        and lower(coalesce(p.role,'')) in ('admin','super_admin','owner')
    )
    or exists (
      select 1
      from public.neis_super_admins s
      where s.user_id = p_user_id
    )
    or exists (
      select 1
      from auth.users u
      join public.admin_allowlist a on lower(a.email) = lower(u.email)
      where u.id = p_user_id
    )
    or (
      nullif(btrim(coalesce(p_email,'')),'') is not null
      and exists (
        select 1 from public.admin_allowlist a
        where lower(a.email) = lower(p_email)
      )
    );
$function$;

revoke all on function public.neis_account_is_protected_admin(uuid,text)
  from public,anon,authenticated;

-- Harden the established moderation helper too: authenticated admins can
-- invoke it directly, so its own target validation must protect administrators.
create or replace function public.admin_set_account_block(
  target_email text default null,
  target_user uuid default null,
  should_block boolean default true,
  block_reason text default 'Access disabled by an administrator'
)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $function$
declare
  resolved_user uuid;
  resolved_email text;
  resolved_phone text;
  reason_value text;
begin
  if not public.is_admin() then
    raise exception 'administrator_required' using errcode='42501';
  end if;

  resolved_email := nullif(lower(trim(target_email)), '');
  resolved_user := target_user;
  if resolved_user is null and resolved_email is not null then
    select id into resolved_user
    from auth.users
    where lower(email)=resolved_email
    limit 1;
  end if;

  if resolved_user is not null then
    select lower(u.email),i.phone_e164
      into resolved_email,resolved_phone
    from auth.users u
    left join public.private_user_identities i on i.user_id=u.id
    where u.id=resolved_user;
  end if;

  if public.neis_account_is_protected_admin(resolved_user,resolved_email) then
    raise exception 'administrator_accounts_are_protected'
      using errcode='42501';
  end if;
  if resolved_user is not null and exists (
    select 1 from public.profiles p
    where p.id=resolved_user and coalesce(p.account_status,'active')='deactivated'
  ) then
    raise exception 'This account was deactivated and must be restored separately'
      using errcode='22023';
  end if;
  if resolved_user=auth.uid() then
    raise exception 'cannot_block_yourself' using errcode='42501';
  end if;
  if resolved_email is null and resolved_user is null and resolved_phone is null then
    raise exception 'account_not_found' using errcode='P0002';
  end if;

  reason_value := coalesce(nullif(trim(block_reason),''),'Access disabled by an administrator');
  if should_block then
    delete from public.blocked_accounts
    where (resolved_user is not null and user_id=resolved_user)
       or (resolved_email is not null and lower(email)=resolved_email)
       or (resolved_phone is not null and phone_e164=resolved_phone);
    insert into public.blocked_accounts(email,user_id,phone_e164,reason,blocked_by)
    values(resolved_email,resolved_user,resolved_phone,reason_value,auth.uid());
    if resolved_user is not null then
      update public.profiles set account_status='blocked' where id=resolved_user;
    end if;
    insert into public.moderation_actions(admin_id,action,target_user_id,target_type,target_id,reason,metadata)
    values(auth.uid(),'block_identity',resolved_user,'account',
      coalesce(resolved_user::text,resolved_email,resolved_phone),reason_value,
      jsonb_build_object('email',resolved_email,'phone',resolved_phone));
  else
    delete from public.blocked_accounts
    where (resolved_user is not null and user_id=resolved_user)
       or (resolved_email is not null and lower(email)=resolved_email)
       or (resolved_phone is not null and phone_e164=resolved_phone);
    if resolved_user is not null then
      update public.profiles set account_status='active',deactivated_at=null where id=resolved_user;
    end if;
    insert into public.moderation_actions(admin_id,action,target_user_id,target_type,target_id,reason)
    values(auth.uid(),'unblock_identity',resolved_user,'account',
      coalesce(resolved_user::text,resolved_email,resolved_phone),'');
  end if;
  return true;
end;
$function$;

revoke all on function public.admin_set_account_block(text,uuid,boolean,text)
  from public,anon;
grant execute on function public.admin_set_account_block(text,uuid,boolean,text)
  to authenticated;

-- Replace the Super Admin-only facade with the same active-admin gate used by
-- the platform moderation helper. The target is checked independently.
create or replace function public.main_admin_auth_set_block(
  p_user_id uuid,
  p_block boolean,
  p_reason text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  current_user_record record;
  existing_status text;
  already_blocked boolean;
  now_blocked boolean;
  reason_text text := nullif(btrim(coalesce(p_reason,'')),'');
begin
  if auth.uid() is null
     or auth.role() <> 'authenticated'
     or not public.is_admin() then
    raise exception 'administrator_required' using errcode='42501';
  end if;

  if p_user_id is null or p_block is null then
    raise exception 'User and action are required' using errcode='22023';
  end if;

  select u.id,u.email,coalesce(p.account_status,'active') as account_status
    into current_user_record
  from auth.users u
  left join public.profiles p on p.id=u.id
  where u.id=p_user_id and u.deleted_at is null
  for update of u;
  if not found then
    raise exception 'Account not found' using errcode='P0002';
  end if;

  if public.neis_account_is_protected_admin(p_user_id,current_user_record.email) then
    raise exception 'administrator_accounts_are_protected' using errcode='42501';
  end if;
  if p_user_id=auth.uid() then
    raise exception 'cannot_block_yourself' using errcode='42501';
  end if;

  existing_status := current_user_record.account_status;
  already_blocked := existing_status='blocked' or exists (
    select 1 from public.blocked_accounts b
    where b.user_id=p_user_id or lower(b.email)=lower(current_user_record.email)
  );

  if not p_block and existing_status='deactivated' then
    raise exception 'This account was deactivated and must be restored separately'
      using errcode='22023';
  end if;
  if p_block and existing_status='deactivated' then
    raise exception 'This account was deactivated and must be restored separately'
      using errcode='22023';
  end if;

  if (p_block and not already_blocked) or (not p_block and already_blocked) then
    perform public.admin_set_account_block(
      target_email => null,
      target_user => p_user_id,
      should_block => p_block,
      block_reason => coalesce(left(reason_text,200),'Blocked from Members & branches by an administrator')
    );
  end if;

  now_blocked := exists (
    select 1 from public.profiles p where p.id=p_user_id and p.account_status='blocked'
  ) or exists (
    select 1 from public.blocked_accounts b
    where b.user_id=p_user_id or lower(b.email)=lower(current_user_record.email)
  ) or exists (
    select 1 from auth.users u where u.id=p_user_id and u.banned_until>now()
  );

  return jsonb_build_object(
    'user_id',p_user_id,
    'blocked',now_blocked,
    'updated',already_blocked<>now_blocked,
    'status',case when now_blocked then 'blocked' else existing_status end
  );
end;
$function$;

revoke all on function public.main_admin_auth_set_block(uuid,boolean,text)
  from public,anon,authenticated;
grant execute on function public.main_admin_auth_set_block(uuid,boolean,text)
  to authenticated;

commit;
notify pgrst, 'reload schema';