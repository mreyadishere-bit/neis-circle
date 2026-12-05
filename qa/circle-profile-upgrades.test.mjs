import assert from 'node:assert/strict';
import fs from 'node:fs';

const read=path=>fs.readFileSync(path,'utf8');
const social=read('scripts/05-social.js');
const css=read('styles/professional-circle-ux-v1.css');
const html=read('index.html');
const migration=read('supabase/migrations/20261205132000_circle_member_personal_pins.sql');
const membershipRecovery=read('supabase/migrations/20261205174500_circle_membership_recovery.sql');
const pkg=JSON.parse(read('package.json'));

// Pins belong to an individual active membership, not to the Circle itself.
assert.match(migration,/add column if not exists is_pinned boolean not null default false/);
assert.match(migration,/add column if not exists pinned_at timestamptz/);
assert.match(migration,/v_actor uuid := auth\.uid\(\)/);
assert.match(migration,/cm\.user_id = v_actor/);
assert.match(migration,/cm\.status = 'active'/);
assert.match(migration,/set_circle_pinned/);
assert.match(migration,/revoke all on function public\.set_circle_pinned\(uuid, boolean\) from anon/);
assert.match(migration,/grant execute on function public\.set_circle_pinned\(uuid, boolean\) to authenticated/);
assert.match(migration,/circle_members_user_pin_sort_idx/);

assert.match(social,/function circleIsPinned\(circleId\)/);
assert.match(social,/function sortCirclesWithViewerPins\(items\)/);
assert.match(social,/data-pin-circle=/);
assert.match(social,/set_circle_pinned/);
assert.match(social,/item\.is_pinned=next/,'Pin state must update optimistically before the RPC resolves.');
assert.match(social,/item\.is_pinned=previous\.is_pinned/,'Failed pin writes must restore the previous membership state.');
assert.match(social,/circle_id,user_id,role,status,joined_at,is_pinned,pinned_at/);
assert.match(social,/data-circle-href/,'Circle card banner previews must remain addressable after the card becomes an article.');
assert.match(social,/circlePinControl\(c\.id\)/,'Circle header includes the personal Pin control.');
assert.match(social,/function profileCircleRows\(profileId\)/);
assert.match(social,/byId\(state\.circleRows,member\.circle_id\)/,'Profile Circles must only use Circle rows visible to the viewer.');
assert.match(social,/function ensureProfileArticles\(profileId/);
assert.match(social,/eq\('status','published'\)/);
assert.match(social,/profile-activity-tabs/);
assert.match(social,/const tabs=\['posts','articles','circles'\]/);
assert.match(social,/data-profile-tab="'\+key\+'"/,'All three activity tabs are bound to their selected key.');
assert.match(social,/\['followers',followers,t\('Followers'/);
assert.match(social,/\['following',following,t\('Following'/);
assert.match(social,/data-profile-stat="'\+item\[0\]\+'"/,'Followers and Following stat actions are dynamically bound.');
assert.match(social,/openProfileConnections/);
assert.match(social,/data-read-article=/);

assert.match(css,/\.circle-pin-button\.is-pinned/);
assert.match(css,/\.circle-discovery-card\[data-circle-href\]/);
assert.match(css,/\.circle-discovery-grid \.circle-card-content>p[\s\S]*?-webkit-line-clamp:2/);
assert.match(css,/\.circle-discovery-grid \.circle-card-owner-avatar[\s\S]*?box-shadow:none/);
assert.match(css,/\.luxury-profile-hero/);
assert.match(css,/\.profile-activity-tabs/);
assert.match(css,/\.profile-articles-grid/);
assert.match(css,/\.profile-circles-grid/);
assert.match(css,/\.luxury-profile-hero[\s\S]*?@media\(max-width:760px\)/);
assert.match(css,/box-shadow:none!important;[\s\S]*?outline:0!important;[\s\S]*?border-color:transparent!important/);

assert.match(html,/scripts\/05-social\.js\?v=20261205-circle-membership-recovery-v1/);
assert.match(html,/professional-circle-ux-v1\.css\?v=20261205-circle-membership-recovery-v1/);
assert.ok(pkg.scripts['qa:unit'].includes('qa/circle-profile-upgrades.test.mjs'));
console.log('Circle personal pins, compact cards, clean avatars, and luxury profile checks passed.');

assert.match(social,/function circleOwnerId\\(circle\\)/);
assert.match(social,/function circleMembersFor\\(circle\\)/);
assert.match(social,/async function loadCircleMembershipRows\\(\\)/);
assert.match(social,/Legacy-column fallback succeeded/);
assert.match(social,/Public Circles created by this profile/);
assert.match(social,/const members=circleMembersFor\\(c\\)/);
assert.match(social,/__ownerFallback:true/);
assert.match(membershipRecovery,/add column if not exists is_pinned boolean not null default false/);
assert.match(membershipRecovery,/add column if not exists pinned_at timestamptz/);
assert.match(membershipRecovery,/create or replace function public\\.neis_circle_can_read_members/);
assert.match(membershipRecovery,/security definer/);
assert.match(membershipRecovery,/create policy circle_members_select_circle_access/);
assert.match(membershipRecovery,/grant select on public\\.circle_members to authenticated/);
assert.match(membershipRecovery,/on conflict\\(circle_id,user_id\\) do update/);
assert.match(css,/#view \\.circle-discovery-grid \\.circle-card-banner[\\s\\S]*?aspect-ratio:16 \\/ 9!important/);
assert.match(css,/profile-showcase-stats[\\s\\S]*?gap:1\\.5rem/);
assert.match(css,/profile-circles-grid>\\.empty[\\s\\S]*?grid-column:1 \\/ -1/);
