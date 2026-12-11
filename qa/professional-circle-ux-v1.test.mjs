import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const html = read('index.html');
assert.match(html, /gallery-pinterest-v1\.css\?v=20261205-gallery-lightbox-mobile-v2/, 'Gallery CSS cache tag must be current.');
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
const anonymousReleaseWorkflow = read('.github/workflows/ovh-anonymous-circle-release.yml');
const circleDeploy = read('scripts/ops/ovh-deploy-professional-circle-ux.py');
const css = read('styles/professional-circle-ux-v1.css');
const galleryCss = read('styles/gallery-pinterest-v1.css');
assert.match(galleryCss, /#view \.gallery-category-tab\.active[\s\S]*?color: var\(--ink\) !important/, 'The selected Gallery category label must use readable theme ink.');
const circleImageEditor = read('scripts/06-image-editor.js');
const voiceCss = read('styles/neis-circle-voice-recorder-20261201-v4.css');
const appCss = read('styles/app.css');
const uiCss = read('styles/ui-v14.css');
const sql = read('supabase/migrations/20261204190000_general_circle_study_access.sql');
const enrollmentSql = read('supabase/migrations/20261204200000_general_circle_login_safeguard.sql');

assert.match(html, /professional-circle-ux-v1\.css/, 'The professional theme stylesheet must be loaded.');
assert.match(html, /professional-circle-ux-v1\.js/, 'The Circle UX layer must be loaded.');
assert.match(html, /scripts\/06-image-editor\.js\?v=20261205-circle-cover-16x9-v1/, 'The 16:9 Circle image editor must be referenced by the app shell.');
assert.ok(html.indexOf('professional-circle-ux-v1.css') > html.indexOf('neis-circle-voice-recorder-20261201-v4.css'), 'The final theme layer must load after the other feature styles.');
assert.match(js, /function protectStudyRoute/, 'Direct Study URL access must be guarded.');
assert.match(js, /\['neis', 'nile egyptian international schools', 'nile egyptian international school'\]\.includes\(normalized\)/, 'Study navigation must use the same exact NEIS school aliases as multi-school onboarding.');
assert.match(js, /syncStudyNavigation/, 'Study navigation visibility must be synchronized.');
assert.match(js, /general-circle-card/, 'The official General Circle must receive featured styling.');
assert.match(js, /heading\.appendChild\(badge\)/, 'The Official badge must sit inline with the General Circle title.');
assert.match(css, /\.circle-discovery-card\[data-circle-href\][\s\S]*?display:flex!important/, 'Circle cards must stretch as equal-height flex columns without nesting controls in links.');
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
assert.match(publicWorkflow, /tar -czf -[\s\S]*scripts\/01-core\.js/, 'The frontend workflow archive must stage the refreshed core script.');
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
assert.match(html, /scripts\/multi-school-v1\.js\?v=20261206-theme-message-icon-v1/, 'The multi-school avatar module must use a fresh cache version.');
assert.match(html, /scripts\/search-result-avatars-v1\.js\?v=20261204-theme-primary-avatars-v3/, 'The search avatar module must use a fresh cache version.');
assert.match(html, /scripts\/runtime-core-v166\.js\?v=166\.2-youtube-fallback-preserve/, 'The guarded Home fallback module must use a fresh cache version.');
assert.match(runtimeCore, /NEIS_HOME_FALLBACK_PRESERVES_EMBEDDED_MEDIA_V1/, 'The Home fallback must preserve a mounted video player.');
assert.ok(circleDeploy.includes('RUNTIME_CORE_TAG =') && circleDeploy.includes('166.2-youtube-fallback-preserve'), 'The focused release must publish the guarded Home fallback runtime.');
assert.match(html, /scripts\/main-admin-auth-studio-v5\.js\?v=20261205-main-owner-only-lazy-v2/, 'The Admin Studio avatar module must use a fresh cache version.');
assert.match(publicDeploy, /styles\/ui-v14\.css\?v=20261204-theme-primary-avatars-v1/, 'The deployment contract must validate the navbar stylesheet version.');
assert.match(admin, /select\('id,full_name,username,avatar_url,grade,branch,campus,bio,interests,role,onboarding_complete'\)/, 'The profile directory must provide uploaded photos to member, Circle and suggested-person avatars.');
assert.match(admin, /window\.NEISProfessionalCircleUX\?\.syncTopAvatar\?\.\(\)/, 'Navbar avatars must refresh after profile-directory hydration.');
assert.match(admin, /avatar_url:m\.avatar_url\|\|""/, 'Discover student cards must retain the uploaded avatar URL.');
assert.match(publicDeploy, /'scripts\/02-content-admin\.js'/, 'The public frontend release must include the refreshed profile-directory renderer.');
assert.match(publicWorkflow, /tar -czf -[\s\S]*scripts\/01-core\.js scripts\/02-content-admin\.js/, 'The public workflow archive must stage both core and profile-directory runtime assets.');
assert.match(publicDeploy, /scripts\/02-content-admin\.js\?v=20261204-theme-primary-avatars-v4/, 'The production deploy helper must validate the current profile-directory asset version.');
assert.match(publicDeploy, /styles\/professional-circle-ux-v1\.css\?v=20261206-mobile-profile-stats-grid-v5/, 'The production deploy helper must validate the current neutral image-avatar stylesheet version.');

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
assert.match(js, /if \(anonymousCircle\) shell\.classList\.add\('anonymous-circle-chat-fullscreen'\)/, 'Only Anonymous Fullscreen must receive the full-width layout modifier.');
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
assert.match(circleWorkflow, /professional-circle-ux-v1\.css\?v=20261212-anonymous-chat-fullscreen-v1/, 'The secondary workflow must use the current neutral image-avatar stylesheet version.');
assert.ok(circleWorkflow.includes('scripts/professional-circle-ux-v1.js?v=20261212-anonymous-chat-fullscreen-v1'), 'The focused workflow must verify the matching fullscreen script.');
assert.match(circleDeploy, /CORE_TAG = '<script src="scripts\/01-core\.js\?v=159\.20-theme-primary-avatars-v1"/, 'The secondary release must update the shared avatar renderer.');
assert.match(circleDeploy, /APP_TAG = '<link rel="stylesheet" href="styles\/app\.css\?v=20261211-anonymous-circle-ui-v1">/, 'The frontend release must publish the latest Circle UI stylesheet.');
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
assert.match(social, /<article class="module-card profile-card circle-discovery-card" data-circle-id=/, 'Circle cards must keep a semantic wrapper for separate controls.');
assert.match(social, /<a class="circle-card-main" href=/, 'The Circle card body must retain native anchor navigation.');
assert.match(social, /\$\{joined\?circlePinControl\(c\.id\):''\}/, 'Pin control must be a sibling of the navigation link.');
assert.match(social, /function circlePinIconMarkup\(\)[\s\S]*?circle-pin-head[\s\S]*?circle-pin-needle/);
assert.match(css, /\.circle-pin-button\.is-pinned \.circle-pin-icon \.circle-pin-head[\s\S]*?fill: currentColor !important/);
assert.match(css, /#view \.circle-card-banner[\s\S]*?aspect-ratio:16 \/ 9!important/, 'Circle cover containers must have a real 16:9 display box.');
assert.match(css, /#view \.circle-card-banner-image[\s\S]*?object-fit:cover/, 'Circle cover images must fill the 16:9 box without distortion.');
assert.match(circleImageEditor, /circleBanner:\{preview:'circleBannerPreview',aspect:16\/9,locked:true,outputFormat:'webp'\}/, 'Circle banner cropping must lock to a 16:9 output.');
assert.match(circleImageEditor, /image_decode_timeout/, 'Circle banner image decoding must have a timeout guard.');
assert.match(circleImageEditor, /encodeTimer/, 'Circle banner encoding must have a timeout guard.');
assert.ok(css.includes("#view .circle-discovery-grid{") && css.includes("grid-auto-rows:auto!important"), 'Circle cards must use content-sized grid rows.');
assert.ok(css.includes("#view .circle-discovery-grid .circle-card-banner{") && css.includes("aspect-ratio:16 / 9!important"), 'Circle covers must override the old fixed strip height with 16:9.');
assert.match(css, /\.circle-discovery-grid \.circle-card-owner-avatar[\s\S]*?border-radius: 50% !important/, 'Circle creator avatars must overlap banners as perfect circles.');
assert.match(css, /#view \.luxury-profile-hero \.profile-showcase-avatar[\s\S]*?clip-path: circle\(50% at 50% 50%\) !important/, 'Profile avatar frames must clip every fallback to a circle.');
assert.match(css, /#view \.luxury-profile-hero \.profile-showcase-avatar \.avatar[\s\S]*?border-radius: 50% !important/, 'Profile fallback glyphs must be circular at every account.');
assert.match(css, /\.circle-discovery-grid \.circle-card-content > p[\s\S]*?-webkit-line-clamp: 2 !important/, 'Circle descriptions must have a fixed two-line area.');
assert.match(css, /\.circle-discovery-grid \.circle-card-content > \.module-meta[\s\S]*?margin-top: auto !important/, 'Circle metadata must be pinned to the bottom.');
assert.match(css, /\.circle-discovery-grid \.circle-card-content > \.circle-open-link[\s\S]*?min-height: 40px/, 'Open and View Circle actions must share a common bottom-button height.');
assert.match(galleryScript, /bindControls:bindGalleryControls/, 'Gallery must expose a scoped control binder.');
assert.match(social, /window\.NEISGalleryPinterest\?\.bindControls\?\.\(root\)/, 'The custom route renderer must call the Gallery binder without crossing IIFE scope.');
assert.match(publicDeploy, /professional-circle-ux-v1\.css\?v=20261206-mobile-profile-stats-grid-v5/, 'The public deploy helper must verify the flagship theme stylesheet version.');
assert.match(circleDeploy, /CSS_TAG = '[\s\S]*?20261212-anonymous-chat-fullscreen-v1/, 'The focused release must publish the flagship theme stylesheet.');
assert.match(circleDeploy, /JS_TAG = '[\s\S]*?20261212-anonymous-chat-fullscreen-v1/, 'The focused release must publish the matching fullscreen script cache key.');
assert.ok(circleDeploy.includes('SOCIAL_TAG =') && circleDeploy.includes('20261211-direct-post-target-hydration-v1'), 'The focused release must publish the current social runtime.');
assert.ok(circleDeploy.includes('HASH_ROUTE_TAG =') && circleDeploy.includes('20261211-nested-deep-routes-v1'), 'The focused release must publish Circle tab/query deep links.');
assert.ok(circleDeploy.includes('original_index.replace(unrelated_discover_tag, "")'), 'Restore the unrelated Discover-only CSS reference to the pre-Anonymous baseline.');
assert.ok(css.includes('grid-template-columns: repeat(6, minmax(0, 1fr))') && css.includes('grid-template-rows: repeat(2, minmax(56px, auto))') && css.includes('grid-column: 2 / span 2 !important') && css.includes('grid-column: 4 / span 2 !important'), 'Mobile profile metrics must form two balanced rows of three positions, with the last two centered.');
assert.ok(css.includes('display: contents !important') && css.includes('grid-column: 1 / -1 !important') && css.includes('grid-template-columns: repeat(3, minmax(0, 1fr)) !important'), 'Mobile profile content, metrics and actions must use the full card grid without negative-margin overflow.');
assert.match(circleDeploy, /IMAGE_EDITOR_PATH = "scripts\/06-image-editor\.js"/, 'The focused release must publish the 16:9 Circle image editor.');
assert.match(circleDeploy, /LIVE_IMAGE_EDITOR_HASH_MISMATCH/, 'The focused release must verify the live image editor hash.');
assert.match(circleWorkflow, /scripts\/06-image-editor\.js/, 'The focused workflow must stage and verify the Circle image editor.');
assert.match(circleWorkflow, /professional-circle-ux-v1\.css\?v=20261212-anonymous-chat-fullscreen-v1/, 'The focused workflow must verify the flagship theme stylesheet.');



/* The desktop card geometry is frozen to the pre-5PM Cairo baseline. */
assert.match(css, /\.luxury-profile-hero\{\s*display:grid!important;\s*grid-template-columns:104px minmax\(0,1fr\) auto!important;\s*grid-template-areas:"avatar main actions" "avatar stats stats"!important;\s*align-items:center!important;\s*gap:18px 22px!important;\s*padding:24px!important;/, 'Desktop profile card geometry must retain the exact historical baseline.');
assert.match(css, /\.luxury-profile-hero \.profile-showcase-avatar>\.avatar\{\s*width:104px!important;height:104px!important;min-width:104px!important;/, 'Desktop profile avatar dimensions must remain at the historical 104px.');
const profileViewSource = social.match(/function profileView\(\)\{([\s\S]*?)\n\}\nasync function openProfileConnections/);
assert.ok(profileViewSource, 'The profile renderer must remain available for the desktop/mobile shared card.');
assert.ok(profileViewSource[1].includes("'<div class=\"profile-showcase-main\">") && profileViewSource[1].includes("'<div class=\"profile-stats profile-showcase-stats\">'+statsMarkup+'</div>'+"), 'The desktop profile markup must preserve the historical content wrapper and statistics placement.');
assert.ok(profileViewSource[1].includes("interestMarkup+'</div><div class=\"profile-hero-actions profile-showcase-actions\">'+actionButtons"), 'Desktop profile actions must remain outside the original information column.');
const mobileProfileBlock = css.slice(css.lastIndexOf('/* Mobile-only profile card composition.'));
assert.match(mobileProfileBlock, /^\/\* Mobile-only profile card composition\.[\s\S]*?\*\/\s*@media \(max-width: 760px\)/, 'Every new profile card layout change must be restricted to screens 760px and below.');


// Keep release QA synchronized with the manually dispatched frontend workflow.

assert.match(css,/\.circle-chat-fullscreen-shell[\s\S]*?grid-template-columns: minmax\(0, 1fr\) !important/);
assert.match(css,/\.circle-chat-fullscreen-shell > \.circle-chat-fullscreen-sidebar\s*\{\s*display: none !important/);
assert.match(css,/#view \.circle-tabs \+ \.page-title \+ \.result-list > \.result-row[\s\S]*?grid-template-columns: 56px minmax\(0, 1fr\)/);
assert.match(css,/#view \.luxury-profile-hero\s*\{[\s\S]*?grid-template-columns: 72px minmax\(0, 1fr\)/);


/* Mobile counters must finish as inline text, not cards, within the card width. */
const mobileInlineStats = css.slice(css.lastIndexOf('/* Mobile profile counters: preserve the desktop inline text style. */'));
assert.ok(mobileInlineStats.includes('@media (max-width: 760px)'));
assert.ok(mobileInlineStats.includes('display: flex !important;'));
assert.ok(mobileInlineStats.includes('flex-wrap: wrap !important;'));
assert.ok(mobileInlineStats.includes('background: transparent !important;'));
assert.ok(mobileInlineStats.includes('border: 0 !important;'));
assert.ok(mobileInlineStats.includes('width: 100% !important;'));
assert.ok(mobileInlineStats.includes('max-width: 100% !important;'));
assert.ok(mobileInlineStats.includes('min-width: 0 !important;'));
assert.ok(mobileInlineStats.includes('.profile-showcase-main .profile-showcase-stats > button'));


const anonymousTriggerSection=anonymousReleaseWorkflow.slice(anonymousReleaseWorkflow.indexOf('on:'),anonymousReleaseWorkflow.indexOf('permissions:'));
assert.ok(!anonymousTriggerSection.includes('scripts/professional-circle-ux-v1.js'), 'Frontend-only fullscreen changes must not trigger the Anonymous database workflow.');
const publicTriggerSection=publicWorkflow.slice(publicWorkflow.indexOf('on:'),publicWorkflow.indexOf('workflow_dispatch:'));
assert.ok(!publicTriggerSection.includes('scripts/professional-circle-ux-v1.js') && !publicTriggerSection.includes('styles/professional-circle-ux-v1.css'), 'Circle fullscreen assets must not trigger the public-pages release.');
const anonymousFullscreenStyles=css.slice(css.indexOf('.circle-chat-fullscreen-shell.anonymous-circle-chat-fullscreen {'));
assert.ok(anonymousFullscreenStyles.startsWith('.circle-chat-fullscreen-shell.anonymous-circle-chat-fullscreen {') && anonymousFullscreenStyles.slice(0,180).includes('grid-template-columns: minmax(0, 1fr) !important;'), 'Anonymous Fullscreen must use the whole viewport instead of an empty member column.');
assert.ok(css.includes('.circle-chat-fullscreen-shell.anonymous-circle-chat-fullscreen #circleChatForm .neis-circle-voice-trigger {') && css.includes('width:36px !important;height:36px !important;min-width:36px !important;min-height:36px !important;flex:0 0 36px !important;') && css.includes('color:var(--muted,#65758a) !important;'), 'Anonymous Fullscreen microphone must reuse the normal Circle recorder appearance.');
assert.ok(voiceCss.includes('#view #circleChatForm .neis-circle-voice-trigger{'), 'The original Circle microphone rules must remain unchanged outside Fullscreen.');

const liveDataBlock=social.slice(social.indexOf('loadLiveData=async function(){'),social.indexOf('async function refreshCircleMeetingsOnly'));
assert.doesNotMatch(liveDataBlock,/neis_anonymous_(?:circle_info|my_membership|member_count)/,'Anonymous RPCs must not delay Profile, Home, or global user data.');
const circlesBootstrap=social.slice(social.indexOf('async function loadCirclesFast(force=false){'),social.indexOf("document.addEventListener('click',event=>{",social.indexOf('async function loadCirclesFast(force=false){')));
assert.doesNotMatch(circlesBootstrap,/neis_anonymous_circle_info/,'The global circles bootstrap must not fetch Anonymous metadata.');
assert.ok(social.includes('function ensureAnonymousCircleInfo()')&&social.includes('function ensureAnonymousCircleMembership(circleId,force=false)'),'Anonymous context must be loaded lazily on Circle routes.');
const anonymousInfoModule=fs.readFileSync('scripts/anonymous-circle-info-v1.js','utf8');
const anonymousMembershipModule=fs.readFileSync('scripts/anonymous-circle-membership-v1.js','utf8');
assert.ok(anonymousInfoModule.includes('window.NEISAnonymousCircleInfoModule={ensure}'),'Anonymous metadata is lazily loaded by its own module.');
assert.ok(anonymousMembershipModule.includes('window.NEISAnonymousCircleMembershipModule={ensure}'),'Anonymous membership is lazily loaded by its own module.');
assert.ok(social.includes('void ensureAnonymousCircleMembership(c.id);'),'Anonymous membership is requested only from the Circle route.');
assert.ok(social.includes("const selectedTab=same(state.activeCircleId,circleId)?String(state.circleTab||'home'):'home';"),'Circle Share preserves the selected chat tab.');
assert.ok(social.includes("tab==='chat'&&state.circleMessageTarget"),'Shared Circle chat links preserve message deep links.');
assert.ok(js.includes('requestAnimationFrame(()=>window.NEISCircleVoiceRecorderV4?.scan?.())'),'Fullscreen moves must wake the existing V4 microphone scanner.');
assert.ok(css.includes('visibility:visible !important;opacity:1 !important;pointer-events:auto !important;'),'Fullscreen microphone must remain visible and clickable.');

console.log('Professional Circle UX contract passed.');
