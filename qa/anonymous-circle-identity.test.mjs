import assert from 'node:assert/strict';
import fs from 'node:fs';

const migration=fs.readFileSync('supabase/migrations/20261210110000_anonymous_circle_identity_foundation.sql','utf8');
assert.match(migration,/create table if not exists public\.circle_anonymous_identities/);
assert.match(migration,/primary key \(circle_id,user_id\)/);
assert.match(migration,/unique \(circle_id,anonymous_id\)/);
assert.match(migration,/anonymous_id ~ '\^\[0-9\]\{3\}\$'/);
assert.match(migration,/alter table public\.circle_anonymous_identities enable row level security/);
assert.match(migration,/revoke all on public\.circle_anonymous_identities from public,anon,authenticated/);
assert.match(migration,/pg_advisory_xact_lock\(hashtextextended\('neis\.anonymous\.identity:'/);
assert.match(migration,/function public\.neis_anonymous_identity_options\(\)/);
assert.match(migration,/limit 6/);
assert.match(migration,/function public\.neis_anonymous_identity_choose\(p_anonymous_id text\)/);
assert.match(migration,/anonymous_circle_members_only/);
assert.match(migration,/on conflict\(circle_id,user_id\) do nothing/);
assert.match(migration,/anonymous_id_capacity_reached/);
assert.match(migration,/from public\.circle_members cm[\s\S]*?cm\.status in \('active','muted'\)/);
assert.match(migration,/select all_circle_members\.user_id[\s\S]*?union[\s\S]*?select c\.owner_id[\s\S]*?order by all_circle_members\.user_id/);
assert.doesNotMatch(migration,/grant select on public\.circle_anonymous_identities/);
console.log('Anonymous Circle identity foundation checks passed.');

const lookup=fs.readFileSync('supabase/migrations/20261210120000_anonymous_circle_main_admin_lookup.sql','utf8');
assert.ok(lookup.includes('function public.neis_main_admin_lookup_anonymous_id(p_anonymous_id text)'));
assert.ok(lookup.includes('main_admin_required'));
assert.ok(lookup.includes("lower(u.email)='mreyadishere@gmail.com'"));
assert.ok(lookup.includes("u.id='25b556a3-ec6f-49e7-ac6c-1b09720e3bfd'::uuid"));
assert.ok(lookup.includes("p.role='admin'"));
assert.ok(lookup.includes('revoke all on function public.neis_main_admin_lookup_anonymous_id(text) from public,anon'));
assert.ok(lookup.includes('grant execute on function public.neis_main_admin_lookup_anonymous_id(text) to authenticated'));
console.log('Anonymous Circle main-admin lookup checks passed.');

const adminRpcs=fs.readFileSync('supabase/migrations/20261210130000_anonymous_circle_member_admin_rpcs.sql','utf8');
assert.ok(adminRpcs.includes('function public.neis_anonymous_actor_is_active_manager()'));
assert.ok(adminRpcs.includes("cm.status='active'"));
assert.ok(adminRpcs.includes("cm.role in ('owner','admin')"));
assert.equal((adminRpcs.match(/if not public\.neis_anonymous_actor_is_active_manager\(\) then/g)||[]).length,3);
assert.doesNotMatch(adminRpcs,/public\.circle_role\(target_circle\)/);
assert.ok(adminRpcs.includes('function public.neis_anonymous_member_directory()'));
assert.ok(adminRpcs.includes('returns table('));
assert.ok(adminRpcs.includes('anonymous_id text,'));
assert.ok(adminRpcs.includes('role text,'));
assert.ok(adminRpcs.includes('status text,'));
assert.ok(adminRpcs.includes('joined_at timestamptz'));
assert.ok(adminRpcs.includes('circle_admin_required'));
assert.ok(adminRpcs.includes('function public.neis_anonymous_member_set_role('));
assert.ok(adminRpcs.includes('function public.neis_anonymous_member_remove('));
assert.ok(adminRpcs.includes("p_role not in ('member','admin')"));
assert.ok(adminRpcs.includes('protected_member_role'));
assert.ok(adminRpcs.includes('neis_account_is_protected_admin'));
assert.ok(adminRpcs.includes('delete from public.circle_members'));
assert.ok(adminRpcs.includes('Keep the identity mapping; leave/rejoin must restore the same alias.'));
assert.ok(!adminRpcs.includes('returns table(\n  user_id uuid'));
assert.ok(adminRpcs.includes('revoke all on function public.neis_anonymous_member_directory() from public,anon'));
console.log('Anonymous Circle alias-only admin directory and moderation checks passed.');

const choices=fs.readFileSync('supabase/migrations/20261210140000_anonymous_circle_choice_tokens.sql','utf8');
assert.ok(choices.includes('circle_anonymous_identity_options'));
assert.ok(choices.includes('anonymous_id_not_offered_or_expired'));
assert.ok(choices.includes("o.issued_at>now()-interval '15 minutes'"));
assert.ok(choices.includes('pg_advisory_xact_lock'));
assert.ok(choices.includes('anonymous_id_immutable'));
assert.ok(choices.includes('unique(circle_id,anonymous_id)'));
assert.ok(choices.includes('issued_at<=now()-interval \'15 minutes\''));
assert.ok(choices.includes('delete from public.circle_anonymous_identity_options'));
const socialWorkflow=fs.readFileSync('.github/workflows/ovh-social-fast-v1.yml','utf8');
const messageWorkflow=fs.readFileSync('.github/workflows/ovh-circle-message-action-fix.yml','utf8');
const gameWorkflow=fs.readFileSync('.github/workflows/ovh-external-game-connectors.yml','utf8');
for (const [name,workflow] of [['social',socialWorkflow],['message',messageWorkflow],['games',gameWorkflow]]) {
  assert.match(workflow,/pull_request:\s+branches:\s+\[main\]/i, name+' validation must be limited to pull requests targeting main.');
  assert.match(workflow,/deploy:\s+if:\s+github\.ref == 'refs\/heads\/main'/, name+' deployment must be gated to main.');
  if (/^\s*push:/m.test(workflow)) {
    assert.match(workflow,/push:\s+branches:\s+\[main\]/i, name+' push deployment trigger must be limited to main.');
  }
}
console.log('Anonymous PR workflow isolation checks passed.');
console.log('Anonymous Circle issued-choice enforcement checks passed.');
