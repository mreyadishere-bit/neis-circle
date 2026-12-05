/* NEIS Circle Secondary Data v173
   Resource-scoped loaders for non-core data.
   Prevents Articles/Gallery/Badges/Admin reports from riding every global refresh. */
(function(){
  'use strict';
  if(window.__neisSecondaryDataV173)return;
  window.__neisSecondaryDataV173=true;

  const PREFIX='neis-secondary-v173:';
  const memory=new Map();
  const inflight=new Map();
  const ttl={
    articles:3*60*1000,
    gallery:3*60*1000,
    badges:5*60*1000,
    reports:30*1000
  };

  const userKey=()=>String(window.authUser?.id||'guest');
  const cacheKey=name=>PREFIX+userKey()+':'+name;
  const cacheable=name=>name!=='reports';

  function readCache(name){
    if(!cacheable(name)||!window.authUser)return null;
    try{
      const raw=sessionStorage.getItem(cacheKey(name));
      if(!raw)return null;
      const parsed=JSON.parse(raw);
      if(!Array.isArray(parsed?.rows)||!Number(parsed?.savedAt))return null;
      const age=Math.max(0,Date.now()-Number(parsed.savedAt));
      return {rows:parsed.rows,savedAt:Number(parsed.savedAt),fresh:age<(ttl[name]||0)};
    }catch(_){return null}
  }
  function writeCache(name,rows){
    if(!cacheable(name)||!window.authUser||!Array.isArray(rows))return;
    try{sessionStorage.setItem(cacheKey(name),JSON.stringify({savedAt:Date.now(),rows}))}catch(_){}
  }
  function clearCache(name){
    try{
      if(name)sessionStorage.removeItem(cacheKey(name));
      else{
        for(let i=sessionStorage.length-1;i>=0;i--){
          const key=sessionStorage.key(i);
          if(key?.startsWith(PREFIX))sessionStorage.removeItem(key);
        }
      }
    }catch(_){}
  }
  function rowsFor(name){
    if(name==='articles')return state.articles||[];
    if(name==='gallery')return state.gallery||[];
    if(name==='badges')return state.profileBadges||[];
    if(name==='reports')return state.reports||[];
    return [];
  }
  function setRows(name,rows){
    const data=Array.isArray(rows)?rows:[];
    if(name==='articles')state.articles=data;
    else if(name==='gallery'){state.gallery=data;state.galleryLoaded=true;state.galleryLoading=false;state.galleryLoadError=false;}
    else if(name==='badges')state.profileBadges=data;
    else if(name==='reports')state.reports=data;
    return data;
  }
  function applyCached(name,cache){
    setRows(name,cache.rows);
    memory.set(name,{loadedAt:cache.savedAt,userId:userKey()});
    return cache.rows;
  }
  function apply(name,rows){
    const data=setRows(name,rows);
    memory.set(name,{loadedAt:Date.now(),userId:userKey()});
    if(cacheable(name))writeCache(name,data);
    return data;
  }
  function seed(name,rows){
    if(!Array.isArray(rows))return rows;
    return apply(name,rows);
  }
  function isFresh(name){
    const item=memory.get(name);
    return !!item&&item.userId===userKey()&&Date.now()-item.loadedAt<(ttl[name]||0);
  }
  async function request(name){
    if(name==='articles')return sb.from('articles').select('*,author:profiles!articles_author_id_fkey(full_name,username,grade,branch)').order('created_at',{ascending:false});
    if(name==='gallery')return sb.from('gallery_items').select('id,author_id,image_url,created_at,approved,category,author:profiles!gallery_items_author_id_fkey(full_name,username,grade,branch)').order('created_at',{ascending:false});
    if(name==='badges')return sb.from('profile_badges').select('user_id,badge_key,awarded_at');
    if(name==='reports'){
      if(!state.isAdmin)return {data:[],error:null};
      return sb.rpc('admin_report_details');
    }
    return {data:[],error:new Error('unknown_secondary_resource')};
  }
  function shouldRenderRevalidatedResource(name){
    if(name==='gallery')return state.view==='gallery'||state.view==='admin';
    if(name==='articles')return state.view==='articles'||state.view==='admin';
    if(name==='badges')return state.view==='profile-detail';
    return false;
  }
  async function requestRows(name,{background=false}={}){
    if(inflight.has(name))return inflight.get(name);
    const requestedUser=userKey();
    const previousRows=rowsFor(name);
    if(name==='gallery'){state.galleryLoading=true;state.galleryLoadError=false;}
    let galleryTimeout=null;
    const galleryAbort=name==='gallery'&&typeof AbortController==='function'?new AbortController():null;
    const promise=(async()=>{
      try{
        const pending=request(name);
        const query=galleryAbort&&typeof pending?.abortSignal==='function'
          ?pending.abortSignal(galleryAbort.signal):pending;
        const result=name==='gallery'
          ?await Promise.race([query,new Promise((_,reject)=>{
            galleryTimeout=setTimeout(()=>{
              try{galleryAbort?.abort()}catch(_){}
              reject(new Error('gallery_load_timeout'));
            },15000);
          })])
          :await query;
        if(galleryTimeout!==null){clearTimeout(galleryTimeout);galleryTimeout=null;}
        if(requestedUser!==userKey())return rowsFor(name);
        if(result?.error)throw result.error;
        const nextRows=apply(name,result?.data||[]);
        if(background&&JSON.stringify(previousRows)!==JSON.stringify(nextRows)&&
           requestedUser===userKey()&&shouldRenderRevalidatedResource(name)&&
           typeof render==='function'){
          render();
        }
        return nextRows;
      }catch(error){
        if(background){
          console.warn('[NEIS secondary] '+name+' background refresh failed',error);
          if(name==='gallery')state.galleryLoading=false;
          return previousRows;
        }
        if(name==='gallery'){
          state.galleryLoading=false;
          state.galleryLoaded=true;
          state.galleryLoadError=true;
        }
        throw error;
      }finally{
        if(galleryTimeout!==null)clearTimeout(galleryTimeout);
        if(inflight.get(name)===promise)inflight.delete(name);
      }
    })();
    inflight.set(name,promise);
    return promise;
  }
  async function load(name,{force=false,useCache=true}={}){
    if(!sb||!authUser){
      if(name==='gallery'){
        state.galleryLoading=false;
        state.galleryLoaded=true;
        state.galleryLoadError=false;
      }
      return [];
    }
    if(!force&&isFresh(name))return rowsFor(name);
    if(!force&&useCache&&cacheable(name)){
      const cached=readCache(name);
      if(cached){
        applyCached(name,cached);
        if(!cached.fresh)void requestRows(name,{background:true});
        return cached.rows;
      }
    }
    return requestRows(name);
  }
  function invalidate(name){
    memory.delete(name);
    if(cacheable(name))clearCache(name);
  }
  async function ensureForView(view){
    const current=String(view||state.view||'');
    const tasks=[];
    if(current==='articles'||current==='home'||current==='messages')tasks.push('articles');
    if(current==='gallery'||current==='admin')tasks.push('gallery');
    if(current==='admin'&&!tasks.includes('articles'))tasks.push('articles');
    if(current==='profile-detail')tasks.push('badges');
    if(current==='admin')tasks.push('reports');
    if(!tasks.length)return;
    const before=current;
    let changed=false;
    await Promise.all(tasks.map(async name=>{
      const fresh=isFresh(name);
      try{await load(name);if(!fresh)changed=true}catch(_){
        if(name==='gallery'&&state.view===before&&typeof render==='function')render();
      }
    }));
    if(changed&&state.view===before&&typeof render==='function'){
      // Never force a Home rebuild for secondary data; active media must keep playing.
      if(before!=='home')render();
    }
  }
  function clearUser(){
    state.galleryLoading=false;
    state.galleryLoaded=false;
    state.galleryLoadError=false;
    memory.clear();
    inflight.clear();
    clearCache();
  }

  window.NEISSecondaryData={
    version:'173.2',
    load,
    loadArticles:options=>load('articles',options),
    loadGallery:options=>load('gallery',options),
    loadBadges:options=>load('badges',options),
    loadReports:options=>load('reports',options),
    ensureForView,
    seed,
    invalidate,
    clearUser,
    isFresh
  };
})();