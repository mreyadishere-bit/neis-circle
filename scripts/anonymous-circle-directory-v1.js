/* Anonymous Circle admin directory operations — isolated from shared Circle membership logic. */
(function(){
  'use strict';
  let activeLoad=null;

  async function load(circleId, deps={}){
    const {state,getClient,getUserId,same,shouldRender,onRender}=deps;
    const userId=String(getUserId?.()||'');
    const targetId=String(circleId||'');
    const key=userId+'|'+targetId;
    if(!targetId||!userId||!getClient?.())return false;
    if(activeLoad?.key===key)return activeLoad.promise;
    if(state.anonymousCircleDirectoryUserId!==userId){
      state.anonymousCircleDirectory=[];
      state.anonymousCircleDirectoryCircleId='';
      state.anonymousCircleDirectoryError=null;
      state.anonymousCircleDirectoryUserId=userId;
    }
    state.anonymousCircleDirectoryLoading=true;
    const promise=(async()=>{
      const client=getClient?.();
      const {data,error}=await client.rpc('neis_anonymous_member_directory');
      if(String(getUserId?.()||'')!==userId)return false;
      if(error){
        state.anonymousCircleDirectoryError=error;
        state.anonymousCircleDirectory=[];
        state.anonymousCircleDirectoryCircleId=targetId;
        console.warn('[NEIS Anonymous member directory]',error);
      }else{
        state.anonymousCircleDirectory=data||[];
        state.anonymousCircleDirectoryError=null;
        state.anonymousCircleDirectoryCircleId=targetId;
      }
      state.anonymousCircleDirectoryLoading=false;
      if(shouldRender?.(targetId))onRender?.();
      return !error;
    })();
    activeLoad={key,promise};
    try{return await promise}
    finally{if(activeLoad?.promise===promise)activeLoad=null}
  }

  async function refresh(deps={}){
    const {state}=deps;
    const circleId=state?.activeCircleId;
    if(!circleId)return false;
    state.anonymousCircleDirectoryCircleId='';
    return load(circleId,deps);
  }

  async function lookup(anonymousId,deps={}){
    const client=deps.getClient?.();
    const userId=String(deps.getUserId?.()||'');
    if(!client||!userId||!deps.isMainAdminUser?.())return {data:null,error:new Error('Main administrator access is required.')};
    const result=await client.rpc('neis_main_admin_lookup_anonymous_id',{p_anonymous_id:String(anonymousId||'')});
    if(String(deps.getUserId?.()||'')!==userId)return {data:null,error:new Error('Session changed while loading this result.')};
    return result;
  }

  async function setRole(anonymousId,role,deps={}){
    const client=deps.getClient?.();
    const userId=String(deps.getUserId?.()||'');
    if(!client||!userId)return {error:new Error('Anonymous Circle client is unavailable.')};
    const result=await client.rpc('neis_anonymous_member_set_role',{
      p_anonymous_id:String(anonymousId||''),
      p_role:String(role||'member')
    });
    if(String(deps.getUserId?.()||'')!==userId)return {error:new Error('Session changed while updating this member.')};
    return result;
  }

  async function remove(anonymousId,deps={}){
    const client=deps.getClient?.();
    const userId=String(deps.getUserId?.()||'');
    if(!client||!userId)return {error:new Error('Anonymous Circle client is unavailable.')};
    const result=await client.rpc('neis_anonymous_member_remove',{p_anonymous_id:String(anonymousId||'')});
    if(String(deps.getUserId?.()||'')!==userId)return {error:new Error('Session changed while removing this member.')};
    return result;
  }

  window.NEISAnonymousCircleDirectoryModule={load,refresh,lookup,setRole,remove};
})();
