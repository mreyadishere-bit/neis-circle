/* Anonymous Circle admin directory operations — isolated from shared Circle membership logic. */
(function(){
  'use strict';
  let activeLoad=null;

  async function load(circleId, deps={}){
    const {state,getClient,getUserId,same,shouldRender,onRender}=deps;
    const targetId=String(circleId||'');
    if(!targetId||!getClient?.()||!getUserId?.())return false;
    if(activeLoad?.circleId===targetId)return activeLoad.promise;
    state.anonymousCircleDirectoryLoading=true;
    const promise=(async()=>{
      const client=getClient?.();
      const {data,error}=await client.rpc('neis_anonymous_member_directory');
      if(String(getUserId?.()||'')==='')return false;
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
    activeLoad={circleId:targetId,promise};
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
    if(!client||!deps.isMainAdminUser?.())return {data:null,error:new Error('Main administrator access is required.')};
    return client.rpc('neis_main_admin_lookup_anonymous_id',{p_anonymous_id:String(anonymousId||'')});
  }

  async function setRole(anonymousId,role,deps={}){
    const client=deps.getClient?.();
    if(!client)return {error:new Error('Anonymous Circle client is unavailable.')};
    return client.rpc('neis_anonymous_member_set_role',{
      p_anonymous_id:String(anonymousId||''),
      p_role:String(role||'member')
    });
  }

  async function remove(anonymousId,deps={}){
    const client=deps.getClient?.();
    if(!client)return {error:new Error('Anonymous Circle client is unavailable.')};
    return client.rpc('neis_anonymous_member_remove',{p_anonymous_id:String(anonymousId||'')});
  }

  window.NEISAnonymousCircleDirectoryModule={load,refresh,lookup,setRole,remove};
})();
