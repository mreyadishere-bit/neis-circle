-- Notify the primary NEIS administrator when a student submits a Gallery image
-- or files a content report. Notifications are delivered through the existing
-- in-app Realtime, Web Push, and mobile-push pipelines.
--
-- Additive only: no report, Gallery, profile, or notification rows are rewritten.

DO $guard$
BEGIN
  IF to_regclass('public.notifications') IS NULL
     OR to_regclass('public.gallery_items') IS NULL
     OR to_regclass('public.reports') IS NULL
     OR to_regclass('public.profiles') IS NULL THEN
    RAISE EXCEPTION 'admin_notification_required_table_missing';
  END IF;

  IF (
    SELECT count(*)
    FROM auth.users u
    JOIN public.profiles p ON p.id=u.id
    WHERE lower(coalesce(u.email,''))='mreyadishere@gmail.com'
      AND p.role='admin'
      AND coalesce(p.account_status,'active')='active'
  ) <> 1 THEN
    RAISE EXCEPTION 'primary_admin_account_missing_or_ambiguous';
  END IF;

  IF to_regprocedure('private.enqueue_web_push_from_notification()') IS NULL
     OR to_regprocedure('private.enqueue_mobile_push_from_notification()') IS NULL THEN
    RAISE EXCEPTION 'existing_push_notification_pipeline_missing';
  END IF;
END;
$guard$;

CREATE OR REPLACE FUNCTION public.notify_primary_admin_gallery_submission()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public,auth
AS $$
DECLARE
  admin_id uuid;
  uploader_name text;
BEGIN
  -- Admin uploads are immediately approved and do not need a moderation alert.
  IF coalesce(NEW.approved,false) THEN
    RETURN NEW;
  END IF;

  SELECT u.id
    INTO admin_id
  FROM auth.users u
  JOIN public.profiles p ON p.id=u.id
  WHERE lower(coalesce(u.email,''))='mreyadishere@gmail.com'
    AND p.role='admin'
    AND coalesce(p.account_status,'active')='active'
  LIMIT 1;

  IF admin_id IS NULL OR admin_id=NEW.author_id THEN
    RETURN NEW;
  END IF;

  SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),'A student')
    INTO uploader_name
  FROM public.profiles p
  WHERE p.id=NEW.author_id;

  INSERT INTO public.notifications(
    user_id,actor_id,type,title,body,entity_type,entity_id,route
  )
  VALUES(
    admin_id,
    NEW.author_id,
    'admin_gallery_submission',
    'Gallery image awaiting approval',
    left(coalesce(uploader_name,'A student')||' submitted a new image to the Gallery.',180),
    'gallery_submission',
    NEW.id::text,
    'admin'
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_primary_admin_gallery_submission() FROM PUBLIC,anon,authenticated;

DROP TRIGGER IF EXISTS gallery_submission_admin_notification ON public.gallery_items;
CREATE TRIGGER gallery_submission_admin_notification
AFTER INSERT ON public.gallery_items
FOR EACH ROW
EXECUTE FUNCTION public.notify_primary_admin_gallery_submission();

CREATE OR REPLACE FUNCTION public.notify_primary_admin_new_report()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public,auth
AS $$
DECLARE
  admin_id uuid;
  reporter_name text;
  target_label text;
BEGIN
  SELECT u.id
    INTO admin_id
  FROM auth.users u
  JOIN public.profiles p ON p.id=u.id
  WHERE lower(coalesce(u.email,''))='mreyadishere@gmail.com'
    AND p.role='admin'
    AND coalesce(p.account_status,'active')='active'
  LIMIT 1;

  IF admin_id IS NULL OR admin_id=NEW.reporter_id THEN
    RETURN NEW;
  END IF;

  SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),'A student')
    INTO reporter_name
  FROM public.profiles p
  WHERE p.id=NEW.reporter_id;

  target_label := CASE lower(coalesce(NEW.target_type,''))
    WHEN 'gallery' THEN 'a Gallery image'
    WHEN 'post' THEN 'a post'
    WHEN 'comment' THEN 'a comment'
    WHEN 'reply' THEN 'a reply'
    WHEN 'profile' THEN 'a profile'
    WHEN 'user' THEN 'a user profile'
    WHEN 'article' THEN 'an article'
    WHEN 'circle' THEN 'a Circle'
    WHEN 'study_resource' THEN 'a Study resource'
    WHEN 'meeting' THEN 'a meeting'
    WHEN 'message' THEN 'a message'
    WHEN 'circle_message' THEN 'a Circle message'
    ELSE 'content'
  END;

  INSERT INTO public.notifications(
    user_id,actor_id,type,title,body,entity_type,entity_id,route
  )
  VALUES(
    admin_id,
    NEW.reporter_id,
    'admin_report',
    'New report received',
    left(coalesce(reporter_name,'A student')||' reported '||target_label||'. Reason: '||
      coalesce(nullif(NEW.reason,''),'Not specified'),180),
    'report',
    NEW.id::text,
    'admin'
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_primary_admin_new_report() FROM PUBLIC,anon,authenticated;

DROP TRIGGER IF EXISTS reports_admin_notification ON public.reports;
CREATE TRIGGER reports_admin_notification
AFTER INSERT ON public.reports
FOR EACH ROW
EXECUTE FUNCTION public.notify_primary_admin_new_report();

-- Keep the existing mobile and web push implementations intact, but classify
-- these two administrator-only alerts as announcements so both push pipelines
-- can deliver them to the admin's registered devices.
DO $push$
DECLARE
  signature text;
  definition text;
  updated_definition text;
  old_pattern text :=
    'when new\.type in[[:space:]]*\([[:space:]]*''admin_post''[[:space:]]*,[[:space:]]*''new_post''[[:space:]]*,[[:space:]]*''new_article''[[:space:]]*\)[[:space:]]*then[[:space:]]*''announcements''';
  new_branch text :=
    'when new.type in (''admin_post'',''new_post'',''new_article'',''admin_gallery_submission'',''admin_report'') then ''announcements''';
BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'private.enqueue_web_push_from_notification()',
    'private.enqueue_mobile_push_from_notification()'
  ]
  LOOP
    definition := pg_get_functiondef(to_regprocedure(signature));

    IF position('admin_gallery_submission' IN definition)>0
       AND position('admin_report' IN definition)>0 THEN
      CONTINUE;
    END IF;

    updated_definition := regexp_replace(definition,old_pattern,new_branch,'gi');

    IF updated_definition=definition THEN
      RAISE EXCEPTION 'push_notification_category_contract_unexpected: %',signature;
    END IF;

    EXECUTE updated_definition;
  END LOOP;
END;
$push$;

DO $verify$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.gallery_items'::regclass
      AND tgname='gallery_submission_admin_notification'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'gallery_admin_notification_trigger_missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.reports'::regclass
      AND tgname='reports_admin_notification'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'reports_admin_notification_trigger_missing';
  END IF;

  IF position('admin_gallery_submission' IN pg_get_functiondef('private.enqueue_web_push_from_notification()'::regprocedure))=0
     OR position('admin_report' IN pg_get_functiondef('private.enqueue_web_push_from_notification()'::regprocedure))=0
     OR position('admin_gallery_submission' IN pg_get_functiondef('private.enqueue_mobile_push_from_notification()'::regprocedure))=0
     OR position('admin_report' IN pg_get_functiondef('private.enqueue_mobile_push_from_notification()'::regprocedure))=0 THEN
    RAISE EXCEPTION 'admin_notification_push_mapping_missing';
  END IF;
END;
$verify$;
