import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const studio=readFileSync('scripts/main-admin-auth-studio-v5.js','utf8');
const html=readFileSync('index.html','utf8');

assert.match(studio,/function accountStateOf\(u\)/);
assert.match(studio,/if\(status==='deactivated'\)return 'deactivated'/);
assert.match(studio,/if\(status==='blocked'\|\|u\.banned===true\)return 'blocked'/);
assert.match(studio,/if\(accountState==='blocked'\)return \['Blocked','bad'\]/);
assert.match(studio,/if\(accountState==='deactivated'\)return \['Deactivated','warn'\]/);
assert.match(studio,/blocked\?'Unblock':'Block'/);
assert.match(studio,/Unavailable · deactivated separately/);
assert.match(studio,/dataset\.stBlock=blocked\?'false':'true'/);
assert.match(studio,/main_admin_auth_set_block/);
assert.match(html,/main-admin-auth-studio-v5\.js\?v=20261204-theme-primary-avatars-v2/);
console.log('AUTH_STUDIO_BLOCKED_VS_DEACTIVATED=PASS');
console.log('AUTH_STUDIO_TRUE_BLOCKS_SHOW_UNBLOCK=PASS');
console.log('AUTH_STUDIO_SELF_DEACTIVATION_PROTECTED=PASS');
