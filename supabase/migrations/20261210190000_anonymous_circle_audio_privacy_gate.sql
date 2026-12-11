begin;

-- The legacy voice-object path is {uploader UUID}/{Circle UUID}/{recording UUID}.
-- Block direct object listing, playback URL requests, uploads and deletion for
-- Anonymous until voice content has an alias-safe storage path.
drop policy if exists neis_anonymous_circle_audio_block_direct_access on storage.objects;
create policy neis_anonymous_circle_audio_block_direct_access
on storage.objects as restrictive for all to authenticated
using (
  bucket_id<>'circle-audio'
  or not public.neis_is_anonymous_circle(public.try_uuid(split_part(name,'/',2)))
)
with check (
  bucket_id<>'circle-audio'
  or not public.neis_is_anonymous_circle(public.try_uuid(split_part(name,'/',2)))
);

do $verify$
begin
  if not exists(
    select 1 from pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname='neis_anonymous_circle_audio_block_direct_access'
      and permissive='RESTRICTIVE'
  ) then
    raise exception 'Anonymous Circle voice storage privacy policy did not verify';
  end if;
end
$verify$;

commit;
