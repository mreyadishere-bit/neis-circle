/* NEIS Circle video embed parser — viewport-aware YouTube iframe loading. */
(function(){
  'use strict';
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
        embedUrl:'https://www.youtube.com/embed/'+youtubeId+'?playsinline=1&rel=0'
      };
    }
    const driveId=googleDriveFileId(original);
    if(driveId){
      return {
        provider:'google-drive',
        id:driveId,
        original,
        embedUrl:'https://drive.google.com/file/d/'+driveId+'/preview'
      };
    }
    return null;
  }

  // NEIS_DESKTOP_YOUTUBE_VIEWPORT_LOAD_V1
  // Keep the native YouTube iframe/player UI. Only defer assigning its src
  // until the post is close to the viewport, so distant feed posts cannot
  // initialize several competing players at once.
  const SELECTOR='iframe[data-neis-youtube-src]';
  let playerObserver=null;
  let mutationObserver=null;
  let queuedPlayers=0;
  let loadedPlayers=0;
  let desktopMode=false;

  function loadPlayer(frame){
    if(!frame||!frame.isConnected)return;
    const src=clean(frame.getAttribute?.('data-neis-youtube-src'));
    if(!src)return;
    frame.setAttribute('src',src);
    frame.removeAttribute('data-neis-youtube-src');
    if(frame.dataset)frame.dataset.neisYoutubeLoaded='1';
    loadedPlayers++;
    if(playerObserver)playerObserver.unobserve(frame);
  }

  function registerPlayer(frame){
    if(!frame||!frame.matches?.(SELECTOR))return;
    if(frame.dataset?.neisYoutubeQueued==='1')return;
    const src=clean(frame.getAttribute?.('data-neis-youtube-src'));
    if(!src)return;
    if(frame.dataset)frame.dataset.neisYoutubeQueued='1';
    queuedPlayers++;

    if(typeof window.IntersectionObserver!=='function'){
      loadPlayer(frame);
      return;
    }

    if(!playerObserver){
      desktopMode=window.matchMedia?.('(min-width: 761px)')?.matches===true;
      // Desktop uses a tighter lead-in because wide viewports otherwise cause
      // multiple near-feed videos to initialize together. Mobile keeps a
      // slightly wider lead-in to avoid a blank player during fast scrolling.
      const rootMargin=desktopMode?'300px 0px':'560px 0px';
      playerObserver=new window.IntersectionObserver(entries=>{
        for(const entry of entries){
          if(!entry.isIntersecting)continue;
          if(entry.target?.isConnected)loadPlayer(entry.target);
          else{
            playerObserver?.unobserve(entry.target);
            if(entry.target?.dataset)delete entry.target.dataset.neisYoutubeQueued;
          }
        }
      },{root:null,rootMargin,threshold:0});
    }
    playerObserver.observe(frame);
  }

  function scanPlayers(root){
    if(!root)return;
    if(root.matches?.(SELECTOR))registerPlayer(root);
    root.querySelectorAll?.(SELECTOR)?.forEach(registerPlayer);
  }

  function startViewportLoading(){
    if(!document?.documentElement)return;
    scanPlayers(document.documentElement);
    if(typeof window.MutationObserver==='function'){
      mutationObserver=new window.MutationObserver(records=>{
        for(const record of records){
          record.addedNodes?.forEach(scanPlayers);
        }
      });
      mutationObserver.observe(document.documentElement,{childList:true,subtree:true});
    }
  }

  if(typeof document!=='undefined'){
    if(document.readyState==='loading'){
      document.addEventListener('DOMContentLoaded',startViewportLoading,{once:true});
    }else{
      startViewportLoading();
    }
  }

  window.NEISVideoEmbeds={
    version:'176.4',
    parse,
    isValid:value=>!!parse(value),
    youtubeVideoId,
    googleDriveFileId,
    viewportLoading:Object.freeze({
      snapshot:()=>({queued:queuedPlayers,loaded:loadedPlayers,desktop:desktopMode}),
      observe:scanPlayers
    })
  };
})();
