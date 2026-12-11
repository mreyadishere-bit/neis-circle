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
      return {id:i.id,text:body.target==='ar'?'لا ينبغي ترجمة اسم المؤسسة':'Institution names must remain unchanged'};
    }
    return {id:i.id,text:body.target==='ar'?'واجهة عربية: '+i.text:'English UI: '+i.text};
   });
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({translations})});
  });
  await page.setContent([
   '<!doctype html><html lang="en" dir="ltr"><body><main id="view">',
   '<nav><button>Home</button><button>العلاقات</button></nav>',
   '<div class="page-title"><h1>Settings</h1><p>Appearance and language</p></div>',
   '<section class="page-title"><h1>Student journal</h1><p>Long-form ideas, guides, experiences and student perspectives.</p><button>+ Write article</button></section>',
   '<section class="side-card"><h3>Creative spaces</h3><button>Community gallery</button><div class="person"><div><b>Student Full Name</b></div></div></section>',
   '<div class="tabs"><button>Open</button><button>Save</button></div>',
   '<div class="tabs article-filters"><button>All Articles</button><button>★ Best Articles</button><button>All</button><button>English</button></div>',
   '<input id="articleSearch" placeholder="Search articles…">',
   '<label class="field multi-school-choice-field">School / University<select id="obSchool" data-multi-school-choice="obSchool"><option data-user-content="true" value="Mansoura National University">Mansoura National University</option><option data-user-content="true" value="Faculty of Electronic Engineering">كلية Monufia Faculty of Electronic Engineering</option><option data-user-content="true" value="NEIS">NEIS</option></select></label>',
   '<div class="account-row"><div><b>Eyad Ahmed</b><small>Grade 11 · El-Sadat</small></div><button>Settings</button></div>',
    '<span class="badge-admin">Admin</span><div class="person"><div><b>Student Full Name</b><span class="role-pill">Moderator</span></div></div>',
   '<input id="globalSearch" placeholder="Search people, posts, circles…">',
   '<section class="post"><h3>My student title</h3><p>This is a student-written post.</p><div class="post-actions"><button>Share</button></div></section>',
   '<div class="message-text">Student message remains untouched.</div>',
    '<div class="reply-body">Student reply remains unchanged.</div>',
    '<div class="article-comment-body">Article comment remains unchanged.</div>',
    '<div class="article-comment-identity"><b>Student Full Name</b></div>',
    '<section class="profile-hero"><h1>Student Full Name</h1><p class="profile-bio">هذه نبذة طالب باللغة العربية مع English text.</p><div class="tag-row" data-user-content="true">Robotics · AI · Physics</div><bdi class="username-isolate" dir="ltr">@eyad_student</bdi></section></main></body></html>'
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
  await page.waitForFunction(()=>document.querySelector('.tabs button')?.textContent==='فتح');
  await page.waitForFunction(()=>document.querySelector('.badge-admin')?.textContent==='الإدارة'&&document.querySelector('.role-pill')?.textContent==='واجهة عربية: Moderator');
  assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
  assert.equal(await page.locator('section.page-title h1').innerText(),'مجلة الطلاب','Student Journal title uses the static Arabic fallback');
  assert.equal(await page.locator('section.page-title p').innerText(),'أفكار معمّقة وأدلة وتجارب ووجهات نظر يشاركها الطلاب.','Student Journal subtitle uses the static Arabic fallback');
  assert.equal(await page.locator('section.page-title button').innerText(),'+ اكتب مقالًا','Write Article action uses the static Arabic fallback');
  assert.equal(await page.locator('.article-filters button').nth(0).innerText(),'كل المقالات','All Articles filter uses the static Arabic fallback');
  assert.equal(await page.locator('.article-filters button').nth(1).innerText(),'★ أفضل المقالات','Best Articles filter uses the static Arabic fallback');
  assert.equal(await page.locator('.article-filters button').nth(2).innerText(),'الكل','All language filter uses the static Arabic fallback');
  assert.equal(await page.locator('.article-filters button').nth(3).innerText(),'الإنجليزية','English language label uses the static Arabic fallback');
  assert.equal(await page.locator('#articleSearch').getAttribute('placeholder'),'ابحث في المقالات…','Article search placeholder uses the static Arabic fallback');
  assert.equal(await page.locator('.side-card h3').innerText(),'مساحات إبداعية','sidebar section heading is translated');
  assert.equal(await page.locator('.side-card button').innerText(),'معرض المجتمع','sidebar navigation action is translated');
  assert.equal(await page.locator('.side-card .person b').innerText(),'Student Full Name','student identity inside the sidebar remains unchanged');
  assert.equal(await page.locator('.badge-admin').innerText(),'الإدارة','admin badges use deterministic Arabic UI labels');
  assert.equal(await page.locator('.role-pill').innerText(),'واجهة عربية: Moderator','role badges are localized');
  assert.deepEqual(await page.locator('.person b').allInnerTexts(),['Student Full Name','Student Full Name'],'all user full names remain untouched beside localized badges');
  assert.equal(await page.locator('#obSchool option').first().innerText(),'Mansoura National University','custom institution name is never translated');
  assert.equal(await page.locator('#obSchool option').nth(1).innerText(),'كلية Monufia Faculty of Electronic Engineering','mixed custom institution name is preserved exactly');
  assert.equal(await page.locator('#obSchool option').nth(2).innerText(),'NEIS','brand name remains unchanged');
  assert.equal(await page.locator('#obSchool').inputValue(),'Mansoura National University','stored school value stays canonical English');
  assert.equal(await page.locator('.post h3').innerText(),'My student title');
  assert.equal(await page.locator('.post > p').innerText(),'This is a student-written post.');
  assert.equal(await page.locator('.message-text').innerText(),'Student message remains untouched.');
  assert.equal(await page.locator('.reply-body').innerText(),'Student reply remains unchanged.');
  assert.equal(await page.locator('.article-comment-body').innerText(),'Article comment remains unchanged.');
  assert.equal(await page.locator('.article-comment-identity b').innerText(),'Student Full Name');
  assert.equal(await page.locator('.profile-hero h1').innerText(),'Student Full Name');
  assert.equal(await page.locator('.profile-bio').innerText(),'هذه نبذة طالب باللغة العربية مع English text.');
  assert.equal(await page.locator('.profile-hero .tag-row').innerText(),'Robotics · AI · Physics');
  assert.equal(await page.locator('.username-isolate').innerText(),'@eyad_student');
  assert.equal(await page.locator('.reply-body').getAttribute('dir'),'auto','mixed-script replies use automatic direction');
  assert.equal(await page.locator('.article-comment-body').getAttribute('dir'),'auto','mixed-script comments use automatic direction');
  assert.ok(sent.length>=2,'rapid bidirectional switch sends independent target batches');
  assert.ok(sent.every(b=>b.items.every(i=>!i.text.includes('Mansoura National University')&&!i.text.includes('Monufia Faculty of Electronic Engineering'))),'custom institution names never reach the AI translator');
  assert.ok(sent.every(b=>b.items.every(i=>!i.text.includes('student-written')&&!i.text.includes('student title')&&!i.text.includes('Eyad Ahmed')&&!i.text.includes('Grade 11'))),'posts and profile identity never reach AI');
  await page.evaluate(()=>{state.lang='en';applyPrefs();render()});
  await page.waitForFunction(()=>document.querySelector('nav button:nth-child(2)')?.textContent==='English UI: العلاقات');
  await page.waitForFunction(()=>document.querySelector('section.page-title h1')?.textContent==='Student journal');
  assert.equal(await page.locator('section.page-title h1').innerText(),'Student journal','static Arabic labels restore English when the language changes back');
  assert.equal(await page.locator('#articleSearch').getAttribute('placeholder'),'Search articles…','Article search placeholder restores English');
  assert.equal(await page.locator('.article-filters button').nth(0).innerText(),'All Articles','All Articles filter restores English');
  assert.equal(await page.locator('.article-filters button').nth(1).innerText(),'★ Best Articles','Best Articles filter restores English');
  assert.equal(await page.locator('html').getAttribute('dir'),'ltr');
  assert.equal(await page.locator('#obSchool option').first().innerText(),'Mansoura National University','custom institution name remains exact when English returns');
  assert.equal(await page.locator('#obSchool option').nth(1).innerText(),'كلية Monufia Faculty of Electronic Engineering','mixed custom institution value remains unchanged in both languages');
  assert.equal(await page.locator('.account-row b').innerText(),'Eyad Ahmed','profile names stay untouched');
  assert.equal(await page.locator('.post h3').innerText(),'My student title','student title stays unchanged when English returns');
  assert.equal(errors.length,0,'browser errors: '+errors.join('; '));
  await page.close();
 }
 console.log('NEIS_CONTEXTUAL_AI_LOCALIZATION_AR_EN=PASS');
}finally{await browser.close()}
function sentCount(){return sent.length}
