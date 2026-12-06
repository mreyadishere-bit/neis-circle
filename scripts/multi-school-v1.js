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
    return String(value??'').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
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
  const ACADEMIC_STATUS_OPTIONS=[
    ...Array.from({length:3},(_,i)=>'Grade '+(i+10)),
    'Undergraduate','Graduate'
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
  function choiceState(value,options,allowBlank,allowOther=true){
    if(!value&&allowBlank)return {selected:'',other:''};
    const found=options.find(option=>option===value);
    if(found)return {selected:found,other:''};
    return allowOther?{selected:OTHER_VALUE,other:value||''}:{selected:'',other:''};
  }
  function choiceOptionsHtml(options,selected,placeholder,allowBlank,allowOther=true,fieldId=''){
    const display=value=>fieldId.toLowerCase().includes('grade')
      ?(window.NEISI18N?.formatGrade(value,state.lang)??value)
      :fieldId.toLowerCase().includes('branch')
        ?(window.NEISI18N?.formatBranch(value,state.lang)??value):value;
    const blank=allowBlank?'<option value="" '+(selected===''?'selected':'')+'>'+esc(placeholder)+'</option>':'';
    const institution=/school/i.test(fieldId);
    const rows=options.map(option=>'<option value="'+esc(option)+'" '+(institution?'data-user-content="true" ':'')+(selected===option?'selected':'')+'>'+esc(display(option))+'</option>').join('');
    const other=allowOther?'<option value="'+OTHER_VALUE+'" '+(selected===OTHER_VALUE?'selected':'')+'>'+text('Other — enter manually','أخرى — اكتبها يدويًا')+'</option>':'';
    return blank+rows+other;
  }
  function choiceField({id,label,value,options,placeholder,otherPlaceholder,required=false,allowBlank=false,allowOther=true,help='' }){
    const stateChoice=choiceState(clean(value),options,allowBlank,allowOther);
    const otherField=allowOther?`<span class="multi-school-other-wrap" id="${id}OtherWrap" style="display:${stateChoice.selected===OTHER_VALUE?'block':'none'}"><input class="multi-school-other-input" id="${id}Other" type="text" value="${esc(stateChoice.other)}" maxlength="${id.toLowerCase().includes('school')?120:100}" placeholder="${otherPlaceholder}" aria-label="${otherPlaceholder}" ${required&&stateChoice.selected===OTHER_VALUE?'required':''}></span>`:'';
    return `<label class="field multi-school-choice-field"><span>${label}</span><select class="multi-school-choice" id="${id}" data-multi-school-choice="${id}" ${required?'required':''} aria-label="${label}">${choiceOptionsHtml(options,stateChoice.selected,placeholder,allowBlank,allowOther,id)}</select>${otherField}${help?`<small class="multi-school-field-help">${help}</small>`:''}</label>`;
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
      id,label:text('School Grade / University Status','الصف الدراسي / الحالة الجامعية'),value,
      options:ACADEMIC_STATUS_OPTIONS,placeholder:text('Choose grade or status','اختر الصف أو الحالة'),
      required:true,allowBlank:true,allowOther:false,
      help:text('School students: Grade 10–12. University students: choose Undergraduate or Graduate.','لطلاب المدارس: الصف 10–12. ولطلاب الجامعات: اختر Undergraduate أو Graduate.')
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
    select.innerHTML=choiceOptionsHtml(options,choice.selected,text('No branch / campus','بدون فرع / حرم جامعي'),true,true,prefix+'Branch');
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
    const grade=document.getElementById(prefix+'Grade');
    if(!grade||!ACADEMIC_STATUS_OPTIONS.includes(grade.value)){
      grade?.focus();return false;
    }
    const school=document.getElementById(prefix+'School');
    if(school?.value===OTHER_VALUE&&!clean(document.getElementById(prefix+'SchoolOther')?.value)){
      document.getElementById(prefix+'SchoolOther')?.focus();return false;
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
      /* Student onboarding: consistent field rhythm, aligned controls and responsive spacing. */
      #authRoot .onboard-shell{
        width:min(760px,100%);max-width:100%;box-sizing:border-box;
        padding:clamp(22px,3.4vw,36px);border-radius:27px
      }
      #authRoot .onboard-head{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;margin:0}
      #authRoot .onboard-head>div:first-child{flex:1;min-width:0}
      #authRoot .onboard-head .auth-tools{flex-shrink:0;align-self:flex-start;display:flex;gap:8px;margin:0}
      #authRoot .onboard-head .auth-tools button{height:38px;min-height:38px;padding:0 12px;white-space:nowrap}
      #authRoot .onboard-shell h1{margin:11px 0 6px;font-size:clamp(26px,3.2vw,32px);line-height:1.2;letter-spacing:-.035em}
      #authRoot .onboard-shell p{max-width:560px;margin:0;line-height:1.6;font-size:13px}
      #authRoot #onboardForm{display:block;margin-top:25px}
      #authRoot #onboardForm .onboard-grid{
        display:grid;grid-template-columns:repeat(2,minmax(0,1fr));
        align-items:start;column-gap:18px;row-gap:18px;margin:0
      }
      #authRoot #onboardForm .onboard-grid>.field{
        display:grid;align-content:start;gap:8px;min-width:0;margin:0;
        color:var(--muted);font-size:11px;font-weight:700
      }
      #authRoot #onboardForm .onboard-grid>.field input,
      #authRoot #onboardForm .onboard-grid>.field select{
        display:block;width:100%;min-width:0;height:48px;min-height:48px;
        box-sizing:border-box;margin:0;padding:0 14px;border:1px solid var(--line);
        border-radius:13px;background:var(--soft);color:var(--ink);
        font-size:13px;font-weight:400;line-height:1.3;outline:0
      }
      #authRoot #onboardForm .onboard-grid>.field input:focus,
      #authRoot #onboardForm .onboard-grid>.field select:focus{
        border-color:var(--accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 10%,transparent)
      }
      #authRoot #onboardForm .onboard-grid>.multi-school-choice-field select{height:48px;min-height:48px;padding:0 14px}
      #authRoot #onboardForm .multi-school-other-wrap{margin-top:0}
      #authRoot #onboardForm .multi-school-field-help{margin-top:0;font-size:10px;line-height:1.5}
      #authRoot #onboardForm .onboard-grid>.wide{grid-column:1/-1}
      #authRoot #onboardError{margin:18px 0 0}
      #authRoot #onboardForm .modal-actions{display:flex;justify-content:flex-end;gap:10px;margin:22px 0 0;padding:0}
      #authRoot #completeProfile{min-width:205px;height:48px;min-height:48px;padding:0 22px;border-radius:14px}
      @media(max-width:760px){
        #authRoot .onboard-shell{padding:22px 20px;border-radius:23px}
        #authRoot .onboard-head{gap:12px}
        #authRoot .onboard-shell h1{font-size:25px}
        #authRoot #onboardForm{margin-top:21px}
        #authRoot #onboardForm .onboard-grid{grid-template-columns:minmax(0,1fr);row-gap:15px}
        #authRoot #onboardForm .onboard-grid>.wide{grid-column:auto}
        #authRoot #onboardForm .modal-actions{margin-top:19px}
        #authRoot #completeProfile{width:100%}
      }
      @media(max-width:420px){
        #authRoot .onboard-shell{padding:19px 16px;border-radius:21px}
        #authRoot .onboard-head{flex-direction:column;align-items:stretch}
        #authRoot .onboard-head .auth-tools{align-self:flex-start}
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
      /* Multi-school layout polish: keep the controls aligned with the existing NEIS design. */
      #modalRoot .multi-school-choice-field select,
      #authRoot .multi-school-choice-field select{
        height:46px;min-height:46px;box-sizing:border-box;padding:0 14px;line-height:1.25;
      }
      #modalRoot .modal:has(#profileFormPlus) .row{align-items:start;column-gap:16px;row-gap:4px}
      #modalRoot .modal:has(#profileFormPlus) .row>.field{min-width:0;margin:12px 0}
      #view .discover-filter-panel.multi-school-filters{
        display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1.25fr) minmax(0,1fr) 148px;
        align-items:end;gap:12px;padding:18px 20px;margin-bottom:16px;
      }
      #view .discover-filter-panel.multi-school-filters>.field{min-width:0;margin:0;gap:7px}
      #view .discover-filter-panel.multi-school-filters>.field>span{
        display:block;margin:0;color:var(--muted);font-size:10px;font-weight:800;letter-spacing:.06em;text-transform:uppercase
      }
      #view .discover-filter-panel.multi-school-filters select{
        width:100%;min-width:0;height:46px;min-height:46px;box-sizing:border-box;padding:0 13px;
        border:1px solid var(--line);border-radius:14px;background:var(--soft);color:var(--ink)
      }
      #view .discover-filter-panel.multi-school-filters .discover-filter-reset{
        width:148px;min-width:0;height:46px;min-height:46px;align-self:end;white-space:nowrap;
        border-radius:14px;font-size:12px
      }
      #view .connections-toolbar{
        display:grid;grid-template-columns:minmax(280px,420px) minmax(240px,340px);
        gap:12px;align-items:end;width:100%;max-width:820px;margin:14px 0 8px
      }
      #view .connections-toolbar>.field{
        display:grid;gap:7px;width:100%;max-width:none!important;min-width:0;margin:0
      }
      #view .connections-toolbar>.field>span{
        display:block;margin:0;color:var(--muted);font-size:11px;font-weight:700
      }
      #view .connections-toolbar input,
      #view .connections-toolbar select{
        width:100%;min-width:0;height:46px;min-height:46px;box-sizing:border-box;padding:0 13px;
        border:1px solid var(--line);border-radius:14px;background:var(--soft);color:var(--ink)
      }
      #view .connections-toolbar input:focus,
      #view .connections-toolbar select:focus{border-color:var(--accent);outline:0;box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 10%,transparent)}
      #view .discover-connections-grid,
      #view .connections-people-grid{align-items:stretch}
      #view .discover-connections-grid>.student-card,
      #view .connections-people-grid>.student-card{
        display:grid;grid-template-rows:auto auto minmax(44px,1fr) auto;align-content:stretch;
        height:100%;min-height:270px;padding:22px;gap:0
      }
      #view .discover-connections-grid>.student-card .person-card-head,
      #view .connections-people-grid>.student-card .person-card-head{min-width:0}
      #view .discover-connections-grid>.student-card .person-tags,
      #view .connections-people-grid>.student-card .person-tags{display:flex;flex-wrap:wrap;gap:7px;margin:14px 0 11px;padding:0}
      #view .discover-connections-grid>.student-card .person-interests,
      #view .connections-people-grid>.student-card .person-interests{
        min-width:0;min-height:44px;margin:0;display:-webkit-box;overflow:hidden;
        -webkit-box-orient:vertical;-webkit-line-clamp:2;line-height:1.65
      }
      #view .discover-connections-grid>.student-card .profile-actions,
      #view .connections-people-grid>.student-card .profile-actions{
        align-self:end;display:flex;gap:8px;margin:0;padding-top:20px
      }
      #view .discover-connections-grid>.student-card .profile-actions button,
      #view .connections-people-grid>.student-card .profile-actions button{
        flex:1;min-width:0;height:43px;min-height:43px;border-radius:12px;font-size:12px
      }
      @media(max-width:980px){
        #view .discover-filter-panel.multi-school-filters{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;padding:16px}
        #view .discover-filter-panel.multi-school-filters .discover-filter-reset{grid-column:2;width:100%}
        #view .connections-toolbar{grid-template-columns:minmax(0,1fr) minmax(0,1fr);max-width:none}
      }
      @media(max-width:760px){
        #view .connections-toolbar{grid-template-columns:minmax(0,1fr);gap:10px;margin:12px 0}
        #view .discover-filter-panel.multi-school-filters{grid-template-columns:minmax(0,1fr);gap:10px;padding:14px}
        #view .discover-filter-panel.multi-school-filters .discover-filter-reset{grid-column:1;width:100%}
        #view .discover-connections-grid>.student-card,
        #view .connections-people-grid>.student-card{
          min-height:0;height:auto;padding:15px 16px;grid-template-columns:minmax(0,1fr) 94px;
          grid-template-rows:auto auto auto;column-gap:12px;row-gap:7px;border-radius:20px
        }
        #view .discover-connections-grid>.student-card>.person-card-head,
        #view .connections-people-grid>.student-card>.person-card-head{
          grid-column:1;grid-row:1;display:grid;grid-template-columns:50px minmax(0,1fr);gap:11px;align-items:center
        }
        #view .discover-connections-grid>.student-card>.person-card-head .avatar,
        #view .connections-people-grid>.student-card>.person-card-head .avatar{
          width:50px;height:50px;min-width:50px;border-radius:15px
        }
        #view .discover-connections-grid>.student-card>.person-tags,
        #view .connections-people-grid>.student-card>.person-tags{
          grid-column:1;grid-row:2;margin:0;padding-inline-start:61px;gap:5px
        }
        #view .discover-connections-grid>.student-card>.person-tags .post-kind,
        #view .discover-connections-grid>.student-card>.person-tags .branch-tag,
        #view .connections-people-grid>.student-card>.person-tags .post-kind,
        #view .connections-people-grid>.student-card>.person-tags .branch-tag{padding:4px 7px;font-size:8px;border-radius:8px}
        #view .discover-connections-grid>.student-card>.person-interests,
        #view .connections-people-grid>.student-card>.person-interests{
          grid-column:1;grid-row:3;min-height:0;padding-inline-start:61px;font-size:10px;line-height:1.35;
          white-space:nowrap;text-overflow:ellipsis;-webkit-line-clamp:1
        }
        #view .discover-connections-grid>.student-card>.profile-actions,
        #view .connections-people-grid>.student-card>.profile-actions{
          grid-column:2;grid-row:1 / span 3;align-self:center;display:grid;grid-template-columns:minmax(0,1fr);
          gap:7px;width:94px;margin:0;padding:0
        }
        #view .discover-connections-grid>.student-card>.profile-actions button,
        #view .connections-people-grid>.student-card>.profile-actions button{
          width:100%;height:37px;min-height:37px;padding:0 7px;font-size:10px
        }
      }
      @media(max-width:390px){
        #view .discover-connections-grid>.student-card,
        #view .connections-people-grid>.student-card{grid-template-columns:minmax(0,1fr) 82px;column-gap:9px;padding:13px}
        #view .discover-connections-grid>.student-card>.profile-actions,
        #view .connections-people-grid>.student-card>.profile-actions{width:82px}
      }
      @media(max-width:600px){
        #modalRoot .modal:has(#profileFormPlus){width:calc(100vw - 20px);max-height:calc(100dvh - 20px);padding:18px}
        #modalRoot .modal:has(#profileFormPlus) .row{grid-template-columns:minmax(0,1fr);gap:0}
        #modalRoot .modal:has(#profileFormPlus) .modal-actions{position:sticky;bottom:-18px;padding:12px 0 2px;background:var(--card)}
      }
      /* RESPONSIVE_STUDENT_CARDS_DISCOVER_CONNECTIONS_ONLY */
      @media(max-width:1023px){
        #view .discover-connections-grid,
        #view .connections-people-grid{
          display:grid!important;grid-template-columns:minmax(0,1fr)!important;
          gap:12px!important;align-items:stretch!important
        }
        #view .discover-connections-grid>.student-card,
        #view .connections-people-grid>.student-card{
          position:relative!important;box-sizing:border-box!important;display:flex!important;
          flex-direction:column!important;justify-content:space-between!important;
          width:100%!important;height:100%!important;min-height:132px!important;
          padding:14px!important;gap:0!important;overflow:hidden!important;
          border:1px solid rgba(148,163,184,.24)!important;border-radius:16px!important;
          background:var(--card)!important;box-shadow:0 1px 3px rgba(15,23,42,.045)!important
        }
        #view .discover-connections-grid>.student-card>.person-card-head,
        #view .connections-people-grid>.student-card>.person-card-head{
          display:flex!important;align-items:center!important;gap:12px!important;
          width:100%!important;height:auto!important;min-height:44px!important;
          margin:0!important;padding:0!important
        }
        #view .discover-connections-grid>.student-card>.person-card-head .avatar,
        #view .connections-people-grid>.student-card>.person-card-head .avatar{
          display:grid!important;place-items:center!important;box-sizing:border-box!important;
          width:44px!important;height:44px!important;min-width:44px!important;min-height:44px!important;
          flex:0 0 44px!important;aspect-ratio:1/1!important;
          margin:0!important;padding:0!important;border-radius:50%!important;overflow:hidden!important
        }
        #view .discover-connections-grid>.student-card>.person-card-head>.person-card-copy,
        #view .connections-people-grid>.student-card>.person-card-head>.person-card-copy{
          display:flex!important;flex-direction:column!important;justify-content:center!important;
          align-items:flex-start!important;gap:2px!important;min-width:0!important;
          min-height:0!important;max-width:100%!important;flex:1 1 0%!important;
          margin:0!important;padding:0!important;overflow:visible!important
        }
        #view .discover-connections-grid>.student-card>.person-card-head>.person-card-copy h3,
        #view .connections-people-grid>.student-card>.person-card-head>.person-card-copy h3{
          display:block!important;min-width:0!important;max-width:100%!important;
          margin:0!important;padding:0!important;overflow:hidden!important;
          text-overflow:ellipsis!important;white-space:nowrap!important;
          font-size:14px!important;font-weight:600!important;line-height:1.375!important
        }
        #view .discover-connections-grid>.student-card>.person-card-head>.person-card-copy .person-handle,
        #view .connections-people-grid>.student-card>.person-card-head>.person-card-copy .person-handle{
          display:block!important;min-width:0!important;max-width:100%!important;
          margin:0!important;padding:0!important;overflow:hidden!important;
          text-overflow:ellipsis!important;white-space:nowrap!important;
          color:var(--muted)!important;font-size:12px!important;font-weight:400!important;
          line-height:1.5!important
        }
        #view .discover-connections-grid>.student-card>.person-card-head>.person-card-copy>.person-tags-mobile,
        #view .connections-people-grid>.student-card>.person-card-head>.person-card-copy>.person-tags-mobile{
          position:static!important;inset:auto!important;display:flex!important;
          flex-flow:row nowrap!important;align-items:center!important;gap:6px!important;
          min-width:0!important;min-height:0!important;max-width:100%!important;width:100%!important;
          height:auto!important;margin:2px 0 0!important;padding:0!important;
          overflow:hidden!important;white-space:nowrap!important;line-height:1.5!important
        }
        #view .discover-connections-grid>.student-card>.person-tags-desktop,
        #view .connections-people-grid>.student-card>.person-tags-desktop{display:none!important}
        #view .discover-connections-grid>.student-card>.person-card-head>.person-card-copy>.person-tags-mobile>span,
        #view .connections-people-grid>.student-card>.person-card-head>.person-card-copy>.person-tags-mobile>span{
          display:inline-block!important;flex:0 1 auto!important;min-width:0!important;max-width:50%!important;
          margin:0!important;padding:0!important;border:0!important;border-radius:0!important;
          background:transparent!important;box-shadow:none!important;color:var(--muted)!important;
          font-size:11px!important;font-weight:400!important;line-height:1.5!important;
          overflow:hidden!important;text-overflow:ellipsis!important;white-space:nowrap!important
        }
        #view .discover-connections-grid>.student-card>.person-card-head>.person-card-copy>.person-tags-mobile>span:not(:first-child)::before,
        #view .connections-people-grid>.student-card>.person-card-head>.person-card-copy>.person-tags-mobile>span:not(:first-child)::before{
          content:"•";display:inline-block;margin-inline:6px;color:var(--muted);opacity:.75
        }
        #view .discover-connections-grid>.student-card>.person-card-head>.person-card-copy>.person-tags-mobile>span:nth-child(n+3),
        #view .connections-people-grid>.student-card>.person-card-head>.person-card-copy>.person-tags-mobile>span:nth-child(n+3){display:none!important}
        #view .discover-connections-grid>.student-card>.person-interests,
        #view .connections-people-grid>.student-card>.person-interests{display:none!important}
        #view .discover-connections-grid>.student-card>.profile-actions,
        #view .connections-people-grid>.student-card>.profile-actions{
          display:flex!important;flex-direction:row!important;align-items:center!important;
          justify-content:stretch!important;gap:8px!important;width:100%!important;
          height:32px!important;min-height:32px!important;margin:14px 0 0!important;padding:0!important
        }
        #view .discover-connections-grid>.student-card>.profile-actions button[data-v6-follow],
        #view .connections-people-grid>.student-card>.profile-actions button[data-v6-follow]{
          display:flex!important;flex:1 1 auto!important;align-items:center!important;justify-content:center!important;
          box-sizing:border-box!important;width:auto!important;min-width:0!important;height:32px!important;
          min-height:32px!important;padding:0 14px!important;border:1px solid var(--accent)!important;
          border-radius:9999px!important;background:var(--accent)!important;color:#fff!important;
          box-shadow:none!important;font-size:12px!important;font-weight:600!important;line-height:1!important;
          white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important
        }
        #view .discover-connections-grid>.student-card>.profile-actions button[data-message-user],
        #view .connections-people-grid>.student-card>.profile-actions button[data-message-user]{
          display:flex!important;flex:0 0 32px!important;align-items:center!important;justify-content:center!important;
          box-sizing:border-box!important;width:32px!important;min-width:32px!important;height:32px!important;
          min-height:32px!important;padding:0!important;border:1px solid var(--accent)!important;
          border-radius:50%!important;background:var(--accent)!important;color:var(--primary-button-ink,var(--accent-contrast,var(--on-accent,#fff)))!important;
          box-shadow:none!important
        }
        #view .discover-connections-grid>.student-card>.profile-actions .profile-message-icon,
        #view .connections-people-grid>.student-card>.profile-actions .profile-message-icon{
          display:inline-flex!important;align-items:center!important;justify-content:center!important;
          width:16px!important;height:16px!important
        }
        #view .discover-connections-grid>.student-card>.profile-actions .profile-message-label,
        #view .connections-people-grid>.student-card>.profile-actions .profile-message-label{display:none!important}
      }
      @media(min-width:640px) and (max-width:1023px){
        #view .discover-connections-grid,
        #view .connections-people-grid{
          grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:14px!important
        }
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

  let onboardingSaveInFlight=false;
  window.NEISAuthHooks.saveOnboarding=async function(event){
    event?.preventDefault?.();
    if(onboardingSaveInFlight)return;
    const button=$('#completeProfile'),errorBox=$('#onboardError');
    if(!button||!errorBox)return;
    const username=$('#obUsername')?.value.trim().toLowerCase()||'';
    const fullName=clean($('#obName')?.value||'');
    const showError=message=>{
      errorBox.textContent=message;
      errorBox.classList.remove('hidden');
      if(button.isConnected){
        button.disabled=false;
        button.textContent=text('Enter NEIS Circle','دخول NEIS Circle');
      }
    };
    if(!sb||!authUser?.id){
      showError(text('Your sign-in session is not ready. Please sign in again.','جلسة تسجيل الدخول غير جاهزة. سجّل الدخول مرة أخرى.'));
      return;
    }
    if(!/^[a-z0-9_]{3,30}$/.test(username)){
      showError(text('Username must be 3–30 letters, numbers or underscores.','اسم المستخدم يجب أن يكون من ٣ إلى ٣٠ حرفًا أو رقمًا أو شرطة سفلية.'));
      return;
    }
    if(!fullName){
      showError(text('Enter your full name.','اكتب اسمك بالكامل.'));
      return;
    }
    if(!validateChoiceFields('ob')){
      showError(text('Choose Grade 10–12 or a university year, and complete any custom school name.','اختر الصف 10–12 أو السنة الجامعية المناسبة، وأكمل اسم المدرسة إذا اخترت «أخرى».'));
      return;
    }
    const extra=profilePayload('ob');
    if(!extra.grade){
      showError(text('Enter your grade or university year.','أدخل صفك أو سنتك الجامعية.'));
      return;
    }
    const interests=$('#obInterests').value.split(',').map(x=>x.trim()).filter(Boolean);
    const payload={full_name:fullName,username,...extra,interests,onboarding_complete:true};
    onboardingSaveInFlight=true;
    button.disabled=true;
    button.textContent=text('Saving…','جارٍ الحفظ…');
    errorBox.classList.add('hidden');
    try{
      // Upsert handles both first-time profile creation and a safe retry.
      // Do not navigate until a separate read confirms the persisted row.
      const write=await sb.from('profiles').upsert(
        {id:authUser.id,...payload},
        {onConflict:'id'}
      );
      if(write?.error)throw write.error;

      const verification=await sb.from('profiles')
        .select('id,full_name,username,grade,branch,campus,school_name,interests,onboarding_complete,role')
        .eq('id',authUser.id)
        .maybeSingle();
      if(verification.error)throw verification.error;
      const saved=verification.data;
      if(!saved||String(saved.id)!==String(authUser.id)||saved.onboarding_complete!==true||
         String(saved.username||'').toLowerCase()!==username){
        const error=new Error('profile_save_unconfirmed');
        error.code='profile_save_unconfirmed';
        throw error;
      }

      // Clear any earlier directory snapshot so it cannot overwrite the new row.
      try{window.NEISProfileCache?.clear?.(authUser.id)}catch(_){}
      state.onboardingComplete=true;
      state.profile={
        ...state.profile,
        name:saved.full_name||fullName,
        username:saved.username||username,
        grade:saved.grade||extra.grade,
        school_name:saved.school_name||extra.school_name,
        branch:saved.branch||extra.branch,
        campus:saved.campus||extra.campus,
        interests:Array.isArray(saved.interests)?saved.interests.join(', '):interests.join(', '),
        role:saved.role||state.profile.role||'student'
      };
      updateOwnState(saved);

      // The profile-insert trigger normally enrolls this account. This RPC is
      // an idempotent fallback for pre-existing profiles and trigger timing.
      try{
        const enrollment=await sb.rpc('ensure_general_circle_membership');
        if(enrollment?.error)throw enrollment.error;
      }catch(enrollmentError){
        console.warn('[NEIS onboarding] General Circle enrollment fallback failed; login safeguard will retry.',enrollmentError);
      }

      // Resolve the mandatory mobile gate directly. Full feed hydration is
      // intentionally deferred until the phone step succeeds.
      let identityResult=null;
      try{
        identityResult=await Promise.race([
          sb.rpc('identity_verification_status'),
          new Promise(resolve=>setTimeout(()=>resolve({data:null,error:{code:'identity_status_timeout'}}),6500))
        ]);
      }catch(error){
        identityResult={data:null,error};
      }
      state.identityVerification=identityResult&&!identityResult.error&&identityResult.data
        ?Object.assign({},identityResult.data,{__loaded:true})
        :{__loaded:true,phone_validated:false,phone_verified:false};

      if(state.identityVerification.phone_validated||state.identityVerification.phone_verified){
        try{await loadLiveData()}
        catch(error){console.warn('[NEIS onboarding] post-save data hydration deferred',error)}
      }
      render();
      toast(text('Profile saved — welcome!','تم حفظ ملفك — أهلًا بك!'));
    }catch(error){
      console.error('[NEIS onboarding save]',error);
      const message=error?.code==='23505'
        ?text('This username is already taken.','اسم المستخدم مستخدم بالفعل.')
        :error?.code==='profile_save_unconfirmed'
          ?text('We could not confirm your saved profile yet. Your entries are still here—please try again.','لم نتمكن من تأكيد حفظ ملفك حتى الآن. بياناتك ما زالت موجودة—حاول مرة أخرى.')
          :window.neisFriendlyError?.(error,'save your profile')||text('Could not save your profile. Your entries are still here—please try again.','تعذر حفظ ملفك. بياناتك ما زالت موجودة—حاول مرة أخرى.');
      showError(message);
    }finally{
      onboardingSaveInFlight=false;
    }
  };

  profile=function(){
    const p=state.profile;
    openModal(`<div class="modal-head"><div><div class="identity-line"><h2>${text('Your profile','ملفك الشخصي')}</h2>${state.isAdmin?'<span class="badge-admin">Administrator</span>':''}</div><p>${text('Your school, grade and campus help students connect across institutions.','تساعد المدرسة والصف والفرع الطلاب على التواصل بين المؤسسات التعليمية.')}</p></div><button class="close" data-close>×</button></div><form id="profileFormPlus"><div class="row"><label class="field">${text('Name','الاسم')}<input id="pfName" value="${esc(p.name)}" required></label><label class="field">${text('Username','اسم المستخدم')}<input id="pfUser" value="${esc(p.username)}" required pattern="[A-Za-z0-9_]{3,30}"></label></div><div class="row">${gradeField('pfGrade',p.grade)}${schoolField('pfSchool',schoolOf(p))}</div>${branchField('pfBranch',branchOf(p))}<label class="field">${text('Bio','نبذة')}<textarea id="pfBio" rows="4">${esc(p.bio)}</textarea></label><label class="field">${text('Interests','الاهتمامات')}<input id="pfInterests" value="${esc(p.interests)}"></label><div class="neis-avatar-profile-field"><div><b>${text('Profile illustration','الصورة الرمزية')}</b><small>${text('Choose from illustrations only — no photo uploads','اختر من الرسومات فقط — بدون رفع صور')}</small></div><button type="button" class="secondary" data-edit-illustration>${text('Browse illustrations','تصفح الرسومات')}</button></div><div class="modal-actions"><button type="button" class="secondary" data-close>${text('Cancel','إلغاء')}</button><button class="primary">${text('Save profile','حفظ الملف الشخصي')}</button></div></form>`);
    bindMultiSchoolFields('pf');
    $('#profileFormPlus').onsubmit=async e=>{e.preventDefault();const username=$('#pfUser').value.trim().toLowerCase();if(!/^[a-z0-9_]{3,30}$/.test(username)){toast(text('Invalid username.','اسم المستخدم غير صالح.'));return}if(!validateChoiceFields('pf')){toast(text('Choose Grade 10–12 or a university year, and complete any custom school name.','اختر الصف 10–12 أو السنة الجامعية المناسبة، وأكمل اسم المدرسة إذا اخترت «أخرى».'));return}const extra=profilePayload('pf');if(!extra.grade){toast(text('Enter your grade or university year.','أدخل صفك أو سنتك الجامعية.'));return}const payload={full_name:$('#pfName').value.trim(),username,...extra,bio:$('#pfBio').value.trim(),interests:$('#pfInterests').value.split(',').map(x=>x.trim()).filter(Boolean),onboarding_complete:true};const {error}=await sb.from('profiles').update(payload).eq('id',authUser.id);if(error){toast(window.neisFriendlyError?.(error,'save your profile')||text('Could not save profile.','تعذر حفظ الملف الشخصي.'));return}try{window.NEISProfileCache?.clear?.(authUser.id)}catch(_){}updateOwnState(payload);state.profile={...state.profile,name:payload.full_name,username,grade:payload.grade,school_name:payload.school_name,branch:payload.branch,campus:payload.campus,bio:payload.bio,interests:payload.interests.join(', ')};closeModal();render();toast(text('Profile updated.','تم تحديث الملف الشخصي.'))};
  };

  const baseLoad=loadLiveData;
  loadLiveData=async function(){
    const userId=String(authUser?.id||'');
    if(!sb||!userId){await baseLoad();return}
    const showInitialSkeleton=!(Array.isArray(state.members)&&state.members.length);
    if(showInitialSkeleton)state.profileDirectoryLoading=true;
    try{
      const [_,directory]=await Promise.all([
        baseLoad(),
        sb.from('profiles').select('id,school_name,grade,branch,campus').limit(2000)
      ]);
      if(String(authUser?.id||'')!==userId)return;
      const {data,error}=directory||{};
      if(error){console.warn('[multi-school] directory enrichment unavailable',error);return}
      const byId=new Map((data||[]).map(p=>[String(p.id),p]));
      state.members=(state.members||[]).map(p=>({...p,...(byId.get(String(p.id))||{}),school_name:schoolOf(byId.get(String(p.id))||p)}));
      const own=byId.get(userId);if(own){state.profile.school_name=schoolOf(own);state.profile.branch=own.branch||state.profile.branch;state.profile.grade=own.grade||state.profile.grade}
      (state.posts||[]).forEach(post=>{const author=byId.get(String(post.author_id));if(author)post.meta=authorMeta(author)});
    }finally{
      if(showInitialSkeleton){
        state.profileDirectoryLoading=false;
        if(state.view==='discover')render();
      }
    }
  };

  function authorMeta(p){return [schoolOf(p),gradeOf(p),branchOf(p)].filter(Boolean).join(' · ')}
  window.authorMeta=authorMeta;
  window.NEISAuthorMeta=authorMeta;
  
  const DISCOVER_PAGE_SIZE=24;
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
    const pageSignature=JSON.stringify([query,schoolFilter,gradeFilter,branchFilter,state.discoverFilter||'Recommended']);
    if(state.discoverPageSignature!==pageSignature){state.discoverPageSignature=pageSignature;state.discoverPage=1}
    const currentPage=Math.max(1,Number(state.discoverPage)||1);
    const visiblePeople=people.slice(0,currentPage*DISCOVER_PAGE_SIZE);
    const skeletonCards=Array.from({length:6},()=>'<article class="student-skeleton-card" aria-hidden="true"><span class="student-skeleton-avatar"></span><span class="student-skeleton-name"></span><span class="student-skeleton-lines"></span><span class="student-skeleton-actions"></span></article>').join('');
    const option=(value,selected,label=value,protect=false)=>`<option value="${esc(value)}" ${protect?'data-user-content="true" ':''}${selected===value?'selected':''}>${esc(label)}</option>`;
    return `${pageTitle(text('Discover students','اكتشف الطلاب'),text('Meet students from NEIS, other schools and universities.','تعرّف على طلاب NEIS والمدارس والجامعات الأخرى.'))}
      <section class="discover-filter-panel multi-school-filters" aria-label="${text('Student filters','فلاتر الطلاب')}">
        <label class="field"><span>${text('School / University','المدرسة / الجامعة')}</span><select id="discoverSchoolFilter">${`<option value="all">${text('All schools','كل المدارس والجامعات')}</option>`}${schools.map(s=>option(s,schoolFilter,s,true)).join('')}</select></label>
        <label class="field"><span>${text('Grade / University Status','الصف / الحالة الجامعية')}</span><select id="discoverGradeFilter"><option value="all">${text('All grades / statuses','كل الصفوف والحالات')}</option>${grades.map(g=>option(g,gradeFilter,window.NEISI18N?.formatGrade(g,state.lang)??g)).join('')}</select></label>
        <label class="field"><span>${text('Branch / Campus','الفرع / الحرم الجامعي')}</span><select id="discoverBranchFilter"><option value="all">${text('All branches / campuses','كل الفروع والمقرات')}</option>${branches.map(b=>option(b,branchFilter,window.NEISI18N?.formatBranch(b,state.lang)??b)).join('')}</select></label>
        <button class="secondary discover-filter-reset" data-reset-discover type="button">${text('Reset filters','إعادة الضبط')}</button>
      </section>
      <div class="tabs discover-shortcuts">${[['Recommended','الكل'],['Same school','نفس المدرسة'],['Programming','البرمجة']].map(([v,a])=>`<button class="${state.discoverFilter===v?'active':''}" data-discover-filter="${v}">${text(v,a)}</button>`).join('')}</div>
      <p class="discover-result-count">${people.length} ${text(people.length===1?'student':'students','طالب')}</p>
      <div class="grid-3 people-grid discover-connections-grid" style="margin-top:18px">${people.length?visiblePeople.map(p=>{const followed=(state.follows||[]).some(f=>String(f.follower_id)===String(authUser?.id)&&String(f.following_id)===String(p.id)&&f.status==='accepted');return `<article class="module-card profile-card student-card" data-open-profile="${esc(p.id)}" tabindex="0"><div class="person-card-head">${avatar({name:p.full_name||'Student',initials:initials(p.full_name||'Student'),avatar_url:p.avatar_url},true)}<div class="person-card-copy"><h3>${esc(p.full_name||'Student')}</h3><p class="person-handle">${window.NEISI18N?.usernameMarkup(p.username||'student')||('<bdi dir="ltr">@'+esc(p.username||'student')+'</bdi>')}</p><div class="person-tags person-tags-mobile" style="display:none"><span class="post-kind">${esc(window.NEISI18N?.formatGrade(gradeOf(p)||text('Student','طالب'),state.lang)??gradeOf(p)??text('Student','طالب'))}</span><span class="branch-tag institution-name" data-user-content="true">${esc(schoolOf(p))}</span>${branchOf(p)?`<span class="post-kind">${esc(window.NEISI18N?.formatBranch(branchOf(p),state.lang)??branchOf(p))}</span>`:''}</div></div></div><div class="person-tags person-tags-desktop"><span class="post-kind">${esc(gradeOf(p)||text('Student','طالب'))}</span><span class="branch-tag">${esc(schoolOf(p))}</span>${branchOf(p)?`<span class="post-kind">${esc(branchOf(p))}</span>`:''}</div><p class="person-interests">${esc((p.interests||[]).join(' · ')||p.bio||text('Learning and community','التعلم والمجتمع'))}</p><div class="profile-actions"><button class="secondary" data-v6-follow="${esc(p.id)}">${followed?text('Following ✓','تتم المتابعة ✓'):text('Follow','متابعة')}</button><button class="primary" data-message-user="${esc(p.id)}" aria-label="${text('Message','مراسلة')}" title="${text('Message','مراسلة')}"><span class="profile-message-icon hidden" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 8.4 8.4 0 0 1-4-.99L3 21l1.99-5.5A8.4 8.4 0 0 1 4 11.5 8.5 8.5 0 1 1 21 11.5Z"/></svg></span><span class="profile-message-label">${text('Message','مراسلة')}</span></button></div></article>`}).join(''):state.profileDirectoryLoading?skeletonCards:emptyState(text('No students found','لا يوجد طلاب'),text('Try another school, grade, university status, campus, or search term.','جرّب مدرسة أو صفًا أو حرمًا جامعيًا أو عبارة بحث أخرى.'))}</div>${visiblePeople.length<people.length?'<div class="discover-load-more-wrap"><button type="button" class="secondary" data-discover-load-more>'+text('Load more','عرض المزيد')+' · '+visiblePeople.length+' / '+people.length+'</button></div>':''}`;
  };
  document.addEventListener('change',event=>{
    const id=event.target?.id;
    if(id==='discoverSchoolFilter')state.discoverSchoolFilter=event.target.value;
    else if(id==='discoverGradeFilter')state.discoverGrade=event.target.value;
    else if(id==='discoverBranchFilter')state.discoverBranch=event.target.value;
    else return;
    state.discoverPage=1;
    render();
  });
  document.addEventListener('click',event=>{
    const more=event.target?.closest?.('[data-discover-load-more]');
    if(more){state.discoverPage=(Number(state.discoverPage)||1)+1;render();return}
    const reset=event.target?.closest?.('[data-reset-discover]');
    if(reset){state.discoverSchoolFilter='all';state.discoverGrade='all';state.discoverBranch='all';state.discoverFilter='Recommended';state.discoverPage=1;render()}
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
      if(!meta){meta=document.createElement('p');meta.className='multi-school-profile-meta';meta.setAttribute('data-user-content','true');hero.querySelector('.identity-line')?.after(meta)}
      const value=[schoolOf(ownProfile),window.NEISI18N?.formatGrade(gradeOf(ownProfile),state.lang)??gradeOf(ownProfile),window.NEISI18N?.formatBranch(branchOf(ownProfile),state.lang)??branchOf(ownProfile)].filter(Boolean).join(' · ');
      if(meta.textContent!==value)meta.textContent=value;
    }
    document.querySelectorAll('#view article[data-open-profile]').forEach(card=>{
      const p=members.get(String(card.dataset.openProfile));if(!p)return;
      let tags=[...card.querySelectorAll('.person-tags')];
      if(!tags.length){const fallback=document.createElement('div');fallback.className='person-tags';card.querySelector('.identity-line')?.after(fallback);tags=[fallback]}
      const value=[window.NEISI18N?.formatGrade(gradeOf(p)||text('Student','طالب'),state.lang)??(gradeOf(p)||text('Student','طالب')),schoolOf(p),window.NEISI18N?.formatBranch(branchOf(p),state.lang)??branchOf(p)].filter(Boolean);
      const signature=value.join('|');
      tags.forEach(meta=>{
        if(meta.dataset.multiSchoolValue!==signature){
          meta.innerHTML=`<span class="post-kind">${esc(value[0])}</span><span class="branch-tag institution-name" data-user-content="true">${esc(value[1])}</span>${value[2]?`<span class="post-kind">${esc(value[2])}</span>`:''}`;
          meta.dataset.multiSchoolValue=signature;
        }
      });
    });
    const search=document.querySelector('#view #connectionSearch');
    if(search&&!document.querySelector('#view #connectionSchoolFilter')){
      const searchLabel=search.closest('label');
      const label=document.createElement('label');label.className='field multi-school-connection-filter';
      const caption=document.createElement('span');caption.textContent=text('School / University','المدرسة / الجامعة');
      const select=document.createElement('select');select.id='connectionSchoolFilter';
      select.innerHTML=`<option value="all">${text('All schools','كل المدارس والجامعات')}</option>`+[...new Set((state.members||[]).map(schoolOf))].sort((a,b)=>a.localeCompare(b)).map(name=>`<option data-user-content="true" value="${esc(name)}">${esc(name)}</option>`).join('');
      select.value=state.connectionsSchoolFilter||'all';
      select.addEventListener('change',()=>{state.connectionsSchoolFilter=select.value;applyConnectionSchoolFilter()});
      const toolbar=document.createElement('div');toolbar.className='connections-toolbar';
      if(searchLabel?.parentNode){searchLabel.parentNode.insertBefore(toolbar,searchLabel);toolbar.append(searchLabel,label)}
      else label.classList.add('connections-toolbar-orphan');
    }
    const tabs=document.querySelector('#view .connections-tabs');
    const grid=tabs?.nextElementSibling;
    if(grid?.classList.contains('grid-3'))grid.classList.add('people-grid','connections-people-grid');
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
    // Ignore unrelated feed, chat, and media mutations. Re-decorate only
    // when profile cards, profile headers, or the Connections controls change.
    const institutionSelector='.profile-hero, article[data-open-profile], #connectionSearch, .connections-tabs';
    const containsInstitutionUi=node=>{
      if(!node||node.nodeType!==1)return false;
      return node.matches(institutionSelector)||!!node.querySelector?.(institutionSelector);
    };
    const needsInstitutionDecoration=records=>records.some(record=>{
      const target=record.target?.nodeType===1?record.target:record.target?.parentElement;
      if(target?.matches?.('#view .profile-hero, #view article[data-open-profile]'))return true;
      return Array.from(record.addedNodes||[]).some(containsInstitutionUi);
    });
    const institutionObserver=new MutationObserver(records=>{
      if(!needsInstitutionDecoration(records))return;
      // Our own card decoration also changes child nodes. Pause observation
      // while applying it so those writes cannot schedule another full scan.
      institutionObserver.disconnect();
      try{decorateInstitutionUi()}
      finally{institutionObserver.observe(viewRoot,{childList:true,subtree:true})}
    });
    institutionObserver.observe(viewRoot,{childList:true,subtree:true});
  }
  document.addEventListener('click',event=>{if(event.target?.closest?.('[data-open-profile]'))setTimeout(decorateInstitutionUi,0)});
  document.addEventListener('input',event=>{if(event.target?.id==='connectionSearch')setTimeout(decorateInstitutionUi,0)});
  window.NEIS_MULTI_SCHOOL={schoolOf,authorMeta,refresh:()=>loadLiveData()};
})();