-- Tighten Circle banner changes to the Circle creator and platform admins only.
-- The trigger also blocks attempts to bypass the RPC with direct table updates.
begin;

create or replace function public.update_circle_banner(
  target_circle uuid,
  banner_url_input text
)
returns public.circles
language plpgsql
security definer
set search_path=pg_catalog,public,auth
as $$
declare
  v_actor uuid:=auth.uid();
  v_circle public.circles%rowtype;
  v_banner text:=nullif(btrim(coalesce(banner_url_input,'')),'');
begin
  if v_actor is null then
    raise exception 'authentication_required' using errcode='42501';
  end if;
  if v_banner is not null and (
    char_length(v_banner)>2048 or v_banner !~* '^https://[^[:space:]]+$'
  ) then
    raise exception 'invalid_circle_banner_url' using errcode='22023';
  end if;

  select c.* into v_circle
  from public.circles c
  where c.id=target_circle
  for update;
  if not found then
    raise exception 'circle_not_found' using errcode='P0002';
  end if;

  if not (
    coalesce(public.is_admin(),false)
    or v_circle.owner_id=v_actor
  ) then
    raise exception 'circle_banner_creator_or_site_admin_required' using errcode='42501';
  end if;

  update public.circles c
  set banner_url=v_banner
  where c.id=v_circle.id
  returning c.* into v_circle;

  return v_circle;
end;
$$;

revoke all on function public.update_circle_banner(uuid,text) from public,anon;
grant execute on function public.update_circle_banner(uuid,text) to authenticated;

create or replace function public.guard_circle_banner_owner_admin()
returns trigger
language plpgsql
security definer
set search_path=pg_catalog,public,auth
as $$
declare
  v_actor uuid:=auth.uid();
begin
  -- Trusted server-side maintenance may update the banner without a user JWT.
  if coalesce(auth.role(),'')='service_role' then
    return new;
  end if;

  if coalesce(public.is_admin(),false) then
    return new;
  end if;

  if tg_op='INSERT' then
    if new.banner_url is null or new.owner_id=v_actor then
      return new;
    end if;
  else
    if new.banner_url is not distinct from old.banner_url then
      return new;
    end if;
    if old.owner_id=v_actor then
      return new;
    end if;
  end if;

  raise exception 'circle_banner_creator_or_site_admin_required' using errcode='42501';
end;
$$;

revoke all on function public.guard_circle_banner_owner_admin() from public,anon,authenticated;

drop trigger if exists circles_banner_owner_admin_guard on public.circles;
create trigger circles_banner_owner_admin_guard
before insert or update of banner_url on public.circles
for each row execute function public.guard_circle_banner_owner_admin();

commit;
