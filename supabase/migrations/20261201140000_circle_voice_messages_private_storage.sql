-- NEIS Circle: private storage for Circle voice messages only.
-- No message-table changes. Existing buckets and all unrelated policies stay untouched.
BEGIN;
SET LOCAL lock_timeout = '8s';
SET LOCAL statement_timeout = '30s';

DO $guard$
BEGIN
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
  IF NOT (
    to_regclass('public.circle_members') IS NOT NULL
    AND to_regclass('public.circles') IS NOT NULL
    AND to_regclass('public.profiles') IS NOT NULL
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='circle_members' AND column_name='circle_id')
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='circle_members' AND column_name='user_id')
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='circle_members' AND column_name='status')
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='circle_members' AND column_name='role')
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='circles' AND column_name='owner_id')
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='profiles' AND column_name='role')
  ) THEN
    RAISE EXCEPTION 'Expected Circle membership authorization columns are unavailable';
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

-- Uploads are allowed only from active Circle members (or the Circle owner/admin).
-- The path is {uploader UUID}/{Circle UUID}/{recording UUID}.{webm|m4a|ogg}.
DROP POLICY IF EXISTS neis_circle_audio_insert_member_v1 ON storage.objects;
CREATE POLICY neis_circle_audio_insert_member_v1
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id='circle-audio'
  AND name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webm|m4a|ogg)$'
  AND split_part(name,'/',1)=(SELECT auth.uid()::text)
  AND (
    EXISTS (
      SELECT 1 FROM public.circle_members cm
      WHERE cm.circle_id=split_part(name,'/',2)::uuid
        AND cm.user_id=(SELECT auth.uid())
        AND cm.status='active'
    )
    OR EXISTS (
      SELECT 1 FROM public.circles c
      WHERE c.id=split_part(name,'/',2)::uuid
        AND c.owner_id=(SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id=(SELECT auth.uid()) AND lower(coalesce(p.role::text,'')) IN ('admin','super_admin')
    )
  )
);

-- Only active/muted members of that Circle (and platform admins) can request playback URLs.
DROP POLICY IF EXISTS neis_circle_audio_select_members_v1 ON storage.objects;
CREATE POLICY neis_circle_audio_select_members_v1
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id='circle-audio'
  AND name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webm|m4a|ogg)$'
  AND (
    EXISTS (
      SELECT 1 FROM public.circle_members cm
      WHERE cm.circle_id=split_part(name,'/',2)::uuid
        AND cm.user_id=(SELECT auth.uid())
        AND cm.status IN ('active','muted')
    )
    OR EXISTS (
      SELECT 1 FROM public.circles c
      WHERE c.id=split_part(name,'/',2)::uuid
        AND c.owner_id=(SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id=(SELECT auth.uid()) AND lower(coalesce(p.role::text,'')) IN ('admin','super_admin')
    )
  )
);

-- The uploader can remove their own clips; Circle managers/admins can remove moderated clips.
DROP POLICY IF EXISTS neis_circle_audio_delete_owner_or_manager_v1 ON storage.objects;
CREATE POLICY neis_circle_audio_delete_owner_or_manager_v1
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id='circle-audio'
  AND name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webm|m4a|ogg)$'
  AND (
    split_part(name,'/',1)=(SELECT auth.uid()::text)
    OR EXISTS (
      SELECT 1 FROM public.circle_members cm
      WHERE cm.circle_id=split_part(name,'/',2)::uuid
        AND cm.user_id=(SELECT auth.uid())
        AND cm.status IN ('active','muted')
        AND cm.role IN ('owner','admin','moderator')
    )
    OR EXISTS (
      SELECT 1 FROM public.circles c
      WHERE c.id=split_part(name,'/',2)::uuid
        AND c.owner_id=(SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id=(SELECT auth.uid()) AND lower(coalesce(p.role::text,'')) IN ('admin','super_admin')
    )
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
