-- NEIS Circle: private storage for Circle voice messages only.
-- No message-table changes. Existing community-media and all other buckets stay untouched.
BEGIN;
SET LOCAL lock_timeout = '8s';
SET LOCAL statement_timeout = '30s';

DO $guard$
BEGIN
  IF to_regprocedure('public.circle_role(uuid)') IS NULL
     OR to_regprocedure('public.is_admin()') IS NULL THEN
    RAISE EXCEPTION 'Required Circle authorization helpers are unavailable';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='storage' AND c.relname='objects' AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Storage object RLS is not enabled';
  END IF;
  IF NOT (
    has_schema_privilege('authenticated','storage','USAGE')
    AND has_table_privilege('authenticated','storage.objects','INSERT')
    AND has_table_privilege('authenticated','storage.objects','SELECT')
    AND has_table_privilege('authenticated','storage.objects','DELETE')
  ) THEN
    RAISE EXCEPTION 'Authenticated Storage grants differ from the expected setup';
  END IF;
END
$guard$;

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES (
  'circle-audio',
  'circle-audio',
  false,
  8388608,
  ARRAY['audio/webm','audio/mp4','audio/ogg']::text[]
)
ON CONFLICT(id) DO NOTHING;

DO $bucket_guard$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id='circle-audio'
      AND name='circle-audio'
      AND public=false
      AND file_size_limit=8388608
      AND allowed_mime_types @> ARRAY['audio/webm','audio/mp4','audio/ogg']::text[]
  ) THEN
    RAISE EXCEPTION 'Existing circle-audio bucket configuration is incompatible; refusing to alter it';
  END IF;
END
$bucket_guard$;

-- The path format is {uploader UUID}/{Circle UUID}/{recording UUID}.{webm|m4a|ogg}.
-- Only an authenticated member of that Circle can upload or request a playback URL.
DROP POLICY IF EXISTS neis_circle_audio_insert_member_v1 ON storage.objects;
CREATE POLICY neis_circle_audio_insert_member_v1
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id='circle-audio'
  AND name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webm|m4a|ogg)$'
  AND split_part(name,'/',1)=(SELECT auth.uid()::text)
  AND CASE
    WHEN split_part(name,'/',2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN public.circle_role(split_part(name,'/',2)::uuid) IS NOT NULL OR public.is_admin()
    ELSE false
  END
);

DROP POLICY IF EXISTS neis_circle_audio_select_members_v1 ON storage.objects;
CREATE POLICY neis_circle_audio_select_members_v1
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id='circle-audio'
  AND name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webm|m4a|ogg)$'
  AND CASE
    WHEN split_part(name,'/',2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN public.circle_role(split_part(name,'/',2)::uuid) IS NOT NULL OR public.is_admin()
    ELSE false
  END
);

-- The uploader can remove their own clips. Circle managers can remove clips
-- attached to messages they moderate. No other bucket is affected.
DROP POLICY IF EXISTS neis_circle_audio_delete_owner_or_manager_v1 ON storage.objects;
CREATE POLICY neis_circle_audio_delete_owner_or_manager_v1
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id='circle-audio'
  AND (
    split_part(name,'/',1)=(SELECT auth.uid()::text)
    OR CASE
      WHEN split_part(name,'/',2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN coalesce(public.circle_role(split_part(name,'/',2)::uuid),'') IN ('owner','admin','moderator') OR public.is_admin()
      ELSE false
    END
  )
);

DO $verify$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM pg_policies
  WHERE schemaname='storage' AND tablename='objects'
    AND policyname IN (
      'neis_circle_audio_insert_member_v1',
      'neis_circle_audio_select_members_v1',
      'neis_circle_audio_delete_owner_or_manager_v1'
    );
  IF n<>3 THEN RAISE EXCEPTION 'Circle audio Storage policies did not verify'; END IF;
  IF (SELECT public FROM storage.buckets WHERE id='circle-audio') IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Circle audio bucket must remain private';
  END IF;
END
$verify$;
COMMIT;
