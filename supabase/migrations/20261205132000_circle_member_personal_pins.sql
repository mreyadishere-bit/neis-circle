-- User-scoped Circle pins. A user's pin is stored on their own membership row,
-- never on the Circle itself, so it changes only their personal ordering.
alter table public.circle_members
  add column if not exists is_pinned boolean not null default false,
  add column if not exists pinned_at timestamptz;

create index if not exists circle_members_user_pin_sort_idx
  on public.circle_members(user_id, is_pinned desc, pinned_at desc, joined_at desc)
  where status='active';

create or replace function public.set_circle_pinned(
  target_circle uuid,
  should_pin boolean
)
returns table(circle_id uuid, is_pinned boolean, pinned_at timestamptz)
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_actor uuid := auth.uid();
  v_membership public.circle_members%rowtype;
begin
  if v_actor is null then
    raise exception 'login_required' using errcode='28000';
  end if;
  if target_circle is null or should_pin is null then
    raise exception 'invalid_circle_pin_request' using errcode='22023';
  end if;

  -- A user may only change the pin on their own active membership.
  -- SECURITY DEFINER is intentionally narrow: no role/status or other
  -- membership columns are accepted from the caller.
  update public.circle_members cm
     set is_pinned = should_pin,
         pinned_at = case when should_pin then now() else null end
   where cm.circle_id = target_circle
     and cm.user_id = v_actor
     and cm.status = 'active'
  returning cm.* into v_membership;

  if not found then
    raise exception 'active_circle_membership_required' using errcode='42501';
  end if;

  return query
    select v_membership.circle_id, v_membership.is_pinned, v_membership.pinned_at;
end;
$function$;

revoke all on function public.set_circle_pinned(uuid, boolean) from public;
revoke all on function public.set_circle_pinned(uuid, boolean) from anon;
grant execute on function public.set_circle_pinned(uuid, boolean) to authenticated;

comment on column public.circle_members.is_pinned is
  'Whether this member has pinned this Circle in their own personal list.';
comment on column public.circle_members.pinned_at is
  'Most recent time this member pinned this Circle; null when unpinned.';
