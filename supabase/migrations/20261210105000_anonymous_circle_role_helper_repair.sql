begin;

-- The Anonymous release calls this existing Circle authorization helper from
-- RLS policies and security-definer RPCs. It was present in the isolated
-- PostgreSQL fixture but had no versioned production migration.
-- Feature-specific name avoids legacy circle_role overloads on self-hosted OVH.
create or replace function public.neis_anonymous_circle_current_role(target_circle uuid)
returns text
language sql
stable
security definer
set search_path=pg_catalog,public,auth
as $function$
  select case
    when exists(
      select 1
      from public.circles c
      where c.id=target_circle
        and c.owner_id=auth.uid()
    ) then 'owner'
    else (
      select cm.role
      from public.circle_members cm
      where cm.circle_id=target_circle
        and cm.user_id=auth.uid()
        and cm.status in ('active','muted')
      limit 1
    )
  end;
$function$;

revoke all on function public.neis_anonymous_circle_current_role(uuid) from public,anon;
grant execute on function public.neis_anonymous_circle_current_role(uuid) to authenticated;

commit;
notify pgrst,'reload schema';
