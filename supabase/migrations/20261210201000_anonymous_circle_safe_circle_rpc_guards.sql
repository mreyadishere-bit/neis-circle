begin;

-- update_circle_banner returns the complete public.circles composite, including
-- owner_id. Keep ordinary Circle behavior but fail closed for Anonymous.
create or replace function public.update_circle_banner(
  target_circle uuid,
  banner_url_input text
)
returns public.circles
language plpgsql
security definer
set search_path=pg_catalog,public,auth
as $function$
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

  if public.neis_is_anonymous_circle(v_circle.id) then
    raise exception 'anonymous_safe_api_required' using errcode='42501';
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
$function$;

revoke all on function public.update_circle_banner(uuid,text) from public,anon;
grant execute on function public.update_circle_banner(uuid,text) to authenticated;

commit;
