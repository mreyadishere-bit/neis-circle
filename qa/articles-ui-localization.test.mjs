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
const postCard=section(base,'postCard=function(p){','\n\nfunction articleCard(', 'postCard');
const card=section(base,'function articleCard(a){','\nfunction galleryCard(', 'articleCard');
const galleryCard=section(base,'function galleryCard(g){','\n\nhome=function(){','galleryCard');
const home=section(base,'home=function(){','\n\ndiscover=function(){','Home renderer');
const discover=section(base,'discover=function(){','\n\ngallery=function(){','Discover renderer');
const gallery=section(base,'gallery=function(){','\narticles=function(){','Gallery renderer');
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
  articleAuthor:'',articleSearch:'',query:'',articles:[article],isAdmin:false,
  profile:{name:'Eyad Ahmed',grade:'Grade 11',branch:'El-Sadat'},posts:[],members:[{id:'student-2',full_name:'Another Student',avatar_url:'',grade:'Grade 11',branch:'El-Sadat',interests:['Robotics','AI']}],gallery:[],liked:[],saved:[],following:[],filter:'For you',galleryFilter:'All'
};
const context={
  state,window:{},authUser:{email:'mreyadishere@gmail.com',id:'student-1'},
  L:{ar:{hero:'مكان يجمع الطلاب',sub:'شارك وتعلّم',compose:'اكتب منشورًا',forYou:'لك',latest:'الأحدث',questions:'الأسئلة',resources:'المصادر',people:'طلاب قد يهمك متابعتهم'},en:{hero:'A place for students',sub:'Share and learn',compose:'Write a post',forYou:'For you',latest:'Latest',questions:'Questions',resources:'Resources',people:'People you may know'}},
  seed:{people:[]},NEIS_GALLERY_SEED:[],setupBanner:()=>'',icon:name=>'<i>'+name+'</i>',
  pageTitle:function(title,subtitle,action){
    return '<header class="page-title"><h1>'+title+'</h1><p>'+subtitle+'</p>'+(action||'')+'</header>';
  },
  normalizeArticleSearch:value=>String(value||'').toLocaleLowerCase(),
  isMine:item=>item.author_id==='student-1',
  authorName:person=>person?.full_name||'NEIS Student',
  authorMeta:person=>[person?.grade,person?.branch].filter(Boolean).join(' · ')||'NEIS Circle',
  displayGrade:value=>context.window.NEISI18N.formatGrade(value,state.lang),
  displayBranch:value=>context.window.NEISI18N.formatBranch(value,state.lang),
  displayIdentityMeta:value=>context.window.NEISI18N.formatIdentityMeta(value,state.lang),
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
vm.runInContext(uiText+'\n'+postCard+'\n'+card+'\n'+galleryCard+'\n'+home+'\n'+discover+'\n'+gallery+'\n'+articles+'\nthis.__postCard=postCard;this.__articleCard=articleCard;this.__galleryCard=galleryCard;this.__home=home;this.__discover=discover;this.__gallery=gallery;this.__articles=articles;',context);

const homeHtml=context.__home();
assert.match(homeHtml,/استكشف المعرض/,'Home hero gallery action is Arabic');
assert.match(homeHtml,/اقرأ المقالات/,'Home hero articles action is Arabic');
assert.match(homeHtml,/طالب في المجتمع/,'Home network counter label is Arabic');
assert.match(homeHtml,/هويتك/,'Home identity label is Arabic');
assert.match(homeHtml,/تانية ثانوي/,'Home grade display is Arabic');
assert.match(homeHtml,/السادات/,'Home branch display is Arabic');
assert.match(homeHtml,/مساحات إبداعية/,'Home creative spaces section is Arabic');
assert.match(homeHtml,/معرض المجتمع/,'Home gallery link is Arabic');
assert.match(homeHtml,/مجلة الطلاب/,'Home journal link is Arabic');
const discoverHtml=context.__discover();
assert.match(discoverHtml,/اكتشف الطلاب/,'Discover heading is Arabic');
assert.match(discoverHtml,/ابحث عن الطلاب حسب الصف والفرع والاهتمامات والمهارات/,'Discover subtitle is Arabic');
assert.match(discoverHtml,/تانية ثانوي/,'Discover student grade is Arabic');
assert.match(discoverHtml,/السادات/,'Discover student branch is Arabic');
const galleryHtml=context.__gallery();
assert.match(galleryHtml,/معرض المجتمع/,'Gallery heading is Arabic');
assert.match(galleryHtml,/مشروعات وفعاليات وفنون ولحظات مميزة يشاركها الطلاب/,'Gallery subtitle is Arabic');
assert.match(galleryHtml,/\+ أضف إلى المعرض/,'Gallery action is Arabic');
assert.match(galleryHtml,/الكل/,'Gallery All filter is Arabic');
assert.match(galleryHtml,/مميّز/,'Gallery Featured filter is Arabic');
assert.match(galleryHtml,/مشاركاتي/,'Gallery Mine filter is Arabic');
const corePost=context.__postCard({id:'post-1',user:'Student Author',meta:'Grade 11 · El-Sadat',time:'Now',kind:'Discussion',title:'Student-authored post title',body:'Student-authored post body.',tags:['Robotics'],likes:1,comments:0});
assert.match(corePost,/تانية ثانوي · السادات/,'Home post grade and branch metadata are Arabic');
assert.match(corePost,/نقاش/,'Home post kind uses the Arabic display label');
assert.match(corePost,/مفيد/,'Home post Helpful action is Arabic');
assert.match(corePost,/الردود/,'Home post Replies action is Arabic');
assert.match(corePost,/حفظ/,'Home post Save action is Arabic');
assert.match(corePost,/مشاركة/,'Home post Share action is Arabic');
assert.match(corePost,/Student-authored post title/,'Student post title remains untouched');
assert.match(corePost,/Student-authored post body/,'Student post body remains untouched');
state.isAdmin=true;
const galleryCardHtml=context.__galleryCard({id:'gallery-1',image_url:'/photo.webp',caption_en:'Student-written caption',caption_ar:'',author:{full_name:'Student Author',grade:'Grade 11',branch:'El-Sadat'},tags:[],approved:false,featured:false});
assert.match(galleryCardHtml,/موافقة/,'Gallery moderation action is Arabic');
assert.match(galleryCardHtml,/تمييز/,'Gallery feature action is Arabic');
assert.match(galleryCardHtml,/Student-written caption/,'Student gallery caption is preserved');
assert.match(galleryCardHtml,/Student Author/,'Student gallery author name is preserved');
assert.match(galleryCardHtml,/تانية ثانوي · السادات/,'Gallery author grade and branch display are Arabic');
state.isAdmin=false;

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

state.isAdmin=true;
vm.runInNewContext(featured,context);
// The feature module wraps the global articleCard; refresh the captured test reference.
context.__articleCard=context.articleCard;
context.__articles=context.articles;
html=context.__articles();
assert.match(html,/data-article-language-filter="ar">العربية/,'Arabic language tab is rendered in Arabic');
assert.match(html,/data-article-language-filter="en">الإنجليزية/,'English language tab is rendered in Arabic');
assert.match(html,/أفضل المقالات/,'Featured-article controls retain their Arabic accessible label');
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
