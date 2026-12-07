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
        embedUrl:`https://www.youtube-nocookie.com/embed/${youtubeId}`
      };
    }
    const driveId=googleDriveFileId(original);
    if(driveId){
      return {
        provider:'google-drive',
        id:driveId,
        original,
        embedUrl:`https://drive.google.com/file/d/${driveId}/preview`
      };
    }
    return null;
  }

  function youtubePlayerUrl(id){
    const value=clean(id);
    if(!/^[A-Za-z0-9_-]{11}$/.test(value))return '';
    return `https://www.youtube-nocookie.com/embed/${value}?autoplay=1&playsinline=1&rel=0`;
  }

  let connectionsPrepared=false;
  function preparePlayerConnections(){
    if(connectionsPrepared||typeof document==='undefined'||!document.head)return;
    connectionsPrepared=true;
    for(const host of ['https://www.youtube-nocookie.com','https://www.google.com']){
      const link=document.createElement('link');
      link.rel='preconnect';
      link.href=host;
      link.crossOrigin='anonymous';
      link.dataset.neisYoutubePreconnect='true';
      document.head.appendChild(link);
    }
  }
  function delegatedTarget(event){
    return event.target?.closest?.('[data-neis-youtube-load]')||null;
  }
  function onPlayerIntent(event){
    if(delegatedTarget(event))preparePlayerConnections();
  }
  // NEIS_YOUTUBE_CLICK_ACTIVATION_IS_IDEMPOTENT_V1
  function onPlayerClick(event){
    const button=delegatedTarget(event);
    if(!button)return;
    const id=String(button.dataset.neisYoutubeLoad||'');
    const source=youtubePlayerUrl(id);
    const frame=button.closest('.post-youtube-lazy');
    if(!source||!frame)return;
    event.preventDefault();
    event.stopPropagation();
    // Delegated click events can arrive twice (for example from rapid
    // pointer activation). Never replace an iframe that has already mounted.
    if(frame.dataset.neisYoutubePlayerState==='mounted'||frame.querySelector('iframe'))return;
    frame.dataset.neisYoutubePlayerState='mounting';
    try{
      const iframe=document.createElement('iframe');
      iframe.src=source;
      iframe.title=button.dataset.youtubeTitle||'Embedded YouTube video';
      iframe.loading='eager';
      iframe.referrerPolicy='strict-origin-when-cross-origin';
      iframe.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      iframe.allowFullscreen=true;
      iframe.setAttribute('allowfullscreen','');
      iframe.setAttribute('fetchpriority','high');
      preparePlayerConnections();
      frame.replaceChildren(iframe);
      frame.dataset.neisYoutubePlayerState='mounted';
      frame.classList.add('is-playing');
    }catch(error){
      delete frame.dataset.neisYoutubePlayerState;
      throw error;
    }
  }
  if(typeof document!=='undefined'&&document.addEventListener){
    document.addEventListener('pointerover',onPlayerIntent,{passive:true});
    document.addEventListener('focusin',onPlayerIntent);
    document.addEventListener('click',onPlayerClick,true);
  }

  window.NEISVideoEmbeds={
    version:'176.1',
    parse,
    isValid:value=>!!parse(value),
    youtubeVideoId,
    youtubePlayerUrl,
    googleDriveFileId
  };
})();
