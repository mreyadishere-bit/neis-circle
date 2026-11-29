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
const firstRead=resolver.indexOf('authSessionWithTimeout(()=>sb.auth.getSession()',resolverStart);
assert(cachedSession>=0&&firstRead>cachedSession,'a session already restored during PKCE initialization must not be fetched a second time');
assert(resolver.includes("authSessionWithTimeout(()=>sb.auth.getSession(),7000,'auth_session_retry_timeout')"),'OAuth callback recovery retry must also be bounded');
assert(resolver.includes('setTimeout(()=>finish(null),6500)'),'the existing bounded auth-state recovery listener must remain intact');

console.log('Auth startup session timeout tests passed.');
