import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const html = read('index.html');
const js = read('scripts/professional-circle-ux-v1.js');
const css = read('styles/professional-circle-ux-v1.css');
const sql = read('supabase/migrations/20261204190000_general_circle_study_access.sql');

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

console.log('Professional Circle UX contract passed.');
