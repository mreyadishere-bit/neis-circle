import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const html = read('index.html');
const js = read('scripts/professional-circle-ux-v1.js');
const social = read('scripts/05-social.js');
const css = read('styles/professional-circle-ux-v1.css');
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
assert.match(js, /\['topAvatar','railAvatar'\]/, 'Both navbar avatar slots must use the logged-in profile photo.');
assert.match(js, /__neisPhotoBridge/, 'Shared avatar rendering must prefer actual profile photos site-wide.');
assert.match(js, /window\.circleCreatorAvatar = creatorAvatar/, 'Circle creator cards must reuse the canonical profile initials/photo renderer.');
assert.match(social, /async function ensureGeneralCircleMembershipOnLoad\(\)/, 'Loading an authenticated session must run the General Circle safeguard.');
assert.match(social, /await ensureGeneralCircleMembershipOnLoad\(\)/, 'The General Circle safeguard must run before the membership list is loaded.');
assert.match(social, /ensure_general_circle_membership/, 'The session safeguard must call the database membership RPC.');
assert.match(social, /creatorInitials=.*initials\(name\)/, 'Circle creator fallback initials must use the same shared initials helper as profile avatars.');
assert.match(js, /circle-chat-fullscreen-shell/, 'Fullscreen Circle Chat must use a dedicated fixed overlay shell.');
assert.match(js, /installRenderStabilityGuard/, 'Fullscreen Circle Chat must survive realtime or focus-triggered render calls.');
assert.match(css, /grid-template-columns: minmax\(270px, 320px\) minmax\(0, 1fr\)/, 'Fullscreen Circle Chat must use a two-column layout.');
assert.match(css, /border-radius: 50% !important/, 'User avatar elements must be circular.');
assert.match(enrollmentSql, /ensure_general_circle_membership/, 'The login RPC must ensure current users are enrolled.');
assert.match(enrollmentSql, /on conflict\(circle_id,user_id\) do nothing/i, 'The General Circle backfill and triggers must be idempotent.');
assert.match(enrollmentSql, /after insert on public\.profiles/, 'New profile creation must auto-enroll new users.');
assert.match(enrollmentSql, /public\.account_is_allowed\(p\.id\)/, 'Backfill must preserve account eligibility restrictions.');


console.log('Professional Circle UX contract passed.');
