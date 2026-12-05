import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright';

const compactCSS=fs.readFileSync('styles/desktop-hover-rail-density-v2.css','utf8');
const originalCSS=fs.readFileSync('styles/desktop-hover-rail-v1.css','utf8');
const fluidCSS=fs.readFileSync('styles/desktop-hover-rail-fluid-v3.css','utf8');
const rtlCSS=fs.readFileSync('styles/desktop-hover-rail-rtl-v4.css','utf8');
const rtlJS=fs.readFileSync('scripts/desktop-hover-rail-rtl-v4.js','utf8');
const originalJS=fs.readFileSync('scripts/desktop-hover-rail-v1.js','utf8');
const seed=Array.from({length:13},(_,i)=>{
 const keys=['home','discover','circles','messages','connections','library','opportunities',
              'gallery','articles','study','timetable','admin','settings'];
 const k=keys[i];return '<button class="nav-btn" '+
   (k==='settings'?'data-action="settings"':'data-nav="'+k+'"')+
   ' title="'+k+'" aria-label="'+k+'"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/></svg></button>';
}).join('');
const baseCSS=':root{--card:#fff;--ink:#182820;--accent:#08784a;--muted:#6a7470;'+
 '--line:#e1e4e1;--soft:#eaf1ef;--paper:#f8faf7}*{box-sizing:border-box}'+
 'body{margin:0;background:var(--paper)}'+
 '.rail{position:fixed;z-index:30;left:0;top:0;bottom:0;width:84px;display:flex;'+
 'flex-direction:column;align-items:center;padding:22px 14px;border-right:1px solid var(--line);'+
 'background:var(--card)}body.rtl .rail{left:auto;right:0;border-right:0;border-left:1px solid var(--line)}'+
 '.logo{width:50px;height:50px;border:0;border-radius:18px;background:var(--accent);color:#fff}'+
 '.rail-nav{display:grid;gap:9px;margin-top:34px}'+
 '.nav-btn{position:relative;width:48px;height:48px;display:grid;place-items:center;'+
 'border:0;border-radius:16px;background:transparent;color:var(--muted)}'+
 '.nav-btn svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8}'+
 '.top,.stage{margin-left:84px}body.rtl .top,body.rtl .stage{margin-left:0;margin-right:84px}'+
 '@media(max-width:760px){.rail{display:none}.top,.stage{margin:0}}';
