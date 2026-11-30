import { chromium } from 'playwright';

// Synthetic Supabase only: no real Google sign-in, profile creation, or DB writes.
// The localStorage-backed mock models a server profile row so this test can
// verify that onboarding survives the normal reload after the Save action.
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({serviceWorkers:'block'});
const page=await context.newPage();
const mockSupabase=`(()=>{
  const PROFILE_KEY='__neis_qa_profile_row';
  const user={
    id:'00000000-0000-4000-8000-000000000123',
    email:'qa-student@example.invalid',
    user_metadata:{full_name:'QA Student'},
    app_metadata:{provider:'google',providers:['google']}
  };
  const session={access_token:'synthetic-only',token_type:'bearer',expires_in:3600,user};
  const readProfile=()=>{
    try{return JSON.parse(localStorage.getItem(PROFILE_KEY)||'null')}catch(_){return null}
  };
  const query=table=>{
    let filterId=null,pendingWrite=null;
    const builder={
      select(){return this},
      eq(column,value){if(column==='id')filterId=String(value);return this},
      order(){return this},
      limit(){return this},
      or(){return this},
      is(){return this},
      neq(){return this},
      in(){return this},
      upsert(payload){pendingWrite=payload;return this},
      maybeSingle(){
        if(pendingWrite){
          const row={...pendingWrite};
          localStorage.setItem(PROFILE_KEY,JSON.stringify(row));
          return Promise.resolve({data:row,error:null});
        }
        const row=table==='profiles'?readProfile():null;
        return Promise.resolve({data:row&&(!filterId||String(row.id)===filterId)?row:null,error:null});
      },
      single(){return this.maybeSingle()},
      then(resolve,reject){
        if(pendingWrite){
          const row={...pendingWrite};
          localStorage.setItem(PROFILE_KEY,JSON.stringify(row));
          return Promise.resolve({data:null,error:null}).then(resolve,reject);
        }
        const row=table==='profiles'?readProfile():null;
        return Promise.resolve({data:row?[row]:[],error:null}).then(resolve,reject);
      }
    };
    return new Proxy(builder,{
      get(target,property){
        if(property in target)return target[property];
        if(typeof property==='string')return ()=>builder;
        return undefined;
      }
    });
  };
  window.__NEIS_DIAGNOSTIC_LATE_SESSION_DELIVERED=false;
  window.__NEIS_DIAGNOSTIC_GET_SESSION_CALLS=0;
  window.supabase={
    createClient(){
      return {
        auth:{
          storageKey:'sb-supabase-auth-token',
          getSession(){
            window.__NEIS_DIAGNOSTIC_GET_SESSION_CALLS++;
            // First read stalls; recovery reads return the synthetic session.
            if(window.__NEIS_DIAGNOSTIC_GET_SESSION_CALLS===1)return new Promise(()=>{});
            return new Promise(resolve=>setTimeout(()=>resolve({data:{session},error:null}),350));
          },
          onAuthStateChange(callback){
            setTimeout(()=>{
              window.__NEIS_DIAGNOSTIC_LATE_SESSION_DELIVERED=true;
              callback('INITIAL_SESSION',session);
            },900);
            return {data:{subscription:{unsubscribe(){}}}};
          }
        },
        from(table){return query(table)},
        rpc(name){
          if(name==='identity_verification_status'){
            return Promise.resolve({data:{phone_validated:false,phone_verified:false,phone_masked:''},error:null});
          }
          return Promise.resolve({data:[],error:null});
        },
        channel(){
          const channel={on(){return channel},subscribe(){return channel}};
          return channel;
        },
        removeChannel(){return Promise.resolve({})}
      };
    }
  };
})();`;
await page.route(/https:\/\/(cdn\.jsdelivr\.net\/npm|unpkg\.com)\/@supabase\/supabase-js@2\.117\.2.*/,route=>
  route.fulfill({status:200,contentType:'application/javascript',body:mockSupabase})
);
const pageErrors=[];
page.on('pageerror',error=>pageErrors.push(error.name+': '+error.message));
try{
  await page.goto('https://neiscircle.site/?#/home',{waitUntil:'domcontentloaded',timeout:35000});
  await page.waitForFunction(()=>typeof window.__NEISResumeAuthBootstrap==='function',{timeout:18000});
  await page.waitForFunction(()=>window.__NEIS_DIAGNOSTIC_LATE_SESSION_DELIVERED===true,{timeout:18000});
  await page.waitForFunction(()=>!!document.querySelector('#onboardForm'),{timeout:18000});
  await page.waitForFunction(()=>typeof document.querySelector('#onboardForm')?.onsubmit==='function',{timeout:5000});
  const gradeChoices=await page.locator('#obGrade option').allTextContents();
  for(let grade=1;grade<=9;grade++){
    if(gradeChoices.some(value=>value.trim()===`Grade ${grade}`))throw new Error('Grade '+grade+' must not be available in onboarding');
  }
  for(const grade of ['Grade 10','Grade 11','Grade 12']){
    if(!gradeChoices.some(value=>value.trim()===grade))throw new Error(grade+' is missing from onboarding');
  }
  if(await page.locator('#obGradeOther').count())throw new Error('Grade/year must not allow a custom value outside the approved list');
  await page.waitForTimeout(2800);
  const notificationOverlayDuringOnboarding=await page.evaluate(()=>
    /notifications are blocked|enable notifications/i.test(document.querySelector('#modalRoot .modal')?.innerText||'')
  );
  if(notificationOverlayDuringOnboarding)throw new Error('Notification prompt is covering the onboarding form');

  // Allow delayed startup recovery, then attempt Home before the profile is saved.
  await page.waitForTimeout(8500);
  await page.evaluate(()=>{if(typeof window.nav==='function')window.nav('home')});
  if(!await page.locator('#onboardForm').count())throw new Error('New account escaped onboarding before saving');

  await page.locator('#obName').fill('QA Student');
  await page.locator('#obUsername').fill('qa_student');
  await page.locator('#obGrade').selectOption('Grade 11');
  await page.locator('#obSchool').selectOption('NEIS');
  await page.locator('#obInterests').fill('Physics, Robotics');
  // Security v11 adds a required community-policy acceptance checkbox.
  await page.waitForFunction(()=>!!document.querySelector('#acceptPolicies'),{timeout:5000});
  await page.locator('#acceptPolicies').check();
  const beforeSubmit=await page.evaluate(()=>({
    submitHandler:typeof document.querySelector('#onboardForm')?.onsubmit,
    modalText:(document.querySelector('#modalRoot')?.innerText||'').slice(0,240),
    modalBackdrop:!!document.querySelector('#modalRoot .backdrop')
  }));
  console.log('ONBOARDING_FORM_BINDING='+JSON.stringify(beforeSubmit));
  if(beforeSubmit.submitHandler!=='function')throw new Error('Onboarding form is missing its registered submit handler');
  // requestSubmit dispatches the real form submit event without allowing an
  // unrelated modal backdrop from the synthetic app shell to intercept the click.
  const saveDiagnostic=await page.locator('#onboardForm').evaluate(async form=>{
    let submitCalled=false;
    const original=form.onsubmit;
    form.onsubmit=function(event){submitCalled=true;return original.call(this,event)};
    const invalidFields=Array.from(form.elements)
      .filter(element=>element.willValidate&&!element.checkValidity())
      .map(element=>({
        id:element.id,name:element.name,type:element.type,value:element.value,
        required:element.required,pattern:element.pattern,
        validationMessage:element.validationMessage,
        outerHTML:element.outerHTML.slice(0,500)
      }));
    const valid=form.checkValidity();
    if(valid)form.requestSubmit();
    await new Promise(resolve=>setTimeout(resolve,8500));
    const button=document.querySelector('#completeProfile');
    let saved=null;try{saved=JSON.parse(localStorage.getItem('__neis_qa_profile_row')||'null')}catch(_){}
    return {
      submitCalled,valid,invalidFields,phoneGate:!!document.querySelector('#phoneGateForm'),
      onboarding:!!document.querySelector('#onboardForm'),
      modalText:(document.querySelector('#modalRoot .modal')?.innerText||'').slice(0,400),
      appReady:document.body.classList.contains('app-ready'),
      identity:window.state?.identityVerification||null,
      buttonDisabled:!!button?.disabled,buttonText:button?.textContent||'',
      error:(document.querySelector('#onboardError')?.innerText||'').slice(0,500),
      saved
    };
  });
  console.log('ONBOARDING_SUBMIT_DIAGNOSTIC='+JSON.stringify(saveDiagnostic));
  if(!saveDiagnostic.submitCalled)throw new Error('Form submit handler was not invoked');
  if(!saveDiagnostic.valid)throw new Error('Browser form validation blocked onboarding submission');
  if(!saveDiagnostic.phoneGate)throw new Error('Profile save did not progress to the mobile gate: '+JSON.stringify(saveDiagnostic));
  const saved=saveDiagnostic.saved;
  if(!saved||saved.username!=='qa_student'||saved.full_name!=='QA Student'||
     saved.grade!=='Grade 11'||saved.school_name!=='NEIS'||saved.onboarding_complete!==true){
    throw new Error('Profile write was not persisted with the submitted onboarding values: '+JSON.stringify(saveDiagnostic));
  }

  // Verify the exact scenario reported: the browser reloads after Enter.
  await page.reload({waitUntil:'domcontentloaded',timeout:35000});
  await page.waitForFunction(()=>typeof window.__NEISResumeAuthBootstrap==='function',{timeout:18000});
  await page.waitForFunction(()=>window.__NEIS_DIAGNOSTIC_LATE_SESSION_DELIVERED===true,{timeout:18000});
  await page.waitForFunction(()=>!!document.querySelector('#phoneGateForm'),{timeout:20000});
  const notificationOverlayDuringPhoneGate=await page.evaluate(()=>
    /notifications are blocked|enable notifications/i.test(document.querySelector('#modalRoot .modal')?.innerText||'')
  );
  if(notificationOverlayDuringPhoneGate){
    const gateState=await page.evaluate(()=>({
      modalText:(document.querySelector('#modalRoot .modal')?.innerText||'').slice(0,400),
      appReady:document.body.classList.contains('app-ready'),
      identity:window.state?.identityVerification||null,
      onboardingComplete:window.state?.onboardingComplete
    }));
    throw new Error('Notification prompt is covering the phone registration gate: '+JSON.stringify(gateState));
  }
  const snapshot=await page.evaluate(()=>({
    lateSessionDelivered:window.__NEIS_DIAGNOSTIC_LATE_SESSION_DELIVERED===true,
    profileForm:!!document.querySelector('#onboardForm'),
    phoneGate:!!document.querySelector('#phoneGateForm'),
    loading:!!document.querySelector('#authRoot .auth-loading'),
    appReady:document.body.classList.contains('app-ready'),
    saved:JSON.parse(localStorage.getItem('__neis_qa_profile_row')||'null')
  }));
  console.log('ONBOARDING_SAVE_RELOAD_SNAPSHOT='+JSON.stringify(snapshot));
  if(snapshot.profileForm)throw new Error('Onboarding returned empty after reload despite a saved profile');
  if(!snapshot.phoneGate)throw new Error('Persisted profile did not progress to the mobile registration gate');
  if(snapshot.loading)throw new Error('Reload left the account on Preparing your account');
  if(snapshot.appReady)throw new Error('App opened before the required mobile registration step');
  console.log('ONBOARDING_SAVE_RELOAD=PASS');
}catch(error){
  console.error('ONBOARDING_SAVE_RELOAD=FAIL',error.message);
  console.error('BROWSER_ERRORS='+JSON.stringify(pageErrors.slice(0,15)));
  try{
    const snapshot=await page.evaluate(()=>({
      onboarding:!!document.querySelector('#onboardForm'),
      phoneGate:!!document.querySelector('#phoneGateForm'),
      loading:!!document.querySelector('#authRoot .auth-loading'),
      authText:(document.querySelector('#authRoot')?.innerText||'').slice(0,450),
      saved:localStorage.getItem('__neis_qa_profile_row')
    }));
    console.error('ONBOARDING_SAVE_RELOAD_LAST_STATE='+JSON.stringify(snapshot));
  }catch(_){}
  process.exitCode=1;
}finally{
  await context.close();
  await browser.close();
}
