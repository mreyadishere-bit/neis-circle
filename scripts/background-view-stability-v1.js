/* NEIS_BACKGROUND_SNAPSHOTS_ADMIN_ONLY_V1
   NEIS Circle Background View Stability v1
   Preserve transient UI state when background data repaints the same route.
*/
(function(){
  'use strict';
  if(window.__neisBackgroundViewStabilityV1)return;
  const originalRender=window.render;
  if(typeof originalRender!=='function'){
    console.warn('[NEIS view stability] render is not ready; state guard was not installed.');
    return;
  }
  const controlSelector='input,textarea,select,[contenteditable="true"]';
  const roots=()=>['view','modalRoot'].map(id=>document.getElementById(id)).filter(Boolean);
  const currentView=()=>{
    try{if(typeof state!=='undefined')return state?.view??null}catch(_){}
    return window.state?.view??null;
  };
  const clean=value=>String(value||'').replace(/\s+/g,' ').trim();
  const attribute=(element,name)=>{try{return element?.getAttribute?.(name)||''}catch(_){return ''}};
  const rootId=root=>root.id||'view';

  function describe(element,index,kind){
    if(element.id)return 'id:'+element.id;
    const attributes=['data-state-key','data-admin-tab','data-admin-section','data-admin-panel','data-tab','data-profile-tab','data-circle-tab','data-st-action','name','aria-label'];
    const identity=attributes.map(name=>{const value=attribute(element,name);return value?name+'='+value:''}).filter(Boolean).join('|');
    if(identity)return kind+':'+identity;
    if(kind==='details'){
      const summary=element.querySelector?.('summary'),label=clean(summary?.textContent),parent=element.parentElement;
      const parentIdentity=parent?.id?'#'+parent.id:(attribute(parent,'data-admin-section')||attribute(parent,'data-admin-panel'));
      return 'details:'+label+'|parent:'+parentIdentity+'|index:'+index;
    }
    const tag=String(element.tagName||'element').toLowerCase();
    const classes=clean(typeof element.className==='string'?element.className:'');
    return kind+':'+tag+'|'+classes+'|index:'+index;
  }
  function keyed(elements,root,kind){
    const seen=new Map();
    return elements.map((element,index)=>{
      const base=rootId(root)+'|'+describe(element,index,kind),occurrence=seen.get(base)||0;
      seen.set(base,occurrence+1);return {element,key:base+'|'+occurrence};
    });
  }
  function captureControl(element){
    const type=String(element.type||'').toLowerCase();
    if(type==='file'||type==='password')return null;
    const contentEditable=element.isContentEditable===true||attribute(element,'contenteditable')==='true';
    const saved={type,contentEditable};
    if(contentEditable)saved.html=element.innerHTML;
    else if(type==='checkbox'||type==='radio')saved.checked=!!element.checked;
    else if(element.tagName==='SELECT'&&element.multiple)saved.selectedValues=Array.from(element.options||[]).filter(option=>option.selected).map(option=>String(option.value));
    else if('value' in element)saved.value=element.value;
    if(Number.isInteger(element.selectionStart))saved.selectionStart=element.selectionStart;
    if(Number.isInteger(element.selectionEnd))saved.selectionEnd=element.selectionEnd;
    if(Number.isFinite(element.scrollTop))saved.scrollTop=element.scrollTop;
    if(Number.isFinite(element.scrollLeft))saved.scrollLeft=element.scrollLeft;
    return saved;
  }
  function applyControl(element,saved){
    if(!element||!saved)return;
    try{
      if(saved.contentEditable)element.innerHTML=saved.html;
      else if(saved.type==='checkbox'||saved.type==='radio')element.checked=saved.checked;
      else if(Array.isArray(saved.selectedValues)){
        const selected=new Set(saved.selectedValues);
        Array.from(element.options||[]).forEach(option=>{option.selected=selected.has(String(option.value))});
      }else if('value' in saved)element.value=saved.value;
      if(Number.isInteger(saved.selectionStart)&&Number.isInteger(saved.selectionEnd)&&typeof element.setSelectionRange==='function')element.setSelectionRange(saved.selectionStart,saved.selectionEnd);
      if(Number.isFinite(saved.scrollTop))element.scrollTop=saved.scrollTop;
      if(Number.isFinite(saved.scrollLeft))element.scrollLeft=saved.scrollLeft;
    }catch(_){}
  }
  function capture(){
    const snapshot={view:currentView(),hash:window.location?.hash||'',scrollX:Number(window.scrollX||0),scrollY:Number(window.scrollY||0),roots:[],focused:null};
    for(const root of roots()){
      const details=keyed(Array.from(root.querySelectorAll('details')),root,'details').map(({element,key})=>({key,open:!!element.open}));
      const liveControls=Array.from(root.querySelectorAll(controlSelector));
      const controls=keyed(liveControls,root,'control').map(({element,key})=>({key,state:captureControl(element)})).filter(item=>item.state);
      const scrollables=keyed(Array.from(root.querySelectorAll('*')).filter(element=>Number(element.scrollTop||0)!==0||Number(element.scrollLeft||0)!==0),root,'scroll').map(({element,key})=>({key,top:Number(element.scrollTop||0),left:Number(element.scrollLeft||0)}));
      const active=document.activeElement;
      if(active&&root.contains?.(active)){
        const activeItem=keyed(liveControls,root,'control').find(item=>item.element===active);
        if(activeItem)snapshot.focused={root:rootId(root),key:activeItem.key};
      }
      snapshot.roots.push({id:rootId(root),details,controls,scrollables});
    }
    return snapshot;
  }
  function savedControl(snapshot,focused){
    const root=snapshot.roots.find(item=>item.id===focused.root);
    return root?.controls.find(item=>item.key===focused.key)?.state||null;
  }
  function restore(snapshot){
    if(!snapshot)return;
    for(const savedRoot of snapshot.roots){
      const root=document.getElementById(savedRoot.id);if(!root)continue;
      const detailMap=new Map(keyed(Array.from(root.querySelectorAll('details')),root,'details').map(item=>[item.key,item.element]));
      for(const item of savedRoot.details){const target=detailMap.get(item.key);if(target)target.open=item.open}
      const controlMap=new Map(keyed(Array.from(root.querySelectorAll(controlSelector)),root,'control').map(item=>[item.key,item.element]));
      for(const item of savedRoot.controls)applyControl(controlMap.get(item.key),item.state);
      const scrollMap=new Map(keyed(Array.from(root.querySelectorAll('*')),root,'scroll').map(item=>[item.key,item.element]));
      for(const item of savedRoot.scrollables){const target=scrollMap.get(item.key);if(target){target.scrollTop=item.top;target.scrollLeft=item.left}}
    }
    const schedule=callback=>{
      if(typeof window.requestAnimationFrame==='function')window.requestAnimationFrame(callback);
      else setTimeout(callback,0);
    };
    schedule(()=>{
      if(snapshot.view!==currentView()||snapshot.hash!==(window.location?.hash||''))return;
      try{window.scrollTo(snapshot.scrollX,snapshot.scrollY)}catch(_){}
      if(snapshot.focused){
        const root=document.getElementById(snapshot.focused.root);
        if(root){
          const target=keyed(Array.from(root.querySelectorAll(controlSelector)),root,'control').find(item=>item.key===snapshot.focused.key)?.element;
          if(target){
            try{target.focus({preventScroll:true})}catch(_){try{target.focus()}catch(__){}}
            applyControl(target,savedControl(snapshot,snapshot.focused));
          }
        }
      }
    });
  }
  let lastView=currentView(),lastHash=window.location?.hash||'';
  function stableRender(){
    const beforeView=currentView(),beforeHash=window.location?.hash||'';
    // Admin refreshes are the only background repaints that need to preserve
    // open panels, filters, drafts, and nested table scroll. Avoid walking the
    // full Home/feed DOM on every same-route realtime update.
    if(beforeView!=='admin'){
      try{return originalRender.apply(this,arguments)}
      finally{
        lastView=currentView();
        lastHash=window.location?.hash||'';
      }
    }
    const snapshot=beforeView===lastView&&beforeHash===lastHash?capture():null;
    let result;
    try{result=originalRender.apply(this,arguments);return result}
    finally{
      const afterView=currentView(),afterHash=window.location?.hash||'';
      if(snapshot&&beforeView===afterView&&beforeHash===afterHash)restore(snapshot);
      lastView=afterView;lastHash=afterHash;
    }
  }
  window.render=stableRender;
  window.__neisBackgroundViewStabilityV1=true;
  window.NEISBackgroundViewStability={version:'1.0',snapshot:capture};
})();