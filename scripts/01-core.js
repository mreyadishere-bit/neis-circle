function lockDocumentTitle(){if(document.title!=='NEIS Circle')document.title='NEIS Circle'}
/* Public project values only. Never put a Google Client Secret or Supabase service-role key here. */
window.NEIS_CONFIG = { supabaseUrl:"https://supabase.neiscircle.site", supabaseAnonKey:"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzkxNTQyODk1LCJleHAiOjE5NDkyMjI4OTV9.OibkgXpWceohufjlCvrhJRH-t_ilYqQ9uJtehTtZl4E", allowedEmailDomain:window.NEIS_CONFIG?.allowedEmailDomain||"" };

/* Legacy demo arrays are intentionally empty; authenticated database rows are the only source of truth. */
const seed={posts:[],people:[],circles:[],opportunities:[],threads:[]};

const L={en:{home:"Home",discover:"Discover",circles:"Circles",messages:"Messages",library:"Saved",opportunities:"Opportunities",greet:"Good evening, Eyad.",hero:"A quieter place for bright minds to meet.",sub:"Ask better questions, exchange real experience, and find students building toward the same future.",compose:"Share a question, resource, or experience…",forYou:"For you",latest:"Latest",questions:"Questions",resources:"Resources",setup:"Connect the online database to make accounts and data shared between students.",connect:"Connect",people:"People worth knowing",events:"Coming up"},ar:{home:"الرئيسية",discover:"اكتشف",circles:"المجتمعات",messages:"الرسائل",library:"المحفوظات",opportunities:"الفرص",greet:"مساء الخير يا إياد.",hero:"مساحة أهدأ تلتقي فيها العقول اللامعة.",sub:"اسأل بشكل أفضل، شارك خبرات حقيقية، وتعرّف على طلاب يبنون نفس المستقبل.",compose:"شارك سؤالاً أو مصدراً أو تجربة…",forYou:"مناسب لك",latest:"الأحدث",questions:"الأسئلة",resources:"المصادر",setup:"اربط قاعدة البيانات لتصبح الحسابات والبيانات مشتركة بين الطلاب.",connect:"الربط",people:"طلاب يستحقون التعرف عليهم",events:"القادم"}};

