/* Anonymous Circle identity picker — isolated from the shared Circle UI. */
(function(){
  'use strict';
  let activeKey='';

  async function open(circleId, deps={}){
    const {
      state,getClient,getUserId,t,esc,safeError,toast,
      openModal,queryAll,closeModal,render
    }=deps;
    const targetId=String(circleId||'');
    const userId=String(getUserId?.()||'');
    const client=getClient?.();
    if(!targetId||!userId||!client)return false;
    const requestKey=userId+'|'+targetId;
    if(activeKey===requestKey)return false;

    activeKey=requestKey;
    state.anonymousIdentityPickerPending=true;
    const {data,error}=await client.rpc('neis_anonymous_identity_options');
    if(String(getUserId?.()||'')!==userId){
      if(activeKey===requestKey)activeKey='';
      state.anonymousIdentityPickerPending=false;
      return false;
    }
    if(error||!Array.isArray(data)||!data.length){
      state.anonymousIdentityPickerPending=false;
      activeKey='';
      toast(error?safeError(error,'load anonymous ID choices'):t('No anonymous IDs are available.','لا توجد معرّفات مستعارة متاحة.'));
      return false;
    }

    const choices=data.slice(0,6);
    const isExisting=choices.length===1;
    const buttons=choices.map(id=>'<button type="button" class="anonymous-id-choice" data-anonymous-id-choice="'+esc(id)+'"><span>'+esc(id)+'</span></button>').join('');
    const title=t(isExisting?'Your permanent Anonymous ID':'Choose your Anonymous ID','اختَر معرّفك المستعار');
    const copy=t(isExisting?'This ID stays yours even if you leave and rejoin.':'Choose one ID. It cannot be changed later, even after leaving and rejoining.','سيظل هذا المعرّف خاصًا بك حتى لو غادرت وعدت للانضمام. ولا يمكن تغييره لاحقًا.');
    openModal('<div class="modal-head"><div><h2>'+esc(title)+'</h2><p>'+esc(copy)+'</p></div><button class="close" data-anonymous-id-cancel>×</button></div><div class="anonymous-id-choice-grid">'+buttons+'</div>');

    queryAll('[data-anonymous-id-cancel]').forEach(button=>button.onclick=()=>{
      closeModal();
      state.anonymousIdentityPickerPending=false;
      activeKey='';
    });
    queryAll('[data-anonymous-id-choice]').forEach(button=>button.onclick=async()=>{
      const id=button.getAttribute('data-anonymous-id-choice');
      queryAll('[data-anonymous-id-choice]').forEach(item=>item.disabled=true);
      const {data:chosen,error:chooseError}=await client.rpc('neis_anonymous_identity_choose',{p_anonymous_id:id});
      if(String(getUserId?.()||'')!==userId){
        if(activeKey===requestKey)activeKey='';
        state.anonymousIdentityPickerPending=false;
        closeModal();
        return;
      }
      if(chooseError||!chosen){
        queryAll('[data-anonymous-id-choice]').forEach(item=>item.disabled=false);
        toast(chooseError?safeError(chooseError,'save anonymous ID'):t('That ID is no longer available. Refresh your choices.','هذا المعرّف لم يعد متاحًا. حدّث الاختيارات.'));
        return;
      }
      if(String(getUserId?.()||'')!==userId)return;
      state.anonymousIdentityId=String(chosen);
      state.anonymousChatAccessDenied=false;
      state.anonymousIdentityReadyCircleId=targetId;
      state.anonymousIdentityReadyUserId=userId;
      state.anonymousIdentityPickerPending=false;
      activeKey='';
      closeModal();
      render();
    });
    return true;
  }

  window.NEISAnonymousCircleIdentityModule={open};
})();
