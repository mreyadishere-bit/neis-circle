/* Anonymous Circle membership loader — isolated from the standard Circle member store. */
(function(){
  'use strict';
  let activeRequest=null;

  async function ensure(circleId, options={}){
    const {force=false,state,getClient,getUserId,ensureInfo,shouldRender,onRender}=options;
    const userId=String(getUserId?.()||'');
    const targetId=String(circleId||'');
    const key=userId+'|'+targetId;
    if(!state||!getClient||!userId||!targetId)return false;

    if(state.anonymousMembershipLoadedFor!==key)state.anonymousCircleMembership=null;
    if(!force&&state.anonymousMembershipLoadedFor===key)return true;
    if(activeRequest?.key===key)return activeRequest.promise;

    const promise=(async()=>{
      await ensureInfo?.();
      const client=getClient?.();
      if(!client)return false;
      const [
        {data:anonymousMembershipData,error:anonymousMembershipError},
        {data:anonymousCountData,error:anonymousCountError}
      ]=await Promise.all([
        client.rpc('neis_anonymous_my_membership'),
        client.rpc('neis_anonymous_member_count')
      ]);

      if(String(getUserId?.()||'')!==userId)return false;
      if(anonymousMembershipError||anonymousCountError){
        state.anonymousMembershipError=anonymousMembershipError||anonymousCountError;
        console.warn('[NEIS Anonymous membership bootstrap]',state.anonymousMembershipError);
        if(shouldRender?.(targetId))onRender?.();
        return false;
      }

      const own=Array.isArray(anonymousMembershipData)?anonymousMembershipData[0]:anonymousMembershipData;
      if(own?.is_member===true){
        const row={
          circle_id:targetId,user_id:userId,role:own.role||'member',status:own.status||'active',
          joined_at:null,is_pinned:false,pinned_at:null,is_anonymous:true,
          anonymous_id:own.anonymous_id||null,profile:null
        };
        state.anonymousCircleMembership=row;
        if(own.anonymous_id){
          state.anonymousIdentityId=String(own.anonymous_id);
          state.anonymousChatAccessDenied=false;
          state.anonymousIdentityReadyCircleId=targetId;
          state.anonymousIdentityReadyUserId=userId;
        }
      }else{
        state.anonymousCircleMembership=null;
        state.anonymousIdentityId='';
        state.anonymousIdentityReadyCircleId='';
        state.anonymousIdentityReadyUserId='';
        state.anonymousChatAccessDenied=false;
      }

      state.anonymousCircleMemberCount=Number(anonymousCountData)||0;
      state.anonymousMembershipError=null;
      state.anonymousMembershipLoadedFor=key;
      if(shouldRender?.(targetId))onRender?.();
      return true;
    })();

    activeRequest={key,promise};
    try{return await promise}
    finally{if(activeRequest?.promise===promise)activeRequest=null}
  }

  window.NEISAnonymousCircleMembershipModule={ensure};
})();