const load=(k,f)=>{try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}};
const state={
  view:"home", lang:localStorage.getItem("neis-lang")||"en", theme:localStorage.getItem("neis-theme")||"light", styleTheme:localStorage.getItem("neis-style-theme")||"classic", customThemeColor:localStorage.getItem("neis-custom-theme-color")||"#256da8",
  posts:[], saved:[], liked:[], joined:[], following:[], rsvp:[],
  threads:[], activeThread:null, query:"", filter:"Latest",
  discoverFilter:"Recommended", opportunityFilter:"All",
  profile:load("neis-profile-v2",{name:"Eyad",username:"eyad",grade:"Grade 11",campus:"Main Campus",bio:"Curious about physics, technology and design.",interests:"Physics, ICT, Design, AI"})
};
let sb=null,authUser=null,realtimeChannel=null,supabaseAuthSubscription=null,supabaseInitPromise=null;
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const icon=id=>`<svg><use href="#i-${id}"/></svg>`;
const esc=s=>String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]));
const save=()=>{localStorage.setItem("neis-posts-v2",JSON.stringify(state.posts));localStorage.setItem("neis-saved-v2",JSON.stringify(state.saved));localStorage.setItem("neis-liked-v2",JSON.stringify(state.liked));localStorage.setItem("neis-joined-v2",JSON.stringify(state.joined));localStorage.setItem("neis-follow-v2",JSON.stringify(state.following));localStorage.setItem("neis-rsvp-v2",JSON.stringify(state.rsvp));localStorage.setItem("neis-threads-v2",JSON.stringify(state.threads));localStorage.setItem("neis-profile-v2",JSON.stringify(state.profile))};
function toast(msg){const t=$("#toast");t.textContent=msg;t.classList.add("show");clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove("show"),2200)}
function applyPrefs(){document.documentElement.dataset.theme=state.theme;document.documentElement.dataset.styleTheme=state.styleTheme||"classic";const customColor=/^#[0-9a-f]{6}$/i.test(state.customThemeColor||"")?state.customThemeColor:"#256da8",rgb=[customColor.slice(1,3),customColor.slice(3,5),customColor.slice(5,7)].map(x=>parseInt(x,16)),luma=(.299*rgb[0]+.587*rgb[1]+.114*rgb[2]);document.documentElement.style.setProperty("--custom-accent",customColor);document.documentElement.style.setProperty("--custom-accent-contrast",luma>165?"#071923":"#ffffff");document.body.classList.toggle("rtl",state.lang==="ar");document.documentElement.lang=state.lang;document.documentElement.dir=state.lang==="ar"?"rtl":"ltr";localStorage.setItem("neis-theme",state.theme);localStorage.setItem("neis-style-theme",state.styleTheme||"classic");localStorage.setItem("neis-custom-theme-color",customColor);localStorage.setItem("neis-lang",state.lang);try{window.NEISPWA?.syncTheme?.()}catch(_){}}
function nav(v){state.view=v;state.query="";$("#globalSearch").value="";$$("[data-nav]").forEach(b=>b.classList.toggle("active",b.dataset.nav===v));render();scrollTo({top:0,behavior:"smooth"})}
function setupBanner(){if(!authUser)return `<div class="setup-banner"><span class="online-dot"></span><b>Sign in to publish, reply and sync your saved items on every device.</b><button data-action="login">Continue with Google →</button></div>`;return ""}
function avatar(p,large=false){return `<span class="avatar ${large?"large":""}" style="--avatar:${p.color||"#7056d8"}">${esc(p.initials||p.name?.split(" ").map(x=>x[0]).join("").slice(0,2)||"ST")}</span>`}
function postCard(p){const liked=state.liked.includes(p.id),saved=state.saved.includes(p.id);return `<article class="post" data-post="${p.id}">
  <div class="post-top">${avatar(p)}<div class="post-person"><b>${esc(p.user)}</b><small>${esc(p.meta)} · ${esc(p.time)}</small></div><span class="post-kind">${esc(p.kind)}</span></div>
  <h3>${esc(p.title)}</h3><p>${esc(p.body)}</p><div class="tag-row">${p.tags.map(t=>`<span>#${esc(t)}</span>`).join("")}</div>
  <div class="post-actions"><button class="action ${liked?"active":""}" data-action="like" data-id="${p.id}">${icon("heart")}<span>Helpful</span><b>${p.likes+(liked?1:0)}</b></button><button class="action" data-action="comments" data-id="${p.id}">${icon("chat")}<span>Replies</span><b>${p.comments}</b></button><button class="action save ${saved?"active":""}" data-action="save" data-id="${p.id}">${icon("save")}<span>${saved?"Saved":"Save"}</span></button><button class="action" data-action="share" data-id="${p.id}">${icon("share")}<span>Share</span></button></div>
</article>`}
function home(){
  let posts=state.posts.filter(p=>!state.query||(`${p.title} ${p.body} ${p.tags.join(" ")}`).toLowerCase().includes(state.query.toLowerCase()));
  if(state.filter==="Questions")posts=posts.filter(p=>p.kind==="Question"); if(state.filter==="Resources")posts=posts.filter(p=>p.kind==="Resource");
  return `${setupBanner()}<section class="hero"><div class="hero-main"><p class="kicker"><i></i> ${L[state.lang].greet}</p><h1>${L[state.lang].hero}</h1><p>${L[state.lang].sub}</p></div><div class="hero-side"><div class="pulse"><div><strong>128</strong><small>students active today</small></div><span class="pulse-orb"></span></div><div class="profile-meter"><div class="meter-row"><b>Your signal</b><strong>72%</strong></div><small>Complete your profile to improve your matches.</small><div class="bar"><i></i></div></div></div></section>
  <div class="dashboard"><div class="main-column"><div class="composer-bar">${avatar({initials:"EY",color:"#7056d8"})}<button data-action="compose">${L[state.lang].compose}</button><button class="compose" data-action="compose">+</button></div><div class="tabs">${[L[state.lang].forYou,L[state.lang].latest,L[state.lang].questions,L[state.lang].resources].map((x,i)=>`<button class="${state.filter===["For you","Latest","Questions","Resources"][i]?"active":""}" data-filter="${["For you","Latest","Questions","Resources"][i]}">${x}</button>`).join("")}</div><div class="feed">${posts.length?posts.map(postCard).join(""):`<div class="empty"><b>No matching conversations</b><span>Try another search or start the first one.</span></div>`}</div></div>
  <aside class="side-column"><section class="side-card"><h3>${L[state.lang].people}</h3>${seed.people.slice(0,3).map(p=>`<div class="person">${avatar(p)}<div><b>${p.name}</b><small>${p.grade} · ${p.interests.split(" · ")[0]}</small></div><button data-follow="${p.name}">${state.following.includes(p.name)?"✓":"+"}</button></div>`).join("")}</section><section class="side-card"><h3>${L[state.lang].events}</h3>${seed.opportunities.slice(0,3).map(o=>`<div class="event"><span class="date"><strong>${o.day}</strong>${o.month}</span><div><b>${o.title}</b><small>${o.detail}</small></div></div>`).join("")}</section><section class="side-card"><h3>Open threads</h3><div class="topic-cloud">${["#Physics","#Scholarships","#Python","#Volunteering","#Grade11","#Books"].map(x=>`<button data-search="${x.slice(1)}">${x}</button>`).join("")}</div></section></aside></div>`
}
function pageTitle(title,text,action=""){return `<div class="page-title"><div><h1>${title}</h1><p>${text}</p></div>${action}</div>`}
function discover(){let q=state.query.toLowerCase();let people=seed.people.filter(p=>!q||(`${p.name} ${p.grade} ${p.interests}`).toLowerCase().includes(q));if(state.discoverFilter==="Grade 11")people=people.filter(p=>p.grade==="Grade 11");if(state.discoverFilter==="Programming")people=people.filter(p=>p.interests.includes("Programming"));return `${setupBanner()}${pageTitle("Discover people","Find students by grade, campus, interests and skills.")}<div class="tabs">${["Recommended","Grade 11","Same campus","Programming"].map(x=>`<button class="${state.discoverFilter===x?"active":""}" data-discover-filter="${x}">${x}</button>`).join("")}</div><div class="grid-3" style="margin-top:18px">${people.length?people.map(p=>`<article class="module-card">${avatar(p,true)}<h3>${p.name}</h3><p>${p.grade} · ${p.interests}</p><div class="tag-row"><span>NEIS</span><span>${p.interests.split(" · ")[0]}</span></div><button class="primary" data-follow="${p.name}">${state.following.includes(p.name)?"Following ✓":"Follow student"}</button></article>`).join(""):`<div class="empty"><b>No students match this filter</b><span>Choose another filter to keep exploring.</span></div>`}</div>`}
function circles(){return `${setupBanner()}${pageTitle("Circles","Small, focused spaces built around useful conversations.",`<button class="primary" data-action="new-circle">+ New circle</button>`)}<div class="grid-3">${seed.circles.map(c=>`<article class="module-card"><span class="module-icon" style="--tone:${c.color}20;color:${c.color}">${esc(c.code)}</span><h3>${c.name}</h3><p>${c.desc}</p><div class="module-meta"><div class="member-row"><i></i><i style="background:${c.color}"></i><i style="background:var(--coral)"></i></div><span>${c.members.toLocaleString()} members</span></div><button class="primary" data-join="${c.id}">${state.joined.includes(c.id)?"Joined ✓":"Join circle"}</button></article>`).join("")}</div>`}
function opportunities(){let items=seed.opportunities;if(state.opportunityFilter==="Online")items=items.filter(x=>x.detail.includes("Online"));if(state.opportunityFilter==="Competitions")items=items.filter(x=>x.type==="Competition");if(state.opportunityFilter==="Ending soon")items=items.slice(0,2);return `${setupBanner()}${pageTitle("Opportunity board","Competitions, workshops, volunteering and events worth your time.",`<button class="primary" data-action="new-opportunity">+ Share opportunity</button>`)}<div class="tabs">${["All","Ending soon","Online","Competitions"].map(x=>`<button class="${state.opportunityFilter===x?"active":""}" data-opp-filter="${x}">${x}</button>`).join("")}</div><div class="feed" style="margin-top:18px">${items.map(o=>`<article class="opportunity"><span class="opp-date"><b>${o.day}</b>${o.month}</span><div><span class="post-kind" style="margin:0">${o.type}</span><h3>${o.title}</h3><p>${o.detail}</p></div><button class="round-btn ${state.rsvp.includes(o.id)?"active":""}" data-rsvp="${o.id}">${icon("save")}</button></article>`).join("")}</div>`}
function library(){const p=state.posts.filter(x=>state.saved.includes(x.id));return `${pageTitle("Your library","Everything useful you saved for later.")}<div class="feed saved-home-width-feed">${p.length?p.map(postCard).join(""):`<div class="empty"><b>Your library is quiet</b><span>Save a post, resource or opportunity and it will appear here.</span></div>`}</div>`}
function messages(){const t=state.threads.find(x=>x.id===state.activeThread)||state.threads[0];return `<section class="messages"><aside class="thread-list"><div class="thread-head"><h2>Messages</h2><button class="round-btn" data-action="new-message">+</button></div>${state.threads.map(x=>`<button class="thread ${x.id===t.id?"active":""}" data-thread="${x.id}">${avatar(x)}<div><b>${x.name}</b><small>${x.last}</small></div><time>${x.time}</time></button>`).join("")}</aside><div class="chat"><div class="chat-head">${avatar(t)}<div><b>${t.name}</b><small>Active recently</small></div></div><div class="chat-flow">${t.messages.map(m=>`<span class="bubble ${m[0]==="me"?"mine":""}">${esc(m[1])}</span>`).join("")}</div><form class="chat-form" id="chatForm"><input id="chatInput" placeholder="Write a message…" autocomplete="off"><button>→</button></form></div></section>`}
function render(){const V={home,discover,circles,messages,library,opportunities};$("#view").innerHTML=V[state.view]();bindDynamic()}
function requireAccount(){if(authUser)return true;toast("Sign in with Google to use the live platform");googleSignIn();return false}
async function liveToggle(table,id,on){if(!sb||!authUser)return;const match={user_id:authUser.id,post_id:id};const q=on?sb.from(table).insert(match):sb.from(table).delete().match(match);const {error}=await q;if(error)throw error}
function bindDynamic(){
  $$("[data-filter]").forEach(b=>b.onclick=()=>{state.filter=b.dataset.filter;render()});
  $$("[data-follow]").forEach(b=>b.onclick=()=>{const n=b.dataset.follow;state.following=state.following.includes(n)?state.following.filter(x=>x!==n):[...state.following,n];save();render();toast(state.following.includes(n)?"Following student":"Unfollowed")});
  $$("[data-join]").forEach(b=>b.onclick=()=>{const id=b.dataset.join;state.joined=state.joined.includes(id)?state.joined.filter(x=>x!==id):[...state.joined,id];save();render();toast(state.joined.includes(id)?"Circle joined":"Circle left")});
  $$("[data-rsvp]").forEach(b=>b.onclick=()=>{const id=+b.dataset.rsvp;state.rsvp=state.rsvp.includes(id)?state.rsvp.filter(x=>x!==id):[...state.rsvp,id];save();render();toast(state.rsvp.includes(id)?"Saved to your calendar":"Removed")});
  $$("[data-discover-filter]").forEach(b=>b.onclick=()=>{state.discoverFilter=b.dataset.discoverFilter;render()});
  $$("[data-opp-filter]").forEach(b=>b.onclick=()=>{state.opportunityFilter=b.dataset.oppFilter;render()});
  $$("[data-search]").forEach(b=>b.onclick=()=>{$("#globalSearch").value=b.dataset.search;state.query=b.dataset.search;state.view="home";render()});
  $$("[data-thread]").forEach(b=>b.onclick=()=>{state.activeThread=+b.dataset.thread;render()});
  const cf=$("#chatForm");if(cf)cf.onsubmit=e=>{e.preventDefault();const input=$("#chatInput"),v=input.value.trim();if(!v)return;const t=state.threads.find(x=>x.id===state.activeThread);t.messages.push(["me",v]);t.last=v;t.time="now";save();render();toast("Message sent")};
}
function openModal(content,wide=false){$("#modalRoot").innerHTML=`<div class="modal-layer"><button class="backdrop" data-close></button><section class="modal ${wide?"wide":""}">${content}</section></div>`;$$("[data-close]").forEach(b=>b.onclick=closeModal)}
function closeModal(){$("#modalRoot").innerHTML=""}
function compose(kind="Discussion"){
  openModal(`<div class="modal-head"><div><p class="kicker"><i></i>Create</p><h2>Share with NEIS Circle</h2><p>Useful context makes useful conversations.</p></div><button class="close" data-close>×</button></div><form id="composeForm"><div class="row"><label class="field">Type<select id="postKind"><option ${kind==="Discussion"?"selected":""}>Discussion</option><option ${kind==="Question"?"selected":""}>Question</option><option>Resource</option><option>Experience</option></select></label><label class="field">Circle<select id="postCircle"><option>General</option><option>Physics Lab</option><option>Build & Code</option><option>Future Paths</option></select></label></div><label class="field">Title<input id="postTitle" required maxlength="140" placeholder="Make the value clear"></label><label class="field">Details<textarea id="postBody" required rows="7" placeholder="Add context, what you tried, or what others can learn…"></textarea></label><label class="field">Tags<input id="postTags" placeholder="Physics, Grade11, Practical"></label><div class="modal-actions"><button type="button" class="secondary" data-close>Cancel</button><button class="primary">Publish</button></div></form>`);
  $("#composeForm").onsubmit=async e=>{e.preventDefault();const title=$("#postTitle").value.trim(),body=$("#postBody").value.trim(),kind=$("#postKind").value,tags=$("#postTags").value.split(",").map(x=>x.trim()).filter(Boolean).slice(0,5);if(!title||!body)return;if(sb&&!authUser){requireAccount();return}if(sb&&authUser){const {error}=await sb.from("posts").insert({author_id:authUser.id,kind,title,body,tags});if(error){toast(error.message);return}await loadLiveData()}else state.posts.unshift({id:Date.now(),user:state.profile.name,initials:state.profile.name.split(" ").map(x=>x[0]).join("").slice(0,2).toUpperCase(),color:"#006f5b",meta:`${state.profile.grade} · ${state.profile.campus}`,time:"Now",kind,title,body,tags,likes:0,comments:0});save();closeModal();nav("home");toast("Published successfully")};
}
async function comments(id){const p=state.posts.find(x=>x.id===id);let replies=[];if(sb&&authUser){const {data}=await sb.from("comments").select("id,body,created_at,profiles!comments_author_id_fkey(full_name)").eq("post_id",id).order("created_at");replies=data||[]}openModal(`<div class="modal-head"><div><h2>Discussion</h2><p>${esc(p.title)}</p></div><button class="close" data-close>×</button></div><div class="feed">${replies.length?replies.map(r=>`<div class="person">${avatar({name:r.profiles?.full_name||"Student"})}<div><b>${esc(r.profiles?.full_name||"Student")}</b><small>${esc(r.body)}</small></div></div>`).join(""):`<div class="empty"><b>No replies yet</b><span>Start a useful discussion.</span></div>`}</div><form id="commentForm" class="chat-form" style="margin:18px 0 0"><input id="commentInput" required placeholder="Add a useful reply…"><button>→</button></form>`);$("#commentForm").onsubmit=async e=>{e.preventDefault();const body=$("#commentInput").value.trim();if(!body)return;if(sb){if(!requireAccount())return;const {error}=await sb.from("comments").insert({post_id:id,author_id:authUser.id,body});if(error){toast(error.message);return}await loadLiveData()}else{p.comments++;save()}closeModal();render();toast("Reply added")}}
function profile(){
  const p=state.profile;openModal(`<div class="modal-head"><div><h2>Your profile</h2><p>Control what other students can discover about you.</p></div><button class="close" data-close>×</button></div><form id="profileForm"><div class="row"><label class="field">Name<input id="pfName" value="${esc(p.name)}" required></label><label class="field">Username<input id="pfUser" value="${esc(p.username)}" required></label></div><div class="row"><label class="field">Grade<input id="pfGrade" value="${esc(p.grade)}"></label><label class="field">Campus<input id="pfCampus" value="${esc(p.campus)}"></label></div><label class="field">Bio<textarea id="pfBio" rows="4">${esc(p.bio)}</textarea></label><label class="field">Interests<input id="pfInterests" value="${esc(p.interests)}"></label><div class="modal-actions"><button type="button" class="secondary" data-close>Cancel</button><button class="primary">Save profile</button></div></form>`);$("#profileForm").onsubmit=e=>{e.preventDefault();state.profile={name:$("#pfName").value,username:$("#pfUser").value,grade:$("#pfGrade").value,campus:$("#pfCampus").value,bio:$("#pfBio").value,interests:$("#pfInterests").value};save();closeModal();render();toast("Profile updated")}}
function settings(){
  openModal(`<div class="modal-head"><div><h2>Settings</h2><p>Appearance, language, privacy and connection.</p></div><button class="close" data-close>×</button></div><div class="row"><button class="module-card" data-setting="theme"><b>Appearance</b><p>${state.theme==="light"?"Light":"Dark"} mode</p></button><button class="module-card" data-setting="lang"><b>Language</b><p>${state.lang==="en"?"English":"العربية"}</p></button></div><button class="module-card" style="width:100%;margin-top:12px;text-align:start" data-setting="notifications"><b>Notifications</b><p>Push alerts and notification preferences</p></button><button class="module-card" style="width:100%;margin-top:12px;text-align:start" data-action="setup"><b>Online connection</b><p>${sb?"Connected to Supabase":"Demo mode — connect Supabase and Google"}</p></button><button class="secondary" style="margin-top:18px" data-action="reset">Reset local demo data</button>`);$("[data-setting=theme]").onclick=()=>{state.theme=state.theme==="light"?"dark":"light";applyPrefs();settings()};$("[data-setting=lang]").onclick=()=>{state.lang=state.lang==="en"?"ar":"en";applyPrefs();closeModal();render()};$("[data-setting=notifications]").onclick=()=>{if(window.NEISPWA?.openNotificationSettings)window.NEISPWA.openNotificationSettings();else toast("Notification settings are loading. Try again in a moment.")};$("[data-action=reset]").onclick=()=>{["neis-posts-v2","neis-saved-v2","neis-liked-v2","neis-joined-v2","neis-follow-v2","neis-rsvp-v2","neis-threads-v2","neis-profile-v2"].forEach(k=>localStorage.removeItem(k));location.reload()};$("[data-action=setup]").onclick=setup}
const schemaSQL=`-- Run in Supabase SQL Editor
create table profiles (id uuid primary key references auth.users on delete cascade, full_name text, username text unique, grade text, campus text, bio text, interests text[], created_at timestamptz default now());
create table posts (id bigint generated by default as identity primary key, author_id uuid references profiles(id) on delete cascade, kind text not null, title text not null, body text not null, tags text[], created_at timestamptz default now());
create table comments (id bigint generated by default as identity primary key, post_id bigint references posts(id) on delete cascade, author_id uuid references profiles(id) on delete cascade, body text not null, created_at timestamptz default now());
create table messages (id bigint generated by default as identity primary key, sender_id uuid references profiles(id), receiver_id uuid references profiles(id), body text not null, created_at timestamptz default now());
alter table profiles enable row level security; alter table posts enable row level security; alter table comments enable row level security; alter table messages enable row level security;
create policy "members read profiles" on profiles for select to authenticated using (true);
create policy "users update own profile" on profiles for all to authenticated using (auth.uid()=id) with check (auth.uid()=id);
create policy "members read posts" on posts for select to authenticated using (true);
create policy "users create posts" on posts for insert to authenticated with check (auth.uid()=author_id);
create policy "authors manage posts" on posts for update to authenticated using (auth.uid()=author_id);
create policy "authors delete posts" on posts for delete to authenticated using (auth.uid()=author_id);
create policy "members read comments" on comments for select to authenticated using (true);
create policy "users create comments" on comments for insert to authenticated with check (auth.uid()=author_id);
create policy "private messages" on messages for select to authenticated using (auth.uid()=sender_id or auth.uid()=receiver_id);
create policy "send messages" on messages for insert to authenticated with check (auth.uid()=sender_id);`;
function setup(){
  openModal(`<div class="modal-head"><div><h2>OVH production connection</h2><p>Connected to the self-hosted NEIS Circle Supabase backend (${esc(window.NEIS_CONFIG?.supabaseUrl||"https://supabase.neiscircle.site")}).</p></div><button class="close" data-close>×</button></div><label class="field">Allowed school email domain (optional)<input id="sbDomain" placeholder="students.neis.edu" value="${esc(window.NEIS_CONFIG?.allowedEmailDomain||localStorage.getItem("neis-domain")||"")}"></label><div class="module-card" style="margin-top:14px"><b>1. Database schema</b><p>Copy the reference SQL schema if needed for administrative audits.</p><button class="secondary" type="button" id="copySql" style="margin-top:12px">Copy secure SQL schema</button></div><div class="module-card" style="margin-top:12px"><b>2. Google OAuth (PKCE)</b><p>Configured on https://supabase.neiscircle.site. Client secrets stay server-side only.</p><button class="secondary" type="button" id="googleAuth" style="margin-top:12px" ${sb?"":"disabled"}>Continue with Google</button></div><div class="modal-actions"><button class="secondary" type="button" data-close>Cancel</button><button class="primary" id="saveConnection">Save & test connection</button></div>`,true);
  $("#copySql").onclick=async()=>{await navigator.clipboard.writeText(schemaSQL);toast("SQL schema copied")};
  $("#googleAuth").onclick=googleSignIn;
  $("#saveConnection").onclick=async()=>{const d=$("#sbDomain").value.trim();try{localStorage.removeItem("neis-sb-url");localStorage.removeItem("neis-sb-key");localStorage.setItem("neis-domain",d)}catch(_){}if(sb){try{await sb.auth.getSession()}catch(_){}}else await initSupabase();closeModal();render();toast(sb?"Connected successfully":"Connection failed — check the production project")};
}
function newCircle(){
  openModal(`<div class="modal-head"><div><h2>Request a new circle</h2><p>New spaces are reviewed before becoming visible.</p></div><button class="close" data-close>×</button></div><form id="circleForm"><label class="field">Circle name<input id="circleName" required placeholder="Example: Astronomy Club"></label><label class="field">Purpose<textarea id="circlePurpose" required rows="5" placeholder="What useful conversations will happen here?"></textarea></label><label class="field">Proposed rules<textarea id="circleRules" rows="3" placeholder="Be respectful, stay on topic…"></textarea></label><div class="modal-actions"><button type="button" class="secondary" data-close>Cancel</button><button class="primary">Submit request</button></div></form>`);
  $("#circleForm").onsubmit=e=>{e.preventDefault();closeModal();toast("Circle request submitted for review")}
}
function loadSupabaseLibrary(){
  if(window.supabase?.createClient)return Promise.resolve(true);
  if(window.__neisSupabaseLoader)return window.__neisSupabaseLoader;
  const sources=[
    "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.2",
    "https://unpkg.com/@supabase/supabase-js@2.117.2"
  ];
  window.__neisSupabaseLoader=(async()=>{
    for(const src of sources){
      if(window.supabase?.createClient)return true;
      try{
        await new Promise((resolve,reject)=>{
          const existing=[...document.scripts].find(s=>s.src===src);
          if(existing){
            if(window.supabase?.createClient){resolve();return}
            existing.addEventListener("load",resolve,{once:true});
            existing.addEventListener("error",reject,{once:true});
            setTimeout(()=>window.supabase?.createClient?resolve():reject(new Error("Supabase CDN timeout")),4500);
            return;
          }
          const script=document.createElement("script");
          script.src=src;
          script.async=true;
          script.crossOrigin="anonymous";
          script.onload=resolve;
          script.onerror=reject;
          document.head.appendChild(script);
          setTimeout(()=>window.supabase?.createClient?resolve():reject(new Error("Supabase CDN timeout")),4500);
        });
      }catch(error){console.warn("[NEIS] Supabase library source failed",src,error)}
    }
    return !!window.supabase?.createClient;
  })().finally(()=>{window.__neisSupabaseLoader=null});
  return window.__neisSupabaseLoader;
}
// Preserve the callback in memory until Supabase finishes initialization;
// never save access/refresh/provider tokens in logs or project data.
const neisOAuthCallbackTokens=(()=>{
  try{
    const params=new URLSearchParams(location.hash.replace(/^#/,''));
    const access_token=params.get('access_token');
    const refresh_token=params.get('refresh_token');
    return access_token&&refresh_token?{access_token,refresh_token}:null;
  }catch(_){return null}
})();
const neisOAuthCallbackCode=(()=>{
  try{return new URL(location.href).searchParams.get('code')||null}catch(_){return null}
})();
window.__NEISOAuthCallbackPending=!!neisOAuthCallbackTokens || !!neisOAuthCallbackCode;

function neisClearOAuthCallbackUrl(){
  try{
    const url=new URL(location.href);
    const keys=['access_token','refresh_token','provider_token','provider_refresh_token','token_type','expires_in','expires_at','sb','code'];
    keys.forEach(key=>url.searchParams.delete(key));
    if(neisOAuthCallbackTokens)url.hash='';
    history.replaceState(history.state,'',url.pathname+url.search+url.hash);
  }catch(_){}
}
async function neisRecoverImplicitOAuth(client){
  if(!neisOAuthCallbackTokens)return null;
  try{
    let timer;
    const recovery=await Promise.race([
      client.auth.setSession(neisOAuthCallbackTokens),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('oauth_recovery_timeout')),12000)})
    ]).finally(()=>clearTimeout(timer));
    if(recovery?.error)throw recovery.error;
    const session=recovery?.data?.session||null;
    if(session?.user){
      window.__NEISOAuthCallbackPending=false;
      neisClearOAuthCallbackUrl();
      return session;
    }
  }catch(error){
    // Status/code only; never log a callback token or any OAuth URL.
    const code=String(error?.code||'');
    const safe=/^[a-z_]{1,48}$/.test(code)?code:'unknown';
    const status=Number(error?.status);
    window.__NEISOAuthRecoveryReason='oauth_'+safe+(status>=400&&status<=599?'_'+status:'');
    console.warn('[NEIS OAuth] session recovery failed:',window.__NEISOAuthRecoveryReason);
  }
  window.__NEISOAuthCallbackPending=false;
  neisClearOAuthCallbackUrl();
  window.__NEISOAuthRecoveryFailed=true;
  return null;
}
// The PKCE callback is deliberately consumed exactly once by this app.
// Supabase automatic URL detection remains disabled only while ?code= exists.
async function neisRecoverPKCEOAuth(client){
  if(!neisOAuthCallbackCode)return null;
  let timer;
  try{
    // Auth codes are useless without the original same-origin PKCE verifier.
    // Check only its presence; never print or expose its contents.
    const verifierKey=String(client.auth.storageKey||'')+'-code-verifier';
    const verifier=await Promise.resolve(neisAuthStorage.getItem(verifierKey));
    if(!client.auth.storageKey||typeof verifier!=='string'||verifier.length<43){
      const missing=new Error('PKCE verifier unavailable in originating browser storage');
      missing.code='verifier_missing';
      throw missing;
    }
    const response=await Promise.race([
      client.auth.exchangeCodeForSession(neisOAuthCallbackCode),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('oauth_pkce_timeout')),15000)})
    ]).finally(()=>clearTimeout(timer));
    if(response?.error)throw response.error;
    const session=response?.data?.session||null;
    if(!session?.user)throw new Error('oauth_session_missing');
    window.__NEISOAuthCallbackPending=false;
    window.__NEISOAuthRecoveryFailed=false;
    window.__NEISOAuthRecoveryReason='';
    neisClearOAuthCallbackUrl();
    return session;
  }catch(error){
    const raw=String(error?.code||'');
    let category=/^[a-z_]{1,48}$/.test(raw)?raw:'exchange_failed';
    // Never display OAuth codes, verifier contents, exception messages or URLs.
    if(category==='exchange_failed'&&/code verifier|flow state|pkce/i.test(String(error?.message||'')))category='verifier_missing';
    if(category==='exchange_failed'&&/oauth_pkce_timeout/.test(String(error?.message||'')))category='exchange_timeout';
    const status=Number(error?.status);
    window.__NEISOAuthRecoveryReason='oauth_'+category+(status>=400&&status<=599?'_'+status:'');
    window.__NEISOAuthRecoveryFailed=true;
    console.warn('[NEIS OAuth] PKCE exchange failed:',window.__NEISOAuthRecoveryReason);
    return null;
  }finally{
    clearTimeout(timer);
    window.__NEISOAuthCallbackPending=false;
    neisClearOAuthCallbackUrl();
  }
}
const NEIS_AUTH_STAY_KEY='neis-auth-stay-signed-in';
function neisStaySignedIn(){
  return localStorage.getItem(NEIS_AUTH_STAY_KEY)!=='0';
}
function neisAuthStores(){
  return neisStaySignedIn()
    ? {primary:localStorage,secondary:sessionStorage}
    : {primary:sessionStorage,secondary:localStorage};
}
function neisSetStaySignedIn(enabled){
  try{localStorage.setItem(NEIS_AUTH_STAY_KEY,enabled?'1':'0')}catch(_){}
  const {primary,secondary}=neisAuthStores();
  try{
    const keys=[];
    for(let i=0;i<secondary.length;i++){
      const key=secondary.key(i);
      if(key&&((key.startsWith('sb-')&&key.includes('-auth-token'))||key.includes('supabase.auth')))keys.push(key);
    }
    keys.forEach(key=>{
      const value=secondary.getItem(key);
      if(value!==null){primary.setItem(key,value);secondary.removeItem(key)}
    });
  }catch(_){}
}
window.NEISSetStaySignedIn=neisSetStaySignedIn;
const neisAuthStorage={
  getItem(key){
    const {primary,secondary}=neisAuthStores();
    try{
      const direct=primary.getItem(key);
      if(direct!==null)return direct;
      const fallback=secondary.getItem(key);
      if(fallback!==null){
        try{primary.setItem(key,fallback);secondary.removeItem(key)}catch(_){}
        return fallback;
      }
      return null;
    }catch(_){
      try{return secondary.getItem(key)}catch(__){return null}
    }
  },
  setItem(key,value){
    const {primary,secondary}=neisAuthStores();
    try{
      primary.setItem(key,value);
      secondary.removeItem(key);
    }catch(_){
      try{secondary.setItem(key,value)}catch(__){}
    }
  },
  removeItem(key){
    try{localStorage.removeItem(key)}catch(_){}
    try{sessionStorage.removeItem(key)}catch(_){}
  }
};

