#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
const root=process.cwd();
const sw=fs.readFileSync(path.join(root,'neis-pwa-sw.js'),'utf8');
const deploy=fs.readFileSync(path.join(root,'scripts/ops/ovh-deploy-static-cache-v1.py'),'utf8');
const workflow=fs.readFileSync(path.join(root,'.github/workflows/ovh-static-cache-revalidation.yml'),'utf8');

function assert(condition,message){if(!condition)throw new Error(message)}

assert(sw.includes('fetch(request, { cache: "no-cache" })'),
  'Static code requests must use HTTP cache revalidation');
assert(!sw.includes('fetch(request, { cache: "no-store" })'),
  'Static code requests must not bypass the browser HTTP cache');
assert(sw.includes('const VERSION = "neis-pwa-ovh-v15"'),
  'The existing service-worker version must remain stable to preserve current offline caches');
assert(sw.includes('const STATIC_CACHE = "neis-static-ovh-v15"'),
  'The existing static cache must be preserved');
for(const token of [
  'pushsubscriptionchange','neis-push-rotation','notificationclick',
  'NEIS_PUSH_NOTIFICATION','NEIS_PUSH_SUBSCRIPTION','showNotification',
  'cache.match(request)','cache.put(request','if (isCode)'
]){
  assert(sw.includes(token),'Existing PWA behavior is missing: '+token);
}
assert(deploy.includes('@neisCodeAssets path *.js *.css'),
  'Caddy must scope revalidation to JavaScript and CSS');
assert(deploy.includes('header @neisCodeAssets Cache-Control "no-cache"'),
  'Caddy must keep code fresh while allowing ETag revalidation');
assert(deploy.includes('If-None-Match') && deploy.includes('ETAG_CONDITIONAL_REQUEST_NOT_304'),
  'Deployment must verify conditional HTTP 304 responses using ETag');
for(const token of [
  'caddy","validate','caddy","reload','CADDYFILE_BACKUP',
  'CACHE_EFFICIENCY_ROLLBACK','CADDY_CONTAINER_RESTARTED=NO',
  'DATABASE_AUTH_STORAGE=UNCHANGED','Cache-Control','ETag'
]){
  assert(deploy.includes(token),'Deployment safety contract is missing: '+token);
}
assert(!deploy.includes('docker", "compose", "up'),
  'The optimization must not restart the Caddy container through Compose');
assert(workflow.includes('npm run qa:unit'),
  'The existing unit regression suite must run before deployment');
assert(workflow.includes('ovh-deploy-static-cache-v1.py'),
  'The isolated Caddy/Service Worker deployment must run');
console.log('PERFORMANCE_CACHE_EFFICIENCY_QA=PASS');
