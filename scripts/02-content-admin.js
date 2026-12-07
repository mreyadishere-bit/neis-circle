/* NEIS Circle v3 — roles, gallery, bilingual publishing and admin workspace. */
const NEIS_ADMIN_ID="25b556a3-ec6f-49e7-ac6c-1b09720e3bfd";
const uiText=(en,ar)=>state.lang==='ar'?ar:en;
const displayGrade=value=>state.lang==='ar'&&/^student$/i.test(String(value||''))?'طالب':window.NEISI18N?.formatGrade(value,state.lang)||value||'';
const displayBranch=value=>state.lang==='ar'&&/^main branch$/i.test(String(value||''))?'الفرع الرئيسي':window.NEISI18N?.formatBranch(value,state.lang)||value||'';
const displayIdentityMeta=value=>state.lang==='ar'?String(window.NEISI18N?.formatIdentityMeta(value,state.lang)||value||'').replace(/\bStudent\b/gi,'طالب').replace(/\bMain Branch\b/gi,'الفرع الرئيسي'):String(value||'');
const NEIS_BASE_BIND=bindDynamic,NEIS_TECH_SETUP=setup;
const NEIS_ARTICLE_SEED=[];
const NEIS_GALLERY_SEED=[];

Object.assign(state,{articles:[],gallery:[],members:[],isAdmin:false,articleAuthor:"",articleSearch:"",articleLanguage:state.lang,activeArticle:null,galleryFilter:"All",platformReady:false});
state.profile.branch=state.profile.branch||"";state.profile.role=state.profile.role||"student";
const initials=n=>(n||"Student").split(/\s+/).map(x=>x[0]).join("").slice(0,2).toUpperCase();
const normalizeArticleSearch=value=>String(value||'').toLocaleLowerCase(state.lang==='ar'?'ar':'en').normalize('NFKD').replace(/[\u0640\u064b-\u065f\u0670]/g,'').trim();
const formatDate=d=>new Intl.DateTimeFormat(state.lang==="ar"?"ar-EG":"en-GB",{day:"numeric",month:"short",year:"numeric"}).format(new Date(d||Date.now()));
function safeRich(html){const t=document.createElement("template");t.innerHTML=String(html||"");const allowed=new Set(["P","BR","STRONG","B","EM","I","U","S","H2","H3","H4","UL","OL","LI","BLOCKQUOTE","A","DIV","SPAN"]);[...t.content.querySelectorAll("*")].forEach(el=>{if(!allowed.has(el.tagName)){el.replaceWith(...el.childNodes);return}[...el.attributes].forEach(a=>{if(a.name==="href"&&el.tagName==="A"){if(!/^https?:\/\//i.test(a.value))el.removeAttribute(a.name)}else if(a.name==="dir"&&(a.value==="rtl"||a.value==="ltr")){}else if(a.name==="style"&&/^(text-align:\s*(left|right|center);?)$/i.test(a.value)){}else el.removeAttribute(a.name)})});return t.innerHTML}
function authorName(a){return a?.full_name||a?.name||"NEIS Student"}
function authorMeta(a){return [a?.grade,a?.branch].filter(Boolean).join(" · ")||"NEIS Circle"}
function isMine(item){return !!authUser&&item.author_id===authUser.id}
function mediaCardPlaceholder(title){return `linear-gradient(145deg,#006f5b,#7056d8)`}

postCard=function(p){const liked=state.liked.includes(p.id),saved=state.saved.includes(p.id);const meta=displayIdentityMeta(p.meta);const kind=window.NEISI18N?.formatPostTag(p.kind,state.lang)||p.kind;return `<article class="post" data-post="${p.id}">
  <div class="post-top">${avatar(p)}<div class="post-person"><b>${esc(p.user)}</b><small>${esc(meta)} · ${esc(p.time)}</small></div><span class="post-kind">${esc(kind)}</span></div>
  <h3>${esc(p.title)}</h3><p>${esc(p.body)}</p>${p.image_url?`<img class="upload-preview" style="margin-top:15px" src="${esc(p.image_url)}" alt="${esc(p.title)}">`:""}<div class="tag-row">${(p.tags||[]).map(t=>`<span>#${esc(t)}</span>`).join("")}</div>
  <div class="post-actions"><button class="action ${liked?"active":""}" data-action="like" data-id="${p.id}">${icon("heart")}<span>${uiText("Helpful","مفيد")}</span><b>${p.likes+(liked?1:0)}</b></button><button class="action" data-action="comments" data-id="${p.id}">${icon("chat")}<span>${uiText("Replies","الردود")}</span><b>${p.comments}</b></button><button class="action save ${saved?"active":""}" data-action="save" data-id="${p.id}">${icon("save")}<span>${saved?uiText("Saved","محفوظ"):uiText("Save","حفظ")}</span></button><button class="action" data-action="share" data-id="${p.id}">${icon("share")}<span>${uiText("Share","مشاركة")}</span></button></div>
</article>`};

function articleCard(a){
  const ar=state.articleLanguage==="ar";
  const title=(ar?a.title_ar:a.title_en)||a.title_en||a.title_ar||"Untitled";
  const excerpt=(ar?a.excerpt_ar:a.excerpt_en)||a.excerpt_en||a.excerpt_ar||"";
  const editable=!String(a.id).startsWith('demo-')&&(isMine(a)||state.isAdmin);
  const articleLabel=state.lang==='ar'?(a.status==="published"?"مقال":"مسودة"):(a.status==="published"?"Article":"Draft");
  const authorDetails=displayIdentityMeta(authorMeta(a.author));
  return `<article class="article-card"><div class="article-cover" style="background-image:${a.cover_url?`url('${esc(a.cover_url)}')`:mediaCardPlaceholder(title)}"></div><div class="article-copy"><div class="article-meta"><span class="post-kind">${articleLabel}</span><span>${formatDate(a.published_at||a.created_at)}</span></div><h3 dir="auto">${esc(title)}</h3><p dir="auto">${esc(excerpt)}</p><button class="author-link" data-author="${a.author_id}">${avatar({name:authorName(a.author),initials:initials(authorName(a.author))})}<span class="author-copy"><b>${esc(authorName(a.author))}</b><small>${esc(authorDetails)}</small></span></button><div class="article-actions"><button class="primary" data-read-article="${a.id}">${uiText("Read article","اقرأ المقال")}</button>${editable?`<button class="secondary" data-edit-article="${a.id}">${uiText("Edit","تعديل")}</button>`:""}</div></div></article>`;
}
function galleryCard(g){const cap=(state.lang==="ar"?g.caption_ar:g.caption_en)||g.caption_en||g.caption_ar||"Community moment";return `<article class="gallery-card"><img src="${esc(g.image_url)}" alt="${esc(cap)}" loading="lazy"><div class="gallery-tools">${g.featured?`<span class="status-pill live">${uiText("Featured","مميّز")}</span>`:""}${state.isAdmin&&!g.approved?`<button data-approve-gallery="${g.id}">${uiText("Approve","موافقة")}</button>`:""}${state.isAdmin?`<button data-feature-gallery="${g.id}">${g.featured?uiText("Unfeature","إلغاء التمييز"):uiText("Feature","تمييز")}</button>`:""}</div><div class="gallery-copy"><div class="tag-row">${(g.tags||[]).slice(0,3).map(t=>`<span>#${esc(t)}</span>`).join("")}</div><h3>${esc(cap)}</h3><p>${esc(authorName(g.author))} · ${esc(displayIdentityMeta(authorMeta(g.author)))}</p></div></article>`}

home=function(){let posts=state.posts.filter(p=>!state.query||(`${p.title} ${p.body} ${(p.tags||[]).join(" ")}`).toLowerCase().includes(state.query.toLowerCase()));if(state.filter==="Questions")posts=posts.filter(p=>p.kind==="Question");if(state.filter==="Resources")posts=posts.filter(p=>p.kind==="Resource");const latest=state.articles.filter(a=>a.status==="published").slice(0,2);return `${setupBanner()}<section class="hero"><div class="hero-main"><p class="kicker"><i></i> ${state.lang==="ar"?`مساء الخير، ${esc(state.profile.name)}.`:`Good evening, ${esc(state.profile.name)}.`}</p><h1>${L[state.lang].hero}</h1><p>${L[state.lang].sub}</p><div style="display:flex;gap:8px;margin-top:20px"><button class="primary" data-nav="gallery">${uiText("Explore gallery","استكشف المعرض")}</button><button class="secondary" data-nav="articles">${uiText("Read articles","اقرأ المقالات")}</button></div></div><div class="hero-side"><div class="pulse"><div><strong>${state.members.length}</strong><small>${uiText("students in the network","طالب في المجتمع")}</small></div><span class="pulse-orb"></span></div><div class="profile-meter"><div class="meter-row"><b>${uiText("Your identity","هويتك")}</b><strong>${esc(displayGrade(state.profile.grade||"Student"))}</strong></div><small>${esc(state.profile.branch?displayBranch(state.profile.branch):uiText("Choose your branch","اختر فرعك"))}</small><div class="bar"><i style="width:${state.profile.branch?"100":"55"}%"></i></div></div></div></section>
${latest.length?`<section style="margin-bottom:22px"><div class="page-title" style="margin-bottom:14px"><div><p class="kicker"><i></i>${uiText("Editorial","محتوى تحريري")}</p><h2>${uiText("Latest articles","أحدث المقالات")}</h2></div><button class="secondary" data-nav="articles">${uiText("View all","عرض الكل")}</button></div><div class="article-grid">${latest.map(articleCard).join("")}</div></section>`:""}
<div class="dashboard"><div class="main-column"><div class="composer-bar">${avatar({initials:initials(state.profile.name)})}<button data-action="compose">${L[state.lang].compose}</button><button class="compose" data-action="compose">+</button></div><div class="tabs">${[L[state.lang].forYou,L[state.lang].latest,L[state.lang].questions,L[state.lang].resources].map((x,i)=>`<button class="${state.filter===["For you","Latest","Questions","Resources"][i]?"active":""}" data-filter="${["For you","Latest","Questions","Resources"][i]}">${x}</button>`).join("")}</div><div class="feed">${posts.length?posts.map(postCard).join(""):`<div class="empty"><b>${uiText("No conversations yet","لا توجد محادثات بعد")}</b><span>${uiText("Start the first useful one.","ابدأ أول نقاش مفيد.")}</span></div>`}</div></div>
<aside class="side-column"><section class="side-card"><h3>${state.isAdmin?uiText("Admin workspace","مساحة الإدارة"):L[state.lang].people}</h3>${state.isAdmin?`<div class="account-row"><div><b>${uiText("Platform controls","إعدادات المنصة")}</b><small>${uiText("Moderation and publishing","الإشراف والنشر")}</small></div><button class="primary" data-nav="admin">${uiText("Open","فتح")}</button></div>`:seed.people.slice(0,3).map(p=>`<div class="person">${avatar(p)}<div><b>${p.name}</b><small>${esc(displayGrade(p.grade))} · ${p.interests.split(" · ")[0]}</small></div><button data-follow="${p.name}">${state.following.includes(p.name)?"✓":"+"}</button></div>`).join("")}</section><section class="side-card"><h3>${uiText("Creative spaces","مساحات إبداعية")}</h3><div class="account-menu"><button class="account-row" data-nav="gallery"><span>${uiText("Community gallery","معرض المجتمع")}</span><b>→</b></button><button class="account-row" data-nav="articles"><span>${uiText("Student journal","مجلة الطلاب")}</span><b>→</b></button></div></section></aside></div><p class="home-safety-note">${uiText("Private messages may be reviewed for safety upon request.","قد تخضع الرسائل الخاصة للمراجعة لأسباب تتعلق بالسلامة عند الطلب.")}</p>`};

discover=function(){let q=state.query.toLowerCase();const base=state.members.length?state.members.map(m=>({id:m.id,avatar_url:m.avatar_url||"",name:m.full_name||"Student",initials:initials(m.full_name),grade:m.grade||"Student",branch:m.branch||"NEIS",interests:(m.interests||[]).join(" · ")||"Learning · Community"})):seed.people.map((p,i)=>({...p,branch:i%2?"Sadat Branch":"Main Branch"}));let people=base.filter(p=>!q||(`${p.name} ${p.grade} ${p.branch} ${p.interests}`).toLowerCase().includes(q));return `${setupBanner()}${pageTitle(uiText("Discover people","اكتشف الطلاب"),uiText("Find students by grade, branch, interests and skills.","ابحث عن الطلاب حسب الصف والفرع والاهتمامات والمهارات."))}<div class="grid-3">${people.map(p=>`<article class="module-card">${avatar(p,true)}<h3>${esc(p.name)}</h3><div class="identity-line"><span class="post-kind">${esc(displayGrade(p.grade))}</span><span class="branch-tag">${esc(displayBranch(p.branch))}</span></div><p>${esc(p.interests)}</p><button class="primary" data-follow="${esc(p.name)}">${state.following.includes(p.name)?uiText("Following ✓","تتابع ✓"):uiText("Follow student","تابع الطالب")}</button></article>`).join("")}</div>`};

gallery=function(){let items=(state.gallery.length?state.gallery:NEIS_GALLERY_SEED).filter(g=>g.approved||isMine(g)||state.isAdmin);if(state.galleryFilter==="Featured")items=items.filter(g=>g.featured);if(state.galleryFilter==="Mine")items=items.filter(isMine);return `${pageTitle(uiText("Community gallery","معرض المجتمع"),uiText("Projects, events, art and memorable moments—shared by students.","مشروعات وفعاليات وفنون ولحظات مميزة يشاركها الطلاب."),`<button class="primary" data-action="new-gallery">${uiText("+ Add to gallery","+ أضف إلى المعرض")}</button>`)}<div class="tabs">${["All","Featured","Mine"].map((x,i)=>`<button class="${state.galleryFilter===x?"active":""}" data-gallery-filter="${x}">${[uiText("All","الكل"),uiText("Featured","مميّز"),uiText("Mine","مشاركاتي")][i]}</button>`).join("")}</div><div class="gallery-grid" style="margin-top:18px">${items.length?items.map(galleryCard).join(""):`<div class="empty"><b>${uiText("The gallery is ready for its first story","المعرض جاهز لاستقبال أول مشاركة")}</b><span>${uiText("Upload a meaningful photo with context—not just another image.","ارفع صورة لها معنى مع توضيح سياقها، وليس مجرد صورة أخرى.")}</span></div>`}</div>`}
articles=function(){
  const ar=state.lang==='ar';
  let items=state.articles.filter(a=>a.status==="published"||isMine(a)||state.isAdmin);
  if(state.articleAuthor)items=items.filter(a=>a.author_id===state.articleAuthor);
  const localQuery=normalizeArticleSearch(state.articleSearch);
  if(localQuery)items=items.filter(a=>normalizeArticleSearch(`${a.title_en} ${a.title_ar} ${a.excerpt_en} ${a.excerpt_ar} ${a.content_en||''} ${a.content_ar||''} ${authorName(a.author)}`).includes(localQuery));
  if(state.query){const q=normalizeArticleSearch(state.query);items=items.filter(a=>normalizeArticleSearch(`${a.title_en} ${a.title_ar} ${a.excerpt_en} ${a.excerpt_ar} ${a.content_en||''} ${a.content_ar||''} ${authorName(a.author)}`).includes(q))}
  const title=state.articleAuthor?uiText("Articles by this writer","مقالات هذا الكاتب"):uiText("Student journal","مجلة الطلاب");
  const subtitle=uiText("Long-form ideas, guides, experiences and student perspectives.","أفكار معمّقة وأدلة وتجارب ووجهات نظر يشاركها الطلاب.");
  const action=`<button class="primary" data-action="new-article">${uiText("+ Write article","+ اكتب مقالًا")}</button>`;
  const emptyTitle=localQuery?uiText("No articles match","لا توجد مقالات تطابق بحثك"):uiText("No articles yet","لا توجد مقالات بعد");
  const emptyHint=localQuery?uiText("Try another title, writer, or phrase.","جرّب عنوانًا أو اسم كاتب أو عبارة أخرى."):uiText("Publish the first complete student article.","انشر أول مقال طلابي متكامل.");
  return `${pageTitle(title,subtitle,action)}<div style="display:flex;gap:9px;flex-wrap:wrap;margin-bottom:18px"><label class="search" style="margin:0;max-width:360px"><svg><use href="#i-search"/></svg><input id="articleSearch" dir="auto" placeholder="${uiText("Search articles…","ابحث في المقالات…")}" value="${esc(state.articleSearch)}"></label><div class="tabs" style="margin:0"><button class="${state.articleLanguage==="en"?"active":""}" data-article-lang="en">${uiText("English","الإنجليزية")}</button><button class="${state.articleLanguage==="ar"?"active":""}" data-article-lang="ar">العربية</button>${state.articleAuthor?`<button data-clear-author>${uiText("All writers ×","كل الكتّاب ×")}</button>`:""}</div></div><div class="article-grid">${items.length?items.map(articleCard).join(""):`<div class="empty"><b>${emptyTitle}</b><span>${emptyHint}</span></div>`}</div>`;
}

admin=function(){if(!state.isAdmin)return `<div class="empty"><b>Private workspace</b><span>This area is available only to the platform administrator.</span></div>`;const pending=state.gallery.filter(x=>!x.approved);const drafts=state.articles.filter(x=>x.status!=="published");return `<section class="admin-hero"><div class="admin-banner"><span class="badge-admin">Admin only</span><h1>Your private control room.</h1><p style="opacity:.76;max-width:600px">Moderate submissions, manage editorial quality and keep technical settings away from student accounts.</p><div style="display:flex;gap:8px;margin-top:20px"><button class="primary" data-action="new-article">Write article</button><button class="secondary" data-action="new-gallery">Add gallery item</button></div></div><div class="stat-grid"><div class="stat"><strong>${state.members.length}</strong><small>Profiles</small></div><div class="stat"><strong>${state.posts.length}</strong><small>Posts</small></div><div class="stat"><strong>${state.articles.length}</strong><small>Articles</small></div><div class="stat"><strong>${pending.length}</strong><small>Pending gallery</small></div></div></section>
<section class="module-card" style="margin-top:18px"><div class="page-title"><div><h2>${uiText("Moderation queue","قائمة المراجعة")}</h2><p>${uiText("Only you can see and approve pending gallery submissions.","يمكنك وحدك رؤية مشاركات المعرض المعلّقة والموافقة عليها.")}</p></div>${authUser?.id===NEIS_ADMIN_ID?'<button class="secondary" data-action="admin-connection">${uiText("Technical settings","الإعدادات التقنية")}</button>':''}</div>${pending.length?`<table class="admin-table"><thead><tr><th>${uiText("Preview","معاينة")}</th><th>${uiText("Student","الطالب")}</th><th>${uiText("Caption","الوصف")}</th><th>${uiText("Action","الإجراء")}</th></tr></thead><tbody>${pending.map(g=>`<tr><td><img src="${esc(g.image_url)}" style="width:60px;height:45px;object-fit:cover;border-radius:9px"></td><td>${esc(authorName(g.author))}</td><td>${esc(g.caption_en||g.caption_ar||"")}</td><td><button class="primary" data-approve-gallery="${g.id}">${uiText("Approve","موافقة")}</button></td></tr>`).join("")}</tbody></table>`:`<div class="empty"><b>${uiText("Queue cleared","لا توجد مشاركات معلّقة")}</b><span>${uiText("No gallery submissions are waiting.","لا توجد مشاركات في انتظار المراجعة.")}</span></div>`}</section>
<section class="module-card ${localStorage.getItem('neis-admin-members-branches-hidden-v1')==='1'?'hidden':''}" data-admin-members-branches style="margin-top:18px"><h2>${uiText("Members & branches","الأعضاء والفروع")}</h2><table class="admin-table"><thead><tr><th>${uiText("Name","الاسم")}</th><th>${uiText("Grade","الصف الدراسي")}</th><th>${uiText("Branch","الفرع")}</th><th>${uiText("Access","الصلاحية")}</th></tr></thead><tbody>${state.members.slice(0,12).map(m=>`<tr><td>${esc(m.full_name||"Student")}</td><td>${esc(displayGrade(m.grade||"—"))}</td><td><span class="branch-tag">${esc(m.branch?displayBranch(m.branch):uiText("Not set","غير محدد"))}</span></td><td>${m.role==="admin"?`<span class="badge-admin">${uiText("Administrator","مسؤول")}</span>`:`<span class="status-pill">${uiText("Student","طالب")}</span>`}</td></tr>`).join("")}</tbody></table></section>
${drafts.length?`<section class="module-card" style="margin-top:18px"><h2>${uiText("Draft articles","مسودات المقالات")}</h2><div class="article-grid" style="margin-top:14px">${drafts.map(articleCard).join("")}</div></section>`:""}`}

render=function(){document.body.classList.toggle("is-admin",state.isAdmin);if(state.view==="admin"&&!state.isAdmin)state.view="home";const V={home,discover,circles,messages,library,opportunities,gallery,articles,admin};$("#view").innerHTML=(V[state.view]||home)();const av=initials(state.profile.name);if($("#topAvatar"))$("#topAvatar").textContent=av;if($("#railAvatar"))$("#railAvatar").textContent=av;$$('[data-nav]').forEach(b=>b.classList.toggle("active",b.dataset.nav===state.view));bindDynamic()};

bindDynamic=function(){NEIS_BASE_BIND();$$('[data-gallery-filter]').forEach(b=>b.onclick=()=>{state.galleryFilter=b.dataset.galleryFilter;render()});$$('[data-article-lang]').forEach(b=>b.onclick=()=>{state.articleLanguage=b.dataset.articleLang;render()});$$('[data-read-article]').forEach(b=>b.onclick=()=>readArticle(b.dataset.readArticle));$$('[data-edit-article]').forEach(b=>b.onclick=()=>openArticleEditor(state.articles.find(x=>String(x.id)===b.dataset.editArticle)));$$('[data-author]').forEach(b=>b.onclick=()=>{state.articleAuthor=b.dataset.author;nav("articles")});$$('[data-clear-author]').forEach(b=>b.onclick=()=>{state.articleAuthor="";render()});$$('[data-approve-gallery]').forEach(b=>b.onclick=()=>moderateGallery(b.dataset.approveGallery,{approved:true}));$$('[data-feature-gallery]').forEach(b=>b.onclick=()=>{const g=state.gallery.find(x=>String(x.id)===b.dataset.featureGallery);moderateGallery(b.dataset.featureGallery,{featured:!g?.featured})});const as=$("#articleSearch");if(as)as.oninput=e=>{const value=e.target.value,caret=e.target.selectionStart;state.articleSearch=value;render();requestAnimationFrame(()=>{const next=$("#articleSearch");if(next){next.focus({preventScroll:true});next.setSelectionRange(caret,caret)}})}}

function readArticle(id){const a=state.articles.find(x=>String(x.id)===String(id));if(!a)return;const ar=state.articleLanguage==="ar",title=(ar?a.title_ar:a.title_en)||a.title_en||a.title_ar,body=safeRich((ar?a.content_ar:a.content_en)||a.content_en||a.content_ar),editable=isMine(a)||state.isAdmin;openModal(`<article class="reader" dir="${ar?"rtl":"ltr"}">${a.cover_url?`<img class="reader-cover" src="${esc(a.cover_url)}" alt="${esc(title)}">`:""}<div class="article-meta" style="margin-top:18px"><span class="post-kind">${ar?"مقال":"Article"}</span><span>${formatDate(a.published_at||a.created_at)}</span></div><h1>${esc(title)}</h1><button class="author-link" data-author="${a.author_id}">${avatar({name:authorName(a.author),initials:initials(authorName(a.author))},true)}<span class="author-copy"><b>${esc(authorName(a.author))}</b><small>${esc(authorMeta(a.author))}</small></span></button><div class="reader-body">${body}</div><div class="modal-actions"><button class="secondary" data-close>Close</button>${editable?`<button class="primary" data-edit-article="${a.id}">Edit article</button>`:""}</div></article>`,true);$$('[data-author]').forEach(b=>b.onclick=()=>{state.articleAuthor=b.dataset.author;closeModal();nav("articles")});$$('[data-edit-article]').forEach(b=>b.onclick=()=>openArticleEditor(a))}

function editorToolbar(target){return `<div class="editor-toolbar" data-editor="${target}"><select data-block><option value="p">Paragraph</option><option value="h2">Heading 2</option><option value="h3">Heading 3</option><option value="blockquote">Quote</option></select><button type="button" data-cmd="bold"><b>B</b></button><button type="button" data-cmd="italic"><i>I</i></button><button type="button" data-cmd="underline"><u>U</u></button><button type="button" data-cmd="insertUnorderedList">• List</button><button type="button" data-cmd="insertOrderedList">1. List</button><button type="button" data-cmd="justifyLeft">Left</button><button type="button" data-cmd="justifyCenter">Center</button><button type="button" data-cmd="justifyRight">Right</button><button type="button" data-dir="ltr">LTR</button><button type="button" data-dir="rtl">RTL</button><button type="button" data-link>Link</button><button type="button" data-cmd="undo">↶</button><button type="button" data-cmd="removeFormat">Clear</button></div>`}
function openArticleEditor(a=null){if(!requireAccount())return;const editing=!!a,canEdit=!a||isMine(a)||state.isAdmin;if(!canEdit){toast("You cannot edit this article");return}openModal(`<div class="modal-head"><div><p class="kicker"><i></i>Student journal</p><h2>${editing?"Edit article":"Write a complete article"}</h2><p>Write in English, Arabic, or both. Preview before publishing.</p></div><button class="close" data-close>×</button></div><input type="hidden" id="articleId" value="${a?.id||""}"><div class="row"><label class="field">English title<input id="articleTitleEn" maxlength="180" value="${esc(a?.title_en||"")}" placeholder="Clear, valuable title"></label><label class="field">العنوان العربي<input id="articleTitleAr" maxlength="180" dir="rtl" value="${esc(a?.title_ar||"")}" placeholder="عنوان واضح ومفيد"></label></div><div class="row"><label class="field">English excerpt<textarea id="articleExcerptEn" rows="3">${esc(a?.excerpt_en||"")}</textarea></label><label class="field">الملخص العربي<textarea id="articleExcerptAr" dir="rtl" rows="3">${esc(a?.excerpt_ar||"")}</textarea></label></div><label class="field">Cover image<input id="articleCover" type="file" accept="image/*"></label>${a?.cover_url?`<img id="articleCoverPreview" class="upload-preview" src="${esc(a.cover_url)}">`:`<img id="articleCoverPreview" class="upload-preview hidden">`}<div class="editor-tabs"><button class="active" data-editor-tab="en">English editor</button><button data-editor-tab="ar">المحرر العربي</button></div><div class="editor-pane active" data-editor-pane="en"><div class="editor-shell">${editorToolbar("articleEditorEn")}<div id="articleEditorEn" class="rich-editor" contenteditable="true" data-placeholder="Write your English article…">${safeRich(a?.content_en||"")}</div></div></div><div class="editor-pane" data-editor-pane="ar"><div class="editor-shell" dir="rtl">${editorToolbar("articleEditorAr")}<div id="articleEditorAr" class="rich-editor" contenteditable="true" data-placeholder="اكتب المقال العربي…">${safeRich(a?.content_ar||"")}</div></div></div><section id="articlePreview" class="module-card hidden" style="margin-top:16px"></section><div class="modal-actions"><button class="secondary" type="button" data-article-preview>Preview</button><button class="secondary" type="button" data-save-article="draft">Save draft</button><button class="primary" type="button" data-save-article="published">Publish article</button></div>`,true);bindArticleEditor()}
function bindArticleEditor(){$$('[data-editor-tab]').forEach(b=>b.onclick=()=>{$$('[data-editor-tab]').forEach(x=>x.classList.toggle("active",x===b));$$('[data-editor-pane]').forEach(x=>x.classList.toggle("active",x.dataset.editorPane===b.dataset.editorTab))});$$('.editor-toolbar').forEach(bar=>{const ed=$("#"+bar.dataset.editor);bar.querySelectorAll('[data-cmd]').forEach(b=>b.onclick=()=>{ed.focus();document.execCommand(b.dataset.cmd,false,null)});bar.querySelector('[data-block]').onchange=e=>{ed.focus();document.execCommand("formatBlock",false,e.target.value)};bar.querySelectorAll('[data-dir]').forEach(b=>b.onclick=()=>{ed.dir=b.dataset.dir;ed.focus()});bar.querySelector('[data-link]').onclick=()=>{const u=prompt("Paste a full https:// link");if(u&&/^https?:\/\//i.test(u)){ed.focus();document.execCommand("createLink",false,u)}}});$$('[data-save-article]').forEach(b=>b.onclick=()=>saveArticle(b.dataset.saveArticle));$('[data-article-preview]').onclick=previewArticle;$('#articleCover').onchange=e=>{const f=e.target.files[0];if(f){const p=$('#articleCoverPreview');p.src=URL.createObjectURL(f);p.classList.remove('hidden')}}}
function previewArticle(){const ar=$('[data-editor-tab].active')?.dataset.editorTab==="ar",title=ar?$('#articleTitleAr').value:$('#articleTitleEn').value,body=safeRich(ar?$('#articleEditorAr').innerHTML:$('#articleEditorEn').innerHTML),p=$('#articlePreview');p.classList.remove('hidden');p.dir=ar?'rtl':'ltr';p.innerHTML=`<p class="kicker"><i></i>${ar?'معاينة المقال':'Article preview'}</p><h1 style="font-size:38px;margin:12px 0">${esc(title||'Untitled')}</h1><div class="reader-body">${body||'<p>Start writing to see the preview.</p>'}</div>`;p.scrollIntoView({behavior:'smooth',block:'start'})}
async function saveArticle(status){if(!sb||!authUser){toast("Sign in first");return}const id=$('#articleId').value,title_en=$('#articleTitleEn').value.trim(),title_ar=$('#articleTitleAr').value.trim();if(!title_en&&!title_ar){toast("Add at least one title");return}const existing=state.articles.find(x=>String(x.id)===id),file=$('#articleCover').files[0];let cover_url=existing?.cover_url||"";if(file){cover_url=await uploadMedia(file,"article-covers");if(!cover_url)return}const payload={author_id:authUser.id,title_en,title_ar,excerpt_en:$('#articleExcerptEn').value.trim(),excerpt_ar:$('#articleExcerptAr').value.trim(),content_en:safeRich($('#articleEditorEn').innerHTML),content_ar:safeRich($('#articleEditorAr').innerHTML),cover_url,status,published_at:status==='published'?(existing?.published_at||new Date().toISOString()):null,updated_at:new Date().toISOString()};const q=id?sb.from('articles').update(payload).eq('id',id):sb.from('articles').insert(payload),{error}=await q;if(error){toast(error.message);return}closeModal();if(window.NEISSecondaryData)await window.NEISSecondaryData.loadArticles({force:true,useCache:false});nav('articles');toast(status==='published'?"Article published":"Draft saved")}

function newGallery(){if(!requireAccount())return;openModal(`<div class="modal-head"><div><p class="kicker"><i></i>Community gallery</p><h2>Share a visual story</h2><p>Use a clear image and explain why the moment matters.</p></div><button class="close" data-close>×</button></div><form id="galleryForm"><label class="field">Image<input id="galleryFile" type="file" accept="image/*" required></label><img id="galleryPreview" class="upload-preview hidden"><div class="row"><label class="field">English caption<textarea id="galleryCaptionEn" rows="4" placeholder="What is happening, and why does it matter?"></textarea></label><label class="field">الوصف العربي<textarea id="galleryCaptionAr" dir="rtl" rows="4" placeholder="ماذا يحدث ولماذا هذه اللحظة مهمة؟"></textarea></label></div><label class="field">Tags<input id="galleryTags" placeholder="Robotics, Art, Event"></label><div class="modal-actions"><button type="button" class="secondary" data-close>Cancel</button><button class="primary">Submit to gallery</button></div></form>`);$('#galleryFile').onchange=e=>{const f=e.target.files[0];if(f){$('#galleryPreview').src=URL.createObjectURL(f);$('#galleryPreview').classList.remove('hidden')}};$('#galleryForm').onsubmit=async e=>{e.preventDefault();const file=$('#galleryFile').files[0];if(!file)return;const image_url=await uploadMedia(file,'gallery');if(!image_url)return;const {error}=await sb.from('gallery_items').insert({author_id:authUser.id,image_url,caption_en:$('#galleryCaptionEn').value.trim(),caption_ar:$('#galleryCaptionAr').value.trim(),tags:$('#galleryTags').value.split(',').map(x=>x.trim()).filter(Boolean).slice(0,8),approved:state.isAdmin});if(error){toast(error.message);return}closeModal();if(window.NEISSecondaryData)await window.NEISSecondaryData.loadGallery({force:true,useCache:false});nav('gallery');toast(state.isAdmin?"Published to gallery":"Submitted for admin approval")}}
async function moderateGallery(id,changes){if(!state.isAdmin)return;const {data,error}=await sb.from('gallery_items').update(changes).eq('id',id).select('*').maybeSingle();if(error||!data){toast(error?.message||"Gallery could not be updated");return}const existing=state.gallery.find(x=>String(x.id)===String(id));if(existing)Object.assign(existing,data);else if(window.NEISSecondaryData)await window.NEISSecondaryData.loadGallery({force:true,useCache:false});window.NEISSecondaryData?.invalidate?.('gallery');render();toast("Gallery updated")}

async function uploadMedia(file,folder){
  // This file uses state.lang directly; do not rely on the social module's private t() helper.
  const t=(en,ar)=>state.lang==='ar'?ar:en;
  if(!sb||!authUser){toast(t('Sign in before uploading images.','سجّل الدخول قبل رفع الصور.'));return ""}
  if(!file||!file.size){toast(t('This image is empty or unavailable. Choose it again.','الصورة فارغة أو غير متاحة. اخترها مرة أخرى.'));return ""}
  if(file.size>8*1024*1024){toast(t('Image must be smaller than 8 MB.','يجب أن يكون حجم الصورة أقل من 8 ميجابايت.'));return ""}
  if(!String(file.type||'').startsWith('image/')){toast(t('Choose a valid image file.','اختر ملف صورة صالحًا.'));return ""}
  const ext=(String(file.name||'image.jpg').split('.').pop()||'jpg').replace(/[^a-z0-9]/gi,'').toLowerCase()||'jpg';
  toast(t('Uploading image…','جارٍ رفع الصورة…'));
  const transient=/fetch|network|offline|timeout|load failed|connection|temporar/i;
  let lastError=null,path='';
  for(let attempt=0;attempt<3;attempt++){
    path=`${authUser.id}/${folder}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    try{
      const result=await sb.storage.from('community-media').upload(path,file,{cacheControl:'3600',upsert:false});
      if(!result.error){
        const publicUrl=sb.storage.from('community-media').getPublicUrl(path)?.data?.publicUrl;
        if(!publicUrl){toast(t('The image uploaded, but its public link could not be created. Please retry.','تم رفع الصورة لكن تعذر إنشاء رابطها. حاول مرة أخرى.'));return ""}
        return publicUrl;
      }
      lastError=result.error;
      console.error('[NEIS media upload]',{attempt:attempt+1,error:result.error});
      if(!transient.test(String(result.error.message||''))||attempt===2){
        toast(t('Image upload failed: ','فشل رفع الصورة: ')+String(result.error.message||'Unknown storage error').slice(0,180));
        return "";
      }
    }catch(error){
      lastError=error;
      console.error('[NEIS media upload network failure]',{attempt:attempt+1,error});
      if(!transient.test(String(error?.message||error))||attempt===2){
        toast(t('Image upload failed: ','فشل رفع الصورة: ')+String(error?.message||error||'Unknown network error').slice(0,180));
        return "";
      }
    }
    await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
  }
  toast(t('Image upload failed: ','فشل رفع الصورة: ')+String(lastError?.message||'Please try again.').slice(0,180));
  return "";
}
function validPostHttpsUrl(value){try{const url=new URL(String(value||'').trim());return url.protocol==='https:'&&!!url.hostname&&!/\s/.test(String(value||''))}catch{return false}}

compose=function(kind="Discussion"){if(!requireAccount())return;openModal(`<div class="modal-head"><div><p class="kicker"><i></i>Create</p><h2>Share with NEIS Circle</h2><p>A strong post combines a clear idea, useful context and an optional visual.</p></div><button class="close" data-close>×</button></div><form id="postFormPlus"><div class="row"><label class="field">Type<select id="postKind"><option value="Discussion" ${kind==='Discussion'?'selected':''}>${window.NEISI18N?.formatPostTag('Discussion',state.lang)||'Discussion'}</option><option value="Question" ${kind==='Question'?'selected':''}>${window.NEISI18N?.formatPostTag('Question',state.lang)||'Question'}</option><option value="Resource">${window.NEISI18N?.formatPostTag('Resource',state.lang)||'Resource'}</option><option value="Experience">${window.NEISI18N?.formatPostTag('Experience',state.lang)||'Experience'}</option><option value="Meeting Planner">${window.NEISI18N?.formatPostTag('Meeting Planner',state.lang)||'Meeting Planner'}</option></select></label><label class="field">Circle<select><option>General</option><option>Physics Lab</option><option>Build & Code</option><option>Future Paths</option></select></label></div><label class="field">Title<input id="postTitle" required maxlength="140" placeholder="Make the value clear"></label><label class="field">Details<textarea id="postBody" required rows="7" placeholder="Add context, what you tried, or what others can learn…"></textarea></label><div class="row"><label class="field">Tags<input id="postTags" placeholder="Physics, Grade11, Practical"></label><label class="field">Images (up to 8)<input id="postImage" type="file" accept="image/*" multiple><small>Choose up to eight images.</small></label></div><div id="postImagePreview" class="post-upload-preview-grid hidden"></div><div class="post-image-display-setting"><span>Image display</span><div class="post-image-display-options"><label><input type="radio" name="postImageDisplayMode" value="fit" checked><b>Fit</b><small>Show the whole image.</small></label><label><input type="radio" name="postImageDisplayMode" value="fill"><b>Fill</b><small>Fill the frame; edges may crop.</small></label></div></div><div class="post-link-fields"><p><b>Optional link button</b><small>Add one short button that opens a secure HTTPS link.</small></p><div class="row"><label class="field">Button name<input id="postLinkLabel" maxlength="36" placeholder="My Chess"></label><label class="field">HTTPS link<input id="postLinkUrl" type="url" inputmode="url" maxlength="2048" placeholder="https://…"></label></div></div><label class="field">Video link — YouTube or Google Drive (optional)<input id="postYoutubeUrl" type="url" inputmode="url" maxlength="2048" placeholder="https://youtu.be/… or https://drive.google.com/file/d/…/view"><small>Google Drive videos must be shared as “Anyone with the link”.</small></label><div class="modal-actions"><button type="button" class="secondary" data-close>Cancel</button><button class="primary">Publish post</button></div></form>`);$('#postImage').onchange=e=>{const files=[...e.target.files].slice(0,8),preview=$('#postImagePreview');if(e.target.files.length>8)toast("You can add up to 8 images per post.");preview.innerHTML=files.map((file,index)=>`<div class="post-upload-preview-item"><img src="${esc(URL.createObjectURL(file))}" alt="Image ${index+1}"><span>${index+1}</span></div>`).join("");preview.classList.toggle("hidden",!files.length)};$('#postFormPlus').onsubmit=async e=>{e.preventDefault();const title=$('#postTitle').value.trim(),body=$('#postBody').value.trim(),files=[...$('#postImage').files].slice(0,8),link_button_label=$('#postLinkLabel').value.trim(),link_button_url=$('#postLinkUrl').value.trim(),youtube_url=$('#postYoutubeUrl').value.trim();if((link_button_label&&!link_button_url)||(!link_button_label&&link_button_url)){toast("Add both a button name and HTTPS link, or leave both empty.");return}if(link_button_url&&!validPostHttpsUrl(link_button_url)){toast("The button link must be a valid HTTPS URL.");return}if(youtube_url&&!window.NEISVideoEmbedUrlValid?.(youtube_url)){toast("Add a valid YouTube or Google Drive video link.");return}const image_urls=[];for(const file of files){const uploaded=await uploadMedia(file,'posts');if(!uploaded){for(const url of image_urls)await removeMediaUrl(url);return}image_urls.push(uploaded)}const image_url=image_urls[0]||"";const {error}=await sb.from('posts').insert({author_id:authUser.id,kind:$('#postKind').value,title,body,tags:$('#postTags').value.split(',').map(x=>x.trim()).filter(Boolean).slice(0,6),image_url,image_urls,image_display_mode:document.querySelector('input[name="postImageDisplayMode"]:checked')?.value==='fill'?'fill':'fit',link_button_label,link_button_url,youtube_url});if(error){for(const url of image_urls)await removeMediaUrl(url);toast(error.message);return}closeModal();await loadLiveData();nav('home');toast("Published successfully")}}

profile=function(){const p=state.profile;openModal(`<div class="modal-head"><div><div class="identity-line"><h2>Your profile</h2>${state.isAdmin?`<span class="badge-admin">${uiText("Administrator","مسؤول")}</span>`:""}</div><p>Your grade and branch appear beside your name across the platform.</p></div><button class="close" data-close>×</button></div><form id="profileFormPlus"><div class="row"><label class="field">Name<input id="pfName" value="${esc(p.name)}" required></label><label class="field">Username<input id="pfUser" value="${esc(p.username)}" required></label></div><div class="row"><label class="field">Grade<input id="pfGrade" value="${esc(p.grade)}" placeholder="Grade 11"></label><label class="field">Branch<input id="pfBranch" value="${esc(p.branch)}" placeholder="Sadat Branch"></label></div><label class="field">Campus<input id="pfCampus" value="${esc(p.campus)}"></label><label class="field">Bio<textarea id="pfBio" rows="4">${esc(p.bio)}</textarea></label><label class="field">Interests<input id="pfInterests" value="${esc(p.interests)}"></label><div class="modal-actions"><button type="button" class="secondary" data-close>Cancel</button><button class="primary">Save profile</button></div></form>`);$('#profileFormPlus').onsubmit=async e=>{e.preventDefault();const payload={full_name:$('#pfName').value.trim(),username:$('#pfUser').value.trim(),grade:$('#pfGrade').value.trim(),branch:$('#pfBranch').value.trim(),campus:$('#pfCampus').value.trim(),bio:$('#pfBio').value.trim(),interests:$('#pfInterests').value.split(',').map(x=>x.trim()).filter(Boolean)};if(sb&&authUser){const {error}=await sb.from('profiles').update(payload).eq('id',authUser.id);if(error){toast(error.message);return}}state.profile={...state.profile,name:payload.full_name,username:payload.username,grade:payload.grade,branch:payload.branch,campus:payload.campus,bio:payload.bio,interests:payload.interests.join(', ')};save();closeModal();await loadLiveData();render();toast("Profile updated")}}

settings=function(){openModal(`<div class="modal-head"><div><h2>Settings</h2><p>Account, appearance, language and privacy.</p></div><button class="close" data-close>×</button></div><div class="account-menu"><div class="account-row"><div><b>${esc(state.profile.name)}</b><small>${esc(state.profile.grade)} · ${esc(state.profile.branch)}</small></div>${state.isAdmin?`<span class="badge-admin">Admin</span>`:`<span class="status-pill">${uiText("Student","طالب")}</span>`}</div><button class="account-row" data-setting-plus="theme"><span>Appearance</span><b>${state.theme==='light'?'Light':'Dark'}</b></button><button class="account-row" data-setting-plus="lang"><span>Language</span><b>${state.lang==='en'?'English':'العربية'}</b></button>${state.isAdmin?`<button class="account-row" data-nav="admin"><span>Private admin workspace</span><b>Open →</b></button>`:""}${authUser?.id===NEIS_ADMIN_ID?`<button class="account-row" data-action="admin-connection"><span>Technical connection</span><b>Main admin only</b></button>`:""}</div><button class="secondary signout" data-action="signout">Sign out of this account</button>`);$('[data-setting-plus=theme]').onclick=()=>{state.theme=state.theme==='light'?'dark':'light';applyPrefs();settings()};$('[data-setting-plus=lang]').onclick=()=>{state.lang=state.lang==='en'?'ar':'en';state.articleLanguage=state.lang;applyPrefs();closeModal();render()};$$('.modal [data-nav]').forEach(b=>b.onclick=()=>{closeModal();nav(b.dataset.nav)})}
setup=function(){if(!authUser||authUser.id!==NEIS_ADMIN_ID){toast("Technical settings are private to the main administrator");return}NEIS_TECH_SETUP()}
async function signOut(){try{window.NEISSecondaryData?.clearUser?.()}catch(_){}if(sb)await sb.auth.signOut();authUser=null;state.isAdmin=false;state.profile={name:'Student',username:'',grade:'',branch:'',campus:'',bio:'',interests:'',role:'student'};state.articles=[];state.gallery=[];state.members=[];save();closeModal();nav('home');toast("Signed out safely")}

let primaryBackgroundRefreshPromise=null;
function mergeStartupMembers(rows){
  const map=new Map((state.members||[]).map(row=>[String(row.id),row]));
  for(const row of (rows||[])){
    if(!row?.id)continue;
    const key=String(row.id);
    map.set(key,{...(map.get(key)||{}),...row});
  }
  state.members=[...map.values()];
}
function applyOwnProfileRow(p){
  if(!p)return;
  state.isAdmin=p.role==='admin'||authUser.id===NEIS_ADMIN_ID;
  if(p.onboarding_complete===true)state.onboardingComplete=true;
  state.profile={
    name:p.full_name||authUser.user_metadata?.full_name||'Student',
    username:p.username||'',
    avatar_url:p.avatar_url||'',
    grade:p.grade||'',
    branch:p.branch||'',
    campus:p.campus||'',
    bio:p.bio||'',
    interests:Array.isArray(p.interests)?p.interests.join(', '):(p.interests||''),
    role:state.isAdmin?'admin':'student'
  };
}
function refreshPrimaryBackground(){
  if(primaryBackgroundRefreshPromise||!sb||!authUser)return primaryBackgroundRefreshPromise;
  const uid=authUser.id;
  primaryBackgroundRefreshPromise=(async()=>{
    // Independent responses: a slow engagement RPC cannot hold back
    // the real member count, and a slow directory cannot delay post counts.
    const memberTask=(async()=>{
      const memberRes=await sb.from('profiles')
        .select('id,full_name,username,avatar_url,grade,branch,campus,bio,interests,role,onboarding_complete')
        .order('full_name');
    if(!memberRes.error){
      state.members=memberRes.data||state.members||[];
      window.NEISProfileCache?.write?.(uid,state.members);
      window.NEISProfessionalCircleUX?.syncTopAvatar?.();
    }else console.warn('[NEIS startup] member directory refresh failed',memberRes.error);
      if(state.view==='home'){
        // Update the visible counter without rebuilding posts or interrupting media.
        const number=document.querySelector('#view .hero .pulse strong');
        if(number)number.textContent=String((state.members||[]).length);
      }else if(['discover','connections'].includes(state.view)&&typeof render==='function')render();
    })();
    const engagementTask=(async()=>{
      const engagementRes=await sb.rpc('post_engagement_counts');
    if(!engagementRes.error){
      const counts=new Map((engagementRes.data||[]).map(row=>[String(row.post_id),row]));
      const changed=[];
      for(const post of (state.posts||[])){
        const row=counts.get(String(post.id));
        if(!row)continue;
        const likes=Number(row.reaction_count||0),comments=Number(row.comment_count||0);
        if(post.likes!==likes||post.comments!==comments){
          post.likes=likes;
          post.comments=comments;
          changed.push(post.id);
        }
      }
      if(typeof patchVisiblePostState==='function')changed.forEach(id=>patchVisiblePostState(id));
    }else console.warn('[NEIS startup] engagement counts refresh failed',engagementRes.error);
    })();
    await Promise.allSettled([memberTask,engagementTask]);
  })().catch(error=>console.warn('[NEIS startup] background refresh failed',error))
    .finally(()=>{primaryBackgroundRefreshPromise=null});
  return primaryBackgroundRefreshPromise;
}

loadLiveData=async function(){
  if(!sb||!authUser)return;
  const uid=authUser.id;
  const cachedMembers=window.NEISProfileCache?.read?.(uid);
  if(Array.isArray(cachedMembers?.rows)&&cachedMembers.rows.length){
    state.members=cachedMembers.rows;
    const cachedSelf=state.members.find(x=>String(x.id)===String(uid));
    if(cachedSelf)applyOwnProfileRow(cachedSelf);
  }

  // The feed is the only first-paint requirement after the account check.
  // Other account preferences and engagement data must not delay Home.
  const firstHomePaint=state.view==='home'&&state.onboardingComplete===true&&!state.platformReady;
  window.__neisPrimaryLoading=true;
  window.__neisPrimaryStartedAt=Date.now();
  const postRequest=sb.from('posts')
    .select('id,kind,title,body,tags,image_url,image_urls,image_display_mode,link_button_label,link_button_url,youtube_url,created_at,author_id,circle_id,pinned,post_type,profiles!posts_author_id_fkey(id,full_name,username,avatar_url,grade,branch,campus)')
    .order('created_at',{ascending:false});
  const myReactionRequest=Promise.resolve(sb.from('reactions').select('post_id,user_id,reaction').eq('user_id',uid));
  const bookmarkRequest=Promise.resolve(sb.from('bookmarks').select('post_id,user_id').eq('user_id',uid));
  const profileRequest=Promise.resolve(sb.from('profiles')
    .select('id,full_name,username,avatar_url,grade,branch,campus,bio,interests,role,onboarding_complete')
    .eq('id',uid).maybeSingle());
  // Start all requests together, but await the feed on its own.
  const postRes=await postRequest;


  if(!postRes.error){
    const previousById=new Map((state.posts||[]).map(item=>[String(item.id),item]));
    const authors=[];
    const livePosts=(postRes.data||[]).map(p=>{
      const joinedAuthor=p.profiles||null;
      if(joinedAuthor?.id)authors.push(joinedAuthor);
      const author=joinedAuthor||(state.members||[]).find(m=>String(m.id)===String(p.author_id))||{};
      const previous=previousById.get(String(p.id))||{};
      const n=author.full_name||previous.user||'NEIS Student';
      return {
        id:p.id,author_id:p.author_id,circle_id:p.circle_id,pinned:!!p.pinned,
        post_type:p.post_type||'post',is_live:true,created_at:p.created_at,
        user:n,initials:initials(n),
        meta:[...new Set([author.grade,author.branch,author.campus].filter(Boolean).map(value=>String(value).trim()))].join(' · ')||previous.meta||'NEIS Circle',
        time:formatDate(p.created_at),kind:p.kind,title:p.title,body:p.body,tags:p.tags||[],
        image_url:p.image_url||'',image_urls:Array.isArray(p.image_urls)?p.image_urls.filter(Boolean):[],
        image_display_mode:p.image_display_mode==='fill'?'fill':'fit',
        link_button_label:p.link_button_label||'',link_button_url:p.link_button_url||'',
        youtube_url:p.youtube_url||'',likes:Number(previous.likes||0),comments:Number(previous.comments||0)
      };
    });
    mergeStartupMembers(authors);
    state.posts=livePosts;
  }

  // Counts and the member directory start in the background as soon as feed is available.
  if(!postRes.error)refreshPrimaryBackground();

  // Make the first paint with real posts as soon as the posts request finishes.
  // Only do this on initial Home load; subsequent refreshes retain existing DOM.
  if(firstHomePaint&&!postRes.error&&authUser?.id===uid){
    state.platformReady=true;
    try{save()}catch(error){console.warn('[NEIS startup] feed cache save skipped',error)}
    if(typeof render==='function')render();
  }

  const [myReactionRes,bookmarkRes,profileRes]=await Promise.all([
    myReactionRequest,bookmarkRequest,profileRequest
  ]);
  if(!profileRes.error&&profileRes.data){
    mergeStartupMembers([profileRes.data]);
    applyOwnProfileRow(profileRes.data);
  }

  state.postReactionKeys=(myReactionRes.data||[])
    .map(x=>[x.post_id,x.user_id,x.reaction||'like'].map(String).join('|'));
  state.liked=(myReactionRes.data||[]).map(x=>x.post_id);
  state.saved=(bookmarkRes.data||[]).map(x=>x.post_id);

  if(!state.members.length&&state.profile.name){
    state.members=[{
      id:uid,full_name:state.profile.name,username:state.profile.username,
      grade:state.profile.grade,branch:state.profile.branch,bio:state.profile.bio||'',
      interests:state.profile.interests?state.profile.interests.split(',').map(x=>x.trim()).filter(Boolean):[],
      role:state.isAdmin?'admin':'student'
    }];
  }

  state.platformReady=true;
  save();
  document.body.classList.toggle('is-admin',state.isAdmin);
  window.__neisPrimaryLoading=false;
  refreshPrimaryBackground();
}
window.NEISPrimaryContentLoad=loadLiveData;

document.addEventListener('click',async e=>{const a=e.target.closest('[data-action]');if(a){const x=a.dataset.action;if(x==='signout')await signOut();if(x==='new-article')openArticleEditor();if(x==='new-gallery')newGallery();if(x==='admin-connection')setup()}},true);

async function neisEnhanceInit(){if(sb){const {data}=await sb.auth.getSession();authUser=data.session?.user||null;if(authUser)await loadLiveData()}render()}