import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const social=fs.readFileSync('scripts/05-social.js','utf8');
assert.match(social,/if\(state\.view==='articles'\)\{\s*try\{if\(typeof bindDynamic==='function'\)bindDynamic\(\)\}/,
  'The custom Articles renderer must isolate its page binder after rendering.');
assert.match(social,/try\{bindEssentialArticleControls\(document\)\}/,
  'Articles must have an independent essential-control binding pass if another binder fails.');

// Regression: remove the Home Best Articles showcase ONLY, not the Articles
// library, featured filters, editor, bookmarking or saved article state.
const source=fs.readFileSync('scripts/featured-articles-v160.js','utf8');
const base=fs.readFileSync('scripts/02-content-admin.js','utf8');
assert.match(base,/const latest=state\.articles\.filter\(a=>a\.status==="published"\)\.slice\(0,2\)/,
  'The original Home latest-articles showcase still uses the expected data list');
assert.match(source,/state\.articles=\[\];\s*return baseHome\(\);/,
  'Home wrapper disables the showcase only while it renders');
assert.match(source,/finally\{\s*state\.articles=originalArticles;/,
  'Home wrapper always restores the complete articles list');
assert.match(source,/data-article-feature-filter="Best"/,
  'The Best Articles filter remains in the Articles view');
assert.match(source,/set_article_featured/,
  'Featured article moderation still works');

const published=[
 {id:'one',status:'published',featured:true,featured_at:'2026-11-01T12:00:00Z',title_en:'Physics',content_en:'Physics is fascinating'},
 {id:'two',status:'published',featured:false,title_en:'English',content_ar:'هذا مقال عربي'},
 {id:'three',status:'draft',featured:true,title_en:'Draft',content_en:'Draft article'},
];

function makeContext(throwOnHome=false){
 const state={articles:[...published],articleFilter:'All',articleLanguageFilter:'All',lang:'en'};
 const calls={articleCard:0,home:0,bind:0,render:0};
 const buttons={
  language:[
   {dataset:{articleLanguageFilter:'All'}},
   {dataset:{articleLanguageFilter:'en'}},
   {dataset:{articleLanguageFilter:'ar'}}
  ],
  feature:[
   {dataset:{articleFeatureFilter:'All'}},
   {dataset:{articleFeatureFilter:'Best'}}
  ]
 };
 const ctx={
  window:{},state,authUser:null,
  articleCard(article){calls.articleCard++;return '<article class="article-card"><div class="article-copy">'+article.id+'</div></article>';},
  articles(){return '<div style="display:flex;gap:9px;flex-wrap:wrap;margin-bottom:18px"></div><main class="articles-page">'+state.articles.map(a=>a.id).join(',')+'</main>';},
  home(){
   calls.home++;
   if(throwOnHome)throw new Error('mock Home failure');
   const latest=state.articles.filter(a=>a.status==='published').slice(0,2);
   return '<section class="hero">Home</section>'+
     (latest.length?'<section class="home-featured"><h2>Latest articles</h2><button>View all</button><div class="article-grid">'+latest.map(a=>a.id).join(',')+'</div></section>':'')+
     '<div class="dashboard"><div class="composer-bar">Share something useful</div><div class="feed">Posts</div></div>';
  },
  bindDynamic(){calls.bind++;},
  render(){calls.render++;},
  nav(){},
  document:{querySelectorAll(selector){
   if(selector==='[data-article-language-filter]')return buttons.language;
   if(selector==='[data-article-feature-filter]')return buttons.feature;
   return [];
  }},
  console
 };
 vm.runInNewContext(source,ctx,{filename:'featured-articles-v160.js'});
 return {ctx,calls,state,buttons};
}
{
 const {ctx,calls,state,buttons}=makeContext();
 const ref=state.articles;
 const before=JSON.stringify(state.articles);
 const html=ctx.home();
 assert.doesNotMatch(html,/home-featured|Latest articles|Best Articles|View all|article-grid/,
  'Home must contain no featured article showcase or card list');
 assert.match(html,/class="hero"/,'Home hero remains');
 assert.match(html,/class="dashboard"/,'Home feed remains');
 assert.match(html,/class="composer-bar"/,'post composer remains');
 assert.equal(calls.home,1,'original Home renderer still runs once');
 assert.equal(state.articles,ref,'articles array identity is unchanged after Home render');
 assert.equal(JSON.stringify(state.articles),before,'articles content and featured metadata are preserved');

 // Execute the actual Articles binder, then click all five visible filter buttons.
 ctx.bindDynamic();
 assert.ok(buttons.feature.every(button=>typeof button.onclick==='function'),'All Articles and Best Articles receive working click handlers');
 assert.ok(buttons.language.every(button=>typeof button.onclick==='function'),'All, English, and Arabic receive working click handlers');
 state.articleAuthor='writer';
 buttons.feature[1].onclick();
 assert.equal(state.articleFilter,'Best','Best Articles selects the featured-only filter');
 assert.equal(state.articleAuthor,'','Best Articles clears an active writer filter');
 assert.equal(calls.render,1,'Best Articles triggers a page render');
 assert.match(ctx.articles(),/one/,'Best filter returns featured published articles');
 assert.doesNotMatch(ctx.articles(),/two,|three,/,'Best filter excludes ordinary and draft articles');
 buttons.feature[0].onclick();
 assert.equal(state.articleFilter,'All','All Articles restores the complete article filter');
 buttons.language[1].onclick();
 assert.equal(state.articleLanguageFilter,'en','English updates the language filter state');
 assert.match(ctx.articles(),/one/,'English filter leaves English articles visible');
 assert.doesNotMatch(ctx.articles(),/two,/,'English filter excludes Arabic-only articles');
 buttons.language[2].onclick();
 assert.equal(state.articleLanguageFilter,'ar','Arabic updates the language filter state');
 assert.match(ctx.articles(),/two/,'Arabic filter leaves Arabic articles visible');
 assert.doesNotMatch(ctx.articles(),/one,/,'Arabic filter excludes English-only articles');
 buttons.language[0].onclick();
 assert.equal(state.articleLanguageFilter,'All','All restores both languages');
 assert.match(ctx.articles(),/one,two,three/,'All language filter restores the full article list');

 // The featured filter and the rest of Articles must work after navigating there.
 state.articleFilter='Best';
 const best=ctx.articles();
 assert.match(best,/Best Articles/,'Best Articles tab still exists inside Articles');
 assert.match(best,/class="articles-page"/,'Articles page still renders');
 assert.match(best,/one/,'featured published article is still accessible');
 assert.doesNotMatch(best,/two,|three,/,'best filter hides ordinary/draft articles');
 assert.equal(state.articles,ref,'Articles filtering does not mutate stored records');
 state.articleFilter='All';
 const all=ctx.articles();
 assert.match(all,/one,two,three/,'all article records still available');
}
{
 const {ctx,state}=makeContext(true);
 const original=state.articles;
 assert.throws(()=>ctx.home(),/mock Home failure/);
 assert.equal(state.articles,original,'even a failed Home render restores article state');
}
{
 const {ctx,state}=makeContext();
 state.lang='ar';
 assert.doesNotMatch(ctx.home(),/Latest articles|Best Articles|أفضل المقالات|أحدث المقالات/,
  'Home showcase stays removed when Arabic is selected');
}
console.log('HOME_BEST_ARTICLES_REMOVED_ONLY=PASS; Articles and featured management retained');
