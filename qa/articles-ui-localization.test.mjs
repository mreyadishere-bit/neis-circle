import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const base=fs.readFileSync('scripts/02-content-admin.js','utf8');
const featured=fs.readFileSync('scripts/featured-articles-v160.js','utf8');
const formatter=fs.readFileSync('scripts/i18n-formatters-v1.js','utf8');

function section(source,startMarker,endMarker,label){
  const start=source.indexOf(startMarker);
  const end=source.indexOf(endMarker,start);
  assert.ok(start>=0&&end>start,label+' source range exists');
  return source.slice(start,end).trim();
}
const uiText=base.match(/^const uiText=.*;$/m)?.[0];
assert.ok(uiText,'The Articles renderer uses the shared page-language helper.');
const card=section(base,'function articleCard(a){','\nfunction galleryCard(', 'articleCard');
const articles=section(base,'articles=function(){','\n\nadmin=function(', 'Articles page renderer');

const article={
  id:'article-1',status:'published',featured:true,author_id:'student-1',
  title_en:'Adolescence & Belonging',title_ar:'',
  excerpt_en:'How can adolescents overcome the dilemma of belonging?',excerpt_ar:'',
  content_en:'Student-authored English body.',content_ar:'',
  author:{full_name:'Eyad Ahmed',grade:'Grade 11',branch:'El-Sadat'},
  published_at:'2026-10-06T12:00:00Z',created_at:'2026-10-06T12:00:00Z'
};
const state={
  lang:'ar',articleLanguage:'ar',articleFilter:'All',articleLanguageFilter:'All',
  articleAuthor:'',articleSearch:'',query:'',articles:[article],isAdmin:false
};
const context={
  state,window:{},authUser:{email:'mreyadishere@gmail.com',id:'student-1'},
  pageTitle:function(title,subtitle,action){
    return '<header class="page-title"><h1>'+title+'</h1><p>'+subtitle+'</p>'+(action||'')+'</header>';
  },
  normalizeArticleSearch:value=>String(value||'').toLocaleLowerCase(),
  isMine:item=>item.author_id==='student-1',
  authorName:person=>person?.full_name||'NEIS Student',
  authorMeta:person=>[person?.grade,person?.branch].filter(Boolean).join(' · ')||'NEIS Circle',
  initials:name=>String(name||'').split(/\s+/).map(x=>x[0]).join('').slice(0,2),
  avatar:person=>'<span class="avatar">'+(person.initials||'')+'</span>',
  formatDate:()=> '٦ أكتوبر ٢٠٢٦',
  mediaCardPlaceholder:()=> 'linear-gradient(145deg,#006f5b,#7056d8)',
  esc:value=>String(value??''),
  document:{querySelectorAll:()=>[]},
  home:()=>'<section class="home"></section>',
  bindDynamic:()=>{},nav:()=>{},console
};
vm.createContext(context);
vm.runInContext(formatter,context);
vm.runInContext(uiText+'\n'+card+'\n'+articles+'\nthis.__articleCard=articleCard;this.__articles=articles;',context);

let html=context.__articles();
assert.match(html,/مجلة الطلاب/,'Student Journal heading is Arabic in Arabic mode');
assert.match(html,/أفكار معمّقة وأدلة وتجارب ووجهات نظر يشاركها الطلاب/,'Student Journal subtitle is Arabic');
assert.match(html,/\+ اكتب مقالًا/,'Write Article action is Arabic');
assert.match(html,/ابحث في المقالات/,'Search articles placeholder is Arabic');
assert.match(html,/الإنجليزية/,'English language label is localized');
assert.match(html,/العربية/,'Arabic language label remains Arabic');
assert.doesNotMatch(html,/Student journal|Long-form ideas|Write article|Search articles…/,'No English Student Journal interface labels remain');

let cardHtml=context.__articleCard(article);
assert.match(cardHtml,/class="post-kind">مقال</,'Article badge uses the Arabic label');
assert.match(cardHtml,/تانية ثانوي · السادات/,'Grade and branch metadata use Arabic display labels');
assert.match(cardHtml,/اقرأ المقال/,'Read article action is Arabic');
assert.match(cardHtml,/تعديل/,'Edit action is Arabic');
assert.match(cardHtml,/Adolescence &amp; Belonging|Adolescence & Belonging/,'Student-authored article title is preserved');
assert.match(cardHtml,/Eyad Ahmed/,'Student name is preserved');
assert.match(cardHtml,/How can adolescents overcome the dilemma of belonging/,'Student-authored excerpt is not machine-translated');

vm.runInNewContext(featured,context);
html=context.__articles();
assert.match(html,/كل المقالات/,'All Articles filter is Arabic');
assert.match(html,/أفضل المقالات/,'Best Articles filter is Arabic');
assert.match(html,/data-article-language-filter="All">الكل/,'All-language filter is Arabic');
assert.match(html,/data-article-language-filter="en">الإنجليزية/,'English-language filter is Arabic');
cardHtml=context.__articleCard(article);
assert.match(cardHtml,/إزالة من أفضل المقالات/,'Admin feature-star accessible label is Arabic');

state.lang='en';
state.articleLanguage='en';
html=context.__articles();
assert.match(html,/Student journal/,'English mode restores the original page title');
assert.match(html,/Long-form ideas, guides, experiences and student perspectives/,'English mode restores the subtitle');
assert.match(html,/\+ Write article/,'English mode restores the action');
assert.match(html,/Search articles…/,'English mode restores the search placeholder');
assert.match(html,/All Articles/,'English mode restores the All Articles filter');
assert.match(html,/Best Articles/,'English mode restores the Best Articles filter');
cardHtml=context.__articleCard(article);
assert.match(cardHtml,/Article/,'English mode restores the Article badge');
assert.match(cardHtml,/Read article/,'English mode restores Read article');
assert.match(cardHtml,/Remove from Best Articles/,'English mode restores the feature-star title');

console.log('ARTICLES_UI_ARABIC_AND_ENGLISH=PASS');
console.log('STUDENT_AUTHORED_ARTICLE_CONTENT_PRESERVED=PASS');
