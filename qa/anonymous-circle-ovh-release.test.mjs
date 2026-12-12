import assert from "node:assert/strict";
import fs from "node:fs";

const workflow = fs.readFileSync(".github/workflows/ovh-anonymous-circle-release.yml", "utf8");
const deploy = fs.readFileSync("scripts/ops/ovh-deploy-anonymous-circle.py", "utf8");
const socialWorkflow = fs.readFileSync(".github/workflows/ovh-social-fast-v1.yml", "utf8");
const messageWorkflow = fs.readFileSync(".github/workflows/ovh-circle-message-action-fix.yml", "utf8");
const gameWorkflow = fs.readFileSync(".github/workflows/ovh-external-game-connectors.yml", "utf8");
const roleRepair = fs.readFileSync("supabase/migrations/20261210105000_anonymous_circle_role_helper_repair.sql", "utf8");
const settingsRepair = fs.readFileSync("supabase/migrations/20261210154000_repair_notification_broadcast_settings.sql", "utf8");
const broadcastRepair = fs.readFileSync("supabase/migrations/20261210155000_repair_missing_post_broadcast_function.sql", "utf8");
const newCircleNotificationMigration = fs.readFileSync("supabase/migrations/20261212120000_anonymous_circle_new_circle_notifications.sql", "utf8");
const deletedMessageMigration = fs.readFileSync("supabase/migrations/20261212130000_anonymous_circle_deleted_messages_hidden.sql", "utf8");

const migrations = [
  "20261210105000_anonymous_circle_role_helper_repair.sql",
  "20261210110000_anonymous_circle_identity_foundation.sql",
  "20261210120000_anonymous_circle_main_admin_lookup.sql",
  "20261210130000_anonymous_circle_member_admin_rpcs.sql",
  "20261210140000_anonymous_circle_choice_tokens.sql",
  "20261210150000_anonymous_circle_raw_data_privacy_gate.sql",
  "20261210154000_repair_notification_broadcast_settings.sql",
  "20261210155000_repair_missing_post_broadcast_function.sql",
  "20261210160000_anonymous_circle_rpc_and_notification_guards.sql",
  "20261210170000_anonymous_circle_safe_chat_api.sql",
  "20261210180000_anonymous_circle_historical_alias_backfill.sql",
  "20261210190000_anonymous_circle_audio_privacy_gate.sql",
  "20261210191000_anonymous_circle_profile_and_report_privacy.sql",
  "20261210200000_anonymous_circle_poll_identity_privacy.sql",
  "20261210201000_anonymous_circle_safe_circle_rpc_guards.sql",
  "20261210202000_anonymous_circle_private_realtime.sql",
  "20261210203000_anonymous_circle_membership_notifications.sql",
  "20261211160000_anonymous_circle_membership_and_safe_notifications.sql",
  "20261212120000_anonymous_circle_new_circle_notifications.sql",
  "20261212130000_anonymous_circle_deleted_messages_hidden.sql"
];

for (const migration of migrations) {
  assert.ok(deploy.includes(`"${migration}"`), `OVH deploy script is missing ${migration}`);
  assert.ok(workflow.includes(migration), `OVH workflow is missing ${migration}`);
}
const migrationStageStart=workflow.indexOf('supabase/migrations/20261210105000_anonymous_circle_role_helper_repair.sql');
const migrationStageEnd=workflow.indexOf('"$target:$stage/migrations/"',migrationStageStart);
assert.ok(migrationStageStart>=0&&migrationStageEnd>migrationStageStart,'The OVH migration staging batch must be present.');
assert.ok(
  workflow.slice(migrationStageStart,migrationStageEnd).includes('supabase/migrations/20261212120000_anonymous_circle_new_circle_notifications.sql'),
  'The latest new-Circle notification migration must be copied to OVH staging before preflight.'
);
assert.ok(
  workflow.slice(migrationStageStart,migrationStageEnd).includes('supabase/migrations/20261212130000_anonymous_circle_deleted_messages_hidden.sql'),
  'The deleted-message visibility migration must be copied to OVH staging before preflight.'
);
assert.match(deletedMessageMigration,/cm\\.deleted_at is null/,'OVH release must stage the migration that filters deleted Anonymous messages from history.');
assert.match(deletedMessageMigration,/jsonb_build_object\\('id',p_message_id,'deleted',true\\)/,'OVH release must stage the minimal delete acknowledgement contract.');

