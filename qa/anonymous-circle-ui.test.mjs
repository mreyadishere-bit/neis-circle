import assert from 'node:assert/strict';
import fs from 'node:fs';

const social=fs.readFileSync('scripts/05-social.js','utf8');
const searchShim=fs.readFileSync('scripts/circle-member-search-v1.js','utf8');
const adminSql=fs.readFileSync('supabase/migrations/20261210130000_anonymous_circle_member_admin_rpcs.sql','utf8');

assert.ok(social.includes("anonymousCircle=String(c?.name||'').trim().toLocaleLowerCase()==='anonymous'"));
assert.ok(social.includes("const tabs=anonymousCircle?[['chat'"));
assert.ok(social.includes("renderAnonymousChatView(c,mine,members)"));
assert.ok(social.includes("state.circleTab==='chat'?renderAnonymousChatView(c,mine,members)"));
assert.ok(social.includes("data-anonymous-member-role"));
assert.ok(social.includes("data-anonymous-member-remove"));
assert.ok(social.includes("sb.rpc('neis_anonymous_member_directory')"));
assert.ok(social.includes("sb.rpc('neis_anonymous_member_set_role'"));
assert.ok(social.includes("sb.rpc('neis_anonymous_member_remove'"));
assert.ok(social.includes("sb.rpc('neis_anonymous_identity_options')"));
assert.ok(social.includes("sb.rpc('neis_anonymous_join')"));
assert.ok(social.includes("sb.rpc('neis_anonymous_leave')"));
assert.ok(social.includes("sb.rpc('neis_anonymous_my_membership')"));
assert.ok(social.includes("sb.rpc('neis_anonymous_circle_info')"));
assert.ok(social.includes('owner_id:info.is_owner?userId:null'));
assert.ok(social.includes("sb.rpc('neis_anonymous_identity_choose'"));
assert.ok(social.includes("sb.rpc('neis_main_admin_lookup_anonymous_id'"));
assert.ok(social.includes("if(!button||!isMainAdminUser())return"));
assert.ok(social.includes('data-anonymous-main-lookup-result'));
assert.ok(social.includes('data-anonymous-id-choice'));
assert.ok(social.includes("if(String(circle.name||'').trim().toLocaleLowerCase()==='anonymous')"));
assert.ok(social.includes("await openAnonymousIdentityPicker(circle.id)"));
assert.ok(social.includes('data-circle-member-search'));
assert.ok(!searchShim.includes('circleTabContent'));
assert.ok(!searchShim.includes('state.activeCircleId'));
assert.ok(adminSql.includes('returns table(anonymous_id text, role text, status text, joined_at timestamptz, is_protected boolean)'));
assert.ok(!adminSql.includes('returns table(user_id uuid'));
assert.ok(adminSql.includes('public.neis_account_is_protected_admin(target_user,null)'));
assert.ok(adminSql.includes("p_role not in ('member','admin')"));
assert.ok(adminSql.includes('delete from public.circle_members'));

