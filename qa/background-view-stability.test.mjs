import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const read=path=>fs.readFileSync(new URL('../'+path,import.meta.url),'utf8');
const source=fs.readFileSync(new URL('../scripts/background-view-stability-v1.js',import.meta.url),'utf8');
let details,input,scroll,elements,modalInput,fullDomScans=0;
const document={activeElement:null};
function makeDetails(open){return {id:'adminReports',tagName:'DETAILS',open,getAttribute(){return ''},querySelector(selector){return selector==='summary'?{textContent:'Reports'}:null}}}
function makeInput(id,value){return {id,tagName:'INPUT',type:'text',value,selectionStart:1,selectionEnd:2,scrollTop:0,scrollLeft:0,isConnected:true,getAttribute(){return ''},setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end},focus(){document.activeElement=this}}}
function makeScroll(top){return {id:'adminScroll',tagName:'DIV',className:'scroll-region',scrollTop:top,scrollLeft:0,getAttribute(){return ''}}}
function replaceDom({open=false,value='',scrollTop=0,modalValue='modal draft'}={}){
  details=makeDetails(open);input=makeInput('adminSearch',value);scroll=makeScroll(scrollTop);
  modalInput=makeInput('modalSearch',modalValue);elements=[details,input,scroll];document.activeElement=null;
}
replaceDom({open:true,value:'draft stays',scrollTop:140,modalValue:'modal draft'});
const root={id:'view',querySelectorAll(selector){if(selector==='details')return elements.filter(item=>item.tagName==='DETAILS');if(selector==='input,textarea,select,[contenteditable="true"]')return elements.filter(item=>item.tagName==='INPUT');if(selector==='*'){fullDomScans++;return elements.filter(item=>item.tagName==='DIV')}return []},contains(element){return elements.includes(element)}};
const modal={id:'modalRoot',querySelectorAll(selector){return selector==='input,textarea,select,[contenteditable="true"]'?[modalInput]:[]},contains(element){return element===modalInput}};
document.getElementById=id=>id==='view'?root:id==='modalRoot'?modal:null;
document.activeElement=input;
const location={hash:'#/admin'},state={view:'admin'};
let windowScroll=[0,320];
const window={state,location,document,get scrollX(){return windowScroll[0]},get scrollY(){return windowScroll[1]},scrollTo(x,y){windowScroll=[x,y]},requestAnimationFrame(callback){callback()},render(){replaceDom({open:false,value:'',scrollTop:0,modalValue:''});windowScroll=[0,0]}};
vm.runInNewContext(source,{window,document,state,console,setTimeout});
window.render();
const adminFullDomScans=fullDomScans;
assert.ok(adminFullDomScans>0,'Admin background refresh retains the existing targeted state snapshot');
assert.equal(details.open,true,'same-route repaint preserves the open Admin disclosure');
assert.equal(input.value,'draft stays','same-route repaint preserves form drafts');
assert.equal(input.selectionStart,1,'same-route repaint restores the text cursor');
assert.equal(document.activeElement,input,'same-route repaint restores focus to the matching control');
assert.equal(scroll.scrollTop,140,'same-route repaint preserves inner scroll position');
assert.equal(modalInput.value,'modal draft','same-route repaint preserves modal form values');
assert.deepEqual(windowScroll,[0,320],'same-route repaint preserves page scroll');
location.hash='#/home';state.view='home';window.render();
assert.equal(details.open,false,'explicit navigation does not restore the previous disclosure');
assert.equal(input.value,'','explicit navigation does not restore the previous draft');
assert.equal(modalInput.value,'','explicit navigation does not restore a previous modal draft');
const scansAfterHomeNavigation=fullDomScans;
window.render();
assert.equal(fullDomScans,scansAfterHomeNavigation,'Home same-route updates must not scan the full page DOM');
const focusedDeploy=read('scripts/ops/ovh-deploy-professional-circle-ux.py');
const focusedWorkflow=read('.github/workflows/ovh-professional-circle-ux.yml');
assert.ok(focusedDeploy.includes('STABILITY_PATH = "scripts/background-view-stability-v1.js"'));
assert.ok(focusedDeploy.includes('shutil.copy2(staged_stability, temporary / STABILITY_PATH)'));
assert.ok(focusedDeploy.includes('STABILITY_TAG'));
assert.ok(focusedDeploy.includes('1.1-admin-only-state-preservation'));
const stabilitySource=read('scripts/background-view-stability-v1.js');
assert.ok(stabilitySource.includes("if(beforeView!=='admin')"),'full view snapshots must be scoped to Admin');
assert.ok(stabilitySource.includes('NEIS_BACKGROUND_SNAPSHOTS_ADMIN_ONLY_V1'),'the scoped Admin behavior has a stable deployment marker');
assert.ok(focusedWorkflow.includes('scripts/background-view-stability-v1.js'));
assert.ok(focusedWorkflow.includes('node qa/background-view-stability.test.mjs'));
console.log('Background view stability regression tests passed.');
