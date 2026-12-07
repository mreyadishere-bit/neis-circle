/* NEIS Circle context-aware AI localization: interface labels only. */
(function(){
'use strict';
if(window.__NEIS_LANGUAGE_AI_V2)return;window.__NEIS_LANGUAGE_AI_V2=true;
const ENDPOINT=String(window.NEIS_CONFIG?.supabaseUrl||'https://supabase.neiscircle.site').replace(/\/$/,'')+'/functions/v1/ui-translation';
const CACHE_KEY='neis-ai-ui-localization-v2',BATCH=35,LIMIT=1800;
const UI='button,option,label.field,nav,.badge,.badge-admin,.role-pill,.filter-chip,.post-kind,.reply-body,.article-comment-body,.page-title,.modal-head,.tabs,.empty,.account-row,.status-pill,.kicker,.post-actions,.thread-head,.chat-form,.module-meta,th,.admin-section-title,.section-heading,.side-card,.composer-bar,.search-page-tools,.article-meta,.gallery-tools,.modal-actions,.field,.admin-hero,.stat-grid,.stat,.settings-section,.error-state,.article-comments-head,[role="button"]';
const STATIC_AR=Object.freeze({
 'Student journal':'مجلة الطلاب',
 'Articles by this writer':'مقالات هذا الكاتب',
 'Long-form ideas, guides, experiences and student perspectives.':'أفكار معمّقة وأدلة وتجارب ووجهات نظر يشاركها الطلاب.',
 'Write article':'اكتب مقالًا',
 '+ Write article':'+ اكتب مقالًا',
 'Search articles…':'ابحث في المقالات…',
 'Search articles...':'ابحث في المقالات…',
 'All Articles':'كل المقالات',
 'Best Articles':'أفضل المقالات',
 '★ Best Articles':'★ أفضل المقالات',
 'All':'الكل',
 'English':'الإنجليزية',
 'Article':'مقال',
 'ARTICLE':'مقال',
 'Draft':'مسودة',
 'Read article':'اقرأ المقال',
 'Edit':'تعديل',
 'Delete':'حذف',
 'All writers ×':'كل الكتّاب ×',
 'No articles match':'لا توجد مقالات تطابق بحثك',
 'No articles yet':'لا توجد مقالات بعد',
 'Try another title, writer, or phrase.':'جرّب عنوانًا أو اسم كاتب أو عبارة أخرى.',
 'Publish the first complete student article.':'انشر أول مقال طلابي متكامل.',
 'Discover people':'اكتشف الطلاب',
 'Find students by grade, branch, interests and skills.':'ابحث عن الطلاب حسب الصف والفرع والاهتمامات والمهارات.',
 'Follow student':'تابع الطالب',
 'Following ✓':'تتابع ✓',
 'Community gallery':'معرض المجتمع',
 'Projects, events, art and memorable moments—shared by students.':'مشروعات وفعاليات وفنون ولحظات مميزة يشاركها الطلاب.',
 '+ Add to gallery':'+ أضف إلى المعرض',
 'The gallery is ready for its first story':'المعرض جاهز لاستقبال أول مشاركة',
 'Upload a meaningful photo with context—not just another image.':'ارفع صورة لها معنى مع توضيح سياقها، وليس مجرد صورة أخرى.',
 'Featured':'مميّز',
 'Mine':'مشاركاتي',
 'Editorial':'محتوى تحريري',
 'Latest articles':'أحدث المقالات',
 'View all':'عرض الكل',
 'Creative spaces':'مساحات إبداعية',
 'Private workspace':'مساحة خاصة',
 'This area is available only to the platform administrator.':'هذه المساحة متاحة لمسؤول المنصة فقط.',
 'Moderation queue':'قائمة المراجعة',
 'Only you can see and approve pending gallery submissions.':'يمكنك وحدك رؤية مشاركات المعرض المعلّقة والموافقة عليها.',
 'Queue cleared':'لا توجد مشاركات معلّقة',
 'No gallery submissions are waiting.':'لا توجد مشاركات في انتظار المراجعة.',
 'Members & branches':'الأعضاء والفروع',
 'Draft articles':'مسودات المقالات',
 'Admin only':'للإدارة فقط',
 'Your private control room.':'مساحة الإدارة الخاصة بك.',
 'Moderate submissions, manage editorial quality and keep technical settings away from student accounts.':'راجع المشاركات، وأدر جودة المحتوى، وأبقِ الإعدادات التقنية بعيدة عن حسابات الطلاب.',
 'Write in English, Arabic, or both. Preview before publishing.':'اكتب بالإنجليزية أو العربية أو باللغتين. عاين المقال قبل نشره.',
 'English title':'العنوان بالإنجليزية',
 'English excerpt':'الملخص بالإنجليزية',
 'Cover image':'صورة الغلاف',
 'English editor':'المحرر الإنجليزي',
 'Arabic editor':'المحرر العربي',
 'Preview':'معاينة',
 'Save draft':'حفظ كمسودة',
 'Publish article':'نشر المقال',
 'Submit to gallery':'إرسال إلى المعرض',
 'Cancel':'إلغاء',
 'Close':'إغلاق',
 'Search':'بحث',
 'Settings':'الإعدادات',
 'Appearance':'المظهر',
 'Language':'اللغة',
 'Notifications':'الإشعارات',
 'Sign out':'تسجيل الخروج',
 'More':'المزيد',
 'Home':'الرئيسية',
 'Discover':'اكتشف',
 'Circles':'المجتمعات',
 'Messages':'الرسائل',
 'Saved':'المحفوظات',
 'Opportunities':'الفرص',
 'Gallery':'المعرض',
 'Articles':'المقالات',
 'Study':'الدراسة',
 'Timetable':'الجدول',
 'Good evening':'مساء الخير',
 'Explore gallery':'استكشف المعرض',
 'Read articles':'اقرأ المقالات',
 'students in the network':'الطلاب في المجتمع',
 'Your identity':'هويتك',
 'Choose your branch':'اختر فرعك',
 'No conversations yet':'لا توجد محادثات بعد',
 'Start the first useful one.':'ابدأ أول نقاش مفيد.',
 'Admin workspace':'مساحة الإدارة',
 'Platform controls':'إعدادات المنصة',
 'Moderation and publishing':'الإشراف والنشر',
 'Open':'فتح',
 'Helpful':'مفيد',
 'Replies':'الردود',
 'Save':'حفظ',
 'Share':'مشاركة',
 'Follow':'متابعة',
 'Following':'تتابع',
 'Approve':'موافقة',
 'Feature':'تمييز',
 'Unfeature':'إلغاء التمييز',
 'Student':'طالب',
 'Name':'الاسم',
 'Username':'اسم المستخدم',
 'Grade':'الصف الدراسي',
 'Branch':'الفرع',
 'Campus':'الحرم',
 'Bio':'نبذة',
 'Interests':'الاهتمامات',
 'Save profile':'حفظ الملف الشخصي',
 'Profile updated':'تم تحديث الملف الشخصي',
 'Account':'الحساب',
 'Light':'فاتح',
 'Dark':'داكن',
 'Create':'إنشاء',
 'Share with NEIS Circle':'شارك في NEIS Circle',
 'A strong post combines a clear idea, useful context and an optional visual.':'المنشور الجيد يجمع فكرة واضحة وسياقًا مفيدًا وصورة اختيارية.',
 'Type':'النوع',
 'Circle':'المجتمع',
 'Title':'العنوان',
 'Details':'التفاصيل',
 'Tags':'الوسوم',
 'Images (up to 8)':'الصور (حتى 8)',
 'Choose up to eight images.':'يمكنك اختيار ما يصل إلى ثماني صور.',
 'Image display':'طريقة عرض الصورة',
 'Fit':'ملاءمة',
 'Show the whole image.':'إظهار الصورة كاملة.',
 'Fill':'ملء الإطار',
 'Fill the frame; edges may crop.':'ملء الإطار مع احتمال اقتصاص الأطراف.',
 'Optional link button':'زر رابط اختياري',
 'Add one short button that opens a secure HTTPS link.':'أضف زرًا قصيرًا يفتح رابط HTTPS آمنًا.',
 'Button name':'اسم الزر',
 'HTTPS link':'رابط HTTPS',
 'Video link — YouTube or Google Drive (optional)':'رابط فيديو — يوتيوب أو جوجل درايف (اختياري)',
 'Google Drive videos must be shared as “Anyone with the link”.':'يجب ضبط مشاركة فيديوهات Google Drive على «أي شخص لديه الرابط».',
 'Publish post':'نشر المنشور',
 'Published successfully':'تم النشر بنجاح',
 'Your profile':'ملفك الشخصي',
 'Administrator':'مسؤول',
 'Your grade and branch appear beside your name across the platform.':'سيظهر صفك وفرعك بجانب اسمك في أنحاء المنصة.',
 'Student':'طالب',
 'Save profile':'حفظ الملف الشخصي',
 'Your profile is up to date.':'تم تحديث ملفك الشخصي.',
 'Settings':'الإعدادات',
 'Account, appearance, language and privacy.':'الحساب والمظهر واللغة والخصوصية.',
 'Appearance':'المظهر',
 'Language':'اللغة',
 'Sign out of this account':'تسجيل الخروج من هذا الحساب',
 'Add to gallery':'أضف إلى المعرض',
 'Share a visual story':'شارك صورة لها حكاية',
 'Use a clear image and explain why the moment matters.':'استخدم صورة واضحة واشرح أهمية هذه اللحظة.',
 'Image':'الصورة',
 'English caption':'الوصف بالإنجليزية',
 'Tags':'الوسوم',
 'Submit to gallery':'إرسال إلى المعرض',
 'Submitted for admin approval':'تم الإرسال لمراجعة الإدارة',
 'Published to gallery':'تم النشر في المعرض',
 'All':'الكل',
 'Featured':'مميّز',
 'Mine':'مشاركاتي',
 'Profile':'الملف الشخصي',
 'Opportunities':'الفرص',
 'Study timetable':'الجدول الدراسي',
 'Games':'الألعاب',
 'Add gallery item':'أضف عنصرًا للمعرض',
 'Profiles':'الملفات الشخصية',
 'Posts':'المنشورات',
 'Pending gallery':'مشاركات المعرض المعلّقة',
 'Technical settings':'الإعدادات التقنية',
 'Search people, posts, circles…':'ابحث عن الأشخاص والمنشورات والمجتمعات…',
 'Search people, posts, articles, opportunities and Circles.':'ابحث عن الأشخاص والمنشورات والمقالات والفرص والمجتمعات.',
 'Clear search':'مسح البحث',
 'People':'الأشخاص',
 'No results':'لا توجد نتائج',
 'Try a different phrase or spelling.':'جرّب عبارة أو كتابة مختلفة.',
 'No notifications':'لا توجد إشعارات',
 'Your notifications will appear here.':'ستظهر إشعاراتك هنا.',
 'Replies, messages, follows and Circle activity.':'الردود والرسائل والمتابعات ونشاط المجتمعات.',
 'Mark all read':'تحديد الكل كمقروء',
 'No suggestions':'لا توجد اقتراحات',
 'Searching…':'جارٍ البحث…',
 'Search could not load.':'تعذر تحميل البحث.',
 'Check your connection, then try again.':'تحقق من الاتصال ثم حاول مرة أخرى.',
 'Try again':'إعادة المحاولة',
 'Now':'الآن',
 'Add gallery item':'أضف عنصرًا للمعرض',
 'Student workspace':'مساحة الطالب',
 'Posts from your network':'منشورات مجتمعك',
 'Your saved items':'عناصرك المحفوظة',
 'Saved items':'العناصر المحفوظة',
 'My connections':'اتصالاتي',
 'People you follow':'الطلاب الذين تتابعهم',
 'Upcoming opportunities':'الفرص القادمة',
 'Study timetable':'الجدول الدراسي',
 'Your timetable':'جدولك الدراسي',
 'My profile':'ملفي الشخصي',
 'Edit profile':'تعديل الملف الشخصي',
 'Profile details':'بيانات الملف الشخصي',
 'Privacy':'الخصوصية',
 'Help':'المساعدة',
 'Support':'الدعم',
 'About':'عن المنصة',
 'Administrator':'مسؤول',
 'Access':'الصلاحية',
 'Action':'الإجراء',
 'Caption':'الوصف',
 'Preview':'معاينة',
 'Admin':'الإدارة'
});
function staticTranslation(value,target){
 if(target!=='ar')return null;
 const raw=String(value||''),trimmed=raw.trim().replace(/\s+/g,' ');
 const translated=STATIC_AR[trimmed];
 if(!translated)return null;
 const leading=(raw.match(/^\s*/)||[''])[0],trailing=(raw.match(/\s*$/)||[''])[0];
 return leading+translated+trailing;
}
const PROTECTED='[data-user-content],.username-isolate,.reply-body,.article-comment-body,.article-comment-identity > b,.multi-school-profile-meta,.institution-name,.account-row > div:first-child,.account-row > div:first-child *,.post h3,.post > p,.post-person,.message-text,.chat-message,.bubble,.reader-body,.article-reader-body,.rich-editor,.gallery-copy h3,.gallery-copy > p,.article-copy h3,.article-copy > p,.thread-list .thread,.chat-head,.person > div,.person > div *,.person-card-copy h3,.person-card-copy .person-handle,.person-interests,.suggested-person-copy b,.profile-hero h1,.profile-bio,.user-bio,.member-row,.profile-name,.user-name,.author-copy,.author-link,.article-share-person,.neis-connect,.ttai-bubble,.neis-chat-game-card,[contenteditable="true"],textarea,script,style,noscript';
const nodes=new WeakMap(),attrs=new WeakMap(),queue=[],queued=new Set(),failed=new Map();
let cache={};try{cache=JSON.parse(localStorage.getItem(CACHE_KEY)||'{}')}catch(_){}
let timer=0,busy=false;
const lang=()=>typeof state!=='undefined'&&state.lang==='ar'?'ar':'en';
const needsTranslation=(s,target)=>{
 const value=String(s||'');
 return target==='ar'?/[A-Za-z]{2,}/.test(value):/[\u0600-\u06ff]{2,}/.test(value);
};
const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return(h>>>0).toString(36)};
const key=x=>hash(['2',x.from,x.to,x.context,x.text].join('\u241f'));
const UI_ENUM='.badge,.badge-admin,.role-pill,.filter-chip,.post-kind,.status-pill';
const excluded=el=>!!el?.closest?.(PROTECTED)&&!el?.closest?.(UI_ENUM);
function boxFor(el){let n=el;while(n&&n!==document.body){if(n.matches?.(UI))return n;n=n.parentElement}return null}
function context(el,kind){
 const b=boxFor(el)||el,t=String(b.tagName||'').toLowerCase();
 const role=kind==='placeholder'?'input placeholder':kind==='attribute'?'accessible label':t==='option'?'select option':t==='label'?'form field label':t==='button'?'button':t==='th'?'table heading':t==='nav'?'navigation label':b.classList?.contains('page-title')?'page title':b.classList?.contains('modal-head')?'dialog title':b.classList?.contains('tabs')?'tab or filter':'interface text';
 const action=b.getAttribute?.('data-action')||b.getAttribute?.('data-nav')||'';
 const classes=String(b.className||'').split(/\s+/).filter(x=>/^[a-z0-9_-]{1,36}$/i.test(x)).slice(0,3).join(' ');
 const option=el.closest?.('option')||(b.matches?.('option')?b:null),select=option?.closest('select');
 const selectorId=String(select?.dataset?.multiSchoolChoice||select?.id||'');
 let entityContext='';
 if(/school/i.test(selectorId))entityContext='; user-entered school or university proper name; preserve the exact original text; do not translate or transliterate institution names';
 else if(/branch/i.test(selectorId))entityContext='; school branch or university campus option; use its established Arabic place name when known, otherwise render the place name naturally in Arabic';
 else if(/grade/i.test(selectorId))entityContext='; academic grade or university status option; use standard Arabic education terminology';
 return ('NEIS Circle student community app; screen '+(typeof state!=='undefined'?state.view:'app')+'; '+role+(action?'; action '+action:'')+(classes?'; component '+classes:'')+entityContext).slice(0,220)
}
function saveCache(){const rows=Object.entries(cache);if(rows.length>LIMIT)cache=Object.fromEntries(rows.slice(-LIMIT));try{localStorage.setItem(CACHE_KEY,JSON.stringify(cache))}catch(_){}}
function add(r,apply){
 const item={from:r.from,to:r.to,context:r.context,text:String(r.source).trim()};
 if(!item.text||item.text.length>220||!/[A-Za-z\u0600-\u06ff]/.test(item.text)||item.from===item.to)return;
 const id=key(item);if(cache[id]){apply(cache[id]);return}if((failed.get(id)||0)>Date.now())return;
 const unique=id+'|'+item.to;if(queued.has(unique))return;
 queued.add(unique);queue.push({id,unique,item,apply});if(!timer)timer=setTimeout(flush,80);
}
function setNode(n,v,r){r.last=v;r.applied=true;if(n.nodeValue!==v)n.nodeValue=v}
function textNode(n){
 const el=n.parentElement,raw=n.nodeValue||'';
 if(!el||excluded(el)||!boxFor(el)||!raw.trim()||raw.trim().length<2||!/[A-Za-z\u0600-\u06ff]/.test(raw))return;
 let r=nodes.get(n);
 if(r&&raw===r.last){if(r.to===lang()&&r.applied)return}
 else{r={source:raw,last:raw,to:'',applied:false};nodes.set(n,r)}
 r.to=lang();r.applied=false;
 const local=staticTranslation(r.source,r.to);
 if(local!==null){setNode(n,local,r);return}
 // Mixed-script labels are localized as a whole in either direction.
 if(!needsTranslation(r.source,r.to)){setNode(n,r.source,r);return}
 add({...r,from:r.to==='ar'?'en':'ar',context:context(el,'text')},v=>setNode(n,v,r));
}
function attr(el,name,kind){
 if(!el||excluded(el))return;const raw=el.getAttribute(name);
 if(raw==null||!raw.trim()||raw.length>220||!/[A-Za-z\u0600-\u06ff]/.test(raw))return;
 let map=attrs.get(el);if(!map){map=new Map();attrs.set(el,map)}
 let r=map.get(name);
 if(r&&raw===r.last){if(r.to===lang()&&r.applied)return}
 else{r={source:raw,last:raw,to:'',applied:false};map.set(name,r)}
 r.to=lang();r.applied=false;
 const local=staticTranslation(r.source,r.to);
 if(local!==null){r.last=local;r.applied=true;if(el.getAttribute(name)!==local)el.setAttribute(name,local);return}
 if(!needsTranslation(r.source,r.to)){r.last=r.source;r.applied=true;if(raw!==r.source)el.setAttribute(name,r.source);return}
 add({...r,from:r.to==='ar'?'en':'ar',context:context(el,kind)},v=>{if(el.isConnected&&el.getAttribute(name)===r.last){r.last=v;r.applied=true;el.setAttribute(name,v)}})
}
function element(el){
 if(!(el instanceof Element))return;
 if(el.matches('.post h3,.post > p,.message-text,.reply-body,.article-comment-body,.bubble,.reader-body,.article-reader-body,.gallery-copy h3,.gallery-copy > p,.article-copy h3,.article-copy > p,.profile-bio,.user-bio'))el.setAttribute('dir','auto');
 if(!excluded(el)&&el.matches('input,textarea,[contenteditable="true"]')){
  const t=(el.getAttribute('type')||'text').toLowerCase();
  if(!['email','url','tel','password','number','date','datetime-local','time','checkbox','radio'].includes(t))el.setAttribute('dir','auto');
 }
 for(const a of ['placeholder','title','aria-label'])attr(el,a,a==='placeholder'?'placeholder':'attribute');
}
function scan(root=document.body){
 if(!root)return;if(root.nodeType===Node.TEXT_NODE){textNode(root);return}
 const start=root instanceof Element?root:document.body;if(start instanceof Element)element(start);
 if(!start.querySelectorAll)return;
 start.querySelectorAll('[placeholder],[title],[aria-label],input,textarea,[contenteditable="true"]').forEach(element);
 const boxes=[];if(start.matches?.(UI))boxes.push(start);start.querySelectorAll(UI).forEach(x=>boxes.push(x));
 for(const b of new Set(boxes)){element(b);if(excluded(b))continue;const w=document.createTreeWalker(b,NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode()))textNode(n)}
}
async function accessToken(){if(typeof sb==='undefined'||!sb?.auth?.getSession)return '';const r=await sb.auth.getSession();return r?.data?.session?.access_token||''}
async function flush(){
 clearTimeout(timer);timer=0;if(busy||!queue.length)return;busy=true;
 // A single API request has one target language. Rapid AR/EN switches can
 // otherwise leave both directions in the queue and poison the wrong cache.
 const target=queue[0].item.to,batch=[];
 for(let i=0;i<queue.length&&batch.length<BATCH;){
  if(queue[i].item.to===target)batch.push(queue.splice(i,1)[0]);
  else i++;
 }
 const token=await accessToken().catch(()=> '');
 if(!token){for(const x of batch){queued.delete(x.unique);failed.set(x.id,Date.now()+30000)}busy=false;if(queue.length)timer=setTimeout(flush,150);return}
 try{
  const response=await fetch(ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token,'apikey':String(window.NEIS_CONFIG?.supabaseAnonKey||'')},
   body:JSON.stringify({target,items:batch.map((x,i)=>({id:String(i),from:x.item.from,text:x.item.text,context:x.item.context}))}),
   signal:AbortSignal.timeout?AbortSignal.timeout(15000):undefined});
  if(!response.ok)throw new Error('AI_'+response.status);
  const data=await response.json(),rows=Array.isArray(data.translations)?data.translations:[];
  const byId=new Map(rows.filter(x=>x&&typeof x.id==='string'&&typeof x.text==='string').map(x=>[x.id,x.text]));
  for(let i=0;i<batch.length;i++){const x=batch[i],v=byId.get(String(i));queued.delete(x.unique);
   if(!v||v.length>360){failed.set(x.id,Date.now()+60000);continue}cache[x.id]=v;if(lang()===x.item.to)x.apply(v)}
  saveCache();
 }catch(_){for(const x of batch){queued.delete(x.unique);failed.set(x.id,Date.now()+45000)}
  console.warn('[NEIS AI localization] Original interface labels preserved while translation is unavailable.');
 }finally{busy=false;if(queue.length)timer=setTimeout(flush,80)}
}
function sync(){const l=lang();document.documentElement.lang=l;document.documentElement.dir=l==='ar'?'rtl':'ltr';document.body?.classList.toggle('rtl',l==='ar');scan()}
function wrap(name){const old=window[name];if(typeof old!=='function'||old.__neisAiLocalization)return;const fn=function(...args){const out=old.apply(this,args);queueMicrotask(sync);return out};fn.__neisAiLocalization=true;window[name]=fn}
wrap('render');wrap('applyPrefs');sync();
const observer=new MutationObserver(records=>{for(const r of records){if(r.type==='characterData')textNode(r.target);else if(r.type==='attributes')element(r.target);else r.addedNodes.forEach(scan)}});
if(document.body)observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['placeholder','title','aria-label']});
window.NEISLanguageAI={apply:sync,get language(){return lang()},clearCache(){cache={};try{localStorage.removeItem(CACHE_KEY)}catch(_){}},get cachedEntries(){return Object.keys(cache).length}};
})();
