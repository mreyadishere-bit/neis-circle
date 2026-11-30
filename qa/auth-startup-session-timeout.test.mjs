import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source=fs.readFileSync('scripts/03-auth-i18n.js','utf8');
const start=source.indexOf('function authSessionWithTimeout(');
const end=source.indexOf('\nfunction authSessionFailure',start);
assert(start>=0&&end>start,'bounded Auth session helper must exist');

const helper=vm.runInNewContext(
  source.slice(start,end)+'\nauthSessionWithTimeout;',
  {Promise,setTimeout,clearTimeout,Error}
);
assert.equal(await helper(()=>Promise.resolve('ready'),1000,'test_timeout'),'ready');

const began=Date.now();
await assert.rejects(
  helper(()=>new Promise(()=>{}),40,'auth_session_timeout'),
  error=>error?.code==='auth_session_timeout'
);
assert(Date.now()-began<500,'a stalled Auth session must fail promptly');

const resolverStart=source.indexOf('async function resolveInitialSession()');
const resolverEnd=source.indexOf('\nasync function v4Init()',resolverStart);
const resolver=source.slice(resolverStart,resolverEnd);
const cachedSession=resolver.indexOf('if(authUser?.id)return {data:{session:{user:authUser}},error:null};');
const firstRead=resolver.indexOf('authSessionWithTimeout(()=>sb.auth.getSession()');
assert(cachedSession>=0&&firstRead>cachedSession,'a session already restored during PKCE initialization must not be fetched a second time');
assert(resolver.includes("authSessionWithTimeout(()=>sb.auth.getSession(),7000,'auth_session_retry_timeout')"),'OAuth callback recovery retry must also be bounded');
assert(resolver.includes('setTimeout(()=>finish(null),6500)'),'the existing bounded auth-state recovery listener must remain intact');


const core=fs.readFileSync('scripts/01-core.js','utf8');
const coreStart=core.indexOf('function neisInitialSessionWithTimeout(');
const coreEnd=core.indexOf('\nasync function initSupabase()',coreStart);
assert(coreStart>=0&&coreEnd>coreStart,'the first Supabase session read must have a dedicated bounded helper');
const coreHelper=vm.runInNewContext(
  core.slice(coreStart,coreEnd)+'\nneisInitialSessionWithTimeout;',
  {Promise,setTimeout,clearTimeout,Error}
);
const noSession={data:{session:null},error:null};
assert.deepEqual(
  await coreHelper({auth:{getSession:()=>Promise.resolve(noSession)}},1000),
  noSession,
  'the bounded helper must preserve a normal signed-out result'
);
const coreStarted=Date.now();
await assert.rejects(
  coreHelper({auth:{getSession:()=>new Promise(()=>{})}},35),
  error=>error?.code==='auth_initial_session_timeout'
);
assert(Date.now()-coreStarted<500,'the first Supabase session read must not leave the account shell loading forever');
const initStart=core.indexOf('async function initSupabase()');
const initEnd=core.indexOf('\nasync function loadLiveData()',initStart);
const initBlock=core.slice(initStart,initEnd);
assert(initBlock.includes('neisInitialSessionWithTimeout(sb,7000)'),'initSupabase must use the bounded first session read');
assert(initBlock.includes('window.__NEISInitialSessionRestoreCompleted=true;'),'startup must report that the initial session read has completed or timed out');
assert(initBlock.includes('window.__NEISInitialSessionRestoreTimedOut=true;'),'a timed-out first read must continue without a signed-in session');
assert(initBlock.includes('lateInitialSession'),'a session restored later must still hydrate the app');
const resolverStart2=source.indexOf('async function resolveInitialSession()');
const resolverEnd2=source.indexOf('\nasync function v4Init()',resolverStart2);
const resolverBlock2=source.slice(resolverStart2,resolverEnd2);
assert(resolverBlock2.includes('window.__NEISInitialSessionRestoreCompleted===true'),'the profile bootstrap must not repeat the initial session read');

// Regression: a delayed INITIAL_SESSION/SIGNED_IN event must restart the full
// profile/onboarding resolver. Merely loading feed data and rendering with a
// null onboarding state leaves "Preparing your account…" visible indefinitely.
const listenerStart=initBlock.indexOf('const listener=sb.auth.onAuthStateChange');
const listenerEnd=initBlock.indexOf('supabaseAuthSubscription=listener',listenerStart);
const listenerBlock=initBlock.slice(listenerStart,listenerEnd);
assert(listenerStart>=0&&listenerEnd>listenerStart,'the Auth state listener must exist');
assert(listenerBlock.includes('shouldResumeAuthBootstrap'),'late Auth events must be recognized as a bootstrap case');
assert(listenerBlock.includes('window.__NEISResumeAuthBootstrap'),'late Auth events must invoke the profile/onboarding bootstrap');
assert(listenerBlock.includes("state.onboardingComplete===null"),'an unresolved onboarding gate must resume the Auth bootstrap');
assert(!listenerBlock.includes('if(lateInitialSession){'),'late session must not bypass the profile resolver');

const wrapperStart=source.indexOf('let neisV4InitInFlight=null;');
const wrapperEnd=source.lastIndexOf('v4Init();');
const wrapperBlock=source.slice(wrapperStart,wrapperEnd);
assert(wrapperStart>=0&&wrapperEnd>wrapperStart,'v4Init must be coalesced and exposed to the late Auth handler');
assert(wrapperBlock.includes('window.__NEISResumeAuthBootstrap=async function()'),'the late Auth resume callback must be registered before initial startup');
assert(wrapperBlock.includes('await v4Init();'),'late sessions must re-run the profile/onboarding resolution');
assert(wrapperBlock.includes('state.onboardingComplete!==true'),'incomplete accounts must stay on onboarding instead of entering live hydration');

// A successful profile lookup with no row is a known new account, not a
// transient/unknown state. Preserve that meaning across both bootstrap and
// the regular loadLiveData refresh wrapper.
assert(source.includes('}else if(!profileCheck.error){'),'a successful empty profile lookup must mark onboarding incomplete');
assert(source.includes('state.onboardingComplete=false;'),'new accounts must retain the incomplete onboarding state');
const liveLoadStart=source.indexOf('const v3Load=loadLiveData;');
const liveLoadEnd=source.indexOf('const v3Render=render;',liveLoadStart);
const liveLoadBlock=source.slice(liveLoadStart,liveLoadEnd);
assert(liveLoadStart>=0&&liveLoadEnd>liveLoadStart,'the profile state refresh wrapper must exist');
assert(liveLoadBlock.includes('if(!error){'),'a successful profile refresh must resolve the onboarding state');
assert(liveLoadBlock.includes('data?data.onboarding_complete===true:false'),'an empty successful profile refresh must preserve the new-account onboarding gate');
console.log('Auth session restore and late onboarding bootstrap tests passed.');

