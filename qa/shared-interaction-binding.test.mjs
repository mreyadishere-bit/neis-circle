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
assert.ok(binder.indexOf("[data-connection-tab]")<binder.indexOf("window.NEISMagnus"),
  'Connection navigation must bind before optional integrations run.');
assert.ok(binder.indexOf("[data-circle-tab]")<binder.indexOf("window.NEISMagnus"),
  'Circle navigation must bind before optional integrations run.');
assert.match(binder,/try\{window\.NEISMagnus\?\.bind\(root,\{sb,user:authUser,routeTo,lang:state\.lang\}\)\}/,
  'A failure in the optional Magnus integration must not abort shared page bindings.');
assert.match(binder,/canControlAuthorLikeEmails\(\)&&sb&&typeof sb\.rpc==='function'/,
  'Admin preference loading must not dereference Supabase before it is ready.');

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
assert.ok(renderBlock.includes('try{bindV6()}catch(error)'),
  'A shared page-binding failure must not interrupt the rest of custom rendering.');
assert.ok(renderBlock.includes("$$('[data-nav]').forEach("),
  'Custom pages must iterate all navigation controls with querySelectorAll.');
assert.ok(!renderBlock.replaceAll("$$('[data-nav]').forEach","").includes("$('[data-nav]').forEach"),
  'A single querySelector result must never be treated as the navigation collection.');
assert.ok(!renderBlock.includes("$('[data-nav]').forEach("),
  'A single querySelector result must never be treated as a list of navigation controls.');
assert.ok(renderBlock.indexOf("$$('[data-nav]').forEach(")<renderBlock.indexOf('try{bindV6()}catch(error)'),
  'All navigation controls must update before the shared page binder runs.');
assert.ok(renderBlock.includes("if(state.view==='articles'){")&&
          renderBlock.includes("try{bindEssentialArticleControls(document)}"),
  'Articles must receive an independent essential-control binding pass.');
const essentialStart=social.indexOf('function bindEssentialArticleControls(root=document){');
const essentialEnd=social.indexOf('\nfunction ',essentialStart+20);
assert.ok(essentialStart>=0&&essentialEnd>essentialStart,'essential Articles binder must exist');
const essential=social.slice(essentialStart,essentialEnd);
const state={articleLanguageFilter:'All',articleFilter:'All',articleAuthor:'writer'};
const calls={render:0,read:''};
const controls={
  '[data-article-language-filter]':[
    {dataset:{articleLanguageFilter:'en'}},
    {dataset:{articleLanguageFilter:'ar'}}
  ],
  '[data-article-feature-filter]':[
    {dataset:{articleFeatureFilter:'Best'}}
  ],
  '[data-read-article]':[
    {dataset:{readArticle:'article-1'}}
  ]
};
const root={querySelectorAll(selector){return controls[selector]||[]}};
const ctx={state,document:root,render(){calls.render++},readArticle(id){calls.read=id}};
vm.runInNewContext(essential+';bindEssentialArticleControls(document);',ctx);
controls['[data-article-language-filter]'][0].onclick();
assert.equal(state.articleLanguageFilter,'en','English language filter updates its state');
controls['[data-article-language-filter]'][1].onclick();
assert.equal(state.articleLanguageFilter,'ar','Arabic language filter updates its state');
controls['[data-article-feature-filter]'][0].onclick();
assert.equal(state.articleFilter,'Best','Best Articles filter updates its state');
assert.equal(state.articleAuthor,'','Best Articles clears a previous writer filter');
controls['[data-read-article]'][0].onclick();
assert.equal(calls.read,'article-1','Read article opens the selected article');
assert.equal(calls.render,3,'Each filter click rerenders the Articles view');
assert.ok(featured.includes('[data-article-language-filter]')&&
          featured.includes('[data-article-feature-filter]')&&
          featured.includes('[data-feature-article]'),
  'Student Journal language tabs, Best Articles tabs and feature stars must retain their handlers.');
assert.match(index,/scripts\/05-social\.js\?v=20261205-resilient-page-interaction-bindings-v3/);

console.log('SHARED_INTERACTION_BINDING=PASS');
