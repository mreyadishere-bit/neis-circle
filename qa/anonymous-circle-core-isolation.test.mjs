import assert from "node:assert/strict";
import fs from "node:fs";

const social=fs.readFileSync("scripts/05-social.js","utf8");
const index=fs.readFileSync("index.html","utf8");
const styles=fs.readFileSync("styles/anonymous-circle-v1.css","utf8");
const search=fs.readFileSync("scripts/anonymous-circle-members-search-v1.js","utf8");
const membership=fs.readFileSync("scripts/anonymous-circle-membership-v1.js","utf8");
const info=fs.readFileSync("scripts/anonymous-circle-info-v1.js","utf8");
const identity=fs.readFileSync("scripts/anonymous-circle-identity-v1.js","utf8");
const directory=fs.readFileSync("scripts/anonymous-circle-directory-v1.js","utf8");

function section(source,start,end){
 const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
 assert.ok(a>=0&&b>a,`Missing section: ${start}`);
 return source.slice(a,b);
}

assert.match(social,/anonymousCircleMembership:null/);
assert.match(social,/const mine=anonymousCircle\?state\.anonymousCircleMembership:membership\(c\.id\),members=anonymousCircle\?\[\]:circleMembersFor\(c\)/);

const infoAdapter=section(social,"function ensureAnonymousCircleInfo(","function ensureAnonymousCircleMembership(");
const membershipAdapter=section(social,"function ensureAnonymousCircleMembership(","document.addEventListener('click'");
assert.doesNotMatch(infoAdapter,/\.rpc\(/);
assert.doesNotMatch(membershipAdapter,/\.rpc\(/);
assert.match(infoAdapter,/NEISAnonymousCircleInfoModule/);
assert.match(membershipAdapter,/NEISAnonymousCircleMembershipModule/);
assert.match(membershipAdapter,/state\.view==='circles'/);
assert.match(info,/client\.rpc\('neis_anonymous_circle_info'\)/);
assert.match(membership,/client\.rpc\('neis_anonymous_my_membership'\)/);
assert.match(membership,/client\.rpc\('neis_anonymous_member_count'\)/);
assert.match(membership,/state\.anonymousCircleMembership=row/);
assert.match(membership,/state\.anonymousCircleMembership=null/);
assert.doesNotMatch(membership,/state\.circleMembers/);

const clear=section(social,"function clearAnonymousChatAccess(","function stopAnonymousChatRealtime(");
const heartbeat=section(social,"async function refreshAnonymousOwnMembership(","function startAnonymousChatMembershipHeartbeat(");
assert.match(clear,/state\.anonymousCircleMembership=null/);
assert.doesNotMatch(clear,/state\.circleMembers/);
assert.match(heartbeat,/const local=state\.anonymousCircleMembership/);
assert.doesNotMatch(heartbeat,/state\.circleMembers/);

const membershipSelector=section(social,"function isAnonymousCircleId(","function circleMembersFor(");
assert.match(membershipSelector,/state\.anonymousCircleInfoRecord\?\.id/);
assert.match(membershipSelector,/state\.anonymousCircleMembership/);
assert.match(membershipSelector,/return found/);

const realtime=section(social,"async function handleCircleMemberRealtime(","async function handleCircleMeetingRealtime(");
const anonymousRealtime=section(realtime,"if(isAnonymousCircleId(circleId)){","const list=Array.isArray(state.circleMembers)");
assert.match(anonymousRealtime,/state\.anonymousCircleMembership/);
assert.doesNotMatch(anonymousRealtime,/state\.circleMembers/);
assert.match(anonymousRealtime,/state\.anonymousMembershipLoadedFor/);
assert.match(realtime,/const list=Array\.isArray\(state\.circleMembers\)/);

const renderer=section(social,"function renderAnonymousChatView(","function anonymousChatActionMessage(");
assert.doesNotMatch(renderer,/canManageCircle\(|canModerateCircle\(/);
assert.match(renderer,/state\.isAdmin/);

const identityAdapter=section(social,"function openAnonymousIdentityPicker(","document.addEventListener('click'");
assert.doesNotMatch(identityAdapter,/\.rpc\(/);
assert.match(identity,/client\.rpc\('neis_anonymous_identity_options'\)/);
assert.match(identity,/client\.rpc\('neis_anonymous_identity_choose'/);
assert.match(identity,/anonymousIdentityPickerPending=false/);
assert.match(identity,/catch\(error\)/);
assert.match(identity,/if\(String\(getUserId\?\.\(\)\|\|''\)!==userId\)/);

const directoryAdapter=section(social,"function loadAnonymousCircleDirectory(","if(!window.__NEISAnonymousMainLookupBound)");
assert.doesNotMatch(directoryAdapter,/\.rpc\(/);
assert.match(directory,/client\.rpc\('neis_anonymous_member_directory'\)/);
assert.match(directory,/client\.rpc\('neis_main_admin_lookup_anonymous_id'/);
assert.match(directory,/client\.rpc\('neis_anonymous_member_set_role'/);
assert.match(directory,/client\.rpc\('neis_anonymous_member_remove'/);
assert.doesNotMatch(directory,/state\.circleMembers/);
assert.match(directory,/if\(state\.anonymousCircleDirectoryUserId===userId\)state\.anonymousCircleDirectoryLoading=false/);
assert.match(directory,/catch\(error\)/);
assert.match(info,/catch\(error\)/);

const tabRenderer=section(social,"function circleTabContent(c,mine,members){","function meetingInviteLink(");
const anonymousTab=section(tabRenderer,"if(anonymousCircle){","if(state.circleTab==='home')");
assert.match(anonymousTab,/NEISAnonymousCircleMembersSearch/);
assert.match(anonymousTab,/data-anonymous-circle-members-directory/);
assert.match(anonymousTab,/anonymous-circle-member-row/);
assert.doesNotMatch(anonymousTab,/circleMemberSearchMarkup|data-circle-members-directory/);

// Ordinary Circle member UI, search, role editing and removal are deliberately preserved.
assert.match(tabRenderer,/circleMemberSearchMarkup\(t\('Search members/);
assert.match(tabRenderer,/data-circle-members-directory/);
assert.match(tabRenderer,/data-member-role=/);
assert.match(tabRenderer,/data-remove-member=/);
assert.match(social,/function circleMemberSearchMarkup\(/);
assert.match(social,/applyCircleMemberDirectorySearch\(/);

const membershipHandlers=section(social,"root.querySelectorAll('[data-v6-circle-join]')","root.querySelectorAll('[data-circle-banner-edit]')");
assert.match(membershipHandlers,/state\.anonymousCircleMembership=local/);
assert.match(membershipHandlers,/state\.anonymousCircleMembership=null/);
assert.doesNotMatch(membershipHandlers,/state\.circleMembers=/);
assert.match(membershipHandlers,/handleCircleMemberRealtime\(\{eventType:'INSERT',new:data\}\)/);
assert.match(membershipHandlers,/handleCircleMemberRealtime\(\{eventType:'DELETE',old:m\}\)/);

const bootstrap=section(social,"loadLiveData=async function(){","async function refreshCircleMeetingsOnly");
assert.doesNotMatch(bootstrap,/neis_anonymous_my_membership|neis_anonymous_member_count/);
assert.match(social,/state\.view==='circles'&&state\.anonymousCircleInfoRecord\?\.id/);
assert.match(social,/void ensureAnonymousCircleMembership\(state\.anonymousCircleInfoRecord\.id\)/);

for(const path of [
 "scripts/anonymous-circle-members-search-v1.js",
 "scripts/anonymous-circle-membership-v1.js",
 "scripts/anonymous-circle-info-v1.js",
 "scripts/anonymous-circle-identity-v1.js",
 "scripts/anonymous-circle-directory-v1.js"
]){
 assert.ok(index.includes(path),`Missing deferred module: ${path}`);
 assert.ok(index.indexOf("scripts/05-social.js")<index.indexOf(path),`Module should load after the shared runtime: ${path}`);
}
assert.match(index,/styles\/anonymous-circle-v1\.css/);
assert.match(search,/\[data-anonymous-circle-members-directory\]/);
assert.match(search,/\[data-anonymous-circle-member-search-results\]/);
assert.doesNotMatch(search,/\[data-circle-members-directory\]|\[data-circle-member-search\]/);
assert.doesNotMatch(styles,/#view \.circle-member-search|#view \.circle-members-directory/);

console.log("Anonymous isolation passed; ordinary Circle membership, search and moderation remain wired.");
