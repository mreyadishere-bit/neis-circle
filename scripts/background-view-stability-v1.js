/* NEIS Circle Sitewide View Stability v1.2
   Preserve transient UI state on same-route background repaints without
   traversing every DOM node or delaying the feed/video rendering path.
*/
(function(){
  'use strict';
  if(window.__neisBackgroundViewStabilityV1)return;
  const originalRender=window.render;
  if(typeof originalRender!=='function')return;
  const controlSelector='input,textarea,select,[contenteditable="true"]';
  const scrollSelector='[data-neis-preserve-scroll],[data-scroll-container],.neis-scroll-area';
  const roots=()=>['view','modalRoot'].map(id=>document.getElementById(id)).filter(Boolean);
  const currentView=()=>{try{if(typeof state!=='undefined')return state?.view??null}catch(_){}return window.state?.view??null};
  const clean=value=>String(value||'').replace(/\s+/g,' ').trim();
  const attr=(element,name)=>{try{return element?.getAttribute?.(name)||''}catch(_){return ''}};
  const rootId=root=>root.id||'view';
  function key(element,index,kind){
    const id=element.id;
    if(id)return rootId(element.closest?.('#view,#modalRoot')||{id:'view'})+'|'+kind+'|id:'+id;
    const attrs=['data-state-key','data-neis-state-key','data-tab','data-admin-tab','data-profile-tab','data-circle-tab','name','aria-label'];
    const identity=attrs.map(name=>{const value=attr(element,name);return value?name+'='+value:''}).filter(Boolean).join('|');
    return kind+'|'+(identity||String(element.tagName||'node').toLowerCase()+'|'+clean(typeof element.className==='string'?element.className:'')+'|'+index);
  }
  function keyed(elements,kind){
    const seen=new Map();
    return elements.map((element,index)=>{
      const base=key(element,index,kind),n=seen.get(base)||0;seen.set(base,n+1);
      return {element,key:base+'|'+n};
    });
  }
  function captureControl(element){
    const type=String(element.type||'').toLowerCase();
    if(type==='file'||type==='password')return null;
    const editable=element.isContentEditable===true||attr(element,'contenteditable')==='true';
    const saved={type,editable};
    if(editable)saved.html=element.innerHTML;
    else if(type==='checkbox'||type==='radio')saved.checked=!!element.checked;
    else if(element.tagName==='SELECT'&&element.multiple)saved.selected=Array.from(element.options||[]).filter(o=>o.selected).map(o=>String(o.value));
    else if('value' in element)saved.value=element.value;
    if(Number.isInteger(element.selectionStart))saved.start=element.selectionStart;
    if(Number.isInteger(element.selectionEnd))saved.end=element.selectionEnd;
    return saved;
  }
  function restoreControl(element,saved){
    if(!element||!saved)return;
    try{
      if(saved.editable)element.innerHTML=saved.html;
      else if(saved.type==='checkbox'||saved.type==='radio')element.checked=saved.checked;
      else if(Array.isArray(saved.selected)){const values=new Set(saved.selected);Array.from(element.options||[]).forEach(o=>o.selected=values.has(String(o.value)))}
      else if('value' in saved)element.value=saved.value;
      if(Number.isInteger(saved.start)&&Number.isInteger(saved.end)&&typeof element.setSelectionRange==='function')element.setSelectionRange(saved.start,saved.end);
    }catch(_){}
  }
  function capture(){
    const snapshot={view:currentView(),hash:window.location?.hash||'',x:Number(window.scrollX||0),y:Number(window.scrollY||0),roots:[],focus:null};
    for(const root of roots()){
      const details=keyed(Array.from(root.querySelectorAll('details')),'details').map(x=>({key:x.key,open:!!x.element.open}));
      const controls=keyed(Array.from(root.querySelectorAll(controlSelector)),'control').map(x=>({key:x.key,state:captureControl(x.element)})).filter(x=>x.state);
      const scroll=keyed(Array.from(root.querySelectorAll(scrollSelector)),'scroll').map(x=>({key:x.key,top:Number(x.element.scrollTop||0),left:Number(x.element.scrollLeft||0)}));
      const active=document.activeElement;
      if(active&&root.contains?.(active)){
        const item=keyed(Array.from(root.querySelectorAll(controlSelector)),'control').find(x=>x.element===active);
        if(item)snapshot.focus={root:rootId(root),key:item.key};
      }
      snapshot.roots.push({id:rootId(root),details,controls,scroll});
    }
    return snapshot;
  }
  function restore(snapshot){
    for(const savedRoot of snapshot.roots){
      const root=document.getElementById(savedRoot.id);if(!root)continue;
      const details=new Map(keyed(Array.from(root.querySelectorAll('details')),'details').map(x=>[x.key,x.element]));
      for(const item of savedRoot.details){const target=details.get(item.key);if(target)target.open=item.open}
      const controls=new Map(keyed(Array.from(root.querySelectorAll(controlSelector)),'control').map(x=>[x.key,x.element]));
      for(const item of savedRoot.controls)restoreControl(controls.get(item.key),item.state);
      const scroll=new Map(keyed(Array.from(root.querySelectorAll(scrollSelector)),'scroll').map(x=>[x.key,x.element]));
      for(const item of savedRoot.scroll){const target=scroll.get(item.key);if(target){target.scrollTop=item.top;target.scrollLeft=item.left}}
    }
    const schedule=typeof window.requestAnimationFrame==='function'?window.requestAnimationFrame.bind(window):callback=>setTimeout(callback,0);
    schedule(()=>{
      if(snapshot.view!==currentView()||snapshot.hash!==(window.location?.hash||''))return;
      try{window.scrollTo(snapshot.x,snapshot.y)}catch(_){}
      if(snapshot.focus){
        const root=document.getElementById(snapshot.focus.root);
        const target=root&&keyed(Array.from(root.querySelectorAll(controlSelector)),'control').find(x=>x.key===snapshot.focus.key)?.element;
        if(target){try{target.focus({preventScroll:true})}catch(_){try{target.focus()}catch(__){}}}
      }
    });
  }
  let lastView=currentView(),lastHash=window.location?.hash||'';
  window.render=function(){
    const view=currentView(),hash=window.location?.hash||'';
    const snapshot=view===lastView&&hash===lastHash?capture():null;
    let result;
    try{result=originalRender.apply(this,arguments);return result}
    finally{
      const nextView=currentView(),nextHash=window.location?.hash||'';
      if(snapshot&&view===nextView&&hash===nextHash)restore(snapshot);
      lastView=nextView;lastHash=nextHash;
    }
  };
  window.__neisBackgroundViewStabilityV1=true;
  window.NEISBackgroundViewStability={version:'1.2',snapshot:capture};
})();
