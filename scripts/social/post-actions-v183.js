/* NEIS Circle v183 — one reliable post-action path for every feed.
   Handles Home and Circle post cards before the legacy document bubble handler. */
(()=> {
  'use strict';
  if(window.__NEISPostActions183)return;
  const pending=new WeakSet();
  const same=(a,b)=>String(a??'')===String(b??'');
  function appState(){try{return typeof state!=='undefined'?state:null}catch(_){return null}}
  function appToast(message){try{if(typeof toast==='function')toast(message)}catch(_){}}
  function postFor(id){
    const s=appState();
    return s?.posts?.find(post=>same(post.id,id))||null;
  }
  function targetRoute(post){
    const id=String(post?.id||'');
    if(!id)return '';
    const circleId=String(post.circle_id||'');
    return circleId
      ? 'circles/'+encodeURIComponent(circleId)+'/home?post='+encodeURIComponent(id)
      : 'post/'+encodeURIComponent(id);
  }
  function setButtonState(button,active){
    if(!button?.isConnected)return;
    button.classList.toggle('active',!!active);
    button.setAttribute('aria-pressed',String(!!active));
  }
  function notifyError(error,action){
    let message=String(error?.message||error||'');
    try{if(typeof safeError==='function')message=safeError(error,action)}catch(_){}
    appToast(message||'This action could not be completed. Please try again.');
  }
  async function copyShareLink(post){
    const route=targetRoute(post);
    const url=location.origin+location.pathname+'#/'+route;
    try{
      if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(url);
      else if(typeof window.prompt==='function'){window.prompt('Copy this post link',url);return}
      else throw new Error('Clipboard access is unavailable');
      appToast('Link copied');
    }catch(error){
      if(error?.name==='AbortError')return;
      try{if(typeof window.prompt==='function'){window.prompt('Copy this post link',url);return}}catch(_){}
      notifyError(error,'share this post');
    }
  }
  async function togglePostAction(button,action,post,id){
    const s=appState();
    const key=action==='like'?'liked':'saved';
    const table=action==='like'?'reactions':'bookmarks';
    const current=Array.isArray(s[key])?s[key]:[];
    const previous=current.slice();
    const wasActive=current.some(value=>same(value,id));
    const next=!wasActive;
    const previousLikes=Number(post.likes||0);
    if(typeof sb!=='undefined'&&sb&&typeof requireAccount==='function'&&!requireAccount())return;
    if(pending.has(button))return;
    pending.add(button);
    if(button)button.disabled=true;
    s[key]=next?[...current.filter(value=>!same(value,id)),id]:current.filter(value=>!same(value,id));
    if(action==='like')post.likes=Math.max(0,previousLikes+(next?1:-1));
    setButtonState(button,next);
    try{
      if(typeof sb!=='undefined'&&sb){
        if(typeof liveToggle==='function')await liveToggle(table,id,next);
        else{
          const query=next
            ? sb.from(table).insert({user_id:authUser.id,post_id:id})
            : sb.from(table).delete().match({user_id:authUser.id,post_id:id});
          const result=await query;
          if(result?.error)throw result.error;
        }
      }
      try{if(typeof save==='function')save()}catch(_){}
      if(action==='like'){
        if(typeof refreshPostReactionCount==='function'){
          try{await refreshPostReactionCount(id)}catch(error){console.warn('[NEIS post like refresh]',error)}
        }else if(typeof patchVisiblePostState==='function')patchVisiblePostState(id);
      }else if(typeof patchVisiblePostState==='function')patchVisiblePostState(id);
    }catch(error){
      s[key]=previous;
      if(action==='like')post.likes=previousLikes;
      setButtonState(button,wasActive);
      try{if(typeof save==='function')save()}catch(_){}
      notifyError(error,action==='like'?'react to this post':'save this post');
    }finally{
      pending.delete(button);
      if(button?.isConnected)button.disabled=false;
    }
  }
  async function handleClick(event){
    const button=event.target?.closest?.('#view .post .post-actions [data-action]');
    if(!button)return;
    const action=button.dataset.action;
    if(!['like','comments','save','share'].includes(action))return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation?.();
    const id=String(button.dataset.id||'').trim();
    if(!id)return;
    const post=postFor(id);
    if(!post){appToast('This post is no longer available. Refresh and try again.');return}
    if(action==='comments'){
      try{
        if(typeof comments==='function')await comments(id);
        else if(typeof routeTo==='function')routeTo('post/'+encodeURIComponent(id));
        else appToast('Replies are unavailable right now.');
      }catch(error){notifyError(error,'open replies')}
      return;
    }
    if(action==='share'){await copyShareLink(post);return}
    await togglePostAction(button,action,post,id);
  }
  document.addEventListener('click',handleClick,true);
  window.__NEISPostActions183=true;
  window.NEISPostActionDelegate=Object.freeze({handleClick,targetRoute});
})();
