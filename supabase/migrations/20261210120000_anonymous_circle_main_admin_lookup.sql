begin;

-- The account-to-alias lookup is intentionally reserved for the primary owner.
-- Circle admins and ordinary members never receive the real user UUID/profile.
create or replace function public.neis_main_admin_lookup_anonymous_id(p_anonymous_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path=pg_catalog,public,auth
as $function$
declare
  result jsonb;
begin
  if auth.uid() is null or not exists(
    select 1
    from auth.users u
    join public.profiles p on p.id=u.id
    where u.id=auth.uid()
      and u.id='25b556a3-ec6f-49e7-ac6c-1b09720e3bfd'::uuid
      and lower(u.email)='mreyadishere@gmail.com'
      and p.role='admin'
      and coalesce(p.account_status,'active')='active'
  ) then
    raise exception 'main_admin_required' using errcode='42501';
  end if;

  if p_anonymous_id is null or p_anonymous_id !~ '^[0-9]{3}$' then
    raise exception 'invalid_anonymous_id' using errcode='22023';
  end if;

  select jsonb_build_object(
    'anonymous_id',i.anonymous_id,
    'user_id',p.id,
    'email',u.email,
    'profile',jsonb_build_object(
      'full_name',p.full_name,
      'username',p.username,
      'grade',p.grade,
      'branch',p.branch,
      'campus',p.campus,
      'bio',p.bio,
      'interests',p.interests,
      'avatar_url',p.avatar_url
    )
  )
  into result
  from public.circle_anonymous_identities i
  join auth.users u on u.id=i.user_id and u.deleted_at is null
  left join public.profiles p on p.id=i.user_id
  where i.circle_id=public.neis_anonymous_circle_id()
    and i.anonymous_id=p_anonymous_id;

  if result is null then raise exception 'anonymous_id_not_found' using errcode='P0002'; end if;
  return result;
end;
$function$;

revoke all on function public.neis_main_admin_lookup_anonymous_id(text) from public,anon;
grant execute on function public.neis_main_admin_lookup_anonymous_id(text) to authenticated;

commit;
notify pgrst,'reload schema';
