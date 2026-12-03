import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(
  'supabase/migrations/20261203125500_suppress_notifications_for_inactive_accounts.sql',
  'utf8'
);
const lower = migration.toLowerCase();

for (const table of [
  'public.notifications',
  'public.email_notification_outbox',
  'public.push_notification_outbox',
  'public.web_push_outbox',
]) {
  assert.ok(lower.includes('on '+table), 'Missing inactive-recipient guard on '+table);
}
assert.match(migration,/account_state\s*<>\s*'active'/i);
assert.match(migration,/return null/i);
assert.match(migration,/push_devices_keep_inactive_disabled/i);
assert.match(migration,/web_push_keep_inactive_disabled/i);
assert.match(migration,/new\.enabled\s*:=\s*false/i);
assert.match(migration,/before insert or update on public\.push_devices/i);
assert.match(migration,/before insert or update on public\.web_push_subscriptions/i);
console.log('INACTIVE_ACCOUNT_NOTIFICATION_GUARDS=PASS');
console.log('EMAIL_MOBILE_WEB_PUSH_AND_IN_APP=PASS');
console.log('DEACTIVATED_PUSH_ENDPOINTS_STAY_DISABLED=PASS');
