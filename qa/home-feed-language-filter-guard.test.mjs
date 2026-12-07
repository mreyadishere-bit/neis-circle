import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const social=fs.readFileSync('scripts/05-social.js','utf8');
const css=fs.readFileSync('styles/app.css','utf8');
const html=fs.readFileSync('index.html','utf8');

const chromeStart=social.indexOf('function syncHomeChromePreservingFeed(){');
const renderStart=social.indexOf('\nrender=function(){\n  const currentRoute=location.hash;',chromeStart);
assert.ok(chromeStart>=0&&renderStart>chromeStart,'safe Home chrome refresh exists');
const chrome=social.slice(chromeStart,renderStart);
assert.match(chrome,/preservedFeed/,'captures the original feed node');
assert.match(chrome,/preservedFeed\.isConnected/,'requires the original feed to remain connected');
assert.match(chrome,/replaceTopLevel/,'refreshes Home-level interface sections');
assert.match(chrome,/replaceMainChild\('\.tabs'\)/,'refreshes filter labels and active tab markup');
assert.doesNotMatch(chrome,/(?:view|currentDashboard)\.innerHTML\s*=/,'does not replace the full Home root or dashboard');

const wrapperStart=social.indexOf('render=function(){\n  const currentRoute=location.hash;',chromeStart);
const wrapperEnd=social.indexOf('\n};',wrapperStart);
assert.ok(wrapperStart>=0&&wrapperEnd>wrapperStart,'wrapped render exists');
const wrapper=social.slice(wrapperStart,wrapperEnd);
assert.match(wrapper,/syncHomeChromePreservingFeed\(\)/,'media guard refreshes Home chrome');
assert.match(wrapper,/lastMediaRenderLang!==state\.lang/,'detects language changes while media is active');
assert.match(wrapper,/homePostsForRealtimePatch\(\)\.map\(post=>String\(post\.id\)\)/,'forces post text refresh when language changes');
assert.match(social,/actionLabels=\{[\s\S]*?like:t\('Helpful','مفيد'\)[\s\S]*?comments:t\('Replies','الردود'\)[\s\S]*?share:t\('Share','مشاركة'/,'preserved cards update action labels to Arabic');
const protectedRefreshStart=wrapper.indexOf('if(lastMediaRenderRoute===currentRoute&&neisVisibleEmbeddedPlayer())');
const protectedRefreshEnd=wrapper.indexOf('lastMediaRenderRoute=currentRoute;',protectedRefreshStart);
assert.ok(protectedRefreshStart>=0&&protectedRefreshEnd>protectedRefreshStart,'protected same-route refresh scope exists');
const protectedRefresh=wrapper.slice(protectedRefreshStart,protectedRefreshEnd);
assert.doesNotMatch(protectedRefresh,/bindDynamic\(\)/,'media guard does not run the broad legacy binder');
assert.match(protectedRefresh,/button\.onclick=\(\)=>\{state\.filter=button\.dataset\.filter/,'new Home filter buttons are rebound directly');
assert.match(protectedRefresh,/patchHomeRealtime\(\{forcePostIds\}\)/,'media guard still patches the feed while forcing localized post labels when needed');

const patchStart=social.indexOf('function patchHomeRealtime(options={})');
const patchEnd=social.indexOf('\nwindow.NEISPatchHomeRealtime=patchHomeRealtime;',patchStart);
assert.ok(patchStart>=0&&patchEnd>patchStart,'Home realtime patch exists');
const patch=social.slice(patchStart,patchEnd);
assert.match(patch,/media-preserved-outside-filter/,'loaded media is hidden when excluded by a filter');
assert.match(patch,/removeAttribute\('inert'\)/,'media cards are restored when they match again');
assert.match(patch,/syncPostTextContent\(node,post\)/,'loaded media cards refresh labels without replacement');
assert.match(patch,/aria-pressed/,'active filter state is accessible');
assert.match(css,/#view \.feed > \.post\.media-preserved-outside-filter/,'excluded players remain mounted off-canvas');

const filterStart=social.indexOf('function homePostsForRealtimePatch(){');
const filterEnd=social.indexOf('\nfunction renderHomePostNode(',filterStart);
assert.ok(filterStart>=0&&filterEnd>filterStart,'Home feed filter function exists');
const state={posts:[
 {id:'old-question',kind:'Question',created_at:'2026-11-01T00:00:00Z'},
 {id:'new-resource',kind:'Resource',created_at:'2026-11-05T00:00:00Z'},
 {id:'middle-discussion',kind:'Discussion',created_at:'2026-11-03T00:00:00Z'}
],query:'',filter:'Latest',follows:[],circleMembers:[]};
const ctx={state,authUser:{id:'me'},same:(a,b)=>String(a??'')===String(b??''),normalize:value=>String(value||'').toLowerCase(),match:()=>true,Date,Set};
vm.createContext(ctx);
vm.runInContext(social.slice(filterStart,filterEnd)+'\nthis.homePosts=homePostsForRealtimePatch;',ctx);
assert.deepEqual([...ctx.homePosts().map(post=>post.id)],['new-resource','middle-discussion','old-question'],'Latest keeps every post type in newest-first order');
state.filter='Questions';
assert.deepEqual([...ctx.homePosts().map(post=>post.id)],['old-question'],'Questions shows only question posts');
state.filter='Resources';
assert.deepEqual([...ctx.homePosts().map(post=>post.id)],['new-resource'],'Resources shows only resource posts');
assert.match(social,/t\('Learn together\. Build what matters\.',\s*'نتعلم معًا ونبني ما يستحق\.'/,'Home hero has deterministic Arabic copy');
assert.match(social,/\['Questions',t\('Questions','أسئلة'\)\]/,'Home filters have deterministic Arabic labels');
assert.match(html,/styles\/app\.css\?v=20261204-theme-primary-avatars-v1&home-filters-ar-v1/,'Home CSS has a fresh cache key');
console.log('HOME_FILTER_LANGUAGE_MEDIA_GUARD=PASS');
