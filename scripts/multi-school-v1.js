/* NEIS Circle — multi-school and university support. Loaded after existing feature layers. */
(function(){
  'use strict';
  if(window.__NEIS_MULTI_SCHOOL_V1)return;
  window.__NEIS_MULTI_SCHOOL_V1=true;
  const DEFAULT_SCHOOL='NEIS';
  const text=(en,ar)=>state.lang==='ar'?ar:en;
  const clean=value=>String(value??'').replace(/\s+/g,' ').trim();
  const schoolOf=p=>clean(p?.school_name||p?.schoolName)||DEFAULT_SCHOOL;
  const branchOf=p=>clean(p?.branch||p?.campus);
  const gradeOf=p=>clean(p?.grade);
  const setSchoolState=p=>{if(!p)return;p.school_name=schoolOf(p)};
  state.profile.school_name=schoolOf(state.profile);

  function schoolField(id,value,required=true){
    return `<label class="field">${text('School / University','المدرسة / الجامعة')}<input id="${id}" value="${esc(value||DEFAULT_SCHOOL)}" maxlength="120" required="${required?'required':''}" list="neisSchoolSuggestions" placeholder="${text('NEIS or your school / university','NEIS أو اسم مدرستك / جامعتك')}"><small>${text('NEIS is selected by default. You can enter any school or university.','NEIS محددة افتراضيًا، ويمكنك كتابة اسم أي مدرسة أو جامعة.')}</small><datalist id="neisSchoolSuggestions"><option value="NEIS"></option></datalist></label>`;
  }
  function gradeField(id,value){
    return `<label class="field">${text('Grade / Year','الصف / السنة الدراسية')}<input id="${id}" value="${esc(value||'')}" maxlength="60" required placeholder="${text('e.g. Grade 11, Year 2, Undergraduate','مثال: Grade 11 أو Year 2 أو Undergraduate')}"></label>`;
  }
  function branchField(id,value){
    const branches=(window.NEIS_BRANCHES||[]).map(x=>`<option value="${esc(x)}"></option>`).join('');
    return `<label class="field">${text('Branch / Campus (optional)','الفرع / الحرم الجامعي (اختياري)')}<input id="${id}" value="${esc(value||'')}" maxlength="100" list="neisBranchSuggestions" placeholder="${text('e.g. El-Sadat (leave blank if not applicable)','مثال: El-Sadat (اتركه فارغًا إن لم ينطبق)')}"><datalist id="neisBranchSuggestions">${branches}</datalist></label>`;
  }
  function profilePayload(prefix){
    const school=clean(document.getElementById(prefix+'School')?.value)||DEFAULT_SCHOOL;
    return {school_name:school,grade:clean(document.getElementById(prefix+'Grade')?.value),branch:clean(document.getElementById(prefix+'Branch')?.value),campus:clean(document.getElementById(prefix+'Branch')?.value)};
  }
  function updateOwnState(payload){
    state.profile={...state.profile,school_name:payload.school_name,grade:payload.grade,branch:payload.branch,campus:payload.campus};
    const own=(state.members||[]).find(p=>String(p.id)===String(authUser?.id));
    if(own)Object.assign(own,payload);
    (state.posts||[]).forEach(post=>{if(String(post.author_id)===String(authUser?.id))post.meta=authorMeta(own||state.profile)});
  }

  onboardingScreen=function(){
    document.body.classList.remove('app-ready');
    const name=state.profile?.name||'';
    authRoot.innerHTML=`<section class="onboard-shell"><div class="onboard-head"><div><span class="onboard-step">${text('STEP 2 OF 2','الخطوة ٢ من ٢')}</span><h1>${text('Complete your student profile','أكمل ملفك الشخصي')}</h1><p>${text('Join students from NEIS and other schools or universities.','انضم لطلاب NEIS والمدارس والجامعات الأخرى.')}</p></div><div class="auth-tools"><button data-auth-lang>${state.lang==='ar'?'EN':'AR'}</button><button data-onboard-signout>${text('Sign out','خروج')}</button></div></div><form id="onboardForm"><div class="onboard-grid"><label class="field">${text('Full name','الاسم الكامل')}<input id="obName" value="${esc(name)}" required maxlength="80"></label><label class="field">${text('Username','اسم المستخدم')}<input id="obUsername" value="${esc(state.profile.username||'')}" required maxlength="30" placeholder="eyad_ahmed" pattern="[A-Za-z0-9_]{3,30}"></label>${gradeField('obGrade',state.profile.grade)}${schoolField('obSchool',schoolOf(state.profile))}${branchField('obBranch',branchOf(state.profile))}<label class="field wide">${text('Interests','الاهتمامات')}<input id="obInterests" value="${esc(state.profile.interests||'')}" placeholder="Physics, Design, Robotics"></label></div><div id="onboardError" class="form-error hidden"></div><div class="modal-actions"><button id="completeProfile" class="primary">${text('Enter NEIS Circle','دخول NEIS Circle')}</button></div></form></section>`;
    authRoot.querySelector('[data-auth-lang]').onclick=()=>{state.lang=state.lang==='ar'?'en':'ar';applyPrefs();onboardingScreen()};
    authRoot.querySelector('[data-onboard-signout]').onclick=signOut;
    authRoot.querySelector('#onboardForm').onsubmit=saveOnboarding;
  };

  saveOnboarding=async function(event){
    event.preventDefault();
    const button=$('#completeProfile'),errorBox=$('#onboardError'),username=$('#obUsername').value.trim().toLowerCase();
    if(!/^[a-z0-9_]{3,30}$/.test(username)){errorBox.textContent=text('Username must be 3–30 letters, numbers or underscores.','اسم المستخدم يجب أن يكون من ٣ إلى ٣٠ حرفًا أو رقمًا أو شرطة سفلية.');errorBox.classList.remove('hidden');return}
    const extra=profilePayload('ob');
    if(!extra.grade){errorBox.textContent=text('Enter your grade or university year.','أدخل صفك أو سنتك الجامعية.');errorBox.classList.remove('hidden');return}
    button.disabled=true;button.textContent=text('Saving…','جارٍ الحفظ…');
    const payload={full_name:$('#obName').value.trim(),username,...extra,interests:$('#obInterests').value.split(',').map(x=>x.trim()).filter(Boolean),onboarding_complete:true};
    let result=await sb.from('profiles').update(payload).eq('id',authUser.id).select('id,onboarding_complete');
    if(!result.error&&(!result.data||!result.data.length))result=await sb.from('profiles').insert({id:authUser.id,...payload,role:'student'}).select('id,onboarding_complete');
    if(result.error){errorBox.textContent=result.error.code==='23505'?text('This username is already taken.','اسم المستخدم مستخدم بالفعل.'):window.neisFriendlyError?.(result.error,'complete your profile')||text('Could not save your profile. Please try again.','تعذر حفظ الملف الشخصي. حاول مرة أخرى.');errorBox.classList.remove('hidden');button.disabled=false;button.textContent=text('Enter NEIS Circle','دخول NEIS Circle');return}
    state.onboardingComplete=true;state.profile={...state.profile,name:payload.full_name,username,grade:payload.grade,school_name:payload.school_name,branch:payload.branch,campus:payload.campus,interests:payload.interests.join(', ')};
    await loadLiveData();render();toast(text('Profile completed — welcome!','اكتمل ملفك — أهلًا بك!'));
  };

  profile=function(){
    const p=state.profile;
    openModal(`<div class="modal-head"><div><div class="identity-line"><h2>${text('Your profile','ملفك الشخصي')}</h2>${state.isAdmin?'<span class="badge-admin">Administrator</span>':''}</div><p>${text('Your school, grade and campus help students connect across institutions.','تساعد المدرسة والصف والفرع الطلاب على التواصل بين المؤسسات التعليمية.')}</p></div><button class="close" data-close>×</button></div><form id="profileFormPlus"><div class="row"><label class="field">${text('Name','الاسم')}<input id="pfName" value="${esc(p.name)}" required></label><label class="field">${text('Username','اسم المستخدم')}<input id="pfUser" value="${esc(p.username)}" required pattern="[A-Za-z0-9_]{3,30}"></label></div><div class="row">${gradeField('pfGrade',p.grade)}${schoolField('pfSchool',schoolOf(p))}</div>${branchField('pfBranch',branchOf(p))}<label class="field">${text('Bio','نبذة')}<textarea id="pfBio" rows="4">${esc(p.bio)}</textarea></label><label class="field">${text('Interests','الاهتمامات')}<input id="pfInterests" value="${esc(p.interests)}"></label><div class="neis-avatar-profile-field"><div><b>${text('Profile illustration','الصورة الرمزية')}</b><small>${text('Choose from illustrations only — no photo uploads','اختر من الرسومات فقط — بدون رفع صور')}</small></div><button type="button" class="secondary" data-edit-illustration>${text('Browse illustrations','تصفح الرسومات')}</button></div><div class="modal-actions"><button type="button" class="secondary" data-close>${text('Cancel','إلغاء')}</button><button class="primary">${text('Save profile','حفظ الملف الشخصي')}</button></div></form>`);
    $('#profileFormPlus').onsubmit=async e=>{e.preventDefault();const username=$('#pfUser').value.trim().toLowerCase();if(!/^[a-z0-9_]{3,30}$/.test(username)){toast(text('Invalid username.','اسم المستخدم غير صالح.'));return}const extra=profilePayload('pf');if(!extra.grade){toast(text('Enter your grade or university year.','أدخل صفك أو سنتك الجامعية.'));return}const payload={full_name:$('#pfName').value.trim(),username,...extra,bio:$('#pfBio').value.trim(),interests:$('#pfInterests').value.split(',').map(x=>x.trim()).filter(Boolean),onboarding_complete:true};const {error}=await sb.from('profiles').update(payload).eq('id',authUser.id);if(error){toast(window.neisFriendlyError?.(error,'save your profile')||text('Could not save profile.','تعذر حفظ الملف الشخصي.'));return}try{window.NEISProfileCache?.clear?.(authUser.id)}catch(_){}updateOwnState(payload);state.profile={...state.profile,name:payload.full_name,username,grade:payload.grade,school_name:payload.school_name,branch:payload.branch,campus:payload.campus,bio:payload.bio,interests:payload.interests.join(', ')};closeModal();render();toast(text('Profile updated.','تم تحديث الملف الشخصي.'))};
  };

  const baseLoad=loadLiveData;
  loadLiveData=async function(){
    await baseLoad();
    if(!sb||!authUser)return;
    const {data,error}=await sb.from('profiles').select('id,school_name,grade,branch,campus').limit(2000);
    if(error){console.warn('[multi-school] directory enrichment unavailable',error);return}
    const byId=new Map((data||[]).map(p=>[String(p.id),p]));
    state.members=(state.members||[]).map(p=>({...p,...(byId.get(String(p.id))||{}),school_name:schoolOf(byId.get(String(p.id))||p)}));
    const own=byId.get(String(authUser.id));if(own){state.profile.school_name=schoolOf(own);state.profile.branch=own.branch||state.profile.branch;state.profile.grade=own.grade||state.profile.grade}
    (state.posts||[]).forEach(post=>{const author=byId.get(String(post.author_id));if(author)post.meta=authorMeta(author)});
  };

  function authorMeta(p){return [schoolOf(p),gradeOf(p),branchOf(p)].filter(Boolean).join(' · ')}
  window.authorMeta=authorMeta;
  window.NEISAuthorMeta=authorMeta;
  const oldAuthorMeta=window.NEISAuthorMeta;
  if(typeof authorMeta==='function')window.NEISAuthorMeta=authorMeta;
  const oldProfileView=profileView;
  profileView=function(){
    const p=profileData(state.activeProfileId);
    if(!p)return oldProfileView();
    const html=oldProfileView();
    const line=`<p class="multi-school-profile-meta">${esc([schoolOf(p),gradeOf(p),branchOf(p)].filter(Boolean).join(' · '))}</p>`;
    return html.replace(/<p>@[^<]*<\/p>/,match=>match+line);
  };
  const baseDiscover=discover;
  discover=function(){
    const originalFilter=state.discoverSchoolFilter||'All schools';
    const schools=[...new Set((state.members||[]).map(schoolOf))].sort((a,b)=>a.localeCompare(b));
    const query=normalizeSearch(state.query);
    let people=(state.members||[]).filter(p=>matchesSearch(query,p.full_name,p.username,p.grade,p.branch,p.school_name,p.interests));
    if(originalFilter!=='All schools')people=people.filter(p=>schoolOf(p)===originalFilter);
    const options=['All schools',...schools].map(s=>`<option value="${esc(s)}" ${originalFilter===s?'selected':''}>${esc(s)}</option>`).join('');
    return `${pageTitle(text('Discover students','اكتشف الطلاب'),text('Meet students from NEIS, other schools and universities.','تعرّف على طلاب NEIS والمدارس والجامعات الأخرى.'))}<div class="multi-school-filters"><label class="field"><span>${text('School / University','المدرسة / الجامعة')}</span><select id="discoverSchoolFilter">${options}</select></label></div><div class="grid-3" style="margin-top:18px">${people.length?people.map(p=>`<article class="module-card" data-open-profile="${esc(p.id)}">${profileAvatar(p,true)}<h3>${esc(p.full_name||'Student')}</h3><div class="identity-line"><span class="post-kind">${esc(gradeOf(p))}</span><span class="branch-tag">${esc(schoolOf(p))}</span></div>${branchOf(p)?`<small>${esc(branchOf(p))}</small>`:''}<p>${esc((p.interests||[]).join(' · '))}</p><button class="primary" data-v6-follow="${esc(p.id)}">${isFollowing(p.id)?text('Following ✓','تتم المتابعة ✓'):text('Follow student','متابعة الطالب')}</button></article>`).join(''):emptyState(text('No students match','لا يوجد طلاب مطابقون'),text('Try another search or school filter.','جرّب بحثًا أو فلتر مدرسة آخر.'))}</div>`;
  };
  document.addEventListener('change',event=>{if(event.target?.id==='discoverSchoolFilter'){state.discoverSchoolFilter=event.target.value;render()}});
  const oldConnectionsView=connectionsView;
  connectionsView=function(){
    const html=oldConnectionsView();
    return html.replace(/p\.branch,p\.interests/g,'p.branch,p.school_name,p.interests');
  };
  const oldPostCard=postCard;
  postCard=function(post){const author=(state.members||[]).find(p=>String(p.id)===String(post.author_id));return oldPostCard({...post,meta:author?authorMeta(author):post.meta})};
  const oldArticleCard=articleCard;
  articleCard=function(article){return oldArticleCard({...article,author:article.author?{...article.author,school_name:schoolOf(article.author)}:article.author})};
  const oldGalleryCard=galleryCard;
  galleryCard=function(item){return oldGalleryCard({...item,author:item.author?{...item.author,school_name:schoolOf(item.author)}:item.author})};
  const oldPerformSearch=performSearch;
  performSearch=async function(query,renderAfter=true){
    await oldPerformSearch(query,renderAfter);
    const term=clean(query);if(term.length<2||!sb)return;
    const {data,error}=await sb.from('profiles').select('id,full_name,username,grade,branch,school_name,bio,interests').ilike('school_name','%'+term.replace(/[%_]/g,'')+'%').limit(25);
    if(error||!data?.length)return;
    const rows=data.map(p=>({type:'profile',id:String(p.id),title:p.full_name||'Student',subtitle:[p.username?'@'+p.username:'',p.grade,schoolOf(p),branchOf(p)].filter(Boolean).join(' · '),preview:p.bio||(p.interests||[]).join(' · '),created_at:null,relevance:65}));
    const map=new Map((state.searchResults||[]).map(x=>[x.type+':'+x.id,x]));rows.forEach(x=>map.set(x.type+':'+x.id,{...map.get(x.type+':'+x.id),...x}));
    state.searchResults=[...map.values()].sort((a,b)=>Number(b.relevance||0)-Number(a.relevance||0)).slice(0,80);
    if(state.view==='search'&&normalize(state.query)===normalize(query))render();
  };
  const oldProfileData=profileData;
  profileData=function(id){const p=oldProfileData(id);return {...p,school_name:schoolOf(p)}};
  const oldAuthorMetaFn=authorMeta;
  // Existing article/gallery metadata renderer reads this helper by name.
  authorMeta=oldAuthorMetaFn;
  window.NEIS_MULTI_SCHOOL={schoolOf,authorMeta,refresh:()=>loadLiveData()};
})();