const html='<!doctype html><html><head><style>'+baseCSS+'</style></head><body>'+
 '<header class="top">NEIS Circle</header><aside class="rail"><button class="logo" data-nav="home">NC</button><nav class="rail-nav">'+
 seed+'</nav></aside><main class="stage">NEIS Circle</main></body></html>';
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1366,height:900}});
try{
 await page.setContent(html);
 await page.addStyleTag({content:originalCSS});
 await page.addStyleTag({content:compactCSS});
 await page.addStyleTag({content:fluidCSS});
 await page.addStyleTag({content:rtlCSS});
 await page.addScriptTag({content:originalJS});
 await page.addScriptTag({content:rtlJS});
 await page.waitForSelector('.neis-hover-rail');
 const nav=page.locator('.rail-nav');
 const rail=page.locator('.rail');
 async function check(height){
   await page.setViewportSize({width:1366,height});
   await page.mouse.move(680,300);
   await page.mouse.move(40,160);
   await page.waitForTimeout(370);
   const m=await page.evaluate(()=>{
     const rail=document.querySelector('.rail');
     const nav=rail.querySelector('.rail-nav');
     const items=[...nav.querySelectorAll('.nav-btn')];
     const icons=items.map(b=>b.querySelector('svg')?.getBoundingClientRect());
     const labels=items.map(b=>b.querySelector('.neis-rail-label')?.getBoundingClientRect());
     const br=rail.getBoundingClientRect(), nr=nav.getBoundingClientRect();
     const footer=rail.querySelector('.neis-rail-footer').getBoundingClientRect();
     return {
       opened:rail.classList.contains('is-expanded'),
       navScroll:nav.scrollHeight-nav.clientHeight,
       lastItemBottom:items.at(-1).getBoundingClientRect().bottom,
       footerTop:footer.top,
       leftIcons:icons.map(x=>x.left+x.width/2),
       labelLeft:labels.map(x=>x.left),
       navLeft:nr.left,navRight:nr.right,railLeft:br.left,
       navWidth:nr.width,buttonWidth:items[0].getBoundingClientRect().width,
       stageLeft:document.querySelector('.stage').getBoundingClientRect().left,
       topLeft:document.querySelector('.top').getBoundingClientRect().left
     };
   });
   assert.equal(m.opened,true,'rail expanded at '+height);
   assert.ok(m.stageLeft>=247,'main content must clear the expanded sidebar at '+height+': '+JSON.stringify(m));
   assert.ok(m.topLeft>=247,'sticky header must clear the expanded sidebar at '+height+': '+JSON.stringify(m));
   assert.ok(m.navScroll<=1,'navigation should not need vertical scroll at '+height+': '+JSON.stringify(m));
   assert.ok(m.lastItemBottom<=m.footerTop-1,'last section must fit above pin at '+height);
   assert.ok(m.leftIcons.every(x=>x<67),'icons must remain close to left edge at '+height);
   assert.ok(m.labelLeft.every(x=>x>=60&&x<=90),'labels line up consistently near left edge at '+height);
   assert.ok(m.buttonWidth>=200,'expanded clickable active row spans sidebar at '+height);
   assert.equal(await page.locator('.nav-btn').count(),13);
   console.log('RTL_POLISH_SIDEBAR_'+height+'PX=PASS');
 }
 for(const height of [1080,900,768,700,600,540,500]) await check(height);

 await page.setViewportSize({width:1366,height:900});
 await page.mouse.move(680,160);
 await page.mouse.move(40,160);
 await page.waitForTimeout(370);
 await page.mouse.move(680,160);
 await page.waitForTimeout(190);
 const closing=await page.evaluate(()=>{
   const rail=document.querySelector('.rail');
   const stage=document.querySelector('.stage');
   const label=document.querySelector('.nav-btn[data-nav="gallery"] .neis-rail-label');
   return {rail:rail.getBoundingClientRect().width,stage:stage.getBoundingClientRect().left,
     opacity:Number.parseFloat(getComputedStyle(label).opacity)};
 });
 assert.ok(closing.rail>84&&closing.rail<248,'rail must animate through an intermediate closing width: '+JSON.stringify(closing));
 assert.ok(closing.stage>84&&closing.stage<248,'content offset must animate back with the rail: '+JSON.stringify(closing));
 assert.ok(closing.opacity>0&&closing.opacity<1,'labels must fade out rather than disappear: '+JSON.stringify(closing));
 await page.waitForTimeout(300);
 const closed=await page.evaluate(()=>({rail:document.querySelector('.rail').getBoundingClientRect().width,
   stage:document.querySelector('.stage').getBoundingClientRect().left}));
 assert.ok(Math.abs(closed.rail-84)<1,'rail must reach 84px: '+JSON.stringify(closed));
 assert.ok(Math.abs(closed.stage-84)<1,'content must return to 84px: '+JSON.stringify(closed));
 console.log('SIDEBAR_REVERSE_ANIMATION=PASS');

 await page.evaluate(()=>{
   const view=document.createElement('div');view.id='view';document.querySelector('.stage').append(view);
   window.state={view:'study',lang:'en'};
   view.innerHTML='<div class="gallery-category-switch"></div>';
   history.replaceState(null,'','#/gallery');
 });
 await page.waitForFunction(()=>document.querySelector('[data-nav="gallery"]')?.classList.contains('active'));
 assert.equal(await page.locator('[data-nav="gallery"]').getAttribute('aria-current'),'page');
 assert.equal(await page.locator('[data-nav="study"]').getAttribute('aria-current'),null);
 await page.evaluate(()=>{
   window.state.view='circle-detail';
   document.querySelector('#view').innerHTML='<div class="circle-home-dashboard"><div class="circle-tabs"></div></div>';
   history.replaceState(null,'','#/circles/circle-1/home');
 });
 await page.waitForFunction(()=>document.querySelector('[data-nav="circles"]')?.classList.contains('active'));
 assert.equal(await page.locator('[data-nav="study"]').getAttribute('aria-current'),null);
 await page.evaluate(()=>{
   window.state.view='search';document.querySelector('#view').innerHTML='<div class="search-page"></div>';
   history.replaceState(null,'','#/search?q=physics');
 });
 await page.waitForFunction(()=>document.querySelector('[data-nav="discover"]')?.classList.contains('active'));
 await page.evaluate(()=>{
   window.state.view='study';document.querySelector('#view').innerHTML='<div class="study-dashboard"></div>';
   history.replaceState(null,'','#/study');
 });
 await page.waitForFunction(()=>document.querySelector('[data-nav="study"]')?.classList.contains('active'));
 assert.equal(await page.locator('[data-nav="gallery"]').getAttribute('aria-current'),null);
 console.log('SIDEBAR_ROUTE_ACTIVE_STATE=PASS');
 await page.setViewportSize({width:1366,height:900});
 await page.evaluate(()=>{
   document.body.classList.add('rtl');
   document.querySelector('[data-nav="connections"]').setAttribute('title','Connections');
 });
 await page.mouse.move(650,300);
 await page.mouse.move(1326,160);
 await page.waitForTimeout(370);
 const rtl=await page.evaluate(()=>{
    const r=document.querySelector('.rail').getBoundingClientRect();
    const buttons=[...document.querySelectorAll('.rail-nav .nav-btn')];
    const ico=buttons.map(x=>x.querySelector('svg').getBoundingClientRect());
    return {
      right:r.right, centers:ico.map(x=>x.left+x.width/2), width:r.width,
      stageRight:document.querySelector('.stage').getBoundingClientRect().right,
      topRight:document.querySelector('.top').getBoundingClientRect().right
    };
 });
 assert.equal(Math.round(rtl.right),1366);
 assert.ok(rtl.centers.every(x=>x>1366-66),'RTL icons align close to the right edge');
 assert.ok(rtl.stageRight<=1119,'RTL main content must clear the expanded sidebar');
 assert.ok(rtl.topRight<=1119,'RTL sticky header must clear the expanded sidebar');

 assert.equal(await page.locator('button[data-nav="connections"] .neis-rail-label').textContent(),'العلاقات',
    'active Connections must not remain in English on Arabic pages');
 assert.equal(await page.locator('button[data-nav="home"] .neis-rail-label').textContent(),'الرئيسية');
 assert.equal(await page.locator('button[data-action="settings"] .neis-rail-label').textContent(),'الإعدادات');
 const footer=await page.locator('.neis-rail-footer').boundingBox();
 const pin=await page.locator('.neis-rail-pin').boundingBox();
 assert.ok(pin.x+pin.width>footer.x+footer.width-35,
   'RTL pin control must align near the right edge of the footer');
 assert.equal(await page.locator('.neis-rail-pin-label').textContent(),'تثبيت القائمة');
 const scrollStyle=await nav.evaluate(n=>getComputedStyle(n).scrollbarWidth);
 assert.equal(scrollStyle,'none','sidebar own scrollbar remains invisible');
 await page.evaluate(()=>document.body.classList.remove('rtl'));
 await page.waitForTimeout(40);
 assert.equal(await page.locator('button[data-nav="connections"] .neis-rail-label').textContent(),'Connections',
    'switching back to English must restore original language');
 await page.evaluate(()=>document.body.classList.add('rtl'));
 await page.waitForTimeout(40);
 assert.equal(await page.locator('button[data-nav="connections"] .neis-rail-label').textContent(),'العلاقات');
 await page.locator('.neis-rail-pin').click();
 assert.equal(await page.locator('.neis-rail-pin-label').textContent(),'إلغاء التثبيت');
 await page.locator('.neis-rail-pin').click();

 await page.setViewportSize({width:900,height:768});
 await page.mouse.move(450,300);
 await page.waitForTimeout(380);
 assert.equal(await rail.evaluate(n=>Math.round(n.getBoundingClientRect().width)),84,'tablet collapsed rail unchanged');
 await page.setViewportSize({width:390,height:768});
 assert.equal(await rail.evaluate(n=>getComputedStyle(n).display),'none','mobile unchanged');
 console.log('RTL_POLISH_SIDEBAR_RTL_AND_DEVICES=PASS');
}finally{await browser.close()}
