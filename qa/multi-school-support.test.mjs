import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const multi = read('scripts/multi-school-v1.js');
const migration = read('supabase/migrations/20261129180000_multi_school_support.sql');
const about = read('about.html');
const index = read('index.html');
const deploy = read('scripts/ops/ovh-deploy-multi-school-v1.py');

assert.match(index, /scripts\/multi-school-v1\.js\?v=1\.0/, 'Multi-school layer must load after the existing app layers.');
assert.match(multi, /const DEFAULT_SCHOOL='NEIS'/, 'NEIS remains the default institution.');
assert.match(multi, /maxlength="120"/, 'Institution names must be bounded.');
assert.match(multi, /School \/ University/, 'Profile must expose a school/university field.');
assert.match(multi, /NEIS is selected by default/, 'The default must be clearly communicated.');
assert.match(multi, /school_name:school/, 'School must be persisted to the profile.');
assert.match(multi, /bindSchoolSuggestions/, 'NEIS branch suggestions must be conditional on selecting NEIS.');
assert.match(multi, /Branch \/ Campus \(optional\)/, 'Campus/branch must remain optional for universities and schools without branches.');
assert.match(multi, /discoverSchoolFilter/, 'Student discovery must include a school filter.');
assert.match(multi, /discoverGradeFilter/, 'Student discovery must retain a grade/year filter.');
assert.match(multi, /discoverBranchFilter/, 'Student discovery must retain a branch/campus filter.');
assert.match(multi, /Same school/, 'The old same-branch shortcut must become institution-aware.');
assert.match(multi, /matchesSearch\(query,p\.full_name,p\.username,p\.grade,p\.branch,p\.campus,p\.school_name/, 'Discovery search must include institution and campus.');
assert.match(multi, /schoolOf\(p\)/, 'Student cards must display the institution.');
assert.match(multi, /connectionsView=function/, 'Connections must be institution-aware.');
assert.match(multi, /p\.school_name,p\.branch,p\.campus,p\.interests/, 'Connection search must include institution and campus.');
assert.match(multi, /function authorMeta\(p\)\{return \[schoolOf\(p\),gradeOf\(p\),branchOf\(p\)\]/, 'Posts, articles and gallery author metadata must include institution.');
assert.match(multi, /ilike\('school_name'/, 'Institution search must work in global search fallback.');
assert.match(multi, /state\.profile\.school_name=schoolOf\(own\)/, 'The current user profile must hydrate its institution from the database.');
assert.match(multi, /state\.discoverSchoolFilter='all'/, 'Discovery reset must clear the institution filter.');

assert.match(migration, /add column if not exists school_name text not null default 'NEIS'/i, 'Schema change must be additive with NEIS default.');
assert.match(migration, /where school_name is null or btrim\(school_name\)=''/i, 'Legacy empty values must be backfilled to NEIS.');
assert.match(migration, /profiles_school_name_lower_idx/, 'Institution search must be indexed.');
assert.match(migration, /drop function if exists public\.global_search\(text,integer\)/i, 'Existing global search signature must be dropped before recreation.');
assert.match(migration, /language sql stable security invoker set search_path=public/i, 'Search must retain invoker security and RLS.');
assert.match(migration, /grant execute on function public\.global_search\(text,integer\) to authenticated/i, 'Search must remain authenticated-only.');
assert.doesNotMatch(migration, /\b(drop table|truncate|delete from public\.profiles)\b/i, 'Migration must not delete or truncate student data.');

assert.match(about, /from any school or university/i, 'Public introduction must clearly welcome all institutions.');
assert.match(about, /NEIS is simply the default institution—not an eligibility requirement/i, 'NEIS must not be presented as an access restriction.');
assert.match(deploy, /MULTI_SCHOOL_DB_BACKUP=VERIFIED_PRIVATE/, 'Deployment must verify a private database backup before migration.');
assert.match(deploy, /OTHER_SERVICES=UNCHANGED/, 'Deployment must leave unrelated services unchanged.');
console.log('MULTI_SCHOOL_SUPPORT_QA=PASS');
