import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const social=fs.readFileSync('scripts/05-social.js','utf8');
const index=fs.readFileSync('index.html','utf8');
const featured=fs.readFileSync('scripts/featured-articles-v160.js','utf8');
const binderStart=social.indexOf('function bindV6(root=document){');
assert.notEqual(binderStart,-1,'shared page binder must exist');
const binderEnd=social.indexOf('\nfunction ',binderStart+24);
assert.ok(binderEnd>binderStart,'shared page binder must have a bounded function body');
const binder=social.slice(binderStart,binderEnd);

const optionalGuard="try{if(typeof bindMobileKeyboardNavigation==='function')bindMobileKeyboardNavigation()}catch(error){console.warn('[NEIS optional mobile keyboard navigation]',error)}";
assert.ok(binder.includes(optionalGuard),
  'The retired mobile keyboard helper must be optional and isolated from page interaction binding.');
assert.doesNotMatch(binder.replace(optionalGuard,''),
  /\bbindMobileKeyboardNavigation\s*\(/,
  'No unguarded call to the missing helper may remain.');

const missingContext={console:{warn(){}}};
const missingResult=vm.runInNewContext(`(()=>{ ${optionalGuard}; return 'continued'; })()`,missingContext);
assert.equal(missingResult,'continued',
  'A missing optional helper must not stop page-specific event listeners from binding.');

const throwingContext={
  bindMobileKeyboardNavigation(){throw new Error('optional helper failure')},
  console:{warn(){this.warned=true}}
};
const throwingResult=vm.runInNewContext(`(()=>{ ${optionalGuard}; return 'continued'; })()`,throwingContext);
assert.equal(throwingResult,'continued',
  'A failure inside the optional helper must not abort page-specific event binding.');
assert.equal(throwingContext.console.warned,true,
  'Optional helper failures should remain diagnosable without breaking the page.');

for(const selector of [
  '[data-v6-follow]','[data-connection-tab]','[data-circle-filter]',
  '[data-circle-tab]','[data-circle-compose]','[data-circle-banner-edit]',
  '[data-share-circle]','[data-delete-article]','[data-mark-all-read]',
  '[data-open-notification]'
]){
  assert.ok(binder.includes(selector),`The shared binder must attach ${selector}`);
}
assert.ok(binder.includes('[data-shared-article]'),
  'Shared article links must be wired by the page binder.');
const renderStart=social.lastIndexOf('render=function(){',binderStart);
const renderEnd=social.indexOf('window.__NEISFlushCircleVoiceRender',renderStart);
assert.ok(renderStart>=0&&renderEnd>renderStart,'custom renderer must remain present');
const renderBlock=social.slice(renderStart,renderEnd);
assert.ok(renderBlock.includes('bindV6()'),
  'Every custom page render must run the shared binder.');
assert.ok(renderBlock.includes("if(state.view==='articles'&&typeof bindDynamic==='function')bindDynamic();"),
  'Articles must run the feature-filter binder after the shared binder.');
assert.ok(featured.includes('[data-article-language-filter]')&&
          featured.includes('[data-article-feature-filter]')&&
          featured.includes('[data-feature-article]'),
  'Student Journal language tabs, Best Articles tabs and feature stars must retain their handlers.');
assert.match(index,/scripts\/05-social\.js\?v=20261205-shared-interaction-bind-guard-v1/);

console.log('SHARED_INTERACTION_BINDING=PASS');
