import { chromium } from 'playwright';

const origin = 'https://neiscircle.site';
const target = origin + '/?#/home';

function safeMessage(value) {
  return String(value || '')
    .replace(/https?:\/\/[^\s"'<>]+/g, '[url]')
    .replace(/[A-Za-z0-9_-]{70,}/g, '[redacted]')
    .slice(0, 220);
}

async function runCase(label, serviceWorkers) {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ serviceWorkers });
  const page = await context.newPage();
  const errors = [];
  const failed = [];
  const scripts = [];

  page.on('pageerror', error => errors.push(safeMessage(error.name + ': ' + error.message)));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(safeMessage(message.text()));
  });
  page.on('requestfailed', request => {
    const url = request.url();
    if (/neiscircle\.site|supabase|jsdelivr|unpkg/i.test(url)) {
      failed.push({
        resource: url.replace(/[?#].*$/, ''),
        error: safeMessage(request.failure()?.errorText || 'request_failed')
      });
    }
  });
  page.on('response', response => {
    const request = response.request();
    if (request.resourceType() === 'script') {
      scripts.push({
        resource: response.url().replace(/[?#].*$/, ''),
        status: response.status()
      });
    }
  });

  let navigationError = '';
  try {
    await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 35000 });
    await page.waitForTimeout(10000);
  } catch (error) {
    navigationError = safeMessage(error.name + ': ' + error.message);
  }

  let snapshot = {};
  try {
    snapshot = await page.evaluate(() => {
      const root = document.querySelector('#authRoot');
      const script = [...document.scripts].find(item =>
        item.src.includes('/scripts/03-auth-i18n.js')
      );
      const resources = performance.getEntriesByType('resource')
        .filter(item => /01-core\.js|03-auth-i18n\.js|supabase-js|supabase\.neiscircle\.site/i.test(item.name))
        .map(item => ({
          resource: item.name.replace(/[?#].*$/, ''),
          durationMs: Math.round(item.duration),
          transferBytes: item.transferSize || 0
        }));
      return {
        readyState: document.readyState,
        title: document.title,
        authText: (root?.innerText || '').slice(0, 240),
        authHtmlLength: root?.innerHTML?.length || 0,
        appReady: document.body.classList.contains('app-ready'),
        href: location.pathname + location.search + location.hash,
        coreLoaded: typeof initSupabase === 'function',
        supabaseLoaderDefined: typeof loadSupabaseLibrary === 'function',
        authBootstrapDefined: typeof v4Init === 'function',
        supabaseClientAvailable: !!window.supabase?.createClient,
        authClientCreated: typeof sb !== 'undefined' && !!sb,
        authUserPresent: typeof authUser !== 'undefined' && !!authUser,
        sessionCache: !!(localStorage.getItem('sb-neis-auth-token') || sessionStorage.getItem('sb-neis-auth-token')),
        serviceWorkerControlled: !!navigator.serviceWorker?.controller,
        authScriptSrc: script?.src?.replace(/[?#].*$/, '') || null,
        resources
      };
    });
  } catch (error) {
    snapshot.snapshotError = safeMessage(error.message);
  }

  console.log('CASE=' + label);
  console.log('NAVIGATION_ERROR=' + navigationError);
  console.log('SNAPSHOT=' + JSON.stringify(snapshot));
  console.log('SCRIPT_RESPONSES=' + JSON.stringify(scripts));
  console.log('FAILED_REQUESTS=' + JSON.stringify(failed));
  console.log('BROWSER_ERRORS=' + JSON.stringify(errors.slice(0, 25)));
  await context.close();
  await browser.close();
}


async function runStalledAuthLockCase() {
  const browser=await chromium.launch({headless:true});
  const context=await browser.newContext();
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(safeMessage(error.name+': '+error.message)));
  await page.addInitScript(()=>{
    let replaced=false;
    const blockedRequest=()=>new Promise(()=>{});
    try{
      Object.defineProperty(navigator,'locks',{
        configurable:true,
        value:{request:blockedRequest}
      });
      replaced=true;
    }catch(_){}
    if(!replaced){
      try{
        Object.defineProperty(navigator.locks,'request',{
          configurable:true,
          value:blockedRequest
        });
        replaced=true;
      }catch(_){}
    }
    window.__NEIS_DIAGNOSTIC_LOCK_BLOCKED=replaced;
  });
  await page.goto(target,{waitUntil:'domcontentloaded',timeout:35000});
  await page.waitForTimeout(9500);
  const snapshot=await page.evaluate(()=>({
    lockBlocked:window.__NEIS_DIAGNOSTIC_LOCK_BLOCKED===true,
    initialRestoreCompleted:window.__NEISInitialSessionRestoreCompleted===true,
    initialRestoreTimedOut:window.__NEISInitialSessionRestoreTimedOut===true,
    authText:(document.querySelector('#authRoot')?.innerText||'').slice(0,240),
    loadingText:!!document.querySelector('#authRoot .auth-loading'),
    clientCreated:typeof sb!=='undefined'&&!!sb
  }));
  console.log('CASE=STALLED_WEB_LOCK');
  console.log('SNAPSHOT='+JSON.stringify(snapshot));
  console.log('BROWSER_ERRORS='+JSON.stringify(errors.slice(0,15)));
  if(!snapshot.lockBlocked)throw new Error('Could not simulate a stalled browser Auth lock');
  if(!snapshot.initialRestoreCompleted||!snapshot.initialRestoreTimedOut)throw new Error('Initial Supabase session restore did not time out');
  if(snapshot.loadingText)throw new Error('The app remained on the initial loading screen after a stalled Auth lock');
  if(!snapshot.authText.includes('Welcome to NEIS Circle'))throw new Error('The Google sign-in screen did not appear after the bounded timeout');
  await context.close();
  await browser.close();
}

await runCase('NORMAL_SERVICE_WORKER', 'allow');
await runCase('SERVICE_WORKER_BLOCKED', 'block');
await runStalledAuthLockCase();
