import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL?.replace(/\/$/, "");
const anonKey = process.env.SUPABASE_ANON_KEY;
const password = "NEIS-Circle-Local-Test-Password-2026!";
const circleId = "20000000-0000-4000-8000-000000000001";
const normalCircleId = "20000000-0000-4000-8000-000000000002";
const ids = {
  mainAdmin: "25b556a3-ec6f-49e7-ac6c-1b09720e3bfd",
  owner: "10000000-0000-4000-8000-000000000001",
  circleAdmin: "10000000-0000-4000-8000-000000000002",
  mutedAdmin: "10000000-0000-4000-8000-000000000003",
  memberA: "10000000-0000-4000-8000-000000000004",
  memberB: "10000000-0000-4000-8000-000000000005",
  nonMainAdmin: "10000000-0000-4000-8000-000000000008"
};
const email = {
  mainAdmin: "primary-admin@example.test",
  circleAdmin: "circle-admin@example.test",
  memberA: "member-a@example.test",
  memberB: "member-b@example.test",
  nonMainAdmin: "non-main-admin@example.test"
};
assert.ok(url && anonKey, "SUPABASE_URL and SUPABASE_ANON_KEY must be set");
assert.equal(typeof WebSocket, "function", "Node's WebSocket implementation is required for Realtime");

async function requestJson(path, { method = "GET", token, body, headers = {} } = {}) {
  const response = await fetch(`${url}${path}`, {
    method,
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${token || anonKey}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...headers
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  return { response, data };
}

async function signIn(address) {
  const { response, data } = await requestJson("/auth/v1/token?grant_type=password", {
    method: "POST",
    body: { email: address, password }
  });
  assert.ok(response.ok, `GoTrue password sign-in failed for ${address}: HTTP ${response.status} ${JSON.stringify(data)}`);
  assert.ok(data?.access_token && data?.refresh_token, `GoTrue did not return a session for ${address}`);
  return data;
}

async function rpc(name, args, session) {
  return requestJson(`/rest/v1/rpc/${name}`, {
    method: "POST",
    token: session?.access_token,
    body: args ?? {}
  });
}

async function mustQuery(path, session, label) {
  const result = await requestJson(`/rest/v1/${path}`, { token: session?.access_token });
  assert.ok(result.response.ok, `${label}: HTTP ${result.response.status} ${JSON.stringify(result.data)}`);
  return result.data;
}

async function createRealtimeClient(session) {
  const client = createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false
    }
  });
  const { error } = await client.auth.setSession({
    access_token: session.access_token,
    refresh_token: session.refresh_token
  });
  assert.equal(error, null, `Realtime client session setup failed: ${error?.message || ""}`);
  client.realtime.setAuth(session.access_token);
  return client;
}

function subscribe(client, label, allowed) {
  const events = [];
  const topic = `neis:anonymous-circle:${circleId}`;
  const channel = client
    .channel(topic, { config: { private: true } })
    .on("broadcast", { event: "anonymous_chat_changed" }, message => events.push(message));

  const settled = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (allowed) reject(new Error(`${label} private Realtime subscription timed out`));
      else resolve("TIMED_OUT");
    }, 15_000);

    channel.subscribe(status => {
      if (status === "SUBSCRIBED") {
        clearTimeout(timer);
        resolve(status);
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        clearTimeout(timer);
        if (allowed) reject(new Error(`${label} private Realtime subscription failed: ${status}`));
        else resolve(status);
      }
    });
  });
  return { channel, events, settled, label };
}

