/* NEIS Circle video embed parser — YouTube + Google Drive without changing post storage schema. */
(function(){
  function clean(value){return String(value||'').trim()}

  function youtubeVideoId(value){
    try{
      const url=new URL(clean(value));
      if(url.protocol!=='https:')return '';
      const host=url.hostname.toLowerCase().replace(/^www\./,'');
      let id='';
      if(host==='youtu.be')id=url.pathname.split('/').filter(Boolean)[0]||'';
      else if(host==='youtube.com'||host==='m.youtube.com'||host==='music.youtube.com'||host==='youtube-nocookie.com'){
        if(url.pathname==='/watch')id=url.searchParams.get('v')||'';
        else{
          const parts=url.pathname.split('/').filter(Boolean);
          if(['shorts','embed','live'].includes(parts[0]))id=parts[1]||'';
        }
      }
      return /^[A-Za-z0-9_-]{11}$/.test(id)?id:'';
    }catch{return ''}
  }

  function googleDriveFileId(value){
    try{
      const url=new URL(clean(value));
      if(url.protocol!=='https:')return '';
      const host=url.hostname.toLowerCase().replace(/^www\./,'');
      if(host!=='drive.google.com')return '';
      const parts=url.pathname.split('/').filter(Boolean);
      let id='';
      const fileIndex=parts.indexOf('file');
      if(fileIndex>=0&&parts[fileIndex+1]==='d')id=parts[fileIndex+2]||'';
      if(!id&&parts[0]==='open')id=url.searchParams.get('id')||'';
      if(!id&&parts[0]==='uc')id=url.searchParams.get('id')||'';
      return /^[A-Za-z0-9_-]{10,}$/.test(id)?id:'';
    }catch{return ''}
  }

  function parse(value){
    const original=clean(value);
    const youtubeId=youtubeVideoId(original);
    if(youtubeId){
      return {
        provider:'youtube',
        id:youtubeId,
        original,
        embedUrl:\`https://www.youtube.com/embed/\${youtubeId}?playsinline=1&rel=0\`
      };
    }
    const driveId=googleDriveFileId(original);
    if(driveId){
      return {
        provider:'google-drive',
        id:driveId,
        original,
        embedUrl:\`https://drive.google.com/file/d/\${driveId}/preview\`
      };
    }
    return null;
  }

  // Native lazy iframe loading alone can start many desktop YouTube players
  // within the browser's large preload distance. Defer the actual YouTube
  // request until the player is close to the viewport. Mobile keeps its
  // existing native lazy-loading path unchanged.
  let desktopMedia=null;
  try{
    desktopMedia=typeof window.matchMedia==='function'
      ?window.matchMedia('(min-width: 761px)'):null;
  }catch(_){desktopMedia=null}

  const canObserve=!!(
    desktopMedia&&window.document?.documentElement&&
    typeof window.IntersectionObserver==='function'&&
    typeof window.MutationObserver==='function'
  );

  function shouldDeferYoutube(){
    return !!(canObserve&&desktopMedia.matches);
  }

  function trustedYoutubeSource(value){
    try{
      const url=new URL(clean(value));
      return url.protocol==='https:'&&url.hostname==='www.youtube.com'&&
        /^\/embed\/[A-Za-z0-9_-]{11}$/.test(url.pathname)
        ?url.href:'';
    }catch{return ''}
  }

  function installDesktopYoutubeLoader(){
    if(!canObserve)return;
    const doc=window.document;
    const observed=new WeakSet();

    function hydrate(frame,eager){
      const raw=frame?.getAttribute?.('data-neis-youtube-src');
      if(!raw)return false;
      const src=trustedYoutubeSource(raw);
      frame.removeAttribute('data-neis-youtube-src');
      if(!src)return false;
      frame.setAttribute('loading',eager?'eager':'lazy');
      frame.setAttribute('src',src);
      return true;
    }

    const io=new window.IntersectionObserver(entries=>{
      for(const entry of entries){
        if(!entry.isIntersecting&&!(entry.intersectionRatio>0))continue;
        if(hydrate(entry.target,true))io.unobserve(entry.target);
      }
    },{rootMargin:'520px 0px',threshold:0.01});

    function observeFrame(frame){
      if(!frame?.getAttribute?.('data-neis-youtube-src'))return;
      if(!shouldDeferYoutube()){
        hydrate(frame,false);
        return;
      }
      if(observed.has(frame))return;
      observed.add(frame);
      io.observe(frame);
    }

    function scan(node){
      if(!node)return;
      if(node.nodeType===1&&node.matches?.('iframe[data-neis-youtube-src]'))observeFrame(node);
      node.querySelectorAll?.('iframe[data-neis-youtube-src]').forEach(observeFrame);
    }

    const mutations=new window.MutationObserver(records=>{
      for(const record of records){
        for(const node of record.addedNodes||[])scan(node);
      }
    });
    mutations.observe(doc.documentElement,{childList:true,subtree:true});
    scan(doc.documentElement);

    const onViewportModeChange=event=>{
      if(event.matches)return;
      doc.querySelectorAll('iframe[data-neis-youtube-src]').forEach(frame=>{
        if(hydrate(frame,false))io.unobserve(frame);
      });
    };
    if(typeof desktopMedia.addEventListener==='function')
      desktopMedia.addEventListener('change',onViewportModeChange);
    else if(typeof desktopMedia.addListener==='function')
      desktopMedia.addListener(onViewportModeChange);
  }

  window.NEISVideoEmbeds={
    version:'176.4',
    parse,
    isValid:value=>!!parse(value),
    youtubeVideoId,
    googleDriveFileId,
    shouldDeferYoutube
  };

  installDesktopYoutubeLoader();
})();
