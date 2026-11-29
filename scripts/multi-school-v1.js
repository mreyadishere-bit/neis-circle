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
  function normalizeSearch(value){
    return String(value??'').normalize('NFKC').toLocaleLowerCase().replace(/[^\\p{L}\\p{N}]+/gu,' ').trim();
  }
  function matchesSearch(query,...values){
    if(!query)return true;
    const haystack=normalizeSearch(values.flat(Infinity).filter(value=>value!==null&&value!==undefined).map(value=>String(value)).join(' '));
    return haystack.includes(query);
  }
  const isNeisSchool=value=>['neis','nile egyptian international schools','nile egyptian international school'].includes(schoolKey(value));
  const branchOf=p=>clean(p?.branch||p?.campus);
  const gradeOf=p=>clean(p?.grade);
  state.profile.school_name=schoolOf(state.profile);

  const OTHER_VALUE='__other__';
  const GRADE_YEAR_OPTIONS=[
    ...Array.from({length:12},(_,i)=>'Grade '+(i+1)),
    ...Array.from({length:8},(_,i)=>'Year '+(i+1)),
    'Undergraduate','Postgraduate','Graduate'
  ];
  const uniq=(items,keyFn=value=>String(value))=>{
    const seen=new Set(),out=[];
    for(const raw of items){const value=clean(raw);if(!value)continue;const key=keyFn(value);if(!key||seen.has(key))continue;seen.add(key);out.push(value)}
    return out;
  };
  function schoolValues(current=''){
    const values=[DEFAULT_SCHOOL,...(state.members||[]).map(schoolOf),state.profile?.school_name,current];
    const unique=uniq(values,value=>schoolKey(value));
    const neis=unique.find(isNeisSchool)||DEFAULT_SCHOOL;
    return [neis,...unique.filter(value=>!isNeisSchool(value)).sort((a,b)=>a.localeCompare(b))];
  }
  function branchValues(school){
    const values=isNeisSchool(school)?[...(window.NEIS_BRANCHES||[])]:[];
    (state.members||[]).forEach(profile=>{
      if(schoolKey(schoolOf(profile))===schoolKey(school)){
        const branch=branchOf(profile);if(branch)values.push(branch);
      }
    });
    return uniq(values,value=>value.toLocaleLowerCase()).sort((a,b)=>a.localeCompare(b));
  }
  function choiceState(value,options,allowBlank){
    if(!value&&allowBlank)return {selected:'',other:''};
    const found=options.find(option=>option===value);
    return found?{selected:found,other:''}:{selected:OTHER_VALUE,other:value||''};
  }
  function choiceOptionsHtml(options,selected,placeholder,allowBlank){
    return `${allowBlank?`<option value="" ${selected===''?'selected':''}>${esc(placeholder)}</option>`:''}${options.map(option=>`<option value="${esc(option)}" ${selected===option?'selected':''}>${esc(option)}</option>`).join('')}<option value="${OTHER_VALUE}" ${selected===OTHER_VALUE?'selected':''}>${text('Other — enter manually','أخرى — اكتبها يدويًا')}</option>`;
  }
  function choiceField({id,label,value,options,placeholder,otherPlaceholder,required=false,allowBlank=false,help='' }){
    const stateChoice=choiceState(clean(value),options,allowBlank);
    return `<label class="field multi-school-choice-field"><span>${label}</span><select class="multi-school-choice" id="${id}" data-multi-school-choice="${id}" ${required?'required':''} aria-label="${label}">${choiceOptionsHtml(options,stateChoice.selected,placeholder,allowBlank)}</select><span class="multi-school-other-wrap" id="${id}OtherWrap" style="display:${stateChoice.selected===OTHER_VALUE?'block':'none'}"><input class="multi-school-other-input" id="${id}Other" type="text" value="${esc(stateChoice.other)}" maxlength="${id.toLowerCase().includes('school')?120:100}" placeholder="${otherPlaceholder}" aria-label="${otherPlaceholder}" ${required&&stateChoice.selected===OTHER_VALUE?'required':''}></span>${help?`<small class="multi-school-field-help">${help}</small>`:''}</label>`;
  }
  function schoolField(id,value,required=true){
    return choiceField({
      id,label:text('School / University','المدرسة / الجامعة'),value:value||DEFAULT_SCHOOL,
      options:schoolValues(value),placeholder:text('Choose school / university','اختر المدرسة / الجامعة'),
      otherPlaceholder:text('Enter school or university name','اكتب اسم المدرسة أو الجامعة'),
      required,allowBlank:false,
      help:text('NEIS is selected by default. Choose Other to enter any school or university.','NEIS محددة افتراضيًا. اختر «أخرى» لكتابة اسم أي مدرسة أو جامعة.')
    });
  }
  function gradeField(id,value){
    return choiceField({
      id,label:text('Grade / Year','الصف / السنة الدراسية'),value,
      options:GRADE_YEAR_OPTIONS,placeholder:text('Choose grade or year','اختر الصف أو السنة'),
      otherPlaceholder:text('Enter your grade or university year','اكتب صفك أو سنتك الجامعية'),
      required:true,allowBlank:true
    });
  }
  function branchField(id,value,school=schoolOf(state.profile)){
    return choiceField({
      id,label:text('Branch / Campus (optional)','الفرع / الحرم الجامعي (اختياري)'),value,
      options:branchValues(school),placeholder:text('No branch / campus','بدون فرع / حرم جامعي'),
      otherPlaceholder:text('Enter branch or campus name','اكتب اسم الفرع أو الحرم الجامعي'),
      required:false,allowBlank:true
    });
  }
  function readChoice(id){
    const select=document.getElementById(id);if(!select)return '';
    if(select.value!==OTHER_VALUE)return clean(select.value);
    return clean(document.getElementById(id+'Other')?.value);
  }
  function syncOtherVisibility(id){
    const select=document.getElementById(id),wrap=document.getElementById(id+'OtherWrap'),input=document.getElementById(id+'Other');
    if(!select||!wrap||!input)return;
    const visible=select.value===OTHER_VALUE;
    wrap.style.display=visible?'block':'none';
    input.required=visible&&select.required;
    if(visible)wrap.classList.add('is-visible');else wrap.classList.remove('is-visible');
  }
  function refreshBranchChoices(prefix){
    const select=document.getElementById(prefix+'Branch');if(!select)return;
    const previous=readChoice(prefix+'Branch'),school=readChoice(prefix+'School')||DEFAULT_SCHOOL;
    const options=branchValues(school),choice=choiceState(previous,options,true);
    select.innerHTML=choiceOptionsHtml(options,choice.selected,text('No branch / campus','بدون فرع / حرم جامعي'),true);
    const other=document.getElementById(prefix+'BranchOther');
    if(other)other.value=choice.other;
    syncOtherVisibility(prefix+'Branch');
  }
  function bindMultiSchoolFields(prefix){
    const ids=[prefix+'School',prefix+'Grade',prefix+'Branch'];
    ids.forEach(id=>{
      const select=document.getElementById(id);if(!select)return;
      syncOtherVisibility(id);
      select.addEventListener('change',()=>{
        syncOtherVisibility(id);
        if(id===prefix+'School')refreshBranchChoices(prefix);
      });
      const other=document.getElementById(id+'Other');
      if(other&&id===prefix+'School'){
        const refresh=()=>refreshBranchChoices(prefix);
        other.addEventListener('change',refresh);
        other.addEventListener('blur',refresh);
      }
    });
    refreshBranchChoices(prefix);
  }
  function validateChoiceFields(prefix){
    for(const id of [prefix+'School',prefix+'Grade']){
      const select=document.getElementById(id);
      if(select?.value===OTHER_VALUE&&!clean(document.getElementById(id+'Other')?.value)){
        document.getElementById(id+'Other')?.focus();return false;
      }
    }
    return true;
  }
  function profilePayload(prefix){
    const school=readChoice(prefix+'School')||DEFAULT_SCHOOL;
    const grade=readChoice(prefix+'Grade');
    const branch=readChoice(prefix+'Branch');
    return {school_name:school,grade,branch,campus:branch};
  }
  function installChoiceStyles(){
    if(document.getElementById('neis-multi-school-choice-styles'))return;
    const style=document.createElement('style');
    style.id='neis-multi-school-choice-styles';
    style.textContent=`
      #modalRoot .multi-school-choice-field,
      #authRoot .multi-school-choice-field{min-width:0}
      #modalRoot .multi-school-choice-field select,
      #authRoot .multi-school-choice-field select{
        width:100%;min-width:0;min-height:50px;padding:12px 14px;
        border:1px solid var(--line);border-radius:14px;
        background:var(--soft);color:var(--ink);outline:none;
        color-scheme:inherit;
      }
      #modalRoot .multi-school-choice-field select:focus,
      #authRoot .multi-school-choice-field select:focus{
        border-color:var(--accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 12%,transparent)
      }
      #modalRoot .multi-school-choice-field select option,
      #authRoot .multi-school-choice-field select option{
        background:var(--card);color:var(--ink)
      }
      #modalRoot .multi-school-other-wrap,
      #authRoot .multi-school-other-wrap{width:100%;margin-top:2px}
      #modalRoot .multi-school-other-wrap[style*="display: block"],
      #authRoot .multi-school-other-wrap[style*="display: block"]{display:block}
      #modalRoot .multi-school-other-input,
      #authRoot .multi-school-other-input{
        width:100%;min-width:0;min-height:48px;padding:12px 14px;
        border:1px solid var(--line);border-radius:14px;
        background:var(--soft);color:var(--ink);outline:none
      }
      #modalRoot .multi-school-other-input:focus,
      #authRoot .multi-school-other-input:focus{border-color:var(--accent)}
      #modalRoot .multi-school-field-help,
      #authRoot .multi-school-field-help{display:block;line-height:1.5;color:var(--muted);font-size:11px}
      @media(max-width:600px){
        #modalRoot .modal:has(#profileFormPlus){width:calc(100vw - 20px);max-height:calc(100dvh - 20px);padding:18px}
        #modalRoot .modal:has(#profileFormPlus) .row{grid-template-columns:minmax(0,1fr);gap:0}
        #modalRoot .modal:has(#profileFormPlus) .modal-actions{position:sticky;bottom:-18px;padding:12px 0 2px;background:var(--card)}
      }
    `;
    document.head.appendChild(style);
  }
  installChoiceStyles();
  function updateOwnState(payload){
    state.profile={...state.profile,school_name:payload.school_name,grade:payload.grade,branch:payload.branch,campus:payload.campus};
    const own=(state.members||[]).find(p=>String(p.id)===String(authUser?.id));
    if(own)Object.assign(own,payload);
    (state.posts||[]).forEach(post=>{if(String(post.author_id)===String(authUser?.id))post.meta=authorMeta(own||state.profile)});
  }

  window.NEISAuthHooks.onboardingScreen=function(){
    document.body.classList.remove('app-ready');
    const name=state.profile?.name||'';
    const authRoot=window.NEISAuthHooks.root;
    authRoot.innerHTML=`<section class="onboard-shell"><div class="onboard-head"><div><span class="onboard-step">${text('STEP 2 OF 2','الخطوة ٢ من ٢')}</span><h1>${text('Complete your student profile','أكمل ملفك الشخصي')}</h1><p>${text('Join students from NEIS and other schools or universities.','انضم لطلاب NEIS والمدارس والجامعات الأخرى.')}</p></div><div class="auth-tools"><button data-auth-lang>${state.lang==='ar'?'EN':'AR'}</button><button data-onboard-signout>${text('Sign out','خروج')}</button></div></div><form id="onboardForm"><div class="onboard-grid"><label class="field">${text('Full name','الاسم الكامل')}<input id="obName" value="${esc(name)}" required maxlength="80"></label><label class="field">${text('Username','اسم المستخدم')}<input id="obUsername" value="${esc(state.profile.username||'')}" required maxlength="30" placeholder="eyad_ahmed" pattern="[A-Za-z0-9_]{3,30}"></label>${gradeField('obGrade',state.profile.grade)}${schoolField('obSchool',schoolOf(state.profile))}${branchField('obBranch',branchOf(state.profile))}<label class="field wide">${text('Interests','الاهتمامات')}<input id="obInterests" value="${esc(state.profile.interests||'')}" placeholder="Physics, Design, Robotics"></label></div><div id="onboardError" class="form-error hidden"></div><div class="modal-actions"><button id="completeProfile" class="primary">${text('Enter NEIS Circle','دخول NEIS Circle')}</button></div></form></section>`;
    authRoot.querySelector('[data-auth-lang]').onclick=()=>{state.lang=state.lang==='ar'?'en':'ar';applyPrefs();window.NEISAuthHooks.onboardingScreen()};
    authRoot.querySelector('[data-onboard-signout]').onclick=()=>window.NEISAuthHooks.signOut();
    bindMultiSchoolFields('ob');
    authRoot.querySelector('#onboardForm').onsubmit=window.NEISAuthHooks.saveOnboarding;
  };

  window.NEISAuthHooks.saveOnboarding=async function(event){
    event.preventDefault();
    const button=$('#completeProfile'),errorBox=$('#onboardError'),username=$('#obUsername').value.trim().toLowerCase();
    if(!/^[a-z0-9_]{3,30}$/.test(username)){errorBox.textContent=text('Username must be 3–30 letters, numbers or underscores.','اسم المستخدم يجب أن يكون من ٣ إلى ٣٠ حرفًا أو رقمًا أو شرطة سفلية.');errorBox.classList.remove('hidden');return}
    if(!validateChoiceFields('ob')){errorBox.textContent=text('Please fill in the custom school or grade/year name.','يرجى كتابة اسم المدرسة أو الصف/السنة في خانة «أخرى».');errorBox.classList.remove('hidden');return}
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
    bindMultiSchoolFields('pf');
    $('#profileFormPlus').onsubmit=async e=>{e.preventDefault();const username=$('#pfUser').value.trim().toLowerCase();if(!/^[a-z0-9_]{3,30}$/.test(username)){toast(text('Invalid username.','اسم المستخدم غير صالح.'));return}if(!validateChoiceFields('pf')){toast(text('Please fill in the custom school or grade/year name.','يرجى كتابة اسم المدرسة أو الصف/السنة في خانة «أخرى».'));return}const extra=profilePayload('pf');if(!extra.grade){toast(text('Enter your grade or university year.','أدخل صفك أو سنتك الجامعية.'));return}const payload={full_name:$('#pfName').value.trim(),username,...extra,bio:$('#pfBio').value.trim(),interests:$('#pfInterests').value.split(',').map(x=>x.trim()).filter(Boolean),onboarding_complete:true};const {error}=await sb.from('profiles').update(payload).eq('id',authUser.id);if(error){toast(window.neisFriendlyError?.(error,'save your profile')||text('Could not save profile.','تعذر حفظ الملف الشخصي.'));return}try{window.NEISProfileCache?.clear?.(authUser.id)}catch(_){}updateOwnState(payload);state.profile={...state.profile,name:payload.full_name,username,grade:payload.grade,school_name:payload.school_name,branch:payload.branch,campus:payload.campus,bio:payload.bio,interests:payload.interests.join(', ')};closeModal();render();toast(text('Profile updated.','تم تحديث الملف الشخصي.'))};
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
      <div class="grid-3 discover-connections-grid" style="margin-top:18px">${people.length?people.map(p=>{const followed=(state.follows||[]).some(f=>String(f.follower_id)===String(authUser?.id)&&String(f.following_id)===String(p.id)&&f.status==='accepted');return `<article class="module-card profile-card student-card" data-open-profile="${esc(p.id)}" tabindex="0"><div class="person-card-head">${avatar({name:p.full_name||'Student',initials:initials(p.full_name||'Student'),color:'#006f5b',avatar_url:p.avatar_url},true)}<div><h3>${esc(p.full_name||'Student')}</h3><p class="person-handle">@${esc(p.username||'student')}</p></div></div><div class="person-tags"><span class="post-kind">${esc(gradeOf(p)||text('Student','طالب'))}</span><span class="branch-tag">${esc(schoolOf(p))}</span>${branchOf(p)?`<span class="post-kind">${esc(branchOf(p))}</span>`:''}</div><p class="person-interests">${esc((p.interests||[]).join(' · ')||p.bio||text('Learning and community','التعلم والمجتمع'))}</p><div class="profile-actions"><button class="secondary" data-v6-follow="${esc(p.id)}">${followed?text('Following ✓','تتم المتابعة ✓'):text('Follow','متابعة')}</button><button class="primary" data-message-user="${esc(p.id)}">${text('Message','مراسلة')}</button></div></article>`}).join(''):emptyState(text('No students found','لا يوجد طلاب'),text('Try another school, grade, campus, or search term.','جرّب مدرسة أو صفًا أو حرمًا جامعيًا أو عبارة بحث أخرى.'))}</div>`;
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
  const oldPostCard=postCard;
  postCard=function(post){const author=(state.members||[]).find(p=>String(p.id)===String(post.author_id));return oldPostCard({...post,meta:author?authorMeta(author):post.meta})};
  const oldArticleCard=articleCard;
  articleCard=function(article){return oldArticleCard({...article,author:article.author?{...article.author,school_name:schoolOf(article.author)}:article.author})};
  const oldGalleryCard=galleryCard;
  galleryCard=function(item){return oldGalleryCard({...item,author:item.author?{...item.author,school_name:schoolOf(item.author)}:item.author})};
  function decorateInstitutionUi(){
    const members=new Map((state.members||[]).map(p=>[String(p.id),p]));
    const profileId=String(state.activeProfileId||'');
    const ownProfile=members.get(profileId);
    const hero=document.querySelector('#view .profile-hero');
    if(hero&&ownProfile){
      let meta=hero.querySelector('.multi-school-profile-meta');
      if(!meta){meta=document.createElement('p');meta.className='multi-school-profile-meta';hero.querySelector('.identity-line')?.after(meta)}
      const value=[schoolOf(ownProfile),gradeOf(ownProfile),branchOf(ownProfile)].filter(Boolean).join(' · ');
      if(meta.textContent!==value)meta.textContent=value;
    }
    document.querySelectorAll('#view article[data-open-profile]').forEach(card=>{
      const p=members.get(String(card.dataset.openProfile));if(!p)return;
      let tags=card.querySelector('.person-tags');
      if(!tags){tags=document.createElement('div');tags.className='person-tags';card.querySelector('.identity-line')?.after(tags)}
      const value=[gradeOf(p)||text('Student','طالب'),schoolOf(p),branchOf(p)].filter(Boolean);
      const signature=value.join('|');
      if(tags.dataset.multiSchoolValue!==signature){
        tags.innerHTML=`<span class="post-kind">${esc(value[0])}</span><span class="branch-tag">${esc(value[1])}</span>${value[2]?`<span class="post-kind">${esc(value[2])}</span>`:''}`;
        tags.dataset.multiSchoolValue=signature;
      }
    });
    const search=document.querySelector('#view #connectionSearch');
    if(search&&!document.querySelector('#view #connectionSchoolFilter')){
      const label=document.createElement('label');label.className='field multi-school-connection-filter';
      const caption=document.createElement('span');caption.textContent=text('School / University','المدرسة / الجامعة');
      const select=document.createElement('select');select.id='connectionSchoolFilter';
      select.innerHTML=`<option value="all">${text('All schools','كل المدارس والجامعات')}</option>`+[...new Set((state.members||[]).map(schoolOf))].sort((a,b)=>a.localeCompare(b)).map(name=>`<option value="${esc(name)}">${esc(name)}</option>`).join('');
      select.value=state.connectionsSchoolFilter||'all';
      select.addEventListener('change',()=>{state.connectionsSchoolFilter=select.value;applyConnectionSchoolFilter()});
      label.append(caption,select);search.closest('label')?.after(label);
    }
    applyConnectionSchoolFilter();
  }
  function applyConnectionSchoolFilter(){
    const filter=state.connectionsSchoolFilter||'all';
    const members=new Map((state.members||[]).map(p=>[String(p.id),p]));
    document.querySelectorAll('#view #connectionSchoolFilter').forEach(select=>{if(select.value!==filter)select.value=filter});
    document.querySelectorAll('#view #connectionSearch').forEach(()=>{
      document.querySelectorAll('#view article[data-open-profile]').forEach(card=>{
        const p=members.get(String(card.dataset.openProfile));
        card.hidden=!!(filter!=='all'&&p&&schoolKey(schoolOf(p))!==schoolKey(filter));
      });
    });
  }
  const viewRoot=document.getElementById('view');
  if(viewRoot&&'MutationObserver' in window){
    new MutationObserver(()=>decorateInstitutionUi()).observe(viewRoot,{childList:true,subtree:true});
  }
  document.addEventListener('click',event=>{if(event.target?.closest?.('[data-open-profile]'))setTimeout(decorateInstitutionUi,0)});
  document.addEventListener('input',event=>{if(event.target?.id==='connectionSearch')setTimeout(decorateInstitutionUi,0)});
  window.NEIS_MULTI_SCHOOL={schoolOf,authorMeta,refresh:()=>loadLiveData()};
})();