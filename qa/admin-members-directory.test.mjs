import fs from 'node:fs';
import assert from 'node:assert/strict';

const js = fs.readFileSync('scripts/admin-members-directory-v1.js', 'utf8');
const css = fs.readFileSync('styles/admin-members-directory-v1.css', 'utf8');
const html = fs.readFileSync('index.html', 'utf8');

assert.match(js, /if\(!state\?\.isAdmin\)return html/, 'Directory replacement must remain admin-only.');
assert.match(js, /const profileRows=\(\)=>/, 'Directory must read member profiles.');
assert.match(js, /return source\.filter\(/, 'Directory must display the complete loaded profile collection.');
assert.doesNotMatch(js, /state\.members\.slice\(\s*0\s*,\s*12\s*\)/, 'The old 12-row limit must not return.');
for (const token of [
  'data-member-search','data-member-search-field','data-member-filter="school"',
  'data-member-filter="branch"','data-member-filter="grade"','data-member-filter="role"',
  'data-member-filter="profile"','data-member-filter="details"','data-member-sort=',
  'data-member-export','amd-table-scroll'
]) assert.ok(js.includes(token), 'Missing member directory feature: ' + token);
for (const token of ['Members &amp; branches','onboarding_complete','school_name','campus','interests','bio'])
  assert.ok(js.includes(token), 'Missing profile data support: ' + token);
assert.match(js, /async function loadCompleteDirectory\(force=false\)/, 'Admin directory must explicitly load the full profiles collection.');
assert.match(js, /\.range\(offset,offset\+pageSize-1\)/, 'Admin directory must page through all profiles instead of relying on Supabase default limits.');
assert.match(js, /data-member-reload/, 'Admin can refresh the full directory.');
assert.match(css, /\.amd-table-scroll\{[^}]*max-height:610px/s, 'Table must have an internal scroll area.');
assert.match(css, /\.amd-table thead th\{[^}]*position:sticky/s, 'Table headings must remain visible while scrolling.');
assert.match(html, /styles\/admin-members-directory-v1\.css\?v=20261202-v1/, 'Directory CSS must be loaded.');
assert.match(html, /scripts\/admin-members-directory-v1\.js\?v=20261202-v1/, 'Directory JS must be loaded.');
assert.ok(html.indexOf('scripts/admin-members-directory-v1.js') > html.indexOf('scripts/multi-school-v1.js'),
  'Directory must load after multi-school profile enrichment.');
console.log('ADMIN_MEMBERS_DIRECTORY_STATIC=PASS');