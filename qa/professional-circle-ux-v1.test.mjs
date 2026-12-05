import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const html = read('index.html');
assert.match(html, /gallery-pinterest-v1\.css\?v=20261205-gallery-lightbox-mobile-v1/, 'Gallery CSS cache tag must be current.');
assert.match(html, /neis-circle-voice-recorder-20261201-v4\.css\?v=20261205-fullscreen-voice-same-layout-v1/, 'Circle voice CSS cache tag must be current.');
assert.match(html, /messages-dom-v178\.js\?v=178\.0-empty-state-remove-v1/, 'Messages DOM cache tag must be current.');
const js = read('scripts/professional-circle-ux-v1.js');
const social = read('scripts/05-social.js');
const galleryScript = read('scripts/gallery-pinterest-v1.js');
const themeScript = read('scripts/03-auth-i18n.js');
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
const voiceCss = read('styles/neis-circle-voice-recorder-20261201-v4.css');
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
assert.match(js, /heading\.appendChild\(badge\)/, 'The Official badge must sit inline with the General Circle title.');
assert.match(css, /\.circle-discovery-card\[href\][\s\S]*?display: flex !important/, 'Circle cards must stretch as equal-height flex columns.');
assert.match(css, /\.circle-discovery-card \.circle-card-content\s*\{[^}]*flex: 1 1 auto !important/, 'Circle card content must fill the available height.');
assert.match(css, /line-clamp: 2/, 'Circle card descriptions must have a two-line clamp.');
assert.match(css, /margin-top: auto !important/, 'Circle card metadata must align to the bottom.');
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
assert.match(css, /--avatar-image-surface:\s*#eef1f3/, 'Image avatars must use a neutral light-grey surface in light mode.');
assert.match(css, /html\[data-theme="dark"\][\s\S]*?--avatar-image-surface:\s*#303943/, 'Image avatars must use a neutral adaptive surface in dark mode.');
assert.match(css, /:has\(img\)[\s\S]*?background: var\(--avatar-image-surface\) !important/, 'Image wrappers must reveal the neutral surface behind transparent PNGs.');
assert.match(css, /#neisAuthStudio \.st-avatar/, 'Admin Studio initials must use the same theme primary token.');
assert.match(css, /#view \.amd-avatar/, 'Admin directory initials must use the same theme primary token.');
assert.match(css, /#topAvatar:has\(img\)/, 'The navbar image wrapper must stay transparent.');
assert.match(css, /#neisIllustrationPicker \.neis-avatar-preview img[\s\S]*?background: var\(--avatar-image-surface\) !important/, 'Illustration chooser previews must use the neutral avatar surface.');
assert.match(css, /user-avatar\.has-profile-image[\s\S]*?background: var\(--avatar-image-surface\) !important/, 'Image avatars use the neutral surface while initials retain theme primary.');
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
assert.match(html, /scripts\/multi-school-v1\.js\?v=20261205-discover-paginated-v5/, 'The multi-school avatar module must use a fresh cache version.');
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
assert.match(publicDeploy, /styles\/professional-circle-ux-v1\.css\?v=20261205-filter-transparent-bright-buttons-v1/, 'The production deploy helper must validate the current neutral image-avatar stylesheet version.');

assert.match(css,/outline: none !important;[\s\S]*?border: 0 !important;[\s\S]*?box-shadow: none !important;/,'Composer typing focus must remain seamless and borderless.');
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
assert.match(js, /return '<button type="button" class="circle-fullscreen-member" data-member-id=/, 'Fullscreen Circle members must be real keyboard-accessible buttons.');
assert.match(js, /window\.routeTo\(destination\)/, 'Selecting a Circle member must navigate to that profile.');
assert.match(css, /\.circle-fullscreen-member\s*\{[^}]*cursor: pointer !important/, 'Fullscreen member buttons must show an interactive cursor.');
assert.match(css, /\.circle-fullscreen-member:focus-visible/, 'Fullscreen member buttons need a visible focus state.');
assert.match(css, /#neisIllustrationPicker \.neis-avatar-dialog[\s\S]*?background: var\(--card\) !important/, 'The illustration chooser must retain a solid modal surface.');
assert.match(css, /#neisIllustrationPicker \.neis-avatar-footer[\s\S]*?background: var\(--card\) !important/, 'The illustration chooser footer must remain neutral.');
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
assert.match(circleWorkflow, /professional-circle-ux-v1\.css\?v=20261205-filter-transparent-bright-buttons-v1/, 'The secondary workflow must use the current neutral image-avatar stylesheet version.');
assert.match(circleDeploy, /CORE_TAG = '<script src="scripts\/01-core\.js\?v=159\.20-theme-primary-avatars-v1"/, 'The secondary release must update the shared avatar renderer.');
assert.match(circleDeploy, /APP_TAG = '<link rel="stylesheet" href="styles\/app\.css\?v=20261204-theme-primary-avatars-v1">/, 'The secondary release must update the base styles.');
assert.match(circleDeploy, /UI_TAG = '<link rel="stylesheet" href="styles\/ui-v14\.css\?v=20261204-theme-primary-avatars-v1">/, 'The secondary release must update the navbar styles.');
assert.match(circleDeploy, /LIVE_ASSET_HASH_MISMATCH_/, 'The secondary release must verify each added asset hash.');

/* Home desktop grid and flagship theme surface contracts. */
assert.match(css, /@media \(min-width: 1101px\)[\s\S]*?#view > \.hero[\s\S]*?grid-template-columns: minmax\(0, 1fr\) 330px;[\s\S]*?#view > \.dashboard[\s\S]*?grid-template-columns: minmax\(0, 1fr\) 330px;[\s\S]*?gap: 22px;/, 'Home hero and feed must share the exact desktop columns and gutter.');
assert.match(css, /radial-gradient\(ellipse at 84% 7%[\s\S]*?linear-gradient\(132deg/, 'The Home hero must have a restrained layered depth treatment.');
assert.match(css, /html\[data-style-theme="emerald"\][\s\S]*?--paper: #f4f8f6; --card: #ffffff; --soft: #edf3f0;/, 'Emerald light mode must use neutral elevated surfaces.');
assert.match(css, /html\[data-style-theme="ocean"\],[\s\S]*?--paper: #f5f8fb; --card: #ffffff; --soft: #eef3f8;/, 'Ocean light mode must use crisp neutral surfaces.');
assert.match(css, /html\[data-style-theme="sunset"\][\s\S]*?--paper: #faf7f4; --card: #fffdfb; --soft: #f4eeea;/, 'Sunset light mode must retain its warm palette with cleaner surfaces.');
assert.match(css, /html\[data-theme="dark"\]\[data-style-theme="emerald"\][\s\S]*?--paper: #101713; --card: #19231e; --soft: #222d27;/, 'Emerald dark mode must use neutral charcoal surfaces.');
assert.match(css, /html\[data-theme="dark"\]\[data-style-theme="ocean"\],[\s\S]*?--paper: #11171e; --card: #1a242d; --soft: #242f39;/, 'Ocean dark mode must use neutral obsidian surfaces.');
assert.match(css, /html\[data-theme="dark"\]\[data-style-theme="sunset"\][\s\S]*?--paper: #1a1513; --card: #241d19; --soft: #302721;/, 'Sunset dark mode must use subtle warm charcoal surfaces.');
assert.match(css, /--surface-border: rgba\(/, 'Themes must use delicate translucent surface borders.');
assert.match(css, /--surface-shadow: 0 10px 32px/, 'Light theme cards must use diffused shadows.');
assert.match(css, /--primary-button-surface: var\(--accent\)/, 'Dark primary controls must use the selected full accent.');
assert.match(css, /--primary-button-ink: var\(--accent-contrast, var\(--on-accent, #fff\)\)/, 'Dark primary controls must use a readable contrasting foreground.');
assert.doesNotMatch(css, /--primary-button-surface:\s*color-mix\(/, 'Dark primary controls must not be mixed back into the card surface.');
assert.match(css, /#neisIllustrationPicker \.neis-avatar-filters,[\s\S]*?background: transparent !important/, 'Illustration filter background must remain transparent.');
assert.match(voiceCss, /:is\(#view,\.circle-chat-fullscreen-shell\) #circleChatFlow/, 'Voice styles must apply in normal and fullscreen Circle Chat.');
assert.match(voiceCss, /:is\(#view,\.circle-chat-fullscreen-shell\) \.neis-circle-voice-player/, 'Fullscreen voice bubbles must reuse the compact horizontal player.');
assert.doesNotMatch(voiceCss, /#view #circleChatFlow|#view \.neis-circle-voice-player/, 'Voice styles must not require #view ancestry.');
assert.match(css, /::-webkit-scrollbar-thumb/, 'Scrollbar styling must use the active theme surfaces.');
assert.match(themeScript, /id:'emerald'/, 'The Emerald theme choice must remain available.');
assert.match(themeScript, /id:'ocean'/, 'The Ocean theme choice must remain available.');
assert.match(themeScript, /id:'sunset'/, 'The Sunset theme choice must remain available.');
assert.match(themeScript, /id:'classic'/, 'The Classic theme choice must remain available.');
assert.match(themeScript, /id:'minimal'/, 'The Minimal theme choice must remain available.');
assert.match(themeScript, /id:'custom'/, 'The Custom theme choice must remain available.');
assert.doesNotMatch(css.slice(css.indexOf('/* Flagship surface system')), /--accent\s*:/, 'The flagship surface layer must not replace the existing theme accent palettes.');
assert.match(css, /html\[data-theme="dark"\]\[data-style-theme="classic"\][\s\S]*?--accent2: color-mix\(in srgb, var\(--accent\) 14%, var\(--card\)\)/, 'Dark theme accent undertones must be softened into the card surface.');
assert.match(css, /@media \(max-width: 760px\)\s*\{\s*\.circle-discovery-grid \.circle-card-banner \{ flex-basis: 116px; height: 116px !important;/, 'Circle banners must retain their compact mobile height.');


/* Circle cards align to the actual rendered markup, including the compact mobile banner. */
assert.match(social, /<div class="grid-3 circle-discovery-grid"/, 'Circles must keep their shared grid wrapper.');
assert.match(social, /<a class="module-card profile-card circle-discovery-card" href=/, 'Circle cards must remain native navigation links.');
assert.match(css, /\.circle-discovery-grid\s*\{[^}]*grid-auto-rows: 1fr;/, 'Every Circle row must use equal-height grid tracks.');
assert.match(css, /\.circle-discovery-grid \.circle-card-banner\s*\{\s*flex: 0 0 136px;\s*height: 136px !important;/, 'Desktop Circle banners must have a uniform fixed height.');
assert.match(css, /\.circle-discovery-grid \.circle-card-owner-avatar[\s\S]*?border-radius: 50% !important/, 'Circle creator avatars must overlap banners as perfect circles.');
assert.match(css, /\.circle-discovery-grid \.circle-card-content > p[\s\S]*?-webkit-line-clamp: 2 !important/, 'Circle descriptions must have a fixed two-line area.');
assert.match(css, /\.circle-discovery-grid \.circle-card-content > \.module-meta[\s\S]*?margin-top: auto !important/, 'Circle metadata must be pinned to the bottom.');
assert.match(css, /\.circle-discovery-grid \.circle-card-content > \.circle-open-link[\s\S]*?min-height: 40px/, 'Open and View Circle actions must share a common bottom-button height.');
assert.match(galleryScript, /bindGalleryControls\(root\)/, 'Gallery controls must work in the custom route renderer.');
assert.match(publicDeploy, /professional-circle-ux-v1\.css\?v=20261205-filter-transparent-bright-buttons-v1/, 'The public deploy helper must verify the flagship theme stylesheet version.');
assert.match(circleDeploy, /CSS_TAG = '[\s\S]*?20261205-filter-transparent-bright-buttons-v1/, 'The focused release must publish the flagship theme stylesheet.');
assert.match(circleWorkflow, /professional-circle-ux-v1\.css\?v=20261205-filter-transparent-bright-buttons-v1/, 'The focused workflow must verify the flagship theme stylesheet.');


console.log('Professional Circle UX contract passed.');
// Keep release QA synchronized with the manually dispatched frontend workflow.
