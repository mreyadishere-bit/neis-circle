begin;

-- Profile pages must never disclose that a real profile belongs to Anonymous,
-- and must not return the Anonymous Circle's owner UUID.
create or replace function public.profile_visible_circles(target_profile_id uuid)
returns table(
  id uuid,owner_id uuid,name text,description text,category text,
  privacy text,banner_url text,created_at timestamptz
)
language sql stable security definer
set search_path=pg_catalog,public,auth
as $function$
  select c.id,c.owner_id,c.name,c.description,c.category,c.privacy,c.banner_url,c.created_at
  from public.circles c
  where auth.uid() is not null
    and not public.neis_is_anonymous_circle(c.id)
    and (
      coalesce(
        c.owner_id,
        case when coalesce(to_jsonb(c)->>'created_by','') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
             then (to_jsonb(c)->>'created_by')::uuid else null end
      )=target_profile_id
      or exists(
        select 1 from public.circle_members target_member
        where target_member.circle_id=c.id
          and target_member.user_id=target_profile_id
          and target_member.status in ('active','muted')
      )
    )
    and (
      lower(coalesce(c.privacy,'public')) <> 'private'
      or target_profile_id=auth.uid()
      or coalesce(
        c.owner_id,
        case when coalesce(to_jsonb(c)->>'created_by','') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
             then (to_jsonb(c)->>'created_by')::uuid else null end
      )=auth.uid()
      or exists(
        select 1 from public.circle_members viewer_member
        where viewer_member.circle_id=c.id
          and viewer_member.user_id=auth.uid()
          and viewer_member.status in ('active','muted')
      )
    )
  order by c.created_at desc nulls last,c.name;
$function$;

revoke all on function public.profile_visible_circles(uuid) from public,anon;
grant execute on function public.profile_visible_circles(uuid) to authenticated;

create or replace function public.neis_is_main_admin()
returns boolean
language sql stable security definer
set search_path=pg_catalog,public,auth
as $function$
  select exists(
    select 1
    from auth.users u
    join public.profiles p on p.id=u.id
    where u.id=auth.uid()
      and u.id='25b556a3-ec6f-49e7-ac6c-1b09720e3bfd'::uuid
      and lower(u.email)='mreyadishere@gmail.com'
      and p.role='admin'
      and coalesce(p.account_status,'active')='active'
  );
$function$;

create or replace function public.neis_is_anonymous_report_target(
  p_target_type text,
  p_target_id text
)
returns boolean
language sql stable security definer
set search_path=pg_catalog,public
as $function$
  select coalesce(
    case
      when p_target_type='circle_message' then exists(
        select 1 from public.circle_messages m
        where m.id=public.try_bigint(p_target_id)
          and public.neis_is_anonymous_circle(m.circle_id)
      )
      when p_target_type='post' then exists(
        select 1 from public.posts p
        where p.id=public.try_uuid(p_target_id)
          and public.neis_is_anonymous_circle(p.circle_id)
      )
      when p_target_type in ('comment','reply') then exists(
        select 1 from public.comments cm
        join public.posts p on p.id=cm.post_id
        where cm.id=public.try_uuid(p_target_id)
          and public.neis_is_anonymous_circle(p.circle_id)
      )
      when p_target_type='circle' then public.neis_is_anonymous_circle(public.try_uuid(p_target_id))
      when p_target_type='meeting' then exists(
        select 1 from public.circle_meetings m
        where m.id=public.try_uuid(p_target_id)
          and public.neis_is_anonymous_circle(m.circle_id)
      )
      else false
    end,false
  );
$function$;

revoke all on function public.neis_is_main_admin() from public,anon;
revoke all on function public.neis_is_anonymous_report_target(text,text) from public,anon;
grant execute on function public.neis_is_main_admin() to authenticated;
grant execute on function public.neis_is_anonymous_report_target(text,text) to authenticated;

-- Non-primary platform admins can still moderate other reports, but cannot
-- read report rows that would reveal an Anonymous member's real account.
alter table public.reports enable row level security;
drop policy if exists reports_hide_anonymous_identity_from_non_main_admins on public.reports;
create policy reports_hide_anonymous_identity_from_non_main_admins
on public.reports as restrictive for select to authenticated
using (
  not public.neis_is_anonymous_report_target(target_type,target_id)
  or public.neis_is_main_admin()
);

