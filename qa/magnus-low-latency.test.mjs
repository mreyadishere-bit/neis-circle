import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const edge=readFileSync("supabase/functions/magnus-chat/index.ts","utf8");
const deploy=readFileSync("scripts/ops/ovh-deploy-magnus-neis-v1.py","utf8");

assert.match(edge,/const MODEL="gemini-3\.5-flash-lite"/);
assert.match(edge,/const FAST_MODEL="gemini-3\.1-flash-lite"/);
assert.doesNotMatch(edge,/gemini-3-flash-preview/);
assert.match(edge,/thinkingConfig:\{thinkingLevel:"minimal"\}/);
assert.match(edge,/maxOutputTokens:1200/);
assert.match(edge,/limit\(12\)/);
assert.match(edge,/askGemini\(key,model,history,message,timeoutMs\)/);
assert.match(edge,/modelFailures\.some\(item=>item\.status===429\)/);
assert.match(edge,/provider_unavailable/);
assert.match(edge,/failurePhase="history_lookup"/);
assert.match(edge,/failurePhase="quota_check"/);
assert.match(edge,/failurePhase="save_reply"/);
assert.match(edge,/console\.error\("Magnus request failed:",failurePhase/);
assert.match(edge,/auth\.getUser\(jwt\)/);
assert.match(edge,/magnus_claim_turn/);
assert.match(edge,/magnus_commit_turn/);

assert.match(deploy,/def probe_gemini_models\(\)/);
assert.match(deploy,/def verify_quota_rpc\(\)/);
assert.match(deploy,/SET LOCAL ROLE authenticated/);
assert.match(deploy,/MAGNUS_QUOTA_RPC_AUTHENTICATED_TEST=PASS/);
assert.match(edge,/Magnus quota RPC error:/);
assert.match(edge,/LIMIT_UNAVAILABLE_/);
assert.match(deploy,/gemini-3\.5-flash-lite/);
assert.match(deploy,/gemini-3\.1-flash-lite/);
assert.match(deploy,/MAGNUS_GEMINI_PROBE_ANY_MODEL/);
assert.match(deploy,/MAGNUS_FRONTEND=UNCHANGED/);
assert.match(deploy,/verify_route\(\)/);
assert.match(deploy,/restore_edge\(\)/);
console.log("MAGNUS_LOW_LATENCY_AND_RECOVERY_CONTRACT=PASS");
