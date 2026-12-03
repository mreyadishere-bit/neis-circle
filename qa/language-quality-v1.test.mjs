import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']});
try{
 for(const width of [360,768,1366]){
  const page=await browser.newPage({viewport:{width,height:850}}),errors=[],sent=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://supabase.neiscircle.site/functions/v1/ui-translation',async route=>{
   const body=route.request().postDataJSON();sent.push(body);
   const translations=body.items.map(i=>({id:i.id,text:i.text==='Open'&&i.context.includes('select option')?'مفتوح — اختيار':i.text==='Open'?'فتح':'واجهة عربية: '+i.text}));
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({translations})});
  });
  await page.setContent([
   '<!doctype html><html lang="en" dir="ltr"><body><main id="view">',
   '<div class="page-title"><h1>Settings</h1><p>Appearance and language</p></div>',
   '<div class="tabs"><button>Open</button><button>Save</button></div>',
   '<label class="field">Theme<select><option>Open</option><option>Light</option><option>Dark</option></select></label>',
   '<input id="globalSearch" placeholder="Search people, posts, circles…">',
   '<section class="post"><h3>My student title</h3><p>This is a student-written post.</p><div class="post-actions"><button>Share</button></div></section>',
   '<div class="message-text">Student message remains untouched.</div></main></body></html>'
  ].join('\n'));
  await page.evaluate(()=>{
   window.NEIS_CONFIG={supabaseUrl:'https://supabase.neiscircle.site',supabaseAnonKey:'public-test'};
   window.state={lang:'en',view:'settings'};
   window.sb={auth:{getSession:async()=>({data:{session:{access_token:'test-token'}}})}};
   window.render=function(){document.querySelector('#view .tabs').innerHTML='<button>Open</button><button>Save</button>'};
   window.applyPrefs=function(){document.documentElement.lang=state.lang;document.documentElement.dir=state.lang==='ar'?'rtl':'ltr'};
  });
  await page.addScriptTag({path:'scripts/language-quality-v1.js'});
  await page.evaluate(()=>{state.lang='ar';applyPrefs();render()});
  await page.waitForFunction(()=>document.querySelector('.tabs button')?.textContent==='فتح');
  assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
  assert.equal(await page.locator('h1').innerText(),'واجهة عربية: Settings');
  assert.equal(await page.locator('select option').first().innerText(),'مفتوح — اختيار','same word localized in select-option context');
  assert.equal(await page.locator('.post h3').innerText(),'My student title');
  assert.equal(await page.locator('.post > p').innerText(),'This is a student-written post.');
  assert.equal(await page.locator('.message-text').innerText(),'Student message remains untouched.');
  assert.ok(sent.length>0,'Arabic switch calls AI endpoint');
  assert.ok(sent.every(b=>b.items.every(i=>!i.text.includes('student-written')&&!i.text.includes('student title'))),'user-generated text never reaches AI');
  await page.evaluate(()=>{state.lang='en';applyPrefs();render()});
  await page.waitForFunction(()=>document.querySelector('.tabs button')?.textContent==='Open');
  assert.equal(await page.locator('html').getAttribute('dir'),'ltr');
  assert.equal(await page.locator('.post h3').innerText(),'My student title');
  assert.equal(errors.length,0,'browser errors: '+errors.join('; '));
  await page.close();
 }
 console.log('NEIS_CONTEXTUAL_AI_LOCALIZATION_AR_EN=PASS');
}finally{await browser.close()}
