import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const html = read('index.html');
const js = read('scripts/professional-circle-ux-v1.js');
const social = read('scripts/05-social.js');
const core = read('scripts/01-core.js');
const admin = read('scripts/02-content-admin.js');
const articles = read('scripts/articles-v27.js');
const multiSchool = read('scripts/multi-school-v1.js');
const searchAvatars = read('scripts/search-result-avatars-v1.js');
const runtimeCore = read('scripts/runtime-core-v166.js');
const authStudio = read('scripts/main-admin-auth-studio-v5.js');
const publicDeploy = read('scripts/ops/ovh-deploy-public-pages-i18n-20261204.py');
const publicWorkflow = read('.github/workflows/ovh-public-pages-i18n-20261204.yml');
const circleWorkflow = read('.github/workflows/ovh-professional-circle-ux.yml');
const circleDeploy = read('scripts/ops/ovh-deploy-professional-circle-ux.py');
const css = read('styles/professional-circle-ux-v1.css');
const appCss = read('styles/app.css');
const uiCss = read('styles/ui-v14.css');
const sql = read('supabase/migrations/20261204190000_general_circle_study_access.sql');
const enrollmentSql = read('supabase/migrations/20261204200000_general_circle_login_safeguard.sql');

assert.match(html, /professional-circle-ux-v1\.css/, 'The professional theme stylesheet must be loaded.');
assert.match(html, /professional-circle-ux-v1\.js/, 'The Circle UX layer must be loaded.');
assert.ok(html.indexOf('professional-circle-ux-v1.css') > html.indexOf('neis-circle-voice-recorder-20261201-v4.css'), 'The final theme layer must load after the other feature styles.');
assert.match(js, /function protectStudyRoute/, 'Direct Study URL access must be guarded.');
assert.match(js, /\['neis', 'nile egyptian international schools', 'nile egyptian international school'\]\.includes\(normalized\)/, 'Study navigation must use the same exact NEIS school aliases as multi-school onboarding.');
assert.match(js, /syncStudyNavigation/, 'Study navigation visibility must be synchronized.');
assert.match(js, /general-circle-card/, 'The official General Circle must receive featured styling.');
assert.match(js, /circle-member-controls/, 'Circle owner controls must be rendered as an inline control group.');
assert.match(js, /data-circle-chat-fullscreen/, 'Circle Chat must expose its fullscreen control.');
assert.match(js, /event\.key === 'Escape'/, 'Fullscreen must be dismissible with Escape.');
assert.match(css, /--paper: #111a23/, 'Dark mode must use layered surfaces rather than pure black.');
assert.match(css, /max-height: 392px/, 'The Circle member sidebar must have a bounded scroll height.');
assert.match(css, /circle-member-controls select\[data-member-role\]/, 'The role selector must receive the pill styling.');
assert.match(sql, /auto_join_general_circle_after_profile_insert/, 'New profiles must be auto-enrolled in General Circle.');
assert.match(sql, /on conflict\(circle_id,user_id\) do nothing/i, 'General Circle membership backfill must be idempotent.');
assert.match(sql, /study_access_is_neis\(\)/, 'Study access must also be guarded by database policies.');
assert.match(js, /function safeAvatarUrl/, 'Uploaded profile photo URLs must be resolved before initials fallbacks.');
assert.doesNotMatch(js, /metadata\.avatar_url|metadata\.picture/, 'Google OAuth profile photos must never be used as avatar fallbacks.');
assert.match(js, /safeAvatarUrl\(profile\.avatar_url\)/, 'The shared avatar bridge must accept only the profile avatar field.');
assert.match(js, /isApprovedAvatarUrl/, 'Only NEIS-approved avatar URLs may pass the shared validator.');
assert.match(js, /community-media/, 'Uploaded photos must use the NEIS media bucket.');
assert.match(js, /profile-avatars/, 'Uploaded photos must be stored in a dedicated NEIS profile-avatar folder.');
assert.match(css, /--primary:\s*var\(--accent\)/, 'The primary token must track the active theme accent.');
assert.doesNotMatch(core, /style="--avatar:/, 'The shared initials renderer must not add per-person avatar colors.');
assert.doesNotMatch(core, /p\.color\s*\|\|\s*"#7056d8"/, 'The shared initials renderer must not use the legacy purple fallback.');
assert.match(appCss, /\.avatar\{[^}]*background:var\(--primary,var\(--accent\)\)/, 'Base avatars must use the theme primary.');
assert.match(css, /\.avatar, \.mini-avatar\s*\{[^}]*background: var\(--primary\)/, 'Shared avatar styles must use the theme primary.');
assert.match(uiCss, /\.top-actions #topAvatar\{[^}]*background:var\(--primary,var\(--accent\)\)/, 'Navbar avatar must use the theme primary.');
assert.doesNotMatch(uiCss, /avatar-purple|#7357e8/, 'The hardcoded purple navbar avatar palette must be removed.');
for (const [name, source] of [
  ['social', social], ['content admin', admin], ['articles', articles],
  ['multi-school', multiSchool], ['search avatars', searchAvatars], ['runtime core', runtimeCore]
]) {
  assert.doesNotMatch(source, /color\s*:\s*['"]#(?:7056d8|006f5b)['"]/, name + ' must not assign an individual avatar color.');
}
assert.doesNotMatch(social, /color:sameBranch\?/, 'Circle chat initials must not switch colors by branch.');
assert.doesNotMatch(runtimeCore, /color:previous\.color/, 'Realtime post avatars must not preserve a prior per-user color.');
assert.match(authStudio, /background:var\(--primary,var\(--accent\)\)/, 'Admin Studio initials must use the active theme primary.');
assert.match(css, /:has\(img\)[\s\S]*?background: transparent !important/, 'Image-containing avatar wrappers must remain transparent.');
assert.match(css, /#neisAuthStudio \.st-avatar/, 'Admin Studio initials must use the same theme primary token.');
assert.match(css, /#view \.amd-avatar/, 'Admin directory initials must use the same theme primary token.');
assert.match(css, /#topAvatar:has\(img\)/, 'The navbar image wrapper must stay transparent.');
assert.match(css, /\.neis-avatar-preview img\s*\{\s*background: transparent !important/, 'Transparent illustrations must not get a chooser-preview backing color.');
assert.match(css, /user-avatar\.has-profile-image[\s\S]*?background:transparent!important/, 'Image avatars must not receive the theme-colored initials background.');
assert.match(js, /\['topAvatar','railAvatar'\]/, 'Both navbar avatar slots must use the logged-in profile photo.');
assert.match(core, /profiles!posts_author_id_fkey\(full_name,grade,campus,avatar_url\)/, 'Feed rows must carry each author’s uploaded profile photo.');
assert.match(core, /author_id:p\.author_id,avatar_url:p\.profiles\?\.avatar_url/, 'The initial feed model must retain author identity and photo URL.');
assert.match(publicDeploy, /'scripts\/01-core\.js'/, 'The production frontend release must copy the updated core script.');
assert.match(publicDeploy, /CORE_POST_AVATAR_SOURCE_MISSING/, 'The frontend release must verify the post-avatar data contract.');
assert.match(publicWorkflow, /for file in 01-core\.js/, 'The frontend workflow must stage the refreshed core script.');
assert.match(publicWorkflow, /core_js=get\('\/scripts\/01-core\.js\?v=159\.20-theme-primary-avatars-v1'\)/, 'Public verification must fetch the refreshed core asset.');
assert.match(publicDeploy, /'styles\/ui-v14\.css'/, 'The deployment release must copy the navbar stylesheet.');
assert.match(publicWorkflow, /styles\/ui-v14\.css/, 'The deployment workflow must stage the navbar stylesheet.');
assert.match(publicWorkflow, /multi-school-v1\.js/, 'The main release must stage the multi-school avatar renderer.');
assert.match(publicWorkflow, /search-result-avatars-v1\.js/, 'The main release must stage global search avatars.');
assert.match(publicWorkflow, /runtime-core-v166\.js/, 'The main release must stage the realtime avatar model.');
assert.match(publicWorkflow, /main-admin-auth-studio-v5\.js/, 'The main release must stage Admin Studio initials.');
assert.match(publicDeploy, /scripts\/multi-school-v1\.js/, 'The immutable release must include the multi-school module.');
assert.match(publicDeploy, /scripts\/search-result-avatars-v1\.js/, 'The immutable release must include global search avatars.');
assert.match(publicDeploy, /scripts\/runtime-core-v166\.js/, 'The immutable release must include the realtime avatar model.');
assert.match(publicDeploy, /scripts\/main-admin-auth-studio-v5\.js/, 'The immutable release must include Admin Studio initials.');
assert.match(html, /scripts\/multi-school-v1\.js\?v=20261204-theme-primary-avatars-v4/, 'The multi-school avatar module must use a fresh cache version.');
assert.match(html, /scripts\/search-result-avatars-v1\.js\?v=20261204-theme-primary-avatars-v3/, 'The search avatar module must use a fresh cache version.');
assert.match(html, /scripts\/runtime-core-v166\.js\?v=20261204-theme-primary-avatars-v3/, 'The realtime avatar module must use a fresh cache version.');
assert.match(html, /scripts\/main-admin-auth-studio-v5\.js\?v=20261204-theme-primary-avatars-v2/, 'The Admin Studio avatar module must use a fresh cache version.');
assert.match(publicDeploy, /styles\/ui-v14\.css\?v=20261204-theme-primary-avatars-v1/, 'The deployment contract must validate the navbar stylesheet version.');
assert.match(admin, /select\('id,full_name,username,avatar_url,grade,branch,campus,bio,interests,role,onboarding_complete'\)/, 'The profile directory must provide uploaded photos to member, Circle and suggested-person avatars.');
assert.match(admin, /window\.NEISProfessionalCircleUX\?\.syncTopAvatar\?\.\(\)/, 'Navbar avatars must refresh after profile-directory hydration.');
assert.match(admin, /avatar_url:m\.avatar_url\|\|""/, 'Discover student cards must retain the uploaded avatar URL.');
assert.match(publicDeploy, /'scripts\/02-content-admin\.js'/, 'The public frontend release must include the refreshed profile-directory renderer.');
assert.match(publicWorkflow, /for file in 01-core\.js 02-content-admin\.js/, 'The public workflow must stage both core and profile-directory runtime assets.');
assert.match(publicDeploy, /scripts\/02-content-admin\.js\?v=20261204-theme-primary-avatars-v4/, 'The production deploy helper must validate the current profile-directory asset version.');
assert.match(publicDeploy, /styles\/professional-circle-ux-v1\.css\?v=20261204-theme-primary-avatars-v3/, 'The production deploy helper must validate the current transparent-avatar stylesheet version.');

assert.match(js, /__neisPhotoBridge/, 'Shared avatar rendering must prefer actual profile photos site-wide.');
assert.match(social, /function circleCreatorAvatar\(p\)/, 'Circle creator avatars must be rendered from the social module.');
assert.match(social, /async function ensureGeneralCircleMembershipOnLoad\(\)/, 'Loading an authenticated session must run the General Circle safeguard.');
assert.match(social, /await ensureGeneralCircleMembershipOnLoad\(\)/, 'The General Circle safeguard must run before the membership list is loaded.');
assert.match(social, /ensure_general_circle_membership/, 'The session safeguard must call the database membership RPC.');
assert.match(social, /sb\.auth\.onAuthStateChange\(\(event,session\)/, 'The session safeguard must listen for sign-out and account switches.');
assert.match(social, /event==='SIGNED_OUT'/, 'A new login after signing out must re-run the General Circle membership check.');
assert.match(social, /generalCircleAuthGeneration/, 'An older in-flight session check must not mark a newly changed session as enrolled.');
assert.match(social, /creatorInitials=.*initials\(name\)/, 'Circle creator fallback initials must use the same shared initials helper as profile avatars.');
assert.match(js, /circle-chat-fullscreen-shell/, 'Fullscreen Circle Chat must use a dedicated fixed overlay shell.');
assert.match(js, /installRenderStabilityGuard/, 'Fullscreen Circle Chat must survive realtime or focus-triggered render calls.');
assert.match(css, /grid-template-columns: minmax\(270px, 320px\) minmax\(0, 1fr\)/, 'Fullscreen Circle Chat must use a two-column layout.');
assert.match(css, /border-radius: 50% !important/, 'User avatar elements must be circular.');
assert.match(enrollmentSql, /ensure_general_circle_membership/, 'The login RPC must ensure current users are enrolled.');
assert.match(enrollmentSql, /pg_advisory_xact_lock\(hashtext\('neis\.general-circle\.ensure'\)\)/, 'Concurrent first logins must serialize General Circle creation.');
assert.equal([...enrollmentSql.matchAll(/pg_advisory_xact_lock\(hashtext\('neis\.general-circle\.ensure'\)\)/g)].length, 2, 'The backfill and login RPC must share the same enrollment lock.');
assert.match(enrollmentSql, /on conflict\(circle_id,user_id\) do nothing/i, 'The General Circle backfill and triggers must be idempotent.');
assert.match(enrollmentSql, /after insert on public\.profiles/, 'New profile creation must auto-enroll new users.');
assert.match(enrollmentSql, /public\.account_is_allowed\(p\.id\)/, 'Backfill must preserve account eligibility restrictions.');



assert.match(circleWorkflow, /scripts\/01-core\.js/, 'The secondary UX release must stage the shared renderer.');
assert.match(circleWorkflow, /styles\/app\.css/, 'The secondary UX release must stage base avatar CSS.');
assert.match(circleWorkflow, /styles\/ui-v14\.css/, 'The secondary UX release must stage navbar avatar CSS.');
assert.match(circleWorkflow, /professional-circle-ux-v1\.css\?v=20261204-theme-primary-avatars-v3/, 'The secondary workflow must use the current avatar stylesheet version.');
assert.match(circleDeploy, /CORE_TAG = '<script src="scripts\/01-core\.js\?v=159\.20-theme-primary-avatars-v1"/, 'The secondary release must update the shared avatar renderer.');
assert.match(circleDeploy, /APP_TAG = '<link rel="stylesheet" href="styles\/app\.css\?v=20261204-theme-primary-avatars-v1">/, 'The secondary release must update the base styles.');
assert.match(circleDeploy, /UI_TAG = '<link rel="stylesheet" href="styles\/ui-v14\.css\?v=20261204-theme-primary-avatars-v1">/, 'The secondary release must update the navbar styles.');
assert.match(circleDeploy, /LIVE_ASSET_HASH_MISMATCH_/, 'The secondary release must verify each added asset hash.');

console.log('Professional Circle UX contract passed.');
// Keep release QA synchronized with the manually dispatched frontend workflow.
