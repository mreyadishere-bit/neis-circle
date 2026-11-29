/* NEIS Circle — multi-school and university support. Loaded after existing feature layers. */
(function(){
  'use strict';
  if(window.__NEIS_MULTI_SCHOOL_V1)return;
  window.__NEIS_MULTI_SCHOOL_V1=true;
  const DEFAULT_SCHOOL='NEIS';
  const text=(en,ar)=>state.lang==='ar'?ar:en;
  const clean=value=>String(value??'').replace(/\s+/g,' ').trim();
  const schoolOf=p=>clean(p?.school_name||p?.schoolName)||DEFAULT_SCHOOL;
  const schoolKey=value=>clean(value).toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ');
  const isNeisSchool=value=>['neis','nile egyptian international schools','nile egyptian international school'].includes(schoolKey(value));
  const branchOf=p=>clean(p?.branch||p?.campus);
  const gradeOf=p=>clean(p?.grade);
  state.profile.school_name=schoolOf(state.profile);

  function schoolField(id,value,required=true){
    return `<label class="field">${text('School / University','المدرسة / الجامعة')}<input id="${id}" value="${esc(value||DEFAULT_SCHOOL)}" maxlength="120" required="${required?'required':''}" list="neisSchoolSuggestions" placeholder="${text('NEIS or your school / university','NEIS أو اسم مدرستك / جامعتك')}"><small>${text('NEIS is selected by default. You can enter any school or university.','NEIS محددة افتراضيًا، ويمكنك كتابة اسم أي مدرسة أو جامعة.')}</small><datalist id="neisSchoolSuggestions"><option value="NEIS"></option></datalist></label>`;
  }
  function gradeField(id,value){
    return `<label class="field">${text('Grade / Year','الصف / السنة الدراسية')}<input id="${id}" value="${esc(value||'')}" maxlength="60" required placeholder="${text('e.g. Grade 11, Year 2, Undergraduate','مثال: Grade 11 أو Year 2 أو Undergraduate')}"></label>`;
  }
  function branchField(id,value){
    const branches=(window.NEIS_BRANCHES||[]).map(x=>`<option value="${esc(x)}"></option>`).join('');
    return `<label class="field">${text('Branch / Campus (optional)','الفرع / الحرم الجامعي (اختياري)')}<input id="${id}" value="${esc(value||'')}" maxlength="100" ${isNeisSchool(schoolOf(state.profile))?'list="neisBranchSuggestions"':''} placeholder="${text('e.g. El-Sadat, campus name, or leave blank','مثال: فرع السادات أو اسم الحرم الجامعي، أو اتركه فارغًا')}"><datalist id="neisBranchSuggestions">${branches}</datalist></label>`;
  }
  function bindSchoolSuggestions(prefix){
    const school=document.getElementById(prefix+'School'),branch=document.getElementById(prefix+'Branch');
    if(!school||!branch)return;
    const update=()=>{if(isNeisSchool(school.value)){branch.setAttribute('list','neisBranchSuggestions')}else{branch.removeAttribute('list')}};
    school.addEventListener('input',update);school.addEventListener('change',update);update();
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
    bindSchoolSuggestions('ob');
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
    bindSchoolSuggestions('pf');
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
  
  const oldProfileView=profileView;
  profileView=function(){
    const p=profileData(state.activeProfileId);
    if(!p)return oldProfileView();
    const html=oldProfileView();
    const line=`<p class="multi-school-profile-meta">${esc([schoolOf(p),gradeOf(p),branchOf(p)].filter(Boolean).join(' · '))}</p>`;
    return html.replace(/<p>@[^<]*<\/p>/,match=>match+line);
  };
  const originalPersonCard=personCard;
  personCard=function(p){
    const html=originalPersonCard(p);
    const tags=`<div class="person-tags"><span class="post-kind">${esc(gradeOf(p)||text('Student','طالب'))}</span><span class="branch-tag">${esc(schoolOf(p))}</span>${branchOf(p)?`<span class="post-kind">${esc(branchOf(p))}</span>`:''}</div>`;
    return html.replace(/<div class="person-tags">[\\s\\S]*?<\\/div>/,tags);
  };
  requestCard=function(p){return `<article class="module-card profile-card" data-open-profile="${esc(p.id)}" tabindex="0"><div class="identity-line">${profileAvatar(p,true)}<div><h3>${esc(p.full_name||'Student')}</h3><p>@${esc(p.username||'student')}</p></div></div><div class="person-tags"><span class="post-kind">${esc(gradeOf(p)||text('Student','طالب'))}</span><span class="branch-tag">${esc(schoolOf(p))}</span>${branchOf(p)?`<span class="post-kind">${esc(branchOf(p))}</span>`:''}</div><div class="profile-actions"><button class="primary" data-follow-request="accept" data-user="${esc(p.id)}">${text('Accept','قبول')}</button><button class="secondary danger" data-follow-request="reject" data-user="${esc(p.id)}">${text('Reject','رفض')}</button></div></article>`};
  const baseDiscover=discover;
  discover=function(){
    const members=(state.members||[]).filter(p=>String(p.id)!==String(authUser?.id));
    const schoolFilter=state.discoverSchoolFilter||'all';
    const gradeFilter=state.discoverGrade||'all';
    const branchFilter=state.discoverBranch||'all';
    const schools=[...new Set(members.map(schoolOf))].sort((a,b)=>a.localeCompare(b));
    const grades=[...new Set(members.map(gradeOf).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
    const branches=[...new Set(members.map(branchOf).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
    const query=normalizeSearch(state.query);
    let people=members.filter(p=>matchesSearch(query,p.full_name,p.username,p.grade,p.branch,p.campus,p.school_name,p.interests,p.bio));
    if(schoolFilter!=='all')people=people.filter(p=>schoolKey(schoolOf(p))===schoolKey(schoolFilter));
    if(gradeFilter!=='all')people=people.filter(p=>gradeOf(p)===gradeFilter);
    if(branchFilter!=='all')people=people.filter(p=>branchOf(p)===branchFilter);
    if(state.discoverFilter==='Same school')people=people.filter(p=>schoolKey(schoolOf(p))===schoolKey(schoolOf(state.profile)));
    if(state.discoverFilter==='Programming')people=people.filter(p=>normalizeSearch(p.interests).includes('programming'));
    const option=(value,selected)=>`<option value="${esc(value)}" ${selected===value?'selected':''}>${esc(value)}</option>`;
    return `${pageTitle(text('Discover students','اكتشف الطلاب'),text('Meet students from NEIS, other schools and universities.','تعرّف على طلاب NEIS والمدارس والجامعات الأخرى.'))}
      <section class="discover-filter-panel multi-school-filters" aria-label="${text('Student filters','فلاتر الطلاب')}">
        <label class="field"><span>${text('School / University','المدرسة / الجامعة')}</span><select id="discoverSchoolFilter">${`<option value="all">${text('All schools','كل المدارس والجامعات')}</option>`}${schools.map(s=>option(s,schoolFilter)).join('')}</select></label>
        <label class="field"><span>${text('Grade / Year','الصف / السنة')}</span><select id="discoverGradeFilter"><option value="all">${text('All grades / years','كل الصفوف والسنوات')}</option>${grades.map(g=>option(g,gradeFilter)).join('')}</select></label>
        <label class="field"><span>${text('Branch / Campus','الفرع / الحرم الجامعي')}</span><select id="discoverBranchFilter"><option value="all">${text('All branches / campuses','كل الفروع والأحرام')}</option>${branches.map(b=>option(b,branchFilter)).join('')}</select></label>
        <button class="secondary discover-filter-reset" data-reset-discover type="button">${text('Reset filters','إعادة الضبط')}</button>
      </section>
      <div class="tabs discover-shortcuts">${[['Recommended','الكل'],['Same school','نفس المدرسة'],['Programming','البرمجة']].map(([v,a])=>`<button class="${state.discoverFilter===v?'active':''}" data-discover-filter="${v}">${text(v,a)}</button>`).join('')}</div>
      <p class="discover-result-count">${people.length} ${text(people.length===1?'student':'students','طالب')}</p>
      <div class="grid-3 discover-connections-grid" style="margin-top:18px">${people.length?people.map(personCard).join(''):emptyState(text('No students found','لا يوجد طلاب'),text('Try another school, grade, campus, or search term.','جرّب مدرسة أو صفًا أو حرمًا جامعيًا أو عبارة بحث أخرى.'))}</div>`;
  };
  document.addEventListener('change',event=>{
    const id=event.target?.id;
    if(id==='discoverSchoolFilter')state.discoverSchoolFilter=event.target.value;
    else if(id==='discoverGradeFilter')state.discoverGrade=event.target.value;
    else if(id==='discoverBranchFilter')state.discoverBranch=event.target.value;
    else return;
    render();
  });
  document.addEventListener('click',event=>{
    const reset=event.target?.closest?.('[data-reset-discover]');
    if(reset){state.discoverSchoolFilter='all';state.discoverGrade='all';state.discoverBranch='all';state.discoverFilter='Recommended';render()}
  });
  connectionsView=function(){
    const uid=authUser.id;
    const tabs=[['following',text('Following','أتابعهم')],['followers',text('Followers','المتابعون')],['mutuals',text('Mutuals','متبادلون')],['requests',text('Requests','الطلبات')],['suggested',text('Suggested','مقترحون')]];
    const followingIds=(state.follows||[]).filter(f=>String(f.follower_id)===String(uid)&&f.status==='accepted').map(f=>f.following_id);
    const followerIds=(state.follows||[]).filter(f=>String(f.following_id)===String(uid)&&f.status==='accepted').map(f=>f.follower_id);
    const pendingIds=(state.follows||[]).filter(f=>String(f.following_id)===String(uid)&&f.status==='pending').map(f=>f.follower_id);
    const tab=state.connectionTab||'following';
    const ids=tab==='following'?followingIds:tab==='followers'?followerIds:tab==='mutuals'?followingIds.filter(id=>followerIds.some(x=>String(x)===String(id))):tab==='requests'?pendingIds:(state.members||[]).filter(p=>String(p.id)!==String(uid)&&!followingIds.some(id=>String(id)===String(p.id))).map(p=>p.id);
    let people=ids.map(profileData);
    const q=normalizeSearch(state.connectionsQuery);
    if(q)people=people.filter(p=>matchesSearch(q,p.full_name,p.username,p.grade,p.school_name,p.branch,p.campus,p.interests));
    return `${pageTitle(text('Connections','العلاقات'),text('Students from every school and university in your network.','طلاب من مختلف المدارس والجامعات في شبكتك.'))}<label class="field" style="max-width:420px"><input id="connectionSearch" placeholder="${text('Search by name, school, or university…','ابحث بالاسم أو المدرسة أو الجامعة…')}" value="${esc(state.connectionsQuery)}"></label><div class="tabs connections-tabs">${tabs.map(([v,l])=>`<button class="${tab===v?'active':''}" data-connection-tab="${v}">${l} <b>${v==='following'?followingIds.length:v==='followers'?followerIds.length:v==='requests'?pendingIds.length:''}</b></button>`).join('')}</div><div class="grid-3" style="margin-top:18px">${people.length?people.map(p=>tab==='requests'?requestCard(p):personCard(p)).join(''):emptyState(text('Nobody here yet','لا يوجد أحد هنا بعد'),text('This list will update as you connect with more students.','ستتحدث هذه القائمة كلما تواصلت مع طلاب آخرين.'))}</div>`;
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