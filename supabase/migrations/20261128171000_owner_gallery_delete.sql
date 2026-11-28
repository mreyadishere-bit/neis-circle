-- Let a Gallery uploader remove their own image, while retaining the main-admin
-- moderation override. This function never deletes posts, articles or other content.
create or replace function public.delete_gallery_item(p_gallery_id bigint)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  caller uuid := auth.uid();
  affected integer := 0;
begin
  if caller is null or auth.role() <> 'authenticated' then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  delete from public.gallery_items gi
  where gi.id = p_gallery_id
    and (
      gi.author_id = caller
      or exists (
        select 1
        from auth.users u
        join public.profiles p on p.id=u.id
        where u.id=caller
          and u.id='25b556a3-ec6f-49e7-ac6c-1b09720e3bfd'::uuid
          and lower(coalesce(u.email,''))='mreyadishere@gmail.com'
          and p.role='admin'
          and coalesce(p.account_status,'active')='active'
          and u.deleted_at is null
      )
    );

  get diagnostics affected = row_count;
  return affected > 0;
end;
$function$;

revoke all on function public.delete_gallery_item(bigint) from public, anon;
grant execute on function public.delete_gallery_item(bigint) to authenticated;