-- The details RPC is callable by platform admins. Mask the reported account
-- fields for Anonymous targets unless the caller is the primary admin.
create or replace function public.admin_report_details()
returns table(
  id uuid,status text,target_type text,target_id text,reason text,details text,created_at timestamptz,
  reported_content text,reported_user_id uuid,reported_display_name text,reported_username text,
  reported_email text,reported_phone text,reported_email_verified boolean,reported_phone_validated boolean,
  reporter_id uuid,reporter_display_name text,reporter_username text
)
language sql stable security definer
set search_path=pg_catalog,public,auth
as $function$
  select r.id,r.status::text,r.target_type,r.target_id,r.reason,r.details,r.created_at,
    coalesce(
      r.reported_content_snapshot,
      case when r.target_type in ('profile','user') then (select coalesce(px.bio,px.full_name) from public.profiles px where px.id=r.reported_user_id_snapshot) end,
      case when r.target_type='post' then (select left(concat_ws(' — ',px.title,px.body),1200) from public.posts px where px.id=public.try_uuid(r.target_id)) end,
      case when r.target_type in ('comment','reply') then (select left(cx.body,1200) from public.comments cx where cx.id=public.try_uuid(r.target_id)) end,
      case when r.target_type='circle' then (select left(concat_ws(' — ',cx.name,cx.description),1200) from public.circles cx where cx.id=public.try_uuid(r.target_id)) end,
      case when r.target_type='message' then (select left(mx.body,1200) from public.messages mx where mx.id=public.try_uuid(r.target_id)) end,
      case when r.target_type='circle_message' then (select left(mx.body,1200) from public.circle_messages mx where mx.id=public.try_bigint(r.target_id)) end,
      case when r.target_type='gallery' then (select left(concat_ws(' — ',gx.caption_en,gx.caption_ar),1200) from public.gallery_items gx where gx.id=public.try_bigint(r.target_id)) end,
      case when r.target_type='article' then (select left(concat_ws(' — ',ax.title_en,ax.title_ar,ax.excerpt_en,ax.excerpt_ar),1200) from public.articles ax where ax.id=public.try_bigint(r.target_id)) end,
      case when r.target_type='meeting' then (select left(concat_ws(' — ',mx.title,mx.description),1200) from public.circle_meetings mx where mx.id=public.try_uuid(r.target_id)) end,
      '[Content no longer available]'
    ),
    case when public.neis_is_anonymous_report_target(r.target_type,r.target_id)
               and not public.neis_is_main_admin()
         then null else r.reported_user_id_snapshot end,
    case when public.neis_is_anonymous_report_target(r.target_type,r.target_id)
               and not public.neis_is_main_admin()
         then null else coalesce(p.full_name,r.reported_display_name_snapshot,u.raw_user_meta_data->>'full_name',u.raw_user_meta_data->>'name',split_part(u.email,'@',1)) end,
    case when public.neis_is_anonymous_report_target(r.target_type,r.target_id)
               and not public.neis_is_main_admin()
         then null else coalesce(p.username,r.reported_username_snapshot,u.raw_user_meta_data->>'user_name',split_part(u.email,'@',1)) end,
    case when public.neis_is_anonymous_report_target(r.target_type,r.target_id)
               and not public.neis_is_main_admin()
         then null else coalesce(r.reported_email_snapshot,case when coalesce(i.email_verified_at,u.email_confirmed_at) is not null then coalesce(i.normalized_email,lower(u.email)) end) end,
    case when public.neis_is_anonymous_report_target(r.target_type,r.target_id)
               and not public.neis_is_main_admin()
         then null else coalesce(r.reported_phone_snapshot,case when coalesce(i.phone_validated_at,i.phone_verified_at,u.phone_confirmed_at) is not null then coalesce(i.phone_e164,u.phone) end) end,
    case when public.neis_is_anonymous_report_target(r.target_type,r.target_id)
               and not public.neis_is_main_admin()
         then false else (r.reported_email_snapshot is not null or coalesce(i.email_verified_at,u.email_confirmed_at) is not null) end,
    case when public.neis_is_anonymous_report_target(r.target_type,r.target_id)
               and not public.neis_is_main_admin()
         then false else (r.reported_phone_snapshot is not null or coalesce(i.phone_validated_at,i.phone_verified_at,u.phone_confirmed_at) is not null) end,
    r.reporter_id,
    coalesce(reporter.full_name,reporter_auth.raw_user_meta_data->>'full_name',split_part(reporter_auth.email,'@',1)),
    coalesce(reporter.username,reporter_auth.raw_user_meta_data->>'user_name',split_part(reporter_auth.email,'@',1))
  from public.reports r
  left join auth.users u on u.id=r.reported_user_id_snapshot
  left join public.profiles p on p.id=r.reported_user_id_snapshot
  left join public.private_user_identities i on i.user_id=r.reported_user_id_snapshot
  left join public.profiles reporter on reporter.id=r.reporter_id
  left join auth.users reporter_auth on reporter_auth.id=r.reporter_id
  where public.is_admin()
  order by r.created_at desc;
$function$;

revoke all on function public.admin_report_details() from public,anon;
grant execute on function public.admin_report_details() to authenticated;

commit;
notify pgrst,'reload schema';
