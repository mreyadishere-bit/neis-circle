import assert from 'node:assert/strict';
import fs from 'node:fs';

const social=fs.readFileSync('scripts/05-social.js','utf8');
const searchShim=fs.readFileSync('scripts/circle-member-search-v1.js','utf8');
const adminSql=fs.readFileSync('supabase/migrations/20261210130000_anonymous_circle_member_admin_rpcs.sql','utf8');

assert.ok(social.includes("const anonymousCircle=String(c.name||'').trim().toLocaleLowerCase()==='anonymous'"));
assert.ok(social.includes("key!=='members'||!anonymousCircle||canManageCircle(c.id)"));
assert.ok(social.includes("Anonymous privacy is being secured"));
assert.ok(social.includes("Temporarily unavailable"));
assert.ok(social.includes("filter(([key])=>key!=='members'||!anonymousCircle||canManageCircle(c.id))"));
assert.ok(social.includes("data-anonymous-member-role"));
assert.ok(social.includes("data-anonymous-member-remove"));
assert.ok(social.includes("sb.rpc('neis_anonymous_member_directory')"));
assert.ok(social.includes("sb.rpc('neis_anonymous_member_set_role'"));
assert.ok(social.includes("sb.rpc('neis_anonymous_member_remove'"));
assert.ok(social.includes('data-circle-member-search'));
assert.ok(!searchShim.includes('circleTabContent'));
assert.ok(!searchShim.includes('state.activeCircleId'));
assert.ok(adminSql.includes('returns table(anonymous_id text, role text, status text, joined_at timestamptz)'));
assert.ok(!adminSql.includes('returns table(user_id uuid'));
assert.ok(adminSql.includes('public.neis_account_is_protected_admin(target_user,null)'));
assert.ok(adminSql.includes("p_role not in ('member','admin')"));
assert.ok(adminSql.includes('delete from public.circle_members'));
console.log('Anonymous Circle UI privacy and admin directory checks passed.');