for (const file of [workflow, socialWorkflow, messageWorkflow, gameWorkflow]) {
  assert.match(file, /group: \$\{\{ github\.event_name == 'pull_request' && format\('ovh-release-validation-/);
  assert.match(file, /'ovh-frontend-caddy-release'/);
}

assert.match(workflow, /pull_request:\s+branches: \[main\]/);
assert.match(workflow, /preflight:\s+name: Read-only OVH preflight[\s\S]*?if: \(github\.event_name == 'push' \|\| github\.event_name == 'workflow_dispatch'\) && github\.ref == 'refs\/heads\/main'/);
assert.match(workflow, /publish:\s+name: Apply database release[\s\S]*?if: \(github\.event_name == 'push' \|\| github\.event_name == 'workflow_dispatch'\) && github\.ref == 'refs\/heads\/main'/);
assert.match(workflow, /needs: preflight/);

assert.ok(deploy.includes("public.neis_anonymous_my_membership()"));
assert.ok(deploy.includes("public.notify_anonymous_circle_chat_message()"));
assert.ok(deploy.includes("circle_messages_notify_anonymous_members"));
assert.match(deploy, /"supabase-db"/);
assert.match(deploy, /"pg_dump", "-Fc"/);
assert.match(deploy, /"pg_restore", "--list"/);
assert.match(deploy, /"psql", "-X", "-A", "-t", "-v"/);
assert.match(deploy, /BEGIN;\\n/);
assert.match(deploy, /def database_shape_preflight\(\)/);
assert.match(deploy, /def custom_backup_listing_is_valid\(return_code, listing_text\)/);
assert.match(deploy, /pg_restore", "--list"/);
assert.match(deploy, /Archive created at/);
assert.match(deploy, /Format:\\s\*CUSTOM/);
assert.match(deploy, /database_shape_preflight\(\)/);
assert.match(deploy, /patch_index\(original_index, staged_index\)/);
assert.match(deploy, /def expected_release_file_set\(source_files\)/);
assert.match(deploy, /verify_release_file_set\(source_files, release_files\)/);
assert.match(deploy, /IMMUTABLE_RELEASE_FILE_SET_CHANGED/);
assert.match(deploy, /ACTIVE_INDEX_BASE_SOCIAL_SCRIPT_MISSING/);
assert.match(deploy, /def insert_script_reference\(index_html, tag, path\)/);
assert.match(deploy, /staged_reference_tag\(staged_index_html/);
assert.ok(deploy.includes("to_regprocedure('public.neis_anonymous_circle_current_role(uuid)')"));
assert.ok(deploy.includes("has_function_privilege('authenticated','public.neis_anonymous_circle_current_role(uuid)','EXECUTE')"));
assert.ok(deploy.includes("NOT has_function_privilege('anon','public.neis_anonymous_circle_current_role(uuid)','EXECUTE')"));
assert.match(roleRepair, /create or replace function public\.neis_anonymous_circle_current_role\(target_circle uuid\)/);
assert.match(roleRepair, /cm\.status in \('active','muted'\)/);
assert.match(roleRepair, /revoke all on function public\.neis_anonymous_circle_current_role\(uuid\) from public,anon/);
assert.match(roleRepair, /grant execute on function public\.neis_anonymous_circle_current_role\(uuid\) to authenticated/);
assert.match(settingsRepair, /create table if not exists public\.notification_broadcast_settings/);
assert.match(settingsRepair, /create or replace function public\.get_notification_broadcast_settings\(\)/);
assert.match(settingsRepair, /create or replace function public\.set_notification_broadcast_setting\(/);
assert.match(settingsRepair, /revoke all on table public\.notification_broadcast_settings from anon, authenticated/);
assert.match(broadcastRepair, /create or replace function public\.broadcast_new_post\(\)/);
assert.match(broadcastRepair, /security definer/);
assert.match(broadcastRepair, /revoke all on function public\.broadcast_new_post\(\) from public,anon,authenticated/);
assert.match(broadcastRepair, /create or replace function public\.broadcast_new_circle\(\)/);
assert.match(broadcastRepair, /create or replace function public\.broadcast_new_meeting\(\)/);
assert.match(broadcastRepair, /revoke all on function public\.broadcast_new_circle\(\) from public,anon,authenticated/);
assert.match(broadcastRepair, /revoke all on function public\.broadcast_new_meeting\(\) from public,anon,authenticated/);
assert.match(newCircleNotificationMigration, /values \('new_circle',true,false\)/, 'New public Circles must enable in-site notifications by default without enabling email broadcasts.');
assert.match(newCircleNotificationMigration, /on conflict \(event_key\) do update[\s\S]*?set site_enabled=true/, 'The in-site new-Circle setting must be enabled on existing OVH installations too.');
assert.doesNotMatch(newCircleNotificationMigration, /\bset\s+[^;]*email_enabled/i, 'The migration must preserve the separate email notification preference.');
assert.ok(deploy.includes("to_regprocedure('public.broadcast_new_circle()')"));
assert.ok(deploy.includes("to_regprocedure('public.broadcast_new_meeting()')"));
assert.ok(deploy.includes("to_regclass('public.notification_broadcast_settings')"));
assert.ok(deploy.includes("to_regprocedure('public.get_notification_broadcast_settings()')"));
assert.ok(deploy.includes("to_regprocedure('public.set_notification_broadcast_setting(text,boolean,boolean)')"));
assert.ok(deploy.includes("to_regprocedure('public.broadcast_new_post()')"));
assert.ok(deploy.includes("to_regclass('public.notification_broadcast_settings')"));
assert.ok(deploy.includes("WHERE event_key='new_circle' AND site_enabled IS TRUE"), 'OVH release verification must confirm in-site new-Circle broadcasts are enabled.');
assert.doesNotMatch(deploy, /staged_migration_sql\(rollback=/);
assert.doesNotMatch(deploy, /ROLLBACK;/);
assert.match(deploy, /COMMIT;\\nNOTIFY pgrst/);
assert.match(deploy, /supabase-caddy/);
assert.match(deploy, /"up", "-d", "--no-deps", "caddy"/);
assert.match(deploy, /frontend-public\.before-anonymous-circle\.yml/);
assert.match(deploy, /fcntl\.LOCK_EX/);
assert.match(deploy, /ANONYMOUS_OVH_AUTH_DB_REALTIME_STORAGE_EDGE=NOT_RESTARTED/);
assert.doesNotMatch(deploy, /supabase\.co|SUPABASE_SERVICE_ROLE_KEY/i);
assert.doesNotMatch(deploy, /docker.*up.*-d.*(?:auth|realtime|storage|db)/i);

console.log("Anonymous Circle OVH release safety contract checks passed.");
