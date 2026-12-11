/* Anonymous Circle safe metadata loader — isolated from standard Circle data loading. */
(function(){
  'use strict';
  let activeRequest=null;

  async function ensure(options={}){
    const {state,getClient,getUserId,same,shouldRender,onRender}=options;
    const userId=String(getUserId?.()||'');
    if(!state||!getClient||!userId)return false;
    if(state.anonymousCircleInfoUserId===userId)return true;
    if(activeRequest?.userId===userId)return activeRequest.promise;

    const promise=(async()=>{
      const client=getClient?.();
      if(!client)return false;
      let infoResult;
      try{
        infoResult=await client.rpc('neis_anonymous_circle_info');
      }catch(error){
        console.warn('[NEIS Anonymous Circle info]',error);
        return false;
      }
      const {data,error}=infoResult||{};
      if(error){
        console.warn('[NEIS Anonymous Circle info]',error);
        return false;
      }
      if(String(getUserId?.()||'')!==userId)return false;
      const info=Array.isArray(data)?data[0]:data;
      state.anonymousCircleInfoUserId=userId;
      state.anonymousCircleInfoRecord=null;
      if(info?.id){
        const safeCircle={
          id:info.id,
          name:info.name,
          description:info.description,
          category:info.category,
          privacy:info.privacy,
          banner_url:info.banner_url,
          created_at:info.created_at,
          owner_id:info.is_owner?userId:null,
          is_anonymous:true,
          anonymous_member_count:Number(info.member_count)||0
        };
        state.anonymousCircleInfoRecord=safeCircle;
        state.circleRows=(state.circleRows||[])
          .filter(circle=>!same(circle.id,info.id))
          .concat(safeCircle);
        state.anonymousCircleMemberCount=Number(info.member_count)||0;
      }
      if(shouldRender?.())onRender?.();
      return true;
    })();

    activeRequest={userId,promise};
    try{return await promise}
    finally{if(activeRequest?.promise===promise)activeRequest=null}
  }

  window.NEISAnonymousCircleInfoModule={ensure};
})();