const anonymousMarkup=social.slice(social.indexOf('function anonymousChatMessageMarkup(m,previous){'),social.indexOf('function patchAnonymousChatFlow',social.indexOf('function anonymousChatMessageMarkup(m,previous){')));
assert.match(anonymousMarkup,/class="chat-message circle-message anonymous-chat-message/);
assert.match(anonymousMarkup,/class="avatar anonymous-circle-message-avatar"/);
assert.match(anonymousMarkup,/class="circle-message-stack"/);
assert.match(anonymousMarkup,/class="bubble /);
assert.match(anonymousMarkup,/class="message-actions-trigger"/);
assert.doesNotMatch(anonymousMarkup,/anonymous-message-avatar|anonymous-message-actions|anonymous-quick-reactions/);
assert.doesNotMatch(anonymousMarkup,/Message deleted|deleted marker|m\.deleted_at/,'Anonymous chat must never render a deleted-message placeholder.');
assert.match(social,/function visibleAnonymousChatMessages\(\)[\s\S]*?filter\(message=>message&&!message\.deleted_at\)/,'Deleted Anonymous rows must be excluded from every in-memory chat render.');
assert.match(social,/function removeAnonymousChatActionMessage\(id\)[\s\S]*?filter\(message=>String\(message\.id\)!==key\)/,'A successful Anonymous delete must remove the bubble from local state.');
assert.match(social,/data\?\.deleted!==true[\s\S]*?removeAnonymousChatActionMessage\(id\)/,'The UI must remove a message only after the database confirms deletion.');
assert.match(social,/The message will disappear for everyone\./,'Anonymous delete confirmation must describe disappearance, not a deleted marker.');
const appCss=fs.readFileSync('styles/app.css','utf8');
assert.ok(appCss.includes('.anonymous-circle-message-avatar') && appCss.includes('font-size:14px!important'),'The anonymous ID must be large and readable in the themed avatar.');
const anonymousAvatarCss=appCss.slice(appCss.indexOf('v20261211 — Anonymous messages use the exact Circle avatar geometry'),appCss.indexOf('v20261211 — Circle member directories'));
const anonymousAvatarRule=anonymousAvatarCss.slice(anonymousAvatarCss.indexOf('{')+1,anonymousAvatarCss.indexOf('}')).replaceAll('line-height:','');
assert.ok(!anonymousAvatarRule.includes('width:')&&!anonymousAvatarRule.includes('height:')&&!anonymousAvatarRule.includes('border-radius:'),'Anonymous IDs must inherit the exact dimensions and shape of normal Circle avatars.');
const mobileCss=fs.readFileSync('styles/mobile-v30.css','utf8');
assert.ok(mobileCss.includes('.dm-like-circle-chat .chat-message>.avatar{') && mobileCss.includes('width:28px!important;height:28px!important;flex:0 0 28px!important;'),'Anonymous chat must retain the normal Circle mobile avatar size.')
assert.match(social,/window\.NEISAnonymousChatActionBridge=/);
assert.match(social,/const isAnonymous=!!row\.closest\('#anonymousChatFlow'\)/);
assert.match(social,/actionBridge\?\.replyMessage\?\.\(scope,messageId\)/);
assert.match(social,/state\.anonymousChatCanPin=!!\(mine\?\.status==='active'&&\['owner','admin'\]\.includes\(mine\.role\)\)/,'Only actual Circle owners/admins should be shown the Anonymous pin action.');
assert.match(social,/circleMemberSearchMarkup\(placeholder,label\)/);
assert.match(social,/data-circle-member-search-form/);
assert.match(social,/data-circle-member-search-results/);
assert.match(social,/addEventListener\('submit'/);
assert.match(social,/function applyCircleMemberDirectorySearch\(form\)/);
const membershipMigration=fs.readFileSync('supabase/migrations/20261211160000_anonymous_circle_membership_and_safe_notifications.sql','utf8');
assert.ok(membershipMigration.includes('returns jsonb'),'Anonymous self-membership contract must remain a single JSON object.');
assert.ok(social.includes('const own=Array.isArray(anonymousMembershipData)?anonymousMembershipData[0]:anonymousMembershipData'),'The frontend must read the self-only JSON membership object, not expect circle_id rows.');
assert.ok(social.includes('own?.is_member===true'),'A joined member is restored regardless of whether their alias has been assigned.');
assert.ok(social.includes('state.anonymousOwnMembershipRow=row'),'The self-only membership RPC is retained separately from the public Circle membership list.');
assert.ok(social.includes('const ownAnonymous=state.anonymousOwnMembershipRow'),'The current user’s private Anonymous membership survives normal circleMembers refreshes.');
assert.ok(social.includes('if(found){Object.assign(found,ownAnonymous);return found}'),'The private Anonymous membership takes precedence over a stale shared-array row.');
assert.ok(social.includes('state.circleMembers=rows;state.dataErrors.circleMembers=null'),'Ordinary Circle membership hydration remains unchanged; Anonymous access is isolated from it.');
assert.ok(social.includes('state.anonymousOwnMembershipRow=local'),'Joining Anonymous seeds the isolated private membership state.');
assert.ok(social.includes('state.anonymousOwnMembershipRow.anonymous_id=String(chosen)'),'Choosing an alias updates the isolated identity state.');
assert.ok(social.includes('state.anonymousOwnMembershipRow=null'),'Explicit leave/revocation clears the isolated membership state.');
assert.ok(social.includes('anonymousMembershipChange=ownChange&&String(byId(state.circleRows,circleId)?.name||\'\').trim().toLocaleLowerCase()===\'anonymous\''),'Realtime membership revocation must clear only the affected Anonymous identity.');
assert.ok(social.includes('const privateMembership=state.anonymousOwnMembershipRow'),'The Anonymous membership heartbeat updates the isolated private row.');
assert.ok(social.includes("role:own.role||'member'"),'The frontend restores the stored Anonymous Circle role.');
assert.ok(social.includes("joinedForHeader=anonymousCircle?['active','muted'].includes(mine?.status):mine?.status==='active'"),'Muted Anonymous members are not rendered as visitors.');
assert.ok(membershipMigration.includes('left join public.circle_anonymous_identities'),'Membership remains valid without an alias row.');
const deepLinks=fs.readFileSync('scripts/hash-route-open-v1.js','utf8');
assert.ok(deepLinks.includes('^circles\\/([^/?#]+)\\/(home|chat|members|meetings)'),'Circle deep links must retain the exact Circle ID and target tab.');
assert.ok(deepLinks.includes('window.NEISAppNavigation?.navigate')&&deepLinks.includes("navigate(target)"),'Nested Circle URLs must use the app router instead of falling back to a remembered top-level section.');

const anonymousReleaseWorkflow=fs.readFileSync('.github/workflows/ovh-anonymous-circle-release.yml','utf8');
const professionalReleaseWorkflow=fs.readFileSync('.github/workflows/ovh-professional-circle-ux.yml','utf8');
const anonymousPush=anonymousReleaseWorkflow.split('\n  push:\n')[1]?.split('\n  workflow_dispatch:')[0]||'';
assert.doesNotMatch(anonymousPush,/scripts\/05-social\.js/,'Frontend-only chat edits must not trigger the DB migration release on push.');
assert.match(anonymousPush,/\.github\/workflows\/ovh-anonymous-circle-release\.yml/,'Changes to the guarded release workflow itself must rerun its validation.');
assert.match(professionalReleaseWorkflow,/scripts\/05-social\.js/,'The frontend-only OVH release must publish the updated Circle chat runtime.');
assert.match(professionalReleaseWorkflow,/styles\/app\.css/,'The dedicated OVH frontend release must publish the updated message and search styles.');
const sharedAssetLegacyWorkflows=[
 '.github/workflows/ovh-social-fast-v1.yml',
 '.github/workflows/ovh-home-whatsapp-cta.yml',
 '.github/workflows/ovh-external-game-connectors.yml',
 '.github/workflows/ovh-magnus-private-chat.yml',
 '.github/workflows/neis-multi-school-support.yml',
 '.github/workflows/ovh-pwa-chat-realtime-autodeploy.yml',
 '.github/workflows/ovh-circle-voice-messages.yml',
 '.github/workflows/ovh-language-and-share-quality-20261203.yml',
 '.github/workflows/ovh-mark-all-read-incoming-sound-v7.yml',
 '.github/workflows/ovh-public-pages-i18n-20261204.yml'
];
function workflowPushPaths(workflowPath){
 const workflow=fs.readFileSync(workflowPath,'utf8');
 const start=workflow.indexOf('\n  push:');
 if(start<0)return '';
 const endings=['\n  workflow_dispatch:','\npermissions:','\nconcurrency:','\njobs:']
  .map(marker=>workflow.indexOf(marker,start+1))
  .filter(index=>index>=0);
 const end=endings.length?Math.min(...endings):workflow.length;
 return workflow.slice(start,end);
}
for(const workflowPath of sharedAssetLegacyWorkflows){
 const push=workflowPushPaths(workflowPath);
 assert.equal(push.includes('scripts/05-social.js'),false,workflowPath+' must not deploy a shared social-script-only change.');
}
assert.equal(workflowPushPaths('.github/workflows/ovh-language-and-share-quality-20261203.yml').includes('styles/app.css'),false,'Shared app.css edits use the dedicated Circle frontend release.');
const publicPagesPush=workflowPushPaths('.github/workflows/ovh-public-pages-i18n-20261204.yml');
assert.equal(publicPagesPush.includes('styles/app.css')||publicPagesPush.includes('qa/professional-circle-ux-v1.test.mjs'),false,'The public-pages release must not run for Circle frontend cache/style QA changes.');


console.log('Anonymous Circle UI privacy, unified chat markup, and member search checks passed.');
