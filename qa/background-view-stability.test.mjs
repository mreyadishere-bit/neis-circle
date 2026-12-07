import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const read=path=>fs.readFileSync(new URL('../'+path,import.meta.url),'utf8');
const source=read('scripts/background-view-stability-v1.js');
let details,homeInput,modalInput,scrollArea,viewElements=[],modalElements=[],allSelectorCalls=0;
const document={activeElement:null};
function makeDetails(open){return {id:'',tagName:'DETAILS',open,getAttribute(){return ''}}}
function makeInput(id,value){return {id,tagName:'INPUT',type:'text',value,selectionStart:1,selectionEnd:2,getAttribute(){return ''},setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b},focus(){document.activeElement=this}}}
function makeScroll(top){return {id:'',tagName:'DIV',scrollTop:top,scrollLeft:0,getAttribute(name){return name==='data-scroll-container'?'true':''}}}
function replace({open=false,value='',modal='modal draft',scroll=0}={}){
 details=makeDetails(open);homeInput=makeInput('homeSearch',value);modalInput=makeInput('modalSearch',modal);scrollArea=makeScroll(scroll);
 viewElements=[details,homeInput,scrollArea];modalElements=[modalInput];document.activeElement=homeInput;
}
replace({open:true,value:'unfinished search',modal:'modal draft',scroll:160});
function query(elements,selector){if(selector==='*')allSelectorCalls++;if(selector==='details')return elements.filter(x=>x.tagName==='DETAILS');if(selector==='input,textarea,select,[contenteditable="true"]')return elements.filter(x=>x.tagName==='INPUT');if(selector==='[data-neis-preserve-scroll],[data-scroll-container],.neis-scroll-area')return elements.filter(x=>x.getAttribute('data-scroll-container'));return []}
const view={id:'view',querySelectorAll:s=>query(viewElements,s),contains:x=>viewElements.includes(x)};
const modal={id:'modalRoot',querySelectorAll:s=>query(modalElements,s),contains:x=>modalElements.includes(x)};
document.getElementById=id=>id==='view'?view:id==='modalRoot'?modal:null;
const state={view:'home'},location={hash:'#/home'};let pageScroll=[0,280];
const window={state,location,scrollX:0,get scrollY(){return pageScroll[1]},scrollTo(x,y){pageScroll=[x,y]},requestAnimationFrame(fn){fn()},render(){replace({open:false,value:'',modal:'',scroll:0});pageScroll=[0,0]}};
vm.runInNewContext(source,{window,document,state,console,setTimeout});
window.render();
assert.equal(details.open,true,'same-route Home repaint preserves disclosure state');
assert.equal(homeInput.value,'unfinished search','same-route Home repaint preserves form drafts');
assert.equal(homeInput.selectionStart,1,'same-route Home repaint restores the input cursor');
assert.equal(document.activeElement,homeInput,'same-route Home repaint restores focus');
assert.equal(modalInput.value,'modal draft','same-route repaint preserves modal draft state');
assert.equal(scrollArea.scrollTop,160,'same-route repaint preserves explicitly marked scroll containers');
assert.deepEqual(pageScroll,[0,280],'same-route repaint preserves page scroll');
assert.equal(allSelectorCalls,0,'the global guard never scans every DOM element');
const previous=window.__neisBackgroundViewStabilityV1;
location.hash='#/circles';state.view='circles';window.render();
assert.equal(details.open,false,'route navigation does not restore prior route state');
assert.equal(homeInput.value,'','route navigation does not restore prior route drafts');
assert.equal(window.__neisBackgroundViewStabilityV1,previous,'guard remains installed');
const jsSource=read('scripts/background-view-stability-v1.js');
assert.ok(jsSource.includes('1.2')&&jsSource.includes('scrollSelector'));
assert.ok(!jsSource.includes("querySelectorAll('*')"),'no whole-DOM scan is permitted');
for(const path of ['scripts/ops/ovh-deploy-professional-circle-ux.py','.github/workflows/ovh-professional-circle-ux.yml','scripts/ops/ovh-deploy-public-pages-i18n-20261204.py','.github/workflows/ovh-public-pages-i18n-20261204.yml','index.html'])assert.ok(read(path).includes('1.2-sitewide-lightweight-state-preservation'),path+' must reference the new cache key');
console.log('Sitewide lightweight view-stability tests passed.');
