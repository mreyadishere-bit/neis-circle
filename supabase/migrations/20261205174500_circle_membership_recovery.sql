begin;
alter table public.circle_members
  add column if not exists is_pinned boolean not null default false,
  add column if not exists pinned_at timestamptz;
create index if not exists circle_members_user_pin_sort_idx
  on public.circle_members(user_id,is_pinned desc,pinned_at desc,joined_at desc)
  where status='active';

-- Restore an active owner membership row for every Circle creator.
-- created_by is read through JSON so owner_id-only installations remain valid.
insert into public.circle_members(circle_id,user_id,role,status)
select c.id,
       coalesce(c.owner_id,case
         when coalesce(to_jsonb(c)->>'created_by','') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         then (to_jsonb(c)->>'created_by')::uuid else null end),
       'owner','active'
from public.circles c
where coalesce(c.owner_id,case
  when coalesce(to_jsonb(c)->>'created_by','') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  then (to_jsonb(c)->>'created_by')::uuid else null end) is not null
on conflict(circle_id,user_id) do update
  set role='owner',status='active'
  where public.circle_members.role is distinct from 'owner'
     or public.circle_members.status is distinct from 'active';

-- SECURITY DEFINER avoids recursive evaluation of circle_members RLS.
create or replace function public.neis_circle_can_read_members(p_circle_id uuid)
returns boolean language sql stable security definer set search_path=public
as $function$
 select auth.uid() is not null and (
   coalesce(public.is_admin(),false)
   or exists(select 1 from public.circles c
      where c.id=p_circle_id and (
        lower(coalesce(c.privacy,'public')) <> 'private'
        or c.owner_id=auth.uid()
        or nullif(to_jsonb(c)->>'created_by','')=auth.uid()::text))
   or exists(select 1 from public.circle_members cm
      where cm.circle_id=p_circle_id and cm.user_id=auth.uid()
        and cm.status in ('active','muted'))
 );
$function$;
revoke all on function public.neis_circle_can_read_members(uuid) from public,anon;
grant execute on function public.neis_circle_can_read_members(uuid) to authenticated;

drop policy if exists circle_members_select_circle_access on public.circle_members;
create policy circle_members_select_circle_access on public.circle_members
for select to authenticated
using (user_id=auth.uid() or public.neis_circle_can_read_members(circle_id));
grant select on public.circle_members to authenticated;
notify pgrst,'reload schema';
commit;
