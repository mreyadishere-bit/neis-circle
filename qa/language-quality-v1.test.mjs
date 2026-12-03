import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']});
try{
  for(const width of [360,768,1366]){
    const page=await browser.newPage({viewport:{width,height:850}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.setContent(`<!doctype html><html lang="en" dir="ltr"><body>
      <main class="app"><nav><button>Home</button><button>Discover</button><button>Messages</button></nav>
      <input id="globalSearch" placeholder="Search people, posts, circles…">
      <section class="post"><h3>Home</h3><p>Share</p><div class="post-actions"><button><span>Share</span></button></div><div class="post-person"><b>Student</b></div></section>
      <div id="modalRoot"></div><div id="toast"></div><div id="mobileNavRoot"></div>
    </main></body></html>`);
    await page.evaluate(()=>{
      window.state={lang:'en'};
      window.NEIS_UI_AR_TRANSLATIONS={Home:'الرئيسية',Discover:'اكتشف',Messages:'الرسائل',Student:'طالب'};
      window.render=function(){document.querySelector('nav').innerHTML='<button>Home</button><button>Discover</button><button>Messages</button><button>Save</button>'};
      window.applyPrefs=function(){document.documentElement.lang=state.lang;document.documentElement.dir=state.lang==='ar'?'rtl':'ltr'};
    });
    await page.addScriptTag({path:'scripts/language-quality-v1.js'});
    await page.evaluate(()=>{state.lang='ar';applyPrefs();render()});
    await page.waitForFunction(()=>document.querySelector('nav button')?.textContent==='الرئيسية');
    assert.equal(await page.locator('html').getAttribute('dir'),'rtl','Arabic sets RTL');
    assert.equal(await page.locator('#globalSearch').getAttribute('placeholder'),'ابحث عن طلاب أو منشورات أو مجتمعات…','search placeholder is Arabic');
    assert.equal(await page.locator('.post h3').innerText(),'Home','user post title is never translated');
    assert.equal(await page.locator('.post > p').innerText(),'Share','user post body is never translated');
    assert.equal(await page.locator('.post-actions button').innerText(),'مشاركة','post action label is translated');
    assert.equal(await page.locator('.post-person b').innerText(),'Student','student name is never translated');
    await page.locator('#modalRoot').evaluate(el=>{el.innerHTML='<button>Notifications</button><input placeholder="Search">';});
    await page.waitForFunction(()=>document.querySelector('#modalRoot button')?.textContent==='الإشعارات');
    assert.equal(await page.locator('#modalRoot input').getAttribute('placeholder'),'بحث','dynamic placeholders follow Arabic');
    await page.evaluate(()=>{state.lang='en';applyPrefs();render()});
    await page.waitForFunction(()=>document.querySelector('nav button')?.textContent==='Home');
    assert.equal(await page.locator('html').getAttribute('dir'),'ltr','English sets LTR');
    assert.equal(await page.locator('#globalSearch').getAttribute('placeholder'),'Search people, posts, circles…','search placeholder restores English');
    assert.equal(await page.locator('.post-actions button').innerText(),'Share','translated controls restore English');
    assert.equal(await page.locator('.post h3').innerText(),'Home','user content remains unchanged in English');
    assert.equal(errors.length,0,'no browser errors: '+errors.join('; '));
    await page.close();
  }
  console.log('NEIS_LANGUAGE_QUALITY_AR_EN_REVERSIBLE=PASS');
}finally{
  await browser.close();
}
