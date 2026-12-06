import assert from 'node:assert/strict';
import fs from 'node:fs';

const read=path=>fs.readFileSync(path,'utf8');
const social=read('scripts/05-social.js');
const css=read('styles/professional-circle-ux-v1.css');
const html=read('index.html');
const migration=read('supabase/migrations/20261205132000_circle_member_personal_pins.sql');
const membershipRecovery=read('supabase/migrations/20261205174500_circle_membership_recovery.sql');
const privateGeneral=read('supabase/migrations/20261205203000_profile_private_circles_general_enrollment.sql');
const authUserGeneral=read('supabase/migrations/20261205210000_general_circle_auth_user_enrollment.sql');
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

assert.match(social,/function circlePinIconMarkup\(\)[\s\S]*?circle-pin-head[\s\S]*?circle-pin-needle/,'Circle pins must use the refined angled thumbtack SVG.');
assert.match(css,/\.circle-pin-button\.is-pinned \.circle-pin-icon \.circle-pin-head[\s\S]*?fill:\s*currentColor !important/,'Pinned state must fill only the minimal pin head.');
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

assert.match(html,/scripts\/05-social\.js\?v=20261205-resilient-page-interaction-bindings-v3/);
assert.match(html,/professional-circle-ux-v1\.css\?v=20261206-profile-avatar-fallback-circle-v1/);
assert.match(html,/gallery-pinterest-v1\.css\?v=20261205-gallery-lightbox-mobile-v2/);
assert.ok(pkg.scripts['qa:unit'].includes('qa/circle-profile-upgrades.test.mjs'));
console.log('Circle personal pins, compact cards, clean avatars, and luxury profile checks passed.');


assert.ok(social.includes("function circleOwnerId(circle)"));
assert.ok(social.includes("function circleMembersFor(circle)"));
assert.ok(social.includes("async function loadCircleMembershipRows()"));
assert.ok(social.includes("Legacy-column fallback succeeded"));
assert.ok(social.includes("function canViewerSeePrivateCircle(circle,profileId)"));
assert.ok(social.includes("const members=circleMembersFor(c)"));
assert.ok(social.includes("__ownerFallback:true"));
assert.ok(membershipRecovery.includes("add column if not exists is_pinned boolean not null default false"));
assert.ok(membershipRecovery.includes("add column if not exists pinned_at timestamptz"));
assert.ok(membershipRecovery.includes("create or replace function public.neis_circle_can_read_members"));
assert.ok(membershipRecovery.includes("security definer"));
assert.ok(membershipRecovery.includes("create policy circle_members_select_circle_access"));
assert.ok(membershipRecovery.includes("grant select on public.circle_members to authenticated"));
assert.ok(membershipRecovery.includes("on conflict(circle_id,user_id) do update"));
assert.ok(css.includes("#view .circle-discovery-grid .circle-card-banner{"));
assert.ok(css.includes("aspect-ratio:16 / 9!important"));
assert.ok(css.includes("gap:1.5rem!important"));
assert.ok(css.includes(".profile-circles-grid>.empty"));

assert.ok(privateGeneral.includes("profile_visible_circles"));
assert.ok(privateGeneral.includes("circles_private_visibility_guard"));
assert.ok(privateGeneral.includes("circle_members_private_visibility_guard"));
assert.ok(privateGeneral.includes("on conflict(circle_id,user_id) do nothing"));
assert.ok(authUserGeneral.includes("auto_join_general_circle_auth_user"));
assert.ok(authUserGeneral.includes("auto_join_general_circle_after_auth_insert"));
assert.ok(authUserGeneral.includes("from auth.users u"));
assert.ok(authUserGeneral.includes("on conflict(circle_id,user_id) do nothing"));

assert.ok(authUserGeneral.includes('insert into public.profiles(id,full_name)'));
assert.ok(authUserGeneral.includes("'NEIS Student'"));
assert.ok(authUserGeneral.includes('onboarding_complete'));


// Discussion emoji picker must escape the modal's overflow clipping and remain scrollable.
const themeRefinements=read('styles/theme-refinements-v1.css');
assert.match(social,/function positionDiscussionEmojiPicker\(toggle, popover\)/);
assert.match(social,/document\.body\.appendChild\(popover\)/);
assert.match(social,/closeDiscussionEmojiPicker/);
assert.match(social,/positionDiscussionEmojiPicker\(current\.toggle, current\.popover\)/);
assert.match(social,/input\.setRangeText\(emoji, start, end, 'end'\)/);
assert.match(social,/popover\.remove\(\)/);
assert.match(themeRefinements,/#replyEmojiPopover\.neis-discussion-emoji-popover/);
assert.match(themeRefinements,/overflow-y: auto !important/);
assert.match(themeRefinements,/overscroll-behavior: contain !important/);
assert.match(themeRefinements,/touch-action: pan-y/);

// Profile initials and uploaded avatars share the same circular profile-header geometry.
assert.match(themeRefinements,/#view \.luxury-profile-hero \.profile-showcase-avatar > \.avatar/);
assert.match(themeRefinements,/aspect-ratio: 1 \/ 1 !important/);
assert.match(themeRefinements,/border-radius: 50% !important/);
assert.match(css,/#view \.luxury-profile-hero \.profile-showcase-avatar[\s\S]*?clip-path: circle\(50% at 50% 50%\) !important/);
assert.match(css,/#view \.luxury-profile-hero \.profile-showcase-avatar \.avatar[\s\S]*?border-radius: 50% !important/);
assert.match(css,/@media \(max-width: 760px\)[\s\S]*?\.profile-showcase-avatar[\s\S]*?width: 68px !important/);
assert.match(css,/@media \(max-width: 560px\)[\s\S]*?\.profile-showcase-avatar[\s\S]*?width: 58px !important/);
assert.ok(html.includes('styles/theme-refinements-v1.css?v=20261205-notifications-clickability-v1'));
assert.ok(html.includes('styles/professional-circle-ux-v1.css?v=20261206-profile-avatar-fallback-circle-v1'));
assert.ok(!html.includes('discussion-emoji-avatar-fix-v1'),'Fixes must use the existing production-loaded assets.');
console.log('Discussion emoji picker and profile avatar regression checks passed.');
