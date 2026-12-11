import assert from "node:assert/strict";
import fs from "node:fs";

const social = fs.readFileSync("scripts/05-social.js", "utf8");
const index = fs.readFileSync("index.html", "utf8");
const styles = fs.readFileSync("styles/anonymous-circle-v1.css", "utf8");
const search = fs.readFileSync("scripts/anonymous-circle-members-search-v1.js", "utf8");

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
assert.ok(social.includes("window.NEISAnonymousChatLifecycle"));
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
