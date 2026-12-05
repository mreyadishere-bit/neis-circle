import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const migration=readFileSync('supabase/migrations/20261205103000_admin_control_room_metrics.sql','utf8');
const room=readFileSync('scripts/admin-control-room-v1.js','utf8');
const roomCss=readFileSync('styles/admin-control-room-v1.css','utf8');
const roles=readFileSync('scripts/main-admin-roles-v1.js','utf8');
const authStudio=readFileSync('scripts/main-admin-auth-studio-v5.js','utf8');
const dbUi=readFileSync('scripts/main-admin-db-storage-v1.js','utf8');
const usageUi=readFileSync('scripts/server-usage-admin-v1.js','utf8');
const index=readFileSync('index.html','utf8');
const sampler=readFileSync('scripts/ops/ovh-primary-admin-usage-sample.py','utf8');

for(const token of [
  'create table if not exists public.neis_admin_daily_metrics',
  'snapshot_date date primary key',
  'enable row level security',
  'force row level security',
  'revoke all on public.neis_admin_daily_metrics from public, anon, authenticated',
  'on conflict(snapshot_date) do update',
  'pg_database_size(current_database())',
  "o.metadata->>'size'",
  'count(*)::bigint from %I.%I',
  'public.messages',
  'public.circle_messages',
  'public.main_admin_control_room_metrics()',
  'create or replace function public.neis_record_admin_daily_metrics(p_include_technical boolean default false)',
  'technical_ready',
  'perform public.neis_record_admin_daily_metrics(false)',
  'auth.uid()',
  "public.neis_admin_is_owner()",
  'main_admin_server_usage_superadmin_legacy',
  'main_admin_database_storage_superadmin_legacy',
  'neis_admin_delete_account_superadmin_legacy',
  'revoke all on function public.main_admin_database_storage_superadmin_legacy',
  'grant execute on function public.main_admin_control_room_metrics() to authenticated'
]) assert.ok(migration.includes(token),'Missing Admin Control Room SQL contract: '+token);

assert.match(migration,/if auth\.uid\(\) is not null then[\s\S]*?not public\.is_admin\(\)/);
assert.match(migration,/if auth\.uid\(\) is null or auth\.role\(\)<>'authenticated' or not public\.neis_admin_is_owner\(\) then/);
assert.match(migration,/alter function public\.main_admin_auth_users\([\s\S]*?rename to main_admin_auth_users_superadmin_legacy/);
assert.match(migration,/revoke all on function public\.neis_admin_delete_account_superadmin_legacy\(uuid,text\) from public,anon,authenticated/);

for(const token of [
  "sb.rpc('main_admin_control_room_metrics')",
  'Promise.allSettled(jobs)',
  'acr-kpi-grid',
  'acrDailyGrowth',
  'data-acr-kpi',
  'total_users',
  'total_profiles',
  'pending_gallery',
  'pending_reports',
  'details.open=urgent',
  'sort((a,b)=>getDate(a.date).localeCompare(getDate(b.date)))',
  'Daily totals',
  'UTC',
  'Last updated'
]) assert.ok(room.includes(token),'Missing Control Room UI contract: '+token);

for(const token of ['grid-template-columns:repeat(4,minmax(0,1fr))','acr-disclosure-title','prefers-reduced-motion','@media(max-width:640px)'])
 assert.ok(roomCss.includes(token),'Missing responsive accordion styling: '+token);

assert.match(roles,/if\(!active\(\)\|\|!main\(\)\)return page/);
assert.match(roles,/const canAccess=Boolean\(perms\?\.owner\)/);
assert.match(authStudio,/authUser\?\.id===MAIN_ADMIN/);
assert.match(dbUi,/authUser\?\.id===OWNER/);
assert.match(dbUi,/neisDbCountRows/);
assert.match(dbUi,/details\.acr-disclosure/);
assert.ok(sampler.includes('public.neis_admin_daily_metrics'));
assert.ok(sampler.includes('public.neis_record_admin_daily_metrics(true)'));
assert.ok(sampler.includes('per_table_counts<>'));
assert.ok(sampler.includes('snapshot_missing'));
assert.ok(!migration.includes('pg_cron')&&!migration.includes('cron.schedule'));
assert.match(room,/const exact=history\.find\(row=>getDate\(row\.date\)===targetStr\)/);
assert.match(room,/return exact\|\|\(history\.length>1\?history\[0\]:null\)/);
assert.match(room,/\(isOwner\(\)\?'<div id="acrTechnical"/);
assert.match(usageUi,/authUser\?\.id===OWNER_ID/);
assert.ok(index.includes('styles/admin-control-room-v1.css?v=20261205-admin-control-room-v2'));
assert.ok(index.includes('scripts/admin-control-room-v1.js?v=20261205-admin-control-room-v3'));
console.log('ADMIN_CONTROL_ROOM_METRICS_AND_ACCESS=PASS');
