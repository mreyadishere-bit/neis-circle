import { chromium } from 'playwright';

// This browser test uses a fully synthetic Supabase client. It does not sign in,
// create a real user, call the production Auth API, or write application data.
// It reproduces the race where the initial getSession() never resolves and a
// valid INITIAL_SESSION event arrives only after the app has shown its login UI.
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({serviceWorkers:'block'});
const page=await context.newPage();
const mockSupabase=`(()=> {
  const user={
    id:'00000000-0000-4000-8000-000000000123',
    email:'qa-student@example.invalid',
    user_metadata:{full_name:'QA Student'},
    app_metadata:{provider:'google',providers:['google']}
  };
  const session={access_token:'synthetic-only',token_type:'bearer',expires_in:3600,user};
  const query=()=>{
    const builder={
      select(){return this},
      eq(){return this},
      order(){return this},
      limit(){return this},
      maybeSingle(){return Promise.resolve({data:null,error:null})},
      then(resolve,reject){return Promise.resolve({data:[],error:null}).then(resolve,reject)}
    };
    return builder;
  };
  window.__NEIS_DIAGNOSTIC_LATE_SESSION_DELIVERED=false;
  window.supabase={
    createClient(){
      return {
        auth:{
          storageKey:'sb-supabase-auth-token',
          getSession(){
            window.__NEIS_DIAGNOSTIC_GET_SESSION_CALLS=(window.__NEIS_DIAGNOSTIC_GET_SESSION_CALLS||0)+1;
            // First read stalls to reproduce startup; recovery reads return the
            // valid synthetic session, allowing runtime-core to reach render().
            if(window.__NEIS_DIAGNOSTIC_GET_SESSION_CALLS===1)return new Promise(()=>{});
            return new Promise(resolve=>setTimeout(()=>resolve({data:{session},error:null}),650));
          },
          onAuthStateChange(callback){
            // Registration occurs after the real application's 7s timeout.
            setTimeout(()=>{
              window.__NEIS_DIAGNOSTIC_LATE_SESSION_DELIVERED=true;
              callback('INITIAL_SESSION',session);
            },900);
            return {data:{subscription:{unsubscribe(){}}}};
          }
        },
        from(){return query()},
        // Keep the synthetic identity gate satisfied so this regression
        // isolates onboarding state rather than the separate phone step.
        rpc(){return Promise.resolve({data:{phone_validated:true,phone_verified:true,phone_masked:'***'},error:null})},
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
  await page.waitForFunction(()=>typeof window.__NEISResumeAuthBootstrap==='function',{timeout:15000});
  await page.waitForFunction(()=>window.__NEIS_DIAGNOSTIC_LATE_SESSION_DELIVERED===true,{timeout:16000});
  await page.waitForFunction(()=>!!document.querySelector('#onboardForm'),{timeout:12000});
  // Let the delayed runtime-core recovery/hydration path run. This used to
  // call render() again and replace onboarding with "Preparing your account…".
  await page.waitForTimeout(9000);
  // Simulate the home navigation requested by the incoming #/home deep link.
  await page.evaluate(async()=>{
    // Also exercise the ordinary live-data refresh path; a successful
    // missing-profile lookup must keep the account in onboarding.
    if(typeof window.loadLiveData==='function')await window.loadLiveData();
    if(typeof window.nav==='function')window.nav('home');
  });
  const snapshot=await page.evaluate(()=>({
    lateSessionDelivered:window.__NEIS_DIAGNOSTIC_LATE_SESSION_DELIVERED===true,
    resumeHandler:typeof window.__NEISResumeAuthBootstrap==='function',
    onboardingForm:!!document.querySelector('#onboardForm'),
    loading:!!document.querySelector('#authRoot .auth-loading'),
    appReady:document.body.classList.contains('app-ready'),
    authText:(document.querySelector('#authRoot')?.innerText||'').slice(0,500)
  }));
  console.log('LATE_AUTH_BOOTSTRAP_SNAPSHOT='+JSON.stringify(snapshot));
  if(!snapshot.onboardingForm)throw new Error('Onboarding disappeared after delayed runtime hydration/navigation');
  if(snapshot.loading)throw new Error('Late Google session left the app on Preparing your account');
  if(snapshot.appReady)throw new Error('App became ready before new-student onboarding was completed');
  if(!snapshot.authText.includes('Complete your student profile'))throw new Error('Expected profile onboarding screen was not rendered');
  console.log('LATE_AUTH_BOOTSTRAP=PASS');
}catch(error){
  console.error('LATE_AUTH_BOOTSTRAP=FAIL',error.message);
  console.error('BROWSER_ERRORS='+JSON.stringify(pageErrors.slice(0,15)));
  try{
    const snapshot=await page.evaluate(()=>({
      lateSessionDelivered:window.__NEIS_DIAGNOSTIC_LATE_SESSION_DELIVERED===true,
      resumeHandler:typeof window.__NEISResumeAuthBootstrap==='function',
      authText:(document.querySelector('#authRoot')?.innerText||'').slice(0,500),
      loading:!!document.querySelector('#authRoot .auth-loading')
    }));
    console.error('LATE_AUTH_BOOTSTRAP_LAST_STATE='+JSON.stringify(snapshot));
  }catch(_){}
  process.exitCode=1;
}finally{
  await context.close();
  await browser.close();
}
