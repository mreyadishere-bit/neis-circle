import assert from 'node:assert/strict';
import fs from 'node:fs';

const root=process.cwd();
const migration=fs.readFileSync(
  root+'/supabase/migrations/20261129143000_admin_gallery_report_notifications.sql',
  'utf8'
);

for(const token of [
  "notify_primary_admin_gallery_submission",
  "AFTER INSERT ON public.gallery_items",
  "NEW.approved",
  "admin_gallery_submission",
  "gallery_submission",
  "Gallery image awaiting approval",
  "notify_primary_admin_new_report",
  "AFTER INSERT ON public.reports",
  "admin_report",
  "New report received",
  "mreyadishere@gmail.com",
  "p.role='admin'",
  "coalesce(p.account_status,'active')='active'",
  "route",
  "'admin'",
  "private.enqueue_web_push_from_notification()",
  "private.enqueue_mobile_push_from_notification()",
  "admin_gallery_submission",
  "admin_report",
  "SECURITY DEFINER"
]){
  assert.ok(migration.toLowerCase().includes(token.toLowerCase()),
    'Admin alert migration is missing required contract: '+token);
}

assert.match(migration,/IF coalesce\(NEW\.approved,false\) THEN[\s\S]*RETURN NEW;/,
  'Already-approved admin Gallery uploads must not generate moderation requests');
assert.match(migration,/admin_id=NEW\.author_id/,
  'The primary admin must not receive a Gallery moderation alert for their own approved uploads');
assert.match(migration,/admin_id=NEW\.reporter_id/,
  'The primary admin must not receive a report notification for their own report');
assert.match(migration,/DROP TRIGGER IF EXISTS gallery_submission_admin_notification/,
  'Gallery notification trigger must be safely replaceable');
assert.match(migration,/DROP TRIGGER IF EXISTS reports_admin_notification/,
  'Report notification trigger must be safely replaceable');
assert.match(migration,/pg_get_functiondef\(to_regprocedure\(signature\)\)/,
  'Existing push functions must be extended without replacing their current logic');
assert.match(migration,/RAISE EXCEPTION 'push_notification_category_contract_unexpected/,
  'Deployment must stop rather than silently skip the push notification integration');
assert.match(migration,/reports_admin_notification_trigger_missing/,
  'Migration must verify the report trigger after installation');
assert.match(migration,/gallery_admin_notification_trigger_missing/,
  'Migration must verify the Gallery trigger after installation');
assert.match(migration,/admin_notification_push_mapping_missing/,
  'Migration must verify web and mobile push mappings after installation');

console.log('ADMIN_GALLERY_REPORT_NOTIFICATIONS_QA=PASS');