function neisInitialSessionWithTimeout(client,ms=7000){
  let timer=0;
  return Promise.race([
    Promise.resolve().then(()=>client.auth.getSession()),
    new Promise((_,reject)=>{
      timer=setTimeout(()=>{
        const error=new Error('auth_initial_session_timeout');
        error.code='auth_initial_session_timeout';
        reject(error);
      },ms);
    })
  ]).finally(()=>clearTimeout(timer));
}
async function initSupabase(){
  try{
    localStorage.removeItem("neis-sb-key");
    localStorage.removeItem("neis-sb-url");
  }catch(_){}
  if(sb)return true;
  if(supabaseInitPromise)return supabaseInitPromise;
  supabaseInitPromise=(async()=>{
    const config=window.NEIS_CONFIG||{};const u=config.supabaseUrl||"https://supabase.neiscircle.site",k=config.supabaseAnonKey;
    if(!u||!k)return false;
    if(!window.supabase?.createClient){
      const loaded=await loadSupabaseLibrary();
      if(!loaded)return false;
    }
    try{
      sb=window.supabase.createClient(u,k,{
        auth:{
          persistSession:true,
          autoRefreshToken:true,
          // PKCE exchanges a short-lived one-time authorization code, not
          // tokens in the address bar. Let supabase-js handle ?code= natively.
          // Keep one legacy implicit-fragment recovery path for in-flight logins.
          flowType:'pkce',
          detectSessionInUrl:!neisOAuthCallbackTokens && !neisOAuthCallbackCode,
          storage:neisAuthStorage
        }
      });
      let oauthSession=null;
      window.__NEISInitialSessionRestoreCompleted=false;
      window.__NEISInitialSessionRestoreTimedOut=false;
      if(neisOAuthCallbackTokens){
        oauthSession=await neisRecoverImplicitOAuth(sb);
      }else if(neisOAuthCallbackCode){
        oauthSession=await neisRecoverPKCEOAuth(sb);
      }else{
        try{
          const initial=await neisInitialSessionWithTimeout(sb,7000);
          if(initial?.error)throw initial.error;
          oauthSession=initial?.data?.session||null;
        }catch(error){
          if(error?.code!=='auth_initial_session_timeout')throw error;
          window.__NEISInitialSessionRestoreTimedOut=true;
          oauthSession=null;
          console.warn('[NEIS] initial auth session restoration timed out; continuing with sign-in available');
        }
      }
      window.__NEISInitialSessionRestoreCompleted=true;
      authUser=oauthSession?.user||null;
      if(oauthSession?.user){
        window.__NEISOAuthCallbackPending=false;
        if(neisOAuthCallbackTokens)neisClearOAuthCallbackUrl();
        // The PKCE callback is resolved during client initialization.
        // Do not initiate another code exchange.
      }
      if(!supabaseAuthSubscription){
        const listener=sb.auth.onAuthStateChange((event,session)=>{
          // Keep this callback synchronous: Supabase Auth can deadlock when a
          // database request is awaited from inside its auth-state callback.
          let shouldResumeAuthBootstrap=false;
          if(session?.user){
            const lateInitialSession=event==='INITIAL_SESSION'&&window.__NEISInitialSessionRestoreTimedOut===true;
            authUser=session.user;
            window.__NEISOAuthCallbackPending=false;
            window.__NEISInitialSessionRestoreTimedOut=false;
            // A late Auth event can arrive after v4Init already rendered the
            // signed-out screen. Re-run the profile/onboarding gate instead of
            // loading feed data and calling render() with onboardingComplete=null.
            shouldResumeAuthBootstrap=lateInitialSession ||
              (state.onboardingComplete===null &&
               ['INITIAL_SESSION','SIGNED_IN','USER_UPDATED','TOKEN_REFRESHED'].includes(event));
            if(shouldResumeAuthBootstrap){
              setTimeout(()=>{
                const resume=window.__NEISResumeAuthBootstrap;
                if(typeof resume!=='function'){
                  console.error('[NEIS] Auth bootstrap resume handler is unavailable');
                  return;
                }
                Promise.resolve().then(()=>resume()).catch(error=>
                  console.error('[NEIS] late Auth bootstrap failed',error)
                );
              },0);
            }
          }else if(event==='SIGNED_OUT'){
            authUser=null;
          }
          if(event==='INITIAL_SESSION'||event==='TOKEN_REFRESHED')return;
          if(authUser&&(event==='SIGNED_IN'||event==='USER_UPDATED')&&!shouldResumeAuthBootstrap){
            setTimeout(()=>{
              Promise.resolve().then(()=>loadLiveData()).then(()=>{
                if(typeof render==='function')render();
              }).catch(error=>console.error('[NEIS] deferred auth hydration failed',error));
            },0);
          }else if(!shouldResumeAuthBootstrap&&typeof render==='function'){
            setTimeout(()=>render(),0);
          }
        });
        supabaseAuthSubscription=listener?.data?.subscription||true;
      }
      return true;
    }catch(e){
      console.error("[NEIS] Supabase initialization failed",e);
      sb=null;authUser=null;
      return false;
    }
  })();
  try{return await supabaseInitPromise}finally{supabaseInitPromise=null}
}
async function loadLiveData(){
  if(!sb||!authUser)return;
  const [postRes,commentRes,reactionRes,bookmarkRes,profileRes]=await Promise.all([
    sb.from("posts").select("id,kind,title,body,tags,created_at,author_id,profiles!posts_author_id_fkey(full_name,grade,campus,avatar_url)").order("created_at",{ascending:false}),
    sb.from("comments").select("post_id"),sb.from("reactions").select("post_id,user_id"),sb.from("bookmarks").select("post_id,user_id").eq("user_id",authUser.id),
    sb.from("profiles").select("full_name,username,grade,campus,bio,interests,avatar_url").eq("id",authUser.id).maybeSingle()
  ]);
  if(postRes.error){console.error(postRes.error);return}
  const commentCount={},reactionCount={};(commentRes.data||[]).forEach(x=>commentCount[x.post_id]=(commentCount[x.post_id]||0)+1);(reactionRes.data||[]).forEach(x=>reactionCount[x.post_id]=(reactionCount[x.post_id]||0)+1);
  state.posts=(postRes.data||[]).map(p=>{const n=p.profiles?.full_name||"NEIS Student";return {id:p.id,author_id:p.author_id,avatar_url:p.profiles?.avatar_url||"",user:n,initials:n.split(" ").map(x=>x[0]).join("").slice(0,2).toUpperCase(),color:"#006f5b",meta:[p.profiles?.grade,p.profiles?.campus].filter(Boolean).join(" · ")||"NEIS Circle",time:new Date(p.created_at).toLocaleDateString(),kind:p.kind,title:p.title,body:p.body,tags:p.tags||[],likes:reactionCount[p.id]||0,comments:commentCount[p.id]||0}});
  state.liked=(reactionRes.data||[]).filter(x=>x.user_id===authUser.id).map(x=>x.post_id);state.saved=(bookmarkRes.data||[]).map(x=>x.post_id);
  if(profileRes.data){const p=profileRes.data;state.profile={name:p.full_name||authUser.user_metadata?.full_name||"Student",username:p.username||"",grade:p.grade||"",campus:p.campus||"",bio:p.bio||"",interests:(p.interests||[]).join(", "),avatar_url:p.avatar_url||""}}
  save();
  if(realtimeChannel)await sb.removeChannel(realtimeChannel);realtimeChannel=sb.channel("neis-live").on("postgres_changes",{event:"*",schema:"public",table:"posts"},async()=>{await loadLiveData();render()}).on("postgres_changes",{event:"*",schema:"public",table:"comments"},async()=>{await loadLiveData();render()}).subscribe();
}
async function googleSignIn(){
  if(!sb)await initSupabase();
  if(!sb){if(typeof toast==="function")toast("Could not connect to NEIS Circle. Please refresh and try again.");return}
  try{
    // Capture the authorization URL first, so the verifier is durably stored
    // before leaving this exact browser origin for Google.
    const {data,error}=await sb.auth.signInWithOAuth({
      provider:"google",
      options:{redirectTo:location.origin+location.pathname,skipBrowserRedirect:true}
    });
    if(error)throw error;
    const url=new URL(data?.url||'');
    if(url.protocol!=='https:'||url.hostname!=='supabase.neiscircle.site'||url.pathname!=='/auth/v1/authorize'){
      const unsafe=new Error('OAuth authorization URL invalid');
      unsafe.code='authorize_url_invalid';
      throw unsafe;
    }
    const verifierKey=String(sb.auth.storageKey||'')+'-code-verifier';
    const verifier=await Promise.resolve(neisAuthStorage.getItem(verifierKey));
    if(!sb.auth.storageKey||typeof verifier!=='string'||verifier.length<43){
      const missing=new Error('OAuth PKCE verifier did not persist');
      missing.code='verifier_not_saved';
      throw missing;
    }
    location.assign(url.href);
  }catch(error){
    const raw=String(error?.code||'');
    const reason=/^[a-z_]{1,48}$/.test(raw)?raw:'authorize_failed';
    window.__NEISOAuthRecoveryReason='oauth_'+reason;
    window.__NEISOAuthRecoveryFailed=true;
    if(typeof authScreen==='function')authScreen();
    if(typeof toast==='function')toast('Google sign-in could not start ('+window.__NEISOAuthRecoveryReason+').');
  }
}
document.addEventListener("click",async e=>{
  const n=e.target.closest("[data-nav]");if(n){nav(n.dataset.nav);return}
  const a=e.target.closest("[data-action]");if(a){const x=a.dataset.action;
    if(x==="compose")compose(); if(x==="theme"){state.theme=state.theme==="light"?"dark":"light";applyPrefs()}
    if(x==="language"){state.lang=state.lang==="en"?"ar":"en";applyPrefs();render()} if(x==="profile")profile(); if(x==="settings")settings();
    if(x==="refresh-app"){a.disabled=true;a.classList.add("is-refreshing");requestAnimationFrame(()=>location.reload());return}
    if(x==="notifications")nav("notifications");
    if(x==="setup")setup(); if(x==="login")googleSignIn(); if(x==="new-circle")newCircle(); if(x==="new-opportunity")compose("Resource"); if(x==="new-message"&&typeof openNewConversation==="function")openNewConversation()
    if(x==="like"||x==="save"||x==="comments"||x==="share"){const id=a.dataset.id;if(x==="comments"){comments(id);return}if(x==="share"){await navigator.clipboard.writeText(location.origin+location.pathname+`#/post/${id}`);toast("Link copied");return}if(sb&&!requireAccount())return;try{if(x==="like"){const on=!state.liked.map(String).includes(String(id));await liveToggle("reactions",id,on);state.liked=on?[...state.liked,id]:state.liked.filter(y=>String(y)!==String(id))}if(x==="save"){const on=!state.saved.map(String).includes(String(id));await liveToggle("bookmarks",id,on);state.saved=on?[...state.saved,id]:state.saved.filter(y=>String(y)!==String(id))}save();render()}catch(err){toast(err.message||"Could not sync this action")}}
    return
  }
  if(e.target.closest("[data-close]"))closeModal()
});
$("#globalSearch").addEventListener("input",e=>{state.query=e.target.value});
document.addEventListener("keydown",e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){e.preventDefault();$("#globalSearch").focus()}if(e.key==="Escape")closeModal()});
/* Supabase starts after every enhancement layer is registered (v4Init below). */
applyPrefs();

window.addEventListener('hashchange',lockDocumentTitle);window.addEventListener('popstate',lockDocumentTitle);window.addEventListener('DOMContentLoaded',lockDocumentTitle);lockDocumentTitle();
