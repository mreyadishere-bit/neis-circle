import assert from "node:assert/strict";
import fs from "node:fs";

const social = fs.readFileSync("scripts/05-social.js", "utf8");
const index = fs.readFileSync("index.html", "utf8");
const styles = fs.readFileSync("styles/anonymous-circle-v1.css", "utf8");
const search = fs.readFileSync("scripts/anonymous-circle-members-search-v1.js", "utf8");
const membershipModule = fs.readFileSync("scripts/anonymous-circle-membership-v1.js", "utf8");
const infoModule = fs.readFileSync("scripts/anonymous-circle-info-v1.js", "utf8");
const identityModule = fs.readFileSync("scripts/anonymous-circle-identity-v1.js", "utf8");
const directoryModule = fs.readFileSync("scripts/anonymous-circle-directory-v1.js", "utf8");

const memberTabStart = social.indexOf("if(state.circleTab==='members')return");
assert.notEqual(memberTabStart, -1, "The original ordinary Circle member tab must remain present.");
const memberTabEnd = social.indexOf("\n  return `<section class=\"circle-panel circle-about\">", memberTabStart);
assert.ok(memberTabEnd > memberTabStart, "Could not find the end of the ordinary Circle member tab.");
const ordinaryMembers = social.slice(memberTabStart, memberTabEnd);