async function waitForGenericRefresh(subscription) {
  const deadline = Date.now() + 12_000;
  while (Date.now() < deadline) {
    const event = subscription.events.find(item => {
      const payload = item?.payload ?? item;
      return payload?.kind === "refresh";
    });
    if (event) {
      const serialized = JSON.stringify(event);
      assert.doesNotMatch(serialized, /"user_id"|"sender_id"|"anonymous_id"|"pinned_by"/i,
        "Private Realtime event must not carry identity fields");
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`${subscription.label} did not receive the generic Anonymous refresh Broadcast`);
}

async function main() {
  const [mainAdmin, circleAdmin, memberA, memberB, nonMainAdmin] = await Promise.all([
    signIn(email.mainAdmin),
    signIn(email.circleAdmin),
    signIn(email.memberA),
    signIn(email.memberB),
    signIn(email.nonMainAdmin)
  ]);

  // GoTrue must issue the expected real account IDs, not a locally forged JWT.
  for (const [session, expected, label] of [
    [mainAdmin, ids.mainAdmin, "main admin"],
    [circleAdmin, ids.circleAdmin, "Circle admin"],
    [memberA, ids.memberA, "member A"],
    [memberB, ids.memberB, "member B"],
    [nonMainAdmin, ids.nonMainAdmin, "non-main admin"]
  ]) {
    assert.equal(session.user?.id, expected, `GoTrue identity mismatch for ${label}`);
  }
  console.log("SUPABASE_GOTRUE_PASSWORD_SESSIONS=PASS");

  // Real PostgREST requests must apply the same RLS rules as direct SQL.
  const visibleCircles = await mustQuery("circles?select=id,name&order=name.asc", memberA, "Circle list");
  assert.ok(visibleCircles.some(item => item.id === normalCircleId), "Ordinary Circle disappeared from PostgREST");
  assert.ok(!visibleCircles.some(item => item.id === circleId || item.name?.toLowerCase() === "anonymous"),
    "PostgREST exposed the Anonymous Circle row");

  const rawMembers = await mustQuery(`circle_members?select=user_id,status&circle_id=eq.${circleId}`, memberA, "Raw memberships");
  assert.deepEqual(rawMembers, [], "PostgREST exposed Anonymous membership UUIDs");

  const rawMessages = await mustQuery(`circle_messages?select=id,sender_id,body&circle_id=eq.${circleId}`, memberA, "Raw messages");
  assert.deepEqual(rawMessages, [], "PostgREST exposed raw Anonymous message rows");

  const rawPosts = await mustQuery(`posts?select=id,author_id,title&circle_id=eq.${circleId}`, memberA, "Raw posts");
  assert.deepEqual(rawPosts, [], "PostgREST exposed Anonymous posts");

  const identityRows = await requestJson("/rest/v1/circle_anonymous_identities?select=*", { token: memberA.access_token });
  assert.ok(!identityRows.response.ok || identityRows.data?.length === 0,
    "PostgREST exposed the private UUID-to-alias mapping table");

  const history = await rpc("neis_anonymous_chat_read", { p_limit: 50 }, memberA);
  assert.ok(history.response.ok, `Alias-projected chat read failed: HTTP ${history.response.status} ${JSON.stringify(history.data)}`);
  assert.ok(Array.isArray(history.data) && history.data.length > 0, "Alias-projected chat history is empty");
  assert.ok(history.data.every(item => typeof item.anonymous_id === "string" && !("sender_id" in item) && !("user_id" in item)),
    "Chat history did not stay alias-only");

  const ownMembership = await rpc("neis_anonymous_my_membership", {}, memberB);
  assert.ok(ownMembership.response.ok, "Self-only membership RPC failed");
  const memberAlias = ownMembership.data?.anonymous_id;
  assert.match(memberAlias || "", /^[0-9]{3}$/, "Self-only membership RPC did not return a three-digit alias");

  const memberDirectory = await rpc("neis_anonymous_member_directory", {}, circleAdmin);
  assert.ok(memberDirectory.response.ok && Array.isArray(memberDirectory.data), "Active Circle admin could not load the alias directory");
  assert.ok(memberDirectory.data.some(item => item.anonymous_id === memberAlias), "Alias directory omitted the test member");
  assert.ok(memberDirectory.data.every(item => !("user_id" in item) && !("uuid" in item)),
    "Alias directory exposed real identity fields");

  const ordinaryDirectory = await rpc("neis_anonymous_member_directory", {}, memberA);
  assert.ok(!ordinaryDirectory.response.ok, "Ordinary member unexpectedly accessed the alias directory");

  const deniedLookup = await rpc("neis_main_admin_lookup_anonymous_id", { p_anonymous_id: memberAlias }, nonMainAdmin);
  assert.ok(!deniedLookup.response.ok, "Non-primary admin resolved an Anonymous identity");

  const allowedLookup = await rpc("neis_main_admin_lookup_anonymous_id", { p_anonymous_id: memberAlias }, mainAdmin);
  assert.ok(allowedLookup.response.ok, `Primary-admin lookup failed: ${JSON.stringify(allowedLookup.data)}`);
  assert.equal(allowedLookup.data?.user_id, ids.memberB, "Primary-admin lookup returned the wrong account");

  const rawReports = await mustQuery("reports?select=id,target_type,target_id", nonMainAdmin, "Raw reports");
  assert.deepEqual(rawReports, [], "Non-primary admin read raw Anonymous report rows");
  const reportDetails = await rpc("admin_report_details", {}, nonMainAdmin);
  assert.ok(reportDetails.response.ok, "Non-primary admin lost moderation access to report details");
  const anonymousReport = reportDetails.data.find(item => item.target_type === "circle_message" && item.target_id === "1001");
  assert.ok(anonymousReport, "Moderation report for the Anonymous message was not returned");
  assert.equal(anonymousReport.reported_user_id, null, "Non-primary admin saw the reported user's UUID");
  assert.equal(anonymousReport.reported_email, null, "Non-primary admin saw the reported user's email");

  const anonCircles = await requestJson("/rest/v1/circles?select=id,name", {});
  assert.ok(anonCircles.response.ok, "Anonymous PostgREST request failed");
  assert.ok(!anonCircles.data.some(item => item.id === circleId || item.name?.toLowerCase() === "anonymous"),
    "The anon database role discovered the Anonymous Circle");
  console.log("SUPABASE_POSTGREST_RLS_AND_RPC=PASS");

  // Exercise the real Realtime WebSocket authorization path with two members
  // and one platform admin who is not a member of this Circle.
  const [clientA, clientB, outsiderClient] = await Promise.all([
    createRealtimeClient(memberA),
    createRealtimeClient(memberB),
    createRealtimeClient(nonMainAdmin)
  ]);
  const channelA = subscribe(clientA, "member A", true);
  const channelB = subscribe(clientB, "member B", true);
  const outsider = subscribe(outsiderClient, "non-member platform admin", false);

  const [statusA, statusB, outsiderStatus] = await Promise.all([
    channelA.settled,
    channelB.settled,
    outsider.settled
  ]);
  assert.equal(statusA, "SUBSCRIBED", "Active member A did not receive private topic authorization");
  assert.equal(statusB, "SUBSCRIBED", "Active member B did not receive private topic authorization");
  assert.notEqual(outsiderStatus, "SUBSCRIBED", "Non-member platform admin was authorized for private Anonymous Realtime");

  const sent = await rpc("neis_anonymous_chat_send", {
    p_body: "Real Supabase Realtime WebSocket integration",
    p_reply_to_id: null
  }, memberA);
  assert.ok(sent.response.ok, `Alias-safe PostgREST send failed: ${JSON.stringify(sent.data)}`);
  assert.equal(sent.data?.anonymous_id, (await rpc("neis_anonymous_my_membership", {}, memberA)).data?.anonymous_id,
    "PostgREST send returned the wrong anonymous alias");
  assert.ok(!("sender_id" in sent.data) && !("user_id" in sent.data), "PostgREST send exposed a real UUID");

  await Promise.all([waitForGenericRefresh(channelA), waitForGenericRefresh(channelB)]);
  console.log("SUPABASE_PRIVATE_REALTIME_WEBSOCKET=PASS (two members receive generic refresh; non-member denied)");

  await Promise.all([
    channelA.channel.unsubscribe(),
    channelB.channel.unsubscribe(),
    outsider.channel.unsubscribe()
  ]);
  await Promise.all([
    clientA.removeAllChannels(),
    clientB.removeAllChannels(),
    outsiderClient.removeAllChannels()
  ]);
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
