import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']});
try{
 for(const width of [360,768,1366]){
  const page=await browser.newPage({viewport:{width,height:850}}),errors=[],sent=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://supabase.neiscircle.site/functions/v1/ui-translation',async route=>{
   const body=route.request().postDataJSON();sent.push(body);
   const translations=body.items.map(i=>{
    if(i.context.includes('school or university selector option')){
      if(i.text.includes('Monufia'))return {id:i.id,text:body.target==='ar'?'كلية الهندسة الإلكترونية بجامعة المنوفية':'Faculty of Electronic Engineering, University of Monufia'};
      return {id:i.id,text:body.target==='ar'?'جامعة المنصورة الأهلية':'Mansoura National University'};
    }
    return {id:i.id,text:body.target==='ar'?'واجهة عربية: '+i.text:'English UI: '+i.text};
   });
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({translations})});
  });
  await page.setContent([
   '<!doctype html><html lang="en" dir="ltr"><body><main id="view">',
   '<nav><button>Home</button><button>العلاقات</button></nav>',
   '<div class="page-title"><h1>Settings</h1><p>Appearance and language</p></div>',
   '<div class="tabs"><button>Open</button><button>Save</button></div>',
   '<label class="field multi-school-choice-field">School / University<select id="obSchool" data-multi-school-choice="obSchool"><option value="Mansoura National University">Mansoura National University</option><option value="Faculty of Electronic Engineering">كلية Monufia Faculty of Electronic Engineering</option><option value="NEIS">NEIS</option></select></label>',
   '<div class="account-row"><div><b>Eyad Ahmed</b><small>Grade 11 · El-Sadat</small></div><button>Settings</button></div>',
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
  // Switch before the 80 ms batch window closes. The queue now contains
  // Arabic→English and English→Arabic items at the same time.
  await page.evaluate(()=>{state.lang='ar';applyPrefs();render()});
  await page.waitForFunction(()=>document.querySelector('.tabs button')?.textContent==='واجهة عربية: Open');
  assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
  assert.equal(await page.locator('#obSchool option').first().innerText(),'جامعة المنصورة الأهلية','institution option receives contextual Arabic');
  assert.equal(await page.locator('#obSchool option').nth(1).innerText(),'كلية الهندسة الإلكترونية بجامعة المنوفية','mixed Arabic-English institution label is fully localized');
  assert.equal(await page.locator('#obSchool').inputValue(),'Mansoura National University','stored school value stays canonical English');
  assert.equal(await page.locator('.post h3').innerText(),'My student title');
  assert.equal(await page.locator('.post > p').innerText(),'This is a student-written post.');
  assert.equal(await page.locator('.message-text').innerText(),'Student message remains untouched.');
  assert.ok(sent.length>=2,'rapid bidirectional switch sends independent target batches');
  assert.ok(sent.some(b=>b.target==='ar'&&b.items.some(i=>i.context.includes('school or university selector option'))),'school option has explicit semantic AI context');
  assert.ok(sent.every(b=>b.items.every(i=>!i.text.includes('student-written')&&!i.text.includes('student title')&&!i.text.includes('Eyad Ahmed')&&!i.text.includes('Grade 11'))),'posts and profile identity never reach AI');
  await page.evaluate(()=>{state.lang='en';applyPrefs();render()});
  await page.waitForFunction(()=>document.querySelector('nav button:nth-child(2)')?.textContent==='English UI: العلاقات');
  assert.equal(await page.locator('html').getAttribute('dir'),'ltr');
  assert.equal(await page.locator('#obSchool option').first().innerText(),'Mansoura National University','Arabic→English restores the source school label');
  assert.equal(await page.locator('#obSchool option').nth(1).innerText(),'Faculty of Electronic Engineering, University of Monufia','mixed source is fully localized into English when returning to English UI');
  assert.equal(await page.locator('.account-row b').innerText(),'Eyad Ahmed','profile names stay untouched');
  assert.equal(await page.locator('.post h3').innerText(),'My student title','student title stays unchanged when English returns');
  assert.equal(errors.length,0,'browser errors: '+errors.join('; '));
  await page.close();
 }
 console.log('NEIS_CONTEXTUAL_AI_LOCALIZATION_AR_EN=PASS');
}finally{await browser.close()}
function sentCount(){return sent.length}