assert.match(ordinaryMembers, /class=\"result-list\"/);
assert.match(ordinaryMembers, /data-open-profile/);
assert.match(ordinaryMembers, /data-member-role/);
assert.match(ordinaryMembers, /data-remove-member/);
assert.doesNotMatch(ordinaryMembers, /circle-member-search|anonymous-circle-member-search/);
assert.doesNotMatch(social, /data-circle-member-search|circleMemberSearchMarkup|applyCircleMemberDirectorySearch/);

assert.ok(!social.includes("function anonymousCircleMemberSearchMarkup("));
assert.ok(social.includes("NEISAnonymousCircleMembersSearch?.markup?.("));
assert.ok(search.includes("window.NEISAnonymousCircleMembersSearch.markup="));
assert.match(social, /data-anonymous-circle-members-directory/);
assert.match(social, /data-anonymous-circle-member-search-results/);
assert.match(social, /anonymous-circle-member-row/);
assert.match(social, /activeCircleIsKnown/);
assert.ok(social.includes("window.NEISAnonymousCircleMembershipModule"));
const membershipWrapperStart=social.indexOf("function ensureAnonymousCircleMembership(");
const membershipWrapperEnd=social.indexOf("\ndocument.addEventListener('click'",membershipWrapperStart);
assert.ok(membershipWrapperStart>=0&&membershipWrapperEnd>membershipWrapperStart);
const membershipWrapper=social.slice(membershipWrapperStart,membershipWrapperEnd);
assert.doesNotMatch(membershipWrapper,/\.rpc\(/,"The core must delegate membership RPCs to the Anonymous membership module.");
assert.ok(membershipModule.includes("client.rpc('neis_anonymous_my_membership')"));
assert.ok(membershipModule.includes("client.rpc('neis_anonymous_member_count')"));
assert.ok(membershipModule.includes("state.anonymousCircleMembership=row"));
assert.ok(membershipModule.includes("state.anonymousCircleMembership=null"));
assert.ok(!membershipModule.includes("state.circleMembers"));
assert.ok(index.includes("scripts/anonymous-circle-membership-v1.js"));
assert.ok(index.indexOf("scripts/05-social.js")<index.indexOf("scripts/anonymous-circle-membership-v1.js"));
assert.ok(social.includes("window.NEISAnonymousCircleInfoModule"));
const infoWrapperStart=social.indexOf("function ensureAnonymousCircleInfo(");
const infoWrapperEnd=social.indexOf("\nfunction ensureAnonymousCircleMembership(",infoWrapperStart);
assert.ok(infoWrapperStart>=0&&infoWrapperEnd>infoWrapperStart);
const infoWrapper=social.slice(infoWrapperStart,infoWrapperEnd);
assert.doesNotMatch(infoWrapper,/\.rpc\(/,"The core must delegate safe Anonymous metadata RPCs.");
assert.ok(infoModule.includes("client.rpc('neis_anonymous_circle_info')"));
assert.ok(infoModule.includes("state.anonymousCircleInfoRecord=safeCircle"));
assert.ok(!infoModule.includes("state.circleMembers"));
assert.ok(index.includes("scripts/anonymous-circle-info-v1.js"));
assert.ok(social.includes("window.NEISAnonymousCircleIdentityModule"));
const identityWrapperStart=social.indexOf("function openAnonymousIdentityPicker(");
const identityWrapperEnd=social.indexOf("\ndocument.addEventListener('click'",identityWrapperStart);
assert.ok(identityWrapperStart>=0&&identityWrapperEnd>identityWrapperStart);
const identityWrapper=social.slice(identityWrapperStart,identityWrapperEnd);
assert.doesNotMatch(identityWrapper,/\.rpc\(/,"The core must delegate identity RPCs to the identity module.");
assert.ok(identityModule.includes("client.rpc('neis_anonymous_identity_options')"));
assert.ok(identityModule.includes("client.rpc('neis_anonymous_identity_choose'"));
assert.ok(index.includes("scripts/anonymous-circle-identity-v1.js"));
assert.ok(index.indexOf("scripts/anonymous-circle-info-v1.js")<index.indexOf("scripts/anonymous-circle-identity-v1.js"));
assert.ok(social.includes("window.NEISAnonymousCircleDirectoryModule"));
const directoryLoadStart=social.indexOf("function loadAnonymousCircleDirectory(");
const directoryLoadEnd=social.indexOf("\nfunction refreshAnonymousCircleDirectory(",directoryLoadStart);
assert.ok(directoryLoadStart>=0&&directoryLoadEnd>directoryLoadStart);
assert.doesNotMatch(social.slice(directoryLoadStart,directoryLoadEnd),/\.rpc\(/);
const directoryActionStart=social.indexOf("if(!window.__NEISAnonymousMainLookupBound)");
const directoryActionEnd=social.indexOf("\nfunction circleTabContent(",directoryActionStart);
assert.ok(directoryActionStart>=0&&directoryActionEnd>directoryActionStart);
const directoryActions=social.slice(directoryActionStart,directoryActionEnd);
assert.doesNotMatch(directoryActions,/sb\.rpc\('neis_(?:main_admin_lookup_anonymous_id|anonymous_member_set_role|anonymous_member_remove)'/);
assert.ok(directoryModule.includes("client.rpc('neis_anonymous_member_directory')"));
assert.ok(directoryModule.includes("const key=userId+'|'+targetId"));
assert.ok(directoryModule.includes("String(getUserId?.()||'')!==userId"));
assert.ok(directoryModule.includes("state.anonymousCircleDirectoryUserId!==userId"));
assert.ok(directoryModule.includes("client.rpc('neis_main_admin_lookup_anonymous_id'"));
assert.ok(directoryModule.includes("client.rpc('neis_anonymous_member_set_role'"));
assert.ok(directoryModule.includes("client.rpc('neis_anonymous_member_remove'"));
assert.ok(!directoryModule.includes("state.circleMembers"));
assert.ok(index.includes("scripts/anonymous-circle-directory-v1.js"));
assert.ok(index.indexOf("scripts/anonymous-circle-identity-v1.js")<index.indexOf("scripts/anonymous-circle-directory-v1.js"));
assert.ok(index.indexOf("scripts/anonymous-circle-membership-v1.js")<index.indexOf("scripts/anonymous-circle-info-v1.js"));

assert.match(social, /const mine=anonymousCircle\?state\.anonymousCircleMembership:membership\(c\.id\),members=anonymousCircle\?\[\]:circleMembersFor\(c\)/);
const anonymousRenderStart = social.indexOf("function renderAnonymousChatView(");
const anonymousRenderEnd = social.indexOf("\nfunction anonymousChatActionMessage(", anonymousRenderStart);
assert.ok(anonymousRenderStart >= 0 && anonymousRenderEnd > anonymousRenderStart);
const anonymousRenderer = social.slice(anonymousRenderStart, anonymousRenderEnd);
assert.doesNotMatch(anonymousRenderer, /canManageCircle\(|canModerateCircle\(/);

const joinHandlerStart = social.indexOf("root.querySelectorAll('[data-v6-circle-join]')");
const joinHandlerEnd = social.indexOf("root.querySelectorAll('[data-circle-banner-edit]')", joinHandlerStart);
assert.ok(joinHandlerStart >= 0 && joinHandlerEnd > joinHandlerStart);
const membershipHandlers = social.slice(joinHandlerStart, joinHandlerEnd);
assert.match(membershipHandlers, /state\.anonymousCircleMembership=local/);
assert.match(membershipHandlers, /state\.anonymousCircleMembership=null/);
assert.doesNotMatch(membershipHandlers, /state\.circleMembers=/,
  "Joining or leaving Anonymous must not mutate ordinary Circle membership state.");
assert.match(membershipHandlers, /handleCircleMemberRealtime\(\{eventType:'INSERT',new:data\}\)/);
assert.match(membershipHandlers, /handleCircleMemberRealtime\(\{eventType:'DELETE',old:m\}\)/);

assert.ok(social.includes("window.NEISAnonymousChatLifecycle"));
const clearAccessStart=social.indexOf("function clearAnonymousChatAccess(");
const clearAccessEnd=social.indexOf("\nfunction stopAnonymousChatRealtime(",clearAccessStart);
assert.ok(clearAccessStart>=0&&clearAccessEnd>clearAccessStart);
const clearAccess=social.slice(clearAccessStart,clearAccessEnd);
assert.match(clearAccess,/state\.anonymousCircleMembership=null/);
assert.doesNotMatch(clearAccess,/state\.circleMembers/,
  "Anonymous access revocation must not delete ordinary Circle memberships.");

const anonymousHeartbeatStart=social.indexOf("async function refreshAnonymousOwnMembership(");
const anonymousHeartbeatEnd=social.indexOf("\nfunction startAnonymousChatMembershipHeartbeat(",anonymousHeartbeatStart);
assert.ok(anonymousHeartbeatStart>=0&&anonymousHeartbeatEnd>anonymousHeartbeatStart);
const anonymousHeartbeat=social.slice(anonymousHeartbeatStart,anonymousHeartbeatEnd);
assert.match(anonymousHeartbeat,/state\.anonymousCircleMembership=/);
assert.doesNotMatch(anonymousHeartbeat,/state\.circleMembers/,
  "Anonymous membership heartbeat must not read or mutate ordinary Circle memberships.");
assert.ok(social.includes("window.NEISAnonymousChatActionBridge"));

const loadStart = social.indexOf("loadLiveData=async function(){");
const loadEnd = social.indexOf("async function refreshCircleMeetingsOnly", loadStart);
assert.ok(loadStart >= 0 && loadEnd > loadStart, "Could not isolate the general application bootstrap.");
const generalBootstrap = social.slice(loadStart, loadEnd);
assert.doesNotMatch(generalBootstrap, /neis_anonymous_my_membership|neis_anonymous_member_count/,
  "Anonymous membership/count RPCs must not be added to the general site bootstrap.");

assert.match(search, /\[data-anonymous-circle-members-directory\]/);
assert.match(search, /data-anonymous-circle-member-search-form/);
assert.match(search, /\[data-anonymous-circle-member-search\]/);
assert.match(search, /\[data-anonymous-circle-member-search-results\]/);
assert.match(search, /\.anonymous-circle-member-row/);
assert.doesNotMatch(search, /\[data-circle-member-search\]|\[data-circle-members-directory\]/);

assert.match(styles, /\.anonymous-circle-member-search-form/);
assert.match(styles, /\[data-anonymous-circle-member-search-results\]/);
assert.doesNotMatch(styles, /#view \.circle-member-search|#view \.circle-members-directory/);

assert.match(index, /styles\/anonymous-circle-v1\.css/);
assert.match(index, /scripts\/anonymous-circle-members-search-v1\.js/);
assert.doesNotMatch(index, /styles\/circle-member-search-v1\.css|scripts\/circle-member-search-v1\.js/);

console.log("Anonymous Circle isolation and ordinary Circle baseline checks passed.");
// This test runs on a dedicated validation ref; it never invokes a production deploy workflow.
// Re-run the complete isolation gate on the dedicated stability ref.
