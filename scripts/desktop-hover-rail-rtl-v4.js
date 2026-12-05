/* NEIS Circle: desktop sidebar labels, RTL corrections and route-active state.
   Keeps the original hover/pin behavior and does not intercept navigation actions. */
(()=> {
  'use strict';
  let ready=false;
  const labels={
    home:['Home','الرئيسية'],discover:['Discover','اكتشف'],circles:['Circles','المجتمعات'],
    messages:['Messages','الرسائل'],connections:['Connections','العلاقات'],
    library:['Saved','المحفوظات'],opportunities:['Opportunities','الفرص'],
    gallery:['Gallery','المعرض'],articles:['Articles','المقالات'],study:['Study','الدراسة'],
    timetable:['Timetable','الجدول'],admin:['Admin','الإدارة'],settings:['Settings','الإعدادات']
  };
  const viewToNav={
    home:'home',discover:'discover',circles:'circles','circle-detail':'circles',
    messages:'messages',connections:'connections',library:'library',saved:'library',
    opportunities:'opportunities',gallery:'gallery',articles:'articles',study:'study',
    timetable:'timetable',admin:'admin',notifications:null,search:'discover','profile-detail':null
  };
  const routeToNav={
    home:'home',discover:'discover',circles:'circles',messages:'messages',
    connections:'connections',library:'library',saved:'library',opportunities:'opportunities',
    gallery:'gallery',articles:'articles',study:'study',timetable:'timetable',
    admin:'admin',notifications:null,search:'discover',post:'home',profile:null
  };
  function arabic(){
    return document.body.classList.contains('rtl') ||
      document.documentElement.dir==='rtl' ||
      (typeof state!=='undefined' && state?.lang==='ar');
  }
  function currentView(){
    try{
      if(typeof state!=='undefined'&&state?.view)return String(state.view);
      if(window.state?.view)return String(window.state.view);
    }catch(_){}
    return '';
  }
  function activeNavigation(){
    const viewRoot=document.getElementById('view');
    // The rendered page outranks stale navigation state and old active classes.
    if(viewRoot?.querySelector('.gallery-category-switch,.gallery-toolbar'))return 'gallery';
    if(viewRoot?.querySelector('.circle-header-card,.circle-home-dashboard,.circle-tabs,.circle-home-feed'))return 'circles';
    const raw=String(location.hash||'').replace(/^#\/?/,'');
    const head=raw.split(/[/?]/)[0].toLowerCase();
    if(head&&Object.prototype.hasOwnProperty.call(routeToNav,head))return routeToNav[head];
    const view=currentView();
    return Object.prototype.hasOwnProperty.call(viewToNav,view)?viewToNav[view]:null;
  }
  function syncActive(nav){
    const active=activeNavigation();
    for(const button of nav.querySelectorAll('button.nav-btn[data-nav]')){
      const selected=!!active&&button.dataset.nav===active;
      if(button.classList.contains('active')!==selected)button.classList.toggle('active',selected);
      if(selected){
        if(button.getAttribute('aria-current')!=='page')button.setAttribute('aria-current','page');
      }else if(button.hasAttribute('aria-current'))button.removeAttribute('aria-current');
    }
  }
  function sync(){
    const nav=document.querySelector('.rail.neis-hover-rail .rail-nav');
    if(!nav)return;
    const ar=arabic();
    for(const button of nav.querySelectorAll('button.nav-btn')){
      const key=button.dataset.nav||button.dataset.action;
      const name=labels[key]?.[ar?1:0];
      const label=button.querySelector('.neis-rail-label');
      if(name&&label&&label.textContent!==name)label.textContent=name;
    }
    const subtitle=document.querySelector('.rail.neis-hover-rail .neis-rail-brand-name small');
    if(subtitle)subtitle.textContent=ar?'شبكة الطلاب':'student network';
    const pin=document.querySelector('.rail.neis-hover-rail .neis-rail-pin');
    const pinLabel=pin?.querySelector('.neis-rail-pin-label');
    if(pinLabel&&pin){
      const pressed=pin.getAttribute('aria-pressed')==='true';
      const label=pressed?(ar?'إلغاء التثبيت':'Unpin sidebar'):(ar?'تثبيت القائمة':'Pin sidebar');
      if(pinLabel.textContent!==label)pinLabel.textContent=label;
      if(pin.getAttribute('aria-label')!==label)pin.setAttribute('aria-label',label);
    }
    syncActive(nav);
  }
  function init(){
    if(ready)return;
    const nav=document.querySelector('.rail.neis-hover-rail .rail-nav');
    if(!nav)return;
    ready=true;
    sync();
    const navObserver=new MutationObserver(()=>sync());
    navObserver.observe(nav,{subtree:true,attributes:true,
      attributeFilter:['title','aria-label','data-nav','data-action','class']});
    const localeObserver=new MutationObserver(()=>sync());
    localeObserver.observe(document.body,{attributes:true,attributeFilter:['class','dir']});
    localeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['dir','lang']});
    const viewRoot=document.getElementById('view');
    if(viewRoot){
      const viewObserver=new MutationObserver(()=>queueMicrotask(sync));
      viewObserver.observe(viewRoot,{subtree:true,childList:true});
    }
    window.addEventListener('hashchange',sync,{passive:true});
    window.addEventListener('popstate',sync,{passive:true});
    window.addEventListener('pageshow',sync,{passive:true});
    document.addEventListener('click',event=>{
      if(event.target?.closest?.('.rail.neis-hover-rail [data-nav]'))queueMicrotask(sync);
    },true);
    const pin=document.querySelector('.rail.neis-hover-rail .neis-rail-pin');
    if(pin)pin.addEventListener('click',()=>queueMicrotask(sync));
    window.NEISSidebarRouteSync=Object.freeze({sync,activeNavigation});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();
