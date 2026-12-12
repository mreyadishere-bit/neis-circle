/* NEIS Circle v6 — database-first conversations, replies, connections, search, circles and notifications. */
(function(){
const t=(en,arabic)=>state.lang==='ar'?arabic:en;
const same=(a,b)=>String(a)===String(b);
const MAIN_ADMIN_FALLBACK_ID='25b556a3-ec6f-49e7-ac6c-1b09720e3bfd';
const isMainAdminUser=()=>same(authUser?.id,(typeof NEIS_ADMIN_ID!=='undefined'?NEIS_ADMIN_ID:MAIN_ADMIN_FALLBACK_ID));
const byId=(arr,id)=>arr.find(x=>same(x.id,id));
const normalize=value=>String(value||'').toLocaleLowerCase(state.lang==='ar'?'ar':'en').normalize('NFKD').replace(/[\u0640\u064b-\u065f\u0670]/g,'').trim();
const articleTextDirection=(...values)=>{const text=values.join(' ').replace(/<[^>]*>/g,' '),arabic=(text.match(/[\u0600-\u06ff]/g)||[]).length,latin=(text.match(/[A-Za-z]/g)||[]).length;return arabic>latin?'rtl':'ltr'};
const match=(query,...values)=>!query||normalize(values.flat().join(' ')).includes(query);
const blank=(title,copy)=>`<div class="empty"><b>${title}</b><span>${copy}</span></div>`;
const normalizeSearch=normalize,matchesSearch=match,emptyState=blank;
const when=value=>new Intl.DateTimeFormat(state.lang==='ar'?'ar-EG':'en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(value||Date.now()));
const relative=value=>{const sec=Math.max(0,(Date.now()-new Date(value).getTime())/1000);if(sec<60)return t('now','الآن');if(sec<3600)return `${Math.floor(sec/60)}${t('m','د')}`;if(sec<86400)return `${Math.floor(sec/3600)}${t('h','س')}`;return new Intl.DateTimeFormat(state.lang==='ar'?'ar-EG':'en-GB',{day:'numeric',month:'short'}).format(new Date(value))};
const safeError=(error,fallback)=>{console.error('[NEIS]',error);return window.neisFriendlyError?.(error,fallback)||t('Something went wrong. Please try again.','حدث خطأ. حاول مرة أخرى.')};
Object.assign(state,{follows:[],conversations:[],conversationMembers:[],liveMessages:[],circleRows:[],circlesLoading:true,circleMembers:[],circleMessages:[],messageReactions:[],circleMeetings:[],notifications:[],reports:[],allComments:[],profileBadges:[],profileStats:{},profileCircles:{},connectionTab:'following',searchTab:'all',searchResults:[],searchLoading:false,activeProfileId:'',activeConversationId:'',activeCircleId:'',circleTab:'home',meetingInviteId:'',circleFilter:'all',circleQuery:'',connectionsQuery:'',conversationQuery:'',discoverGrade:'all',discoverBranch:'all',dataErrors:{},dmDrafts:{},dmReplyTo:null,circleDrafts:{},circleReplyTo:null});
let searchTimer=null,circleSearchTimer=null,searchIndex=-1,searchRequestId=0;
let notificationVisibilityBound=false;
let socialRealtimeSubscribedOnce=false;
let chatRealtimeRecoveryPromise=null;
let lastChatRealtimeRecoveryAt=0;
let activeMeetingRuntime=null,liveKitModulePromise=null;
let authorLikeEmailSetting=null,authorLikeEmailSettingLoading=false;
let adminDmEmailSetting=null,adminDmEmailSettingLoading=false;
let adminPostEmailSetting=null,adminPostEmailSettingLoading=false;
let adminContentModeration={items:[],loaded:false,loading:false,type:'all',period:'all',query:'',sort:'newest',from:'',to:'',hasMore:false,offset:0};
let adminContentEmailBroadcasts={};
let adminDmSafetyReview={query:'',users:[],selectedUser:null,conversations:[],loading:false};
const AUTHOR_LIKE_EMAIL_ADMIN='mreyadishere@gmail.com';
const expandedPostIds=new Set();

const CHAT_EMOJI_GROUPS=[
  {key:'faces',en:'Faces',ar:'وجوه',items:['😀','😃','😄','😁','😂','🤣','😊','😍','🥰','😘','😎','🤩','🤔','😮','😱','😢','😭','😅','🙃','😴','🤯','🥳']},
  {key:'hearts',en:'Hearts',ar:'قلوب',items:['❤️','🩷','🧡','💛','💚','💙','💜','🖤','🤍','🤎','💔','💕','💖','💘']},
  {key:'hands',en:'Hands',ar:'إشارات',items:['👍','👎','👏','🙌','🙏','🤝','👌','✌️','🤞','🤟','🤘','👊','💪','👋','🫡']},
  {key:'celebration',en:'Celebration',ar:'احتفال',items:['🔥','🎉','🎊','✨','⭐','🌟','💯','🏆','🥇','🚀','⚡','💥']},
  {key:'symbols',en:'Symbols',ar:'رموز',items:['✅','❌','❗','❓','✔️','➕','➖','💡','📌','📚','📝','💬','🔔','🎯']},
  {key:'activities',en:'Activities',ar:'أنشطة',items:['♟️','⚽','🏀','🏓','🎮','🎨','📷','🎧','🎵','💻','🤖','🌍']}
];
window.NEIS_COMMENT_EMOJI_GROUPS=CHAT_EMOJI_GROUPS;
const CHAT_EMOJIS=CHAT_EMOJI_GROUPS.flatMap(group=>group.items);
const QUICK_REACTIONS=['❤️','😂','👍','🔥','👏','😮'];
function emojiPickerMarkup(attribute){
  return CHAT_EMOJI_GROUPS.map(group=>`<section class="chat-emoji-group"><b>${t(group.en,group.ar)}</b><div class="chat-emoji-group-grid">${group.items.map(emoji=>`<button type="button" ${attribute}="${esc(emoji)}" aria-label="${esc(emoji)}">${esc(emoji)}</button>`).join('')}</div></section>`).join('');
}
function messageReactionRows(scope,messageId){
  const field=scope==='circle'?'circle_message_id':'dm_message_id';
  return (state.messageReactions||[]).filter(r=>same(r[field],messageId));
}
function messageReactionChips(scope,messageId){
  const rows=messageReactionRows(scope,messageId),groups=new Map();
  rows.forEach(r=>{
    const key=String(r.emoji||'');
    if(!key)return;
    if(!groups.has(key))groups.set(key,{emoji:key,count:0,mine:false});
    const item=groups.get(key);item.count++;if(same(r.user_id,authUser?.id))item.mine=true;
  });
  return [...groups.values()].map(item=>`<button type="button" class="message-reaction-chip ${item.mine?'mine':''}" data-message-reaction-details="${scope}" data-message-id="${esc(messageId)}" data-emoji="${esc(item.emoji)}" aria-label="${t('See who reacted with','اعرف من تفاعل بـ')} ${esc(item.emoji)}"><span>${esc(item.emoji)}</span><b>${item.count}</b></button>`).join('');
}
function syncMessageReactionUi(){
  document.querySelectorAll('#chatFlow > .chat-message, #circleChatFlow > .chat-message').forEach(row=>{
    const id=String(row.dataset.messageId||''),scope=row.closest('#circleChatFlow')?'circle':'dm';
    const host=row.querySelector('.message-reactions');
    if(host)host.innerHTML=messageReactionChips(scope,id);
  });
  bindMessageReactionButtons(document);
}
async function toggleMessageReaction(scope,messageId,emoji){
  if(!sb||!authUser||!messageId||!emoji)return;
  const field=scope==='circle'?'circle_message_id':'dm_message_id';
  const existing=(state.messageReactions||[]).find(r=>same(r[field],messageId)&&same(r.user_id,authUser.id)&&r.emoji===emoji);
  if(existing){
    state.messageReactions=state.messageReactions.filter(r=>!same(r.id,existing.id));
    syncMessageReactionUi();
    const {error}=await sb.from('message_reactions').delete().eq('id',existing.id).eq('user_id',authUser.id);
    if(error){await refreshMessageReactionsV1();toast(safeError(error,'remove this reaction'))}
    return;
  }
  const optimistic={id:'local-'+Date.now()+'-'+Math.random(),[field]:messageId,user_id:authUser.id,emoji,created_at:new Date().toISOString()};
  state.messageReactions=[...state.messageReactions,optimistic];
  syncMessageReactionUi();
  const payload={user_id:authUser.id,emoji};payload[field]=messageId;
  const {data,error}=await sb.from('message_reactions').insert(payload).select('*').single();
  if(error){
    state.messageReactions=state.messageReactions.filter(r=>r!==optimistic);
    syncMessageReactionUi();
    toast(safeError(error,'add this reaction'));
    return;
  }
  state.messageReactions=state.messageReactions.map(r=>r===optimistic?data:r);
  syncMessageReactionUi();
}
function openMessageReactionDetails(scope,messageId,emoji){
  const rows=messageReactionRows(scope,messageId).filter(r=>r.emoji===emoji);
  if(!rows.length)return;
  const mine=rows.some(r=>same(r.user_id,authUser?.id));
  const people=rows.map(r=>profileData(r.user_id)||{});
  openModal(`<div class="modal-head"><div><h2>${esc(emoji)} ${t('Reactions','التفاعلات')}</h2><p>${rows.length} ${t(rows.length===1?'person reacted':'people reacted',rows.length===1?'شخص تفاعل':'أشخاص تفاعلوا')}</p></div><button class="close" data-close>×</button></div><div class="message-reaction-people">${rows.map((r,index)=>{const p=people[index],isMine=same(r.user_id,authUser?.id);return `<button type="button" class="message-reaction-person" data-open-profile="${esc(r.user_id)}">${profileAvatar(p)}<span><b>${esc(p.full_name||t('NEIS Student','طالب NEIS'))}</b><small>${isMine?t('You','أنت'):(p.username?(window.NEISI18N?.usernameMarkup(p.username)||('<bdi dir="ltr">@'+esc(p.username)+'</bdi>')):'')}</small></span><em>${esc(emoji)}</em></button>`}).join('')}</div>${mine?`<div class="modal-actions"><button type="button" class="secondary danger" data-remove-my-message-reaction>${t('Remove my reaction','إزالة تفاعلي')} ${esc(emoji)}</button></div>`:''}`);
  $$('[data-open-profile]').forEach(button=>button.onclick=()=>{closeModal();routeTo(`profile/${button.dataset.openProfile}`)});
  const remove=$('[data-remove-my-message-reaction]');
  if(remove)remove.onclick=async()=>{
    remove.disabled=true;
    closeModal();
    await toggleMessageReaction(scope,messageId,emoji);
  };
}
function bindMessageReactionButtons(root=document){
  root.querySelectorAll?.('[data-message-reaction-details]').forEach(button=>{
    if(button.dataset.reactionBound==='1')return;
    button.dataset.reactionBound='1';
    button.onclick=event=>{
      event.preventDefault();event.stopPropagation();
      openMessageReactionDetails(button.dataset.messageReactionDetails,button.dataset.messageId,button.dataset.emoji);
    };
  });
}
function openMessageReactionPicker(scope,messageId){
  openModal(`<div class="modal-head"><div><h2>${t('React to message','تفاعل مع الرسالة')}</h2><p>${t('Choose an emoji. Tap the same reaction again to remove it.','اختر إيموجي. اضغط على نفس التفاعل مرة أخرى لإزالته.')}</p></div><button class="close" data-close>×</button></div><div class="chat-emoji-picker reaction-picker-grid">${emojiPickerMarkup('data-picker-reaction')}</div>`);
  $$('[data-picker-reaction]').forEach(button=>button.onclick=async()=>{const emoji=button.dataset.pickerReaction;closeModal();await toggleMessageReaction(scope,messageId,emoji)});
}
function insertChatEmoji(scope,emoji){
  const input=$(scope==='circle'?'#circleChatInput':'#liveChatInput');
  if(!input)return;
  const start=Number.isInteger(input.selectionStart)?input.selectionStart:input.value.length;
  const end=Number.isInteger(input.selectionEnd)?input.selectionEnd:start;
  try{input.setRangeText(emoji,start,end,'end')}catch(_){input.value=input.value.slice(0,start)+emoji+input.value.slice(end)}
  input.dispatchEvent(new Event('input',{bubbles:true}));
  input.focus({preventScroll:true});
}
function composerUsesMobileEnter(){
  return document.documentElement.classList.contains('neis-native-app')||
    window.matchMedia('(max-width:760px)').matches||
    window.matchMedia('(hover:none) and (pointer:coarse)').matches;
}
function bindComposerKeyboard(input,form){
  if(!input||!form||input.dataset.composerKeyboardBound==='1')return;
  input.dataset.composerKeyboardBound='1';
  const resize=()=>{
    if(input.tagName!=='TEXTAREA')return;
    input.style.height='auto';
    input.style.height=Math.min(input.scrollHeight,120)+'px';
  };
  input.addEventListener('input',resize);
  requestAnimationFrame(resize);
  input.addEventListener('keydown',event=>{
    if(event.key!=='Enter'||event.isComposing||composerUsesMobileEnter())return;
    if(event.shiftKey||event.ctrlKey||event.metaKey||event.altKey)return;
    event.preventDefault();
    form.requestSubmit();
  });
}
function bindChatEmojiPicker(root=document){
  root.querySelectorAll?.('[data-chat-emoji-toggle]').forEach(button=>{
    if(button.dataset.emojiBound==='1')return;
    button.dataset.emojiBound='1';
    const scope=button.dataset.chatEmojiToggle;
    button.addEventListener('pointerdown',event=>event.preventDefault(),{passive:false});
    button.onclick=event=>{
      event.preventDefault();event.stopPropagation();
      const popover=root.querySelector(`[data-chat-emoji-popover="${scope}"]`);
      if(!popover)return;
      const opening=popover.classList.contains('hidden');
      root.querySelectorAll('.chat-emoji-popover').forEach(p=>{if(p!==popover)p.classList.add('hidden')});
      popover.classList.toggle('hidden',!opening);
    };
  });
  root.querySelectorAll?.('[data-chat-emoji-choice]').forEach(button=>{
    if(button.dataset.emojiChoiceBound==='1')return;
    button.dataset.emojiChoiceBound='1';
    button.addEventListener('pointerdown',event=>event.preventDefault(),{passive:false});
    button.onclick=event=>{
      event.preventDefault();event.stopPropagation();
      const scope=button.closest('[data-chat-emoji-popover]')?.dataset.chatEmojiPopover;
      if(scope)insertChatEmoji(scope,button.dataset.chatEmojiChoice);
    };
  });
  if(root===document&&document.documentElement.dataset.emojiOutsideBound!=='1'){
    document.documentElement.dataset.emojiOutsideBound='1';
    document.addEventListener('pointerdown',event=>{
      if(event.target.closest('[data-chat-emoji-toggle],.chat-emoji-popover'))return;
      document.querySelectorAll('.chat-emoji-popover').forEach(popover=>popover.classList.add('hidden'));
    },{passive:true});
  }
}
async function refreshMessageReactionsV1(){
  if(!sb||!authUser)return;
  const ids=messageReactionData.idsFromState(state);
  const {data,error}=await messageReactionData.load({sb,...ids});
  if(error){console.error('[NEIS message reactions]',error);return}
  state.messageReactions=data||[];
  syncMessageReactionUi();
}

function profileData(id){return (Array.isArray(state.members)?state.members:[]).find(x=>same(x?.id,id))||{id,full_name:t('NEIS Student','طالب NEIS'),username:'student',grade:'',branch:'',bio:'',interests:[]}}
function profileAvatar(p,large=false){const rendered=avatar({name:p.full_name||p.name,initials:initials(p.full_name||p.name),avatar_url:p.avatar_url},large);return large&&!p.avatar_url?rendered.replace('class="avatar large"','class="avatar large profile-fallback-avatar"'):rendered}
function circleChatAvatar(p){
  const me=profileData(authUser?.id),senderBranch=normalize(p?.branch||''),myBranch=normalize(me?.branch||state.profile?.branch||'');
  const sameBranch=!!senderBranch&&!!myBranch&&senderBranch===myBranch;
  return avatar({name:p?.full_name||p?.name,initials:initials(p?.full_name||p?.name),avatar_url:p?.avatar_url});
}
async function markVisibleLocationNotificationsRead(){
  if(!sb||!authUser||!state.notifications?.length)return;
  const unread=state.notifications.filter(n=>!n.read_at);
  if(!unread.length)return;
  const ids=[];
  for(const n of unread){
    const type=String(n.entity_type||''),entityId=String(n.entity_id||''),route=String(n.route||'').replace(/^#?\/?/,'');
    let visible=false;
    if(type==='message'&&entityId&&state.view==='messages'&&state.activeConversationId){
      visible=!!document.querySelector(`#chatFlow [data-message-id="${CSS.escape(entityId)}"]`)&&route.startsWith('messages/'+state.activeConversationId);
    }else if(type==='circle_message'&&entityId&&state.view==='circle-detail'&&state.circleTab==='chat'&&state.activeCircleId){
      visible=!!document.querySelector(`#circleChatFlow [data-message-id="${CSS.escape(entityId)}"]`)&&route.startsWith('circles/'+state.activeCircleId+'/chat');
    }else if(type==='comment'&&entityId){
      visible=!!document.querySelector('#reply-'+CSS.escape(entityId));
    }else if(type==='article_comment'&&entityId){
      visible=!!document.querySelector('[data-article-comment="'+CSS.escape(entityId)+'"]');
    }else if(type==='post'&&entityId){
      visible=!!document.querySelector('#post-'+CSS.escape(entityId));
    }
    if(visible)ids.push(n.id);
  }
  if(!ids.length)return;
  const readAt=new Date().toISOString();
  state.notifications.forEach(n=>{if(ids.some(id=>same(id,n.id)))n.read_at=readAt});
  updateBadges();
  const {error}=await sb.from('notifications').update({read_at:readAt}).in('id',ids);
  if(error)console.error('[NEIS notification location read]',error);
}

function hasCommunityBuilder(id){return state.profileBadges.some(b=>same(b.user_id,id)&&b.badge_key==='community_builder')}
function isFollowing(id){return state.follows.some(f=>same(f.follower_id,authUser?.id)&&same(f.following_id,id)&&f.status==='accepted')}
function followsMe(id){return state.follows.some(f=>same(f.follower_id,id)&&same(f.following_id,authUser?.id)&&f.status==='accepted')}
function circleOwnerId(circle){return String(circle?.owner_id||circle?.created_by||'')}
function isCircleOwner(circleId,userId=authUser?.id){const circle=byId(state.circleRows,circleId);return !!(userId&&same(circleOwnerId(circle),userId))}
function membership(circleId,userId=authUser?.id){
 const rows=Array.isArray(state.circleMembers)?state.circleMembers:[];
 const found=rows.find(m=>same(m?.circle_id,circleId)&&same(m?.user_id,userId));
 // Anonymous self-membership is returned by a privacy-safe RPC, not by the
 // ordinary Circle directory read. Keep that one private row independent of
 // the shared array so a later loadLiveData() refresh cannot turn a member
 // back into a Visitor when it replaces state.circleMembers.
 const ownAnonymous=state.anonymousOwnMembershipRow;
 if(same(userId,authUser?.id)&&ownAnonymous?.is_anonymous===true&&
    same(ownAnonymous.circle_id,circleId)&&same(ownAnonymous.user_id,userId)){
  if(found){Object.assign(found,ownAnonymous);return found}
  return ownAnonymous;
 }
 if(same(userId,authUser?.id)&&isCircleOwner(circleId,userId)){
  if(found){found.role='owner';found.status='active';return found}
  const circle=byId(state.circleRows,circleId);
  return {circle_id:circleId,user_id:userId,role:'owner',status:'active',joined_at:circle?.created_at||null,is_pinned:false,pinned_at:null,__ownerFallback:true,profile:profileData(userId)};
 }
 return found;
}
function circleMembersFor(circle){
 const circleId=circle?.id;
 const rows=(Array.isArray(state.circleMembers)?state.circleMembers:[]).filter(member=>same(member?.circle_id,circleId)&&member?.status==='active');
 const ownerId=circleOwnerId(circle);
 if(ownerId&&!rows.some(member=>same(member?.user_id,ownerId)))rows.unshift({circle_id:circleId,user_id:ownerId,role:'owner',status:'active',joined_at:circle?.created_at||null,is_pinned:false,pinned_at:null,__ownerFallback:true,profile:profileData(ownerId)});
 return rows;
}
function canManageCircle(circleId){const m=membership(circleId);return !!(state.isAdmin||(m&&m.status==='active'&&['owner','admin'].includes(m.role)))}
function canModerateCircle(circleId){const m=membership(circleId);return !!(state.isAdmin||(m&&m.status==='active'&&['owner','admin','moderator'].includes(m.role)))}
function canPinCircleMessage(circleId){const m=membership(circleId);return !!(isMainAdminUser()||(m&&m.status==='active'&&['owner','admin'].includes(m.role))||same(byId(state.circleRows,circleId)?.owner_id,authUser?.id))}
function circleMessagePinActive(message){if(!message?.pinned_at||message.deleted_at)return false;return !message.pin_expires_at||new Date(message.pin_expires_at).getTime()>Date.now()}
function activeCirclePins(circleId){return (state.circleMessages||[]).filter(message=>same(message.circle_id,circleId)&&circleMessagePinActive(message)).sort((a,b)=>new Date(b.pinned_at)-new Date(a.pinned_at))}
async function loadCirclePinnedMessages(circleId){
  if(!circleId||!authUser)return;
  const {data,error}=await sb.from('circle_messages')
    .select(chatFields.circleMessage)
    .eq('circle_id',circleId)
    .is('deleted_at',null)
    .not('pinned_at','is',null)
    .or(`pin_expires_at.is.null,pin_expires_at.gt.${new Date().toISOString()}`)
    .order('pinned_at',{ascending:false});
  if(error){console.warn('[NEIS Circle pins]',error);return}
  for(const row of (data||[])){
    const index=(state.circleMessages||[]).findIndex(message=>same(message.id,row.id));
    if(index>=0)state.circleMessages[index]={...state.circleMessages[index],...row};
    else state.circleMessages.push({...row,profile:profileData(row.sender_id)});
  }
  state.circleMessages.sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
  if(state.view==='circle-detail'&&state.circleTab==='chat'&&same(state.activeCircleId,circleId)){
    const flow=$('#circleChatFlow');
    if(flow){
      const wasNearBottom=flow.scrollHeight-flow.scrollTop-flow.clientHeight<100;
      const activeMessages=state.circleMessages.filter(message=>same(message.circle_id,circleId)&&!message.deleted_at);
      flow.innerHTML=activeMessages.length?activeMessages.map((message,index)=>circleMessageBubble(message,activeMessages[index-1])).join(''):emptyState(t('No messages yet','لا توجد رسائل بعد'),t('Send the first message.','أرسل أول رسالة.'));
      bindV6(flow);
      requestAnimationFrame(()=>{if(wasNearBottom)flow.scrollTop=flow.scrollHeight});
    }
  }
  syncCirclePinnedPanel(circleId);
}
function circlePinExpiryText(message){return message.pin_expires_at?t('Until','حتى')+' '+when(message.pin_expires_at):t('Until unpinned','حتى إلغاء التثبيت')}
function circlePinnedPanelInner(circleId){
  const pins=activeCirclePins(circleId);
  return pins.map(message=>{const sender={...profileData(message.sender_id),...(message.profile||{})};return `<div class="circle-pinned-item"><button type="button" class="circle-pinned-open" data-circle-pin-jump="${esc(message.id)}"><span class="circle-pin-icon">📌</span><span><b>${esc(sender?.full_name||t('Student','طالب'))}</b><small dir="auto">${esc((window.NEISCircleVoiceMessages?.displayLabel?.(message.body)||message.body)||t('Message','رسالة'))}</small><em>${esc(circlePinExpiryText(message))}</em></span></button>${canPinCircleMessage(circleId)?`<button type="button" class="circle-pinned-unpin" data-circle-unpin="${esc(message.id)}" aria-label="${t('Unpin message','إلغاء تثبيت الرسالة')}">×</button>`:''}</div>`}).join('');
}
let circlePinExpiryTimer=null;
function scheduleCirclePinExpiryRefresh(circleId){
  if(circlePinExpiryTimer){clearTimeout(circlePinExpiryTimer);circlePinExpiryTimer=null}
  const future=activeCirclePins(circleId).map(message=>message.pin_expires_at?new Date(message.pin_expires_at).getTime():Infinity).filter(Number.isFinite);
  if(!future.length)return;
  const delay=Math.max(250,Math.min(Math.min(...future)-Date.now()+50,2147000000));
  circlePinExpiryTimer=setTimeout(()=>syncCirclePinnedPanel(circleId),delay);
}
function syncCirclePinnedPanel(circleId){
  if(state.view!=='circle-detail'||state.circleTab!=='chat'||!same(state.activeCircleId,circleId))return;
  const panel=document.querySelector('#circlePinnedMessages');if(!panel)return;
  const html=circlePinnedPanelInner(circleId);
  panel.innerHTML=html;
  panel.classList.toggle('hidden',!html);
  if(html)bindV6(panel);
  scheduleCirclePinExpiryRefresh(circleId);
}
async function jumpToPinnedCircleMessage(id){
  const key=String(id||'').trim(),circleId=state.activeCircleId;
  if(!key||!circleId)return;
  let row=document.querySelector(`#circleChatFlow > .chat-message[data-message-id="${CSS.escape(key)}"]`);
  if(!row){
    let message=(state.circleMessages||[]).find(item=>same(item.id,key));
    if(!message){
      const {data,error}=await sb.from('circle_messages').select(chatFields.circleMessage).eq('id',Number(key)).eq('circle_id',circleId).maybeSingle();
      if(error){toast(safeError(error,'load this pinned message'));return}
      if(data){message={...data,profile:profileData(data.sender_id)};state.circleMessages.push(message);state.circleMessages.sort((a,b)=>new Date(a.created_at)-new Date(b.created_at))}
    }
    const flow=$('#circleChatFlow');
    if(message&&flow&&!message.deleted_at){
      const activeMessages=state.circleMessages.filter(item=>same(item.circle_id,circleId)&&!item.deleted_at);
      flow.innerHTML=activeMessages.length?activeMessages.map((item,index)=>circleMessageBubble(item,activeMessages[index-1])).join(''):emptyState(t('No messages yet','لا توجد رسائل بعد'),t('Send the first message.','أرسل أول رسالة.'));
      bindV6(flow);
      row=flow.querySelector(`.chat-message[data-message-id="${CSS.escape(key)}"]`);
    }
  }
  if(!row){toast(t('This pinned message is no longer available.','هذه الرسالة المثبتة لم تعد متاحة.'));return}
  document.querySelectorAll('#circleChatFlow > .chat-message.reply-jump-highlight').forEach(node=>node.classList.remove('reply-jump-highlight'));
  row.classList.add('reply-jump-highlight');
  row.scrollIntoView({behavior:'smooth',block:'center'});
  setTimeout(()=>row.classList.remove('reply-jump-highlight'),1800);
}
async function unpinCircleMessage(id){
  const message=byId(state.circleMessages,id);if(!message||!canPinCircleMessage(message.circle_id))return;
  const {data,error}=await sb.rpc('unpin_circle_message',{message_id_input:Number(id)});
  if(error){toast(safeError(error,'unpin this message'));return}
  const updated=Array.isArray(data)?data[0]:data;if(updated)await handleCircleMessageRealtime({eventType:'UPDATE',new:updated,old:message});
  toast(t('Message unpinned.','تم إلغاء تثبيت الرسالة.'));
}
function pinCircleMessage(id){
  const message=byId(state.circleMessages,id);if(!message||message.deleted_at||!canPinCircleMessage(message.circle_id))return;
  openModal(`<div class="modal-head"><div><h2>${t('Pin message','تثبيت الرسالة')}</h2><p>${t('Choose how long this message stays pinned at the top of the Circle chat.','اختر مدة بقاء الرسالة مثبتة أعلى دردشة المجتمع.')}</p></div><button class="close" data-close>×</button></div><form id="circlePinForm"><label class="field">${t('Duration','المدة')}<select id="circlePinDuration"><option value="60">${t('1 hour','ساعة')}</option><option value="480">${t('8 hours','8 ساعات')}</option><option value="1440" selected>${t('24 hours','24 ساعة')}</option><option value="4320">${t('3 days','3 أيام')}</option><option value="10080">${t('7 days','7 أيام')}</option><option value="43200">${t('30 days','30 يوم')}</option><option value="">${t('Until unpinned','حتى إلغاء التثبيت')}</option><option value="custom">${t('Custom…','مخصص…')}</option></select></label><div id="circlePinCustom" class="row hidden"><label class="field">${t('Amount','القيمة')}<input id="circlePinAmount" type="number" min="1" max="720" value="2"></label><label class="field">${t('Unit','الوحدة')}<select id="circlePinUnit"><option value="60">${t('Hours','ساعات')}</option><option value="1440">${t('Days','أيام')}</option></select></label></div><div class="modal-actions"><button type="button" class="secondary" data-close>${t('Cancel','إلغاء')}</button><button class="primary">${t('Pin message','تثبيت الرسالة')}</button></div></form>`);
  const duration=$('#circlePinDuration'),custom=$('#circlePinCustom');
  duration.onchange=()=>custom.classList.toggle('hidden',duration.value!=='custom');
  $('#circlePinForm').onsubmit=async event=>{event.preventDefault();const button=event.submitter;button.disabled=true;let minutes=null;if(duration.value==='custom'){minutes=Math.round(Number($('#circlePinAmount').value||0)*Number($('#circlePinUnit').value||60));if(minutes<5||minutes>43200){toast(t('Choose a duration between 5 minutes and 30 days.','اختر مدة بين 5 دقائق و30 يومًا.'));button.disabled=false;return}}else if(duration.value!=='')minutes=Number(duration.value);const {data,error}=await sb.rpc('pin_circle_message',{message_id_input:Number(id),duration_minutes_input:minutes});if(error){toast(safeError(error,'pin this message'));button.disabled=false;return}const updated=Array.isArray(data)?data[0]:data;closeModal();if(updated)await handleCircleMessageRealtime({eventType:'UPDATE',new:updated,old:message});toast(t('Message pinned.','تم تثبيت الرسالة.'))};
}
function unreadMessages(){return state.conversations.reduce((sum,c)=>sum+conversationUnread(c.id),0)}
function conversationUnread(id){const member=state.conversationMembers.find(m=>same(m.conversation_id,id)&&same(m.user_id,authUser?.id)),read=member?.last_read_at||'1970-01-01';return state.liveMessages.filter(m=>same(m.conversation_id,id)&&!same(m.sender_id,authUser?.id)&&new Date(m.created_at)>new Date(read)).length}
const notificationRuntime=window.NEISNotificationRuntime;
if(!notificationRuntime)throw new Error('NEIS Notification Runtime failed to load.');
const realtimeRegistry=window.NEISRealtimeRegistry;
if(!realtimeRegistry)throw new Error('NEIS Realtime Registry failed to load.');
const messageState=window.NEISMessageState;
if(!messageState)throw new Error('NEIS Message State failed to load.');
const messageDomFactory=window.NEISMessageDom;
if(!messageDomFactory)throw new Error('NEIS Message DOM failed to load.');
const conversationData=window.NEISConversationData;
if(!conversationData)throw new Error('NEIS Conversation Data failed to load.');
const messageReactionData=window.NEISMessageReactionData;
if(!messageReactionData)throw new Error('NEIS Message Reaction Data failed to load.');
const chatBootstrapData=window.NEISChatBootstrapData;
if(!chatBootstrapData)throw new Error('NEIS Chat Bootstrap Data failed to load.');
const chatFields=window.NEISChatFields;
if(!chatFields)throw new Error('NEIS Chat Fields failed to load.');
const circleMeetingFields='id,circle_id,creator_id,title,description,starts_at,duration_minutes,room_name,cancelled_at,ended_at,created_at';
const postRealtimeFields='id,author_id,circle_id,pinned,post_type,created_at,kind,title,body,tags,image_url,image_urls,image_display_mode,link_button_label,link_button_url,youtube_url';
const unlockNotificationSound=(...args)=>notificationRuntime.unlockSound(...args);
const playNotificationSound=(...args)=>notificationRuntime.playSound(...args);
const applyNotificationRows=(...args)=>notificationRuntime.applyRows(...args);
const applyRealtimeNotification=(...args)=>notificationRuntime.applyRealtime(...args);
const refreshNotificationsOnly=(...args)=>notificationRuntime.refresh(...args);
const setupNotificationRealtime=(...args)=>notificationRuntime.setup(...args);
function routeTo(path,replace=false){const hash='#/'+String(path||'home').replace(/^\/+/, '');if(location.hash===hash){applyRoute();return}(replace?history.replaceState(null,'',hash):history.pushState(null,'',hash));applyRoute()}
window.NEISAppNavigation=Object.freeze({navigate:(path,replace=false)=>routeTo(path,replace)});

let directPostRouteOpenKey='';
function applyRoute(){
  if(!authUser)return;
  const raw=location.hash.replace(/^#\/?/,'')||'home',[pathPart,queryPart='']=raw.split('?'),parts=pathPart.split('/').map(decodeURIComponent),head=parts[0];
  if(head!=='post'||new URLSearchParams(queryPart).has('comment'))directPostRouteOpenKey='';
  if(head!=='search'){state.query='';const globalInput=$('#globalSearch');if(globalInput)globalInput.value='';$('[data-global-search-clear]')?.classList.add('hidden');$('#searchSuggestions')?.classList.add('hidden')}
  if(head==='profile'&&parts[1]){if(!same(state.activeProfileId,parts[1]))state.profileTab='posts';state.view='profile-detail';state.activeProfileId=parts[1]}
  else if(head==='messages'){state.view='messages';state.activeConversationId=parts[1]||'';state.notificationMessageTarget=(new URLSearchParams(queryPart).get('message')||'')}
  else if(head==='circles'&&parts[1]){state.view='circle-detail';state.activeCircleId=parts[1];state.circleTab=parts[2]||'home';const routeQuery=new URLSearchParams(queryPart);state.meetingInviteId=state.circleTab==='meetings'?(routeQuery.get('meeting')||''):'';state.circleMessageTarget=state.circleTab==='chat'?(routeQuery.get('message')||''):'';state.circlePostTarget=state.circleTab==='home'?(routeQuery.get('post')||''):''}
  else if(head==='connections'){state.view='connections';state.connectionTab=parts[1]||'following'}
  else if(head==='search'){state.view='search';const q=(new URLSearchParams(queryPart).get('q')||state.query||'').trim();state.query=q;const input=$('#globalSearch');if(input)input.value=q;performSearch(q,false)}
  else if(head==='post'&&parts[1]){
    const postId=parts[1],targetComment=(new URLSearchParams(queryPart).get('comment')||'');
    state.view='home';
    if(targetComment){
      setTimeout(()=>comments(postId,targetComment),80);
    }else{
      state.filter='Latest';
      state.notificationPostTarget=postId;
    }
  }
  else if(head==='admin'&&!state.isAdmin){history.replaceState(null,'','#/home');state.view='home';toast(t('The admin workspace is private.','مساحة الإدارة خاصة.'))}
  else{
    state.view=['home','discover','circles','messages','library','opportunities','gallery','articles','study','timetable','admin','notifications'].includes(head)?head:'home';
    if(head==='gallery'&&parts[1])state.galleryCategory=parts[1]==='art'?'art':'photograph';
  }
  if(!(state.view==='circle-detail'&&state.circleTab==='chat'&&activeAnonymousCircle()))window.NEISAnonymousChatLifecycle?.stop?.();
  render();
  Promise.resolve(window.NEISSecondaryData?.ensureForView?.(state.view)).catch(error=>console.warn('[NEIS secondary route]',error));
  if(head==='post'&&parts[1]&&!new URLSearchParams(queryPart).get('comment')){
    const postId=String(parts[1]);
    const directRoute='post/'+encodeURIComponent(postId);
    const routeKey=String(location.hash||('#/'+directRoute));
    state.notificationPostTarget=postId;
    if(directPostRouteOpenKey!==routeKey){
      directPostRouteOpenKey=routeKey;
      openNotificationPostTarget({entity_type:'post',entity_id:postId,route:directRoute},directRoute)
        .catch(error=>console.warn('[NEIS direct post link]',error));
    }
  }
  if(head==='articles'&&parts[1]){
    let deepLinkAttempt=0;
    const kickArticleDeepLink=()=>{
      if(!location.hash.startsWith('#/articles/'))return;
      if(typeof window.NEISOpenArticleDeepLink==='function'){
        window.NEISOpenArticleDeepLink(deepLinkAttempt);
        return;
      }
      if(deepLinkAttempt++<20)setTimeout(kickArticleDeepLink,150);
    };
    kickArticleDeepLink();
  }
}
const priorNav=nav;
nav=function(view){if(view!=='search'){searchRequestId++;state.query='';state.searchResults=[];state.searchLoading=false;state.dataErrors.search=null}routeTo(view)};

const knownPostReactionKeys=new Set();
let discussionRealtimeTimer=null;

function reactionKey(row){
  if(!row?.post_id||!row?.user_id)return '';
  return [row.post_id,row.user_id,row.reaction||'like'].map(String).join('|');
}
function syncKnownPostReactionKeys(){
  knownPostReactionKeys.clear();
  for(const key of (Array.isArray(state.postReactionKeys)?state.postReactionKeys:[]))if(key)knownPostReactionKeys.add(String(key));
}
function saveKnownPostReactionKeys(){state.postReactionKeys=[...knownPostReactionKeys]}
function userHasKnownReaction(postId,userId){
  const post=String(postId),user=String(userId);
  for(const key of knownPostReactionKeys){
    const parts=String(key).split('|');
    if(parts[0]===post&&parts[1]===user)return true;
  }
  return false;
}
function syncLikedForPost(postId){
  const id=String(postId);
  const has=userHasKnownReaction(id,authUser?.id);
  const liked=new Set((state.liked||[]).map(String));
  if(has)liked.add(id);else liked.delete(id);
  state.liked=[...liked];
}
function postReactionCount(postId){
  const id=String(postId);let count=0;
  for(const key of knownPostReactionKeys)if(String(key).split('|')[0]===id)count++;
  return count;
}
function syncPostTextContent(node,post){
  if(!node||!post)return;
  const author=node.querySelector('.post-person b');
  if(author)author.textContent=String(post.user||'NEIS Student');
  const meta=node.querySelector('.post-person small');
  if(meta){
    const identity=window.NEISI18N?.formatIdentityMeta?.(post.meta,state.lang)??post.meta??'';
    meta.textContent=[identity,post.time].filter(Boolean).join(' · ');
  }
  const kind=node.querySelector('.post-kind');
  if(kind)kind.textContent=window.NEISI18N?.formatPostTag?.(post.kind,state.lang)??post.kind??'';
  const title=node.querySelector('h3');
  if(title){title.textContent=String(post.title||'');title.dir='auto'}
  const body=node.querySelector('.post-body');
  if(body){body.textContent=String(post.body||'');body.dir='auto'}
  const tagRow=node.querySelector('.tag-row');
  if(tagRow){
    const chips=(Array.isArray(post.tags)?post.tags:[]).map(tag=>{
      const chip=document.createElement('button');
      chip.type='button';
      chip.className='chip';
      chip.dataset.topic=String(tag);
      chip.textContent='#'+String(tag);
      return chip;
    });
    tagRow.replaceChildren(...chips);
  }

  // Refresh language-dependent controls without replacing a protected player node.
  const actionLabels={
    like:t('Helpful','مفيد'),
    comments:t('Replies','الردود'),
    share:t('Share','مشاركة'),
    save:state.saved.some(id=>same(id,post.id))?t('Saved','محفوظ'):t('Save','حفظ')
  };
  Object.entries(actionLabels).forEach(([action,label])=>{
    const button=node.querySelector('[data-action="'+action+'"] span');
    if(button)button.textContent=label;
  });
  const readMore=node.querySelector('.post-read-more');
  if(readMore){
    const expanded=readMore.getAttribute('aria-expanded')==='true';
    readMore.textContent=expanded?t('Show less','عرض أقل'):t('Read more','اقرأ المزيد');
  }
  const edit=node.querySelector('[data-edit-post]');
  if(edit)edit.setAttribute('aria-label',t('Edit post','تعديل المنشور'));
  const remove=node.querySelector('[data-delete-post]');
  if(remove)remove.setAttribute('aria-label',t('Delete post','حذف المنشور'));
  const report=node.querySelector('[data-report-target="post"]');
  if(report)report.setAttribute('aria-label',t('Report post','الإبلاغ عن المنشور'));
}
function patchVisiblePostState(postId,{force=false}={}){
  const id=String(postId||'');if(!id)return false;
  const options=force?{forcePostIds:[id]}:{};
  let patched=false;
  if(state.view==='home'&&typeof window.NEISPatchHomeRealtime==='function')patched=!!window.NEISPatchHomeRealtime(options);
  else if(state.view==='circle-detail'&&state.circleTab==='home'&&typeof window.NEISPatchCircleHomeRealtime==='function')patched=!!window.NEISPatchCircleHomeRealtime(options);
  const post=state.posts.find(item=>same(item.id,id));
  if(post){
    const cards=Array.from(document.querySelectorAll('#view .post[data-post="'+CSS.escape(id)+'"]'));
    for(const original of cards){
      const homeFeed=state.view==='home'&&!!original.closest?.('.feed');
      const circleFeed=state.view==='circle-detail'&&!!original.closest?.('.circle-home-feed');
      const mediaProtected=neisMediaPlayingOrVisible(original);
      let node=original;
      if(force&&!homeFeed&&!circleFeed&&!mediaProtected){
        const replacement=post.circle_id?renderCirclePostNode(post):renderHomePostNode(post);
        if(replacement){node.replaceWith(replacement);node=replacement}
      }else if(force&&mediaProtected){
        // Keep the exact media node/iframe alive while applying fresh text and metadata.
        syncPostTextContent(node,post);
      }
      syncHomePostEngagement(node,post);
    }
  }
  return patched;
}
async function refreshPostReactionCount(postId){
  if(!sb||!authUser||!postId)return;
  const {data,error}=await sb.from('reactions').select('post_id,user_id,reaction').eq('post_id',postId);
  if(error){console.warn('[NEIS targeted reactions]',error);return}
  const prefix=String(postId)+'|';
  for(const key of [...knownPostReactionKeys])if(String(key).startsWith(prefix))knownPostReactionKeys.delete(key);
  for(const row of (data||[])){const key=reactionKey(row);if(key)knownPostReactionKeys.add(key)}
  saveKnownPostReactionKeys();
  syncLikedForPost(postId);
  const post=state.posts.find(item=>same(item.id,postId));
  if(post)post.likes=(data||[]).length;
  patchVisiblePostState(postId);
}
async function handleReactionRealtime(payload){
  const event=payload?.eventType||'';
  const row=event==='DELETE'?(payload?.old||{}):(payload?.new||{});
  const postId=row?.post_id||payload?.new?.post_id||payload?.old?.post_id;
  if(!postId)return;
  if(event==='UPDATE'){await refreshPostReactionCount(postId);return}
  const key=reactionKey(row);
  if(!key){await refreshPostReactionCount(postId);return}
  const existed=knownPostReactionKeys.has(key);
  const post=state.posts.find(item=>same(item.id,postId));
  if(event==='INSERT'){
    if(!existed){
      knownPostReactionKeys.add(key);
      if(post)post.likes=Math.max(0,Number(post.likes||0)+1);
    }
  }else if(event==='DELETE'){
    if(existed){
      knownPostReactionKeys.delete(key);
      if(post)post.likes=Math.max(0,Number(post.likes||0)-1);
    }else{await refreshPostReactionCount(postId);return}
  }else return;
  saveKnownPostReactionKeys();
  syncLikedForPost(postId);
  patchVisiblePostState(postId);
}
function realtimePostProfile(authorId){
  return (state.members||[]).find(profile=>same(profile.id,authorId))||profileData(authorId);
}
async function ensureRealtimePostProfile(authorId){
  let profile=realtimePostProfile(authorId);
  if(profile?.full_name&&profile.username!=='student')return profile;
  if(!sb||!authorId)return profile;
  const {data,error}=await sb.from('profiles').select('id,full_name,username,grade,branch,campus,avatar_url').eq('id',authorId).maybeSingle();
  if(!error&&data){
    const index=(state.members||[]).findIndex(item=>same(item.id,data.id));
    if(index>=0)state.members[index]={...state.members[index],...data};else state.members=[...(state.members||[]),data];
    profile=data;
  }
  return profile;
}
function realtimePostFromRow(row,previous={},author=null){
  const has=key=>Object.prototype.hasOwnProperty.call(row||{},key);
  const pick=(key,fallback)=>has(key)?row[key]:fallback;
  const authorId=pick('author_id',previous.author_id);
  const profile=author||realtimePostProfile(authorId);
  const name=profile?.full_name||previous.user||'NEIS Student';
  const createdAt=pick('created_at',previous.created_at)||new Date().toISOString();
  const id=pick('id',previous.id);
  const commentCount=(state.allComments||[]).filter(comment=>same(comment.post_id,id)&&!comment.deleted_at).length;
  const imageUrls=pick('image_urls',previous.image_urls||[]);
  const tags=pick('tags',previous.tags||[]);
  return {
    ...previous,
    id,
    author_id:authorId,
    circle_id:pick('circle_id',previous.circle_id??null),
    pinned:!!pick('pinned',previous.pinned??false),
    post_type:pick('post_type',previous.post_type)||'post',
    is_live:true,
    created_at:createdAt,
    user:name,
    initials:typeof initials==='function'?initials(name):String(name).slice(0,2).toUpperCase(),
    meta:[...new Set([profile?.grade,profile?.branch,profile?.campus].filter(Boolean).map(value=>String(value).trim()))].join(' · ')||previous.meta||'NEIS Circle',
    time:typeof formatDate==='function'?formatDate(createdAt):(previous.time||''),
    kind:pick('kind',previous.kind)||'Discussion',
    title:pick('title',previous.title)||'',
    body:pick('body',previous.body)||'',
    tags:Array.isArray(tags)?tags:[],
    image_url:pick('image_url',previous.image_url)||'',
    image_urls:Array.isArray(imageUrls)?imageUrls.filter(Boolean):[],
    image_display_mode:pick('image_display_mode',previous.image_display_mode)==='fill'?'fill':'fit',
    link_button_label:pick('link_button_label',previous.link_button_label)||'',
    link_button_url:pick('link_button_url',previous.link_button_url)||'',
    youtube_url:pick('youtube_url',previous.youtube_url)||'',
    likes:previous.likes??postReactionCount(id),
    comments:previous.comments??commentCount
  };
}
async function handlePostRealtime(payload){
  const event=payload?.eventType||'';
  const incoming=payload?.new||{};
  const oldRow=payload?.old||{};
  const id=incoming.id||oldRow.id;
  if(!id)return;
  const index=(state.posts||[]).findIndex(item=>same(item.id,id));
  const previous=index>=0?state.posts[index]:null;
  if(event==='DELETE'){
    state.posts=(state.posts||[]).filter(item=>!same(item.id,id));
    state.allComments=(state.allComments||[]).filter(comment=>!same(comment.post_id,id));
    state.liked=(state.liked||[]).filter(postId=>!same(postId,id));
    state.saved=(state.saved||[]).filter(postId=>!same(postId,id));
    const prefix=String(id)+'|';for(const key of [...knownPostReactionKeys])if(String(key).startsWith(prefix))knownPostReactionKeys.delete(key);
    saveKnownPostReactionKeys();
    patchVisiblePostState(id,{force:true});
    return;
  }
  if(event!=='INSERT'&&event!=='UPDATE')return;
  const author=await ensureRealtimePostProfile(incoming.author_id||previous?.author_id);
  const next=realtimePostFromRow(incoming,previous||{},author);
  if(index>=0)state.posts[index]=next;
  else state.posts=[next,...(state.posts||[])];
  patchVisiblePostState(id,{force:event==='UPDATE'});
}
function commentIsActive(row){return !!row&&!row.deleted_at}
function scheduleOpenDiscussionRefresh(postId){
  const host=document.querySelector('#replyContent[data-discussion-post-id]');
  if(!host||!same(host.dataset.discussionPostId,postId))return;
  if(host.contains(document.activeElement)||host.querySelector('.reply-inline-edit'))return;
  clearTimeout(discussionRealtimeTimer);
  discussionRealtimeTimer=setTimeout(()=>{
    const current=document.querySelector('#replyContent[data-discussion-post-id]');
    if(!current||!same(current.dataset.discussionPostId,postId)||current.contains(document.activeElement))return;
    comments(postId).catch(error=>console.warn('[NEIS discussion realtime refresh]',error));
  },180);
}
function handleCommentRealtime(payload){
  const event=payload?.eventType||'';
  const nextRow=payload?.new||{};
  const oldRow=payload?.old||{};
  const id=nextRow.id||oldRow.id;
  if(!id)return;
  const list=Array.isArray(state.allComments)?state.allComments:[];
  const index=list.findIndex(item=>same(item.id,id));
  const previous=index>=0?list[index]:null;
  const postId=nextRow.post_id||previous?.post_id||oldRow.post_id;
  if(!postId)return;
  const beforeActive=commentIsActive(previous)?1:0;
  const afterActive=(event!=='DELETE'&&commentIsActive(nextRow))?1:0;
  if(afterActive){
    const profile=(state.members||[]).find(item=>same(item.id,nextRow.author_id||previous?.author_id))||previous?.profile||profileData(nextRow.author_id||previous?.author_id);
    const merged={...(previous||{}),...nextRow,profile};
    if(index>=0)list[index]=merged;else list.push(merged);
  }else if(index>=0){
    list.splice(index,1);
  }
  state.allComments=list;
  const post=(state.posts||[]).find(item=>same(item.id,postId));
  if(post)post.comments=Math.max(0,Number(post.comments||0)+(afterActive-beforeActive));
  patchVisiblePostState(postId);
  scheduleOpenDiscussionRefresh(postId);
}
async function refreshOpenCommentEngagement(commentId){
  if(!sb||!authUser||!commentId)return;
  const card=document.querySelector('#reply-'+CSS.escape(String(commentId)));
  if(!card)return;
  const [{data:likes,error:likesError},{data:hearts,error:heartsError}]=await Promise.all([
    sb.from('comment_likes').select('user_id').eq('comment_id',commentId),
    sb.from('comment_creator_hearts').select('creator_id').eq('comment_id',commentId)
  ]);
  if(likesError||heartsError){
    if(likesError)console.warn('[NEIS targeted comment likes]',likesError);
    if(heartsError)console.warn('[NEIS targeted creator hearts]',heartsError);
    return;
  }
  const likeButton=card.querySelector('[data-comment-like]');
  if(likeButton){
    const mine=(likes||[]).some(row=>same(row.user_id,authUser.id));
    likeButton.classList.toggle('active',mine);
    likeButton.setAttribute('aria-pressed',mine?'true':'false');
    const count=likeButton.querySelector('b');
    if(count)count.textContent=String((likes||[]).length);
    likeButton.disabled=false;
  }
  const hearted=!!(hearts||[]).length;
  const heartToggle=card.querySelector('[data-creator-heart]');
  if(heartToggle){
    heartToggle.classList.toggle('active',hearted);
    heartToggle.disabled=false;
  }else{
    const existing=card.querySelector('.creator-heart');
    if(hearted&&!existing){
      const replyButton=card.querySelector('[data-reply-to]');
      replyButton?.insertAdjacentHTML('beforebegin',`<span class="creator-heart" title="${t('Hearted by creator','أعجب به الناشر')}">♥</span>`);
    }else if(!hearted&&existing)existing.remove();
  }
}
function handleCommentEngagementRealtime(payload){
  const row=payload?.new||payload?.old||{};
  const commentId=row.comment_id;
  if(!commentId)return;
  Promise.resolve(refreshOpenCommentEngagement(commentId)).catch(error=>console.warn('[NEIS comment engagement realtime]',error));
}

function handleFollowRealtime(payload){
  const event=payload?.eventType||'';
  const row=event==='DELETE'?(payload?.old||{}):(payload?.new||{});
  const followerId=row.follower_id;
  const followingId=row.following_id;
  if(!followerId||!followingId)return;
  const list=Array.isArray(state.follows)?state.follows:[];
  const index=list.findIndex(item=>same(item.follower_id,followerId)&&same(item.following_id,followingId));
  if(event==='DELETE'){
    if(index>=0)list.splice(index,1);
  }else if(event==='INSERT'||event==='UPDATE'){
    const merged={...(index>=0?list[index]:{}),...row};
    if(index>=0)list[index]=merged;else list.unshift(merged);
  }else return;
  state.follows=list;
  if(state.view==='profile-detail'&&(
    same(state.activeProfileId,followerId)||same(state.activeProfileId,followingId)
  )){
    refreshProfileStats(state.activeProfileId,{force:true}).catch(()=>{});
  }
  if(['connections','profile-detail','discover'].includes(state.view))render();
}
function patchActiveCircleIdentity(circle){
  if(state.view!=='circle-detail'||!same(state.activeCircleId,circle?.id))return false;
  const hero=document.querySelector('.circle-hero');
  if(hero){
    const mark=hero.querySelector('.circle-logo');
    const title=hero.querySelector('.circle-hero-copy h1');
    const description=hero.querySelector('.circle-hero-copy > p');
    const stats=hero.querySelectorAll('.circle-hero-copy .profile-stats > span');
    if(mark)mark.textContent=String(circle.name||'NC').split(/\s+/).map(x=>x[0]).join('').slice(0,2).toUpperCase();
    if(title)title.textContent=circle.name||'';
    if(description)description.textContent=circle.description||'';
    if(stats[1])stats[1].textContent=circle.category||'';
    if(stats[2])stats[2].textContent=circle.privacy==='private'?t('Private','خاص'):t('Public','عام');
  }
  const chatMark=document.querySelector('.circle-chat-mark');
  const chatTitle=document.querySelector('.circle-chat-title b');
  if(chatMark)chatMark.textContent=initials(circle.name)||'C';
  if(chatTitle)chatTitle.textContent=circle.name||'';
  return true;
}
function handleCircleRealtime(payload){
  const event=payload?.eventType||'';
  const row=event==='DELETE'?(payload?.old||{}):(payload?.new||{});
  const id=row.id;if(!id)return;
  const list=Array.isArray(state.circleRows)?state.circleRows:[];
  const index=list.findIndex(item=>same(item.id,id));
  if(event==='DELETE'){
    if(index>=0)list.splice(index,1);
    state.circleMembers=(state.circleMembers||[]).filter(item=>!same(item.circle_id,id));
    state.circleMessages=(state.circleMessages||[]).filter(item=>!same(item.circle_id,id));
    state.circleMeetings=(state.circleMeetings||[]).filter(item=>!same(item.circle_id,id));
    state.posts=(state.posts||[]).filter(item=>!same(item.circle_id,id));
    if(same(state.activeCircleId,id)){
      state.activeCircleId='';
      routeTo('circles');
      return;
    }
  }else if(event==='INSERT'||event==='UPDATE'){
    const merged={...(index>=0?list[index]:{}),...row};
    if(index>=0)list[index]=merged;else list.unshift(merged);
    if(same(state.activeCircleId,id))patchActiveCircleIdentity(merged);
  }else return;
  state.circleRows=list;
  if(state.view==='circles')render();
}
function handleProfileBadgeRealtime(payload){
  const event=payload?.eventType||'';
  const row=event==='DELETE'?(payload?.old||{}):(payload?.new||{});
  const userId=row.user_id,badgeKey=row.badge_key;
  if(!userId||!badgeKey)return;
  const list=Array.isArray(state.profileBadges)?state.profileBadges:[];
  const index=list.findIndex(item=>same(item.user_id,userId)&&same(item.badge_key,badgeKey));
  if(event==='DELETE'){
    if(index>=0)list.splice(index,1);
  }else if(event==='INSERT'||event==='UPDATE'){
    const merged={...(index>=0?list[index]:{}),...row};
    if(index>=0)list[index]=merged;else list.push(merged);
  }else return;
  state.profileBadges=list;
  window.NEISSecondaryData?.seed?.('badges',list);
  if(state.view==='profile-detail'&&same(state.activeProfileId,userId))render();
}

function handleBookmarkRealtime(payload){
  const event=payload?.eventType||'';
  const row=event==='DELETE'?(payload?.old||{}):(payload?.new||{});
  const postId=row.post_id,userId=row.user_id;
  if(!postId||!userId||!same(userId,authUser?.id))return;
  const saved=new Set((state.saved||[]).map(String));
  if(event==='DELETE')saved.delete(String(postId));
  else if(event==='INSERT'||event==='UPDATE')saved.add(String(postId));
  else return;
  state.saved=[...saved];
  patchVisiblePostState(postId);
}

async function handleCircleMemberRealtime(payload){
  const event=payload?.eventType||'';
  const row=event==='DELETE'?(payload?.old||{}):(payload?.new||{});
  const circleId=row.circle_id;
  const userId=row.user_id;
  if(!circleId||!userId)return;
  const list=Array.isArray(state.circleMembers)?state.circleMembers:[];
  const index=list.findIndex(item=>same(item.circle_id,circleId)&&same(item.user_id,userId));
  const previous=index>=0?list[index]:null;
  if(event==='DELETE'){
    if(index>=0)list.splice(index,1);
  }else if(event==='INSERT'||event==='UPDATE'){
    const profile=previous?.profile||await ensureRealtimePostProfile(userId);
    const merged={...(previous||{}),...row,profile};
    if(index>=0)list[index]=merged;else list.push(merged);
  }else return;
  state.circleMembers=list;
  if(state.view==='profile-detail'&&same(state.activeProfileId,userId)){
    const key=String(userId);
    if(state.profileStats?.[key])state.profileStats[key].circles=profileCircleRows(userId).length;
    if(state.profileTab==='circles')render();
  }

  const ownChange=same(userId,authUser?.id);
  const anonymousMembershipChange=ownChange&&String(byId(state.circleRows,circleId)?.name||'').trim().toLocaleLowerCase()==='anonymous';
  if(anonymousMembershipChange){
    if(event==='DELETE'||!['active','muted'].includes(String(row.status||''))){
      if(same(state.anonymousOwnMembershipRow?.circle_id,circleId)&&same(state.anonymousOwnMembershipRow?.user_id,userId))state.anonymousOwnMembershipRow=null;
      state.anonymousIdentityId='';
      state.anonymousIdentityReadyCircleId='';
      state.anonymousIdentityReadyUserId='';
    }else if(same(state.anonymousOwnMembershipRow?.circle_id,circleId)&&same(state.anonymousOwnMembershipRow?.user_id,userId)){
      Object.assign(state.anonymousOwnMembershipRow,{role:row.role||state.anonymousOwnMembershipRow.role,status:row.status||state.anonymousOwnMembershipRow.status});
    }
  }
  if(ownChange&&(event==='DELETE'||!['active','muted'].includes(String(row.status||'')))){
    state.circleMessages=(state.circleMessages||[]).filter(message=>!same(message.circle_id,circleId));
  }
  const activeCircle=state.view==='circle-detail'&&same(state.activeCircleId,circleId);
  if(ownChange&&activeCircle){
    render();
    return;
  }
  if(state.view==='circles'){
    render();
    return;
  }
  if(activeCircle&&state.circleTab==='members')render();
}
async function handleCircleMeetingRealtime(payload){
  const event=payload?.eventType||'';
  const row=event==='DELETE'?(payload?.old||{}):(payload?.new||{});
  const id=row.id;
  if(!id)return;
  const list=Array.isArray(state.circleMeetings)?state.circleMeetings:[];
  const index=list.findIndex(item=>same(item.id,id));
  const previous=index>=0?list[index]:null;
  const circleId=row.circle_id||previous?.circle_id||'';
  if(event==='DELETE'){
    if(index>=0)list.splice(index,1);
  }else if(event==='INSERT'||event==='UPDATE'){
    const creatorId=row.creator_id||previous?.creator_id;
    const creator=previous?.creator||(creatorId?await ensureRealtimePostProfile(creatorId):null);
    const merged={...(previous||{}),...row,creator};
    if(index>=0)list[index]=merged;else list.unshift(merged);
  }else return;
  state.circleMeetings=list;
  if(
    state.view==='circle-detail' &&
    state.circleTab==='meetings' &&
    same(state.activeCircleId,circleId) &&
    !activeMeetingRuntime
  )render();
}

function upsertById(list,row){
  const rows=Array.isArray(list)?list:[];
  const index=rows.findIndex(item=>same(item.id,row?.id));
  if(index>=0)rows[index]={...rows[index],...row};
  else if(row?.id!=null)rows.push(row);
  return rows;
}
function ownConversationMembership(conversationId){
  return (state.conversationMembers||[]).find(member=>same(member.conversation_id,conversationId)&&same(member.user_id,authUser?.id));
}
function conversationIsVisible(conversationId){
  const mine=ownConversationMembership(conversationId);
  return !!mine&&!mine.hidden_at;
}
function sortConversations(){
  state.conversations=[...(state.conversations||[])].sort((a,b)=>new Date(b.updated_at||b.created_at||0)-new Date(a.updated_at||a.created_at||0));
}
function dmThreadMarkup(conversation){
  const p=conversationName(conversation.id),last=conversationLast(conversation.id),unread=conversationUnread(conversation.id);
  return `<button class="thread ${same(conversation.id,state.activeConversationId)?'active':''}" data-open-conversation="${conversation.id}">${profileAvatar(p)}<div><b>${esc(p?.full_name||'Student')}</b><small>${esc(last?.deleted_at?t('Message deleted','تم حذف الرسالة'):last?.body||t('Start the conversation','ابدأ المحادثة'))}</small></div>${unread?`<i class="count-badge unread">${unread}</i>`:`<time>${last?relative(last.created_at):''}</time>`}</button>`;
}
const messageDom=messageDomFactory.createRuntime({
  state,
  document,
  CSS,
  requestAnimationFrame,
  conversationIsVisible,
  dmThreadMarkup,
  messageBubble,
  circleMessageBubble,
  emptyState,
  t,
  bindV6,
  sortConversations
});
const patchDmThread=(conversationId)=>messageDom.patchThread(conversationId);
const activeDmMessages=()=>messageDom.activeMessages();
const patchActiveDmFlow=(options)=>messageDom.patchActiveFlow(options);

async function hydrateConversation(conversationId){
  if(!sb||!authUser||!conversationId)return false;
  const result=await conversationData.hydrate(conversationId,{
    sb,
    userId:authUser.id,
    state,
    profileData
  });
  if(!result?.ok)return false;
  if(result.hidden&&same(state.activeConversationId,conversationId))state.activeConversationId='';
  sortConversations();
  patchDmThread(conversationId);
  if(!result.hidden&&same(state.activeConversationId,conversationId))patchActiveDmFlow({force:true});
  updateBadges();
  return true;
}
async function handleConversationRealtime(payload){
  const event=payload?.eventType||'';
  const row=event==='DELETE'?(payload?.old||{}):(payload?.new||{});
  const id=row.id;if(!id)return;
  if(event==='DELETE'){
    state.conversations=(state.conversations||[]).filter(item=>!same(item.id,id));
    state.conversationMembers=(state.conversationMembers||[]).filter(item=>!same(item.conversation_id,id));
    state.liveMessages=(state.liveMessages||[]).filter(item=>!same(item.conversation_id,id));
    if(same(state.activeConversationId,id))state.activeConversationId='';
    patchDmThread(id);
    updateBadges();
    return;
  }
  if(event!=='INSERT'&&event!=='UPDATE')return;
  state.conversations=upsertById(state.conversations,row);
  sortConversations();
  patchDmThread(id);
}
async function handleConversationMemberRealtime(payload){
  const event=payload?.eventType||'';
  const row=event==='DELETE'?(payload?.old||{}):(payload?.new||{});
  const conversationId=row.conversation_id,userId=row.user_id;
  if(!conversationId||!userId)return;
  const previous=(state.conversationMembers||[]).find(member=>same(member.conversation_id,conversationId)&&same(member.user_id,userId));
  const profile=event==='DELETE'?previous?.profile:(previous?.profile||await ensureRealtimePostProfile(userId));
  const result=messageState.applyConversationMember(state,payload,{profile});
  if(!result.changed)return;

  if(same(userId,authUser?.id)){
    if(event==='DELETE'||row.hidden_at){
      state.conversations=(state.conversations||[]).filter(item=>!same(item.id,conversationId));
      state.liveMessages=(state.liveMessages||[]).filter(item=>!same(item.conversation_id,conversationId));
      if(same(state.activeConversationId,conversationId))state.activeConversationId='';
      patchDmThread(conversationId);
      updateBadges();
      return;
    }
    if(!(state.conversations||[]).some(item=>same(item.id,conversationId))){
      await hydrateConversation(conversationId);
      return;
    }
  }
  patchDmThread(conversationId);
  updateBadges();
}
async function handleMessageRealtime(payload){
  const event=payload?.eventType||'';
  const incoming=payload?.new||{},oldRow=payload?.old||{};
  const candidateConversationId=incoming.conversation_id||oldRow.conversation_id||(state.liveMessages||[]).find(message=>same(message.id,incoming.id||oldRow.id))?.conversation_id;
  let visible=!!candidateConversationId&&conversationIsVisible(candidateConversationId);
  if(!visible&&candidateConversationId&&event!=='DELETE'){
    visible=await hydrateConversation(candidateConversationId);
  }
  // Chat Realtime can precede or outlive the notifications-table channel.
  // Ring directly for genuine incoming inserts, even if hydration already
  // fetched this message and messageState decides no UI patch is necessary.
  // The Supabase Realtime INSERT itself is already RLS-scoped to the
  // signed-in participant. Do not suppress sound just because a conversation
  // is still hydrating, was temporarily missing from local state, or is not
  // currently rendered in the chat UI.
  if(event==='INSERT'&&incoming.id&&incoming.sender_id&&
      !same(incoming.sender_id,authUser?.id)){
    Promise.resolve(notificationRuntime.signalIncomingMessage?.({
      id:incoming.id,senderId:incoming.sender_id,scope:'direct'
    })).catch(()=>{});
  }
  const result=messageState.applyDirectMessage(state,payload,{visible});
  if(!result.changed)return;
  const {id,conversationId}=result;

  if(event==='INSERT'){
    const conversation=(state.conversations||[]).find(item=>same(item.id,conversationId));
    if(conversation&&(!conversation.updated_at||new Date(incoming.created_at)>new Date(conversation.updated_at)))conversation.updated_at=incoming.created_at;
    sortConversations();
  }
  patchDmThread(conversationId);
  if(same(state.activeConversationId,conversationId)){
    patchActiveDmFlow({insertedId:event==='INSERT'?id:'',force:event!=='INSERT'});
    if(event==='INSERT'&&!same(incoming.sender_id,authUser.id)&&document.visibilityState==='visible'){
      Promise.resolve(markConversationRead(conversationId)).catch(()=>{});
    }
    Promise.resolve(markVisibleLocationNotificationsRead()).catch(()=>{});
  }
  updateBadges();
}
async function handleCircleMessageRealtime(payload){
  const event=payload?.eventType||'';
  const incoming=payload?.new||{},oldRow=payload?.old||{};
  const id=incoming.id||oldRow.id;if(id==null)return;
  const previous=(state.circleMessages||[]).find(message=>same(message.id,id));
  const circleId=incoming.circle_id||previous?.circle_id||oldRow.circle_id;
  if(!circleId)return;
  const allowed=state.isAdmin||(state.circleMembers||[]).some(member=>same(member.circle_id,circleId)&&same(member.user_id,authUser?.id)&&['active','muted'].includes(member.status));
  if(!allowed)return;
  if(event==='UPDATE'&&incoming.deleted_at){
    state.circleMessages=(state.circleMessages||[]).filter(message=>!same(message.id,id));
    messageDom.patchCircleFlow({circleId,id,event:'UPDATE',newlyInserted:false});
    syncCirclePinnedPanel(circleId);
    return;
  }
  const senderId=incoming.sender_id||previous?.sender_id;
  if(event==='INSERT'&&incoming.id&&senderId&&
      !same(senderId,authUser?.id)){
    Promise.resolve(notificationRuntime.signalIncomingMessage?.({
      id:incoming.id,senderId,scope:'circle'
    })).catch(()=>{});
  }
  const profile=event==='DELETE'?previous?.profile:(previous?.profile||(senderId?profileData(senderId):null));
  const result=messageState.applyCircleMessage(state,payload,{allowed,profile});
  if(!result.changed)return;
  const newlyInserted=result.newlyInserted;

  const patched=messageDom.patchCircleFlow({circleId,id,event,newlyInserted});
  if(patched)Promise.resolve(markVisibleLocationNotificationsRead()).catch(()=>{});
  if(event==='UPDATE'&&('pinned_at' in incoming||'pinned_by' in incoming||'pin_expires_at' in incoming))syncCirclePinnedPanel(circleId);

  if(event!=='DELETE'&&senderId&&(!profile?.full_name||profile?.username==='student')){
    Promise.resolve(ensureRealtimePostProfile(senderId)).then(fullProfile=>{
      if(!fullProfile)return;
      const message=(state.circleMessages||[]).find(item=>same(item.id,id));
      if(!message)return;
      message.profile=fullProfile;
      messageDom.patchCircleFlow({circleId,id,event:'UPDATE',newlyInserted:false});
    }).catch(error=>console.warn('[NEIS Circle message profile enrichment]',error));
  }
}
function handleMessageReactionRealtime(payload){
  const result=messageState.applyMessageReaction(state,payload);
  if(!result.changed)return;
  syncMessageReactionUi();
}

window.NEISTargetedRealtime={
  applyDirectMessage:handleMessageRealtime,
  applyCircleMessage:handleCircleMessageRealtime,
  applyPost:handlePostRealtime,
  applyMeeting:handleCircleMeetingRealtime,
  hydrateConversation
};

async function handleProfileRealtime(payload){
  const event=payload?.eventType||'';
  const row=event==='DELETE'?(payload?.old||{}):(payload?.new||{});
  const id=row.id;if(!id)return;
  const members=Array.isArray(state.members)?state.members:[];
  const index=members.findIndex(item=>same(item.id,id));
  if(event==='DELETE'){
    if(index>=0)members.splice(index,1);
  }else if(event==='INSERT'||event==='UPDATE'){
    const merged={...(index>=0?members[index]:{}),...row};
    if(index>=0)members[index]=merged;else members.push(merged);
  }else return;
  state.members=members;
  try{if(authUser?.id)window.NEISProfileCache?.write?.(authUser.id,state.members)}catch(_){}

  if(same(id,authUser?.id)&&event!=='DELETE'){
    state.isAdmin=row.role==='admin'||isMainAdminUser();
    if(row.onboarding_complete===true)state.onboardingComplete=true;
    state.profile={
      ...state.profile,
      name:row.full_name||state.profile?.name||'Student',
      username:row.username||'',
      grade:row.grade||'',
      branch:row.branch||'',
      campus:row.campus||row.branch||'',
      bio:row.bio||'',
      interests:Array.isArray(row.interests)?row.interests.join(', '):(row.interests||''),
      role:state.isAdmin?'admin':'student'
    };
    document.body.classList.toggle('is-admin',state.isAdmin);
    try{syncChrome()}catch(_){}
  }

  const profile=members.find(item=>same(item.id,id))||row;
  for(const post of (state.posts||[])){
    if(!same(post.author_id,id))continue;
    post.user=profile?.full_name||post.user||'NEIS Student';
    post.initials=typeof initials==='function'?initials(post.user):post.initials;
    post.meta=[...new Set([profile?.grade,profile?.branch,profile?.campus].filter(Boolean).map(value=>String(value).trim()))].join(' · ')||post.meta;
    const node=document.querySelector('.post[data-post="'+CSS.escape(String(post.id))+'"]');
    if(node){
      const name=node.querySelector('.post-person b');if(name)name.textContent=post.user;
      const meta=node.querySelector('.post-person small');if(meta)meta.textContent=[post.meta,post.time].filter(Boolean).join(' · ');
    }
  }
  (state.conversationMembers||[]).forEach(member=>{if(same(member.user_id,id)&&member.profile)member.profile={...member.profile,...profile}});
  (state.circleMembers||[]).forEach(member=>{if(same(member.user_id,id)&&member.profile)member.profile={...member.profile,...profile}});

  if(['discover','connections','profile-detail','admin'].includes(state.view))render();
}
async function handleArticleRealtime(payload){
  const event=payload?.eventType||'';
  const row=event==='DELETE'?(payload?.old||{}):(payload?.new||{});
  const id=row.id;if(id==null)return;
  const list=Array.isArray(state.articles)?state.articles:[];
  const index=list.findIndex(item=>same(item.id,id));
  if(event==='DELETE'){
    if(index>=0)list.splice(index,1);
  }else if(event==='INSERT'||event==='UPDATE'){
    const previous=index>=0?list[index]:null;
    const authorId=row.author_id||previous?.author_id;
    const author=previous?.author||(authorId?await ensureRealtimePostProfile(authorId):null);
    const merged={...(previous||{}),...row,author};
    if(index>=0)list[index]=merged;else list.unshift(merged);
  }else return;
  state.articles=list;
  const profileOwner=String(row.author_id||list.find(item=>same(item.id,id))?.author_id||'');
  if(state.view==='profile-detail'&&same(state.activeProfileId,profileOwner)){
    delete state.profileArticles?.[profileOwner];
    void refreshProfileStats(profileOwner,{force:true});
    if(state.profileTab==='articles')void ensureProfileArticles(profileOwner,true);
    else render();
  }
  window.NEISSecondaryData?.invalidate?.('articles');
  window.NEISSecondaryData?.seed?.('articles',list);
  if(state.view==='articles'||state.view==='admin')render();
}
async function handleGalleryRealtime(payload){
  const event=payload?.eventType||'';
  const row=event==='DELETE'?(payload?.old||{}):(payload?.new||{});
  const id=row.id;if(id==null)return;
  const list=Array.isArray(state.gallery)?state.gallery:[];
  const index=list.findIndex(item=>same(item.id,id));
  if(event==='DELETE'){
    if(index>=0)list.splice(index,1);
  }else if(event==='INSERT'||event==='UPDATE'){
    const previous=index>=0?list[index]:null;
    const authorId=row.author_id||previous?.author_id;
    const author=previous?.author||(authorId?await ensureRealtimePostProfile(authorId):null);
    const merged={...(previous||{}),...row,author};
    if(index>=0)list[index]=merged;else list.unshift(merged);
  }else return;
  state.gallery=list;
  window.NEISSecondaryData?.invalidate?.('gallery');
  window.NEISSecondaryData?.seed?.('gallery',list);
  if(state.view==='gallery'||state.view==='admin')render();
}
async function handleReportRealtime(){
  window.NEISSecondaryData?.invalidate?.('reports');
  if(state.isAdmin&&state.view==='admin'){
    try{await window.NEISSecondaryData?.loadReports?.({force:true,useCache:false});render()}catch(error){console.warn('[NEIS reports realtime]',error)}
  }
}

async function recoverChatRealtimeGap(){
  if(!sb||!authUser)return false;
  const now=Date.now();
  if(chatRealtimeRecoveryPromise)return chatRealtimeRecoveryPromise;
  if(now-lastChatRealtimeRecoveryAt<1200)return false;
  lastChatRealtimeRecoveryAt=now;

  chatRealtimeRecoveryPromise=(async()=>{
    const [direct,circle]=await Promise.all([
      chatBootstrapData.catchUpDirect({sb,userId:authUser.id,state,profileData}),
      chatBootstrapData.catchUpCircle({sb,userId:authUser.id,state,profileData,isAdmin:state.isAdmin})
    ]);
    sortConversations();
    if(state.view==='messages'){
      for(const conversation of (state.conversations||[]))patchDmThread(conversation.id);
      if(state.activeConversationId)patchActiveDmFlow({force:true});
    }
    if(state.view==='circle-detail'&&state.circleTab==='chat'&&state.activeCircleId){
      messageDom.patchCircleFlow({circleId:state.activeCircleId,id:null,event:'RECOVER',newlyInserted:false});
    }
    await refreshMessageReactionsV1();
    updateBadges();
    return !!(direct?.ok||circle?.ok);
  })().catch(error=>{
    console.warn('[NEIS chat realtime recovery]',error);
    return false;
  }).finally(()=>{chatRealtimeRecoveryPromise=null});
  return chatRealtimeRecoveryPromise;
}
// Notification-assisted chat repair: no polling, one indexed message lookup only
// if the open conversation is missing a message after the realtime event window.
const pendingChatNotificationIds=new Set();
function reconcileNotifiedChatMessage(event){
  if(!sb||!authUser||document.visibilityState!=='visible')return;
  const type=event?.detail?.type,id=String(event?.detail?.messageId||'');
  const inDm=type==='message'&&state.view==='messages'&&!!state.activeConversationId;
  const inCircle=type==='circle_message'&&state.view==='circle-detail'&&state.circleTab==='chat'&&!!state.activeCircleId;
  if(!id||(!inDm&&!inCircle)||pendingChatNotificationIds.has(type+':'+id))return;
  const key=type+':'+id;
  const list=inDm?state.liveMessages:state.circleMessages;
  if((list||[]).some(message=>same(message.id,id)))return;
  pendingChatNotificationIds.add(key);
  // Give the primary WebSocket event time to render before spending a REST request.
  setTimeout(async()=>{
    try{
      if(!sb||!authUser||document.visibilityState!=='visible')return;
      const stillOpen=inDm
        ?state.view==='messages'&&!!state.activeConversationId
        :state.view==='circle-detail'&&state.circleTab==='chat'&&!!state.activeCircleId;
      if(!stillOpen)return;
      if((inDm?state.liveMessages:state.circleMessages||[]).some(message=>same(message.id,id)))return;
      const table=inDm?'messages':'circle_messages';
      const fields=inDm?chatFields.message:chatFields.circleMessage;
      const {data,error}=await sb.from(table).select(fields).eq('id',id).maybeSingle();
      if(error||!data)return;
      if(inDm){
        if(!same(data.conversation_id,state.activeConversationId))return;
        await handleMessageRealtime({eventType:'INSERT',new:data});
      }else{
        if(!same(data.circle_id,state.activeCircleId))return;
        await handleCircleMessageRealtime({eventType:'INSERT',new:data});
      }
    }catch(error){console.warn('[NEIS chat notification reconcile]',error)}
    finally{pendingChatNotificationIds.delete(key)}
  },350);
}
window.addEventListener('neis:chat-notification',reconcileNotifiedChatMessage);

// Resume visible chats after Android PWA suspension or a temporary network outage.
// Event-driven only: no interval polling and at most one shared catch-up at a time.
let chatResumeRecoveryTimer=null;
function scheduleChatResumeRecovery(){
  if(document.visibilityState!=='visible'||!authUser||!sb)return;
  if(chatResumeRecoveryTimer!==null)clearTimeout(chatResumeRecoveryTimer);
  chatResumeRecoveryTimer=setTimeout(()=>{
    chatResumeRecoveryTimer=null;
    if(document.visibilityState==='visible'&&navigator.onLine!==false){
      recoverChatRealtimeGap();
    }
  },300);
}
document.addEventListener('visibilitychange',scheduleChatResumeRecovery);
window.addEventListener('online',scheduleChatResumeRecovery);
window.addEventListener('pageshow',scheduleChatResumeRecovery);


function handleSocialRealtimeStatus(nextStatus,previousStatus){
  if(nextStatus!=='SUBSCRIBED')return;
  const reconnect=socialRealtimeSubscribedOnce&&previousStatus!=='SUBSCRIBED';
  socialRealtimeSubscribedOnce=true;
  if(reconnect)setTimeout(()=>recoverChatRealtimeGap(),40);
}

async function setupV6Realtime(uid){
  return realtimeRegistry.setup(uid,{
    sb,
    beforeSetup:syncKnownPostReactionKeys,
    onStatus:handleSocialRealtimeStatus,
    handlers:{
    handlePostRealtime,
    handleCommentRealtime,
    handleReactionRealtime,
    handleCommentEngagementRealtime,
    handleMessageRealtime,
    handleConversationRealtime,
    handleConversationMemberRealtime,
    handleCircleMessageRealtime,
    handleMessageReactionRealtime,
    handleCircleMeetingRealtime,
    handleFollowRealtime,
    handleCircleMemberRealtime,
    handleCircleRealtime,
    handleProfileRealtime,
    handleProfileBadgeRealtime,
    handleBookmarkRealtime,
    handleArticleRealtime,
    handleGalleryRealtime,
    handleReportRealtime
  }
  });
}
async function stopRealtimeRuntime(){
  stopAnonymousChatRealtime();
  socialRealtimeSubscribedOnce=false;
  chatRealtimeRecoveryPromise=null;
  lastChatRealtimeRecoveryAt=0;
  await Promise.all([
    notificationRuntime.reset(),
    realtimeRegistry.reset(sb)
  ]);
}
window.NEISRealtimeRuntime={
  stop:stopRealtimeRuntime,
  snapshot:()=>({
    social:realtimeRegistry.snapshot(),
    notifications:notificationRuntime.snapshot()
  })
};

async function loadCircleMembershipRows(){
 const primary=await sb.from('circle_members').select('circle_id,user_id,role,status,joined_at,is_pinned,pinned_at').order('joined_at');
 if(!primary.error)return primary;
 console.error('[NEIS circle_members read with pin columns]',primary.error);
 const fallback=await sb.from('circle_members').select('circle_id,user_id,role,status,joined_at').order('joined_at');
 if(fallback.error)console.error('[NEIS circle_members SELECT/RLS failure]',fallback.error);
 else console.warn('[NEIS circle_members] Legacy-column fallback succeeded; personal pin migration is still pending.');
 return fallback;
}
const coreLoad=loadLiveData;
let circlesFastPromise=null,circlesFastLoadedAt=0;
let anonymousCircleInfoPromise=null,anonymousMembershipRequest=null;
async function ensureAnonymousCircleInfo(){
  const userId=String(authUser?.id||'');
  if(!sb||!userId)return false;
  if(state.anonymousCircleInfoUserId===userId)return true;
  if(anonymousCircleInfoPromise)return anonymousCircleInfoPromise;
  anonymousCircleInfoPromise=(async()=>{
    const {data,error}=await sb.rpc('neis_anonymous_circle_info');
    if(error){console.warn('[NEIS Anonymous Circle info]',error);return false;}
    if(String(authUser?.id||'')!==userId)return false;
    const info=Array.isArray(data)?data[0]:data;
    state.anonymousCircleInfoUserId=userId;
    state.anonymousCircleInfoRecord=null;
    if(info?.id){
      const safeCircle={id:info.id,name:info.name,description:info.description,category:info.category,privacy:info.privacy,banner_url:info.banner_url,created_at:info.created_at,owner_id:info.is_owner?userId:null,is_anonymous:true,anonymous_member_count:Number(info.member_count)||0};
      state.anonymousCircleInfoRecord=safeCircle;
      state.circleRows=(state.circleRows||[]).filter(circle=>!same(circle.id,info.id)).concat(safeCircle);
      state.anonymousCircleMemberCount=Number(info.member_count)||0;
    }
    if(state.view==='circles'||state.view==='circle-detail')render();
    return true;
  })();
  try{return await anonymousCircleInfoPromise}
  finally{anonymousCircleInfoPromise=null}
}
async function ensureAnonymousCircleMembership(circleId,force=false){
  const userId=String(authUser?.id||''),targetId=String(circleId||''),key=userId+'|'+targetId;
  if(!sb||!userId||!targetId)return false;
  if(!force&&state.anonymousMembershipLoadedFor===key)return true;
  if(anonymousMembershipRequest?.key===key)return anonymousMembershipRequest.promise;
  const promise=(async()=>{
    await ensureAnonymousCircleInfo();
    const [{data:anonymousMembershipData,error:anonymousMembershipError},{data:anonymousCountData,error:anonymousCountError}]=await Promise.all([
      sb.rpc('neis_anonymous_my_membership'),
      sb.rpc('neis_anonymous_member_count')
    ]);
    if(String(authUser?.id||'')!==userId)return false;
    if(anonymousMembershipError||anonymousCountError){
      state.anonymousMembershipError=anonymousMembershipError||anonymousCountError;
      console.warn('[NEIS Anonymous membership bootstrap]',state.anonymousMembershipError);
      if(state.view==='circle-detail'&&same(state.activeCircleId,targetId))render();
      return false;
    }
    const own=Array.isArray(anonymousMembershipData)?anonymousMembershipData[0]:anonymousMembershipData;
    if(own?.is_member===true){
      const row={circle_id:targetId,user_id:userId,role:own.role||'member',status:own.status||'active',joined_at:null,is_pinned:false,pinned_at:null,is_anonymous:true,anonymous_id:own.anonymous_id||null,profile:null};
      state.anonymousOwnMembershipRow=row;
      const existingIndex=state.circleMembers.findIndex(member=>same(member.circle_id,targetId)&&same(member.user_id,userId));
      if(existingIndex>=0)state.circleMembers[existingIndex]={...state.circleMembers[existingIndex],...row};
      else state.circleMembers.push(row);
      if(own.anonymous_id){
        state.anonymousIdentityId=String(own.anonymous_id);
        state.anonymousChatAccessDenied=false;
        state.anonymousIdentityReadyCircleId=targetId;
        state.anonymousIdentityReadyUserId=userId;
      }
    }else{
      if(same(state.anonymousOwnMembershipRow?.circle_id,targetId)&&same(state.anonymousOwnMembershipRow?.user_id,userId))state.anonymousOwnMembershipRow=null;
      state.circleMembers=(state.circleMembers||[]).filter(member=>!(same(member.circle_id,targetId)&&same(member.user_id,userId)));
      state.anonymousIdentityId='';
      state.anonymousIdentityReadyCircleId='';
      state.anonymousIdentityReadyUserId='';
      state.anonymousChatAccessDenied=false;
    }
    state.anonymousCircleMemberCount=Number(anonymousCountData)||0;
    state.anonymousMembershipError=null;
    state.anonymousMembershipLoadedFor=key;
    if(state.view==='circle-detail'&&same(state.activeCircleId,targetId))render();
    return true;
  })();
  anonymousMembershipRequest={key,promise};
  try{return await promise}
  finally{if(anonymousMembershipRequest?.promise===promise)anonymousMembershipRequest=null}
}
document.addEventListener('click',event=>{
  const retry=event.target?.closest?.('[data-anonymous-context-retry]');
  if(!retry)return;
  event.preventDefault();
  state.anonymousMembershipError=null;
  void ensureAnonymousCircleMembership(state.activeCircleId,true);
});
async function loadCirclesFast(force=false){
 if(!sb||!authUser)return;
 if(circlesFastPromise)return circlesFastPromise;
 if(!force&&circlesFastLoadedAt&&Date.now()-circlesFastLoadedAt<12000)return;
 const userId=authUser.id;
 state.circlesLoading=true;
 circlesFastPromise=(async()=>{
  try{
   const {data,error}=await sb.from('circles')
    .select('id,owner_id,name,description,category,privacy,banner_url,created_at')
    .order('created_at',{ascending:false});
   if(!same(authUser?.id,userId))return;
   if(error){
    state.dataErrors.circles=error;
    console.warn('[NEIS circles]',error);
   }else{
    state.circleRows=data||[];
    const cachedAnonymousInfo=state.anonymousCircleInfoUserId===userId?state.anonymousCircleInfoRecord:null;
    if(cachedAnonymousInfo?.id)state.circleRows=state.circleRows.filter(circle=>!same(circle.id,cachedAnonymousInfo.id)).concat(cachedAnonymousInfo);
    state.dataErrors.circles=null;
    circlesFastLoadedAt=Date.now();
   }
  }catch(error){
   if(same(authUser?.id,userId))state.dataErrors.circles=error;
  }finally{
   if(same(authUser?.id,userId)){
    state.circlesLoading=false;
    if(state.view==='circles'&&!document.getElementById('neisPlayRoot'))render();
   }
  }
 })();
 try{await circlesFastPromise}finally{circlesFastPromise=null}
}
document.addEventListener('click',event=>{
 const target=event.target.closest?.('[data-circle-retry]');
 if(!target)return;
 event.preventDefault();
 void loadCirclesFast(true);
},true);
let generalCircleEnrolledUser='',generalCircleEnrollmentPromise=null,generalCircleEnrollmentLastAttempt=0,generalCircleEnrollmentLastUser='',generalCircleAuthGeneration=0,generalCircleAuthResetBound=false;
function bindGeneralCircleAuthReset(){
  if(generalCircleAuthResetBound||!sb?.auth||typeof sb.auth.onAuthStateChange!=='function')return;
  generalCircleAuthResetBound=true;
  sb.auth.onAuthStateChange((event,session)=>{
    const nextUserId=String(session?.user?.id||'');
    if(event==='SIGNED_OUT'||(nextUserId&&generalCircleEnrollmentLastUser&&nextUserId!==generalCircleEnrollmentLastUser)){
      generalCircleAuthGeneration++;
      generalCircleEnrolledUser='';
      generalCircleEnrollmentLastUser='';
      generalCircleEnrollmentLastAttempt=0;
    }
  });
}
async function ensureGeneralCircleMembershipOnLoad(){
  if(!sb||!authUser?.id)return;
  bindGeneralCircleAuthReset();
  const userId=String(authUser.id);
  if(generalCircleEnrollmentPromise)await generalCircleEnrollmentPromise;
  if(generalCircleEnrolledUser===userId)return;
  if(generalCircleEnrollmentLastUser===userId&&Date.now()-generalCircleEnrollmentLastAttempt<30000)return;
  generalCircleEnrollmentLastUser=userId;
  generalCircleEnrollmentLastAttempt=Date.now();
  const authGeneration=generalCircleAuthGeneration;
  generalCircleEnrollmentPromise=(async()=>{
    try{
      const {error}=await sb.rpc('ensure_general_circle_membership');
      if(error)throw error;
      if(authGeneration===generalCircleAuthGeneration&&String(authUser?.id||'')===userId){
        generalCircleEnrolledUser=userId;
      }
    }catch(error){
      console.warn('[NEIS General Circle enrollment] Session safeguard unavailable; apply the General Circle login-safeguard migration to the active database.',error?.message||error);
    }finally{
      generalCircleEnrollmentPromise=null;
    }
  })();
  await generalCircleEnrollmentPromise;
}
loadLiveData=async function(){
  if(!sb||!authUser)return;
  await ensureGeneralCircleMembershipOnLoad();
  const uid=authUser.id;
  // Notifications are latency-sensitive: start cache hydration, realtime, and
  // the fresh sync before the heavier social/bootstrap data finishes loading.
  const circlesEarly=loadCirclesFast();
  const notificationSetupPromise=setupNotificationRealtime(uid).catch(error=>{
    console.warn('[NEIS notifications startup]',error);
  });
  await coreLoad();
  if(realtimeChannel){await sb.removeChannel(realtimeChannel);realtimeChannel=null}
  const directChatPromise=chatBootstrapData.loadDirect({sb,userId:uid,state,profileData});
  const [followRes,circleMemberRes,meetingRes,commentRes]=await Promise.all([
    sb.from('follows').select('follower_id,following_id,status,created_at').or(`follower_id.eq.${uid},following_id.eq.${uid}`).order('created_at',{ascending:false}),
    loadCircleMembershipRows(),
    sb.from('circle_meetings').select('id,circle_id,creator_id,title,description,starts_at,duration_minutes,room_name,cancelled_at,ended_at,created_at').order('starts_at'),
    sb.from('comments').select('id,post_id,parent_id,author_id,body,created_at,updated_at,deleted_at').is('deleted_at',null).order('created_at')
  ]);
  if(!followRes.error)state.follows=followRes.data||[];else state.dataErrors.connections=followRes.error;
  await circlesEarly;
  await directChatPromise;
  if(!circleMemberRes.error){
    const rows=(circleMemberRes.data||[]).map(member=>({...member,is_pinned:!!member.is_pinned,pinned_at:member.pinned_at||null,profile:profileData(member.user_id)}));
    const seen=new Set(rows.map(member=>String(member.circle_id)+'|'+String(member.user_id)));
    (state.circleRows||[]).forEach(circle=>{
      const ownerId=circleOwnerId(circle),key=String(circle.id)+'|'+String(ownerId||'');
      if(!ownerId||!same(ownerId,uid)||seen.has(key))return;
      rows.push({circle_id:circle.id,user_id:ownerId,role:'owner',status:'active',joined_at:circle.created_at||null,is_pinned:false,pinned_at:null,__ownerFallback:true,profile:profileData(ownerId)});
    });
    state.circleMembers=rows;state.dataErrors.circleMembers=null;
  }else{
    state.circleMembers=[];state.dataErrors.circleMembers=circleMemberRes.error;
    console.error('[NEIS circle_members load failed]',circleMemberRes.error);
  }
  if(!meetingRes.error){state.circleMeetings=(meetingRes.data||[]).map(meeting=>({...meeting,creator:profileData(meeting.creator_id)}));state.dataErrors.meetings=null}else{state.dataErrors.meetings=meetingRes.error;console.error('[NEIS meetings load]',meetingRes.error)}
  if(!commentRes.error){state.allComments=(commentRes.data||[]).map(comment=>({...comment,profile:profileData(comment.author_id)}));const commentCounts=new Map();for(const comment of state.allComments){const key=String(comment.post_id||'');if(key)commentCounts.set(key,(commentCounts.get(key)||0)+1)}state.posts.forEach(p=>{p.comments=commentCounts.get(String(p.id))||0})}
  await chatBootstrapData.loadCircle({sb,userId:uid,state,profileData,isAdmin:state.isAdmin});
  const messageReactionRes=await messageReactionData.load({sb,...messageReactionData.idsFromState(state)});if(!messageReactionRes.error)state.messageReactions=messageReactionRes.data||[]
  await setupV6Realtime(uid);
  await notificationSetupPromise;
  window.NEISProfessionalCircleUX?.syncTopAvatar?.();
  if(!notificationVisibilityBound){notificationVisibilityBound=true;document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshNotificationsOnly(true)});window.addEventListener('focus',()=>refreshNotificationsOnly(true));document.addEventListener('pointerdown',unlockNotificationSound,{capture:true});document.addEventListener('keydown',unlockNotificationSound,{capture:true})}
};

async function refreshCircleMeetingsOnly(circleId=state.activeCircleId){
  if(!sb||!authUser||!circleId)return false;
  const {data,error}=await sb.from('circle_meetings').select(circleMeetingFields).eq('circle_id',circleId).order('starts_at');
  if(error){
    state.dataErrors.meetings=error;
    console.error('[NEIS meetings retry]',error);
    return false;
  }
  const fresh=(data||[]).map(meeting=>({...meeting,creator:profileData(meeting.creator_id)}));
  state.circleMeetings=[
    ...(state.circleMeetings||[]).filter(meeting=>!same(meeting.circle_id,circleId)),
    ...fresh
  ].sort((a,b)=>new Date(a.starts_at||0)-new Date(b.starts_at||0));
  state.dataErrors.meetings=null;
  return true;
}

let refreshBusy=false,refreshQueued=false,deferredGlobalRefreshTimer=null;
// Keep Circle DOM stable during mobile scroll/swipe. Rebuilding it mid-gesture
// can interrupt touch scrolling and cause apparent input freezes on mobile.
let circleTouchActive=false,circleLastTouchAt=0;
const isCircleTouchTarget=target=>!!target?.closest?.('.circle-home-dashboard,.circle-chat,.circle-tabs,.circle-panel,.circle-hero,.circle-home-feed,.circle-members-side-card');
document.addEventListener('touchstart',event=>{
  if(state.view==='circle-detail'&&isCircleTouchTarget(event.target)){
    circleTouchActive=true;
    circleLastTouchAt=Date.now();
  }
},{passive:true,capture:true});
document.addEventListener('touchmove',event=>{
  if(circleTouchActive)circleLastTouchAt=Date.now();
},{passive:true,capture:true});
for(const type of ['touchend','touchcancel']){
  document.addEventListener(type,()=>{
    if(circleTouchActive){circleTouchActive=false;circleLastTouchAt=Date.now()}
  },{passive:true,capture:true});
}
function chatInteractionProtected(){
  const liveInput=$('#liveChatInput'),circleInput=$('#circleChatInput');
  const active=document.activeElement;
  const dmForm=$('#liveChatForm'),circleForm=$('#circleChatForm');
  return !!(
    window.__NEISCircleVoiceBusy===true||
    (state.view==='circle-detail'&&((circleTouchActive&&Date.now()-circleLastTouchAt<1800)||Date.now()-circleLastTouchAt<900))||
    (liveInput&&(active===liveInput||liveInput.value.length>0))||
    (circleInput&&(active===circleInput||circleInput.value.length>0))||
    dmForm?.dataset?.sending==='1'||
    circleForm?.dataset?.sending==='1'
  );
}
function deferGlobalRefreshUntilChatIdle(){
  clearTimeout(deferredGlobalRefreshTimer);
  deferredGlobalRefreshTimer=setTimeout(()=>{
    deferredGlobalRefreshTimer=null;
    if(chatInteractionProtected()){
      deferGlobalRefreshUntilChatIdle();
      return;
    }
    refreshV6();
  },500);
}
async function refreshV6(){
  if(chatInteractionProtected()){
    deferGlobalRefreshUntilChatIdle();
    return;
  }
  if(refreshBusy){refreshQueued=true;return}
  refreshBusy=true;
  try{
    do{
      refreshQueued=false;
      if(chatInteractionProtected()){
        deferGlobalRefreshUntilChatIdle();
        break;
      }

      await loadLiveData();

      // The user may focus a composer while data is loading. In that case do
      // not rebuild the page after the await; leave the live input untouched.
      if(chatInteractionProtected()){
        deferGlobalRefreshUntilChatIdle();
        break;
      }

      const active=document.activeElement;
      const liveInput=$('#liveChatInput'),circleInput=$('#circleChatInput');
      const liveDraft=liveInput?.value??null,circleDraft=circleInput?.value??null;
      const liveSel=liveInput?[liveInput.selectionStart,liveInput.selectionEnd]:null;
      const circleSel=circleInput?[circleInput.selectionStart,circleInput.selectionEnd]:null;
      const keepLiveFocus=active===liveInput,keepCircleFocus=active===circleInput;
      const flow=$('#chatFlow'),circleFlow=$('#circleChatFlow');
      const flowBottom=flow?flow.scrollHeight-flow.scrollTop-flow.clientHeight:null;
      const circleBottom=circleFlow?circleFlow.scrollHeight-circleFlow.scrollTop-circleFlow.clientHeight:null;

      if(liveInput&&liveDraft!==null)setDmDraft(state.activeConversationId,liveDraft);
      if(circleInput&&circleDraft!==null)setCircleDraft(state.activeCircleId,circleDraft);

      let realtimePatched=false;
      if(state.view==='home'&&typeof window.NEISPatchHomeRealtime==='function'){
        realtimePatched=window.NEISPatchHomeRealtime();
      }else if(state.view==='circle-detail'&&state.circleTab==='home'&&typeof window.NEISPatchCircleHomeRealtime==='function'){
        realtimePatched=window.NEISPatchCircleHomeRealtime();
      }
      if(!realtimePatched)render();
      requestAnimationFrame(()=>{
        const nextLive=$('#liveChatInput'),nextCircle=$('#circleChatInput');
        if(nextLive&&liveDraft!==null){
          nextLive.value=liveDraft;
          if(keepLiveFocus){
            nextLive.focus({preventScroll:true});
            if(liveSel)try{nextLive.setSelectionRange(liveSel[0],liveSel[1])}catch(_){}
          }
        }
        if(nextCircle&&circleDraft!==null){
          nextCircle.value=circleDraft;
          if(keepCircleFocus){
            nextCircle.focus({preventScroll:true});
            if(circleSel)try{nextCircle.setSelectionRange(circleSel[0],circleSel[1])}catch(_){}
          }
        }
        const nextFlow=$('#chatFlow'),nextCircleFlow=$('#circleChatFlow');
        if(nextFlow&&flowBottom!==null)nextFlow.scrollTop=Math.max(0,nextFlow.scrollHeight-nextFlow.clientHeight-flowBottom);
        if(nextCircleFlow&&circleBottom!==null)nextCircleFlow.scrollTop=Math.max(0,nextCircleFlow.scrollHeight-nextCircleFlow.clientHeight-circleBottom);
      });
    }while(false) // Yield to the browser between live-data batches, especially on touch devices.
  }finally{
    refreshBusy=false;
    if(refreshQueued&&!chatInteractionProtected())setTimeout(refreshV6,120);
  }
}

const originalPostCard=postCard;
function storagePathFromPublicUrl(url){
  try{
    const marker='/storage/v1/object/public/community-media/';
    const value=String(url||''),index=value.indexOf(marker);
    return index>=0?decodeURIComponent(value.slice(index+marker.length)):'';
  }catch{return ''}
}
function postButtonUrlValid(value){try{const url=new URL(String(value||'').trim());return url.protocol==='https:'&&!!url.hostname&&!/\s/.test(String(value||''))}catch{return false}}
const videoEmbeds=window.NEISVideoEmbeds;
if(!videoEmbeds)throw new Error('NEIS Video Embeds failed to load.');
function videoEmbedUrlValid(value){return videoEmbeds.isValid(value)}
function youtubeUrlValid(value){return !!videoEmbeds.youtubeVideoId(value)}
window.NEISYouTubeUrlValid=youtubeUrlValid;
window.NEISVideoEmbedUrlValid=videoEmbedUrlValid;
function videoEmbedMarkup(post){
  const parsed=videoEmbeds.parse(post?.youtube_url);
  if(!parsed)return '';
  const title=post?.title||t('Embedded video','فيديو مضمّن');
  if(parsed.provider==='google-drive'){
    return `<div class="post-youtube post-drive-video"><iframe src="${esc(parsed.embedUrl)}" title="${esc(title)}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; fullscreen" allowfullscreen></iframe></div>`;
  }
  const deferYoutube=parsed.provider==='youtube'&&videoEmbeds.shouldDeferYoutube();
  const iframeSrc=deferYoutube?'about:blank':parsed.embedUrl;
  const deferredSource=deferYoutube?` data-neis-youtube-src="${esc(parsed.embedUrl)}"`:'';
  return `<div class="post-youtube"><iframe src="${esc(iframeSrc)}"${deferredSource} title="${esc(title)}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>`;
}
async function editOwnPost(postId){
  const post=state.posts.find(item=>same(item.id,postId));
  const canEditPost=same(post?.author_id,authUser?.id)||isMainAdminUser();
  if(!post||!canEditPost){toast(t('You can only edit posts you are allowed to manage.','يمكنك تعديل المنشورات المسموح لك بإدارتها فقط.'));return}
  const isPollPost=post.kind==='Poll'||post.post_type==='poll';
  if(isPollPost){
    if(post.circle_id){
      await loadCirclePolls(post.circle_id,{force:true});
      const poll=circlePollForPost(post.id);
      if(poll){await openCirclePollSettings(poll.id);return}
      toast(t('Poll data could not be loaded. Please refresh and try again.','تعذر تحميل بيانات التصويت. حدّث الصفحة وحاول مرة أخرى.'));
      return;
    }
    if(window.NEISPublicPolls?.openSettingsForPost){
      await window.NEISPublicPolls.openSettingsForPost(post.id);
      return;
    }
    toast(t('Poll settings are still loading. Please refresh and try again.','إعدادات التصويت ما زالت قيد التحميل. حدّث الصفحة وحاول مرة أخرى.'));
    return;
  }
  let removeImages=false;
  const existingImages=postImages(post),currentMode=post.image_display_mode==='fill'?'fill':'fit';
  let imageItems=existingImages.map((url,index)=>({url,originalUrl:url,file:null,previewUrl:'',name:`post-image-${index+1}`}));
  openModal(`<div class="modal-head"><div><p class="kicker"><i></i>${t('Edit post','تعديل المنشور')}</p><h2>${t('Update your post','تحديث منشورك')}</h2><p>${t('Change the text, tags, type, links, image display, or images without creating a new post.','عدّل النص أو الوسوم أو النوع أو الروابط أو طريقة عرض الصور بدون إنشاء منشور جديد.')}</p></div><button class="close" data-close>×</button></div>
    <form id="editPostForm">
      <label class="field">${t('Type','النوع')}<select id="editPostKind">${['Discussion','Question','Resource','Experience','Announcement'].map(value=>`<option value="${value}" ${post.kind===value?'selected':''}>${value}</option>`).join('')}</select></label>
      <label class="field">${t('Title','العنوان')}<input id="editPostTitle" required maxlength="140" value="${esc(post.title||'')}"></label>
      <label class="field">${t('Details','التفاصيل')}<textarea id="editPostBody" required rows="7">${esc(post.body||'')}</textarea></label>
      <label class="field">${t('Tags','الوسوم')}<input id="editPostTags" value="${esc((post.tags||[]).join(', '))}" placeholder="Physics, Grade11, Practical"></label>
      <div class="post-image-display-setting"><span>${t('Image display','عرض الصور')}</span><div class="post-image-display-options"><label><input type="radio" name="editPostImageDisplayMode" value="fit" ${currentMode==='fit'?'checked':''}><b>Fit</b><small>${t('Show the whole image.','إظهار الصورة كاملة.')}</small></label><label><input type="radio" name="editPostImageDisplayMode" value="fill" ${currentMode==='fill'?'checked':''}><b>Fill</b><small>${t('Fill the gallery frame; edges may be cropped.','ملء مساحة المعرض وقد يتم قص الأطراف.')}</small></label></div></div>
      <div class="post-link-fields"><p><b>${t('Optional link button','زر رابط اختياري')}</b><small>${t('Add one short button that opens a secure HTTPS link.','أضف زرًا قصيرًا يفتح رابط HTTPS آمنًا.')}</small></p><div class="row"><label class="field">${t('Button name','اسم الزر')}<input id="editPostLinkLabel" maxlength="36" value="${esc(post.link_button_label||'')}" placeholder="My Chess"></label><label class="field">${t('HTTPS link','رابط HTTPS')}<input id="editPostLinkUrl" type="url" inputmode="url" maxlength="2048" value="${esc(post.link_button_url||'')}" placeholder="https://…"></label></div></div>
      <label class="field">${t('Video link — YouTube or Google Drive (optional)','رابط فيديو — YouTube أو Google Drive (اختياري)')}<input id="editPostYoutubeUrl" type="url" inputmode="url" maxlength="2048" value="${esc(post.youtube_url||'')}" placeholder="https://youtu.be/… or https://drive.google.com/file/d/…/view"><small>${t('Google Drive videos must be shared as “Anyone with the link”.','يجب ضبط فيديو Google Drive على “Anyone with the link”.')}</small></label>
      <label class="field">${t('Replace images (up to 8)','استبدال الصور (حتى 8)')}<input id="editPostImage" type="file" accept="image/*" multiple></label>
      <p class="post-image-edit-hint ${imageItems.length?'':'hidden'}" id="editPostImageHint">${t('Tap any image to open its crop editor again. Each image is edited separately.','اضغط على أي صورة لفتح محرر القص الخاص بها مرة أخرى. كل صورة تُعدّل بشكل منفصل.')}</p>
      <div class="post-edit-image-wrap ${imageItems.length?'':'hidden'}" id="editPostCurrentImage">
        <div id="editPostImagePreview" class="post-upload-preview-grid"></div>
        <button type="button" class="secondary danger" id="editPostRemoveImage">${t('Remove all images','حذف كل الصور')}</button>
      </div>
      <div class="modal-actions">
        <button type="button" class="secondary danger" id="editPostDelete">${t('Delete post','حذف المنشور')}</button>
        <button type="button" class="secondary" data-close>${t('Cancel','إلغاء')}</button>
        <button class="primary" id="editPostSave">${t('Save changes','حفظ التغييرات')}</button>
      </div>
    </form>`,true);
  const imageInput=$('#editPostImage'),preview=$('#editPostImagePreview'),current=$('#editPostCurrentImage'),hint=$('#editPostImageHint');
  const revokePreview=item=>{if(item?.previewUrl){try{URL.revokeObjectURL(item.previewUrl)}catch(_){}item.previewUrl=''}};
  const renderImages=()=>{
    preview.innerHTML=imageItems.map((item,index)=>{
      const src=item.previewUrl||item.url;
      return `<button type="button" class="post-upload-preview-item post-upload-editable" data-edit-upload-image="${index}" aria-label="${t('Adjust image','تعديل الصورة')} ${index+1}"><img src="${esc(src)}" alt=""><span>${index+1}</span><em>${t('Crop','قص')}</em></button>`;
    }).join('');
    current.classList.toggle('hidden',!imageItems.length);
    hint.classList.toggle('hidden',!imageItems.length);
    preview.querySelectorAll('[data-edit-upload-image]').forEach(button=>button.onclick=async()=>{
      const index=Number(button.dataset.editUploadImage),item=imageItems[index];
      if(!item||!window.NEISImageEditor)return;
      button.disabled=true;
      let result=null;
      if(item.file&&window.NEISImageEditor.editFile)result=await window.NEISImageEditor.editFile(item.file,16/9,null);
      else if(item.url&&window.NEISImageEditor.editUrl)result=await window.NEISImageEditor.editUrl(item.url,16/9,null,item.name||`post-image-${index+1}`);
      button.disabled=false;
      if(result?.file){
        revokePreview(item);
        item.file=result.file;
        item.previewUrl=URL.createObjectURL(result.file);
        renderImages();
      }
    });
  };
  renderImages();
  imageInput.onchange=()=>{
    imageItems.forEach(revokePreview);
    imageItems=[...(imageInput.files||[])].slice(0,8).map((file,index)=>({url:'',originalUrl:'',file,previewUrl:URL.createObjectURL(file),name:file.name||`post-image-${index+1}`}));
    if((imageInput.files?.length||0)>8)toast(t('You can add up to 8 images per post.','يمكنك إضافة حتى 8 صور في المنشور.'));
    removeImages=false;renderImages();
  };
  $('#editPostRemoveImage')?.addEventListener('click',()=>{
    removeImages=true;imageItems.forEach(revokePreview);imageItems=[];imageInput.value='';preview.innerHTML='';current.classList.add('hidden');hint.classList.add('hidden');
  });
  $('#editPostDelete').onclick=()=>{closeModal();deletePost(post.id)};
  $('#editPostForm').onsubmit=async event=>{
    event.preventDefault();
    const saveButton=$('#editPostSave');if(saveButton.disabled)return;
    saveButton.disabled=true;
    const newlyUploaded=[],imageUrls=[];
    for(const item of imageItems){
      if(item.file){
        const url=await uploadMedia(item.file,'posts');
        if(!url){
          for(const uploadedUrl of newlyUploaded)await removeMediaUrl(uploadedUrl);
          saveButton.disabled=false;return;
        }
        newlyUploaded.push(url);imageUrls.push(url);
      }else if(item.url)imageUrls.push(item.url);
    }
    if(removeImages)imageUrls.length=0;
    const linkButtonLabel=$('#editPostLinkLabel').value.trim(),linkButtonUrl=$('#editPostLinkUrl').value.trim(),youtubeUrl=$('#editPostYoutubeUrl')?.value.trim()||'';
    if((linkButtonLabel&&!linkButtonUrl)||(!linkButtonLabel&&linkButtonUrl)){toast(t('Add both a button name and HTTPS link, or leave both empty.','أضف اسم الزر ورابط HTTPS معًا، أو اتركهما فارغين.'));for(const url of newlyUploaded)await removeMediaUrl(url);saveButton.disabled=false;return}
    if(linkButtonUrl&&!postButtonUrlValid(linkButtonUrl)){toast(t('The button link must be a valid HTTPS URL.','يجب أن يكون رابط الزر رابط HTTPS صحيحًا.'));for(const url of newlyUploaded)await removeMediaUrl(url);saveButton.disabled=false;return}
    if(youtubeUrl&&!videoEmbedUrlValid(youtubeUrl)){toast(t('Add a valid YouTube or Google Drive video link.','أضف رابط فيديو صحيحًا من YouTube أو Google Drive.'));for(const url of newlyUploaded)await removeMediaUrl(url);saveButton.disabled=false;return}
    const imageDisplayMode=document.querySelector('input[name="editPostImageDisplayMode"]:checked')?.value==='fill'?'fill':'fit';
    const payload={kind:$('#editPostKind').value,title:$('#editPostTitle').value.trim(),body:$('#editPostBody').value.trim(),tags:$('#editPostTags').value.split(',').map(value=>value.trim()).filter(Boolean).slice(0,6),image_url:imageUrls[0]||'',image_urls:imageUrls,image_display_mode:imageDisplayMode,link_button_label:linkButtonLabel,link_button_url:linkButtonUrl,youtube_url:youtubeUrl};
    if(!payload.title||!payload.body){toast(t('Add a title and details first.','أضف العنوان والتفاصيل أولًا.'));for(const url of newlyUploaded)await removeMediaUrl(url);saveButton.disabled=false;return}
    let updateRequest=sb.from('posts').update(payload).eq('id',post.id);
    if(!isMainAdminUser())updateRequest=updateRequest.eq('author_id',authUser.id);
    const {data:updated,error}=await updateRequest.select(postRealtimeFields).maybeSingle();
    if(error||!updated){toast(error?safeError(error,'update this post'):t('This post could not be updated.','تعذر تحديث المنشور.'));for(const url of newlyUploaded)await removeMediaUrl(url);saveButton.disabled=false;return}
    for(const oldUrl of existingImages)if(!imageUrls.includes(oldUrl))await removeMediaUrl(oldUrl);
    imageItems.forEach(revokePreview);
    closeModal();await handlePostRealtime({eventType:'UPDATE',new:updated,old:post});toast(t('Post updated.','تم تحديث المنشور.'));
  };
}

function postImages(p){
  const urls=Array.isArray(p?.image_urls)?p.image_urls.filter(Boolean):[];
  if(p?.image_url&&!urls.includes(p.image_url))urls.unshift(p.image_url);
  return [...new Set(urls)].slice(0,8);
}
function postImageGallery(p){
  const images=postImages(p);
  if(!images.length)return '';
  const visible=images.slice(0,5),remaining=Math.max(0,images.length-visible.length),mode=p.image_display_mode==='fill'?'fill':'fit';
  return `<div class="post-image-gallery count-${Math.min(images.length,5)} display-${mode}" data-post-image-count="${images.length}">${visible.map((url,index)=>`<button type="button" class="post-image-tile tile-${index+1}" data-post-gallery-id="${esc(p.id)}" data-post-gallery-index="${index}" aria-label="${t('Open image','فتح الصورة')} ${index+1}"><img src="${esc(url)}" alt="${esc(p.title||t('Post image','صورة المنشور'))}" loading="lazy" decoding="async" onerror="this.closest('.post-image-tile')?.remove()">${remaining&&index===visible.length-1?`<span class="post-image-more">+${remaining}</span>`:''}</button>`).join('')}</div>`;
}
function postRealtimeVersion(p){
  const value=JSON.stringify([
    p?.author_id||'',p?.user||'',p?.meta||'',p?.kind||'',p?.title||'',p?.body||'',
    Array.isArray(p?.tags)?p.tags:[],p?.image_url||'',Array.isArray(p?.image_urls)?p.image_urls:[],
    p?.image_display_mode||'',p?.link_button_label||'',p?.link_button_url||'',p?.youtube_url||'',
    p?.created_at||'',p?.post_type||'',!!p?.pinned,!!p?.is_live
  ]);
  let hash=2166136261;
  for(let i=0;i<value.length;i++){hash^=value.charCodeAt(i);hash=Math.imul(hash,16777619)}
  return (hash>>>0).toString(36);
}
postCard=function(p){
  const liked=state.liked.map(String).includes(String(p.id)),saved=state.saved.map(String).includes(String(p.id));
  const own=p.is_live&&same(p.author_id,authUser?.id);
  const mainAdmin=p.is_live&&isMainAdminUser();
  const canEditManagedPost=own||mainAdmin;
  const canDeleteManagedPost=p.is_live&&(own||mainAdmin||state.isAdmin||(p.circle_id&&canModerateCircle(p.circle_id)));
  const titleDirection=articleTextDirection(p.title||''),bodyDirection=articleTextDirection(p.body||'');
  const longBody=String(p.body||'').length>420||String(p.body||'').split(/\n/).length>6,expanded=expandedPostIds.has(String(p.id));
  const menu=canEditManagedPost
    ?`<button class="post-owner-menu" data-edit-post="${esc(p.id)}" aria-label="${t('Edit post','تعديل المنشور')}">•••</button>${canDeleteManagedPost?`<button class="danger" data-delete-post="${esc(p.id)}" aria-label="${t('Delete post','حذف المنشور')}">×</button>`:''}`
    :canDeleteManagedPost
      ?`<button class="danger" data-delete-post="${esc(p.id)}" aria-label="${t('Delete post','حذف المنشور')}">×</button>`
      :`<button class="post-report-menu" data-report-target="post" data-report-id="${esc(p.id)}" aria-label="${t('Report post','الإبلاغ عن المنشور')}">⚑</button>`;
  const hasLinkButton=!!(p.link_button_label&&p.link_button_url&&postButtonUrlValid(p.link_button_url));
  const linkButton=hasLinkButton?`<div class="post-link-button-wrap"><a class="post-link-button" href="${esc(p.link_button_url)}" target="_blank" rel="noopener noreferrer nofollow ugc"><span>${esc(p.link_button_label)}</span><b aria-hidden="true">↗</b></a></div>`:'';
  return `<article class="post" id="post-${esc(p.id)}" data-post="${esc(p.id)}" data-post-version="${postRealtimeVersion(p)}"><div class="post-top"><button class="author-link post-author" data-open-profile="${esc(p.author_id||'')}">${avatar(p)}<span class="post-person"><b>${esc(p.user)}</b><small>${esc(window.NEISI18N?.formatIdentityMeta(p.meta,state.lang)??p.meta)} · ${esc(p.time)}</small></span></button><div class="post-meta-actions"><span class="post-kind">${esc(window.NEISI18N?.formatPostTag(p.kind,state.lang)??p.kind)}</span><div class="post-menu">${menu}</div></div></div><h3 dir="auto">${esc(p.title)}</h3><p class="post-body ${longBody&&!expanded?'collapsed':''}" dir="auto">${esc(p.body)}</p>${longBody?`<button type="button" class="post-read-more" data-post-read-more="${esc(p.id)}" aria-expanded="${expanded}">${expanded?t('Show less','عرض أقل'):t('Read more','اقرأ المزيد')}</button>`:''}${postImageGallery(p)}${videoEmbedMarkup(p)}${linkButton}<div class="tag-row">${(p.tags||[]).map(tag=>`<button class="chip" data-topic="${esc(tag)}">#${esc(tag)}</button>`).join('')}</div><div class="post-actions"><button class="action ${liked?'active':''}" data-action="like" data-id="${esc(p.id)}">${icon('heart')}<span>${t('Helpful','مفيد')}</span><b>${p.likes}</b></button><button class="action" data-action="comments" data-id="${esc(p.id)}">${icon('chat')}<span>${t('Replies','الردود')}</span><b>${p.comments||0}</b></button><button class="action save ${saved?'active':''}" data-action="save" data-id="${esc(p.id)}">${icon('save')}<span>${saved?t('Saved','محفوظ'):t('Save','حفظ')}</span></button><button class="action" data-action="share" data-id="${esc(p.id)}">${icon('share')}<span>${t('Share','مشاركة')}</span></button></div></article>`
};

function homePostsForRealtimePatch(){
  const source=Array.isArray(state.posts)?state.posts:[];
  let posts=source.filter(p=>{
    try{return !p?.circle_id&&(!state.query||match(normalize(state.query),p?.title,p?.body,p?.tags,p?.user))}
    catch(_){return false}
  });
  if(state.filter==='Questions')posts=posts.filter(p=>p?.kind==='Question');
  if(state.filter==='Resources')posts=posts.filter(p=>p?.kind==='Resource');
  if(state.filter==='Latest')posts=[...posts].sort((a,b)=>new Date(b?.created_at||0)-new Date(a?.created_at||0));
  if(state.filter==='For you'){
    const follows=Array.isArray(state.follows)?state.follows:[];
    const memberships=Array.isArray(state.circleMembers)?state.circleMembers:[];
    const following=new Set(follows.filter(f=>same(f?.follower_id,authUser?.id)&&f?.status==='accepted').map(f=>String(f.following_id)));
    const joined=new Set(memberships.filter(m=>same(m?.user_id,authUser?.id)&&m?.status==='active').map(m=>String(m.circle_id)));
    const prioritized=post=>Number(
      same(post?.author_id,authUser?.id)||
      following.has(String(post?.author_id))||
      joined.has(String(post?.circle_id))
    );
    posts=[...posts].sort((a,b)=>
      prioritized(b)-prioritized(a)||
      new Date(b?.created_at||0)-new Date(a?.created_at||0)
    );
  }
  return posts;
}
function renderHomePostNode(post){
  let html='';
  try{
    html=postCard(post);
    if(window.NEISPublicPolls?.isPublicPollPost?.(post)&&window.NEISPublicPolls?.decoratePostCard){
      html=window.NEISPublicPolls.decoratePostCard(post,html);
    }
  }catch(error){
    console.error('[NEIS realtime post patch]',error,post);
    return null;
  }
  const template=document.createElement('template');
  template.innerHTML=String(html).trim();
  return template.content.firstElementChild;
}
function syncHomePostEngagement(node,post,engagement){
  if(!node||!post)return;
  const liked=engagement?engagement.liked.has(String(post.id)):state.liked.some(id=>same(id,post.id));
  const saved=engagement?engagement.saved.has(String(post.id)):state.saved.some(id=>same(id,post.id));
  const like=node.querySelector('[data-action="like"]');
  if(like){
    like.classList.toggle('active',liked);
    const count=like.querySelector('b');if(count)count.textContent=String(Number(post.likes||0));
  }
  const comments=node.querySelector('[data-action="comments"]');
  if(comments){
    const count=comments.querySelector('b');if(count)count.textContent=String(Number(post.comments||0));
  }
  const saveButton=node.querySelector('[data-action="save"]');
  if(saveButton){
    saveButton.classList.toggle('active',saved);
    const label=saveButton.querySelector('span');if(label)label.textContent=saved?t('Saved','محفوظ'):t('Save','حفظ');
  }
}
// NEIS_YOUTUBE_IFRAME_STAYS_MOUNTED_OFFSCREEN_V1
// Once a user has created an embedded player, keep that exact iframe mounted
// for the lifetime of this route. Cross-origin players do not expose reliable
// playback state, and viewport/focus/background changes are not permission to
// discard a player that may be buffering, paused, or playing.
function neisMediaPlayingOrVisible(post){
  if(!post?.isConnected)return false;
  const media=post.querySelectorAll?.('.post-youtube iframe, iframe[src*="youtube"], iframe[src*="drive.google.com"], video');
  if(!media?.length)return false;
  for(const element of media){
    if(element.tagName==='IFRAME'){
      const src=String(element.getAttribute?.('src')||element.src||'').trim();
      if(src&&!/^about:blank(?:#.*)?$/i.test(src))return true;
      continue;
    }
    if(element.tagName==='VIDEO'){
      const hasLoaded=Number(element.readyState||0)>0&&!!(element.currentSrc||element.src||element.querySelector?.('source'));
      if(hasLoaded||(!element.paused&&!element.ended))return true;
    }
  }
  return false;
}
function neisVisibleEmbeddedPlayer(){
  const root=document.querySelector('#view');
  return !!root&&Array.from(root.querySelectorAll('.post, .gallery-card, .article-card')).some(neisMediaPlayingOrVisible);
}
window.NEISMediaPlaybackGuard={isProtected:neisMediaPlayingOrVisible,isActive:neisVisibleEmbeddedPlayer};

function patchHomeRealtime(options={}){
  if(state.view!=='home')return false;
  const feed=document.querySelector('#view .feed');
  if(!feed)return false;
  const forceIds=new Set((options.forcePostIds||[]).map(String));
  const engagement={
    liked:new Set((state.liked||[]).map(String)),
    saved:new Set((state.saved||[]).map(String))
  };
  const posts=homePostsForRealtimePatch();
  const wanted=new Set(posts.map(p=>String(p.id)));
  const existing=new Map();
  Array.from(feed.children).forEach(node=>{
    if(node?.classList?.contains('post')&&node.dataset?.post)existing.set(String(node.dataset.post),node);
  });

  let changed=false;
  // Keep a loaded player post mounted when a refresh temporarily omits its
  // row (or the active filter no longer includes it). Removing the card also
  // destroys the cross-origin iframe and restarts the video from the beginning.
  for(const [id,node] of existing){
    if(!wanted.has(id)){
      if(neisMediaPlayingOrVisible(node)){
        node.classList.add('media-preserved-outside-filter');
        node.setAttribute('aria-hidden','true');
        node.setAttribute('inert','');
      }else{
        node.remove();existing.delete(id);changed=true;
      }
    }
  }

  posts.forEach((post,index)=>{
    const id=String(post.id),version=postRealtimeVersion(post);
    let node=existing.get(id)||null;
    if(node){
      node.classList.remove('media-preserved-outside-filter');
      node.removeAttribute('aria-hidden');
      node.removeAttribute('inert');
    }
    if(node&&(forceIds.has(id)||node.dataset.postVersion!==version)&&!neisMediaPlayingOrVisible(node)){
      const replacement=renderHomePostNode(post);
      if(replacement){
        node.replaceWith(replacement);
        node=replacement;
        existing.set(id,node);
        changed=true;
      }
    }else if(node){
      if(forceIds.has(id)&&neisMediaPlayingOrVisible(node))syncPostTextContent(node,post);
      syncHomePostEngagement(node,post,engagement);
    }

    if(!node){
      const fresh=renderHomePostNode(post);
      if(!fresh)return;
      let anchor=null;
      for(let j=index+1;j<posts.length;j++){
        anchor=existing.get(String(posts[j].id));
        if(anchor&&anchor.isConnected)break;
        anchor=null;
      }
      if(anchor)feed.insertBefore(fresh,anchor);else feed.appendChild(fresh);
      existing.set(id,fresh);
      node=fresh;
      changed=true;
    }
    if(node)syncHomePostEngagement(node,post,engagement);
  });

  if(!posts.length){
    const emptyTemplate=document.createElement('template');
    emptyTemplate.innerHTML=emptyState(t('No posts yet','لا توجد منشورات بعد'),t('Create the first meaningful post.','أنشئ أول منشور مفيد.'));
    const nextEmpty=emptyTemplate.content.firstElementChild;
    const currentEmpty=feed.querySelector(':scope > .empty');
    if(nextEmpty){
      if(currentEmpty)currentEmpty.replaceWith(nextEmpty);
      else feed.appendChild(nextEmpty);
      changed=true;
    }
  }else{
    feed.querySelectorAll(':scope > .empty').forEach(el=>{el.remove();changed=true});
  }

  // Keep the visible selection synchronized with application state.
  document.querySelectorAll('#view .dashboard .tabs [data-filter]').forEach(button=>{
    const active=button.dataset.filter===state.filter;
    button.classList.toggle('active',active);
    button.setAttribute('aria-pressed',String(active));
  });

  if(changed){
    try{bindV6(feed)}catch(error){console.error('[NEIS realtime feed bind]',error)}
    try{window.NEISPublicPolls?.bind?.()}catch(error){console.error('[NEIS realtime poll bind]',error)}
  }
  updateBadges();
  return true;
}
window.NEISPatchHomeRealtime=patchHomeRealtime;

function circlePostsForRealtimePatch(){
  if(state.view!=='circle-detail'||state.circleTab!=='home'||!state.activeCircleId)return [];
  const query=normalize(state.circleQuery||'');
  return (Array.isArray(state.posts)?state.posts:[]).filter(post=>
    same(post?.circle_id,state.activeCircleId)&&
    (!query||match(query,post?.title,post?.body,post?.tags,post?.user))
  );
}
function renderCirclePostNode(post){
  let html='';
  try{html=circlePostCard(post)}
  catch(error){console.error('[NEIS realtime Circle post patch]',error,post);return null}
  const template=document.createElement('template');
  template.innerHTML=String(html).trim();
  return template.content.firstElementChild;
}
function patchCircleHomeRealtime(options={}){
  if(state.view!=='circle-detail'||state.circleTab!=='home')return false;
  const feed=document.querySelector('#view .circle-home-feed');
  if(!feed)return false;
  const forceIds=new Set((options.forcePostIds||[]).map(String));
  const engagement={
    liked:new Set((state.liked||[]).map(String)),
    saved:new Set((state.saved||[]).map(String))
  };
  const posts=circlePostsForRealtimePatch();
  const wanted=new Set(posts.map(post=>String(post.id)));
  const existing=new Map();
  Array.from(feed.children).forEach(node=>{
    if(node?.classList?.contains('post')&&node.dataset?.post)existing.set(String(node.dataset.post),node);
  });

  let changed=false;
  // Keep a loaded player post mounted when a refresh temporarily omits its
  // row (or the active filter no longer includes it). Removing the card also
  // destroys the cross-origin iframe and restarts the video from the beginning.
  for(const [id,node] of existing){
    if(!wanted.has(id)&&!neisMediaPlayingOrVisible(node)){
      node.remove();existing.delete(id);changed=true;
    }
  }

  posts.forEach((post,index)=>{
    const id=String(post.id),version=postRealtimeVersion(post);
    let node=existing.get(id)||null;
    if(node&&(forceIds.has(id)||node.dataset.postVersion!==version)&&!neisMediaPlayingOrVisible(node)){
      const replacement=renderCirclePostNode(post);
      if(replacement){
        node.replaceWith(replacement);
        node=replacement;
        existing.set(id,node);
        changed=true;
      }
    }else if(node){
      syncHomePostEngagement(node,post,engagement);
    }

    if(!node){
      const fresh=renderCirclePostNode(post);
      if(!fresh)return;
      let anchor=null;
      for(let j=index+1;j<posts.length;j++){
        anchor=existing.get(String(posts[j].id));
        if(anchor&&anchor.isConnected)break;
        anchor=null;
      }
      if(anchor)feed.insertBefore(fresh,anchor);else feed.appendChild(fresh);
      existing.set(id,fresh);
      node=fresh;
      changed=true;
    }
    if(node)syncHomePostEngagement(node,post,engagement);
  });

  if(!posts.length){
    const retainedMedia=Array.from(existing.values()).some(neisMediaPlayingOrVisible);
    if(!feed.querySelector('.empty')&&!retainedMedia){
      feed.innerHTML=emptyState(t('No Circle posts yet','لا توجد منشورات بعد'),state.circleQuery?t('No posts match your search.','لا توجد منشورات مطابقة للبحث.'):t('Start the first discussion.','ابدأ أول نقاش.'));
      changed=true;
    }
  }else{
    feed.querySelectorAll(':scope > .empty').forEach(el=>{el.remove();changed=true});
  }

  if(changed){
    try{bindV6(feed)}catch(error){console.error('[NEIS realtime Circle feed bind]',error)}
  }
  updateBadges();
  return true;
}
window.NEISPatchCircleHomeRealtime=patchCircleHomeRealtime;

discover=function(){
  let people=state.members.filter(p=>!same(p.id,authUser.id)),q=normalize(state.query);
  if(q)people=people.filter(p=>match(q,p.full_name,p.username,p.grade,p.branch,p.interests,p.bio));
  if(state.discoverGrade!=='all')people=people.filter(p=>p.grade===state.discoverGrade);
  if(state.discoverBranch!=='all')people=people.filter(p=>p.branch===state.discoverBranch);
  if(state.discoverFilter==='Same branch')people=people.filter(p=>p.branch===state.profile.branch);
  if(state.discoverFilter==='Programming')people=people.filter(p=>normalize(p.interests).includes('programming'));
  const grades=['Grade 10','Grade 11','Grade 12','Graduate'],branches=window.NEIS_BRANCHES||[...new Set(state.members.map(p=>p.branch).filter(Boolean))];
  const gradeOptions=grades.map(grade=>`<option value="${esc(grade)}" ${state.discoverGrade===grade?'selected':''}>${esc(window.NEISI18N?.formatGrade(grade,state.lang)??grade)}</option>`).join('');
  const branchOptions=branches.map(branch=>`<option value="${esc(branch)}" ${state.discoverBranch===branch?'selected':''}>${esc(window.NEISI18N?.formatBranch(branch,state.lang)??branch)}</option>`).join('');
  return `${pageTitle(t('Discover people','اكتشف الطلاب'),t('Find students by grade, branch, interests, or name.','ابحث عن الطلاب حسب الصف أو الفرع أو الاهتمامات أو الاسم.'))}<section class="discover-filter-panel" aria-label="${t('Student filters','فلاتر الطلاب')}"><label class="field"><span>${t('Grade','الصف')}</span><select id="discoverGradeFilter"><option value="all">${t('All grades','كل الصفوف')}</option>${gradeOptions}</select></label><label class="field"><span>${t('Branch','الفرع')}</span><select id="discoverBranchFilter"><option value="all">${t('All branches','كل الفروع')}</option>${branchOptions}</select></label><button class="secondary discover-filter-reset" data-reset-discover type="button">${t('Reset filters','إعادة الضبط')}</button></section><div class="tabs discover-shortcuts">${[['Recommended','الكل'],['Same branch','نفس فرعي'],['Programming','البرمجة']].map(([v,a])=>`<button class="${state.discoverFilter===v?'active':''}" data-discover-filter="${v}">${t(v,a)}</button>`).join('')}</div><p class="discover-result-count">${people.length} ${t(people.length===1?'student':'students','طالب')}</p><div class="grid-3 discover-connections-grid" style="margin-top:18px">${people.length?people.map(personCard).join(''):blank(t('No students found','لا يوجد طلاب'),t('Try another grade, branch, or search term.','جرّب صفًا أو فرعًا أو عبارة بحث أخرى.'))}</div>`
};
function personCard(p){
  const meta=`<span class="post-kind ${String(p.grade||'').toLowerCase()==='graduate'?'graduate-badge':''}">${esc(window.NEISI18N?.formatGrade(p.grade||'Student',state.lang)??p.grade??'Student')}</span><span class="branch-tag">${esc(window.NEISI18N?.formatBranch(p.branch||'NEIS',state.lang)??p.branch??'NEIS')}</span>`;
  return `<article class="module-card profile-card student-card" data-open-profile="${p.id}" tabindex="0"><div class="person-card-head">${profileAvatar(p,true)}<div class="person-card-copy"><h3>${esc(p.full_name||'Student')}</h3><p class="person-handle">${window.NEISI18N?.usernameMarkup(p.username||'student')||('<bdi dir=\"ltr\">@'+esc(p.username||'student')+'</bdi>')}</p><div class="person-tags person-tags-mobile" style="display:none">${meta}</div></div></div><div class="person-tags person-tags-desktop">${meta}</div><p class="person-interests">${esc((p.interests||[]).join(' · ')||p.bio||t('Learning and community','التعلم والمجتمع'))}</p><div class="profile-actions"><button class="secondary" data-v6-follow="${p.id}">${isFollowing(p.id)?t('Following ✓','تتم المتابعة ✓'):t('Follow','متابعة')}</button><button class="primary" data-message-user="${p.id}" aria-label="${t('Message','مراسلة')}" title="${t('Message','مراسلة')}"><span class="profile-message-icon hidden" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 8.4 8.4 0 0 1-4-.99L3 21l1.99-5.5A8.4 8.4 0 0 1 4 11.5 8.5 8.5 0 1 1 21 11.5Z"/></svg></span><span class="profile-message-label">${t('Message','مراسلة')}</span></button></div></article>`;
}

const profileStatsRequests=new Map();
async function refreshProfileStats(profileId,{force=false}={}){
  const id=String(profileId||'');
  if(!id||!sb)return null;
  if(!force&&state.profileStats?.[id])return state.profileStats[id];
  if(profileStatsRequests.has(id))return profileStatsRequests.get(id);
  const request=(async()=>{
    const [followersRes,followingRes,postsRes,articlesRes]=await Promise.all([
      sb.from('follows').select('*',{count:'exact',head:true}).eq('following_id',id).eq('status','accepted'),
      sb.from('follows').select('*',{count:'exact',head:true}).eq('follower_id',id).eq('status','accepted'),
      sb.from('posts').select('*',{count:'exact',head:true}).eq('author_id',id).is('circle_id',null),
      sb.from('articles').select('*',{count:'exact',head:true}).eq('author_id',id).eq('status','published')
    ]);
    const error=followersRes.error||followingRes.error||postsRes.error||articlesRes.error;
    if(error){console.warn('[NEIS profile stats]',error);return null}
    const stats={
      followers:Number(followersRes.count||0),
      following:Number(followingRes.count||0),
      posts:Number(postsRes.count||0),
      articles:Number(articlesRes.count||0),
      circles:profileCircleRows(id).length,
      loadedAt:Date.now()
    };
    state.profileStats={...(state.profileStats||{}),[id]:stats};
    if(state.view==='profile-detail'&&same(state.activeProfileId,id))render();
    return stats;
  })().finally(()=>profileStatsRequests.delete(id));
  profileStatsRequests.set(id,request);
  return request;
}
function canViewerSeePrivateCircle(circle,profileId){
  const viewerId=authUser?.id;
  if(!viewerId)return false;
  if(same(profileId,viewerId)||same(circleOwnerId(circle),viewerId))return true;
  return (Array.isArray(state.circleMembers)?state.circleMembers:[]).some(member=>
    same(member?.circle_id,circle?.id)&&same(member?.user_id,viewerId)&&['active','muted'].includes(member?.status)
  );
}
function profileCircleRows(profileId){
  const viewerId=String(authUser?.id||'');
  const cached=state.profileCircles?.[String(profileId)]||null;
  const source=cached&&same(cached.viewerId,viewerId)&&Array.isArray(cached.rows)?cached.rows:null;
  const seen=new Set(),rows=[];
  const add=circle=>{
    if(!circle||seen.has(String(circle.id)))return;
    if(String(circle.privacy||'public').toLowerCase()==='private'&&!canViewerSeePrivateCircle(circle,profileId))return;
    seen.add(String(circle.id));rows.push(circle);
  };
  if(source){
    source.forEach(add);
  }else{
    const memberships=(Array.isArray(state.circleMembers)?state.circleMembers:[])
      .filter(item=>same(item.user_id,profileId)&&['active','muted'].includes(item.status))
      .sort((a,b)=>new Date(b.joined_at||0)-new Date(a.joined_at||0));
    memberships.forEach(member=>add(byId(state.circleRows,member.circle_id)));
    (Array.isArray(state.circleRows)?state.circleRows:[]).forEach(circle=>{
      if(same(circleOwnerId(circle),profileId))add(circle);
    });
  }
  return same(profileId,authUser?.id)?sortCirclesWithViewerPins(rows):rows;
}
const profileCircleRequests=new Map();
async function ensureProfileCircles(profileId){
  const id=String(profileId||''),viewerId=String(authUser?.id||'');
  if(!id||!viewerId||!sb)return [];
  const cached=state.profileCircles?.[id];
  if(cached&&same(cached.viewerId,viewerId)){
    if(Array.isArray(cached.rows))return cached.rows;
    if(cached.error&&Date.now()-cached.loadedAt<15000)return profileCircleRows(id);
  }
  const key=viewerId+'|'+id;
  if(profileCircleRequests.has(key))return profileCircleRequests.get(key);
  const request=(async()=>{
    try{
      const {data,error}=await sb.rpc('profile_visible_circles',{target_profile_id:id});
      if(error)throw error;
      const rows=(Array.isArray(data)?data:[]).map(circle=>({...circle}));
      state.profileCircles={...(state.profileCircles||{}),[id]:{viewerId,rows,loadedAt:Date.now()}};
      if(state.view==='profile-detail'&&same(state.activeProfileId,id))render();
      return rows;
    }catch(error){
      console.error('[NEIS profile visible Circles]',error);
      state.profileCircles={...(state.profileCircles||{}),[id]:{viewerId,rows:null,error:true,loadedAt:Date.now()}};
      return profileCircleRows(id);
    }
  })().finally(()=>profileCircleRequests.delete(key));
  profileCircleRequests.set(key,request);
  return request;
}
const profileArticlesRequests=new Map();
async function ensureProfileArticles(profileId){
  const id=String(profileId||'');
  if(!id||!sb)return [];
  if(Object.prototype.hasOwnProperty.call(state.profileArticles||{},id))return state.profileArticles[id];
  if(profileArticlesRequests.has(id))return profileArticlesRequests.get(id);
  const request=(async()=>{
    const {data,error}=await sb.from('articles')
      .select('id,author_id,title_en,title_ar,excerpt_en,excerpt_ar,cover_url,category,published_at,created_at,status')
      .eq('author_id',id).eq('status','published')
      .order('published_at',{ascending:false,nullsFirst:false})
      .order('created_at',{ascending:false}).limit(60);
    state.profileArticles={...(state.profileArticles||{}),[id]:error?[]:(data||[])};
    if(error)console.warn('[NEIS profile articles]',error);
    if(state.view==='profile-detail'&&same(state.activeProfileId,id)&&state.profileTab==='articles')render();
    return state.profileArticles[id];
  })().finally(()=>profileArticlesRequests.delete(id));
  profileArticlesRequests.set(id,request);
  return request;
}
function profileArticleCard(article){
  const ar=state.lang==='ar';
  const title=(ar?article.title_ar:article.title_en)||article.title_en||article.title_ar||t('Article','مقال');
  const excerpt=(ar?article.excerpt_ar:article.excerpt_en)||article.excerpt_en||article.excerpt_ar||'';
  const date=article.published_at||article.created_at;
  const href='#/articles/'+encodeURIComponent(String(article.id));
  const cover=article.cover_url
    ?'<img class="profile-article-cover" src="'+esc(article.cover_url)+'" alt="" loading="lazy" decoding="async">'
    :'<div class="profile-article-cover profile-article-cover-placeholder" aria-hidden="true">✦</div>';
  return '<a class="profile-article-card" href="'+esc(href)+'" data-read-article="'+esc(article.id)+'" aria-label="'+esc(t('Read article','قراءة المقال')+': '+title)+'">'+cover+
    '<div class="profile-article-copy"><div class="profile-article-meta"><span class="profile-article-category">'+esc(article.category||t('Article','مقال'))+
    '</span><time datetime="'+esc(date||'')+'">'+esc(date?formatDate(date):'')+'</time></div><h3 dir="auto">'+esc(title)+'</h3>'+
    (excerpt?'<p dir="auto">'+esc(excerpt)+'</p>':'')+
    '<span class="profile-article-read">'+t('Read article','قراءة المقال')+' ↗</span></div></a>';
}
function ensureProfileStats(profileId){
  const id=String(profileId||'');
  if(!id||state.profileStats?.[id]||profileStatsRequests.has(id))return;
  Promise.resolve().then(()=>refreshProfileStats(id)).catch(()=>{});
}

function profileView(){
  const p=profileData(state.activeProfileId);
  const profileId=String(p.id||'');
  const own=same(p.id,authUser.id);
  const posts=state.posts.filter(item=>same(item.author_id,p.id)&&!item.circle_id);
  const circles=profileCircleRows(p.id);
  void ensureProfileCircles(p.id);
  const interests=Array.isArray(p.interests)?p.interests:String(p.interests||'').split(/[·,]/).map(x=>x.trim()).filter(Boolean);
  const activeTab=['posts','articles','circles'].includes(state.profileTab)?state.profileTab:'posts';
  state.profileTab=activeTab;
  ensureProfileStats(p.id);
  if(activeTab==='articles')void ensureProfileArticles(p.id);
  const stats=state.profileStats?.[profileId]||null;
  const articles=state.profileArticles?.[profileId];
  const followers=stats?stats.followers:'…';
  const following=stats?stats.following:'…';
  const postCount=stats?stats.posts:posts.length;
  const articleCount=stats?stats.articles:'…';
  const circleCount=circles.length;
  const username=window.NEISI18N?.usernameMarkup(p.username||'student')||('<bdi dir="ltr">@'+esc(p.username||'student')+'</bdi>');
  const grade=window.NEISI18N?.formatGrade(p.grade||'',state.lang)??p.grade??'';
  const branch=window.NEISI18N?.formatBranch(p.branch||'',state.lang)??p.branch??'';
  const meta=[grade,branch].filter(Boolean).map(esc).join(' · ');
  const adminBadge=p.role==='admin'?'<span class="badge-admin profile-role-badge">ADMIN</span>':'';
  const builderBadge=hasCommunityBuilder(p.id)?'<span class="badge-community">✦ '+t('Community Builder','باني المجتمع')+'</span>':'';
  const actionButtons=own
    ?'<button class="primary" data-action="profile">'+t('Edit profile','تعديل الملف')+'</button>'
    :'<button class="secondary" data-v6-follow="'+esc(p.id)+'">'+(isFollowing(p.id)?t('Unfollow','إلغاء المتابعة'):t('Follow','متابعة'))+'</button>'+
     '<button class="primary" data-message-user="'+esc(p.id)+'">'+t('Message','مراسلة')+'</button>'+
     '<button class="secondary" data-report-target="profile" data-report-id="'+esc(p.id)+'">'+t('Report','إبلاغ')+'</button>';
  const interestMarkup=interests.length
    ?'<div class="profile-interest-block"><small>'+t('Interests','الاهتمامات')+'</small><div class="tag-row">'+interests.map(x=>'<span>'+esc(x)+'</span>').join('')+'</div></div>'
    :'';
  const statsMarkup=[
    ['followers',followers,t('Followers','المتابعون')],
    ['following',following,t('Following','يتابع')],
    ['posts',postCount,t('Posts','المنشورات')],
    ['articles',articleCount,t('Articles','المقالات')],
    ['circles',circleCount,t('Circles','المجتمعات')]
  ].map(item=>{
    const active=item[0]===activeTab?' active':'';
    const action=item[0]==='followers'||item[0]==='following'
      ?' data-profile-stat="'+item[0]+'" data-profile-id="'+esc(p.id)+'"'
      :' data-profile-tab="'+item[0]+'"';
    return '<button type="button" class="'+active+'"'+action+'><b>'+item[1]+'</b><span>'+item[2]+'</span></button>';
  }).join('');
  const tabs=['posts','articles','circles'].map(key=>{
    const title=key==='posts'?t('Posts','المنشورات'):key==='articles'?t('Articles','المقالات'):t('Circles','المجتمعات');
    const count=key==='posts'?postCount:key==='articles'?articleCount:circleCount;
    return '<button type="button" data-profile-tab="'+key+'" class="'+(activeTab===key?'active':'')+'">'+title+' <b>'+count+'</b></button>';
  }).join('');
  let activity='';
  if(activeTab==='posts'){
    activity='<div class="feed standalone-post-feed profile-post-feed">'+
      (posts.length?posts.map(postCard).join(''):emptyState(t('No posts yet','لا توجد منشورات بعد'),t('Public posts from this student will appear here.','ستظهر هنا المنشورات العامة لهذا الطالب.')))+
      '</div>';
  }else if(activeTab==='articles'){
    if(!Array.isArray(articles)){
      activity='<div class="profile-activity-loading">'+t('Loading articles…','جارٍ تحميل المقالات…')+'</div>';
    }else{
      activity='<div class="profile-articles-grid">'+
        (articles.length?articles.map(profileArticleCard).join(''):emptyState(t('No published articles yet','لا توجد مقالات منشورة بعد'),t('Articles written by this student will appear here.','ستظهر هنا المقالات التي كتبها هذا الطالب.')))+
        '</div>';
    }
  }else{
    activity='<div class="grid-3 circle-discovery-grid profile-circles-grid">'+
      (circles.length?circles.map(circleCard).join(''):emptyState(t('No visible Circles yet','لا توجد مجتمعات ظاهرة بعد'),t('Public and accessible Circles will appear here.','ستظهر هنا المجتمعات العامة والمتاحة لهذا الحساب.')))+
      '</div>';
  }
  return '<section class="profile-showcase profile-hero luxury-profile-hero">'+
    '<div class="profile-showcase-avatar">'+profileAvatar(p,true).replace('large','large xl')+'</div>'+
    '<div class="profile-showcase-main"><div class="profile-showcase-title"><h1>'+esc(p.full_name||'Student')+'</h1>'+adminBadge+builderBadge+'</div>'+
    '<div class="profile-showcase-handle">'+username+'</div>'+
    (meta?'<div class="profile-showcase-meta">'+meta+'</div>':'')+
    '<p class="profile-bio profile-showcase-bio" dir="auto">'+esc(p.bio||t('No bio yet.','لا توجد نبذة بعد.'))+'</p>'+
    '<div class="profile-stats profile-showcase-stats">'+statsMarkup+'</div>'+
    interestMarkup+'</div><div class="profile-hero-actions profile-showcase-actions">'+actionButtons+'</div></section>'+
    '<section class="profile-activity-showcase"><nav class="profile-activity-tabs" aria-label="'+t('Profile activity','نشاط الملف الشخصي')+'">'+tabs+'</nav>'+
    activity+'</section>';
}
async function openProfileConnections(profileId,kind){
  const id=String(profileId||'');
  if(!id||!sb)return;
  const heading=kind==='followers'?t('Followers','المتابعون'):t('Following','يتابع');
  openModal('<div class="modal-head"><div><h2>'+heading+'</h2></div><button class="close" data-close>×</button></div><div class="profile-connections-modal"><div class="loading-card"></div></div>');
  const root=document.querySelector('.profile-connections-modal');
  if(!root)return;
  try{
    const field=kind==='followers'?'following_id':'follower_id';
    const {data,error}=await sb.from('follows').select('follower_id,following_id,created_at')
      .eq('status','accepted').eq(field,id).order('created_at',{ascending:false}).limit(100);
    if(error)throw error;
    const ids=(data||[]).map(row=>kind==='followers'?row.follower_id:row.following_id).filter(Boolean);
    if(!ids.length){
      root.innerHTML=emptyState(t('No connections yet','لا توجد علاقات بعد'),t('This list will appear as people connect.','ستظهر القائمة مع تكوّن العلاقات.'));
      return;
    }
    const result=await sb.from('profiles').select('id,full_name,username,avatar_url,grade,branch').in('id',ids);
    if(result.error)throw result.error;
    const byUser=new Map((result.data||[]).map(row=>[String(row.id),row]));
    const people=ids.map(userId=>byUser.get(String(userId))).filter(Boolean);
    root.innerHTML=people.map(person=>
      '<button type="button" class="profile-connection-row" data-open-profile="'+esc(person.id)+'">'+
      profileAvatar(person)+'<span><b>'+esc(person.full_name||'Student')+'</b><small>'+
      (window.NEISI18N?.usernameMarkup(person.username||'student')||('@'+esc(person.username||'student')))+'</small></span></button>'
    ).join('');
  }catch(error){
    console.warn('[NEIS profile connections]',error);
    root.innerHTML=emptyState(t('Could not load connections','تعذر تحميل العلاقات'),t('Check your connection and try again.','تحقق من الاتصال وحاول مرة أخرى.'));
  }
}
if(!window.__neisProfileActivityBound){
  window.__neisProfileActivityBound=true;
  document.addEventListener('click',event=>{
    const tab=event.target.closest?.('[data-profile-tab]');
    if(tab){
      event.preventDefault();event.stopPropagation();
      const value=tab.dataset.profileTab;
      if(!['posts','articles','circles'].includes(value))return;
      state.profileTab=value;
      if(value==='articles')void ensureProfileArticles(state.activeProfileId);
      render();
      return;
    }
    const stat=event.target.closest?.('[data-profile-stat]');
    if(stat){
      event.preventDefault();event.stopPropagation();
      void openProfileConnections(stat.dataset.profileId,stat.dataset.profileStat);
    }
  },true);
}
function connectionsView(){
  const uid=authUser.id,tabs=[['following',t('Following','أتابعهم')],['followers',t('Followers','المتابعون')],['mutuals',t('Mutuals','متبادلون')],['requests',t('Requests','الطلبات')],['suggested',t('Suggested','مقترحون')]];
  const followingIds=state.follows.filter(f=>same(f.follower_id,uid)&&f.status==='accepted').map(f=>f.following_id),followerIds=state.follows.filter(f=>same(f.following_id,uid)&&f.status==='accepted').map(f=>f.follower_id),pendingIds=state.follows.filter(f=>same(f.following_id,uid)&&f.status==='pending').map(f=>f.follower_id);
  let ids=state.connectionTab==='following'?followingIds:state.connectionTab==='followers'?followerIds:state.connectionTab==='mutuals'?followingIds.filter(id=>followerIds.some(x=>same(x,id))):state.connectionTab==='requests'?pendingIds:state.members.filter(p=>!same(p.id,uid)&&!followingIds.some(id=>same(id,p.id))).map(p=>p.id);
  const people=ids.map(profileData);
  return `${pageTitle(t('Connections','العلاقات'),t('Everyone you follow, everyone following you, and useful suggestions.','كل من تتابعهم ومن يتابعونك واقتراحات مفيدة.'))}<div class="tabs connections-tabs">${tabs.map(([v,l])=>`<button class="${state.connectionTab===v?'active':''}" data-connection-tab="${v}">${l} <b>${v==='following'?followingIds.length:v==='followers'?followerIds.length:v==='requests'?pendingIds.length:''}</b></button>`).join('')}</div><div class="grid-3" style="margin-top:18px">${people.length?people.map(p=>state.connectionTab==='requests'?requestCard(p):personCard(p)).join(''):emptyState(t('Nobody here yet','لا يوجد أحد هنا بعد'),state.connectionTab==='following'?t('Discover students and follow the people you want to keep up with.','اكتشف الطلاب وتابع من تريد رؤية نشاطهم.'):t('This list will update automatically.','ستتحدث هذه القائمة تلقائيًا.'))}</div>`
}
function requestCard(p){return `<article class="module-card profile-card" data-open-profile="${p.id}" tabindex="0"><div class="identity-line">${profileAvatar(p,true)}<div><h3>${esc(p.full_name||'Student')}</h3><p>${window.NEISI18N?.usernameMarkup(p.username||'student')||('<bdi dir=\"ltr\">@'+esc(p.username||'student')+'</bdi>')}</p></div></div><p>${esc(window.NEISI18N?.formatGrade(p.grade||'',state.lang)??p.grade??'')} · ${esc(window.NEISI18N?.formatBranch(p.branch||'',state.lang)??p.branch??'')}</p><div class="profile-actions"><button class="primary" data-follow-request="accept" data-user="${p.id}">${t('Accept','قبول')}</button><button class="secondary danger" data-follow-request="reject" data-user="${p.id}">${t('Reject','رفض')}</button></div></article>`}



let dmKeyboardViewportBound=false,dmKeyboardLastHeight=0,mobileKeyboardUiBound=false;
function bindMobileKeyboardNavigation(){
  if(mobileKeyboardUiBound)return;
  mobileKeyboardUiBound=true;
  const root=document.documentElement,vv=window.visualViewport;
  let baselineHeight=Math.max(window.innerHeight||0,vv?.height||0);
  const isEditable=element=>!!element&&element.matches?.('textarea,input:not([type="button"]):not([type="submit"]):not([type="checkbox"]),select,[contenteditable="true"]');
  const isMobile=()=>window.matchMedia('(max-width:760px)').matches||window.matchMedia('(hover:none) and (pointer:coarse)').matches||root.classList.contains('neis-native-app');
  const sync=()=>{
    if(!isMobile()){root.classList.remove('mobile-keyboard-open');baselineHeight=Math.max(window.innerHeight||0,vv?.height||0);return}
    const focused=isEditable(document.activeElement),viewportHeight=vv?.height||window.innerHeight||0;
    const threshold=Math.max(110,baselineHeight*.15),reduced=baselineHeight-viewportHeight>threshold;
    root.classList.toggle('mobile-keyboard-open',!!(focused&&(vv?reduced:true)));
    if(!focused||!reduced)baselineHeight=Math.max(viewportHeight,window.innerHeight||0);
  };
  vv?.addEventListener('resize',sync,{passive:true});
  window.addEventListener('resize',sync,{passive:true});
  document.addEventListener('focusin',()=>requestAnimationFrame(sync),true);
  document.addEventListener('focusout',()=>setTimeout(sync,80),true);
  sync();
}
function keepChatComposerFocused(input){
  if(!input?.isConnected)return;
  try{input.focus({preventScroll:true});input.setSelectionRange(input.value.length,input.value.length)}
  catch(_){try{input.focus()}catch(__){}}
}
function bindChatSendFocus(form){
  const button=form?.querySelector('[data-chat-send]');
  if(!button||button.dataset.focusProtectionBound==='1')return;
  button.dataset.focusProtectionBound='1';
  ['pointerdown','mousedown'].forEach(type=>button.addEventListener(type,event=>event.preventDefault(),{passive:false}));
}
function scrollActiveDmToBottom(options={}){
  const flow=document.querySelector('#chatFlow');
  if(!flow)return;
  const run=()=>{flow.scrollTop=flow.scrollHeight};
  if(options.immediate)run();
  requestAnimationFrame(()=>{run();setTimeout(run,70);setTimeout(run,180)});
}
function bindDmKeyboardBottom(){
  if(dmKeyboardViewportBound)return;
  dmKeyboardViewportBound=true;
  const vv=window.visualViewport;
  if(vv){
    dmKeyboardLastHeight=vv.height;
    vv.addEventListener('resize',()=>{
      const input=document.querySelector('#liveChatInput'),circleInput=document.querySelector('#circleChatInput');
      const dmFocused=document.activeElement===input,circleFocused=document.activeElement===circleInput;
      if(!dmFocused&&!circleFocused){dmKeyboardLastHeight=vv.height;return}
      const opening=vv.height<dmKeyboardLastHeight-20;
      dmKeyboardLastHeight=vv.height;
      if(dmFocused&&(opening||document.querySelector('.messages.mobile-thread-open')))scrollActiveDmToBottom();
      if(circleFocused&&(opening||document.querySelector('.dm-like-circle-chat')))scrollActiveCircleChatToBottom();
    },{passive:true});
    vv.addEventListener('scroll',()=>{}, {passive:true});
  }else{
    window.addEventListener('resize',()=>{
      const input=document.querySelector('#liveChatInput'),circleInput=document.querySelector('#circleChatInput');
      if(document.activeElement===input)scrollActiveDmToBottom();
      if(document.activeElement===circleInput)scrollActiveCircleChatToBottom();
    },{passive:true});
  }
}


function activeDmReply(){
  const reply=state.dmReplyTo;
  if(!reply||!same(reply.conversationId,state.activeConversationId))return null;
  return state.liveMessages.find(m=>same(m.id,reply.messageId))||null;
}
function setDmReplyTarget(messageId){
  const message=state.liveMessages.find(m=>same(m.id,messageId));
  if(!message)return;
  state.dmReplyTo={conversationId:message.conversation_id,messageId:message.id};
  const existing=document.querySelector('[data-dm-reply-preview]');
  const markup=dmReplyComposer(message.conversation_id);
  if(existing)existing.outerHTML=markup;
  else document.querySelector('#liveChatForm')?.insertAdjacentHTML('beforebegin',markup);
  const cancel=document.querySelector('[data-cancel-dm-reply]');
  if(cancel)cancel.onclick=event=>{event?.preventDefault?.();event?.stopPropagation?.();clearDmReplyTarget()};
  scrollActiveDmToBottom();
}
function clearDmReplyTarget(){
  state.dmReplyTo=null;
  document.querySelector('[data-dm-reply-preview]')?.remove();
}
window.cancelDmReply=clearDmReplyTarget;
function dmReplyComposer(conversationId){
  const reply=state.dmReplyTo&&same(state.dmReplyTo.conversationId,conversationId)
    ?state.liveMessages.find(m=>same(m.id,state.dmReplyTo.messageId)):null;
  if(!reply)return '';
  const sender=profileData(reply.sender_id);
  return `<div class="dm-reply-preview" data-dm-reply-preview><div><b>${esc(sender?.full_name||t('Student','طالب'))}</b><span dir="auto">${esc(reply.body||t('Message','رسالة'))}</span></div><button type="button" data-cancel-dm-reply aria-label="${t('Cancel reply','إلغاء الرد')}" onpointerdown="event.preventDefault();event.stopPropagation();window.cancelDmReply?.();return false" onclick="event.preventDefault();event.stopPropagation();window.cancelDmReply?.();return false">×</button></div>`;
}
window.startDmReply=setDmReplyTarget;

function installDmSwipeReply(){
  if(window.__neisDmSwipeReplyV85)return;
  window.__neisDmSwipeReplyV85=true;
  let active=null,startX=0,startY=0,triggered=false,pointerId=null;
  const mobile=()=>window.matchMedia('(max-width:760px)').matches;
  const reset=()=>{
    if(active)active.classList.remove('swipe-reply-active','swipe-reply-ready');
    active=null;triggered=false;pointerId=null;
  };
  document.addEventListener('pointerdown',event=>{
    if(!mobile()||event.pointerType==='mouse')return;
    const row=event.target?.closest?.('#chatFlow > .chat-message, #circleChatFlow > .chat-message');
    if(!row)return;
    active=row;startX=event.clientX;startY=event.clientY;triggered=false;pointerId=event.pointerId;
    row.classList.add('swipe-reply-active');
  },{passive:true});
  document.addEventListener('pointermove',event=>{
    if(!active||pointerId!==event.pointerId||triggered)return;
    const dx=event.clientX-startX,dy=event.clientY-startY;
    if(Math.abs(dy)>36&&Math.abs(dy)>Math.abs(dx)){reset();return}
    const clamped=Math.max(0,Math.min(72,dx));
    active.style.setProperty('--swipe-reply-x',clamped+'px');
    active.classList.toggle('swipe-reply-ready',dx>=52&&Math.abs(dy)<34);
    if(dx>=64&&Math.abs(dy)<34){
      triggered=true;
      const id=active.dataset.messageId;
      active.classList.add('swipe-reply-ready');
      if(navigator.vibrate)navigator.vibrate(12);
      setTimeout(()=>{
        if(id){if(active?.closest?.('#circleChatFlow'))window.startCircleReply?.(id);else window.startDmReply?.(id)}
        if(active)active.style.removeProperty('--swipe-reply-x');
        reset();
      },70);
    }
  },{passive:true});
  const finish=event=>{
    if(!active)return;
    if(!triggered){
      active.style.removeProperty('--swipe-reply-x');
      reset();
    }
  };
  document.addEventListener('pointerup',finish,{passive:true});
  document.addEventListener('pointercancel',finish,{passive:true});
}
installDmSwipeReply();


const DM_DRAFTS_KEY='neis-dm-drafts-v1';
function loadDmDrafts(){
  try{return JSON.parse(sessionStorage.getItem(DM_DRAFTS_KEY)||'{}')||{}}catch(_){return {}}
}
function saveDmDrafts(){
  try{sessionStorage.setItem(DM_DRAFTS_KEY,JSON.stringify(state.dmDrafts||{}))}catch(_){}
}
function getDmDraft(id){
  if(!state.dmDrafts||typeof state.dmDrafts!=='object')state.dmDrafts=loadDmDrafts();
  return String(state.dmDrafts?.[String(id)]||'');
}
function setDmDraft(id,value){
  if(!id)return;
  if(!state.dmDrafts||typeof state.dmDrafts!=='object')state.dmDrafts={};
  const key=String(id),text=String(value||'');
  if(text)state.dmDrafts[key]=text;else delete state.dmDrafts[key];
  saveDmDrafts();
}
if(!state.dmDrafts||!Object.keys(state.dmDrafts).length)state.dmDrafts=loadDmDrafts();

const CIRCLE_DRAFTS_KEY='neis-circle-chat-drafts-v1';
function loadCircleDrafts(){
  try{return JSON.parse(sessionStorage.getItem(CIRCLE_DRAFTS_KEY)||'{}')||{}}catch(_){return {}}
}
function saveCircleDrafts(){
  try{sessionStorage.setItem(CIRCLE_DRAFTS_KEY,JSON.stringify(state.circleDrafts||{}))}catch(_){}
}
function getCircleDraft(id){
  if(!state.circleDrafts||typeof state.circleDrafts!=='object')state.circleDrafts=loadCircleDrafts();
  return String(state.circleDrafts?.[String(id)]||'');
}
function setCircleDraft(id,value){
  if(!id)return;
  if(!state.circleDrafts||typeof state.circleDrafts!=='object')state.circleDrafts={};
  const key=String(id),text=String(value||'');
  if(text)state.circleDrafts[key]=text;else delete state.circleDrafts[key];
  saveCircleDrafts();
}
if(!state.circleDrafts||!Object.keys(state.circleDrafts).length)state.circleDrafts=loadCircleDrafts();

function scrollActiveCircleChatToBottom(options={}){
  const flow=document.querySelector('#circleChatFlow');
  if(!flow)return;
  const run=()=>{flow.scrollTop=flow.scrollHeight};
  if(options.immediate)run();
  requestAnimationFrame(()=>{run();setTimeout(run,70);setTimeout(run,180)});
}
function activeCircleReply(){
  const reply=state.circleReplyTo;
  if(!reply||!same(reply.circleId,state.activeCircleId))return null;
  return state.circleMessages.find(m=>same(m.id,reply.messageId))||null;
}
function circleReplyComposer(circleId){
  const reply=state.circleReplyTo&&same(state.circleReplyTo.circleId,circleId)
    ?state.circleMessages.find(m=>same(m.id,state.circleReplyTo.messageId)):null;
  if(!reply)return '';
  const sender=reply.profile||profileData(reply.sender_id);
  return `<div class="dm-reply-preview circle-reply-preview" data-circle-reply-preview><div><b>${esc(sender?.full_name||t('Student','طالب'))}</b><span dir="auto">${esc(reply.deleted_at?t('Message deleted','تم حذف الرسالة'):(window.NEISCircleVoiceMessages?.displayLabel?.(reply.body)||reply.body)||t('Message','رسالة'))}</span></div><button type="button" data-cancel-circle-reply aria-label="${t('Cancel reply','إلغاء الرد')}" onpointerdown="event.preventDefault();event.stopPropagation();window.cancelCircleReply?.();return false" onclick="event.preventDefault();event.stopPropagation();window.cancelCircleReply?.();return false">×</button></div>`;
}
function setCircleReplyTarget(messageId){
  const message=state.circleMessages.find(m=>same(m.id,messageId));
  if(!message||message.deleted_at)return;
  state.circleReplyTo={circleId:message.circle_id,messageId:message.id};
  const existing=document.querySelector('[data-circle-reply-preview]');
  const markup=circleReplyComposer(message.circle_id);
  if(existing)existing.outerHTML=markup;
  else document.querySelector('#circleChatForm')?.insertAdjacentHTML('beforebegin',markup);
  const cancel=document.querySelector('[data-cancel-circle-reply]');
  if(cancel)cancel.onclick=event=>{event?.preventDefault?.();event?.stopPropagation?.();clearCircleReplyTarget()};
  scrollActiveCircleChatToBottom();
}
function clearCircleReplyTarget(){
  state.circleReplyTo=null;
  document.querySelector('[data-circle-reply-preview]')?.remove();
}
window.cancelCircleReply=clearCircleReplyTarget;
window.startCircleReply=setCircleReplyTarget;



let anonymousChatPollTimer=null,anonymousChatReadBusy=false,anonymousChatRefreshQueued=false;
let anonymousChatRealtimeChannel=null,anonymousChatRealtimeTopic='',anonymousChatRealtimeSubscribed=false;
let anonymousChatMembershipTimer=null,anonymousChatMembershipCheckBusy=false;
function activeAnonymousCircle(){const c=byId(state.circleRows,state.activeCircleId);return c&&String(c.name||'').trim().toLocaleLowerCase()==='anonymous'?c:null}
function stopAnonymousChatMembershipHeartbeat(){
 if(anonymousChatMembershipTimer){clearInterval(anonymousChatMembershipTimer);anonymousChatMembershipTimer=null}
}
function clearAnonymousChatAccess(circleId=state.activeCircleId){
 const targetCircleId=String(circleId||'');
 state.anonymousChatMessages=[];
 state.anonymousChatLoadedAt=0;
 state.anonymousChatReplyTo=null;
 state.anonymousChatAccessDenied=true;
 if(same(state.anonymousOwnMembershipRow?.circle_id,targetCircleId)&&same(state.anonymousOwnMembershipRow?.user_id,authUser?.id))state.anonymousOwnMembershipRow=null;
 state.anonymousIdentityId='';
 state.anonymousIdentityReadyCircleId='';
 state.anonymousIdentityReadyUserId='';
 state.circleMembers=(state.circleMembers||[]).filter(member=>!(same(member.circle_id,targetCircleId)&&same(member.user_id,authUser?.id)));
 state.anonymousChatCanManage=false;
 state.anonymousChatCanModerate=false;
 state.anonymousChatCanPin=false;
 stopAnonymousChatRealtime();
 if(state.view==='circle-detail'&&same(state.activeCircleId,targetCircleId))setTimeout(()=>render(),0);
}
function stopAnonymousChatRealtime(){
 stopAnonymousChatMembershipHeartbeat();
 if(anonymousChatPollTimer){clearInterval(anonymousChatPollTimer);anonymousChatPollTimer=null}
 const channel=anonymousChatRealtimeChannel;
 anonymousChatRealtimeChannel=null;
 anonymousChatRealtimeTopic='';
 anonymousChatRealtimeSubscribed=false;
 if(channel&&sb)Promise.resolve(sb.removeChannel(channel)).catch(error=>console.warn('[NEIS Anonymous Realtime close]',error));
}
window.NEISAnonymousChatLifecycle=window.NEISAnonymousChatLifecycle||{};
window.NEISAnonymousChatLifecycle.stop=stopAnonymousChatRealtime;
function startAnonymousChatFallbackPolling(){
 if(anonymousChatPollTimer||anonymousChatRealtimeSubscribed)return;
 anonymousChatPollTimer=setInterval(()=>{
  if(activeAnonymousCircle()&&state.view==='circle-detail'&&state.circleTab==='chat'){
   loadAnonymousChatHistory(true).catch(console.warn);
  }else stopAnonymousChatRealtime();
 },15000);
}
async function refreshAnonymousMemberCount(){
 if(!sb||!authUser||!activeAnonymousCircle())return;
 const {data,error}=await sb.rpc('neis_anonymous_member_count');
 if(error)return;
 state.anonymousCircleMemberCount=Number(data)||0;
 const small=document.querySelector('#view .anonymous-circle-chat .circle-chat-title small');
 if(small)small.textContent=state.anonymousCircleMemberCount+' '+t('members','أعضاء')+' · '+t('Your ID','معرّفك')+' #'+String(state.anonymousIdentityId||'???');
}
async function refreshAnonymousOwnMembership(){
 const circle=activeAnonymousCircle(),userId=authUser?.id,alias=String(state.anonymousIdentityId||'');
 if(!sb||!userId||!circle||!alias||state.view!=='circle-detail'||state.circleTab!=='chat'||anonymousChatMembershipCheckBusy)return;
 const circleId=String(circle.id);
 anonymousChatMembershipCheckBusy=true;
 try{
  const {data,error}=await sb.rpc('neis_anonymous_my_membership');
  if(error){console.warn('[NEIS Anonymous membership check]',error);return}
  if(!activeAnonymousCircle()||!same(state.activeCircleId,circleId)||!same(authUser?.id,userId)||state.view!=='circle-detail'||state.circleTab!=='chat')return;
  const own=Array.isArray(data)?data[0]:data;
  if(own?.is_member!==true||String(own.anonymous_id||'')!==alias){
   clearAnonymousChatAccess(circleId);
   toast(t('Your Anonymous membership is no longer active.','لم تعد عضويتك في Anonymous نشطة.'));
   return;
  }
  const privateMembership=state.anonymousOwnMembershipRow;
  if(privateMembership&&same(privateMembership.circle_id,circleId)&&same(privateMembership.user_id,userId)){
   Object.assign(privateMembership,{role:own.role||privateMembership.role,status:own.status||privateMembership.status,anonymous_id:own.anonymous_id||privateMembership.anonymous_id});
  }
  const local=(state.circleMembers||[]).find(member=>same(member.circle_id,circleId)&&same(member.user_id,userId));
  if(local&&local.status!==own.status){
   local.status=own.status;
   setTimeout(()=>{if(state.view==='circle-detail'&&same(state.activeCircleId,circleId)&&state.circleTab==='chat')render()},0);
  }
 }finally{anonymousChatMembershipCheckBusy=false}
}
function startAnonymousChatMembershipHeartbeat(){
 if(anonymousChatMembershipTimer)return;
 refreshAnonymousOwnMembership().catch(error=>console.warn('[NEIS Anonymous membership check]',error));
 anonymousChatMembershipTimer=setInterval(()=>{
  if(!activeAnonymousCircle()||state.view!=='circle-detail'||state.circleTab!=='chat'||!state.anonymousIdentityId){stopAnonymousChatMembershipHeartbeat();return}
  refreshAnonymousOwnMembership().catch(error=>console.warn('[NEIS Anonymous membership check]',error));
 },25000);
}
function startAnonymousChatRealtime(){
 const circle=activeAnonymousCircle();
 if(!sb||!authUser||!circle||!state.anonymousIdentityId||state.view!=='circle-detail'||state.circleTab!=='chat')return;
 startAnonymousChatMembershipHeartbeat();
 const topic='neis:anonymous-circle:'+String(circle.id);
 if(anonymousChatRealtimeChannel&&anonymousChatRealtimeTopic===topic)return;
 stopAnonymousChatRealtime();
 const channel=sb.channel(topic,{config:{private:true}});
 anonymousChatRealtimeChannel=channel;
 anonymousChatRealtimeTopic=topic;
 anonymousChatRealtimeSubscribed=false;
 channel.on('broadcast',{event:'anonymous_chat_changed'},()=>{
  if(anonymousChatRealtimeChannel!==channel||state.view!=='circle-detail'||state.circleTab!=='chat'||!activeAnonymousCircle())return;
  loadAnonymousChatHistory(true).catch(console.warn);
  refreshAnonymousMemberCount().catch(console.warn);
 });
 channel.subscribe(status=>{
  if(anonymousChatRealtimeChannel!==channel)return;
  if(status==='SUBSCRIBED'){
   anonymousChatRealtimeSubscribed=true;
   if(anonymousChatPollTimer){clearInterval(anonymousChatPollTimer);anonymousChatPollTimer=null}
   loadAnonymousChatHistory(true).catch(console.warn);
   refreshAnonymousMemberCount().catch(console.warn);
  }else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED'){
   anonymousChatRealtimeSubscribed=false;
   startAnonymousChatFallbackPolling();
  }
 });
 // Keep a low-frequency fallback only until the private WebSocket subscription
 // is confirmed, or while the channel is unavailable.
 startAnonymousChatFallbackPolling();
}
function visibleAnonymousChatMessages(){
 return (state.anonymousChatMessages||[]).filter(message=>message&&!message.deleted_at);
}
function anonymousChatReplyMarkup(){
 const id=state.anonymousChatReplyTo,m=visibleAnonymousChatMessages().find(x=>String(x.id)===String(id));
 return m?'<div class="dm-reply-preview circle-reply-preview anonymous-reply-preview"><div><b>#'+esc(m.anonymous_id||'???')+'</b><span>'+esc(m.body||'')+'</span></div><button type="button" data-anonymous-chat-cancel-reply>×</button></div>':'';
}
function anonymousChatMessageMarkup(m,previous){
 const mine=!!m.is_mine,grouped=previous&&previous.anonymous_id===m.anonymous_id&&(new Date(m.created_at)-new Date(previous.created_at)<300000);
 const q=m.reply_to_id?visibleAnonymousChatMessages().find(x=>String(x.id)===String(m.reply_to_id)):null;
 const quote=q?'<div class="message-reply-quote anonymous-message-quote"><b>#'+esc(q.anonymous_id||'???')+'</b><span dir="auto">'+esc(q.body||'')+'</span></div>':'';
 const reactions=(m.reactions||[]).map(r=>'<button type="button" class="message-reaction-chip '+(r.mine?'mine':'')+'" data-anonymous-chat-react="'+esc(m.id)+'" data-emoji="'+esc(r.emoji)+'"><span>'+esc(r.emoji)+'</span><b>'+Number(r.count||0)+'</b></button>').join('');
 const anonymousId=String(m.anonymous_id||'???');
 const canDelete=mine||!!state.anonymousChatCanModerate,canPin=!!state.anonymousChatCanPin;
 const author=!mine&&!grouped?'<span class="circle-message-author anonymous-message-author">#'+esc(anonymousId)+'</span>':'';
 const avatar='<span class="avatar anonymous-circle-message-avatar" role="img" aria-label="'+esc(t('Anonymous ID','المعرّف المستعار')+' '+anonymousId)+'" title="#'+esc(anonymousId)+'">'+esc(anonymousId)+'</span>';
 return '<div class="chat-message circle-message anonymous-chat-message '+(mine?'mine ':'')+(grouped?'grouped ':'')+(m.pinned_at?'is-pinned':'')+'" data-message-id="'+esc(m.id)+'" data-message-deletable="'+(canDelete?'1':'0')+'" data-message-pinnable="'+(canPin?'1':'0')+'">'+avatar+'<div class="circle-message-stack">'+author+'<span class="bubble '+(mine?'mine':'')+'">'+quote+'<span class="message-text" dir="auto">'+safeChatLinks(m.body||'')+'</span><time>'+when(m.created_at)+(m.edited_at?' · '+t('edited','معدلة'):'')+(m.pinned_at?' · 📌 '+t('pinned','مثبتة'):'')+'</time><div class="message-reactions">'+reactions+'</div><button type="button" class="message-actions-trigger" data-message-actions-trigger aria-label="'+t('Message actions','خيارات الرسالة')+'">•••</button></span></div></div>';
}

function patchAnonymousChatFlow(forceBottom=false){
 const flow=document.querySelector('#anonymousChatFlow');if(!flow||state.view!=='circle-detail'||state.circleTab!=='chat')return;
 const near=flow.scrollHeight-flow.scrollTop-flow.clientHeight<110,msgs=visibleAnonymousChatMessages();state.anonymousChatMessages=msgs;
 flow.innerHTML=msgs.length?msgs.map((m,i)=>anonymousChatMessageMarkup(m,msgs[i-1])).join(''):emptyState(t('No messages yet','لا توجد رسائل بعد'),t('Send the first anonymous message.','أرسل أول رسالة مجهولة.'));
 const panel=document.querySelector('#anonymousPinnedMessages');
 if(panel){
  const pins=msgs.filter(m=>m.pinned_at&&(!m.pin_expires_at||new Date(m.pin_expires_at).getTime()>Date.now()));
  panel.innerHTML=pins.map(m=>'<div class="circle-pinned-item anonymous-pinned-item"><span>📌</span><span><b>#'+esc(m.pinned_by_anonymous_id||m.anonymous_id||'???')+'</b><small>'+esc(m.body||'')+'</small></span></div>').join('');
  panel.classList.toggle('hidden',!pins.length);
 }
 bindV6(flow);requestAnimationFrame(()=>{if(near||forceBottom)flow.scrollTop=flow.scrollHeight});
}

async function loadAnonymousChatHistory(force=false){
 if(!sb||!authUser||!state.anonymousIdentityId||!activeAnonymousCircle())return;
 if(!force&&Date.now()-Number(state.anonymousChatLoadedAt||0)<6500)return;
 if(anonymousChatReadBusy){if(force)anonymousChatRefreshQueued=true;return}
 anonymousChatReadBusy=true;
 try{
  const {data,error}=await sb.rpc('neis_anonymous_chat_read',{p_limit:200});
  if(error){
   console.warn('[NEIS Anonymous chat]',error);
   if(/anonymous_identity_required|anonymous_active_member_required/.test(String(error.message||''))){
    clearAnonymousChatAccess(state.activeCircleId);
    patchAnonymousChatFlow();
   }
   return;
  }
  state.anonymousChatAccessDenied=false;
  state.anonymousChatMessages=Array.isArray(data)?data.filter(message=>message&&!message.deleted_at):[];
  state.anonymousChatLoadedAt=Date.now();
  patchAnonymousChatFlow();
 }finally{
  anonymousChatReadBusy=false;
  if(anonymousChatRefreshQueued){
   anonymousChatRefreshQueued=false;
   if(state.view==='circle-detail'&&state.circleTab==='chat'&&activeAnonymousCircle())loadAnonymousChatHistory(true).catch(console.warn);
  }
 }
}
function renderAnonymousChatView(c,mine,members){
 state.anonymousChatCanManage=!!(mine?.status==='active'&&canManageCircle(c.id));
 state.anonymousChatCanModerate=!!(mine?.status==='active'&&canModerateCircle(c.id));
 state.anonymousChatCanPin=!!(mine?.status==='active'&&['owner','admin'].includes(mine.role));
 const msgs=visibleAnonymousChatMessages();state.anonymousChatMessages=msgs;const pins=msgs.filter(m=>m.pinned_at&&(!m.pin_expires_at||new Date(m.pin_expires_at).getTime()>Date.now()));
 const pinHtml=pins.map(m=>'<div class="circle-pinned-item anonymous-pinned-item"><span>📌</span><span><b>#'+esc(m.pinned_by_anonymous_id||m.anonymous_id||'???')+'</b><small>'+esc(m.body||'')+'</small></span></div>').join('');
 setTimeout(()=>{loadAnonymousChatHistory().catch(console.warn);startAnonymousChatRealtime()},0);
 return '<section class="circle-panel circle-chat dm-like-circle-chat anonymous-circle-chat"><div class="chat-head circle-chat-head"><div class="circle-chat-mark">A</div><div class="circle-chat-title"><b>Anonymous</b><small>'+Number(state.anonymousCircleMemberCount||members.length)+' '+t('members','أعضاء')+' · '+t('Your ID','معرّفك')+' #'+esc(state.anonymousIdentityId||'???')+'</small></div></div><div class="circle-pinned-panel '+(pinHtml?'':'hidden')+'" id="anonymousPinnedMessages">'+pinHtml+'</div><div class="chat-flow" id="anonymousChatFlow">'+(msgs.length?msgs.map((m,i)=>anonymousChatMessageMarkup(m,msgs[i-1])).join(''):emptyState(t('No messages yet','لا توجد رسائل بعد'),t('Send the first anonymous message.','أرسل أول رسالة مجهولة.')) )+'</div>'+anonymousChatReplyMarkup()+(mine?.status==='active'?'<form class="chat-form" id="circleChatForm"><textarea id="circleChatInput" rows="1" required maxlength="4000" autocomplete="off" placeholder="'+t('Write anonymously…','اكتب برسالة مجهولة…')+'" dir="auto"></textarea><button type="submit" data-chat-send>→</button></form>':'<div class="empty"><b>'+t('Read-only access','وضع القراءة فقط')+'</b></div>')+'</section>';
}
function anonymousChatActionMessage(id){
 return visibleAnonymousChatMessages().find(message=>String(message.id)===String(id))||null;
}
function replaceAnonymousChatActionMessage(data){
 if(!data||data.id==null)return;
 state.anonymousChatMessages=(state.anonymousChatMessages||[]).map(message=>String(message.id)===String(data.id)?data:message);
 patchAnonymousChatFlow();
}
function removeAnonymousChatActionMessage(id){
 const key=String(id);
 state.anonymousChatMessages=(state.anonymousChatMessages||[]).filter(message=>String(message.id)!==key);
 if(String(state.anonymousChatReplyTo||'')===key)state.anonymousChatReplyTo=null;
 patchAnonymousChatFlow();
}
function anonymousChatMessageIsPinned(message){
 return !!(message?.pinned_at&&(!message.pin_expires_at||new Date(message.pin_expires_at).getTime()>Date.now()));
}
async function toggleAnonymousChatReaction(id,emoji){
 const {data,error}=await sb.rpc('neis_anonymous_chat_toggle_reaction',{p_message_id:Number(id),p_emoji:String(emoji||'')});
 if(error||!data){toast(error?safeError(error,'react to this message'):t('Could not update this reaction.','تعذر تحديث التفاعل.'));return false}
 replaceAnonymousChatActionMessage(data);
 return true;
}
window.NEISAnonymousChatActionBridge={
 getMessageMeta(scope,id){
  const message=scope==='anonymous'?anonymousChatActionMessage(id):null;
  if(!message)return {canDelete:false,canEdit:false,canPin:false,isPinned:false,isVoice:false};
  return {
   canDelete:!message.deleted_at&&(!!message.is_mine||!!state.anonymousChatCanModerate),
   canEdit:!message.deleted_at&&!!message.is_mine,
   canPin:!message.deleted_at&&!!state.anonymousChatCanPin,
   isPinned:anonymousChatMessageIsPinned(message),
   isVoice:false
  };
 },
 replyMessage(scope,id){
  if(scope!=='anonymous')return;
  const message=anonymousChatActionMessage(id);
  if(!message||message.deleted_at)return;
  state.anonymousChatReplyTo=String(id);
  const form=document.querySelector('#circleChatForm');
  if(form){
   document.querySelector('.anonymous-reply-preview')?.remove();
   form.insertAdjacentHTML('beforebegin',anonymousChatReplyMarkup());
  }
 },
 reactMessage(scope,id){
  if(scope!=='anonymous')return;
  const message=anonymousChatActionMessage(id);
  if(!message||message.deleted_at)return;
  openModal('<div class="modal-head"><div><h2>'+t('React to message','تفاعل مع الرسالة')+'</h2><p>'+t('Choose an emoji.','اختر إيموجي.')+'</p></div><button class="close" data-close>×</button></div><div class="chat-emoji-picker reaction-picker-grid">'+emojiPickerMarkup('data-anonymous-chat-picker-reaction')+'</div>');
  document.querySelectorAll('[data-anonymous-chat-picker-reaction]').forEach(button=>{
   button.onclick=async()=>{
    const emoji=button.dataset.anonymousChatPickerReaction;
    closeModal();
    await toggleAnonymousChatReaction(id,emoji);
   };
  });
 },
 editMessage(scope,id){
  if(scope!=='anonymous')return;
  const message=anonymousChatActionMessage(id);
  if(!message||message.deleted_at||!message.is_mine)return;
  openModal('<div class="modal-head"><h2>'+t('Edit message','تعديل الرسالة')+'</h2><button class="close" data-close>×</button></div><form id="anonymousEditForm"><textarea id="anonymousEditBody" required maxlength="4000" dir="auto">'+esc(message.body||'')+'</textarea><div class="modal-actions"><button class="secondary" type="button" data-close>'+t('Cancel','إلغاء')+'</button><button class="primary" type="submit" id="anonymousEditSave">'+t('Save','حفظ')+'</button></div></form>');
  const form=document.querySelector('#anonymousEditForm'),input=document.querySelector('#anonymousEditBody'),save=document.querySelector('#anonymousEditSave');
  if(input){input.focus();input.setSelectionRange?.(input.value.length,input.value.length)}
  if(form)form.onsubmit=async event=>{
   event.preventDefault();
   const body=String(input?.value||'').trim();
   if(!body)return;
   if(body===String(message.body||'').trim()){closeModal();return}
   if(save)save.disabled=true;
   const {data,error}=await sb.rpc('neis_anonymous_chat_edit',{p_message_id:Number(id),p_body:body});
   if(error||!data){
    toast(error?safeError(error,'edit this message'):t('This message could not be updated.','تعذر تعديل الرسالة.'));
    if(save)save.disabled=false;
    return;
   }
   replaceAnonymousChatActionMessage(data);
   closeModal();
  };
 },
 async deleteMessage(scope,id){
  if(scope!=='anonymous')return;
  const message=anonymousChatActionMessage(id);
  if(!message||(!message.is_mine&&!state.anonymousChatCanModerate))return;
  if(!await confirmAction(t('Delete message?','حذف الرسالة؟'),t('The message will disappear for everyone.','ستختفي الرسالة لدى الجميع.')))return;
  const {data,error}=await sb.rpc('neis_anonymous_chat_delete',{p_message_id:Number(id)});
  if(error||data?.deleted!==true||String(data?.id)!==String(id)){toast(error?safeError(error,'delete this message'):t('This message could not be deleted.','تعذر حذف هذه الرسالة.'));return}
  removeAnonymousChatActionMessage(id);
 },
 async pinMessage(scope,id){
  if(scope!=='anonymous'||!state.anonymousChatCanManage)return;
  const message=anonymousChatActionMessage(id);
  if(!message||message.deleted_at)return;
  const {data,error}=await sb.rpc('neis_anonymous_chat_pin',{p_message_id:Number(id),p_duration_minutes:1440});
  if(error||!data){toast(error?safeError(error,'pin this message'):t('This message could not be pinned.','تعذر تثبيت الرسالة.'));return}
  replaceAnonymousChatActionMessage(data);
 },
 async unpinMessage(scope,id){
  if(scope!=='anonymous'||!state.anonymousChatCanManage)return;
  const message=anonymousChatActionMessage(id);
  if(!message||message.deleted_at)return;
  const {data,error}=await sb.rpc('neis_anonymous_chat_unpin',{p_message_id:Number(id)});
  if(error||!data){toast(error?safeError(error,'unpin this message'):t('This message could not be unpinned.','تعذر إلغاء تثبيت الرسالة.'));return}
  replaceAnonymousChatActionMessage(data);
 }
};
if(!window.__NEISAnonymousChatActionsBound){
 window.__NEISAnonymousChatActionsBound=true;
 document.addEventListener('click',async e=>{
  const cancel=e.target?.closest?.('[data-anonymous-chat-cancel-reply]');if(cancel){state.anonymousChatReplyTo=null;cancel.closest('.anonymous-reply-preview')?.remove();return}
  const reply=e.target?.closest?.('[data-anonymous-chat-reply]');if(reply){state.anonymousChatReplyTo=reply.getAttribute('data-anonymous-chat-reply');const form=document.querySelector('#circleChatForm');if(form){document.querySelector('.anonymous-reply-preview')?.remove();form.insertAdjacentHTML('beforebegin',anonymousChatReplyMarkup())}return}
  const react=e.target?.closest?.('[data-anonymous-chat-react]');if(react){react.disabled=true;const {data,error}=await sb.rpc('neis_anonymous_chat_toggle_reaction',{p_message_id:Number(react.dataset.anonymousChatReact),p_emoji:react.dataset.emoji});if(error)toast(safeError(error,'react to this message'));else{state.anonymousChatMessages=(state.anonymousChatMessages||[]).map(m=>String(m.id)===String(data.id)?data:m);patchAnonymousChatFlow()}return}
  const edit=e.target?.closest?.('[data-anonymous-chat-edit]');if(edit){const id=edit.dataset.anonymousChatEdit,m=(state.anonymousChatMessages||[]).find(x=>String(x.id)===id);if(!m)return;openModal('<div class="modal-head"><h2>'+t('Edit message','تعديل الرسالة')+'</h2><button class="close" data-close>×</button></div><form id="anonymousEditForm"><textarea id="anonymousEditBody" required maxlength="4000">'+esc(m.body||'')+'</textarea><div class="modal-actions"><button class="secondary" type="button" data-close>'+t('Cancel','إلغاء')+'</button><button class="primary">'+t('Save','حفظ')+'</button></div></form>');document.querySelector('#anonymousEditForm').onsubmit=async ev=>{ev.preventDefault();const {data,error}=await sb.rpc('neis_anonymous_chat_edit',{p_message_id:Number(id),p_body:document.querySelector('#anonymousEditBody').value});if(error){toast(safeError(error,'edit this message'));return}state.anonymousChatMessages=(state.anonymousChatMessages||[]).map(m=>String(m.id)===id?data:m);closeModal();patchAnonymousChatFlow()};return}
  const del=e.target?.closest?.('[data-anonymous-chat-delete]');if(del){const id=del.dataset.anonymousChatDelete;if(!await confirmAction(t('Delete message?','حذف الرسالة؟'),t('The message will disappear for everyone.','ستختفي الرسالة لدى الجميع.')))return;const {data,error}=await sb.rpc('neis_anonymous_chat_delete',{p_message_id:Number(id)});if(error||data?.deleted!==true||String(data?.id)!==String(id)){toast(error?safeError(error,'delete this message'):t('This message could not be deleted.','تعذر حذف هذه الرسالة.'));return}removeAnonymousChatActionMessage(id);return}
  const pin=e.target?.closest?.('[data-anonymous-chat-pin]');if(pin){const id=pin.dataset.anonymousChatPin,unpin=pin.dataset.pinned==='1';const {data,error}=await sb.rpc(unpin?'neis_anonymous_chat_unpin':'neis_anonymous_chat_pin',unpin?{p_message_id:Number(id)}:{p_message_id:Number(id),p_duration_minutes:1440});if(error){toast(safeError(error,'update message pin'));return}state.anonymousChatMessages=(state.anonymousChatMessages||[]).map(m=>String(m.id)===id?data:m);patchAnonymousChatFlow();return}
 });
}

const circleHistoryLoadedAt=new Map(),circleHistoryLoading=new Set();
async function loadCircleHistory(circleId,force=false){
  if(!sb||!authUser||!circleId)return;
  const key=String(circleId),last=circleHistoryLoadedAt.get(key)||0;
  if(!force&&Date.now()-last<15000)return;
  if(circleHistoryLoading.has(key))return;
  circleHistoryLoading.add(key);
  try{
    const {data,error}=await sb.from('circle_messages').select('*').eq('circle_id',circleId).is('deleted_at',null).order('created_at',{ascending:false}).limit(200);
    if(error){console.error('[NEIS circle history]',error);return}
    const fetched=(data||[]).filter(message=>!message.deleted_at).map(message=>({...message,profile:profileData(message.sender_id)})).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
    const other=state.circleMessages.filter(m=>!same(m.circle_id,circleId));
    const freshLocal=state.circleMessages.filter(m=>same(m.circle_id,circleId)&&!m.deleted_at&&same(m.sender_id,authUser.id)&&Date.now()-new Date(m.created_at).getTime()<30000&&!fetched.some(row=>same(row.id,m.id)));
    const preservedPins=state.circleMessages.filter(m=>same(m.circle_id,circleId)&&circleMessagePinActive(m)&&!fetched.some(row=>same(row.id,m.id)));
    const merged=[...fetched,...freshLocal,...preservedPins].filter((message,index,list)=>list.findIndex(item=>same(item.id,message.id))===index);
    state.circleMessages=[...other,...merged].sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
    circleHistoryLoadedAt.set(key,Date.now());
    if(state.view==='circle-detail'&&state.circleTab==='chat'&&same(state.activeCircleId,circleId)){
      const flow=$('#circleChatFlow');
      if(flow){
        const wasNearBottom=flow.scrollHeight-flow.scrollTop-flow.clientHeight<100;
        const activeMessages=state.circleMessages.filter(m=>same(m.circle_id,circleId)&&!m.deleted_at);
        flow.innerHTML=activeMessages.length?activeMessages.map((m,i)=>circleMessageBubble(m,activeMessages[i-1])).join(''):emptyState(t('No messages yet','لا توجد رسائل بعد'),t('Send the first message.','أرسل أول رسالة.'));
        bindV6(flow);
        requestAnimationFrame(()=>{if(wasNearBottom||!flow.dataset.historyReady)flow.scrollTop=flow.scrollHeight;flow.dataset.historyReady='1'});
      }
    }
  }finally{circleHistoryLoading.delete(key)}
}

const dmHistoryLoadedAt=new Map(),dmHistoryLoading=new Set();
async function loadConversationHistory(conversationId,force=false){
  if(!sb||!authUser||!conversationId)return;
  const key=String(conversationId),last=dmHistoryLoadedAt.get(key)||0;
  if(!force&&Date.now()-last<15000)return;
  if(dmHistoryLoading.has(key))return;
  dmHistoryLoading.add(key);
  try{
    const {data,error}=await sb.from('messages').select('*').eq('conversation_id',conversationId).is('deleted_at',null).order('created_at',{ascending:false}).limit(200);
    if(error){console.error('[NEIS chat history]',error);return}
    const membershipRow=state.conversationMembers.find(m=>same(m.conversation_id,conversationId)&&same(m.user_id,authUser.id));
    const cleared=membershipRow?.cleared_at?new Date(membershipRow.cleared_at).getTime():0;
    const fetched=(data||[]).filter(m=>!m.deleted_at&&(!cleared||new Date(m.created_at).getTime()>cleared)).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
    const other=state.liveMessages.filter(m=>!same(m.conversation_id,conversationId));
    const freshLocal=state.liveMessages.filter(m=>same(m.conversation_id,conversationId)&&!m.deleted_at&&same(m.sender_id,authUser.id)&&Date.now()-new Date(m.created_at).getTime()<30000&&!fetched.some(row=>same(row.id,m.id)));
    state.liveMessages=[...other,...fetched,...freshLocal].sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
    dmHistoryLoadedAt.set(key,Date.now());
    if(state.view==='messages'&&same(state.activeConversationId,conversationId)){
      const flow=$('#chatFlow');
      if(flow){
        const wasNearBottom=flow.scrollHeight-flow.scrollTop-flow.clientHeight<100;
        const activeMessages=state.liveMessages.filter(m=>same(m.conversation_id,conversationId)&&!m.deleted_at);
        flow.innerHTML=activeMessages.length?activeMessages.map((m,i)=>messageBubble(m,activeMessages[i-1])).join(''):emptyState(t('No messages yet','لا توجد رسائل بعد'),t('Send the first message.','أرسل أول رسالة.'));
        bindV6(flow);
        requestAnimationFrame(()=>{if(wasNearBottom||!flow.dataset.historyReady)flow.scrollTop=flow.scrollHeight;flow.dataset.historyReady='1'});
      }
      updateBadges();
    }
  }finally{dmHistoryLoading.delete(key)}
}
function conversationName(id){const other=state.conversationMembers.find(m=>same(m.conversation_id,id)&&!same(m.user_id,authUser.id));return other?.profile||profileData(other?.user_id)}
function conversationLast(id){return state.liveMessages.filter(m=>same(m.conversation_id,id)&&!m.deleted_at).sort((a,b)=>new Date(b.created_at)-new Date(a.created_at))[0]}
messages=function(){
  let threads=[...state.conversations].sort((a,b)=>new Date(b.updated_at)-new Date(a.updated_at));const q=normalize(state.conversationQuery);if(q)threads=threads.filter(c=>match(q,conversationName(c.id)?.full_name,conversationName(c.id)?.username,conversationLast(c.id)?.body));const compact=window.matchMedia('(max-width:760px)').matches,active=byId(state.conversations,state.activeConversationId)||(!compact?threads[0]:null);if(active&&!state.activeConversationId&&!compact)state.activeConversationId=active.id;
  const activePerson=active?conversationName(active.id):null,msgs=active?state.liveMessages.filter(m=>same(m.conversation_id,active.id)&&!m.deleted_at):[];if(active)setTimeout(()=>loadConversationHistory(active.id),0);
  return `<section class="messages ${active?'mobile-thread-open':''}"><aside class="thread-list"><div class="thread-head"><h2>${t('Messages','الرسائل')}</h2><button class="round-btn" data-new-chat aria-label="${t('New conversation','محادثة جديدة')}">+</button></div><input id="conversationSearch" class="thread-search" placeholder="${t('Search conversations…','ابحث في المحادثات…')}" value="${esc(state.conversationQuery)}"><div class="thread-list-scroll">${threads.length?threads.map(c=>{const p=conversationName(c.id),last=conversationLast(c.id),unread=conversationUnread(c.id);return `<button class="thread ${active&&same(c.id,active.id)?'active':''}" data-open-conversation="${c.id}">${profileAvatar(p)}<div><b>${esc(p?.full_name||'Student')}</b><small>${esc(last?.deleted_at?t('Message deleted','تم حذف الرسالة'):last?.body||t('Start the conversation','ابدأ المحادثة'))}</small></div>${unread?`<i class="count-badge unread">${unread}</i>`:`<time>${last?relative(last.created_at):''}</time>`}</button>`}).join(''):emptyState(t('No conversations yet','لا توجد محادثات بعد'),t('Start a conversation with any student.','ابدأ محادثة مع أي طالب.'))}</div></aside><div class="chat">${active?`<div class="chat-head"><button class="round-btn" data-mobile-threads aria-label="${t('Back to conversations','العودة للمحادثات')}">←</button>${profileAvatar(activePerson)}<button class="author-link" data-open-profile="${activePerson?.id}"><span><b>${esc(activePerson?.full_name||'Student')}</b><small>${window.NEISI18N?.usernameMarkup(activePerson?.username||'student')||('<bdi dir="ltr">@'+esc(activePerson?.username||'student')+'</bdi>')}</small></span></button><button class="round-btn chat-delete" data-delete-chat="${active.id}" title="${t('Remove chat','إزالة المحادثة')}" aria-label="${t('Remove chat','إزالة المحادثة')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13M10 11v5m4-5v5"/></svg></button></div><div class="chat-flow" id="chatFlow">${msgs.length?msgs.map((m,i)=>messageBubble(m,msgs[i-1])).join(''):emptyState(t('No messages yet','لا توجد رسائل بعد'),t('Send the first message.','أرسل أول رسالة.'))}</div>${dmReplyComposer(active.id)}<form class="chat-form" id="liveChatForm"><button type="button" class="chat-emoji-toggle" data-chat-emoji-toggle="dm" aria-label="${t('Add emoji','إضافة إيموجي')}">☺</button><textarea id="liveChatInput" rows="1" maxlength="4000" required placeholder="${t('Write a message…','اكتب رسالة…')}" autocomplete="off" dir="auto">${esc(getDmDraft(active.id))}</textarea><button type="submit" data-chat-send aria-label="${t('Send','إرسال')}">→</button><div class="chat-emoji-popover hidden" data-chat-emoji-popover="dm">${emojiPickerMarkup('data-chat-emoji-choice')}</div></form>`:`<div class="chat-empty">${emptyState(t('Choose a conversation','اختر محادثة'),t('Select a conversation or start a new one.','اختر محادثة أو ابدأ واحدة جديدة.'))}</div>`}</div></section>`
};
// Magnus is a pinned, private AI conversation in Messages only.
const renderStudentMessages=messages;
messages=function(){
  const markup=renderStudentMessages();
  return window.NEISMagnus?.integrate(markup,{
    active:state.activeConversationId==='magnus',lang:state.lang
  })||markup;
};
function sharedChatContentCard(m){
  if(m?.shared_article_id){
    const article=state.articles.find(a=>same(a.id,m.shared_article_id));
    if(article){
      const title=(state.lang==='ar'?article.title_ar:article.title_en)||article.title_en||article.title_ar||t('Article','مقال');
      const excerpt=(state.lang==='ar'?article.excerpt_ar:article.excerpt_en)||article.excerpt_en||article.excerpt_ar||'';
      const author=article.author?.full_name||article.author?.name||t('NEIS Circle','NEIS Circle');
      return `<button type="button" class="shared-article-message shared-content-message" data-shared-article="${esc(article.id)}"><span class="shared-article-kicker">${t('Shared article','مقال مُشارك')}</span><b>${esc(title)}</b>${excerpt?`<small>${esc(excerpt)}</small>`:''}<em>${esc(author)} · ${t('Open article','فتح المقال')} →</em></button>`;
    }
    return `<button type="button" class="shared-article-message shared-content-message" data-shared-article="${esc(m.shared_article_id)}"><span class="shared-article-kicker">${t('Shared article','مقال مُشارك')}</span><b>${t('Open shared article','فتح المقال المُشارك')}</b><em>${t('Open article','فتح المقال')} →</em></button>`;
  }
  if(m?.shared_post_id){
    const post=state.posts.find(p=>same(p.id,m.shared_post_id));
    if(post){
      const author=post.user||profileData(post.author_id)?.full_name||t('NEIS Student','طالب NEIS');
      const preview=String(post.body||'').trim();
      return `<button type="button" class="shared-article-message shared-content-message" data-shared-post="${esc(post.id)}" data-shared-post-circle="${esc(post.circle_id||'')}"><span class="shared-article-kicker">${t('Shared post','منشور مُشارك')}</span><b>${esc(post.title||t('Post','منشور'))}</b>${preview?`<small>${esc(preview.slice(0,180))}${preview.length>180?'…':''}</small>`:''}<em>${esc(author)} · ${t('Open post','فتح المنشور')} →</em></button>`;
    }
    return `<button type="button" class="shared-article-message shared-content-message" data-shared-post="${esc(m.shared_post_id)}"><span class="shared-article-kicker">${t('Shared post','منشور مُشارك')}</span><b>${t('Open shared post','فتح المنشور المُشارك')}</b><em>${t('Open post','فتح المنشور')} →</em></button>`;
  }
  return '';
}
function safeChatLinks(value){
  // Escape first, then turn only absolute HTTPS/HTTP URLs into anchors.
  // Unsafe protocols, HTML markup and quotes remain escaped plain text.
  const raw=String(value??'');
  const urlPattern=/https?:\/\/[^\s<>"'`]+/gi;
  let output='',previous=0,match;
  while((match=urlPattern.exec(raw))!==null){
    const whole=match[0];
    const trimmed=whole.replace(/[.,!?;:)\]}]+$/g,'');
    if(!trimmed)continue;
    output+=esc(raw.slice(previous,match.index));
    let href=null;
    try{
      const candidate=new URL(trimmed);
      if(['https:','http:'].includes(candidate.protocol)&&candidate.hostname&&
         !candidate.username&&!candidate.password)href=candidate.href;
    }catch{}
    output+=href?'<a class="neis-chat-link" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">'+esc(trimmed)+'</a>':esc(trimmed);
    output+=esc(whole.slice(trimmed.length));
    previous=match.index+whole.length;
  }
  return output+esc(raw.slice(previous));
}
function messageBubble(m,previous){
  const mine=same(m.sender_id,authUser.id),grouped=previous&&same(previous.sender_id,m.sender_id)&&(new Date(m.created_at)-new Date(previous.created_at)<300000);
  const quoted=m.reply_to_id?state.liveMessages.find(x=>same(x.id,m.reply_to_id)):null;
  const quote=quoted?(()=>{const sender=profileData(quoted.sender_id);return `<div class="message-reply-quote" role="button" tabindex="0" data-dm-reply-jump="${esc(quoted.id)}" aria-label="${t('Go to original message','الانتقال إلى الرسالة الأصلية')}"><b>${esc(sender?.full_name||t('Student','طالب'))}</b><span dir="auto">${esc(quoted.body||t('Message','رسالة'))}</span></div>`})():'';
  const sharedCard=sharedChatContentCard(m);
  return `<div class="chat-message ${mine?'mine':''} ${grouped?'grouped':''}" data-message-id="${esc(m.id)}" data-message-deletable="${mine||state.isAdmin?'1':'0'}">${profileAvatar(profileData(m.sender_id))}<span class="bubble ${mine?'mine':''}">${quote}<span class="message-text" dir="auto">${safeChatLinks(m.body)}</span>${sharedCard}<time>${when(m.created_at)}${m.edited_at?` · ${t('edited','معدلة')}`:''}</time><div class="message-reactions">${messageReactionChips('dm',m.id)}</div><button type="button" class="message-actions-trigger" data-message-actions-trigger aria-label="${t('Message actions','خيارات الرسالة')}">•••</button></span></div>`
}

window.openNewConversation=function(){
  const people=state.members.filter(p=>!same(p.id,authUser.id));openModal(`<div class="modal-head"><div><h2>${t('New conversation','محادثة جديدة')}</h2><p>${t('Search and message a student directly. Following is not required.','ابحث عن طالب وراسله مباشرة دون اشتراط المتابعة.')}</p></div><button class="close" data-close>×</button></div><label class="field"><input id="newChatSearch" placeholder="${t('Search students…','ابحث عن الطلاب…')}"></label><div id="newChatPeople" class="result-list">${people.slice(0,20).map(newChatRow).join('')}</div>`);const input=$('#newChatSearch');input.oninput=()=>{const q=normalize(input.value);$('#newChatPeople').innerHTML=people.filter(p=>match(q,p.full_name,p.username,p.grade,p.branch)).slice(0,30).map(newChatRow).join('')||blank(t('No students found','لا يوجد طلاب'),t('Try another name.','جرّب اسمًا آخر.'));bindV6($('#modalRoot'))};bindV6($('#modalRoot'))
};
function newChatRow(p){return `<button class="result-row new-chat-row" data-message-user="${p.id}">${profileAvatar(p)}<div><h3>${esc(p.full_name||'Student')}</h3><p>${window.NEISI18N?.usernameMarkup(p.username||'student')||('<bdi dir=\"ltr\">@'+esc(p.username||'student')+'</bdi>')} · ${esc(window.NEISI18N?.formatGrade(p.grade||'',state.lang)??p.grade??'')} · ${esc(window.NEISI18N?.formatBranch(p.branch||'',state.lang)??p.branch??'')}</p></div><span class="new-chat-arrow" aria-hidden="true">→</span></button>`}
async function startConversation(userId){const existing=state.conversations.find(c=>state.conversationMembers.some(m=>same(m.conversation_id,c.id)&&same(m.user_id,userId)));let id=existing?.id;if(!id){const {data,error}=await sb.rpc('start_direct_conversation',{target_user:userId});if(error){toast(safeError(error,'start this conversation'));return}id=data}await sb.rpc('restore_own_conversation',{conversation_id_input:id});closeModal();await hydrateConversation(id);state.activeConversationId=id;routeTo(`messages/${id}`);await loadConversationHistory(id,true);await markConversationRead(id)}
async function markConversationRead(id){await sb.from('conversation_members').update({last_read_at:new Date().toISOString()}).match({conversation_id:id,user_id:authUser.id});const mine=state.conversationMembers.find(m=>same(m.conversation_id,id)&&same(m.user_id,authUser.id));if(mine)mine.last_read_at=new Date().toISOString();updateBadges()}

circles=function(){
  let items=sortCirclesWithViewerPins(Array.isArray(state.circleRows)?[...state.circleRows].filter(Boolean):[]),q=normalize(state.query);if(q)items=items.filter(c=>match(q,c.name,c.description,c.category));
  if(state.circleFilter==='joined')items=items.filter(c=>membership(c.id)?.status==='active');
  if(state.circleFilter==='created')items=items.filter(c=>same(c.owner_id,authUser.id));
  return `${pageTitle(t('Circles','المجتمعات'),t('Real student communities with posts, chat, meetings and shared purpose.','مجتمعات طلابية حقيقية بها منشورات ودردشة واجتماعات وهدف مشترك.'),`<button class="primary circle-create-button" data-new-circle aria-label="${t('New circle','مجتمع جديد')}">${t('+ New circle','+ مجتمع جديد')}</button>`)}<div class="tabs"><button class="${state.circleFilter==='all'?'active':''}" data-circle-filter="all">${t('Explore','استكشف')}</button><button class="${state.circleFilter==='joined'?'active':''}" data-circle-filter="joined">${t('Joined','منضم إليها')}</button><button class="${state.circleFilter==='created'?'active':''}" data-circle-filter="created">${t('Created','أنشأتها')}</button></div><div class="grid-3 circle-discovery-grid" style="margin-top:18px">${items.length?items.map(circleCard).join(''):state.circlesLoading?circleCardsSkeleton():state.dataErrors?.circles?`<div class="empty neis-circles-retry"><b>${t('Could not load Circles','تعذّر تحميل المجتمعات')}</b><span>${t('Check your connection and try again.','تحقق من الاتصال وحاول مرة أخرى.')}</span><button type="button" class="primary" data-circle-retry>${t('Retry','إعادة المحاولة')}</button></div>`:emptyState(state.circleFilter==='all'?t('No Circles available to your account','لا توجد مجتمعات متاحة لحسابك'):t('No Circles match this filter','لا توجد مجتمعات تطابق الفلتر'),state.circleFilter==='all'?t('Only communities visible to your account appear here. You can join private Circles using an invitation.','تظهر هنا فقط المجتمعات المتاحة لحسابك، ويمكنك الانضمام إلى المجتمعات الخاصة باستخدام دعوة.'):t('Change the filter or create a Circle.','غيّر الفلتر أو أنشئ مجتمعًا.'))}</div>`
};
function circleCreatorAvatar(p){
  const name=String(p?.full_name||p?.name||t('NEIS Student','طالب NEIS'));
  const creatorInitials=(typeof initials==='function'?initials(name):name.trim().split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0]).join('').toUpperCase())||'ST';
  const candidate=String(p?.avatar_url||'').trim();
  const photo=window.NEISIllustrations?.isApprovedAvatar?.(candidate)?candidate:'';
  return `<span class="circle-card-owner-avatar" aria-label="${esc(name)}">${photo?`<img class="circle-card-owner-photo" src="${esc(photo)}" alt="" loading="lazy" decoding="async">`:`<span class="circle-card-owner-initials" aria-hidden="true">${esc(creatorInitials)}</span>`}</span>`;
}
function circleCardsSkeleton(){
  return Array.from({length:6},()=>'<article class="circle-skeleton-card" aria-hidden="true">'+
    '<div class="circle-skeleton-banner"></div><div class="circle-skeleton-avatar"></div>'+
    '<div class="circle-skeleton-content"><span class="circle-skeleton-line short"></span>'+
    '<span class="circle-skeleton-line description"></span><span class="circle-skeleton-line description"></span>'+
    '<div class="circle-skeleton-meta"><span></span><span></span></div><span class="circle-skeleton-action"></span></div></article>'
  ).join('');
}
function circleIsPinned(circleId){
  const item=membership(circleId);
  return !!(item&&item.status==='active'&&item.is_pinned===true);
}
function sortCirclesWithViewerPins(items){
  return (items||[]).map((circle,index)=>({
    circle,index,
    pinned:circleIsPinned(circle?.id),
    pinnedAt:Date.parse(membership(circle?.id)?.pinned_at||'')||0
  })).sort((a,b)=>
    Number(b.pinned)-Number(a.pinned)||
    b.pinnedAt-a.pinnedAt||
    a.index-b.index
  ).map(item=>item.circle);
}
function circlePinIconMarkup(){
  return '<svg viewBox="0 0 24 24" class="circle-pin-icon" aria-hidden="true" focusable="false"><g transform="rotate(42 12 12)"><path class="circle-pin-head" d="M9 4.25h6a1 1 0 0 1 1 1v3.35l2.15 2.15v1.2H5.85v-1.2L8 8.6V5.25a1 1 0 0 1 1-1Z"/><path class="circle-pin-needle" d="M12 11.95v7.8"/></g></svg>';
}
function circlePinControl(circleId){
  const pinned=circleIsPinned(circleId);
  return '<button type="button" class="circle-pin-button'+(pinned?' is-pinned':'')+'" data-pin-circle="'+esc(circleId)+'" aria-pressed="'+String(pinned)+'" aria-label="'+esc(t(pinned?'Unpin Circle':'Pin Circle',pinned?'إلغاء تثبيت المجتمع':'تثبيت المجتمع'))+'" title="'+esc(t(pinned?'Unpin Circle':'Pin Circle',pinned?'إلغاء تثبيت المجتمع':'تثبيت المجتمع'))+'">'+circlePinIconMarkup()+'</button>';
}
const circlePinWrites=new Set();
async function toggleViewerCirclePin(circleId){
  const id=String(circleId||''),item=membership(id);
  if(!id||!item||item.status!=='active'||circlePinWrites.has(id))return;
  circlePinWrites.add(id);
  const previous={is_pinned:!!item.is_pinned,pinned_at:item.pinned_at||null};
  const next=!previous.is_pinned;
  item.is_pinned=next;
  item.pinned_at=next?new Date().toISOString():null;
  const rerender=()=>{if(state.view==='circles'||(state.view==='profile-detail'&&state.profileTab==='circles'))render();else syncCirclePinControl(id)};
  rerender();
  try{
    const result=await sb.rpc('set_circle_pinned',{target_circle:id,should_pin:next});
    if(result.error)throw result.error;
    const row=Array.isArray(result.data)?result.data[0]:result.data;
    if(row){item.is_pinned=!!row.is_pinned;item.pinned_at=row.pinned_at||null}
    rerender();
  }catch(error){
    item.is_pinned=previous.is_pinned;item.pinned_at=previous.pinned_at;
    rerender();
    console.error('[NEIS Circle personal pin]',error);
    toast(safeError(error,'update this Circle pin'));
  }finally{circlePinWrites.delete(id)}
}
function syncCirclePinControl(circleId){
  const pinned=circleIsPinned(circleId);
  document.querySelectorAll('[data-pin-circle]').forEach(button=>{
    if(!same(button.dataset.pinCircle,circleId))return;
    button.classList.toggle('is-pinned',pinned);
    button.setAttribute('aria-pressed',String(pinned));
    button.title=t(pinned?'Unpin Circle':'Pin Circle',pinned?'إلغاء تثبيت المجتمع':'تثبيت المجتمع');
  });
}
if(!window.__neisCirclePersonalPinBound){
  window.__neisCirclePersonalPinBound=true;
  document.addEventListener('click',event=>{
    const button=event.target.closest?.('[data-pin-circle]');
    if(!button)return;
    event.preventDefault();event.stopPropagation();
    if(button.disabled)return;
    void toggleViewerCirclePin(button.dataset.pinCircle);
  },true);
}
function circleCard(c){
  c=c||{};
  const members=circleMembersFor(c).length,mine=membership(c.id);
  const route='#/circles/'+encodeURIComponent(c.id)+'/home',owner=profileData(c.owner_id);
  const initials=String(c.name||'NC').split(/\s+/).map(x=>x[0]).join('').slice(0,2).toUpperCase();
  const banner=c.banner_url
    ?`<img class="circle-card-banner-image" src="${esc(c.banner_url)}" alt="" loading="lazy" decoding="async">`
    :`<div class="circle-card-banner-placeholder"><span>${esc(initials||'NC')}</span></div>`;
  const pinned=circleIsPinned(c.id),joined=mine?.status==='active';
  return `<article class="module-card profile-card circle-discovery-card" data-circle-id="${esc(c.id)}" data-circle-href="${route}">
    <a class="circle-card-main" href="${route}" aria-label="${t('Open circle','فتح المجتمع')}: ${esc(c.name)}">
      <div class="circle-card-banner">${banner}</div>${circleCreatorAvatar(owner)}
      <div class="circle-card-content">
        <h3>${esc(c.name)}</h3>
        <p>${esc(c.description||t('A student community.','مجتمع طلابي.'))}</p>
        <div class="module-meta"><span>${esc(c.category)} · ${c.privacy==='private'?t('Private','خاص'):t('Public','عام')}</span><span>${members} ${t('members','أعضاء')}</span></div>
        <span class="primary circle-open-link">${joined?t('Open circle','فتح المجتمع'):t('View circle','عرض المجتمع')}</span>
      </div>
    </a>
    ${joined?circlePinControl(c.id):''}
  </article>`;
}
let circleBannerUploadBusy=false;
let circleBannerCropPending=false;
const CIRCLE_BANNER_UPLOAD_TIMEOUT=65000;
const CIRCLE_BANNER_SAVE_TIMEOUT=45000;
function circleBannerTimeout(promise,milliseconds,message){
  let timer=0;
  return Promise.race([
    Promise.resolve(promise),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(message)),milliseconds)})
  ]).finally(()=>clearTimeout(timer));
}
function circleBannerInputState(input,circleId,phase){
  const busy=!!phase;
  if(input)input.disabled=busy;
  document.querySelectorAll('[data-circle-banner-edit]').forEach(button=>{
    if(!same(button.dataset.circleBannerEdit,circleId))return;
    button.disabled=busy;
    button.dataset.uploadPhase=phase||'';
    button.setAttribute('aria-busy',String(busy));
    button.title=phase==='preparing'
      ?t('Preparing banner…','جارٍ تجهيز الغلاف…')
      :phase==='uploading'
        ?t('Uploading banner…','جارٍ رفع الغلاف…')
        :phase==='saving'
          ?t('Saving banner…','جارٍ حفظ الغلاف…')
          :t('Change banner','تغيير الغلاف');
  });
}
function circleBannerDisplayUrl(url){
  if(!url)return '';
  try{
    const parsed=new URL(url,location.href);
    parsed.searchParams.set('neis_banner_revision',String(Date.now()));
    return parsed.toString();
  }catch(_){
    return url+(String(url).includes('?')?'&':'?')+'neis_banner_revision='+Date.now();
  }
}
function circleBannerImage(container,className,url,alt){
  if(!container)return;
  let image=container.querySelector('img.'+className);
  if(!url){
    image?.remove();
    const placeholderClass=className==='circle-card-banner-image'
      ?'circle-card-banner-placeholder':'circle-header-banner-placeholder';
    if(!container.querySelector('.'+placeholderClass)){
      const placeholder=document.createElement('div');
      placeholder.className=placeholderClass;
      const initials=String(alt||'NC').split(/\\s+/).filter(Boolean)
        .slice(0,2).map(part=>part[0]).join('').toUpperCase()||'NC';
      if(placeholderClass==='circle-card-banner-placeholder'){
        const span=document.createElement('span');span.textContent=initials;placeholder.append(span);
      }else{
        placeholder.setAttribute('aria-label',alt||'');
        const span=document.createElement('span');span.textContent=initials;placeholder.append(span);
      }
      container.prepend(placeholder);
    }
    return;
  }
  if(!image){
    image=document.createElement('img');
    image.className=className;
    image.alt=alt||'';
    image.loading='lazy';
    image.decoding='async';
    container.querySelector('.circle-card-banner-placeholder,.circle-header-banner-placeholder')?.remove();
    container.prepend(image);
  }
  image.alt=alt||'';
  image.src=circleBannerDisplayUrl(url);
}
function applyCircleBannerState(circleId,url){
  const rows=Array.isArray(state.circleRows)?state.circleRows:[];
  rows.forEach(item=>{if(same(item?.id,circleId))item.banner_url=url||''});
  const current=byId(rows,circleId);
  if(current)current.banner_url=url||'';
  document.querySelectorAll('.circle-discovery-card').forEach(card=>{
    const href=String(card.getAttribute('href')||'');
    const expected='#/circles/'+encodeURIComponent(String(circleId))+'/home';
    if(href!==expected&&card.dataset.circleHref!==expected)return;
    const name=card.querySelector('.circle-card-content h3')?.textContent||'';
    circleBannerImage(card.querySelector('.circle-card-banner'),'circle-card-banner-image',url,name);
  });
  if(state.view==='circle-detail'&&same(state.activeCircleId,circleId)){
    circleBannerImage(document.querySelector('.circle-header-media'),'circle-header-banner-image',url,
      current?.name||'');
    const preview=$('#circleBannerPreview');
    if(preview){
      preview.src=url?circleBannerDisplayUrl(url):'';
      preview.dataset.persistedUrl=url||'';
      preview.classList.add('hidden');
    }
  }
}
function removeLateCircleBannerUpload(publicUrl){
  try{
    if(!sb||!publicUrl)return;
    const parsed=new URL(publicUrl,location.href);
    const marker='/community-media/';
    const index=parsed.pathname.indexOf(marker);
    if(index<0)return;
    const path=decodeURIComponent(parsed.pathname.slice(index+marker.length));
    if(!/(^|\/)circle-banners\//.test(path))return;
    void sb.storage.from('community-media').remove([path]).then(({error})=>{
      if(error)console.warn('[NEIS Circle banner late upload cleanup]',error);
    }).catch(error=>console.warn('[NEIS Circle banner late upload cleanup]',error));
  }catch(error){console.warn('[NEIS Circle banner cleanup URL]',error)}
}
async function saveCircleBannerFromCroppedFile(file,targetCircleId='',input=null,options={}){
  const quiet=!!options.quiet;
  if(!file)throw new Error(t('Choose a banner image first.','اختر صورة للغلاف أولًا.'));
  if(circleBannerUploadBusy)throw new Error(t('A Circle banner upload is already in progress.','يوجد رفع غلاف مجتمع جارٍ بالفعل.'));
  const circleId=String(targetCircleId||input?.dataset.circleId||state.activeCircleId||'').trim();
  if(!sb||!authUser)throw new Error(t('Sign in before uploading a Circle banner.','سجّل الدخول قبل رفع غلاف المجتمع.'));
  if(!circleId)throw new Error(t('Could not identify this Circle. Reopen the Circle and try again.','تعذر تحديد المجتمع. افتح المجتمع مرة أخرى وحاول مجددًا.'));
  const circle=byId(state.circleRows,circleId);
  if(!circle)throw new Error(t('This Circle is no longer available. Refresh and try again.','هذا المجتمع لم يعد متاحًا. حدّث الصفحة وحاول مجددًا.'));
  if(!(state.isAdmin||same(circle.owner_id,authUser.id)))
    throw new Error(t('Only the Circle creator or a site admin can change its banner.','يمكن لمنشئ المجتمع أو مسؤول المنصة فقط تغيير الغلاف.'));

  circleBannerUploadBusy=true;
  const previousUrl=circle.banner_url||'';
  let optimistic=false;
  let uploadTimedOut=false;
  let completedUploadUrl='';
  try{
    const uploader=window.uploadMedia;
    if(typeof uploader!=='function')
      throw new Error(t('The image uploader is not ready. Please try again.','أداة رفع الصور غير جاهزة. حاول مرة أخرى.'));
    circleBannerInputState(input,circleId,'uploading');
    if(!quiet)toast(t('Uploading Circle banner…','جارٍ رفع غلاف المجتمع…'));

    const uploadTask=Promise.resolve().then(()=>uploader.call(window,file,'circle-banners')).then(url=>{
      completedUploadUrl=url||'';
      if(uploadTimedOut&&completedUploadUrl)removeLateCircleBannerUpload(completedUploadUrl);
      return completedUploadUrl;
    });
    let uploadTimer=0;
    const uploadTimeout=new Promise((_,reject)=>{
      uploadTimer=setTimeout(()=>{
        uploadTimedOut=true;
        reject(new Error(t('The banner upload took too long. Check your connection and try again.','استغرق رفع الغلاف وقتًا أطول من اللازم. تحقق من الاتصال وحاول مرة أخرى.')));
      },CIRCLE_BANNER_UPLOAD_TIMEOUT);
    });
    let imageUrl='';
    try{imageUrl=await Promise.race([uploadTask,uploadTimeout]);}
    finally{clearTimeout(uploadTimer);}
    if(!imageUrl)throw new Error(t('The image upload did not complete. Please choose the image and try again.','لم يكتمل رفع الصورة. اختر الصورة وحاول مرة أخرى.'));

    // Reflect the new image immediately. Roll back the local view if saving
    // the banner URL in the database fails.
    applyCircleBannerState(circleId,imageUrl);
    optimistic=true;
    circleBannerInputState(input,circleId,'saving');
    const rpc=sb.rpc('update_circle_banner',{target_circle:circleId,banner_url_input:imageUrl});
    const {data,error}=await circleBannerTimeout(rpc,CIRCLE_BANNER_SAVE_TIMEOUT,
      t('Saving the Circle banner timed out. Please retry.','انتهت مهلة حفظ غلاف المجتمع. حاول مرة أخرى.'));
    if(error)throw error;

    let savedUrl=(Array.isArray(data)?data[0]:data)?.banner_url||'';
    if(!savedUrl){
      const check=await circleBannerTimeout(
        sb.from('circles').select('banner_url').eq('id',circleId).maybeSingle(),
        20000,
        t('The Circle saved the banner but confirmation timed out. Please reopen the Circle.','تم حفظ الغلاف لكن تأكيد العملية استغرق وقتًا طويلًا. أعد فتح المجتمع.')
      );
      if(check.error)throw check.error;
      savedUrl=check.data?.banner_url||'';
    }
    if(!savedUrl)
      throw new Error(t('The image was uploaded, but the Circle did not confirm the banner update. Please retry.','تم رفع الصورة، لكن تعذر تأكيد حفظ الغلاف على المجتمع. حاول مرة أخرى.'));
    applyCircleBannerState(circleId,savedUrl);
    if(!quiet)toast(t('Circle banner updated successfully.','تم تحديث غلاف المجتمع بنجاح.'));
    return true;
  }catch(error){
    if(optimistic)applyCircleBannerState(circleId,previousUrl);
    console.error('[NEIS Circle banner upload]',error);
    if(!quiet)toast(error?.message||safeError(error,'save this Circle banner'));
    return false;
  }finally{
    circleBannerUploadBusy=false;
    if(input){
      try{input.value='';}catch(_){}
      input.disabled=false;
    }
    if(!circleBannerCropPending)circleBannerInputState(input,circleId,'');
  }
}
async function handleCircleBannerFileSelection(input,file){
  if(!input)return;
  if(!file){input.value='';input.disabled=false;return}
  if(circleBannerCropPending||circleBannerUploadBusy){
    input.value='';
    input.disabled=false;
    toast(t('A Circle banner is already being prepared. Please wait for it to finish.','جارٍ تجهيز غلاف آخر. انتظر حتى تنتهي العملية.'));
    return;
  }
  const circleId=String(input.dataset?.circleId||state.activeCircleId||'').trim();
  circleBannerCropPending=true;
  circleBannerInputState(input,circleId,'preparing');
  try{
    const editor=window.NEISImageEditor;
    if(typeof editor?.editFile!=='function')
      throw new Error(t('The image editor is not ready. Please try again.','محرر الصور غير جاهز. حاول مرة أخرى.'));
    // The cropper stays open while the user adjusts the image; its own
    // decode/encode operations have bounded timeouts without timing out the user.
    const result=await editor.editFile(file,16/9,null,{outputFormat:'webp'});
    if(!result?.file)return;
    await saveCircleBannerFromCroppedFile(result.file,circleId,input);
  }catch(error){
    console.error('[NEIS Circle banner crop]',error);
    toast(error?.message||safeError(error,'prepare this Circle banner'));
  }finally{
    try{input.value='';}catch(_){}
    input.disabled=false;
    circleBannerCropPending=false;
    if(!circleBannerUploadBusy)circleBannerInputState(input,circleId,'');
  }
}
if(!window.__neisCircleBannerSelectBound){
  window.__neisCircleBannerSelectBound=true;
  // Capture the banner selection before the legacy cropper input listener.
  // The File-returning API avoids assigning to input.files/DataTransfer.
  document.addEventListener('change',event=>{
    const input=event.target;
    if(input?.id!=='circleBannerInput')return;
    const file=input.files?.[0]||null;
    event.stopImmediatePropagation();
    void handleCircleBannerFileSelection(input,file);
  },true);
}

function circleView(){
  const c=byId(state.circleRows,state.activeCircleId);
  if(!c)return blank(t('Circle not found','المجتمع غير موجود'),t('It may have been removed or is private.','ربما تمت إزالته أو أصبح خاصًا.'));
  const anonymousCircle=String(c.name||'').trim().toLocaleLowerCase()==='anonymous';
  if(anonymousCircle){
    const membershipKey=String(authUser?.id||'')+'|'+String(c.id);
    if(state.anonymousMembershipLoadedFor!==membershipKey){
      if(state.anonymousMembershipError)return '<section class="circle-panel"><b>'+t('Anonymous data could not load','تعذر تحميل بيانات Anonymous')+'</b><button type="button" class="secondary" data-anonymous-context-retry>'+t('Try again','إعادة المحاولة')+'</button></section>';
      if(!anonymousMembershipRequest)void ensureAnonymousCircleMembership(c.id);
      return '<section class="circle-panel"><div class="empty"><b>'+t('Loading Anonymous…','جارٍ تحميل Anonymous…')+'</b><span>'+t('Preparing your private Circle access.','جارٍ تجهيز وصولك الخاص إلى المجتمع.')+'</span></div></section>';
    }
  }
  const mine=membership(c.id),members=circleMembersFor(c),
    role=mine?.role||'visitor',
    roleLabel={owner:t('Owner','المالك'),admin:t('Admin','مشرف'),moderator:t('Moderator','منسق'),member:t('Member','عضو'),visitor:t('Visitor','زائر')}[role]||role,
    visibleMemberCount=anonymousCircle?Number(state.anonymousCircleMemberCount||members.length):members.length,
    memberWord=visibleMemberCount===1?t('member','عضو'):t('members','أعضاء');
  const anonymousManager=!!(anonymousCircle&&mine?.status==='active'&&(mine.role==='owner'||mine.role==='admin'));
  const joinedForHeader=anonymousCircle?['active','muted'].includes(mine?.status):mine?.status==='active';
  const tabs=anonymousCircle?[['chat',t('Chat','الدردشة')],...((anonymousManager||isMainAdminUser())?[['members',t('Members','الأعضاء')]]:[])]:[['home',t('Home','الرئيسية')],['chat',t('Chat','الدردشة')],['meetings',t('Meetings','الاجتماعات')],['members',t('Members','الأعضاء')],['about',t('About','حول')]];
  const isCreator=isCircleOwner(c.id,authUser?.id);
  const canEditBanner=!!(state.isAdmin||isCreator);
  const circleInitials=(c.name||'NC').split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()||'NC';
  const bannerImage=c.banner_url
    ?`<img class="circle-header-banner-image" src="${esc(c.banner_url)}" alt="${esc(c.name)}" loading="lazy" decoding="async">`
    :`<div class="circle-header-banner-placeholder" aria-label="${esc(c.name)}"><span>${esc(circleInitials)}</span></div>`;
  const bannerControls=canEditBanner
    ?`<button type="button" class="circle-banner-edit" data-circle-banner-edit="${esc(c.id)}" aria-label="${t(c.banner_url?'Change Circle banner':'Add Circle banner',c.banner_url?'تغيير غلاف المجتمع':'إضافة غلاف المجتمع')}" title="${t(c.banner_url?'Change banner':'Add banner',c.banner_url?'تغيير الغلاف':'إضافة غلاف')}"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 7.5h3l1.5-2h7l1.5 2h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></button><input id="circleBannerInput" class="hidden" type="file" accept="image/*" data-circle-id="${esc(c.id)}"><img id="circleBannerPreview" class="hidden" alt="">`
    :'';
  return `<section class="circle-hero circle-header-card"><div class="circle-header-media">${bannerImage}${bannerControls}</div><div class="circle-hero-copy circle-header-copy"><div class="identity-line"><h1>${esc(c.name)}</h1><span class="role-pill ${esc(role)}">${esc(roleLabel)}</span></div><p class="circle-header-description">${esc(c.description||t('A space for students to connect and share ideas.','مساحة للطلاب للتواصل ومشاركة الأفكار.'))}</p><div class="profile-stats circle-header-meta"><span><b>${visibleMemberCount}</b>${memberWord}</span><span>${esc(c.category)}</span><span>${c.privacy==='private'?t('Private','خاص'):t('Public','عام')}</span></div></div><div class="profile-hero-actions circle-header-actions">${joinedForHeader?(anonymousCircle?'':circlePinControl(c.id)):''}${joinedForHeader?(role==='owner'&&(!anonymousCircle||canManageCircle(c.id))?`<button class="primary" data-circle-tab="members">${t('Manage Circle','إدارة المجتمع')}</button>`:`<button class="secondary" data-v6-circle-leave="${c.id}">${t('Leave','مغادرة')}</button>`):`<button class="primary" data-v6-circle-join="${c.id}">${c.privacy==='private'?t('Join with key','الانضمام بالمفتاح'):t('Join','انضمام')}</button>`}<button class="secondary" data-share-circle="${c.id}">${t('Share','مشاركة')}</button><button class="secondary" data-report-target="circle" data-report-id="${c.id}" aria-label="${t('More options','خيارات إضافية')}" title="${t('More options','خيارات إضافية')}">•••</button></div></section><div class="tabs circle-tabs">${tabs.map(([v,l])=>`<button class="${state.circleTab===v?'active':''}" data-circle-tab="${v}">${l}</button>`).join('')}</div>${circleTabContent(c,mine,members)}`;
}

let anonymousIdentityPickerCircle='';
async function openAnonymousIdentityPicker(circleId){
  if(!circleId||!sb||!authUser)return;
  if(anonymousIdentityPickerCircle===String(circleId))return;
  anonymousIdentityPickerCircle=String(circleId);
  state.anonymousIdentityPickerPending=true;
  const {data,error}=await sb.rpc('neis_anonymous_identity_options');
  if(error||!Array.isArray(data)||!data.length){
    state.anonymousIdentityPickerPending=false;
    anonymousIdentityPickerCircle='';
    toast(error?safeError(error,'load anonymous ID choices'):t('No anonymous IDs are available.','لا توجد معرّفات مستعارة متاحة.'));
    return;
  }
  const choices=data.slice(0,6);
  const isExisting=choices.length===1;
  const buttons=choices.map(id=>'<button type="button" class="anonymous-id-choice" data-anonymous-id-choice="'+esc(id)+'"><span>'+esc(id)+'</span></button>').join('');
  const title=t(isExisting?'Your permanent Anonymous ID':'Choose your Anonymous ID','اختَر معرّفك المستعار');
  const copy=t(isExisting?'This ID stays yours even if you leave and rejoin.':'Choose one ID. It cannot be changed later, even after leaving and rejoining.','سيظل هذا المعرّف خاصًا بك حتى لو غادرت وعدت للانضمام. ولا يمكن تغييره لاحقًا.');
  openModal('<div class="modal-head"><div><h2>'+esc(title)+'</h2><p>'+esc(copy)+'</p></div><button class="close" data-anonymous-id-cancel>×</button></div><div class="anonymous-id-choice-grid">'+buttons+'</div>');
  $$('[data-anonymous-id-cancel]').forEach(button=>button.onclick=()=>{closeModal();state.anonymousIdentityPickerPending=false;anonymousIdentityPickerCircle=''});
  $$('[data-anonymous-id-choice]').forEach(button=>button.onclick=async()=>{
    const id=button.getAttribute('data-anonymous-id-choice');
    $$('[data-anonymous-id-choice]').forEach(item=>item.disabled=true);
    const {data:chosen,error:chooseError}=await sb.rpc('neis_anonymous_identity_choose',{p_anonymous_id:id});
    if(chooseError||!chosen){
      $$('[data-anonymous-id-choice]').forEach(item=>item.disabled=false);
      toast(chooseError?safeError(chooseError,'save anonymous ID'):t('That ID is no longer available. Refresh your choices.','هذا المعرّف لم يعد متاحًا. حدّث الاختيارات.'));
      return;
    }
    state.anonymousIdentityId=String(chosen);
    if(state.anonymousOwnMembershipRow&&same(state.anonymousOwnMembershipRow.circle_id,circleId)&&same(state.anonymousOwnMembershipRow.user_id,authUser.id))state.anonymousOwnMembershipRow.anonymous_id=String(chosen);
    state.anonymousChatAccessDenied=false;
    state.anonymousIdentityReadyCircleId=String(circleId);
    state.anonymousIdentityReadyUserId=String(authUser.id);
    state.anonymousIdentityPickerPending=false;
    anonymousIdentityPickerCircle='';
    closeModal();
    render();
  });
}
document.addEventListener('click',event=>{
  const button=event.target?.closest?.('[data-anonymous-identity-start]');
  if(!button)return;
  event.preventDefault();
  void openAnonymousIdentityPicker(button.getAttribute('data-anonymous-identity-start'));
});
let anonymousDirectoryLoadPromise=null;
async function loadAnonymousCircleDirectory(circleId){
  if(!circleId||!sb||!authUser)return;
  if(anonymousDirectoryLoadPromise)return anonymousDirectoryLoadPromise;
  state.anonymousCircleDirectoryLoading=true;
  anonymousDirectoryLoadPromise=(async()=>{
    const {data,error}=await sb.rpc('neis_anonymous_member_directory');
    if(error){
      state.anonymousCircleDirectoryError=error;
      state.anonymousCircleDirectory=[];
      state.anonymousCircleDirectoryCircleId=String(circleId);
      console.warn('[NEIS Anonymous member directory]',error);
    }else{
      state.anonymousCircleDirectory=data||[];
      state.anonymousCircleDirectoryError=null;
      state.anonymousCircleDirectoryCircleId=String(circleId);
    }
    state.anonymousCircleDirectoryLoading=false;
    if(state.view==='circle-detail'&&same(state.activeCircleId,circleId)&&state.circleTab==='members')render();
  })();
  try{await anonymousDirectoryLoadPromise}finally{anonymousDirectoryLoadPromise=null}
}
async function refreshAnonymousCircleDirectory(){
  const circleId=state.activeCircleId;
  state.anonymousCircleDirectoryCircleId='';
  await loadAnonymousCircleDirectory(circleId);
}
if(!window.__NEISAnonymousMainLookupBound){
  window.__NEISAnonymousMainLookupBound=true;
  document.addEventListener('click',async event=>{
    const button=event.target?.closest?.('[data-anonymous-main-lookup]');
    if(!button||!isMainAdminUser())return;
    const input=document.querySelector('[data-anonymous-main-lookup-id]');
    const result=document.querySelector('[data-anonymous-main-lookup-result]');
    const id=String(input?.value||'').trim();
    if(!/^[0-9]{3}$/.test(id)){toast(t('Enter a three-digit ID.','أدخل معرّفًا من ثلاثة أرقام.'));return;}
    button.disabled=true;
    const {data,error}=await sb.rpc('neis_main_admin_lookup_anonymous_id',{p_anonymous_id:id});
    button.disabled=false;
    if(error||!data){
      if(result)result.innerHTML='<div class="empty">'+esc(t('No account was found for this ID.','لم يتم العثور على حساب لهذا المعرّف.'))+'</div>';
      if(error)console.warn('[NEIS Anonymous main-admin lookup]',error);
      return;
    }
    const profile=data.profile||{};
    const fields=[
      [t('Name','الاسم'),profile.full_name],
      [t('Username','اسم المستخدم'),profile.username?('@'+profile.username):''],
      [t('Email','البريد الإلكتروني'),data.email],
      [t('Grade','الصف'),profile.grade],
      [t('Branch','الفرع'),profile.branch],
      [t('Campus','المدرسة'),profile.campus],
      [t('Account ID','معرّف الحساب'),data.user_id]
    ].filter(item=>item[1]);
    if(result)result.innerHTML='<div class="anonymous-lookup-result">'+fields.map(item=>'<div><small>'+esc(item[0])+'</small><b>'+esc(String(item[1]))+'</b></div>').join('')+'</div>';
  });
}
if(!window.__NEISAnonymousMemberActionsBound){
  window.__NEISAnonymousMemberActionsBound=true;
  document.addEventListener('change',async event=>{
    const select=event.target?.closest?.('[data-anonymous-member-role]');
    if(!select)return;
    const id=select.getAttribute('data-anonymous-member-role');
    const role=select.value;
    select.disabled=true;
    const {error}=await sb.rpc('neis_anonymous_member_set_role',{p_anonymous_id:id,p_role:role});
    if(error){toast(t('Could not update this member.','تعذر تحديث العضو.'));console.error('[NEIS Anonymous role update]',error)}
    else toast(t('Member role updated.','تم تحديث صلاحية العضو.'));
    await refreshAnonymousCircleDirectory();
  });
  document.addEventListener('click',async event=>{
    const button=event.target?.closest?.('[data-anonymous-member-remove]');
    if(!button)return;
    const id=button.getAttribute('data-anonymous-member-remove');
    if(!confirm(t('Remove this member from Anonymous? Their ID will remain reserved.','هل تريد إزالة هذا العضو من Anonymous؟ سيظل المعرّف محفوظًا له.')))return;
    button.disabled=true;
    const {error}=await sb.rpc('neis_anonymous_member_remove',{p_anonymous_id:id});
    if(error){toast(t('Could not remove this member.','تعذرت إزالة العضو.'));console.error('[NEIS Anonymous member removal]',error)}
    else toast(t('Member removed. Their ID remains reserved.','تمت إزالة العضو وسيظل معرّفه محفوظًا.'));
    await refreshAnonymousCircleDirectory();
  });
}

function circleMemberSearchMarkup(placeholder,label){
 return '<div class="circle-member-search-wrap"><form class="circle-member-search-form" data-circle-member-search-form role="search"><svg class="circle-member-search-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8" fill="none" stroke="currentColor" stroke-width="1.8"></circle><path d="m16 16 4.3 4.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"></path></svg><input type="search" class="circle-member-search" data-circle-member-search autocomplete="off" placeholder="'+esc(placeholder)+'" aria-label="'+esc(label)+'"><button type="submit" class="circle-member-search-submit" data-circle-member-search-submit>'+t('Search','بحث')+'</button></form></div>';
}
function applyCircleMemberDirectorySearch(form){
 const directory=form?.closest?.('[data-circle-members-directory]');
 const list=directory?.querySelector?.('[data-circle-member-search-results]');
 const input=form?.querySelector?.('[data-circle-member-search]');
 if(!list||!input)return;
 const query=String(input.value||'').normalize('NFKC').trim().toLocaleLowerCase();
 const rows=Array.from(list.querySelectorAll(':scope > .result-row'));
 let visible=0;
 rows.forEach(row=>{
  const haystack=String(row.textContent||'').normalize('NFKC').toLocaleLowerCase();
  const matches=!query||haystack.includes(query);
  row.hidden=!matches;
  if(matches)visible++;
 });
 let empty=list.querySelector(':scope > .circle-member-search-empty');
 if(query&&rows.length&&!visible){
  if(!empty){
   empty=document.createElement('div');
   empty.className='empty circle-member-search-empty';
   empty.textContent=state.lang==='ar'?'لا يوجد عضو مطابق.':'No matching members.';
   list.appendChild(empty);
  }
 }else if(empty)empty.remove();
}
if(!window.__NEISCircleMemberSearchBound){
 window.__NEISCircleMemberSearchBound=true;
 document.addEventListener('input',event=>{
  const input=event.target?.closest?.('[data-circle-member-search]');
  if(input)applyCircleMemberDirectorySearch(input.closest('[data-circle-member-search-form]'));
 });
 document.addEventListener('submit',event=>{
  const form=event.target?.closest?.('[data-circle-member-search-form]');
  if(!form)return;
  event.preventDefault();
  applyCircleMemberDirectorySearch(form);
 });
}

function circleTabContent(c,mine,members){
  const anonymousCircle=String(c?.name||'').trim().toLocaleLowerCase()==='anonymous';
  const allPosts=state.posts.filter(p=>same(p.circle_id,c.id)),posts=allPosts,filteredMembers=members;
  if(anonymousCircle){
    const anonymousManager=!!(mine?.status==='active'&&(mine.role==='owner'||mine.role==='admin'));
    const canViewAnonymousAdmin=anonymousManager||isMainAdminUser();
    if(state.circleTab==='members'&&canViewAnonymousAdmin){
      if(anonymousManager&&String(state.anonymousCircleDirectoryCircleId||'')!==String(c.id)&&!state.anonymousCircleDirectoryLoading){setTimeout(()=>loadAnonymousCircleDirectory(c.id),0);}
      const rows=anonymousManager&&String(state.anonymousCircleDirectoryCircleId||'')===String(c.id)?(state.anonymousCircleDirectory||[]):[];
      const anonymousSearchInput=anonymousManager?circleMemberSearchMarkup(t('Search by ID…','ابحث بالمعرّف…'),t('Search by ID','ابحث بالمعرّف')):'';
      const list=anonymousManager?(rows.length?rows.map(row=>`<div class="result-row"><div class="anonymous-member-id">${esc(row.anonymous_id)}</div><div><h3>${esc(row.anonymous_id)}</h3><p>${esc(row.status||'active')}</p></div><div class="identity-line"><span class="role-pill ${esc(row.role)}">${esc(row.role)}</span>${row.is_protected?'':`<select data-anonymous-member-role="${esc(row.anonymous_id)}"><option value="member" ${row.role==='member'?'selected':''}>Member</option><option value="admin" ${row.role==='admin'?'selected':''}>Admin</option></select><button class="secondary danger" data-anonymous-member-remove="${esc(row.anonymous_id)}">${t('Remove','إزالة')}</button>`}</div></div>`).join(''):state.anonymousCircleDirectoryLoading?blank(t('Loading members…','جارٍ تحميل الأعضاء…'),t('Only anonymous IDs are shown here.','تظهر المعرّفات المستعارة فقط.')):blank(t('No members found','لا يوجد أعضاء'),t('Only anonymous IDs are shown here.','تظهر المعرّفات المستعارة فقط.'))):'';
      const lookupPanel=isMainAdminUser()?`<section class="anonymous-main-lookup"><h3>${t('Main admin lookup','بحث الأدمن الرئيسي')}</h3><div class="anonymous-main-lookup-form"><input type="text" inputmode="numeric" maxlength="3" data-anonymous-main-lookup-id placeholder="${t('Three-digit ID','المعرّف المكوّن من 3 أرقام')}" aria-label="${t('Anonymous ID','المعرّف المستعار')}"><button class="secondary" data-anonymous-main-lookup>${t('Look up','بحث')}</button></div><div data-anonymous-main-lookup-result></div></section>`:'';
      const anonymousDirectory=anonymousManager?`<section class="circle-members-directory" data-circle-members-directory>${anonymousSearchInput}<div class="result-list" data-circle-member-search-results>${list}</div></section>`:'';
      return `<div class="page-title"><div><h2>${t(anonymousManager?'Members':'Main admin lookup',anonymousManager?'الأعضاء':'بحث الأدمن الرئيسي')}</h2><p>${anonymousManager?rows.length+' '+t('active members','عضو نشط'):t('Only the primary admin can resolve an ID.','الأدمن الرئيسي فقط يمكنه كشف الهوية.')}</p></div></div>${anonymousDirectory}${lookupPanel}`;
    }
    if(state.anonymousChatAccessDenied)return blank(t('Your Anonymous access was removed','تمت إزالة وصولك إلى Anonymous'),t('Your messages are no longer available in this session. You can request to join again.','لم تعد رسائلك متاحة في هذه الجلسة. يمكنك طلب الانضمام مجددًا.'));
    if(!mine||!['active','muted'].includes(mine.status))return blank(t('Join Anonymous first','انضم إلى Anonymous أولًا'),t('Join this Circle to receive your permanent three-digit ID.','انضم إلى المجتمع لتحصل على معرّفك الدائم المكوّن من ثلاثة أرقام.'));
    if(!same(state.anonymousIdentityReadyCircleId,c.id)||!same(state.anonymousIdentityReadyUserId,authUser?.id)){
      if(!state.anonymousIdentityPickerPending)setTimeout(()=>openAnonymousIdentityPicker(c.id),0);
      return '<section class="circle-panel anonymous-identity-setup"><h2>'+t('Choose your Anonymous ID','اختَر معرّفك المستعار')+'</h2><p>'+t('Your three-digit ID is permanent and cannot be changed.','معرّفك المكوّن من ثلاثة أرقام دائم ولا يمكن تغييره.')+'</p><button class="primary" data-anonymous-identity-start="'+esc(c.id)+'">'+t('Show my ID choices','اعرض اختيارات المعرّف')+'</button></section>';
    }
    return state.circleTab==='chat'?renderAnonymousChatView(c,mine,members):blank(t('Anonymous chat only','دردشة Anonymous فقط'),t('This Circle is limited to its anonymous chat.','هذا المجتمع مخصص للدردشة المجهولة فقط.'));
  }

  if(state.circleTab==='home'){setTimeout(()=>loadCirclePolls(c.id,{rerender:!circlePollStore.loaded||!same(circlePollStore.circleId,c.id)}),0);return `<div class="circle-home-dashboard"><div class="circle-home-main"><div class="composer-bar">${profileAvatar(profileData(authUser.id))}<button ${mine?.status==='active'?'data-circle-compose':''}>${mine?.status==='active'?t('Start a discussion or poll in this Circle…','ابدأ نقاشًا أو تصويتًا في هذا المجتمع…'):t('Join to participate','انضم للمشاركة')}</button>${mine?.status==='active'?'<button class="compose" data-circle-compose aria-label="'+t('Create post','إنشاء منشور')+'">+</button>':''}</div><div class="feed circle-home-feed" style="margin-top:16px">${posts.length?posts.map(circlePostCard).join(''):emptyState(t('No Circle posts yet','لا توجد منشورات بعد'),mine?.status==='active'?t('Start the first discussion.','ابدأ أول نقاش.'):t('Join to follow the conversation.','انضم لمتابعة النقاش.'))}</div></div><aside class="side-card circle-members-side-card"><h3>${t('Circle members','أعضاء المجتمع')}</h3><div class="circle-members-side-list">${members.length?members.map(circleMemberSideItem).join(''):blank(t('No members yet','لا يوجد أعضاء بعد'),t('Members will appear here.','سيظهر الأعضاء هنا.'))}</div></aside></div>`;}
  if(state.circleTab==='chat'){setTimeout(()=>{loadCircleHistory(c.id);loadCirclePinnedMessages(c.id)},0);const msgs=state.circleMessages.filter(m=>same(m.circle_id,c.id)&&!m.deleted_at),pinnedHtml=circlePinnedPanelInner(c.id);setTimeout(()=>scheduleCirclePinExpiryRefresh(c.id),0);return `<section class="circle-panel circle-chat dm-like-circle-chat"><div class="chat-head circle-chat-head"><button class="round-btn circle-chat-back" data-circle-tab="home" aria-label="${t('Back to Circle','العودة للمجتمع')}">←</button><div class="circle-chat-mark">${esc(initials(c.name)||'C')}</div><div class="circle-chat-title"><b>${esc(c.name)}</b><small>${t('Circle chat','دردشة المجتمع')} · ${members.length} ${t('members','أعضاء')}</small></div></div><div class="circle-pinned-panel ${pinnedHtml?'':'hidden'}" id="circlePinnedMessages">${pinnedHtml}</div><div class="chat-flow" id="circleChatFlow">${msgs.length?msgs.map((m,i)=>circleMessageBubble(m,msgs[i-1])).join(''):emptyState(t('No messages yet','لا توجد رسائل بعد'),t('Send the first message.','أرسل أول رسالة.'))}</div>${circleReplyComposer(c.id)}${mine?.status==='active'&&mine.status!=='muted'?`<form class="chat-form" id="circleChatForm"><button type="button" class="chat-emoji-toggle" data-chat-emoji-toggle="circle" aria-label="${t('Add emoji','إضافة إيموجي')}">☺</button><textarea id="circleChatInput" rows="1" required maxlength="4000" autocomplete="off" placeholder="${t('Write a message…','اكتب رسالة…')}" dir="auto">${esc(getCircleDraft(c.id))}</textarea><button type="submit" data-chat-send aria-label="${t('Send','إرسال')}">→</button><div class="chat-emoji-popover hidden" data-chat-emoji-popover="circle">${emojiPickerMarkup('data-chat-emoji-choice')}</div></form>`:`<div class="empty"><b>${t('Members only','للأعضاء فقط')}</b><span>${t('Join the Circle to chat.','انضم للمجتمع للمشاركة في الدردشة.')}</span></div>`}</section>`}
  if(state.circleTab==='meetings'){const meetings=state.circleMeetings.filter(m=>same(m.circle_id,c.id)&&!m.cancelled_at);return `<div class="page-title"><div><h2>${t('Online meetings','الاجتماعات الأونلاين')}</h2><p>${t('Secure in-browser video rooms powered by LiveKit.','غرف فيديو آمنة داخل المنصة عبر LiveKit.')}</p></div>${canModerateCircle(c.id)?`<button class="primary" data-new-meeting>${t('+ Schedule meeting','+ جدولة اجتماع')}</button>`:''}</div>${state.dataErrors.meetings?`<div class="error-state"><b>${t('Meetings could not refresh.','تعذر تحديث الاجتماعات.')}</b><span>${t('Your last loaded meetings are still shown. Try again.','تظل آخر اجتماعات تم تحميلها ظاهرة. حاول مرة أخرى.')}</span><button class="secondary" data-retry-meetings>${t('Try again','إعادة المحاولة')}</button></div>`:''}<div class="meeting-grid">${meetings.length?meetings.map(meetingCard).join(''):!state.dataErrors.meetings?emptyState(t('No meetings yet','لا توجد اجتماعات بعد'),canModerateCircle(c.id)?t('Schedule the first meeting.','جدول أول اجتماع.'):t('Circle moderators schedule meetings here.','يقوم مشرفو المجتمع بجدولة الاجتماعات هنا.')):''}</div>`}
  if(state.circleTab==='members'){
    const canSearchMembers=canManageCircle(c.id);
    const memberRows=filteredMembers.length?filteredMembers.map(m=>`<div class="result-row">${profileAvatar(m.profile||profileData(m.user_id))}<div><h3><button class="author-link" data-open-profile="${m.user_id}">${esc(m.profile?.full_name||'Student')}</button></h3><p>${window.NEISI18N?.usernameMarkup(m.profile?.username||'student')||('<bdi dir="ltr">@'+esc(m.profile?.username||'student')+'</bdi>')} · ${esc(window.NEISI18N?.formatGrade(m.profile?.grade||'',state.lang)??m.profile?.grade??'')} · ${esc(window.NEISI18N?.formatBranch(m.profile?.branch||'',state.lang)??m.profile?.branch??'')}</p></div><div class="identity-line"><span class="role-pill ${m.role}">${esc(m.role)}</span>${canSearchMembers&&!same(m.user_id,authUser.id)&&m.role!=='owner'?`<select data-member-role="${m.user_id}"><option value="member" ${m.role==='member'?'selected':''}>Member</option><option value="moderator" ${m.role==='moderator'?'selected':''}>Moderator</option><option value="admin" ${m.role==='admin'?'selected':''}>Admin</option></select><button class="secondary danger" data-remove-member="${m.user_id}">${t('Remove','إزالة')}</button>`:''}</div></div>`).join(''):emptyState(t('No members yet','لا يوجد أعضاء بعد'),t('Members will appear here.','سيظهر الأعضاء هنا.'));
    const resultList=`<div class="result-list" data-circle-member-search-results>${memberRows}</div>`;
    const membersContent=canSearchMembers?`<section class="circle-members-directory" data-circle-members-directory>${circleMemberSearchMarkup(t('Search members…','ابحث عن الأعضاء…'),t('Search members','ابحث عن الأعضاء'))}${resultList}</section>`:resultList;
    return `<div class="page-title"><div><h2>${t('Members','الأعضاء')}</h2><p>${filteredMembers.length} ${t('active members','عضو نشط')}</p></div></div>${membersContent}`;
  }
  return `<section class="circle-panel circle-about"><header class="circle-about-head"><h2>${t('About this Circle','حول هذا المجتمع')}</h2><p>${esc(c.description||t('A student community for learning and collaboration.','مجتمع طلابي للتعلم والتعاون.'))}</p></header><dl class="circle-facts"><div class="circle-fact"><dt>${t('Category','التصنيف')}</dt><dd>${esc(c.category)}</dd></div><div class="circle-fact"><dt>${t('Privacy','الخصوصية')}</dt><dd>${c.privacy==='private'?t('Private','خاص'):t('Public','عام')}</dd></div><div class="circle-fact"><dt>${t('Owner','المالك')}</dt><dd>${esc(profileData(c.owner_id).full_name||'Student')}</dd></div></dl>${canManageCircle(c.id)?`<div class="circle-management"><div><h3>${t('Circle management','إدارة المجتمع')}</h3><p>${t('Manage roles from Members, or permanently delete this Circle and its community data.','أدر الأدوار من تبويب الأعضاء، أو احذف هذا المجتمع وبياناته نهائيًا.')}</p></div><button class="secondary danger" data-delete-circle="${c.id}">${t('Delete Circle','حذف المجتمع')}</button></div>`:''}</section>`
}

function meetingInviteLink(m){return `${location.origin}${location.pathname}#/circles/${encodeURIComponent(m.circle_id)}/meetings?meeting=${encodeURIComponent(m.id)}`}
async function copyMeetingInvite(m){if(!m)return;const link=meetingInviteLink(m);try{await navigator.clipboard.writeText(link);toast(t('Meeting invitation link copied.','تم نسخ رابط دعوة الاجتماع.'))}catch{window.prompt(t('Copy meeting invitation link','انسخ رابط دعوة الاجتماع'),link)}}

function meetingCard(m){const d=new Date(m.starts_at),day=new Intl.DateTimeFormat(state.lang==='ar'?'ar-EG':'en-GB',{day:'2-digit'}).format(d),month=new Intl.DateTimeFormat(state.lang==='ar'?'ar-EG':'en-GB',{month:'short'}).format(d),manageable=same(m.creator_id,authUser.id)||canModerateCircle(m.circle_id),canJoin=membership(m.circle_id)?.status==='active'||state.isAdmin,ended=!!m.ended_at,endAt=d.getTime()+Number(m.duration_minutes||60)*60000,live=!ended&&Date.now()>=d.getTime()&&Date.now()<endAt,status=ended?t('Ended','انتهى'):live?t('Live','مباشر'):t('Upcoming','قادم');return `<article class="meeting-card ${ended?'ended':''}" data-meeting-card="${esc(m.id)}"><time class="meeting-date" datetime="${esc(m.starts_at)}"><b>${day}</b><span>${month}</span></time><div><div class="meeting-card-title"><h3>${esc(m.title)}</h3><span class="status-pill ${live?'live':''}">${status}</span></div><p>${esc(m.description||t('Circle video meeting','اجتماع فيديو للمجتمع'))}</p><p>${when(m.starts_at)} · ${m.duration_minutes} ${t('min','دقيقة')} · ${t('by','بواسطة')} ${esc(m.creator?.full_name||profileData(m.creator_id).full_name)}</p><div class="meeting-actions">${canJoin&&!ended?`<button class="primary" data-join-meeting="${m.id}">${t('Join meeting','دخول الاجتماع')}</button>`:!canJoin&&!ended?`<button class="secondary" data-v6-circle-join="${m.circle_id}">${t('Join Circle to attend','انضم للمجتمع للحضور')}</button>`:''}<button class="secondary" data-copy-meeting-invite="${m.id}">${t('Invite link','رابط الدعوة')}</button>${manageable&&!ended&&live?`<button class="secondary danger" data-end-meeting="${m.id}">${t('End meeting','إنهاء الاجتماع')}</button>`:''}${manageable&&!live?`<button class="secondary danger" data-delete-meeting="${m.id}">${t('Delete','حذف')}</button>`:''}</div></div></article>`}
function circleMessageBubble(m,previous){
  const mine=same(m.sender_id,authUser.id),manageable=mine||canModerateCircle(m.circle_id),grouped=previous&&same(previous.sender_id,m.sender_id)&&(new Date(m.created_at)-new Date(previous.created_at)<300000),quoted=m.reply_to_id?state.circleMessages.find(x=>same(x.id,m.reply_to_id)):null,sender={...profileData(m.sender_id),...(m.profile||{})},pinned=circleMessagePinActive(m);
  const quote=quoted?(()=>{const qp={...profileData(quoted.sender_id),...(quoted.profile||{})};return `<div class="message-reply-quote" role="button" tabindex="0" data-circle-reply-jump="${esc(quoted.id)}" aria-label="${t('Go to original message','الانتقال إلى الرسالة الأصلية')}"><b>${esc(qp?.full_name||t('Student','طالب'))}</b><span dir="auto">${esc(quoted.deleted_at?t('Message deleted','تم حذف الرسالة'):(window.NEISCircleVoiceMessages?.displayLabel?.(quoted.body)||quoted.body)||t('Message','رسالة'))}</span></div>`})():'';
  const sharedCard=m.deleted_at?'':sharedChatContentCard(m);
  return `<div class="chat-message circle-message ${mine?'mine':''} ${grouped?'grouped':''} ${m.deleted_at?'deleted':''} ${pinned?'is-pinned':''}" data-message-id="${esc(m.id)}" data-circle-message-id="${esc(m.id)}" data-message-deletable="${manageable?'1':'0'}" data-message-pinnable="${canPinCircleMessage(m.circle_id)&&!m.deleted_at?'1':'0'}">${circleChatAvatar(sender)}<div class="circle-message-stack">${!mine&&!grouped?`<button class="circle-message-author author-link" data-open-profile="${m.sender_id}">${esc(sender?.full_name||t('Student','طالب'))}</button>`:''}<span class="bubble ${mine?'mine':''}">${quote}<span class="message-text" dir="auto">${m.deleted_at?t('Message deleted','تم حذف الرسالة'):safeChatLinks(m.body)}</span>${sharedCard}<time>${when(m.created_at)}${m.edited_at?` · ${t('edited','معدلة')}`:''}${pinned?` · 📌 ${t('pinned','مثبتة')}`:''}</time><div class="message-reactions">${m.deleted_at?'':messageReactionChips('circle',m.id)}</div>${!m.deleted_at?`<button type="button" class="message-actions-trigger" data-message-actions-trigger aria-label="${t('Message actions','خيارات الرسالة')}">•••</button>`:''}</span></div></div>`
}
window.NEISCircleVoiceChatBridge={
  async sendVoiceMessage({blob,durationMs,mimeType}={}){
    const circleId=state.activeCircleId,userId=authUser?.id;
    if(!sb||!userId||!circleId||state.view!=='circle-detail'||state.circleTab!=='chat')throw new Error('Circle chat is no longer active');
    const member=(state.circleMembers||[]).find(row=>same(row.circle_id,circleId)&&same(row.user_id,userId));
    if(!member||member.status!=='active')throw new Error('An active Circle membership is required');
    if(!(blob instanceof Blob)||!window.NEISCircleVoiceMessages?.encodeBody)throw new Error('Voice recording is unavailable');
    const baseMime=String(mimeType||blob.type||'audio/webm').split(';')[0];
    const ext=baseMime==='audio/mp4'?'m4a':baseMime==='audio/ogg'?'ogg':'webm';
    const randomId=window.crypto?.randomUUID?.()||'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,ch=>{const r=Math.random()*16|0;return(ch==='x'?r:(r&3|8)).toString(16)});
    const path=userId+'/'+circleId+'/'+randomId+'.'+ext;
    const chatForm=$('#circleChatForm');
    if(!chatForm)throw new Error('Circle composer is unavailable');
    if(chatForm.dataset.sending==='1')throw new Error('A Circle message is already being sent');
    const sendButton=chatForm.querySelector('[data-chat-send]');
    chatForm.dataset.sending='1';if(sendButton)sendButton.disabled=true;
    const reply=activeCircleReply();
    let uploaded=false;
    try{
      const upload=await sb.storage.from('circle-audio').upload(path,blob,{contentType:baseMime,cacheControl:'3600',upsert:false});
      if(upload.error)throw upload.error;
      uploaded=true;
      const body=window.NEISCircleVoiceMessages.encodeBody({bucket:'circle-audio',path,durationMs,mimeType:baseMime,bytes:blob.size});
      const result=await sb.from('circle_messages').insert({
        circle_id:circleId,
        sender_id:userId,
        body,
        reply_to_id:reply?.id||null
      }).select(chatFields.circleMessage).single();
      if(result.error)throw result.error;
      const message={...result.data,profile:profileData(userId)};
      if(!state.circleMessages.some(item=>same(item.id,message.id)))state.circleMessages.push(message);
      state.circleMessages.sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
      if(reply&&state.circleReplyTo&&same(state.circleReplyTo.circleId,circleId)&&same(state.circleReplyTo.messageId,reply.id))clearCircleReplyTarget();
      if(state.view==='circle-detail'&&state.circleTab==='chat'&&same(state.activeCircleId,circleId)){
        const flow=$('#circleChatFlow');
        if(flow&&!flow.querySelector('[data-message-id="'+CSS.escape(String(message.id))+'"]')){
          const before=state.circleMessages.filter(item=>same(item.circle_id,circleId)&&!item.deleted_at&&!same(item.id,message.id)).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at)).at(-1);
          flow.insertAdjacentHTML('beforeend',circleMessageBubble(message,before));
          flow.scrollTop=flow.scrollHeight;
          bindV6(flow);
          scrollActiveCircleChatToBottom();
        }
        syncCirclePinnedPanel(circleId);
      }
      return message;
    }catch(error){
      if(uploaded)await sb.storage.from('circle-audio').remove([path]).catch(()=>{});
      throw error;
    }finally{
      chatForm.dataset.sending='';
      if(sendButton)sendButton.disabled=false;
    }
  },
  async createPlaybackUrl(path){
    if(typeof path!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webm|m4a|ogg)$/i.test(path))throw new Error('Invalid voice attachment path');
    const {data,error}=await sb.storage.from('circle-audio').createSignedUrl(path,600);
    if(error||!data?.signedUrl)throw error||new Error('Could not create a secure playback link');
    return data.signedUrl;
  },
  async removeAttachment(path){
    if(typeof path!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webm|m4a|ogg)$/i.test(path))return false;
    const {error}=await sb.storage.from('circle-audio').remove([path]);
    if(error)throw error;
    return true;
  }
};

function confirmAction(title,copy){return new Promise(resolve=>{openModal(`<div class="modal-head"><div><h2>${esc(title)}</h2><p>${esc(copy)}</p></div><button class="close" data-confirm-no>×</button></div><p class="confirm-copy">${t('This action is saved to the database and cannot be undone.','سيُحفظ هذا الإجراء في قاعدة البيانات ولا يمكن التراجع عنه.')}</p><div class="modal-actions"><button class="secondary" data-confirm-no>${t('Cancel','إلغاء')}</button><button class="primary danger" data-confirm-yes>${t('Delete','حذف')}</button></div>`);$$('[data-confirm-no]').forEach(b=>b.onclick=()=>{closeModal();resolve(false)});$('[data-confirm-yes]').onclick=()=>{closeModal();resolve(true)}})}
async function removeMediaUrl(url){if(!url)return;const marker='/storage/v1/object/public/community-media/',i=url.indexOf(marker);if(i<0)return;const path=decodeURIComponent(url.slice(i+marker.length));if(path)await sb.storage.from('community-media').remove([path])}
async function deletePost(id){const p=byId(state.posts,id);if(!p||!await confirmAction(t('Delete post?','حذف المنشور؟'),p.title))return;const {error}=await sb.from('posts').delete().eq('id',id);if(error){toast(safeError(error,'delete this post'));return}handlePostRealtime({eventType:'DELETE',old:{id:p.id}});for(const url of postImages(p))await removeMediaUrl(url);toast(t('Post deleted.','تم حذف المنشور.'))}
async function deleteGalleryItem(id){const g=byId(state.gallery,id);if(!g||!await confirmAction(t('Delete gallery item?','حذف عنصر المعرض؟'),(g.caption_en||g.caption_ar||t('This image','هذه الصورة'))))return;const {error}=await sb.from('gallery_items').delete().eq('id',id);if(error){toast(safeError(error,'delete this gallery item'));return}state.gallery=state.gallery.filter(item=>!same(item.id,id));window.NEISSecondaryData?.invalidate?.('gallery');window.NEISSecondaryData?.seed?.('gallery',state.gallery);await removeMediaUrl(g.image_url);render();toast(t('Gallery item deleted.','تم حذف عنصر المعرض.'))}
async function deleteArticle(id){const a=byId(state.articles,id);if(!a||!await confirmAction(t('Delete article?','حذف المقال؟'),a.title_en||a.title_ar))return;const {error}=await sb.from('articles').delete().eq('id',id);if(error){toast(safeError(error,'delete this article'));return}state.articles=state.articles.filter(item=>!same(item.id,id));window.NEISSecondaryData?.invalidate?.('articles');window.NEISSecondaryData?.seed?.('articles',state.articles);await removeMediaUrl(a.cover_url);render();toast(t('Article deleted.','تم حذف المقال.'))}
async function deleteCircleMessage(id){const m=byId(state.circleMessages,id);if(!m||!await confirmAction(t('Delete message?','حذف الرسالة؟'),t('It will remain as a deleted-message marker.','ستبقى علامة توضح أن الرسالة حُذفت.')))return false;const {data,error}=await sb.rpc('neis_circle_delete_message',{p_message_id:Number(id)});if(error||!data){toast(error?safeError(error,'delete this message'):t('This message could not be deleted.','تعذر حذف هذه الرسالة.'));return false}if(String(m.body||'').startsWith('[[NEIS_CIRCLE_VOICE_V1]]'))await window.NEISCircleVoiceMessages?.removeAttachment?.(m.body);await handleCircleMessageRealtime({eventType:'UPDATE',new:data,old:m});return true}
async function deleteDirectMessage(id){const m=byId(state.liveMessages,id);if(!m||(!same(m.sender_id,authUser.id)&&!state.isAdmin)||!await confirmAction(t('Permanently delete message?','حذف الرسالة نهائيًا؟'),t('The message will disappear for everyone and cannot be restored.','ستختفي الرسالة لدى الجميع ولا يمكن استعادتها.')))return;const messageId=String(id||'').trim();if(!messageId){toast(t('This message could not be identified.','تعذر تحديد هذه الرسالة.'));return}const {data,error}=await sb.rpc('delete_direct_message',{message_id_input:messageId});if(error||!data){toast(error?safeError(error,'delete this message'):t('This message could not be deleted.','تعذر حذف هذه الرسالة.'));return}state.liveMessages=state.liveMessages.filter(item=>!same(item.id,messageId));render();toast(t('Message permanently deleted.','تم حذف الرسالة نهائيًا.'))}
async function deleteConversation(id){
  if(!id||!await confirmAction(
    t('Remove this chat for you?','إزالة هذه المحادثة من عندك فقط؟'),
    t('This hides the chat and clears its previous messages only for your account. The other person keeps their conversation. New messages will show the chat again.','سيتم إخفاء المحادثة ومسح رسائلها السابقة من حسابك فقط. ستظل المحادثة كما هي عند الطرف الآخر، وستظهر عندك مجددًا إذا وصلتك رسالة جديدة.')
  ))return;
  const {data,error}=await sb.rpc('hide_conversation_for_me',{conversation_id_input:id});
  if(error||!data){
    toast(error?safeError(error,'remove this chat'):t('This chat could not be removed.','تعذر إزالة هذه المحادثة.'));
    return;
  }
  if(same(state.activeConversationId,id))state.activeConversationId='';
  state.conversations=state.conversations.filter(item=>!same(item.id,id));
  state.conversationMembers=state.conversationMembers.filter(item=>!same(item.conversation_id,id));
  state.liveMessages=state.liveMessages.filter(item=>!same(item.conversation_id,id));
  routeTo('messages',true);
  toast(t('Chat removed only for you.','تمت إزالة المحادثة من عندك فقط.'));
}
async function deleteMeeting(id){const m=byId(state.circleMeetings,id);if(!m||!await confirmAction(t('Delete meeting?','حذف الاجتماع؟'),t('The scheduled meeting will be removed permanently.','سيتم حذف الاجتماع المجدول نهائيًا.')))return;const {error}=await sb.from('circle_meetings').delete().eq('id',id);if(error){toast(safeError(error,'delete this meeting'));return}await handleCircleMeetingRealtime({eventType:'DELETE',old:m});toast(t('Meeting deleted.','تم حذف الاجتماع.'))}
async function endMeeting(id){const m=byId(state.circleMeetings,id);if(!m||!await confirmAction(t('End meeting for everyone?','إنهاء الاجتماع للجميع؟'),t('Participants will be disconnected and nobody can rejoin.','سيتم فصل المشاركين ولن يتمكن أحد من الدخول مرة أخرى.')))return;const {data,error}=await sb.rpc('end_circle_meeting',{meeting_id_input:id});if(error||!data){toast(error?safeError(error,'end this meeting'):t('Meeting could not be ended.','تعذر إنهاء الاجتماع.'));return}const {data:endedRow,error:endedError}=await sb.from('circle_meetings').select(circleMeetingFields).eq('id',id).maybeSingle();if(endedError||!endedRow){console.error('[NEIS meeting end verification]',endedError||new Error('meeting_row_missing'));await handleCircleMeetingRealtime({eventType:'UPDATE',new:{...m,ended_at:new Date().toISOString()},old:m});toast(t('Meeting ended.','تم إنهاء الاجتماع.'));return}await handleCircleMeetingRealtime({eventType:'UPDATE',new:endedRow,old:m});toast(t('Meeting ended.','تم إنهاء الاجتماع.'))}
async function deleteCircle(id){const c=byId(state.circleRows,id);if(!c||!canManageCircle(id)||!await confirmAction(t('Delete Circle?','حذف المجتمع؟'),t('Its chat, memberships and meetings will be removed. Circle posts will remain in the main community.','ستُحذف الدردشة والعضويات والاجتماعات، وستبقى منشورات المجتمع في المنصة الرئيسية.')))return;const button=document.querySelector(`[data-delete-circle="${CSS.escape(String(id))}"]`);if(button)button.disabled=true;let {data,error}=await sb.rpc('delete_circle',{target_circle:id});if(error&&String(error.message||'').includes('Could not find the function')){const direct=await sb.from('circles').delete().eq('id',id).select('id');error=direct.error;data=direct.data?.length>0}if(error||data!==true){if(button)button.disabled=false;toast(safeError(error||new Error('circle_delete_failed'),'delete this Circle'));return}state.circleRows=state.circleRows.filter(x=>!same(x.id,id));state.circleMembers=state.circleMembers.filter(x=>!same(x.circle_id,id));state.circleMessages=state.circleMessages.filter(x=>!same(x.circle_id,id));state.circleMeetings=state.circleMeetings.filter(x=>!same(x.circle_id,id));state.posts=state.posts.map(p=>same(p.circle_id,id)?{...p,circle_id:null}:p);state.activeCircleId=null;routeTo('circles');await loadLiveData();toast(t('Circle deleted.','تم حذف المجتمع.'))}
function scheduleMeeting(){const c=byId(state.circleRows,state.activeCircleId);if(!c||!canModerateCircle(c.id)){toast(t('Only Circle moderators can schedule meetings.','يمكن لمشرفي المجتمع فقط جدولة الاجتماعات.'));return}openModal(`<div class="modal-head"><div><h2>${t('Schedule a meeting','جدولة اجتماع')}</h2><p>${esc(c.name)} · LiveKit Cloud</p></div><button class="close" data-close>×</button></div><form id="meetingForm"><label class="field">${t('Title','العنوان')}<input id="meetingTitle" required minlength="3" maxlength="120"></label><label class="field">${t('Description','الوصف')}<textarea id="meetingDescription" rows="3" maxlength="1000"></textarea></label><div class="row"><label class="field">${t('Date and time','التاريخ والوقت')}<input id="meetingStart" type="datetime-local" required></label><label class="field">${t('Duration','المدة')}<select id="meetingDuration"><option value="30">30 ${t('minutes','دقيقة')}</option><option value="60" selected>60 ${t('minutes','دقيقة')}</option><option value="90">90 ${t('minutes','دقيقة')}</option><option value="120">120 ${t('minutes','دقيقة')}</option></select></label></div><div class="modal-actions"><button type="button" class="secondary" data-close>${t('Cancel','إلغاء')}</button><button class="primary">${t('Create meeting','إنشاء الاجتماع')}</button></div></form>`);const input=$('#meetingStart'),minimum=new Date(Date.now()+5*60000);minimum.setMinutes(minimum.getMinutes()-minimum.getTimezoneOffset());input.min=minimum.toISOString().slice(0,16);input.value=minimum.toISOString().slice(0,16);$('#meetingForm').onsubmit=async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;const starts=new Date(input.value);if(starts.getTime()<Date.now()){toast(t('Choose a future time.','اختر وقتًا في المستقبل.'));button.disabled=false;return}const {data,error}=await sb.rpc('create_circle_meeting',{circle_id_input:c.id,title_input:$('#meetingTitle').value.trim(),description_input:$('#meetingDescription').value.trim(),starts_at_input:starts.toISOString(),duration_minutes_input:Number($('#meetingDuration').value)});if(error||!data){toast(error?safeError(error,'create this meeting'):t('Meeting could not be created.','تعذر إنشاء الاجتماع.'));button.disabled=false;return}const {data:createdRow,error:verifyError}=await sb.from('circle_meetings').select(circleMeetingFields).eq('id',data).maybeSingle();const created=createdRow?{...createdRow,creator:profileData(createdRow.creator_id)}:null;if(verifyError||!created){console.error('[NEIS meeting create verification]',verifyError||new Error('meeting_row_missing'));closeModal();await loadLiveData();render();toast(t('The meeting was created but could not be verified. Refresh before trying again.','تم إنشاء الاجتماع لكن تعذر التحقق منه. حدّث الصفحة قبل المحاولة مرة أخرى.'));return}state.dataErrors.meetings=null;closeModal();await handleCircleMeetingRealtime({eventType:'INSERT',new:created});toast(t('Meeting scheduled.','تمت جدولة الاجتماع.'))}}

function loadLiveKit(){if(!liveKitModulePromise)liveKitModulePromise=import('https://cdn.jsdelivr.net/npm/livekit-client@2.21.0/+esm');return liveKitModulePromise}
function previewStream(runtime){if(!runtime.previewStream)runtime.previewStream=new MediaStream();return runtime.previewStream}
function stopPreviewKind(runtime,kind,invalidate=true){if(!runtime)return;if(invalidate){const requestKey=`${kind}RequestId`;runtime[requestKey]=(runtime[requestKey]||0)+1}if(!runtime.previewStream)return;const tracks=kind==='video'?runtime.previewStream.getVideoTracks():runtime.previewStream.getAudioTracks();tracks.forEach(track=>{runtime.previewStream.removeTrack(track);track.stop()});setPrejoinState(runtime)}
function stopPreview(runtime){if(!runtime)return;runtime.previewStream?.getTracks().forEach(track=>track.stop());runtime.previewStream=null;const video=$('#meetingPreview');if(video)video.srcObject=null}
function detachMeetingMedia(runtime){if(!runtime?.room)return;const participants=[runtime.room.localParticipant,...runtime.room.remoteParticipants.values()];participants.forEach(participant=>participant.trackPublications.forEach(publication=>publication.track?.detach().forEach(element=>element.remove())))}
function removeFloatingMeeting(runtime){if(!runtime)return;if(runtime.floatingTrack&&runtime.floatingVideo){try{runtime.floatingTrack.detach(runtime.floatingVideo)}catch{}}runtime.floatingTrack=null;runtime.floatingVideo=null;runtime.floatingElement?.remove();runtime.floatingElement=null;document.body.classList.remove('meeting-minimized')}
async function cleanupLiveKitMeeting(runtime=activeMeetingRuntime){if(!runtime)return;if(activeMeetingRuntime===runtime)activeMeetingRuntime=null;window.removeEventListener('hashchange',runtime.navigationHandler);if(runtime.pageHideHandler)window.removeEventListener('pagehide',runtime.pageHideHandler);window.removeEventListener('resize',runtime.resizeHandler);stopPreview(runtime);removeFloatingMeeting(runtime);detachMeetingMedia(runtime);runtime.audioElementHost?.remove();runtime.audioElementHost=null;if(runtime.channel){await sb.removeChannel(runtime.channel).catch(()=>{});runtime.channel=null}if(runtime.room){try{runtime.room.localParticipant.trackPublications.forEach(publication=>publication.track?.stop());runtime.room.removeAllListeners();await runtime.room.disconnect()}catch(error){console.warn('[NEIS meeting cleanup]',error)}runtime.room=null}document.body.classList.remove('meeting-open')}
const baseCloseModal=closeModal;
closeModal=function(){if(activeMeetingRuntime&&document.querySelector('#modalRoot .livekit-meeting-modal'))return;baseCloseModal()};

function lockMeetingModal(){const modal=document.querySelector('#modalRoot .modal'),backdrop=document.querySelector('#modalRoot .backdrop');modal?.classList.add('livekit-meeting-modal');if(backdrop){backdrop.removeAttribute('data-close');backdrop.onclick=event=>{event.preventDefault();event.stopPropagation()}}}
async function cancelPrejoin(runtime){if(runtime!==activeMeetingRuntime||runtime.room)return;await cleanupLiveKitMeeting(runtime);baseCloseModal()}
async function leaveLiveKitMeeting(runtime=activeMeetingRuntime){if(!runtime)return;await cleanupLiveKitMeeting(runtime);baseCloseModal()}

function prejoinMarkup(m){const studentName=state.profile?.name||authUser?.user_metadata?.full_name||t('Student','طالب'),studentInitials=initials(studentName)||'NC';return `<section class="livekit-shell"><header class="livekit-head"><div><h2>${esc(m.title)}</h2><p>${when(m.starts_at)} · ${m.duration_minutes} ${t('minutes','دقيقة')}</p></div><button class="close" data-meeting-close aria-label="${t('Close meeting','إغلاق الاجتماع')}">×</button></header><div class="livekit-prejoin"><div class="livekit-preview"><video id="meetingPreview" autoplay muted playsinline></video><div class="livekit-preview-copy"><div class="livekit-preview-avatar">${esc(studentInitials)}</div><strong>${esc(studentName)}</strong><span>${t('Camera off','الكاميرا متوقفة')}</span></div></div><div class="livekit-prejoin-panel"><h3>${t('Ready to join?','هل أنت مستعد للدخول؟')}</h3><p id="meetingDeviceNote">${t('Choose your camera and microphone before entering.','اختر الكاميرا والميكروفون قبل الدخول.')}</p><div class="livekit-device-row"><button type="button" class="livekit-device-toggle" data-preview-mic aria-pressed="true">${t('Microphone on','الميكروفون يعمل')}</button><button type="button" class="livekit-device-toggle" data-preview-camera aria-pressed="true">${t('Camera on','الكاميرا تعمل')}</button></div><label class="livekit-select">${t('Microphone','الميكروفون')}<select id="meetingMicSelect"></select></label><label class="livekit-select">${t('Camera','الكاميرا')}<select id="meetingCameraSelect"></select></label><div class="livekit-prejoin-actions"><button type="button" class="secondary" data-meeting-close>${t('Cancel','إلغاء')}</button><button type="button" class="primary" data-enter-meeting>${t('Join meeting','دخول الاجتماع')}</button></div></div></div></section>`}

function setPrejoinState(runtime){const video=$('#meetingPreview'),preview=$('.livekit-preview'),mic=$('[data-preview-mic]'),camera=$('[data-preview-camera]'),videoTrack=runtime.previewStream?.getVideoTracks()[0],audioTrack=runtime.previewStream?.getAudioTracks()[0];if(video){if(videoTrack){if(video.srcObject!==runtime.previewStream)video.srcObject=runtime.previewStream||null;video.play?.().catch(()=>{})}else{video.pause?.();video.srcObject=null;video.removeAttribute('src');video.load?.()}}preview?.classList.toggle('has-video',!!videoTrack);if(mic){mic.setAttribute('aria-pressed',String(!!audioTrack));mic.textContent=audioTrack?t('Microphone on','الميكروفون يعمل'):t('Microphone off','الميكروفون متوقف')}if(camera){camera.setAttribute('aria-pressed',String(!!videoTrack));camera.textContent=videoTrack?t('Camera on','الكاميرا تعمل'):t('Camera off','الكاميرا متوقفة')}}
async function refreshPreviewDevices(runtime){const devices=await navigator.mediaDevices?.enumerateDevices().catch(()=>[])||[],mic=$('#meetingMicSelect'),camera=$('#meetingCameraSelect'),audioId=runtime.previewStream?.getAudioTracks()[0]?.getSettings().deviceId||runtime.selectedMicId||'',videoId=runtime.previewStream?.getVideoTracks()[0]?.getSettings().deviceId||runtime.selectedCameraId||'';runtime.selectedMicId=audioId;runtime.selectedCameraId=videoId;if(mic){mic.innerHTML=devices.filter(device=>device.kind==='audioinput').map((device,index)=>`<option value="${esc(device.deviceId)}">${esc(device.label||`${t('Microphone','ميكروفون')} ${index+1}`)}</option>`).join('')||`<option value="">${t('No microphone','لا يوجد ميكروفون')}</option>`;if([...mic.options].some(option=>option.value===audioId))mic.value=audioId}if(camera){camera.innerHTML=devices.filter(device=>device.kind==='videoinput').map((device,index)=>`<option value="${esc(device.deviceId)}">${esc(device.label||`${t('Camera','كاميرا')} ${index+1}`)}</option>`).join('')||`<option value="">${t('No camera','لا توجد كاميرا')}</option>`;if([...camera.options].some(option=>option.value===videoId))camera.value=videoId}}
const nativeMeetingPermissionWaiters=new Map();
window.neisMeetingNativePermissionResult=function(kind,granted,canAskAgain){
  const key=kind==='camera'?'camera':'microphone',waiter=nativeMeetingPermissionWaiters.get(key);
  if(!waiter)return;
  nativeMeetingPermissionWaiters.delete(key);
  waiter({granted:!!granted,canAskAgain:!!canAskAgain});
};
async function requestNativeMeetingPermission(kind){
  const bridge=window.NeisAndroid,key=kind==='video'||kind==='camera'?'camera':'microphone';
  if(!bridge?.requestMediaPermission||!bridge?.hasMediaPermission)return null;
  try{
    if(bridge.hasMediaPermission(key))return {granted:true,canAskAgain:true};
  }catch(_){return null}
  return await new Promise(resolve=>{
    const timer=setTimeout(()=>{nativeMeetingPermissionWaiters.delete(key);resolve({granted:false,canAskAgain:true,timeout:true})},20000);
    nativeMeetingPermissionWaiters.set(key,result=>{clearTimeout(timer);resolve(result)});
    try{bridge.requestMediaPermission(key)}catch(_){clearTimeout(timer);nativeMeetingPermissionWaiters.delete(key);resolve(null)}
  });
}
function meetingPermissionDenied(kind,result){
  const microphone=kind==='audio'||kind==='microphone';
  if(result&&!result.canAskAgain){
    $('#meetingDeviceNote')&&( $('#meetingDeviceNote').textContent=microphone
      ?t('Microphone permission is blocked. Enable Microphone for NEIS Circle in Android App settings.','إذن الميكروفون محظور. فعّل إذن الميكروفون لتطبيق NEIS Circle من إعدادات التطبيق في أندرويد.')
      :t('Camera permission is blocked. Enable Camera for NEIS Circle in Android App settings.','إذن الكاميرا محظور. فعّل إذن الكاميرا لتطبيق NEIS Circle من إعدادات التطبيق في أندرويد.') );
    toast(microphone?t('Microphone permission is blocked in Android settings.','إذن الميكروفون محظور في إعدادات أندرويد.'):t('Camera permission is blocked in Android settings.','إذن الكاميرا محظور في إعدادات أندرويد.'));
  }else{
    toast(microphone?t('Allow microphone access to turn it on.','اسمح بالوصول إلى الميكروفون لتشغيله.'):t('Allow camera access to turn it on.','اسمح بالوصول إلى الكاميرا لتشغيلها.'));
  }
}

async function acquirePreviewKind(runtime,kind,deviceId=''){if(runtime!==activeMeetingRuntime||!navigator.mediaDevices?.getUserMedia)return false;const isVideo=kind==='video',requestKey=`${kind}RequestId`,requestId=(runtime[requestKey]||0)+1;runtime[requestKey]=requestId;const getStream=async id=>{const constraint=id?{deviceId:{exact:id}}:isVideo?{width:{ideal:1280},height:{ideal:720},facingMode:{ideal:'user'}}:true;return navigator.mediaDevices.getUserMedia(isVideo?{video:constraint,audio:false}:{audio:constraint,video:false})};try{let stream;try{stream=await getStream(deviceId)}catch(firstError){if(!deviceId)throw firstError;console.warn('[NEIS meeting device fallback]',firstError);stream=await getStream('')}if(runtime!==activeMeetingRuntime||runtime[requestKey]!==requestId){stream.getTracks().forEach(track=>track.stop());return false}const track=isVideo?stream.getVideoTracks()[0]:stream.getAudioTracks()[0];if(!track)throw new Error('track_unavailable');stopPreviewKind(runtime,kind,false);previewStream(runtime).addTrack(track);if(isVideo)runtime.selectedCameraId=track.getSettings().deviceId||deviceId;else runtime.selectedMicId=track.getSettings().deviceId||deviceId;setPrejoinState(runtime);await refreshPreviewDevices(runtime);return true}catch(error){if(runtime!==activeMeetingRuntime||runtime[requestKey]!==requestId)return false;if(isVideo)runtime.cameraEnabled=false;else runtime.micEnabled=false;setPrejoinState(runtime);console.warn('[NEIS meeting device]',error);return false}}
async function togglePreviewKind(runtime,kind){const isVideo=kind==='video',button=$(isVideo?'[data-preview-camera]':'[data-preview-mic]'),enabled=isVideo?runtime.cameraEnabled:runtime.micEnabled;if(button)button.disabled=true;try{if(enabled){if(isVideo)runtime.cameraEnabled=false;else runtime.micEnabled=false;stopPreviewKind(runtime,kind);return}const nativePermission=await requestNativeMeetingPermission(kind);if(nativePermission&&!nativePermission.granted){meetingPermissionDenied(kind,nativePermission);return}if(isVideo)runtime.cameraEnabled=true;else runtime.micEnabled=true;const selectedId=nativePermission?.granted?'':(isVideo?runtime.selectedCameraId:runtime.selectedMicId);const ok=await acquirePreviewKind(runtime,kind,selectedId);if(!ok&&runtime===activeMeetingRuntime)toast(t('That device is unavailable or permission was not granted.','الجهاز غير متاح أو لم يتم منح الإذن.'))}finally{if(button?.isConnected)button.disabled=false}}
async function replacePreviewDevice(runtime,kind,deviceId){const isVideo=kind==='videoinput',select=$(isVideo?'#meetingCameraSelect':'#meetingMicSelect');if(isVideo)runtime.selectedCameraId=deviceId;else runtime.selectedMicId=deviceId;if((isVideo&&runtime.cameraEnabled)||(!isVideo&&runtime.micEnabled)){if(select)select.disabled=true;const ok=await acquirePreviewKind(runtime,isVideo?'video':'audio',deviceId);if(!ok&&runtime===activeMeetingRuntime)toast(t('That device is unavailable.','هذا الجهاز غير متاح.'));if(select?.isConnected)select.disabled=false}}
async function preparePreview(runtime){runtime.micEnabled=false;runtime.cameraEnabled=false;runtime.previewStream=new MediaStream();setPrejoinState(runtime);if(!navigator.mediaDevices?.getUserMedia){$('#meetingDeviceNote').textContent=t('This browser does not provide camera or microphone access. You may still join to listen.','هذا المتصفح لا يتيح الكاميرا أو الميكروفون، ويمكنك الدخول للاستماع.');return}await refreshPreviewDevices(runtime);const mic=$('#meetingMicSelect'),camera=$('#meetingCameraSelect');if(mic)mic.onchange=()=>replacePreviewDevice(runtime,'audioinput',mic.value);if(camera)camera.onchange=()=>replacePreviewDevice(runtime,'videoinput',camera.value)}

function updateMeetingStatus(text,kind=''){const el=$('#livekitStatus');if(el){el.textContent=text;el.className=`livekit-status ${kind}`}}
function meetingParticipants(runtime){return runtime?.room?[runtime.room.localParticipant,...runtime.room.remoteParticipants.values()]:[]}
function participantMediaState(participant){const mic=[...participant.audioTrackPublications.values()].some(pub=>pub.track&&!pub.isMuted),camera=[...participant.videoTrackPublications.values()].some(pub=>pub.track&&!pub.isMuted&&pub.source!=='screen_share');return {mic,camera}}
function renderMeetingParticipantList(runtime){const list=$('#livekitParticipantsList');if(!list||!runtime.room)return;const participants=meetingParticipants(runtime);list.innerHTML=participants.map(participant=>{const media=participantMediaState(participant),mine=participant===runtime.room.localParticipant,name=participant.name||participant.identity||t('Participant','مشارك');return `<div class="livekit-person"><div class="livekit-person-avatar">${esc(initials(name)||'NC')}</div><div><b>${esc(name)}${mine?` · ${t('You','أنت')}`:''}</b><small>${media.mic?t('Mic on','الميكروفون يعمل'):t('Mic off','الميكروفون متوقف')} · ${media.camera?t('Camera on','الكاميرا تعمل'):t('Camera off','الكاميرا متوقفة')}</small></div></div>`}).join('')}
function renderMeetingChat(runtime){const flow=$('#livekitChatFlow');if(!flow)return;const rows=runtime.chatMessages||[];flow.innerHTML=rows.length?rows.map(message=>`<div class="livekit-chat-message ${message.mine?'mine':''}"><b>${esc(message.sender||t('Participant','مشارك'))}</b><span dir="auto">${esc(message.text)}</span><small>${new Intl.DateTimeFormat(state.lang==='ar'?'ar-EG':'en-GB',{hour:'2-digit',minute:'2-digit'}).format(new Date(message.at||Date.now()))}</small></div>`).join(''):`<div class="livekit-chat-empty">${t('No messages yet.','لا توجد رسائل بعد.')}</div>`;flow.scrollTop=flow.scrollHeight}
function openMeetingPanel(runtime,panel){const side=$('#livekitSidePanel');if(!side)return;const samePanel=!side.classList.contains('hidden')&&side.dataset.panel===panel;side.classList.toggle('hidden',samePanel);if(samePanel){side.dataset.panel='';return}side.dataset.panel=panel;side.classList.remove('hidden');side.querySelectorAll('[data-meeting-panel-section]').forEach(section=>section.classList.toggle('hidden',section.dataset.meetingPanelSection!==panel));if(panel==='participants')renderMeetingParticipantList(runtime);if(panel==='chat')renderMeetingChat(runtime)}
async function sendMeetingChat(runtime){const input=$('#livekitChatInput'),button=$('#livekitChatForm button');if(!input||!runtime?.room)return;const textValue=input.value.trim();if(!textValue)return;button.disabled=true;try{const sender=runtime.room.localParticipant.name||state.profile?.name||authUser?.user_metadata?.full_name||t('You','أنت'),message={type:'meeting-chat',text:textValue,sender,at:Date.now()};await runtime.room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(message)),{reliable:true,topic:'neis-meeting-chat'});runtime.chatMessages.push({...message,mine:true});input.value='';renderMeetingChat(runtime)}catch(error){console.error('[NEIS meeting chat]',error);toast(t('Message could not be sent.','تعذر إرسال الرسالة.'))}finally{if(button?.isConnected)button.disabled=false}}
function handleMeetingData(runtime,payload,participant,topic){if(topic&&topic!=='neis-meeting-chat')return;try{const message=JSON.parse(new TextDecoder().decode(payload));if(message?.type!=='meeting-chat'||!String(message.text||'').trim())return;runtime.chatMessages.push({type:'meeting-chat',text:String(message.text).slice(0,2000),sender:participant?.name||message.sender||t('Participant','مشارك'),at:Number(message.at)||Date.now(),mine:false});renderMeetingChat(runtime)}catch{}}
function renderMeetingParticipants(runtime){
  const grid=$('#livekitGrid');if(!grid||!runtime.room)return;
  const participants=meetingParticipants(runtime);
  const active=new Set();
  let focusedStillAvailable=false;
  // Keep the same <video> and LiveKit track attachment across active-speaker events.
  // Recreating all tiles on every audio-level update makes screen sharing flash black.
  participants.forEach(participant=>{
    const identity=String(participant.identity);
    active.add(identity);
    const publications=[...participant.videoTrackPublications.values()].filter(pub=>pub.track&&!pub.isMuted);
    const screenPublication=publications.find(pub=>pub.source===runtime.lk.Track.Source.ScreenShare);
    const selected=screenPublication||publications.find(pub=>pub.source===runtime.lk.Track.Source.Camera);
    const isScreen=!!screenPublication;
    const isFocused=isScreen&&runtime.focusedScreenIdentity===identity;
    if(isFocused)focusedStillAvailable=true;
    let tile=[...grid.children].find(element=>element.dataset?.meetingIdentity===identity);
    if(!tile){
      tile=document.createElement('article');
      tile.dataset.meetingIdentity=identity;
      grid.appendChild(tile);
    }
    tile.className=`livekit-tile ${participant===runtime.room.localParticipant?'local':''} ${isScreen?'screen':''} ${isFocused?'screen-focused':''} ${runtime.activeSpeakers?.has(identity)?'active-speaker':''}`;
    const name=participant.name||identity||t('Participant','مشارك');
    let placeholder=tile.querySelector('.livekit-tile-placeholder');
    if(!placeholder){
      placeholder=document.createElement('div');
      placeholder.className='livekit-tile-placeholder';
      tile.appendChild(placeholder);
    }
    const letters=initials(name||'NC');
    if(placeholder.textContent!==letters)placeholder.textContent=letters;
    let label=tile.querySelector('.livekit-participant-label');
    if(!label){
      label=document.createElement('span');
      label.className='livekit-participant-label';
      tile.appendChild(label);
    }
    const labelText=name+(participant===runtime.room.localParticipant?' · '+t('You','أنت'):'');
    if(label.textContent!==labelText)label.textContent=labelText;
    const nextTrack=selected?.track||null;
    if(tile._neisMeetingTrack!==nextTrack){
      if(tile._neisMeetingVideo){
        try{tile._neisMeetingTrack?.detach(tile._neisMeetingVideo)}catch{}
        tile._neisMeetingVideo.remove();
      }
      tile._neisMeetingTrack=nextTrack;
      tile._neisMeetingVideo=null;
      if(nextTrack){
        const element=nextTrack.attach();
        element.autoplay=true;
        element.playsInline=true;
        tile.prepend(element);
        tile._neisMeetingVideo=element;
      }
    }
    let expand=tile.querySelector('.livekit-screen-expand');
    if(isScreen){
      if(!expand){
        expand=document.createElement('button');
        expand.className='livekit-screen-expand';
        expand.type='button';
        tile.appendChild(expand);
      }
      expand.setAttribute('aria-label',isFocused?t('Exit full view','إنهاء العرض الكامل'):t('View shared screen full size','عرض الشاشة المشاركة بالكامل'));
      expand.textContent=isFocused?'×':'⛶';
      tile.onclick=event=>{
        if(event.target.closest('.livekit-participant-label'))return;
        runtime.focusedScreenIdentity=runtime.focusedScreenIdentity===identity?'':identity;
        renderMeetingParticipants(runtime);
      };
    }else{
      expand?.remove();
      tile.onclick=null;
    }
  });
  [...grid.children].forEach(tile=>{
    if(active.has(tile.dataset?.meetingIdentity))return;
    if(tile._neisMeetingVideo){
      try{tile._neisMeetingTrack?.detach(tile._neisMeetingVideo)}catch{}
    }
    tile.remove();
  });
  if(runtime.focusedScreenIdentity&&!focusedStillAvailable)runtime.focusedScreenIdentity='';
  grid.classList.toggle('has-focused-screen',!!runtime.focusedScreenIdentity);
  const count=$('#livekitParticipantCount');
  if(count)count.textContent=`${participants.length} ${t(participants.length===1?'participant':'participants','مشارك')}`;
  renderMeetingParticipantList(runtime);
}
function meetingAudioHolder(runtime){if(!runtime)return null;if(runtime.audioElementHost?.isConnected)return runtime.audioElementHost;const holder=document.createElement('div');holder.className='livekit-audio livekit-persistent-audio';holder.setAttribute('aria-hidden','true');document.body.appendChild(holder);runtime.audioElementHost=holder;return holder}
function renderMeetingAudio(runtime){const holder=meetingAudioHolder(runtime);if(!holder||!runtime.room)return;runtime.room.remoteParticipants.forEach(participant=>participant.audioTrackPublications.forEach(publication=>publication.track?.detach().forEach(element=>element.remove())));holder.innerHTML='';runtime.room.remoteParticipants.forEach(participant=>participant.audioTrackPublications.forEach(publication=>{if(publication.track&&!publication.isMuted){const audio=publication.track.attach();audio.autoplay=true;audio.playsInline=true;holder.appendChild(audio);audio.play?.().catch(()=>{})}}))}
function syncRoomMediaButtons(runtime){const mic=$('[data-room-mic]'),camera=$('[data-room-camera]');runtime.micEnabled=runtime.room.localParticipant.isMicrophoneEnabled;runtime.cameraEnabled=runtime.room.localParticipant.isCameraEnabled;if(mic){mic.setAttribute('aria-pressed',String(runtime.micEnabled));mic.querySelector('span').textContent=runtime.micEnabled?t('Mute','كتم'):t('Unmute','تشغيل الصوت')}if(camera){camera.setAttribute('aria-pressed',String(runtime.cameraEnabled));camera.querySelector('span').textContent=runtime.cameraEnabled?t('Camera off','إيقاف الكاميرا'):t('Camera on','تشغيل الكاميرا')}renderMeetingParticipantList(runtime)}
function bindRoomControls(runtime){$('[data-room-mic]').onclick=async event=>{const button=event.currentTarget,next=!runtime.room.localParticipant.isMicrophoneEnabled;button.disabled=true;try{if(next){const nativePermission=await requestNativeMeetingPermission('audio');if(nativePermission&&!nativePermission.granted){meetingPermissionDenied('audio',nativePermission);return}}await runtime.room.localParticipant.setMicrophoneEnabled(next);syncRoomMediaButtons(runtime);updateFloatingMeeting(runtime)}catch(error){toast(t('Microphone could not be changed. Check microphone permission.','تعذر تغيير حالة الميكروفون. تحقق من إذن الميكروفون.'))}finally{if(button.isConnected)button.disabled=false}};$('[data-room-camera]').onclick=async event=>{const button=event.currentTarget,next=!runtime.room.localParticipant.isCameraEnabled;button.disabled=true;try{await runtime.room.localParticipant.setCameraEnabled(next);syncRoomMediaButtons(runtime);renderMeetingParticipants(runtime);updateFloatingMeeting(runtime)}catch(error){toast(t('Camera could not be changed.','تعذر تغيير حالة الكاميرا.'))}finally{if(button.isConnected)button.disabled=false}};$('[data-room-screen]').onclick=async event=>{const button=event.currentTarget,next=!runtime.room.localParticipant.isScreenShareEnabled;button.disabled=true;try{await runtime.room.localParticipant.setScreenShareEnabled(next);button.setAttribute('aria-pressed',String(next));button.querySelector('span').textContent=next?t('Stop sharing','إيقاف المشاركة'):t('Share screen','مشاركة الشاشة')}catch(error){toast(t('Screen sharing is unavailable.','مشاركة الشاشة غير متاحة.'))}finally{if(button.isConnected)button.disabled=false}};$$('[data-room-panel]').forEach(button=>button.onclick=()=>openMeetingPanel(runtime,button.dataset.roomPanel));$('[data-room-invite]')?.addEventListener('click',()=>copyMeetingInvite(runtime.meeting));const chatForm=$('#livekitChatForm');if(chatForm)chatForm.onsubmit=event=>{event.preventDefault();sendMeetingChat(runtime)};$$('[data-room-minimize]').forEach(button=>button.onclick=()=>minimizeLiveKitMeeting(runtime));$('[data-room-leave]').onclick=()=>leaveLiveKitMeeting(runtime);const end=$('[data-room-end]');if(end)end.onclick=async()=>{if(!confirm(t('End this meeting for everyone?','إنهاء الاجتماع للجميع؟')))return;end.disabled=true;const {data,error}=await sb.rpc('end_circle_meeting',{meeting_id_input:runtime.meeting.id});if(error||!data){toast(error?safeError(error,'end this meeting'):t('Meeting could not be ended.','تعذر إنهاء الاجتماع.'));end.disabled=false;return}toast(t('Meeting ended.','تم إنهاء الاجتماع.'));await leaveLiveKitMeeting(runtime)}}
function roomMarkup(runtime){const micEnabled=runtime.room?.localParticipant.isMicrophoneEnabled??runtime.micEnabled,cameraEnabled=runtime.room?.localParticipant.isCameraEnabled??runtime.cameraEnabled;return `<section class="livekit-shell"><header class="livekit-head"><div><h2>${esc(runtime.meeting.title)}</h2><p><span id="livekitParticipantCount">1 ${t('participant','مشارك')}</span> · <span id="livekitStatus" class="livekit-status">${t('Connected','متصل')}</span></p></div><button class="livekit-minimize" data-room-minimize aria-label="${t('Minimize meeting','تصغير الاجتماع')}">—</button></header><div class="livekit-room"><div id="livekitGrid" class="livekit-grid"></div><div id="livekitAudio" class="livekit-audio"></div><aside id="livekitSidePanel" class="livekit-sidepanel hidden"><section data-meeting-panel-section="participants"><h3>${t('Participants','المشاركون')}</h3><div id="livekitParticipantsList" class="livekit-participants-list"></div></section><section class="hidden" data-meeting-panel-section="chat"><h3>${t('Meeting chat','دردشة الاجتماع')}</h3><div id="livekitChatFlow" class="livekit-chat-flow"></div><form id="livekitChatForm" class="livekit-chat-form"><input id="livekitChatInput" maxlength="2000" dir="auto" placeholder="${t('Message everyone…','اكتب للجميع…')}" required><button class="primary" aria-label="${t('Send','إرسال')}">→</button></form></section></aside><div class="livekit-controls"><button class="livekit-control" data-room-mic aria-pressed="${micEnabled}"><span>${micEnabled?t('Mute','كتم'):t('Unmute','تشغيل الصوت')}</span></button><button class="livekit-control" data-room-camera aria-pressed="${cameraEnabled}"><span>${cameraEnabled?t('Camera off','إيقاف الكاميرا'):t('Camera on','تشغيل الكاميرا')}</span></button><button class="livekit-control" data-room-screen aria-pressed="${runtime.room?.localParticipant.isScreenShareEnabled||false}"><span>${runtime.room?.localParticipant.isScreenShareEnabled?t('Stop sharing','إيقاف المشاركة'):t('Share screen','مشاركة الشاشة')}</span></button><button class="livekit-control" data-room-panel="participants"><span>${t('Participants','المشاركون')}</span></button><button class="livekit-control" data-room-panel="chat"><span>${t('Chat','الدردشة')}</span></button><button class="livekit-control" data-room-invite><span>${t('Invite','دعوة')}</span></button><button class="livekit-control" data-room-minimize><span>${t('Minimize','تصغير')}</span></button>${runtime.isModerator?`<button class="livekit-control danger" data-room-end><span>${t('End for all','إنهاء للجميع')}</span></button>`:''}<button class="livekit-control danger" data-room-leave><span>${t('Leave','مغادرة')}</span></button></div></div></section>`}

function floatingMeetingMarkup(runtime){return `<aside class="livekit-floating" role="dialog" aria-label="${t('Minimized meeting','اجتماع مصغر')}"><div class="livekit-floating-handle" data-meeting-drag><span></span><b>${esc(runtime.meeting.title)}</b></div><div class="livekit-floating-preview"><div class="livekit-floating-placeholder">${esc(initials(authUser?.user_metadata?.full_name||state.profile?.name||'NC'))}</div></div><div class="livekit-floating-state"><span data-floating-mic></span><span data-floating-camera></span></div><div class="livekit-floating-actions"><button class="primary" data-restore-meeting>${t('Return','العودة')}</button><button class="secondary danger" data-floating-leave>${t('Leave','مغادرة')}</button></div></aside>`}
function updateFloatingMeeting(runtime){const floating=runtime?.floatingElement;if(!floating||!runtime.room)return;const mic=runtime.room.localParticipant.isMicrophoneEnabled,camera=runtime.room.localParticipant.isCameraEnabled;floating.querySelector('[data-floating-mic]').textContent=mic?t('Mic on','الميكروفون يعمل'):t('Mic off','الميكروفون متوقف');floating.querySelector('[data-floating-camera]').textContent=camera?t('Camera on','الكاميرا تعمل'):t('Camera off','الكاميرا متوقفة');if(runtime.floatingTrack&&runtime.floatingVideo){try{runtime.floatingTrack.detach(runtime.floatingVideo)}catch{}}runtime.floatingTrack=null;runtime.floatingVideo=null;floating.querySelector('video')?.remove();const publication=[...runtime.room.localParticipant.videoTrackPublications.values()].find(item=>item.track&&!item.isMuted&&item.source===runtime.lk.Track.Source.Camera);if(publication?.track){const video=publication.track.attach();video.autoplay=true;video.muted=true;video.playsInline=true;floating.querySelector('.livekit-floating-preview').prepend(video);runtime.floatingTrack=publication.track;runtime.floatingVideo=video}}
function enableFloatingDrag(runtime){const floating=runtime.floatingElement,handle=floating?.querySelector('[data-meeting-drag]');if(!floating||!handle)return;handle.onpointerdown=event=>{if(event.button!==undefined&&event.button!==0)return;event.preventDefault();handle.setPointerCapture?.(event.pointerId);const rect=floating.getBoundingClientRect(),startX=event.clientX,startY=event.clientY,startLeft=rect.left,startTop=rect.top;const move=moveEvent=>{const maxLeft=Math.max(8,window.innerWidth-floating.offsetWidth-8),maxTop=Math.max(8,window.innerHeight-floating.offsetHeight-8),left=Math.min(maxLeft,Math.max(8,startLeft+moveEvent.clientX-startX)),top=Math.min(maxTop,Math.max(8,startTop+moveEvent.clientY-startY));floating.style.left=`${left}px`;floating.style.top=`${top}px`;floating.style.right='auto';floating.style.bottom='auto';runtime.floatPosition={left,top}};const end=()=>{handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',end);handle.removeEventListener('pointercancel',end)};handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end)}}
function clampFloatingMeeting(runtime){const floating=runtime?.floatingElement;if(!floating)return;const rect=floating.getBoundingClientRect(),left=Math.min(Math.max(8,rect.left),Math.max(8,window.innerWidth-rect.width-8)),top=Math.min(Math.max(8,rect.top),Math.max(8,window.innerHeight-rect.height-8));if(rect.left!==left||rect.top!==top){floating.style.left=`${left}px`;floating.style.top=`${top}px`;floating.style.right='auto';floating.style.bottom='auto';runtime.floatPosition={left,top}}}
function minimizeLiveKitMeeting(runtime){if(runtime!==activeMeetingRuntime||!runtime.room||runtime.floatingElement)return;meetingParticipants(runtime).forEach(participant=>participant.videoTrackPublications.forEach(publication=>publication.track?.detach().forEach(element=>element.remove())));baseCloseModal();document.body.classList.remove('meeting-open');document.body.classList.add('meeting-minimized');document.body.insertAdjacentHTML('beforeend',floatingMeetingMarkup(runtime));runtime.floatingElement=document.querySelector('.livekit-floating');if(runtime.floatPosition){runtime.floatingElement.style.left=`${runtime.floatPosition.left}px`;runtime.floatingElement.style.top=`${runtime.floatPosition.top}px`;runtime.floatingElement.style.right='auto';runtime.floatingElement.style.bottom='auto'}runtime.floatingElement.querySelector('[data-restore-meeting]').onclick=()=>restoreLiveKitMeeting(runtime);runtime.floatingElement.querySelector('.livekit-floating-preview').onclick=()=>restoreLiveKitMeeting(runtime);runtime.floatingElement.querySelector('[data-floating-leave]').onclick=()=>leaveLiveKitMeeting(runtime);enableFloatingDrag(runtime);updateFloatingMeeting(runtime);renderMeetingAudio(runtime);clampFloatingMeeting(runtime)}
function restoreLiveKitMeeting(runtime){if(runtime!==activeMeetingRuntime||!runtime.room)return;removeFloatingMeeting(runtime);openModal(roomMarkup(runtime),true);lockMeetingModal();document.body.classList.add('meeting-open');bindRoomControls(runtime);renderMeetingParticipants(runtime);renderMeetingAudio(runtime);updateMeetingStatus(t('Connected','متصل'),'connected')}

async function enterLiveKitMeeting(runtime){const button=$('[data-enter-meeting]'),micId=runtime.selectedMicId||$('#meetingMicSelect')?.value||'',cameraId=runtime.selectedCameraId||$('#meetingCameraSelect')?.value||'';if(button){button.disabled=true;button.textContent=t('Connecting…','جارٍ الاتصال…')}try{const lkPromise=loadLiveKit();let {data:sessionData,error:sessionError}=await sb.auth.getSession();if(sessionError)throw sessionError;let session=sessionData?.session||null;const expiresSoon=!session?.access_token||!session?.expires_at||session.expires_at*1000-Date.now()<60000;if(expiresSoon){const refreshed=await sb.auth.refreshSession();if(refreshed.error||!refreshed.data?.session)throw new Error('session_refresh_failed');session=refreshed.data.session;authUser=session.user}const lk=await lkPromise;const result=await sb.functions.invoke('study-livekit-token',{body:{meeting_id:runtime.meeting.id},headers:{Authorization:`Bearer ${session.access_token}`}});if(result.error){let detail='';try{detail=(await result.error.context?.clone().json())?.error||''}catch{}throw new Error(detail||result.error.message||'token_failed')}const payload=result.data;if(!payload?.participant_token||!payload?.server_url)throw new Error(payload?.error||'token_unavailable');runtime.lk=lk;runtime.isModerator=!!payload.is_moderator;stopPreview(runtime);const shell=document.querySelector('#modalRoot .livekit-shell');if(!shell)throw new Error('meeting_closed');const room=new lk.Room({adaptiveStream:true,dynacast:true,disconnectOnPageLeave:false});runtime.room=room;runtime.activeSpeakers=new Set();shell.outerHTML=roomMarkup(runtime);const refresh=()=>{renderMeetingParticipants(runtime);updateFloatingMeeting(runtime)};room.on(lk.RoomEvent.ParticipantConnected,()=>{renderMeetingAudio(runtime);refresh()}).on(lk.RoomEvent.ParticipantDisconnected,()=>{renderMeetingAudio(runtime);refresh()}).on(lk.RoomEvent.TrackSubscribed,(track)=>{if(track.kind==='audio')renderMeetingAudio(runtime);refresh()}).on(lk.RoomEvent.TrackUnsubscribed,(track)=>{track.detach().forEach(element=>element.remove());if(track.kind==='audio')renderMeetingAudio(runtime);refresh()}).on(lk.RoomEvent.LocalTrackPublished,refresh).on(lk.RoomEvent.LocalTrackUnpublished,refresh).on(lk.RoomEvent.TrackMuted,refresh).on(lk.RoomEvent.TrackUnmuted,refresh).on(lk.RoomEvent.DataReceived,(payload,participant,kind,topic)=>handleMeetingData(runtime,payload,participant,topic)).on(lk.RoomEvent.ActiveSpeakersChanged,speakers=>{runtime.activeSpeakers=new Set(speakers.map(participant=>participant.identity));refresh()}).on(lk.RoomEvent.Reconnecting,()=>updateMeetingStatus(t('Reconnecting…','إعادة الاتصال…'))).on(lk.RoomEvent.Reconnected,()=>updateMeetingStatus(t('Connected','متصل'),'connected')).on(lk.RoomEvent.ConnectionStateChanged,stateValue=>updateMeetingStatus(String(stateValue),stateValue==='connected'?'connected':'')).on(lk.RoomEvent.Disconnected,()=>updateMeetingStatus(t('Disconnected','انقطع الاتصال'),'error'));if(lk.RoomEvent.MediaDevicesChanged)room.on(lk.RoomEvent.MediaDevicesChanged,()=>toast(t('Available media devices changed.','تم تغيير أجهزة الوسائط المتاحة.')));bindRoomControls(runtime);await room.connect(payload.server_url,payload.participant_token,{autoSubscribe:true});if(micId)await room.switchActiveDevice('audioinput',micId).catch(()=>{});if(cameraId)await room.switchActiveDevice('videoinput',cameraId).catch(()=>{});if(runtime.micEnabled)await room.localParticipant.setMicrophoneEnabled(true).catch(()=>{runtime.micEnabled=false});if(runtime.cameraEnabled)await room.localParticipant.setCameraEnabled(true).catch(()=>{runtime.cameraEnabled=false});syncRoomMediaButtons(runtime);updateMeetingStatus(t('Connected','متصل'),'connected');renderMeetingParticipants(runtime);renderMeetingAudio(runtime);runtime.channel=sb.channel(`livekit-meeting-${runtime.meeting.id}-${authUser.id}`).on('postgres_changes',{event:'*',schema:'public',table:'circle_meetings',filter:`id=eq.${runtime.meeting.id}`},payload=>{if(payload.eventType==='DELETE'||payload.new?.ended_at||payload.new?.cancelled_at){toast(t('This meeting has ended.','انتهى هذا الاجتماع.'));leaveLiveKitMeeting(runtime)}}).subscribe()}catch(error){console.error('[NEIS LiveKit]',error);const message=String(error?.message||''),grid=$('#livekitGrid');toast(message==='session_refresh_failed'?t('Your session could not be refreshed. Please sign in again.','تعذر تحديث جلستك. سجّل الدخول مرة أخرى.'):message&&message!=='token_failed'?message:t('Could not join the meeting. Please try again.','تعذر دخول الاجتماع. حاول مرة أخرى.'));if(grid){updateMeetingStatus(t('Connection failed','فشل الاتصال'),'error');grid.innerHTML=`<div class="empty"><b>${t('Could not connect','تعذر الاتصال')}</b><span>${t('Check your connection, then close and try again.','تحقق من الاتصال ثم أغلق النافذة وحاول مرة أخرى.')}</span><button class="secondary" data-room-leave>${t('Close','إغلاق')}</button></div>`;grid.querySelector('[data-room-leave]').onclick=()=>leaveLiveKitMeeting(runtime)}else if(button){button.disabled=false;button.textContent=t('Join meeting','دخول الاجتماع')}}}

async function joinMeeting(id){const cached=byId(state.circleMeetings,id);if(!cached||cached.ended_at)return;const {data:freshRow,error}=await sb.from('circle_meetings').select('*').eq('id',id).maybeSingle();const fresh=freshRow?{...freshRow,creator:profileData(freshRow.creator_id)}:null;if(error){state.dataErrors.meetings=error;console.error('[NEIS meeting join verification]',error);toast(t('Meeting could not be verified. Check your connection and try again.','تعذر التحقق من الاجتماع. تحقق من الاتصال وحاول مرة أخرى.'));return}if(!fresh||fresh.cancelled_at||fresh.ended_at){state.circleMeetings=state.circleMeetings.filter(m=>!same(m.id,id));state.dataErrors.meetings=null;render();toast(t('This meeting is no longer available.','هذا الاجتماع لم يعد متاحًا.'));return}state.circleMeetings=state.circleMeetings.map(m=>same(m.id,id)?fresh:m);state.dataErrors.meetings=null;const m=fresh;await cleanupLiveKitMeeting();baseCloseModal();openModal(prejoinMarkup(m),true);lockMeetingModal();document.body.classList.add('meeting-open');const runtime={meeting:m,previewStream:null,micEnabled:false,cameraEnabled:false,selectedMicId:'',selectedCameraId:'',room:null,channel:null,lk:null,isModerator:false,chatMessages:[],focusedScreenIdentity:'',floatingElement:null,floatingTrack:null,floatingVideo:null,floatPosition:null,audioElementHost:null,pageHideHandler:null};runtime.navigationHandler=()=>{if(runtime!==activeMeetingRuntime)return;if(runtime.room)minimizeLiveKitMeeting(runtime);else cancelPrejoin(runtime)};runtime.resizeHandler=()=>clampFloatingMeeting(runtime);activeMeetingRuntime=runtime;window.addEventListener('hashchange',runtime.navigationHandler);window.addEventListener('resize',runtime.resizeHandler);$$('[data-meeting-close]').forEach(button=>button.onclick=()=>cancelPrejoin(runtime));$('[data-preview-mic]').onclick=()=>togglePreviewKind(runtime,'audio');$('[data-preview-camera]').onclick=()=>togglePreviewKind(runtime,'video');$('[data-enter-meeting]').onclick=()=>enterLiveKitMeeting(runtime);await preparePreview(runtime)}

galleryCard=function(g){const cap=(state.lang==='ar'?g.caption_ar:g.caption_en)||g.caption_en||g.caption_ar||t('Community moment','لحظة من المجتمع'),deletable=same(g.author_id,authUser.id)||state.isAdmin;return `<article class="gallery-card" data-gallery-id="${esc(g.id)}"><img src="${esc(g.image_url)}" alt="${esc(cap)}" loading="lazy" decoding="async" onerror="this.closest('article').classList.add('media-error');this.remove()"><div class="gallery-tools">${g.featured?`<span class="status-pill live">${t('Featured','مميز')}</span>`:''}${state.isAdmin&&!g.approved?`<button data-approve-gallery="${g.id}">${t('Approve','موافقة')}</button>`:''}${state.isAdmin?`<button data-feature-gallery="${g.id}">${g.featured?t('Unfeature','إلغاء التمييز'):t('Feature','تمييز')}</button>`:''}${deletable?`<button class="danger" data-delete-gallery="${g.id}">${t('Delete','حذف')}</button>`:''}</div><div class="gallery-copy"><div class="tag-row">${(g.tags||[]).slice(0,3).map(tag=>`<span>#${esc(tag)}</span>`).join('')}</div><h3>${esc(cap)}</h3><p>${esc(authorName(g.author))} · ${esc(authorMeta(g.author))}</p></div></article>`};
function articleLanguageCounts(value){
  const text=String(value||'').replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&[a-z0-9#]+;/gi,' ');
  return {ar:(text.match(/[\u0600-\u06FF]/g)||[]).length,en:(text.match(/[A-Za-z]/g)||[]).length};
}
function articleTextActualLanguage(value){
  const counts=articleLanguageCounts(value);
  if(!counts.ar&&!counts.en)return '';
  return counts.ar>=counts.en?'ar':'en';
}
function articleHasActualLanguage(article,language){
  return [article?.content_en,article?.content_ar].some(value=>String(value||'').replace(/<[^>]*>/g,' ').trim()&&articleTextActualLanguage(value)===language);
}
function articlePrimaryLanguage(article){
  const values=[article?.content_en,article?.content_ar].filter(Boolean);
  let ar=0,en=0;
  values.forEach(value=>{const counts=articleLanguageCounts(value);ar+=counts.ar;en+=counts.en});
  if(ar||en)return ar>=en?'ar':'en';
  [article?.title_en,article?.title_ar,article?.excerpt_en,article?.excerpt_ar].filter(Boolean).forEach(value=>{const counts=articleLanguageCounts(value);ar+=counts.ar;en+=counts.en});
  return ar>=en?'ar':'en';
}
function articleDisplayLanguage(article){
  const explicit=state.view==='articles'&&(state.articleLanguageFilter==='en'||state.articleLanguageFilter==='ar')?state.articleLanguageFilter:'';
  return explicit&&articleHasActualLanguage(article,explicit)?explicit:articlePrimaryLanguage(article);
}
function articleFieldForLanguage(article,base,language){
  const named=article?.[base+'_'+language]||'';
  const other=article?.[base+'_'+(language==='ar'?'en':'ar')]||'';
  const candidates=[named,other].filter(Boolean);
  const actual=candidates.find(value=>articleTextActualLanguage(value)===language);
  return actual||named||other||'';
}
window.NEISArticleLanguage={
  counts:articleLanguageCounts,
  textLanguage:articleTextActualLanguage,
  has:articleHasActualLanguage,
  primary:articlePrimaryLanguage,
  display:articleDisplayLanguage,
  field:articleFieldForLanguage
};
articleCard=function(a){const language=articleDisplayLanguage(a),arabic=language==='ar',title=articleFieldForLanguage(a,'title',language)||t('Untitled','بدون عنوان'),excerpt=articleFieldForLanguage(a,'excerpt',language)||'',direction=arabic?'rtl':'ltr',editable=same(a.author_id,authUser.id)||state.isAdmin,cover=a.cover_url?`<img src="${esc(a.cover_url)}" alt="" loading="lazy" decoding="async">`:'';return `<article class="article-card" lang="${language}"><div class="article-cover"${a.cover_url?'':` style="background-image:${mediaCardPlaceholder(title)}"`}>${cover}</div><div class="article-copy"><div class="article-meta"><span class="post-kind">${a.status==='published'?(arabic?'مقال':'Article'):(arabic?'مسودة':'Draft')}</span><span>${formatDate(a.published_at||a.created_at)}</span></div><h3 dir="${direction}">${esc(title)}</h3><p dir="${direction}">${esc(excerpt)}</p><button class="author-link" data-author="${a.author_id}">${avatar({name:authorName(a.author),initials:initials(authorName(a.author))})}<span class="author-copy"><b>${esc(authorName(a.author))}</b><small>${esc(authorMeta(a.author))}</small></span></button><div class="article-actions"><button class="primary" data-read-article="${a.id}">${t('Read article','قراءة المقال')}</button>${editable?`<button class="secondary" data-edit-article="${a.id}">${t('Edit','تعديل')}</button><button class="secondary danger" data-delete-article="${a.id}">${t('Delete','حذف')}</button>`:''}</div></div></article>`};

newCircle=function(){if(!requireAccount())return;openModal(`<div class="modal-head"><div><h2>${t('Create a Circle','إنشاء مجتمع')}</h2><p>${t('Your Circle opens immediately and you become its owner.','يفتح المجتمع فورًا وتصبح أنت المالك.')}</p></div><button class="close" data-close>×</button></div><form id="createCircleForm"><label class="field">${t('Name','الاسم')}<input id="circleName" required minlength="3" maxlength="80"></label><label class="field">${t('Description','الوصف')}<textarea id="circleDescription" required rows="5" maxlength="1000"></textarea></label><div class="row"><label class="field">${t('Category','التصنيف')}<input id="circleCategory" value="General"></label><label class="field">${t('Privacy','الخصوصية')}<select id="circlePrivacy"><option value="public">${t('Public — anyone can view and join','عام — يمكن للجميع المشاهدة والانضمام')}</option><option value="private">${t('Private — membership requests','خاص — طلبات انضمام')}</option></select></label></div><label class="field">${t('Optional Circle cover (16:9)','غلاف المجتمع اختياري (16:9)')}<input id="circleCreateBannerInput" type="file" accept="image/*"></label><img id="circleCreateBannerPreview" class="upload-preview hidden" alt=""><p class="muted">${t('Selecting a cover opens the locked 16:9 cropper before upload.','عند اختيار غلاف، سيفتح محرر قص ثابت بنسبة 16:9 قبل الرفع.')}</p><div class="modal-actions"><button class="secondary" type="button" data-close>${t('Cancel','إلغاء')}</button><button id="createCircleSubmit" class="primary">${t('Create & open','إنشاء وفتح')}</button></div></form>`);
let croppedCoverFile=null,coverPreviewUrl='';
const coverInput=$('#circleCreateBannerInput'),coverPreview=$('#circleCreateBannerPreview');
if(coverInput)coverInput.onchange=async()=>{
  const file=coverInput.files?.[0]||null;
  coverInput.value='';
  if(!file)return;
  if(coverInput.dataset.cropBusy==='1')return;
  coverInput.dataset.cropBusy='1';coverInput.disabled=true;
  croppedCoverFile=null;
  if(coverPreviewUrl){URL.revokeObjectURL(coverPreviewUrl);coverPreviewUrl=''}
  if(coverPreview){coverPreview.removeAttribute('src');coverPreview.classList.add('hidden')}
  try{
    const imageEditor=window.NEISImageEditor;
    if(typeof imageEditor?.editFile!=='function')throw new Error(t('The image editor is not ready. Please try again.','محرر الصور غير جاهز. حاول مرة أخرى.'));
    const result=await imageEditor.editFile(file,16/9,null,{outputFormat:'webp'});
    if(!result?.file)return;
    croppedCoverFile=result.file;
    coverPreviewUrl=URL.createObjectURL(result.file);
    if(coverPreview){coverPreview.src=coverPreviewUrl;coverPreview.classList.remove('hidden')}
  }catch(error){
    console.error('[NEIS Circle creation cover crop]',error);
    toast(error?.message||safeError(error,'prepare this Circle cover'));
  }finally{
    coverInput.value='';coverInput.disabled=false;delete coverInput.dataset.cropBusy;
  }
};
$('#createCircleForm').onsubmit=async e=>{e.preventDefault();if(coverInput?.dataset.cropBusy==='1'){toast(t('Finish cropping the cover first.','أكمل قص الغلاف أولًا.'));return}const button=$('#createCircleSubmit');button.disabled=true;button.textContent=t('Creating…','جارٍ الإنشاء…');const {data,error}=await sb.rpc('create_circle',{circle_name:$('#circleName').value.trim(),circle_description:$('#circleDescription').value.trim(),circle_category:$('#circleCategory').value.trim()||'General',circle_privacy:$('#circlePrivacy').value});if(error){toast(safeError(error,'create this Circle'));button.disabled=false;button.textContent=t('Create & open','إنشاء وفتح');return}const [circleResult,membershipResult]=await Promise.all([sb.from('circles').select('id,owner_id,name,description,category,privacy,banner_url,created_at').eq('id',data).single(),sb.from('circle_members').select('circle_id,user_id,role,status,joined_at').eq('circle_id',data).eq('user_id',authUser.id).maybeSingle()]);const created=circleResult.data,ownerMembership=membershipResult.data,readError=circleResult.error||membershipResult.error;if(readError||!created||!ownerMembership){toast(safeError(readError||new Error('circle_creation_verification_failed'),'open the new Circle'));button.disabled=false;button.textContent=t('Create & open','إنشاء وفتح');return}if(!byId(state.circleRows,data))state.circleRows.unshift(created);await handleCircleMemberRealtime({eventType:'INSERT',new:ownerMembership});let coverSaved=true;if(croppedCoverFile){button.textContent=t('Saving cover…','جارٍ حفظ الغلاف…');coverSaved=await saveCircleBannerFromCroppedFile(croppedCoverFile,String(data),null,{quiet:true})}closeModal();if(coverPreviewUrl)URL.revokeObjectURL(coverPreviewUrl);routeTo(`circles/${data}/home`);toast(coverSaved?t('Circle created. You are the owner.','تم إنشاء المجتمع وأنت المالك.'):t('Circle created, but the cover could not be saved. You can add it from the Circle header.','تم إنشاء المجتمع، لكن تعذر حفظ الغلاف. يمكنك إضافته من رأس المجتمع.'))}}

function additionalSearchFallback(query){
 const q=normalize(query),rows=[];
 if(!q)return rows;
 const rank=(main,...parts)=>{
  const text=normalize(main);
  if(text===q)return 118;
  if(text.startsWith(q))return 103;
  if(text.includes(q))return 89;
  return parts.some(v=>normalize(Array.isArray(v)?v.join(' '):v).includes(q))?62:0;
 };
 (Array.isArray(state.articles)?state.articles:[]).filter(a=>a.status==='published').forEach(a=>{
  const title=a.title_en||a.title_ar||'Article';
  const relevance=Math.max(rank(title,a.title_ar,a.excerpt_en,a.excerpt_ar,a.tags,a.category),
    rank(a.title_ar||'',a.title_en,a.excerpt_en,a.excerpt_ar,a.tags,a.category));
  if(relevance)rows.push({type:'article',id:String(a.id),title,subtitle:a.category||'Article',
    preview:a.excerpt_en||a.excerpt_ar||'',created_at:a.published_at||a.created_at||null,relevance});
 });
 (Array.isArray(state.opportunities)?state.opportunities:[]).forEach(o=>{
  const relevance=rank(o.title,o.organization,o.description,o.opportunity_type,o.location);
  if(relevance)rows.push({type:'opportunity',id:String(o.id),title:o.title||'Opportunity',
   subtitle:[o.opportunity_type,o.organization].filter(Boolean).join(' · '),
   preview:o.description||'',created_at:o.created_at||null,relevance});
 });
 return rows;
}
function mergeSearchMatches(...groups){
 const found=new Map();
 for(const item of groups.flat()){
  if(!item||!item.id||!item.type)continue;
  const key=item.type+':'+item.id;
  if(!found.has(key)||Number(item.relevance||0)>Number(found.get(key).relevance||0))found.set(key,item);
 }
 return [...found.values()].sort((a,b)=>Number(b.relevance||0)-Number(a.relevance||0)||
    new Date(b.created_at||0)-new Date(a.created_at||0)).slice(0,80);
}
async function searchAdditionalContent(query){
 // Avoid RPC changes and search only user-visible rows under existing RLS.
 // PostgREST's OR grammar requires an escaped, punctuation-free term.
 const term=String(query||'').replace(/[^\p{L}\p{N}\s_-]/gu,' ').replace(/\s+/g,' ').trim().slice(0,85);
 if(!term||!sb)return [];
 const needle='%'+term+'%';
 const articleFilter=['title_en','title_ar','excerpt_en','excerpt_ar'].map(field=>field+'.ilike.'+needle).join(',');
 const opportunityFilter=['title','description','organization','opportunity_type'].map(field=>field+'.ilike.'+needle).join(',');
 const requests=[
  sb.from('articles').select('id,title_en,title_ar,excerpt_en,excerpt_ar,category,published_at,created_at,status').eq('status','published').or(articleFilter).limit(25),
  sb.from('opportunities').select('id,title,description,organization,opportunity_type,created_at').or(opportunityFilter).limit(20)
 ];
 const results=await Promise.allSettled(requests);
 const [articles,opportunities]=results.map(x=>x.status==='fulfilled'&&!x.value.error?x.value.data||[]:[]);
 const q=normalize(query);
 const rank=(text,secondary)=>{
  const primary=normalize(text);return primary===q?118:primary.startsWith(q)?103:primary.includes(q)?88:normalize(secondary).includes(q)?58:50;
 };
 return [
  ...articles.map(a=>({type:'article',id:String(a.id),title:a.title_en||a.title_ar||t('Article','مقال'),
   subtitle:a.category||t('Article','مقال'),preview:a.excerpt_en||a.excerpt_ar||'',
   created_at:a.published_at||a.created_at||null,
   relevance:Math.max(rank(a.title_en,a.excerpt_en),rank(a.title_ar,a.excerpt_ar))})),
  ...opportunities.map(o=>({type:'opportunity',id:String(o.id),title:o.title||t('Opportunity','فرصة'),
   subtitle:[o.opportunity_type,o.organization].filter(Boolean).join(' · '),
   preview:String(o.description||'').slice(0,260),created_at:o.created_at||null,
   relevance:rank(o.title,o.description)}))
 ];
}
function localSearchFallback(query){
  const q=normalize(query),score=(primary,...rest)=>{const first=normalize(primary);if(first===q)return 120;if(first.startsWith(q))return 100;if(first.includes(q))return 85;return rest.some(value=>normalize(value).includes(q))?55:0};
  const rows=[];
  state.members.forEach(p=>{const relevance=score(p.full_name,p.username,p.grade,p.branch,p.bio,p.interests);if(relevance)rows.push({type:'profile',id:String(p.id),title:p.full_name||t('NEIS Student','طالب NEIS'),subtitle:[p.username?'@'+p.username:'',p.grade,p.branch].filter(Boolean).join(' · '),preview:p.bio||(p.interests||[]).join(' · '),created_at:null,relevance})});
  state.posts.forEach(p=>{const relevance=score(p.title,p.body,p.tags,p.kind,p.user);if(relevance)rows.push({type:'post',id:String(p.id),title:p.title||t('Post','منشور'),subtitle:[p.kind,p.user].filter(Boolean).join(' · '),preview:p.body||'',created_at:p.created_at||null,relevance})});
  state.circleRows.forEach(c=>{const relevance=score(c.name,c.description,c.category);if(relevance)rows.push({type:'circle',id:String(c.id),title:c.name,subtitle:[c.category,c.privacy==='private'?t('Private Circle','مجتمع خاص'):t('Public Circle','مجتمع عام')].filter(Boolean).join(' · '),preview:c.description||'',created_at:c.created_at||null,relevance})});
  return mergeSearchMatches(rows,additionalSearchFallback(query));
}
async function performSearch(query,renderAfter=true){
  query=String(query||'').trim();const requestId=++searchRequestId;
  if(query.length<2){state.searchResults=[];state.searchLoading=false;state.dataErrors.search=null;if(state.view==='search')render();renderSuggestions();return}
  state.searchLoading=true;state.dataErrors.search=null;state.searchResults=[];
  if(renderAfter&&state.view==='search')render();else renderSuggestions();
  try{
    const request=sb?.rpc('global_search',{search_query:query,result_limit:40});
    if(!request)throw new Error('search_connection_unavailable');
    const [main,extra]=await Promise.all([
      Promise.race([request,new Promise((_,reject)=>setTimeout(()=>reject(new Error('search_timeout')),10000))])
        .catch(error=>({data:null,error})),
      Promise.race([searchAdditionalContent(query),new Promise(resolve=>setTimeout(()=>resolve([]),9000))])
        .catch(()=>[])
    ]);
    if(requestId!==searchRequestId)return;
    const base=main.error?localSearchFallback(query):Array.isArray(main.data)?main.data:[];
    state.searchResults=mergeSearchMatches(base,extra,additionalSearchFallback(query));
    state.dataErrors.search=null;
  }catch(error){
    if(requestId!==searchRequestId)return;
    const fallback=localSearchFallback(query);state.searchResults=fallback;
    state.dataErrors.search=state.platformReady?null:error;
    if(!state.platformReady)toast(safeError(error,'search'));
  }finally{
    if(requestId!==searchRequestId)return;
    state.searchLoading=false;
    if(state.view==='search'&&normalize(state.query)===normalize(query))render();
    renderSuggestions();
    // Resolve the actual author profiles for post/article and other result types.
    // The portrait bridge is intentionally optional; search works even if it is absent.
    window.NEISSearchAvatarUi?.hydrate(state.searchResults,requestId);
  }
}
function searchView(){let items=state.searchResults;if(state.searchTab!=='all')items=items.filter(x=>x.type===state.searchTab);const tabs=[['all',t('All','الكل')],['profile',t('People','الأشخاص')],['post',t('Posts','المنشورات')],['article',t('Articles','المقالات')],['opportunity',t('Opportunities','الفرص')],['circle',t('Circles','المجتمعات')]];return `${pageTitle(`${t('Search','بحث')}: “${esc(state.query)}”`,t('Search people, posts, articles, opportunities and Circles.','ابحث عن الأشخاص والمنشورات والمقالات والفرص والمجتمعات.'))}<div class="search-page-tools"><div class="tabs">${tabs.map(([v,l])=>{const count=v==='all'?state.searchResults.length:state.searchResults.filter(x=>x.type===v).length;return `<button class="${state.searchTab===v?'active':''}" data-search-tab="${v}">${l}${!state.searchLoading?` <b>${count}</b>`:''}</button>`}).join('')}</div>${state.query?`<button class="secondary" data-clear-global-search>${t('Clear search','مسح البحث')}</button>`:''}</div><div class="result-list search-results-list">${state.searchLoading?'<div class="loading-card"></div><div class="loading-card"></div>':state.dataErrors.search?`<div class="error-state"><b>${t('Search could not load.','تعذر تحميل البحث.')}</b><span>${t('Check your connection, then try again.','تحقق من الاتصال ثم حاول مرة أخرى.')}</span><button class="secondary" data-retry-search>${t('Try again','إعادة المحاولة')}</button></div>`:items.length?items.map(searchRow).join(''):emptyState(t('No results','لا توجد نتائج'),t('Try a different phrase or spelling.','جرّب عبارة أو كتابة مختلفة.'))}</div>`}
function highlight(value){const q=state.query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');return q?esc(value).replace(new RegExp(`(${q})`,'ig'),'<mark>$1</mark>'):esc(value)}
function searchSubtitleMarkup(x){
  const raw=String(x.subtitle||'');
  if(x.type!=='profile')return esc(raw);
  const match=/^@?([A-Za-z0-9_]{1,30})(.*)$/.exec(raw);
  if(!match)return esc(raw);
  return (window.NEISI18N?.usernameMarkup(match[1])||('<bdi dir="ltr">@'+esc(match[1])+'</bdi>'))+esc(match[2]);
}
function searchRow(x){return `<button class="result-row" data-search-open="${x.type}" data-search-id="${esc(x.id)}">${window.NEISSearchAvatarUi?.markup(x)||'<span class="entity-icon">ST</span>'}<div><h3>${highlight(x.title||'')}</h3><p>${searchSubtitleMarkup(x)} · ${highlight(x.preview||'')}</p></div>${x.created_at?`<time>${relative(x.created_at)}</time>`:'<span>→</span>'}</button>`}
function renderSuggestions(){const box=$('#searchSuggestions');if(!box)return;const q=$('#globalSearch')?.value.trim()||'';if(q.length<2||state.view==='search'){box.classList.add('hidden');if(typeof syncSearchChrome==='function')syncSearchChrome();return}const items=state.searchResults.slice(0,7);box.innerHTML=state.searchLoading?'<div class="search-suggest-loading"><i></i><span>'+t('Searching…','جارٍ البحث…')+'</span></div>':items.length?items.map((x,i)=>`<button class="suggest-item ${i===searchIndex?'active':''}" role="option" data-search-open="${x.type}" data-search-id="${esc(x.id)}">${window.NEISSearchAvatarUi?.markup(x)||'<span class="entity-icon">ST</span>'}<span><b>${highlight(x.title||'')}</b><small>${x.type==='profile'?searchSubtitleMarkup(x):esc(x.preview||x.subtitle||'')}</small></span></button>`).join(''):`<div class="empty search-suggest-empty"><span>${t('No suggestions','لا توجد اقتراحات')}</span></div>`;box.classList.remove('hidden');if(typeof syncSearchChrome==='function')syncSearchChrome();bindV6(box)}

function notificationsView(){const unread=state.notifications.filter(n=>!n.read_at).length;return `${pageTitle(t('Notifications','الإشعارات'),t('Replies, messages, follows and Circle activity.','الردود والرسائل والمتابعات ونشاط المجتمعات.'),unread?`<button class="secondary" data-mark-all-read>${t('Mark all read','تحديد الكل كمقروء')}</button>`:'' )}<div class="result-list">${state.notifications.length?state.notifications.map(n=>{const formatted=window.NEISI18N?.formatNotification(n,state.lang)||{title:n.title||'NEIS Circle',body:n.body||'',icon:'bell'};const iconMarkup=window.NEISI18N?.notificationIconMarkup(formatted.icon)||'♢';return `<button class="notification-row ${n.read_at?'':'unread'}" data-open-notification="${n.id}" data-route="${esc(n.route||'notifications')}"><span class="entity-icon notification-type-icon">${formatted.iconMarkup||iconMarkup}</span><div><b dir="auto">${esc(formatted.title)}</b><p dir="auto">${esc(formatted.body)}</p></div><time>${relative(n.created_at)}</time></button>`}).join(''):emptyState(t('No notifications','لا توجد إشعارات'),t('Your notifications will appear here.','ستظهر إشعاراتك هنا.'))}</div>`}

function notificationTargetRoute(item){
  if(!item)return 'notifications';
  let route=String(item.route||'').trim();
  route=route.replace(/^https?:\/\/[^/]+/i,'').replace(/^\/?#\/?/,'').replace(/^\/+/, '');
  const entityType=String(item.entity_type||item.type||'').trim().toLowerCase();
  const entityId=String(item.entity_id||'').trim();
  const join=route.includes('?')?'&':'?';
  if(!route||route==='notifications'){
    if(entityId&&['profile','user','follow'].includes(entityType))route='profile/'+encodeURIComponent(entityId);
    else if(entityId&&['circle','circle_post','circle_chat'].includes(entityType))route='circles/'+encodeURIComponent(entityId)+'/home';
    else if(entityId&&entityType==='article')route='articles/'+encodeURIComponent(entityId);
    else if(entityId&&entityType==='opportunity')route='opportunities?opportunity='+encodeURIComponent(entityId);
    else if(entityId&&entityType==='study_resource')route='study?resource='+encodeURIComponent(entityId);
    else if(entityId&&entityType==='meeting')route='circles/'+encodeURIComponent(item.circle_id||'')+'/meetings?meeting='+encodeURIComponent(entityId);
    else if(entityId&&entityType==='post')route='post/'+encodeURIComponent(entityId);
  }

  // A Circle post is not rendered in the public Home feed. Route it to its
  // Circle Posts tab so the notification can actually reach the post card.
  if(entityId&&entityType==='post'){
    const post=state.posts.find(row=>same(row.id,entityId));
    if(post?.circle_id)return `circles/${encodeURIComponent(post.circle_id)}/home?post=${encodeURIComponent(post.id)}`;
  }

  if(entityId&&entityType==='comment'&&route.startsWith('post/'))return route+(route.includes('comment=')?'':join+'comment='+encodeURIComponent(entityId));
  if(entityId&&entityType==='article_comment'&&route.startsWith('articles/'))return route+(route.includes('comment=')?'':join+'comment='+encodeURIComponent(entityId));
  if(entityId&&entityType==='message'&&route.startsWith('messages/'))return route+(route.includes('message=')?'':join+'message='+encodeURIComponent(entityId));
  if(entityId&&entityType==='circle_message'&&route.includes('/chat'))return route+(route.includes('message=')?'':join+'message='+encodeURIComponent(entityId));
  return route;
}

let notificationPostOpenSequence=0;
function focusNotificationPostTarget(postId){
  if(typeof document==='undefined')return;
  let attempts=0;
  const expectedHash='#/post/'+encodeURIComponent(String(postId));
  const focus=()=>{
    if(String(location.hash||'')!==expectedHash)return;
    const post=document.querySelector('#post-'+CSS.escape(String(postId)));
    if(post){
      post.classList.add('notification-target-highlight');
      post.scrollIntoView?.({behavior:'smooth',block:'center'});
      setTimeout(()=>post.classList.remove('notification-target-highlight'),2600);
      state.notificationPostTarget='';
      return;
    }
    if(attempts++<30)setTimeout(focus,120);
  };
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(focus);
  else setTimeout(focus,0);
}
async function openNotificationPostTarget(item,fallbackRoute='notifications',requestSequence){
  const entityType=String(item?.entity_type||item?.type||'').trim().toLowerCase();
  const postId=String(item?.entity_id||'').trim();
  if(entityType!=='post'||!postId){
    routeTo(notificationTargetRoute(item)||fallbackRoute||'notifications');
    return false;
  }
  const known=(state.posts||[]).find(row=>same(row.id,postId));
  if(known){
    const resolved=notificationTargetRoute(item)||fallbackRoute||'post/'+encodeURIComponent(postId);
    const currentHash=typeof location!=='undefined'?String(location.hash||''):'';
    if(currentHash!=='#/'+resolved)routeTo(resolved);
    else if(resolved==='post/'+encodeURIComponent(postId))focusNotificationPostTarget(postId);
    return true;
  }
  const sequence=requestSequence??++notificationPostOpenSequence;
  const destination='post/'+encodeURIComponent(postId);
  const currentHash=typeof location!=='undefined'?String(location.hash||''):'';
  if(currentHash!=='#/'+destination)routeTo(destination);
  if(!sb||!authUser?.id)return false;
  try{
    const {data,error}=await sb.from('posts')
      .select(postRealtimeFields)
      .eq('id',postId)
      .maybeSingle();
    if(error)throw error;
    if(!data){
      console.warn('[NEIS notification post target] Post is not available:',postId);
      return false;
    }
    const alreadyInserted=(state.posts||[]).some(row=>same(row.id,postId));
    if(!alreadyInserted)await handlePostRealtime({eventType:'INSERT',new:data});
    if(sequence!==notificationPostOpenSequence)return true;
    if(String(location.hash||'')!=='#/'+destination)return true;
    const loaded=(state.posts||[]).find(row=>same(row.id,postId));
    if(!loaded)return false;
    const resolved=notificationTargetRoute({...item,route:destination})||destination;
    if(resolved!==destination)routeTo(resolved);
    else focusNotificationPostTarget(postId);
    return true;
  }catch(error){
    console.error('[NEIS notification post target load]',error);
    return false;
  }
}

/* Notifications use one capture-phase click path so they remain navigable even
   when a rerender replaces their DOM nodes or a child element receives the tap.
   Read state is optimistic; the route change never waits for the network. */
if(!window.__neisNotificationClickDelegateV1){
  window.__neisNotificationClickDelegateV1=true;
  document.addEventListener('click',event=>{
    const target=event.target?.closest?.('[data-open-notification]');
    if(!target)return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    const id=String(target.dataset.openNotification||'').trim();
    if(!id)return;
    const item=(state.notifications||[]).find(row=>same(row.id,id));
    const route=notificationTargetRoute(item)||target.dataset.route||'notifications';
    const requestSequence=++notificationPostOpenSequence;
    const previousReadAt=item?.read_at||null;
    const readAt=previousReadAt||new Date().toISOString();

    if(item&&!item.read_at){
      item.read_at=readAt;
      updateBadges();
    }
    if(String(item?.entity_type||item?.type||'').trim().toLowerCase()==='post'&&item?.entity_id){
      openNotificationPostTarget(item,route,requestSequence).catch(error=>{
        console.warn('[NEIS notification post target]',error);
      });
    }else{
      routeTo(route);
    }

    if(previousReadAt||!authUser?.id||!sb)return;
    Promise.resolve().then(()=>sb.from('notifications')
      .update({read_at:readAt})
      .eq('user_id',authUser.id)
      .eq('id',id)
    ).then(result=>{
      if(result?.error)throw result.error;
    }).catch(error=>{
      console.error('[NEIS notification click/read]',error);
      refreshNotificationsOnly(true,{force:true}).catch(refreshError=>{
        console.warn('[NEIS notification read reconciliation]',refreshError);
      });
    });
  },true);
}

const originalAdmin=admin;
const normalizedReportStatus=value=>String(value||'').trim().toLowerCase();
const canControlAuthorLikeEmails=()=>state.isAdmin&&String(authUser?.email||'').trim().toLowerCase()===AUTHOR_LIKE_EMAIL_ADMIN;
const canOpenAdminModerationTargets=()=>state.isAdmin&&String(authUser?.email||'').trim().toLowerCase()===AUTHOR_LIKE_EMAIL_ADMIN;
const canOpenDmSafetyReview=()=>state.isAdmin&&isMainAdminUser();
async function openAdminModerationTarget(type,id){
  if(!canOpenAdminModerationTargets()||!type||!id)return;
  const targetType=String(type),targetId=String(id),feedItem=adminModerationFeedItem(targetType,targetId);
  if(targetType==='post'){
    const post=byId(state.posts,targetId)||feedItem;
    if(!post){toast(t('This post is no longer available.','هذا المنشور لم يعد متاحًا.'));return}
    if(post.circle_id)routeTo(`circles/${encodeURIComponent(post.circle_id)}/home?post=${encodeURIComponent(targetId)}`);
    else routeTo(`post/${encodeURIComponent(targetId)}`);
    return;
  }
  if(targetType==='reply'){
    const reply=byId(state.allComments,targetId)||feedItem;
    const postId=reply?.post_id||reply?.parent_id;
    const post=postId?byId(state.posts,postId):null;
    const circleId=post?.circle_id||reply?.circle_id;
    if(!reply||!postId){toast(t('This reply is no longer available.','هذا الرد لم يعد متاحًا.'));return}
    if(circleId){
      routeTo(`circles/${encodeURIComponent(circleId)}/home?post=${encodeURIComponent(postId)}`);
      if(post)setTimeout(()=>comments(post.id,reply.id),140);
    }else routeTo(`post/${encodeURIComponent(postId)}?comment=${encodeURIComponent(targetId)}`);
    return;
  }
  if(targetType==='article comment'){
    const articleId=feedItem?.parent_id;
    if(!articleId){toast(t('This article comment is no longer available.','تعليق المقال لم يعد متاحًا.'));return}
    routeTo(`articles/${encodeURIComponent(articleId)}?comment=${encodeURIComponent(targetId)}`);
    return;
  }
  if(targetType==='circle'){
    routeTo(`circles/${encodeURIComponent(targetId)}/home`);
    return;
  }
  if(targetType==='meeting'){
    const meeting=byId(state.circleMeetings,targetId)||feedItem;
    if(!meeting?.circle_id){toast(t('This meeting is no longer available.','هذا الاجتماع لم يعد متاحًا.'));return}
    routeTo(`circles/${encodeURIComponent(meeting.circle_id)}/meetings?meeting=${encodeURIComponent(targetId)}`);
    return;
  }
  if(targetType==='circle message'){
    const message=byId(state.circleMessages,targetId)||feedItem;
    if(!message?.circle_id){toast(t('This message is no longer available.','هذه الرسالة لم تعد متاحة.'));return}
    routeTo(`circles/${encodeURIComponent(message.circle_id)}/chat?message=${encodeURIComponent(targetId)}`);
    return;
  }
  if(targetType==='gallery'){
    state.galleryFilter='All';
    routeTo('gallery');
    setTimeout(()=>{
      const card=document.querySelector(`.gallery-card[data-gallery-id="${CSS.escape(targetId)}"]`);
      if(!card)return;
      card.classList.add('notification-target-highlight');
      card.scrollIntoView({behavior:'smooth',block:'center'});
      setTimeout(()=>card.classList.remove('notification-target-highlight'),2600);
    },140);
    return;
  }
  if(targetType==='article'){
    routeTo(`articles/${encodeURIComponent(targetId)}`);
    return;
  }
  if(targetType==='opportunity'){
    routeTo(`opportunities?opportunity=${encodeURIComponent(targetId)}`);
    return;
  }
  if(targetType==='study resource'){
    routeTo(`study?resource=${encodeURIComponent(targetId)}`);
  }
}
async function loadAuthorLikeEmailSetting(){
  if(!canControlAuthorLikeEmails()||authorLikeEmailSettingLoading)return;
  authorLikeEmailSettingLoading=true;
  const {data,error}=await sb.rpc('get_author_like_email_setting');
  authorLikeEmailSettingLoading=false;
  if(error){console.error('[NEIS author like email setting]',error);toast(t('Could not load the email notification setting.','تعذر تحميل إعداد إشعارات البريد الإلكتروني.'));return}
  authorLikeEmailSetting=!!data;
  if(state.view==='admin')render();
}
function syncAdminSwitch(el,on){
  if(!el)return;
  el.classList.toggle('is-on',!!on);
  el.setAttribute('aria-checked',on?'true':'false');
  const label=el.querySelector('b');if(label)label.textContent=on?t('On','مفعّل'):t('Off','متوقف');
}
async function persistAdminSetting(button,stateName,next,rpcName,datasetKey,errorAction){
  const previous=stateName.get();
  stateName.set(next);
  if(button){
    button.disabled=true;
    button.dataset[datasetKey]=next?'false':'true';
    syncAdminSwitch(button,next);
  }
  const {data,error}=await sb.rpc(rpcName,{desired_enabled:next});
  if(error){
    stateName.set(previous);
    if(button?.isConnected){
      button.disabled=false;
      button.dataset[datasetKey]=previous?'false':'true';
      syncAdminSwitch(button,previous);
    }
    toast(safeError(error,errorAction));
    return;
  }
  const saved=!!data;
  stateName.set(saved);
  if(button?.isConnected){
    button.disabled=false;
    button.dataset[datasetKey]=saved?'false':'true';
    syncAdminSwitch(button,saved);
  }
}
async function changeAuthorLikeEmailSetting(enabled){
  if(!canControlAuthorLikeEmails())return;
  return persistAdminSetting(
    document.querySelector('[data-author-like-email-toggle]'),
    {get:()=>authorLikeEmailSetting===true,set:value=>{authorLikeEmailSetting=!!value}},
    !!enabled,'set_author_like_email_setting','authorLikeEmailToggle','change the author like email setting'
  );
}
async function changeAdminDmEmailSetting(enabled){
  if(!canControlAuthorLikeEmails())return;
  return persistAdminSetting(
    document.querySelector('[data-admin-dm-email-toggle]'),
    {get:()=>adminDmEmailSetting===true,set:value=>{adminDmEmailSetting=!!value}},
    !!enabled,'set_admin_dm_email_setting','adminDmEmailToggle','change the admin DM email setting'
  );
}
async function changeAdminPostEmailSetting(enabled){
  if(!canControlAuthorLikeEmails())return;
  return persistAdminSetting(
    document.querySelector('[data-admin-post-email-toggle]'),
    {get:()=>adminPostEmailSetting===true,set:value=>{adminPostEmailSetting=!!value}},
    !!enabled,'set_admin_post_email_setting','adminPostEmailToggle','change the admin post email setting'
  );
}
function adminToggleRow(label,enabled,attrs='',loading=false){
  const on=!!enabled;
  return `<div class="admin-toggle-row" ${attrs.includes('data-author-like-email-toggle')?'data-author-like-email-setting':''}${attrs.includes('data-admin-dm-email-toggle')?' data-admin-dm-email-setting':''}${attrs.includes('data-admin-post-email-toggle')?' data-admin-post-email-setting':''}>
    <span>${label}</span>
    <button type="button" class="admin-switch ${on?'is-on':''}" role="switch" aria-checked="${on?'true':'false'}" ${attrs} ${loading?'disabled':''}>
      <i aria-hidden="true"></i><b>${loading?'…':on?t('On','مفعّل'):t('Off','متوقف')}</b>
    </button>
  </div>`;
}
const ADMIN_CONTENT_MODERATION_HIDDEN_KEY='neis-admin-content-moderation-hidden-v1';
const ADMIN_MEMBERS_BRANCHES_HIDDEN_KEY='neis-admin-members-branches-hidden-v1';
const adminContentModerationHidden=()=>localStorage.getItem(ADMIN_CONTENT_MODERATION_HIDDEN_KEY)==='1';
const adminMembersBranchesHidden=()=>localStorage.getItem(ADMIN_MEMBERS_BRANCHES_HIDDEN_KEY)==='1';

function adminEmailBroadcastKey(type,id){return String(type||'').toLowerCase()+':'+String(id||'')}
const ADMIN_MODERATION_TYPES=[
  ['all','All content','كل المحتوى'],
  ['post','Posts','المنشورات'],
  ['reply','Post replies','ردود المنشورات'],
  ['article','Articles','المقالات'],
  ['article comment','Article comments','تعليقات المقالات'],
  ['circle','Circles','المجتمعات'],
  ['circle message','Circle messages','رسائل المجتمعات'],
  ['meeting','Meetings','الاجتماعات'],
  ['gallery','Gallery','المعرض'],
  ['opportunity','Opportunities','الفرص'],
  ['study resource','Study resources','مصادر الدراسة']
];
const ADMIN_EMAILABLE_CONTENT_TYPES=new Set(['post','reply','circle','meeting','circle message','gallery','article','opportunity','study resource']);
function adminModerationRange(){
  const period=adminContentModeration.period;
  if(period==='custom'){
    const from=adminContentModeration.from?new Date(adminContentModeration.from+'T00:00:00').toISOString():null;
    const to=adminContentModeration.to?new Date(new Date(adminContentModeration.to+'T00:00:00').getTime()+86400000).toISOString():null;
    return {from,to};
  }
  if(period==='all')return {from:null,to:null};
  const days=Number(period||0);
  return {from:Number.isFinite(days)&&days>0?new Date(Date.now()-days*86400000).toISOString():null,to:null};
}
async function loadAdminContentModerationFeed({append=false}={}){
  if(!canOpenAdminModerationTargets()||adminContentModeration.loading)return;
  adminContentModeration.loading=true;
  if(!append)adminContentModeration.offset=0;
  const range=adminModerationRange();
  const {data,error}=await sb.rpc('admin_get_content_moderation_feed',{
    type_input:adminContentModeration.type,
    from_input:range.from,
    to_input:range.to,
    search_input:adminContentModeration.query||null,
    sort_input:adminContentModeration.sort,
    limit_input:200,
    offset_input:adminContentModeration.offset
  });
  adminContentModeration.loading=false;
  if(error){console.error('[NEIS moderation feed]',error);toast(safeError(error,'load content moderation'));return}
  const rows=Array.isArray(data)?data:[];
  adminContentModeration.items=append?[...adminContentModeration.items,...rows]:rows;
  adminContentModeration.offset=adminContentModeration.items.length;
  adminContentModeration.hasMore=rows.length===200;
  adminContentModeration.loaded=true;
  if(state.view==='admin')render();
}
async function loadAdminModerationEmailData(){
  if(!canOpenAdminModerationTargets())return;
  if(!adminContentModeration.loaded&&!adminContentModeration.loading)loadAdminContentModerationFeed();
  if(window.__neisAdminBroadcastHistoryLoading)return;
  window.__neisAdminBroadcastHistoryLoading=true;
  const {data,error}=await sb.rpc('get_admin_content_email_broadcasts');
  window.__neisAdminBroadcastHistoryLoading=false;
  if(!error)adminContentEmailBroadcasts=data||{};
  if(state.view==='admin')render();
}
async function checkAdminEmailCapacity(requiredRecipients){
  const required=Math.max(0,Number(requiredRecipients||0));
  const {data:sessionData,error:sessionError}=await sb.auth.getSession();
  const accessToken=sessionData?.session?.access_token||'';
  if(sessionError||!accessToken){toast(t('Your session needs to be refreshed before checking email capacity.','يجب تحديث جلستك قبل التحقق من سعة البريد.'));return null}
  const {data,error}=await sb.functions.invoke('brevo-email-capacity',{
    body:{required_recipients:required},
    headers:{Authorization:`Bearer ${accessToken}`}
  });
  if(error||!data){console.error('[NEIS Brevo capacity]',error);toast(t('Could not verify Brevo capacity, so nothing was sent.','تعذر التحقق من سعة Brevo، لذلك لم يتم إرسال أي شيء.'));return null}
  const credits=data.credits===null?null:Number(data.credits);
  if(data.allowed!==true){
    toast(t('Brevo has only','متبقي في Brevo فقط')+' '+Number(credits||0)+' '+t('emails today, but this needs','رسائل اليوم، بينما هذا الإرسال يحتاج')+' '+required+'. '+t('Nothing was queued.','لم تتم إضافة أي رسالة لقائمة الانتظار.'));
    return null;
  }
  return {credits,required};
}

async function sendAdminContentEmail(type,id,title){
  if(!canControlAuthorLikeEmails()||!ADMIN_EMAILABLE_CONTENT_TYPES.has(String(type||'').toLowerCase()))return;
  const key=adminEmailBroadcastKey(type,id),previous=adminContentEmailBroadcasts[key]||null;
  const {data:preview,error:previewError}=await sb.rpc('admin_preview_content_email_audience',{
    content_type_input:type,
    content_id_input:String(id)
  });
  if(previewError){toast(safeError(previewError,'preview this email audience'));return}
  const count=Number(preview?.recipient_count||0),circleOnly=preview?.scope==='circle';
  if(!count){toast(t('No eligible email recipients were found.','لم يتم العثور على مستلمين مؤهلين بالبريد.'));return}
  const capacity=await checkAdminEmailCapacity(count);
  if(!capacity)return;
  const resend=!!previous;
  openModal(`<div class="modal-head"><div><h2>${resend?t('Send this email again?','إرسال هذا البريد مرة أخرى؟'):t('Email this content?','إرسال هذا المحتوى بالبريد؟')}</h2><p>${esc(title||t('Selected content','المحتوى المحدد'))}</p></div><button class="close" data-admin-email-cancel>×</button></div>
    <div class="admin-email-confirm-summary"><strong>${count}</strong><span>${circleOnly?t('active Circle members with confirmed emails','عضو نشط في المجتمع لديه بريد مؤكد'):t('active accounts with confirmed emails','حساب نشط لديه بريد مؤكد')}</span></div>
    <p class="confirm-copy">${circleOnly?t('This content belongs to a Circle, so the email will stay inside that Circle.','هذا المحتوى داخل مجتمع، لذلك سيصل البريد لأعضاء المجتمع فقط.'):t('This will send an email about this exact content to all eligible active accounts.','سيتم إرسال بريد عن هذا المحتوى المحدد إلى كل الحسابات النشطة المؤهلة.')}</p>
    ${previous?`<p class="admin-email-previous">${t('Previously emailed','تم الإرسال سابقًا')} · ${when(previous.sent_at)} · ${Number(previous.recipient_count||0)} ${t('recipients','مستلم')}</p>`:''}
    <div class="modal-actions"><button class="secondary" data-admin-email-cancel>${t('Cancel','إلغاء')}</button><button class="primary" data-admin-email-confirm>${resend?t('Send again','إرسال مرة أخرى'):t('Email everyone','إرسال البريد للجميع')}</button></div>`);
  $$('[data-admin-email-cancel]').forEach(button=>button.onclick=closeModal);
  const confirm=$('[data-admin-email-confirm]');
  if(confirm)confirm.onclick=async()=>{
    if(confirm.disabled)return;
    confirm.disabled=true;
    const freshCapacity=await checkAdminEmailCapacity(count);
    if(!freshCapacity){confirm.disabled=false;return}
    const {data,error}=await sb.rpc('admin_email_content_to_audience',{
      content_type_input:type,
      content_id_input:String(id),
      force_resend_input:resend
    });
    if(error){confirm.disabled=false;toast(safeError(error,'send this content email'));return}
    adminContentEmailBroadcasts[key]={sent_at:data?.sent_at||new Date().toISOString(),recipient_count:Number(data?.recipient_count||0)};
    closeModal();render();
    toast(t('Email sending started for','بدأ إرسال البريد إلى')+' '+Number(data?.recipient_count||0)+' '+t('recipients.','مستلم.'));
  };
}
async function deleteAdminModerationFeedItem(type,id,title){
  if(!canOpenAdminModerationTargets())return;
  if(!await confirmAction(t('Delete content?','حذف المحتوى؟'),title||t('Selected content','المحتوى المحدد')))return;
  const {data,error}=await sb.rpc('admin_delete_moderation_content',{content_type_input:type,content_id_input:String(id)});
  if(error||!data){toast(error?safeError(error,'delete this content'):t('This content could not be deleted.','تعذر حذف هذا المحتوى.'));return}
  adminContentModeration.items=adminContentModeration.items.filter(row=>!(String(row.content_type)===String(type)&&same(row.content_id,id)));
  adminContentModeration.offset=adminContentModeration.items.length;
  render();
  toast(t('Content deleted.','تم حذف المحتوى.'));
}
function adminModerationFeedItem(type,id){
  return (adminContentModeration.items||[]).find(row=>String(row.content_type)===String(type)&&same(row.content_id,id))||null;
}
function adminModerationFiltersMarkup(){
  const custom=adminContentModeration.period==='custom';
  return `<div class="admin-content-filters">
    <div class="admin-content-search"><input id="adminContentSearch" type="search" autocomplete="off" placeholder="${t('Search content or author…','ابحث في المحتوى أو الكاتب…')}" value="${esc(adminContentModeration.query||'')}"><button class="secondary" data-admin-content-search>${t('Search','بحث')}</button></div>
    <select data-admin-content-type aria-label="${t('Content type','نوع المحتوى')}">${ADMIN_MODERATION_TYPES.map(([value,en,ar])=>`<option value="${esc(value)}" ${adminContentModeration.type===value?'selected':''}>${t(en,ar)}</option>`).join('')}</select>
    <select data-admin-content-period aria-label="${t('Time period','الفترة الزمنية')}">
      <option value="all" ${adminContentModeration.period==='all'?'selected':''}>${t('All time','كل الوقت')}</option>
      <option value="1" ${adminContentModeration.period==='1'?'selected':''}>${t('Last 24 hours','آخر 24 ساعة')}</option>
      <option value="7" ${adminContentModeration.period==='7'?'selected':''}>${t('Last 7 days','آخر 7 أيام')}</option>
      <option value="30" ${adminContentModeration.period==='30'?'selected':''}>${t('Last 30 days','آخر 30 يوم')}</option>
      <option value="90" ${adminContentModeration.period==='90'?'selected':''}>${t('Last 90 days','آخر 90 يوم')}</option>
      <option value="365" ${adminContentModeration.period==='365'?'selected':''}>${t('Last year','آخر سنة')}</option>
      <option value="custom" ${custom?'selected':''}>${t('Custom dates','تاريخ مخصص')}</option>
    </select>
    <select data-admin-content-sort aria-label="${t('Sort','الترتيب')}">
      <option value="newest" ${adminContentModeration.sort==='newest'?'selected':''}>${t('Newest first','الأحدث أولًا')}</option>
      <option value="oldest" ${adminContentModeration.sort==='oldest'?'selected':''}>${t('Oldest first','الأقدم أولًا')}</option>
    </select>
    ${custom?`<div class="admin-content-date-range"><label>${t('From','من')}<input type="date" data-admin-content-from value="${esc(adminContentModeration.from||'')}"></label><label>${t('To','إلى')}<input type="date" data-admin-content-to value="${esc(adminContentModeration.to||'')}"></label><button class="secondary" data-admin-content-apply-dates>${t('Apply','تطبيق')}</button></div>`:''}
  </div>`;
}

function adminControlsPanel(){
  if(!state.isAdmin)return '';
  const rows=[];
  if(canControlAuthorLikeEmails()){
    const authorLoading=authorLikeEmailSetting===null,authorEnabled=authorLikeEmailSetting===true;
    const dmLoading=adminDmEmailSetting===null,dmEnabled=adminDmEmailSetting===true;
    rows.push(adminToggleRow(t('Author like emails','إشعارات إعجاب الكتّاب'),authorEnabled,`data-author-like-email-toggle="${authorEnabled?'false':'true'}"`,authorLoading));
    rows.push(adminToggleRow(t('Admin DM email alerts','تنبيهات رسائل الأدمن بالبريد'),dmEnabled,`data-admin-dm-email-toggle="${dmEnabled?'false':'true'}"`,dmLoading));
  }
  const moderationVisible=!adminContentModerationHidden();
  const membersVisible=!adminMembersBranchesHidden();
  rows.push(adminToggleRow(t('Content moderation','إدارة المحتوى'),moderationVisible,`data-toggle-content-moderation-visibility="${moderationVisible?'false':'true'}"`));
  rows.push(adminToggleRow(t('Members & branches','الأعضاء والفروع'),membersVisible,`data-toggle-members-branches-visibility="${membersVisible?'false':'true'}"`));
  return `<section class="module-card admin-controls-card" style="margin-top:18px"><h2>${t('Admin controls','إعدادات الأدمن')}</h2><div class="admin-toggle-list">${rows.join('')}</div></section>`;
}
function setAdminContentModerationVisibility(visible){
  if(!state.isAdmin)return;
  const show=visible===true||visible==='true';
  localStorage.setItem(ADMIN_CONTENT_MODERATION_HIDDEN_KEY,show?'0':'1');
  document.querySelector('[data-admin-content-moderation]')?.classList.toggle('hidden',!show);
  const toggle=document.querySelector('[data-toggle-content-moderation-visibility]');
  if(toggle){toggle.dataset.toggleContentModerationVisibility=show?'false':'true';syncAdminSwitch(toggle,show)}
}
function setAdminMembersBranchesVisibility(visible){
  if(!state.isAdmin)return;
  const show=visible===true||visible==='true';
  localStorage.setItem(ADMIN_MEMBERS_BRANCHES_HIDDEN_KEY,show?'0':'1');
  document.querySelector('[data-admin-members-branches]')?.classList.toggle('hidden',!show);
  const toggle=document.querySelector('[data-toggle-members-branches-visibility]');
  if(toggle){toggle.dataset.toggleMembersBranchesVisibility=show?'false':'true';syncAdminSwitch(toggle,show)}
}


function adminDmSafetyPanel(){
  if(!canOpenDmSafetyReview())return '';
  const selected=adminDmSafetyReview.selectedUser;
  const users=adminDmSafetyReview.users||[];
  const conversations=adminDmSafetyReview.conversations||[];
  return `<section class="module-card admin-dm-safety" data-admin-dm-safety style="margin-top:18px">
    <div class="page-title"><div><h2>${t('DM safety review','مراجعة أمان الرسائل الخاصة')}</h2><p>${t('Main-admin only. Search for a student, choose a conversation, then create a time-limited safety review request. Every review is recorded.','للمسؤول الرئيسي فقط. ابحث عن طالب واختر محادثة ثم أنشئ طلب مراجعة أمان محدود المدة. يتم تسجيل كل مراجعة.')}</p></div></div>
    <div class="admin-dm-safety-search">
      <input id="adminDmSafetySearch" type="search" autocomplete="off" placeholder="${t('Search by name or username…','ابحث بالاسم أو اسم المستخدم…')}" value="${esc(adminDmSafetyReview.query||'')}">
      <button class="secondary" data-admin-dm-safety-search ${adminDmSafetyReview.loading?'disabled':''}>${adminDmSafetyReview.loading?t('Searching…','جارٍ البحث…'):t('Search','بحث')}</button>
    </div>
    ${users.length?`<div class="admin-dm-safety-users">${users.map(user=>`<button class="admin-dm-safety-user ${selected&&same(selected.user_id,user.user_id)?'active':''}" data-admin-dm-safety-user="${esc(user.user_id)}"><span><b>${esc(user.full_name||'Student')}</b><small>${user.username?(window.NEISI18N?.usernameMarkup(user.username)+' · '):''}${esc(window.NEISI18N?.formatIdentityMeta([user.grade,user.branch].filter(Boolean).join(' · '),state.lang)??[user.grade,user.branch].filter(Boolean).join(' · '))}</small></span><span>→</span></button>`).join('')}</div>`:adminDmSafetyReview.query&&!adminDmSafetyReview.loading?emptyState(t('No matching students','لا يوجد طلاب مطابقون'),t('Try another name or username.','جرّب اسمًا أو اسم مستخدم آخر.')):''}
    ${selected?`<div class="admin-dm-safety-conversations"><div class="admin-dm-safety-selected"><small>${t('Conversations for','محادثات')}</small><b>${esc(selected.full_name||'Student')}</b></div>${conversations.length?conversations.map(item=>`<div class="admin-dm-safety-conversation"><div><b>${esc(item.other_name||t('Account unavailable','الحساب غير متاح'))}</b><small>${item.other_username?(window.NEISI18N?.usernameMarkup(item.other_username)||('<bdi dir="ltr">@'+esc(item.other_username)+'</bdi>'))+' · ':''}${Number(item.message_count||0)} ${t('messages','رسالة')} · ${item.last_message_at?when(item.last_message_at):t('No messages','لا رسائل')}</small></div><button class="secondary" data-admin-dm-review-conversation="${esc(item.conversation_id)}" data-admin-dm-review-target="${esc(selected.user_id)}">${t('Request review','طلب مراجعة')}</button></div>`).join(''):emptyState(t('No DM conversations','لا توجد محادثات خاصة'),t('This account has no direct-message conversations.','هذا الحساب لا يملك محادثات رسائل خاصة.'))}</div>`:''}
  </section>`;
}

async function searchAdminDmSafetyUsers(){
  if(!canOpenDmSafetyReview())return;
  const input=document.querySelector('#adminDmSafetySearch');
  const query=String(input?.value||adminDmSafetyReview.query||'').trim();
  if(query.length<2){toast(t('Type at least 2 characters.','اكتب حرفين على الأقل.'));return}
  adminDmSafetyReview.query=query;
  adminDmSafetyReview.loading=true;
  const {data,error}=await sb.rpc('admin_search_dm_users',{search_input:query});
  adminDmSafetyReview.loading=false;
  if(error){toast(safeError(error,'search safety reviews'));return}
  adminDmSafetyReview.users=data||[];
  adminDmSafetyReview.selectedUser=null;
  adminDmSafetyReview.conversations=[];
  render();
}

async function loadAdminDmSafetyConversations(userId){
  if(!canOpenDmSafetyReview())return;
  const user=(adminDmSafetyReview.users||[]).find(item=>same(item.user_id,userId));
  if(!user)return;
  adminDmSafetyReview.selectedUser=user;
  adminDmSafetyReview.loading=true;
  const {data,error}=await sb.rpc('admin_list_user_dm_conversations',{user_id_input:userId});
  adminDmSafetyReview.loading=false;
  if(error){toast(safeError(error,'load DM safety conversations'));return}
  adminDmSafetyReview.conversations=data||[];
  render();
}

async function openAdminDmSafetyReview(conversationId,targetUserId){
  if(!canOpenDmSafetyReview())return;
  const conversation=(adminDmSafetyReview.conversations||[]).find(item=>same(item.conversation_id,conversationId));
  if(!conversation)return;
  openModal(`<div class="modal-head"><div><h2>${t('Request DM safety review','طلب مراجعة أمان الرسائل')}</h2><p>${esc(adminDmSafetyReview.selectedUser?.full_name||'Student')} ↔ ${esc(conversation.other_name||'Student')}</p></div><button class="close" data-close>×</button></div>
    <form id="adminDmReviewRequestForm" class="admin-dm-review-form">
      <label><span>${t('Safety reason','سبب المراجعة')}</span><textarea id="adminDmSafetyReason" maxlength="500" required placeholder="${t('Briefly explain the safety concern…','اكتب سبب القلق المتعلق بالأمان باختصار…')}"></textarea></label>
      <p class="admin-dm-review-note">${t('Access lasts 30 minutes and every review is written to the audit log.','يستمر الوصول 30 دقيقة ويتم تسجيل كل مراجعة في سجل التدقيق.')}</p>
      <button class="primary" type="submit">${t('Request and open review','طلب وفتح المراجعة')}</button>
    </form>`,true);
  const form=document.querySelector('#adminDmReviewRequestForm');
  if(!form)return;
  form.onsubmit=async event=>{
    event.preventDefault();
    const reason=String(document.querySelector('#adminDmSafetyReason')?.value||'').trim();
    if(reason.length<3){toast(t('Add a short safety reason.','أضف سببًا قصيرًا للمراجعة.'));return}
    const button=form.querySelector('button[type="submit"]');if(button)button.disabled=true;
    const {data:requestId,error}=await sb.rpc('admin_create_dm_review_request',{
      conversation_id_input:conversationId,
      target_user_id_input:targetUserId,
      reason_input:reason
    });
    if(error||!requestId){if(button)button.disabled=false;toast(safeError(error||new Error('review_request_failed'),'create this safety review'));return}
    await showAdminDmSafetyMessages(requestId,conversation);
  };
}

async function showAdminDmSafetyMessages(requestId,conversation){
  if(!canOpenDmSafetyReview())return;
  const {data,error}=await sb.rpc('admin_get_dm_review_messages',{request_id_input:requestId});
  if(error){toast(safeError(error,'open this safety review'));return}
  const rows=data||[];
  openModal(`<div class="modal-head"><div><h2>${t('DM safety review','مراجعة أمان الرسائل الخاصة')}</h2><p>${esc(adminDmSafetyReview.selectedUser?.full_name||'Student')} ↔ ${esc(conversation?.other_name||'Student')}</p></div><button class="close" data-close>×</button></div>
    <div class="admin-dm-review-banner">${t('Time-limited safety access · this view is recorded in the audit log.','وصول أمان محدود المدة · يتم تسجيل فتح هذه المراجعة في سجل التدقيق.')}</div>
    <div class="admin-dm-review-messages">${rows.length?rows.map(message=>`<article class="admin-dm-review-message"><div><b>${esc(message.sender_name||'Student')}</b><small>${when(message.created_at)}${message.edited_at?' · '+t('edited','معدل'):''}</small></div><p dir="auto">${message.deleted_at?`<i>${t('Deleted message','رسالة محذوفة')}</i>`:esc(message.body||'')}</p>${message.attachment_url&&!message.deleted_at?`<a href="${esc(message.attachment_url)}" target="_blank" rel="noopener noreferrer">${t('Open attachment','فتح المرفق')}</a>`:''}</article>`).join(''):emptyState(t('No messages','لا توجد رسائل'),t('There are no messages in this conversation.','لا توجد رسائل في هذه المحادثة.'))}</div>`,true);
}

admin=function(){
  const base=originalAdmin();
  if(!state.isAdmin)return base;
  const moderationLinks=canOpenAdminModerationTargets();
  const content=canOpenAdminModerationTargets()?(adminContentModeration.items||[]):[];
  const moderationBody=adminContentModeration.loading&&!adminContentModeration.loaded
    ?'<div class="loading-card"></div><div class="loading-card"></div>'
    :content.length
      ?content.map(x=>{
        const type=String(x.content_type||''),id=String(x.content_id||''),mail=adminContentEmailBroadcasts[adminEmailBroadcastKey(type,id)];
        const mailLabel=mail?t('Emailed','تم الإرسال')+' · '+Number(mail.recipient_count||0):t('Email all','إرسال بريد للجميع');
        const emailable=ADMIN_EMAILABLE_CONTENT_TYPES.has(type);
        return `<div class="admin-content-row" ${moderationLinks?`data-admin-open-content="${esc(type)}" data-admin-content-id="${esc(id)}" role="link" tabindex="0" aria-label="${t('Open content','فتح المحتوى')}: ${esc(x.title||type)}"`:''}>
          <div><b>${esc(x.title||t('Untitled','بدون عنوان'))}</b><p>${esc(type)} · ${esc(x.meta||x.author_name||'')} · ${x.created_at?when(x.created_at):''}</p></div>
          <div class="admin-content-actions">
            ${emailable?`<button class="secondary admin-email-content ${mail?'is-sent':''}" data-admin-email-content="${esc(type)}" data-admin-email-content-id="${esc(id)}" data-admin-email-title="${esc(x.title||type)}">${mailLabel}</button>`:''}
            <button class="secondary danger" data-delete-admin-feed="${esc(type)}" data-delete-admin-feed-id="${esc(id)}" data-delete-admin-feed-title="${esc(x.title||type)}">${t('Delete','حذف')}</button>
          </div>
        </div>`;
      }).join('')
      :emptyState(t('No matching content','لا يوجد محتوى مطابق'),t('Try changing the content type, date range, or search.','جرّب تغيير نوع المحتوى أو الفترة الزمنية أو البحث.'));
  return `${base}${adminControlsPanel()}${canOpenDmSafetyReview()?adminDmSafetyPanel():''}
    <section class="module-card" style="margin-top:18px">
      <div class="page-title"><div><h2>${t('Reports','البلاغات')}</h2><p>${t('Identity data is private and visible only to authorized administrators.','بيانات الهوية خاصة ولا تظهر إلا للمسؤولين المصرح لهم.')}</p></div></div>
      ${state.reports.length?`<div class="admin-report-list">${state.reports.map(r=>`<article class="admin-report-card"><div class="admin-report-head"><span class="entity-icon">${esc(r.target_type)}</span><div><h3>${esc(r.reason)}</h3><p>${esc(r.target_type)} · ${esc(r.target_id)} · ${when(r.created_at)}</p></div><div class="report-head-actions"><select aria-label="${t('Report status','حالة البلاغ')}" data-report-status="${r.id}">${['open','reviewed','resolved','dismissed'].map(status=>`<option value="${status}" ${normalizedReportStatus(r.status)===status?'selected':''}>${status}</option>`).join('')}</select>${normalizedReportStatus(r.status)==='resolved'?`<button class="secondary danger report-delete" data-delete-report="${esc(r.id)}">${t('Delete report','حذف البلاغ')}</button>`:''}</div></div><div class="admin-identity-grid"><div><small>${t('Reported account','الحساب المُبلّغ عنه')}</small><b>${esc(r.reported_display_name||t('Account no longer exists','الحساب لم يعد موجودًا'))}</b><span>${r.reported_username?(window.NEISI18N?.usernameMarkup(r.reported_username)||('<bdi dir="ltr">@'+esc(r.reported_username)+'</bdi>'))+' · ':''}${esc(r.reported_user_id||t('Identity unavailable','الهوية غير متاحة'))}</span></div><div><small>${t('Private identity','الهوية الخاصة')}</small><b>${esc(r.reported_email||t('No verified email','لا يوجد بريد موثق'))} · ${r.reported_email_verified?t('Email verified','البريد موثّق'):t('Email unavailable','البريد غير متاح')}</b><span>${esc(r.reported_phone||t('No registered phone','لا يوجد هاتف مسجّل'))} · ${r.reported_phone_validated?t('Phone registered / validated','الهاتف مسجّل / تم التحقق من صيغته'):t('Phone unavailable','الهاتف غير متاح')}</span></div></div><div class="admin-report-content"><small>${t('Reported content','المحتوى المُبلّغ عنه')}</small><p>${esc(r.reported_content||t('Content unavailable','المحتوى غير متاح'))}</p></div><p class="admin-report-details">${esc(r.details||'')}</p><footer>${t('Reporter','المُبلّغ')}: ${esc(r.reporter_display_name||'Student')} · ${window.NEISI18N?.usernameMarkup(r.reporter_username||'student')||('<bdi dir="ltr">@'+esc(r.reporter_username||'student')+'</bdi>')}</footer></article>`).join('')}</div>`:emptyState(t('No reports','لا توجد بلاغات'),t('The moderation queue is clear.','قائمة المراجعة فارغة.'))}
    </section>
    <section class="module-card ${adminContentModerationHidden()?'hidden':''}" data-admin-content-moderation style="margin-top:18px">
      <div class="page-title"><div><h2>${t('Content moderation','إدارة المحتوى')}</h2><p>${t('All platform content appears here, including articles. Filter by type, time period, date range, or search.','كل محتوى المنصة يظهر هنا بما في ذلك المقالات. فلتر حسب النوع أو الفترة الزمنية أو التاريخ أو البحث.')}</p></div><span class="admin-content-count">${content.length}${adminContentModeration.hasMore?'+':''} ${t('items','عنصر')}</span></div>
      ${moderationLinks?adminModerationFiltersMarkup():''}
      <div class="admin-content-list">${moderationBody}</div>
      ${adminContentModeration.hasMore?`<div class="admin-content-load-more"><button class="secondary" data-admin-content-load-more ${adminContentModeration.loading?'disabled':''}>${adminContentModeration.loading?t('Loading…','جارٍ التحميل…'):t('Load more','تحميل المزيد')}</button></div>`:''}
    </section>`;
}

async function deleteResolvedReport(id){
  const report=state.reports.find(item=>same(item.id,id));
  if(!report||normalizedReportStatus(report.status)!=='resolved')return;
  if(!await confirmAction(t('Delete resolved report?','حذف البلاغ المحسوم؟'),t('This permanently removes the resolved report record.','سيتم حذف سجل البلاغ المحسوم نهائيًا.')))return;
  let {data,error}=await sb.rpc('admin_delete_resolved_report',{report_id_input:id});
  if(error||!data){
    const direct=await sb.from('reports').delete().eq('id',id).eq('status','resolved').select('id');
    if(direct.error||!direct.data?.length){toast(safeError(error||direct.error||new Error('resolved_report_delete_failed'),'delete this report'));return}
  }
  state.reports=state.reports.filter(item=>!same(item.id,id));
  render();
  await handleReportRealtime();
  toast(t('Resolved report deleted.','تم حذف البلاغ المحسوم.'));
}

comments=async function(postId,targetCommentId=''){
  const p=state.posts.find(x=>same(x.id,postId));if(!p)return;openModal(`<div class="modal-head"><div><h2>${t('Discussion','النقاش')}</h2><p>${esc(p.title)}</p></div><button class="close" data-close>×</button></div><div id="replyContent" data-discussion-post-id="${esc(postId)}"><div class="loading-card"></div></div>`,true);
  const {data,error}=await sb.from('comments').select('id,post_id,parent_id,author_id,body,created_at,updated_at,deleted_at').eq('post_id',postId).is('deleted_at',null).order('created_at');
  if(error){console.error('Discussion comments load failed',error);$('#replyContent').innerHTML=`<div class="error-state">${t('Replies could not load. Try again.','تعذر تحميل الردود. حاول مرة أخرى.')}</div>`;return}
  const authorIds=[...new Set((data||[]).map(r=>r.author_id).filter(Boolean))];
  let discussionProfiles={};
  if(authorIds.length){
    const {data:authors,error:authorsError}=await sb.from('profiles').select('id,full_name,username,grade,branch,avatar_url').in('id',authorIds);
    if(authorsError)console.warn('Discussion profiles load failed',authorsError);
    else discussionProfiles=Object.fromEntries((authors||[]).map(profile=>[String(profile.id),profile]));
  }
  const replies=(data||[]).map(r=>({...r,profile:discussionProfiles[String(r.author_id)]||profileData(r.author_id)}));
  const {data:commentLikes,error:commentLikesError}=replies.length?await sb.from('comment_likes').select('comment_id,user_id').in('comment_id',replies.map(r=>r.id)):{data:[],error:null};
  const {data:creatorHearts,error:creatorHeartsError}=replies.length?await sb.from('comment_creator_hearts').select('comment_id,creator_id').in('comment_id',replies.map(r=>r.id)):{data:[],error:null};
  if(commentLikesError)console.warn('Discussion likes load failed',commentLikesError);
  if(creatorHeartsError)console.warn('Discussion creator hearts load failed',creatorHeartsError);
  const likesByComment=new Map();(commentLikes||[]).forEach(x=>{const key=String(x.comment_id),row=likesByComment.get(key)||{count:0,mine:false};row.count++;if(same(x.user_id,authUser.id))row.mine=true;likesByComment.set(key,row)});
  const heartsByComment=new Map((creatorHearts||[]).map(x=>[String(x.comment_id),x]));
  const renderNode=(r,isReply=false)=>{
    const own=same(r.author_id,authUser.id),editable=own||state.isAdmin,deletable=own||state.isAdmin||(p.circle_id&&canModerateCircle(p.circle_id)),like=likesByComment.get(String(r.id))||{count:0,mine:false},profile=r.profile||profileData(r.author_id);
    return `<article class="reply-card ${isReply?'is-reply':''}" id="reply-${r.id}" data-comment-id="${r.id}">
      <div class="reply-head">${profileAvatar(profile)}
        <div class="reply-identity">
          <button class="author-link" data-open-profile="${r.author_id}"><b>${esc(profile?.full_name||'Student')}</b></button>
          <small>${window.NEISI18N?.usernameMarkup(profile?.username||'student')||('<bdi dir=\"ltr\">@'+esc(profile?.username||'student')+'</bdi>')} · ${when(r.created_at)}${r.updated_at&&r.updated_at!==r.created_at?` · ${t('edited','معدل')}`:''}</small>
        </div>
      </div>
      <p class="reply-body" dir="auto">${r.deleted_at?`<i>${t('This reply was deleted.','تم حذف هذا الرد.')}</i>`:(window.NEISI18N?.isolateMentions(r.body)??esc(r.body))}</p>
      ${!r.deleted_at?`<div class="reply-actions">
        <button class="reply-action ${like.mine?'active':''}" data-comment-like="${r.id}" aria-pressed="${like.mine?'true':'false'}"><span class="like-heart">♡</span><span>${t('Like','إعجاب')}</span><b>${like.count||0}</b></button>
        ${same(p.author_id,authUser.id)&&!same(r.author_id,authUser.id)
          ?`<button class="reply-action creator-heart-toggle ${heartsByComment.has(String(r.id))?'active':''}" data-creator-heart="${r.id}" aria-label="${t('Creator heart','قلب الناشر')}">♥</button>`
          :heartsByComment.has(String(r.id))?`<span class="creator-heart" title="${t('Hearted by creator','أعجب به الناشر')}">♥</span>`:''}
        <button class="reply-action" data-reply-to="${r.id}">${t('Reply','رد')}</button>
        ${profile?.username?`<button class="reply-action native-mention-action" data-native-mention data-comment-mention="${r.id}">@ ${t('Mention','منشن')}</button>`:''}
        ${editable?`<button class="reply-action" data-edit-reply="${r.id}">${t('Edit','تعديل')}</button>`:''}
        ${deletable?`<button class="reply-action danger-text" data-delete-reply="${r.id}">${t('Delete','حذف')}</button>`:`<button class="reply-action" data-report-target="comment" data-report-id="${r.id}">${t('Report','إبلاغ')}</button>`}
      </div>`:''}
    </article>`;
  };

  const childrenByParent=new Map();
  replies.forEach(row=>{
    const key=row.parent_id?String(row.parent_id):'__root__';
    const list=childrenByParent.get(key)||[];
    list.push(row);
    childrenByParent.set(key,list);
  });
  const roots=childrenByParent.get('__root__')||[];
  const descendantsOf=root=>{
    const out=[];
    const walk=rows=>rows.forEach(row=>{out.push(row);walk(childrenByParent.get(String(row.id))||[])});
    walk(childrenByParent.get(String(root.id))||[]);
    return out;
  };
  const renderThread=root=>{
    const children=descendantsOf(root);
    return `<section class="reply-thread" data-thread-root="${root.id}">
      ${renderNode(root,false)}
      ${children.length?`<button type="button" class="reply-thread-toggle" data-toggle-replies="${root.id}" aria-expanded="false"><span class="reply-thread-line" aria-hidden="true"></span><span class="reply-thread-label">${t('View replies','عرض الردود')} (${children.length})</span></button>
      <div class="reply-children hidden" data-reply-children="${root.id}">${children.map(child=>renderNode(child,true)).join('')}</div>`:''}
    </section>`;
  };

  const bindDiscussionManagement=()=>{
    const scope=$('#replyContent');if(!scope)return;
    scope.onclick=async event=>{
      const editButton=event.target.closest('[data-edit-reply]');
      if(editButton&&scope.contains(editButton)){
        event.preventDefault();event.stopPropagation();
        const item=replies.find(row=>same(row.id,editButton.dataset.editReply)),card=editButton.closest('.reply-card');
        if(!item||!card||card.querySelector('.reply-inline-edit'))return;
        const bodyEl=card.querySelector('.reply-body'),actions=card.querySelector('.reply-actions');
        bodyEl?.classList.add('hidden');actions?.classList.add('hidden');
        card.insertAdjacentHTML('beforeend',`<form class="reply-inline-edit"><textarea maxlength="4000" dir="auto">${esc(item.body||'')}</textarea><div class="reply-edit-actions"><button type="button" data-cancel-reply-edit>${t('Cancel','إلغاء')}</button><button class="primary" type="submit">${t('Save changes','حفظ التعديل')}</button></div></form>`);
        const form=card.querySelector('.reply-inline-edit'),textarea=form.querySelector('textarea'),save=form.querySelector('[type=submit]');
        textarea.focus();textarea.setSelectionRange(textarea.value.length,textarea.value.length);
        form.querySelector('[data-cancel-reply-edit]').onclick=()=>{form.remove();bodyEl?.classList.remove('hidden');actions?.classList.remove('hidden')};
        form.onsubmit=async submitEvent=>{
          submitEvent.preventDefault();
          const body=textarea.value.trim();
          if(!body){toast(t('Comment cannot be empty.','لا يمكن أن يكون التعليق فارغًا.'));return}
          save.disabled=true;
          let updateQuery=sb.from('comments').update({body,updated_at:new Date().toISOString()}).eq('id',item.id);
          if(!state.isAdmin)updateQuery=updateQuery.eq('author_id',authUser.id);
          const {data:updated,error:updateError}=await updateQuery.select('*').maybeSingle();
          if(updateError||!updated){toast(updateError?safeError(updateError,'edit your reply'):t('This reply could not be updated.','تعذر تعديل هذا الرد.'));save.disabled=false;return}
          handleCommentRealtime({eventType:'UPDATE',new:updated,old:{id:item.id}});await comments(postId);toast(t('Reply updated.','تم تعديل الرد.'));
        };
        return;
      }

      const deleteButton=event.target.closest('[data-delete-reply]');
      if(deleteButton&&scope.contains(deleteButton)){
        event.preventDefault();event.stopPropagation();
        const item=replies.find(row=>same(row.id,deleteButton.dataset.deleteReply));
        if(!item||deleteButton.disabled)return;
        if(deleteButton.dataset.confirmDelete!=='1'){
          deleteButton.dataset.confirmDelete='1';
          deleteButton.dataset.originalText=deleteButton.textContent;
          deleteButton.textContent=t('Confirm delete','تأكيد الحذف');
          deleteButton.classList.add('danger');
          setTimeout(()=>{if(deleteButton.isConnected&&deleteButton.dataset.confirmDelete==='1'){deleteButton.dataset.confirmDelete='';deleteButton.textContent=deleteButton.dataset.originalText||t('Delete','حذف')}},5000);
          return;
        }
        deleteButton.disabled=true;
        const {data:deleted,error:deleteError}=await sb.from('comments').delete().eq('id',item.id).select('id');
        if(deleteError||!deleted?.length){toast(deleteError?safeError(deleteError,'delete this reply'):t('This reply could not be deleted.','تعذر حذف هذا الرد.'));deleteButton.disabled=false;deleteButton.dataset.confirmDelete='';deleteButton.textContent=deleteButton.dataset.originalText||t('Delete','حذف');return}
        handleCommentRealtime({eventType:'DELETE',old:item});await comments(postId);toast(t('Reply deleted.','تم حذف الرد.'));
      }
    };
  };

  $('#replyContent').innerHTML=`<div class="reply-tree">${roots.length?roots.map(renderThread).join(''):emptyState(t('No replies yet','لا توجد ردود بعد'),t('Start a useful discussion.','ابدأ نقاشًا مفيدًا.'))}</div><form id="replyForm" class="chat-form reply-composer"><input type="hidden" id="replyParent"><button type="button" class="chat-emoji-toggle" id="replyEmojiToggle" aria-label="${t('Add emoji','إضافة إيموجي')}">☺</button><textarea id="replyInput" rows="1" required maxlength="4000" placeholder="${t('Add a thoughtful comment…','أضف تعليقًا مفيدًا…')}" dir="auto"></textarea><button type="submit" data-reply-send aria-label="${t('Send reply','إرسال الرد')}">→</button><div class="chat-emoji-popover hidden" id="replyEmojiPopover">${emojiPickerMarkup('data-comment-emoji-choice')}</div></form>`;
  bindDiscussionManagement();
  bindV6($('#modalRoot'));
  {
    const toggle=$('#replyEmojiToggle'),popover=$('#replyEmojiPopover'),input=$('#replyInput');
    if(toggle&&popover&&input){
      toggle.addEventListener('pointerdown',event=>event.preventDefault(),{passive:false});
      toggle.onclick=event=>{event.preventDefault();event.stopPropagation();popover.classList.toggle('hidden')};
      if(popover.dataset.outsideBound!=='1'){
        popover.dataset.outsideBound='1';
        document.addEventListener('pointerdown',event=>{
          if(!popover.isConnected)return;
          if(popover.contains(event.target)||toggle.contains(event.target))return;
          popover.classList.add('hidden');
        },{passive:true});
      }
      popover.querySelectorAll('[data-comment-emoji-choice]').forEach(button=>{
        button.addEventListener('pointerdown',event=>event.preventDefault(),{passive:false});
        button.onclick=event=>{
          event.preventDefault();event.stopPropagation();
          const emoji=button.dataset.commentEmojiChoice,start=Number.isInteger(input.selectionStart)?input.selectionStart:input.value.length,end=Number.isInteger(input.selectionEnd)?input.selectionEnd:start;
          try{input.setRangeText(emoji,start,end,'end')}catch(_){input.value=input.value.slice(0,start)+emoji+input.value.slice(end)}
          input.dispatchEvent(new Event('input',{bubbles:true}));
          input.focus({preventScroll:true});
        };
      });
    }
  }

  if(targetCommentId){
    const targetItem=replies.find(row=>same(row.id,targetCommentId));
    if(targetItem){
      let rootItem=targetItem;
      const byCommentId=new Map(replies.map(row=>[String(row.id),row]));
      while(rootItem?.parent_id&&byCommentId.has(String(rootItem.parent_id)))rootItem=byCommentId.get(String(rootItem.parent_id));
      if(rootItem&&!same(rootItem.id,targetItem.id)){
        const children=$('[data-reply-children="'+CSS.escape(String(rootItem.id))+'"]');
        const toggle=$('[data-toggle-replies="'+CSS.escape(String(rootItem.id))+'"]');
        if(children){children.classList.remove('hidden');toggle?.setAttribute('aria-expanded','true')}
      }
      setTimeout(()=>{
        const target=document.querySelector('#reply-'+CSS.escape(String(targetCommentId)));
        if(target){
          target.classList.add('notification-target-highlight');
          target.scrollIntoView({behavior:'smooth',block:'center'});
          setTimeout(()=>target.classList.remove('notification-target-highlight'),2600);
        }
      },120);
    }
  }

  $('#replyContent').querySelectorAll('[data-toggle-replies]').forEach(button=>button.onclick=()=>{
    const children=$('[data-reply-children="'+button.dataset.toggleReplies+'"]');if(!children)return;
    const opening=children.classList.contains('hidden');
    children.classList.toggle('hidden',!opening);
    button.setAttribute('aria-expanded',opening?'true':'false');
    const count=children.querySelectorAll('.reply-card').length;
    const label=button.querySelector('.reply-thread-label');
    if(label)label.textContent=opening?`${t('Hide replies','إخفاء الردود')} (${count})`:`${t('View replies','عرض الردود')} (${count})`;
  });

  $('#replyContent').querySelectorAll('[data-reply-to]').forEach(button=>button.onclick=()=>{
    const reply=replies.find(row=>same(row.id,button.dataset.replyTo)),input=$('#replyInput'),parent=$('#replyParent');if(!reply||!input||!parent)return;
    parent.value=reply.id;
    const username=reply.profile?.username||'';
    const mention=username?`@${username} `:'';
    if(mention&&!input.value.includes(mention))input.value=(input.value.trim()?input.value.replace(/\s*$/,' '):'')+mention;
    input.placeholder=`${t('Reply to','رد على')} ${reply.profile?.full_name||t('Student','طالب')}…`;
    input.focus();
    try{input.setSelectionRange(input.value.length,input.value.length)}catch(_){}
    input.scrollIntoView({block:'nearest',behavior:'smooth'});
  });
  $('#replyContent').querySelectorAll('[data-comment-mention]').forEach(button=>button.onclick=()=>{
    const reply=replies.find(row=>same(row.id,button.dataset.commentMention)),input=$('#replyInput');if(!reply||!input)return;
    const username=reply.profile?.username||'',mention=username?`@${username}`:'';
    if(mention&&!input.value.includes(mention))input.value=input.value.trim()?input.value.replace(/\s*$/,' ') + mention + ' ':mention+' ';
    input.dispatchEvent(new Event('input',{bubbles:true}));
    input.focus();
    try{input.setSelectionRange(input.value.length,input.value.length)}catch(_){}
    input.scrollIntoView({block:'nearest',behavior:'smooth'});
  });
  $('#replyContent').querySelectorAll('[data-creator-heart]').forEach(button=>button.onclick=async()=>{if(button.disabled)return;const commentId=button.dataset.creatorHeart,hearted=button.classList.contains('active');button.disabled=true;button.classList.toggle('active',!hearted);const {error}=hearted?await sb.from('comment_creator_hearts').delete().eq('comment_id',commentId):await sb.from('comment_creator_hearts').insert({comment_id:commentId,creator_id:authUser.id});if(error){button.classList.toggle('active',hearted);toast(safeError(error,hearted?'remove creator heart':'heart this comment'));button.disabled=false;return}button.disabled=false});
  $('#replyContent').querySelectorAll('[data-comment-like]').forEach(button=>button.onclick=async()=>{if(button.disabled)return;const commentId=button.dataset.commentLike,mine=button.getAttribute('aria-pressed')==='true',countEl=button.querySelector('b'),previousCount=Number(countEl?.textContent||0);button.disabled=true;button.classList.toggle('active',!mine);button.setAttribute('aria-pressed',mine?'false':'true');if(countEl)countEl.textContent=String(Math.max(0,previousCount+(mine?-1:1)));const {error}=mine?await sb.from('comment_likes').delete().match({comment_id:commentId,user_id:authUser.id}):await sb.from('comment_likes').insert({comment_id:commentId,user_id:authUser.id});if(error){button.classList.toggle('active',mine);button.setAttribute('aria-pressed',mine?'true':'false');if(countEl)countEl.textContent=String(previousCount);toast(safeError(error,mine?'unlike this comment':'like this comment'));button.disabled=false;return}button.disabled=false});
  bindComposerKeyboard($('#replyInput'),$('#replyForm'));
  $('#replyForm').onsubmit=async e=>{e.preventDefault();const input=$('#replyInput'),button=$('#replyForm [type="submit"]'),body=input.value.trim();if(!body)return;button.disabled=true;const payload={post_id:postId,author_id:authUser.id,body,parent_id:$('#replyParent').value||null},{data:created,error}=await sb.from('comments').insert(payload).select('*').single();if(error){toast(safeError(error,'add your reply'));button.disabled=false;return}handleCommentRealtime({eventType:'INSERT',new:created});await comments(postId);toast(t('Reply added.','تمت إضافة الرد.'))}
};

function openReport(type,id){openModal(`<div class="modal-head"><div><h2>${t('Report content','الإبلاغ عن محتوى')}</h2><p>${t('Reports go to the private admin queue.','تصل البلاغات إلى قائمة الأدمن الخاصة.')}</p></div><button class="close" data-close>×</button></div><form id="reportForm"><label class="field">${t('Reason','السبب')}<select id="reportReason"><option>${t('Spam','محتوى مزعج')}</option><option>${t('Harassment','إساءة أو مضايقة')}</option><option>${t('Unsafe content','محتوى غير آمن')}</option><option>${t('Other','سبب آخر')}</option></select></label><label class="field">${t('Details','التفاصيل')}<textarea id="reportDetails" rows="4" maxlength="1000"></textarea></label><div class="modal-actions"><button type="button" class="secondary" data-close>${t('Cancel','إلغاء')}</button><button class="primary">${t('Submit report','إرسال البلاغ')}</button></div></form>`);$('#reportForm').onsubmit=async e=>{e.preventDefault();const {error}=await sb.from('reports').insert({reporter_id:authUser.id,target_type:type,target_id:String(id),reason:$('#reportReason').value,details:$('#reportDetails').value.trim()});if(error){toast(safeError(error,'submit this report'));return}closeModal();toast(t('Report sent to the administrator.','تم إرسال البلاغ إلى الأدمن.'))}}


const circlePollStore={circleId:'',polls:[],options:[],results:[],loaded:false,loading:false};
function refreshCirclePollCards(){
  if(state.view!=='circle-detail'||state.circleTab!=='home'||!same(state.activeCircleId,circlePollStore.circleId))return;
  const ids=circlePollStore.polls.map(p=>String(p.post_id));
  if(typeof window.NEISPatchCircleHomeRealtime==='function')window.NEISPatchCircleHomeRealtime({forcePostIds:ids});
  else render();
}
let circlePollRealtime=null,circlePollRealtimeTimer=null;
function queueCirclePollRealtimeRefresh(circleId){
  clearTimeout(circlePollRealtimeTimer);
  circlePollRealtimeTimer=setTimeout(async()=>{
    if(!same(circlePollStore.circleId,circleId))return;
    await loadCirclePolls(circleId,{force:true});
    refreshCirclePollCards();
  },70);
}

function circlePollForPost(postId){return circlePollStore.polls.find(p=>same(p.post_id,postId))}
function circlePollOptions(pollId){return circlePollStore.options.filter(o=>same(o.poll_id,pollId)).sort((a,b)=>(a.sort_order||0)-(b.sort_order||0))}
function circlePollResults(pollId){return circlePollStore.results.filter(r=>same(r.poll_id,pollId))}
function circlePollMember(circleId){return state.circleMembers.find(m=>same(m.circle_id,circleId)&&same(m.user_id,authUser?.id))}
function circlePollClosed(poll){return !!poll&&(!!poll.closed_at||(poll.closes_at&&new Date(poll.closes_at).getTime()<=Date.now()))}
function circlePollLocalDateTime(value){if(!value)return '';const d=new Date(value),pad=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes())}
function circlePollWhen(poll){
  if(circlePollClosed(poll))return t('Poll closed','تم إغلاق التصويت');
  if(!poll?.closes_at)return t('No closing time','بدون موعد إغلاق');
  try{return t('Closes','يغلق')+' '+new Intl.DateTimeFormat(state.lang==='ar'?'ar-EG':'en-GB',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}).format(new Date(poll.closes_at))}catch{return ''}
}
const circlePollCloseTimers=new Map();
function scheduleCirclePollCloseRefresh(poll){
  if(!poll?.closes_at||poll.closed_at)return;
  const key=String(poll.id),existing=circlePollCloseTimers.get(key);
  if(existing){clearTimeout(existing);circlePollCloseTimers.delete(key)}
  const remaining=new Date(poll.closes_at).getTime()-Date.now();
  if(remaining<=0)return;
  const delay=Math.min(remaining+150,2147480000);
  circlePollCloseTimers.set(key,setTimeout(async()=>{
    circlePollCloseTimers.delete(key);
    if(delay<remaining){scheduleCirclePollCloseRefresh(poll);return}
    if(state.view==='circle-detail'&&state.circleTab==='home'&&same(state.activeCircleId,circlePollStore.circleId)){
      await loadCirclePolls(state.activeCircleId,{force:true});refreshCirclePollCards();
    }
  },delay));
}
async function loadCirclePolls(circleId,{force=false,rerender=false}={}){
  if(!sb||!authUser||!circleId||circlePollStore.loading)return;
  if(!force&&circlePollStore.loaded&&same(circlePollStore.circleId,circleId))return;
  circlePollStore.loading=true;
  try{
    const postIds=state.posts.filter(p=>same(p.circle_id,circleId)&&(p.kind==='Poll'||p.post_type==='poll')).map(p=>p.id);
    circlePollStore.circleId=String(circleId);circlePollStore.polls=[];circlePollStore.options=[];circlePollStore.results=[];circlePollStore.loaded=true;
    if(postIds.length){
      const pollRes=await sb.from('circle_polls').select('*').in('post_id',postIds).order('created_at',{ascending:false});
      if(pollRes.error){console.error('[NEIS Circle polls]',pollRes.error);return}
      circlePollStore.polls=pollRes.data||[];
      const pollIds=circlePollStore.polls.map(p=>p.id);
      if(pollIds.length){
        const [optionRes,resultRes]=await Promise.all([
          sb.from('circle_poll_options').select('*').in('poll_id',pollIds).order('sort_order'),
          sb.rpc('get_circle_poll_results',{p_poll_ids:pollIds})
        ]);
        if(!optionRes.error)circlePollStore.options=optionRes.data||[];else console.error('[NEIS Circle poll options]',optionRes.error);
        if(!resultRes.error)circlePollStore.results=resultRes.data||[];else console.error('[NEIS Circle poll results]',resultRes.error);
      }
    }
    if(circlePollRealtime){try{await sb.removeChannel(circlePollRealtime)}catch(_){}}
    circlePollRealtime=sb.channel('circle-polls-'+circleId)
      .on('postgres_changes',{event:'*',schema:'public',table:'circle_polls'},payload=>{
        const changedPost=payload.new?.post_id||payload.old?.post_id;
        if(!changedPost||state.posts.some(p=>same(p.id,changedPost)&&same(p.circle_id,circleId))){
          queueCirclePollRealtimeRefresh(circleId);
        }
      })
      .on('postgres_changes',{event:'*',schema:'public',table:'circle_poll_options'},payload=>{
        const pollId=payload.new?.poll_id||payload.old?.poll_id;
        if(!pollId||circlePollStore.polls.some(p=>same(p.id,pollId)))queueCirclePollRealtimeRefresh(circleId);
      })
      .on('postgres_changes',{event:'*',schema:'public',table:'circle_poll_votes'},payload=>{
        const pollId=payload.new?.poll_id||payload.old?.poll_id;
        if(!pollId||circlePollStore.polls.some(p=>same(p.id,pollId)))queueCirclePollRealtimeRefresh(circleId);
      })
      .subscribe();
    if(rerender)refreshCirclePollCards();
  }finally{circlePollStore.loading=false}
}
function circlePollMarkup(post){
  const poll=circlePollForPost(post.id);
  if(!poll)return '<section class="circle-poll-card circle-poll-loading"><small>'+t('Loading poll…','جارٍ تحميل التصويت…')+'</small></section>';
  const options=circlePollOptions(poll.id),results=circlePollResults(poll.id),resultMap=new Map(results.map(r=>[String(r.option_id),r]));
  const first=results[0]||{},canView=!!first.can_view_results,hasVoted=results.some(r=>r.my_vote),closed=circlePollClosed(poll);
  const member=circlePollMember(post.circle_id),canVote=member?.status==='active'&&!closed&&(!hasVoted||poll.allow_vote_change);
  const total=canView?Number(first.total_voters||0):0,hasAnyVotes=canView&&total>0,inputType=poll.selection_type==='multiple'?'checkbox':'radio';
  const own=same(poll.creator_id,authUser?.id),moderator=canModerateCircle(post.circle_id);
  const canViewVoters=!poll.anonymous&&hasAnyVotes&&(hasVoted||closed||own||moderator);
  const chooseLabel=poll.selection_type==='multiple'?(poll.max_selections?t('Choose up to','اختر حتى')+' '+poll.max_selections:t('Choose one or more','اختر خيارًا أو أكثر')):t('Choose one','اختر خيارًا واحدًا');
  const optionHtml=options.map(option=>{
    const row=resultMap.get(String(option.id))||{},mine=!!row.my_vote,count=hasAnyVotes?Number(row.vote_count||0):0,pct=hasAnyVotes&&total>0?Math.round(count/total*100):0;
    return '<div class="circle-poll-option '+(mine?'selected ':'')+(hasAnyVotes?'has-results':'')+'"><label class="circle-poll-option-row"><input type="'+inputType+'" name="circle-poll-'+esc(poll.id)+'" value="'+esc(option.id)+'" '+(mine?'checked ':'')+(canVote?'':'disabled')+'><b>'+esc(option.option_text)+'</b>'+(hasAnyVotes?'<strong>'+pct+'%</strong>':'')+'</label>'+(hasAnyVotes?'<span class="circle-poll-progress"><i style="width:'+pct+'%"></i></span><div class="circle-poll-option-foot"><small>'+count+' '+t(count===1?'vote':'votes','صوت')+'</small>'+(canViewVoters&&count>0?'<button type="button" class="circle-poll-voter-link" data-circle-poll-voters="'+esc(poll.id)+'" data-circle-poll-option-voters="'+esc(option.id)+'">'+t('View voters','عرض المصوتين')+'</button>':'')+'</div>':'')+'</div>';
  }).join('');
  const canClose=(own||moderator)&&!closed;
  const resultNote=!canView
    ?(poll.results_visibility==='after_close'?t('Results appear when the poll closes.','تظهر النتائج بعد إغلاق التصويت.'):t('Vote to see the results.','صوّت لرؤية النتائج.'))
    :(!hasAnyVotes?t('No votes yet.','لا توجد أصوات بعد.'):'');
  return '<section class="circle-poll-card" data-circle-poll-card="'+esc(poll.id)+'"><div class="circle-poll-meta"><span>'+esc(chooseLabel)+'</span><span>·</span><span>'+esc(circlePollWhen(poll))+'</span>'+(poll.anonymous?'<span>· '+t('Anonymous','مجهول')+'</span>':'')+'</div><div class="circle-poll-options">'+optionHtml+'</div>'+(resultNote?'<p class="circle-poll-results-note">'+resultNote+'</p>':'')+'<div class="circle-poll-footer"><span>'+(hasAnyVotes?total+' '+t(total===1?'voter':'voters','مشارك'):canView?t('No votes yet','لا توجد أصوات بعد'):t('Results hidden','النتائج مخفية'))+'</span><div>'+(own&&!closed?'<button type="button" class="secondary circle-poll-mini" data-circle-poll-settings="'+esc(poll.id)+'">'+t('Poll settings','إعدادات التصويت')+'</button>':'')+(canClose?'<button type="button" class="secondary circle-poll-mini" data-close-circle-poll="'+esc(poll.id)+'">'+t('Close','إغلاق')+'</button>':'')+(canVote?'<button type="button" class="primary circle-poll-vote" data-vote-circle-poll="'+esc(poll.id)+'">'+(hasVoted?t('Change vote','تغيير التصويت'):t('Vote','تصويت'))+'</button>':hasVoted&&!poll.allow_vote_change?'<span class="circle-poll-locked">'+t('Vote submitted','تم التصويت')+'</span>':'')+'</div></div></section>';
}
function circlePostCard(post){
  const base=postCard(post);
  if(post.kind!=='Poll'&&post.post_type!=='poll')return base;
  return base.replace('<div class="tag-row">',circlePollMarkup(post)+'<div class="tag-row">').replace('data-edit-post="'+esc(post.id)+'"','data-circle-poll-settings-post="'+esc(post.id)+'"');
}
async function openCirclePollVoters(pollId,optionId){
  const poll=circlePollStore.polls.find(p=>same(p.id,pollId)),option=circlePollOptions(pollId).find(o=>same(o.id,optionId));
  if(!poll||!option||poll.anonymous)return;
  const {data,error}=await sb.rpc('get_circle_poll_option_voters',{p_poll_id:pollId,p_option_id:optionId});
  if(error){toast(safeError(error,'view these voters'));return}
  const voters=data||[];
  openModal('<div class="modal-head"><div><p class="kicker"><i></i>'+t('Poll voters','المصوتون')+'</p><h2>'+esc(option.option_text)+'</h2><p>'+voters.length+' '+t(voters.length===1?'voter':'voters','مشارك')+'</p></div><button class="close" data-close>×</button></div><div class="circle-poll-voter-list">'+(voters.length?voters.map(v=>'<div class="circle-poll-voter-row">'+profileAvatar(v)+'<div><b>'+esc(v.full_name||v.username||t('Member','عضو'))+'</b><span>'+(v.username?(window.NEISI18N?.usernameMarkup(v.username)||('<bdi dir="ltr">@'+esc(v.username)+'</bdi>')):'')+'</span><small>'+[v.grade,v.branch,v.campus].filter((value,index,array)=>value&&array.indexOf(value)===index).map(esc).join(' · ')+'</small></div></div>').join(''):'<p class="circle-poll-voter-empty">'+t('No voters yet.','لا يوجد مصوتون بعد.')+'</p>')+'</div>',true);
}

async function openCirclePollSettings(pollId){
  const poll=circlePollStore.polls.find(p=>same(p.id,pollId)),post=poll?state.posts.find(p=>same(p.id,poll.post_id)):null;
  if(!poll||!post||!same(poll.creator_id,authUser?.id))return;
  if(circlePollClosed(poll)){toast(t('Closed polls cannot be edited.','لا يمكن تعديل التصويت بعد إغلاقه.'));return}
  const lockRes=await sb.rpc('get_circle_poll_edit_state',{p_poll_id:poll.id});
  if(lockRes.error){toast(safeError(lockRes.error,'open this poll'));return}
  const locked=!!lockRes.data?.[0]?.has_votes;
  let values=circlePollOptions(poll.id).map(o=>o.option_text);
  openModal('<div class="modal-head"><div><h2>'+t('Poll settings','إعدادات التصويت')+'</h2><p>'+(locked?t('Voting has started. Answer options and voting type are now locked.','بدأ التصويت، لذلك تم تثبيت الخيارات ونوع التصويت.'):t('Customize the poll before the first vote.','خصص التصويت قبل أول صوت.'))+'</p></div><button class="close" data-close>×</button></div>'+
    '<form id="circlePollSettingsForm"><label class="field">'+t('Poll question','سؤال التصويت')+'<input id="cpsTitle" required maxlength="140" value="'+esc(post.title||'')+'"></label><label class="field">'+t('Description / context (optional)','الوصف / السياق (اختياري)')+'<textarea id="cpsBody" rows="5" maxlength="6000">'+esc(String(post.body||'').trim())+'</textarea></label>'+
    '<div class="circle-poll-composer-head"><div><b>'+t('Answer options','خيارات الإجابة')+'</b><small>'+(locked?t('Locked after voting starts.','مثبتة بعد بدء التصويت.'):t('2–10 unique options.','من خيارين إلى 10 خيارات مختلفة.'))+'</small></div>'+(locked?'':'<button type="button" class="secondary" id="cpsAdd">+ '+t('Add option','إضافة خيار')+'</button>')+'</div><div id="cpsOptions" class="circle-poll-option-editors"></div>'+
    '<div class="circle-poll-settings"><label class="field">'+t('Voting type','نوع التصويت')+'<select id="cpsSelection" '+(locked?'disabled':'')+'><option value="single" '+(poll.selection_type==='single'?'selected':'')+'>'+t('Single choice','اختيار واحد')+'</option><option value="multiple" '+(poll.selection_type==='multiple'?'selected':'')+'>'+t('Multiple choice','اختيارات متعددة')+'</option></select></label><label class="field '+(poll.selection_type==='multiple'?'':'hidden')+'" id="cpsMaxWrap">'+t('Maximum choices','الحد الأقصى للاختيارات')+'<input id="cpsMax" type="number" min="1" max="10" value="'+(poll.max_selections??'')+'" placeholder="'+t('No limit','بدون حد')+'" '+(locked?'disabled':'')+'></label><label class="field">'+t('Results visibility','ظهور النتائج')+'<select id="cpsResults"><option value="after_vote" '+(poll.results_visibility==='after_vote'?'selected':'')+'>'+t('After voting','بعد التصويت')+'</option><option value="always" '+(poll.results_visibility==='always'?'selected':'')+'>'+t('Always visible','ظاهرة دائمًا')+'</option><option value="after_close" '+(poll.results_visibility==='after_close'?'selected':'')+'>'+t('After closing','بعد الإغلاق')+'</option></select></label><label class="field">'+t('Closing','الإغلاق')+'<select id="cpsClosing"><option value="none" '+(poll.closes_at?'':'selected')+'>'+t('No end date','بدون موعد انتهاء')+'</option><option value="custom" '+(poll.closes_at?'selected':'')+'>'+t('Custom date & time','تاريخ ووقت مخصص')+'</option></select></label><label class="field '+(poll.closes_at?'':'hidden')+'" id="cpsCloseWrap">'+t('Close at','يغلق في')+'<input id="cpsCloseAt" type="datetime-local" value="'+esc(circlePollLocalDateTime(poll.closes_at))+'"></label></div>'+
    '<div class="circle-poll-toggles"><label><input id="cpsAllowChange" type="checkbox" '+(poll.allow_vote_change?'checked':'')+'><span><b>'+t('Allow vote changes','السماح بتغيير التصويت')+'</b><small>'+t('Members can update their vote while open.','يمكن للأعضاء تعديل تصويتهم أثناء فتح التصويت.')+'</small></span></label><label><input id="cpsAnonymous" type="checkbox" '+(poll.anonymous?'checked':'')+'><span><b>'+t('Anonymous voting','تصويت مجهول')+'</b><small>'+t('Voter identities stay hidden.','تظل هوية المصوتين مخفية.')+'</small></span></label></div><label class="field">'+t('Tags','الوسوم')+'<input id="cpsTags" value="'+esc((post.tags||[]).join(', '))+'"></label><div class="post-image-display-setting"><span>'+t('Image display','عرض الصور')+'</span><div class="post-image-display-options"><label><input type="radio" name="cpsImageMode" value="fit" '+(post.image_display_mode==='fill'?'':'checked')+'><b>Fit</b><small>'+t('Show the whole image.','إظهار الصورة كاملة.')+'</small></label><label><input type="radio" name="cpsImageMode" value="fill" '+(post.image_display_mode==='fill'?'checked':'')+'><b>Fill</b><small>'+t('Fill the gallery frame.','ملء مساحة المعرض.')+'</small></label></div></div><div class="modal-actions"><button type="button" class="secondary" data-close>'+t('Cancel','إلغاء')+'</button><button class="primary" id="cpsSave">'+t('Save changes','حفظ التغييرات')+'</button></div></form>',true);
  const host=$('#cpsOptions');
  const draw=()=>{host.innerHTML=values.map((v,i)=>'<div class="circle-poll-option-editor"><span>'+(i+1)+'</span><input data-cps-option="'+i+'" maxlength="180" value="'+esc(v)+'" '+(locked?'disabled':'')+'><button type="button" data-cps-remove="'+i+'" '+(locked||values.length<=2?'disabled':'')+'>×</button></div>').join('');host.querySelectorAll('[data-cps-option]').forEach(input=>input.oninput=()=>{values[Number(input.dataset.cpsOption)]=input.value});host.querySelectorAll('[data-cps-remove]').forEach(button=>button.onclick=()=>{if(locked||values.length<=2)return;values.splice(Number(button.dataset.cpsRemove),1);draw()})};
  draw();
  $('#cpsAdd')?.addEventListener('click',()=>{if(values.length<10){values.push('');draw()}});
  $('#cpsSelection').onchange=()=>$('#cpsMaxWrap').classList.toggle('hidden',$('#cpsSelection').value!=='multiple');
  $('#cpsClosing').onchange=()=>$('#cpsCloseWrap').classList.toggle('hidden',$('#cpsClosing').value!=='custom');
  $('#circlePollSettingsForm').onsubmit=async e=>{
    e.preventDefault();const save=$('#cpsSave'),opts=values.map(v=>v.trim()).filter(Boolean);
    if(opts.length<2||opts.length>10){toast(t('Add between 2 and 10 poll options.','أضف من خيارين إلى 10 خيارات للتصويت.'));return}
    if(new Set(opts.map(v=>v.toLowerCase())).size!==opts.length){toast(t('Poll options must be unique.','يجب أن تكون خيارات التصويت مختلفة.'));return}
    const selection=$('#cpsSelection').value,raw=$('#cpsMax').value.trim(),max=selection==='multiple'?(raw?Math.max(1,Math.min(opts.length,Number(raw)||1)):null):1,closeValue=$('#cpsClosing').value==='custom'?$('#cpsCloseAt').value:'';
    if($('#cpsClosing').value==='custom'&&!closeValue){toast(t('Choose a closing date and time.','اختر تاريخ ووقت الإغلاق.'));return}
    save.disabled=true;
    const {error}=await sb.rpc('update_circle_poll_post',{p_poll_id:poll.id,p_title:$('#cpsTitle').value.trim(),p_body:$('#cpsBody').value.trim(),p_tags:$('#cpsTags').value.split(',').map(v=>v.trim()).filter(Boolean).slice(0,8),p_image_url:post.image_url||'',p_image_urls:postImages(post),p_image_display_mode:document.querySelector('input[name="cpsImageMode"]:checked')?.value==='fill'?'fill':'fit',p_options:opts,p_selection_type:selection,p_max_selections:max,p_allow_vote_change:$('#cpsAllowChange').checked,p_anonymous:$('#cpsAnonymous').checked,p_results_visibility:$('#cpsResults').value,p_closes_at:closeValue?new Date(closeValue).toISOString():null});
    if(error){toast(safeError(error,'update this poll'));save.disabled=false;return}
    const {data:updatedPost,error:postReadError}=await sb.from('posts').select(postRealtimeFields).eq('id',post.id).maybeSingle();
    closeModal();
    if(updatedPost&&!postReadError)await handlePostRealtime({eventType:'UPDATE',new:updatedPost,old:post});
    else console.warn('[NEIS Circle poll post refresh]',postReadError||new Error('updated_poll_post_missing'));
    await loadCirclePolls(post.circle_id,{force:true});
    refreshCirclePollCards();
    toast(postReadError||!updatedPost?t('Poll updated. Refresh if the post text looks stale.','تم تحديث التصويت. حدّث الصفحة إذا بدا نص المنشور قديمًا.'):t('Poll updated.','تم تحديث التصويت.'));
  };
}

function openCirclePost(){
  const c=byId(state.circleRows,state.activeCircleId);
  openModal(`<div class="modal-head"><div><h2>${t('Post in','منشور في')} ${esc(c.name)}</h2><p>${t('Choose a post type. Polls include voting and live results.','اختر نوع المنشور. التصويتات تشمل تصويتًا ونتائج مباشرة.')}</p></div><button class="close" data-close>×</button></div>
    <form id="circlePostForm">
      <label class="field">${t('Type','النوع')}<select id="cpKind"><option>Discussion</option><option>Question</option><option>Resource</option><option>Experience</option><option>Announcement</option><option>Poll</option><option>Meeting Planner</option></select></label>
      <label class="field"><span id="cpTitleLabel">${t('Title','العنوان')}</span><input id="cpTitle" required maxlength="140"></label>
      <label class="field"><span id="cpBodyLabel">${t('Details','التفاصيل')}</span><textarea id="cpBody" required rows="6" maxlength="6000"></textarea></label>

      <section id="cpPollFields" class="circle-poll-composer hidden">
        <div class="circle-poll-composer-head"><div><b>${t('Poll options','خيارات التصويت')}</b><small>${t('Add between 2 and 10 unique answers.','أضف من خيارين إلى 10 اختيارات مختلفة.')}</small></div><button type="button" class="secondary" id="cpAddPollOption">+ ${t('Add option','إضافة اختيار')}</button></div>
        <div id="cpPollOptions" class="circle-poll-option-editors"></div>
        <div class="circle-poll-settings">
          <label class="field">${t('Voting type','نوع التصويت')}<select id="cpPollSelection"><option value="single">${t('Single choice','اختيار واحد')}</option><option value="multiple">${t('Multiple choice','اختيارات متعددة')}</option></select></label>
          <label class="field hidden" id="cpPollMaxWrap">${t('Maximum choices','الحد الأقصى للاختيارات')}<input id="cpPollMax" type="number" min="1" max="10" placeholder="${t('No limit','بدون حد')}"></label>
          <label class="field">${t('Results visibility','ظهور النتائج')}<select id="cpPollResults"><option value="after_vote" selected>${t('After voting','بعد التصويت')}</option><option value="always">${t('Always visible','ظاهرة دائمًا')}</option><option value="after_close">${t('After closing','بعد الإغلاق')}</option></select></label>
          <label class="field">${t('Closing','الإغلاق')}<select id="cpPollClosing"><option value="none">${t('No end date','بدون موعد انتهاء')}</option><option value="custom">${t('Custom date & time','تاريخ ووقت مخصص')}</option></select></label>
          <label class="field hidden" id="cpPollCloseAtWrap">${t('Close at','يغلق في')}<input id="cpPollCloseAt" type="datetime-local"></label>
        </div>
        <div class="circle-poll-toggles">
          <label><input id="cpPollAllowChange" type="checkbox" checked><span><b>${t('Allow vote changes','السماح بتغيير التصويت')}</b><small>${t('Members can update their vote while the poll is open.','يمكن للأعضاء تعديل تصويتهم أثناء فتح التصويت.')}</small></span></label>
          <label><input id="cpPollAnonymous" type="checkbox"><span><b>${t('Anonymous voting','تصويت مجهول')}</b><small>${t('Voter identities stay hidden.','تظل هوية المصوتين مخفية.')}</small></span></label>
        </div>
      </section>

      <div class="row"><label class="field">${t('Tags','الوسوم')}<input id="cpTags"></label><label class="field">${t('Images (up to 8)','الصور (حتى 8)')}<input id="cpImage" type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple></label></div>
      <div class="post-image-display-setting"><span>${t('Image display','عرض الصور')}</span><div class="post-image-display-options"><label><input type="radio" name="cpImageDisplayMode" value="fit"><b>Fit</b><small>${t('Show the whole image.','إظهار الصورة كاملة.')}</small></label><label><input type="radio" name="cpImageDisplayMode" value="fill" checked><b>Fill</b><small>${t('Fill the gallery frame; edges may be cropped.','ملء مساحة المعرض وقد يتم قص الأطراف.')}</small></label></div></div>
      <p class="post-image-edit-hint hidden" id="cpImageEditHint">${t('Tap an image to adjust its crop.','اضغط على أي صورة لتعديل القص الخاص بها.')}</p>
      <div id="cpImagePreview" class="post-upload-preview-grid hidden"></div>
      <label class="field" id="cpYoutubeField">${t('Video link — YouTube or Google Drive (optional)','رابط فيديو — YouTube أو Google Drive (اختياري)')}<input id="cpYoutubeUrl" type="url" inputmode="url" maxlength="2048" placeholder="https://youtu.be/… or https://drive.google.com/file/d/…/view"><small>${t('Google Drive videos must be shared as “Anyone with the link”.','يجب ضبط فيديو Google Drive على “Anyone with the link”.')}</small></label>
      <div class="post-link-fields" id="cpLinkFields"><p><b>${t('Optional link button','زر رابط اختياري')}</b><small>${t('Add a short button that opens a secure HTTPS link.','أضف زرًا قصيرًا يفتح رابط HTTPS آمنًا.')}</small></p><div class="row"><label class="field">${t('Button name','اسم الزر')}<input id="cpLinkLabel" maxlength="36" placeholder="My Chess"></label><label class="field">${t('HTTPS link','رابط HTTPS')}<input id="cpLinkUrl" type="url" inputmode="url" maxlength="2048" placeholder="https://…"></label></div></div>
      <div class="modal-actions"><button type="button" class="secondary" data-close>${t('Cancel','إلغاء')}</button><button class="primary">${t('Publish','نشر')}</button></div>
    </form>`);
  const kind=$('#cpKind'),imageInput=$('#cpImage'),preview=$('#cpImagePreview'),hint=$('#cpImageEditHint'),pollFields=$('#cpPollFields'),linkFields=$('#cpLinkFields'),body=$('#cpBody');
  let selectedFiles=[],pollOptions=['',''];

  const renderPollOptions=()=>{
    const host=$('#cpPollOptions');
    host.innerHTML=pollOptions.map((value,index)=>`<div class="circle-poll-option-editor"><span>${index+1}</span><input data-cp-poll-option="${index}" maxlength="180" value="${esc(value)}" placeholder="${t('Option','اختيار')} ${index+1}"><button type="button" data-cp-remove-option="${index}" ${pollOptions.length<=2?'disabled':''}>×</button></div>`).join('');
    host.querySelectorAll('[data-cp-poll-option]').forEach(input=>input.oninput=()=>{pollOptions[Number(input.dataset.cpPollOption)]=input.value});
    host.querySelectorAll('[data-cp-remove-option]').forEach(button=>button.onclick=()=>{if(pollOptions.length<=2)return;pollOptions.splice(Number(button.dataset.cpRemoveOption),1);renderPollOptions()});
    $('#cpAddPollOption').disabled=pollOptions.length>=10;
  };
  renderPollOptions();
  $('#cpAddPollOption').onclick=()=>{if(pollOptions.length<10){pollOptions.push('');renderPollOptions();requestAnimationFrame(()=>$('#cpPollOptions')?.querySelector('[data-cp-poll-option="'+(pollOptions.length-1)+'"]')?.focus())}};

  const updateComposer=()=>{
    const isPoll=kind.value==='Poll';
    pollFields.classList.toggle('hidden',!isPoll);
    linkFields.classList.toggle('hidden',isPoll);
    $('#cpYoutubeField')?.classList.toggle('hidden',isPoll);
    body.required=!isPoll;
    $('#cpTitleLabel').textContent=isPoll?t('Poll question','سؤال التصويت'):t('Title','العنوان');
    $('#cpBodyLabel').textContent=isPoll?t('Description / context (optional)','الوصف / السياق (اختياري)'):t('Details','التفاصيل');
  };
  kind.onchange=updateComposer;updateComposer();
  $('#cpPollSelection').onchange=()=>$('#cpPollMaxWrap').classList.toggle('hidden',$('#cpPollSelection').value!=='multiple');
  $('#cpPollClosing').onchange=()=>$('#cpPollCloseAtWrap').classList.toggle('hidden',$('#cpPollClosing').value!=='custom');

  const selectedPreviewUrls=new Map();
  const previewUrlFor=file=>{
    if(!selectedPreviewUrls.has(file))selectedPreviewUrls.set(file,URL.createObjectURL(file));
    return selectedPreviewUrls.get(file);
  };
  const renderSelected=()=>{
    preview.innerHTML=selectedFiles.map((file,index)=>`<button type="button" class="post-upload-preview-item post-upload-editable" data-edit-upload-image="${index}" aria-label="${t('Adjust image','تعديل الصورة')} ${index+1}"><img src="${esc(previewUrlFor(file))}" alt=""><span>${index+1}</span><em>${t('Crop','قص')}</em></button>`).join('');
    preview.classList.toggle('hidden',!selectedFiles.length);hint.classList.toggle('hidden',!selectedFiles.length);
    preview.querySelectorAll('img').forEach((image,index)=>{
      image.onerror=()=>{
        const file=selectedFiles[index];
        if(!file||image.dataset.dataFallback==='1')return;
        image.dataset.dataFallback='1';
        const reader=new FileReader();
        reader.onload=()=>{if(image.isConnected)image.src=String(reader.result||'')};
        reader.onerror=()=>{if(image.isConnected){image.removeAttribute('src');image.alt=t('Preview unavailable — reselect this image.','المعاينة غير متاحة — أعد اختيار هذه الصورة.')}};
        try{reader.readAsDataURL(file)}catch(_){image.alt=t('Preview unavailable — reselect this image.','المعاينة غير متاحة — أعد اختيار هذه الصورة.')}
      };
    });
    preview.querySelectorAll('[data-edit-upload-image]').forEach(button=>button.onclick=async()=>{
      const index=Number(button.dataset.editUploadImage),source=selectedFiles[index];
      if(!source||!window.NEISImageEditor?.editFile)return;
      button.disabled=true;
      try{
        const result=await window.NEISImageEditor.editFile(source,16/9,null);
        if(result?.file){selectedFiles[index]=result.file;renderSelected()}
      }catch(error){
        console.error('[NEIS image crop]',error);
        toast(t('This image could not be decoded. Try saving it as JPG or PNG, then select it again.','تعذر قراءة الصورة. احفظها بصيغة JPG أو PNG ثم اخترها مرة أخرى.'));
      }finally{if(button.isConnected)button.disabled=false}
    });
  };
  imageInput.onchange=()=>{
    selectedPreviewUrls.forEach(url=>{try{URL.revokeObjectURL(url)}catch(_){}});
    selectedPreviewUrls.clear();
    const files=[...(imageInput.files||[])].slice(0,8);
    selectedFiles=files.filter(file=>file&&file.size>0&&String(file.type||'').startsWith('image/'));
    if(selectedFiles.length!==files.length)toast(t('One selected file is empty or not a supported image. Please choose it again.','أحد الملفات المختارة فارغ أو ليس صورة مدعومة. اختره مرة أخرى.'));
    if((imageInput.files?.length||0)>8)toast(t('You can add up to 8 images per post.','يمكنك إضافة حتى 8 صور في المنشور.'));
    renderSelected();
  };

  $('#circlePostForm').onsubmit=async e=>{
    e.preventDefault();const button=e.submitter;if(button?.disabled)return;
    const isPoll=kind.value==='Poll';
    const link_button_label=$('#cpLinkLabel').value.trim(),link_button_url=$('#cpLinkUrl').value.trim(),youtube_url=$('#cpYoutubeUrl')?.value.trim()||'';
    if(!isPoll&&((link_button_label&&!link_button_url)||(!link_button_label&&link_button_url))){toast(t('Add both a button name and HTTPS link, or leave both empty.','أضف اسم الزر ورابط HTTPS معًا، أو اتركهما فارغين.'));return}
    if(!isPoll&&link_button_url&&!postButtonUrlValid(link_button_url)){toast(t('The button link must be a valid HTTPS URL.','يجب أن يكون رابط الزر رابط HTTPS صحيحًا.'));return}
    if(!isPoll&&youtube_url&&!videoEmbedUrlValid(youtube_url)){toast(t('Add a valid YouTube or Google Drive video link.','أضف رابط فيديو صحيحًا من YouTube أو Google Drive.'));return}

    let cleanOptions=[];
    if(isPoll){
      cleanOptions=pollOptions.map(v=>v.trim()).filter(Boolean);
      if(cleanOptions.length<2||cleanOptions.length>10){toast(t('Add between 2 and 10 poll options.','أضف من خيارين إلى 10 خيارات للتصويت.'));return}
      if(new Set(cleanOptions.map(v=>v.toLowerCase())).size!==cleanOptions.length){toast(t('Poll options must be unique.','يجب أن تكون خيارات التصويت مختلفة.'));return}
      if($('#cpPollClosing').value==='custom'&&!$('#cpPollCloseAt').value){toast(t('Choose a closing date and time.','اختر تاريخ ووقت الإغلاق.'));return}
    }

    button.disabled=true;const image_urls=[];
    const setPublishProgress=message=>toast(message);
    try{
      for(let index=0;index<selectedFiles.length;index++){
        setPublishProgress(t('Uploading image '+(index+1)+' of '+selectedFiles.length+'…','جارٍ رفع الصورة '+(index+1)+' من '+selectedFiles.length+'…'));
        let url='';
        try{url=await uploadMedia(selectedFiles[index],`circles/${c.id}`)}
        catch(uploadError){console.error('[NEIS Circle image upload rejected]',uploadError);const detail=String(uploadError?.message||uploadError||'Unknown upload error').slice(0,160);toast(t('Image upload failed: '+detail+'. Your post and selected photos are still here; retry publishing.','فشل رفع الصورة: '+detail+'. ما زال المنشور والصور المختارة هنا؛ حاول النشر مرة أخرى.'))}
        if(!url){for(const uploaded of image_urls){try{await removeMediaUrl(uploaded)}catch(cleanupError){console.warn('[NEIS image cleanup]',cleanupError)}}button.disabled=false;return}
        image_urls.push(url);
      }
    }catch(uploadFlowError){
      console.error('[NEIS Circle image publish flow]',uploadFlowError);
      for(const uploaded of image_urls){try{await removeMediaUrl(uploaded)}catch(cleanupError){console.warn('[NEIS image cleanup]',cleanupError)}}
      toast(t('Could not finish uploading the photos. Your post is still here; please try again.','تعذر إكمال رفع الصور. ما زال منشورك هنا؛ حاول مرة أخرى.'));
      button.disabled=false;return;
    }
    toast(t('Publishing post…','جارٍ نشر المنشور…'));
    const image_url=image_urls[0]||'',image_display_mode=document.querySelector('input[name="cpImageDisplayMode"]:checked')?.value==='fit'?'fit':'fill';

    if(isPoll){
      const selection=$('#cpPollSelection').value,rawMax=$('#cpPollMax').value.trim();
      const maxSelections=selection==='multiple'?(rawMax?Math.max(1,Math.min(cleanOptions.length,Number(rawMax)||1)):null):1;
      const closesAt=$('#cpPollClosing').value==='custom'?new Date($('#cpPollCloseAt').value).toISOString():null;
      let createdPollPostId=null,error=null;
      try{
        const result=await sb.rpc('create_circle_poll_post',{p_circle_id:c.id,p_title:$('#cpTitle').value.trim(),p_body:$('#cpBody').value.trim(),p_tags:$('#cpTags').value.split(',').map(x=>x.trim()).filter(Boolean).slice(0,8),p_image_url:image_url,p_image_urls:image_urls,p_image_display_mode:image_display_mode,p_options:cleanOptions,p_selection_type:selection,p_max_selections:maxSelections,p_allow_vote_change:$('#cpPollAllowChange').checked,p_anonymous:$('#cpPollAnonymous').checked,p_results_visibility:$('#cpPollResults').value,p_closes_at:closesAt});
        createdPollPostId=result.data;error=result.error;
      }catch(networkError){
        console.error('[NEIS Circle poll publish network failure]',networkError);
        toast(t('Connection interrupted while publishing. Check the Circle feed before retrying to avoid a duplicate.','انقطع الاتصال أثناء النشر. تحقق من منشورات المجتمع قبل إعادة المحاولة لتجنب التكرار.'));
        button.disabled=false;return;
      }
      if(error||!createdPollPostId){for(const uploaded of image_urls)await removeMediaUrl(uploaded);toast(error?safeError(error,'create this poll'):t('The poll was created but could not be identified.','تم إنشاء التصويت لكن تعذر تحديده.'));button.disabled=false;return}
      const {data:createdPollPost,error:pollPostReadError}=await sb.from('posts').select(postRealtimeFields).eq('id',createdPollPostId).maybeSingle();
      closeModal();
      if(createdPollPost&&!pollPostReadError){
        await handlePostRealtime({eventType:'INSERT',new:createdPollPost});
        await loadCirclePolls(c.id,{force:true});
        if(!window.NEISPatchCircleHomeRealtime?.())render();
        refreshCirclePollCards();
        toast(t('Poll published.','تم نشر التصويت.'));
        return;
      }
      console.warn('[NEIS Circle poll create refresh]',pollPostReadError||new Error('created_poll_post_missing'));
      await loadLiveData();
      await loadCirclePolls(c.id,{force:true});
      refreshCirclePollCards();
      toast(t('Poll published. Refresh if it does not appear immediately.','تم نشر التصويت. حدّث الصفحة إذا لم يظهر فورًا.'));return;
    }

    let createdPost=null,postError=null;
    try{
      const result=await sb.from('posts').insert({author_id:authUser.id,circle_id:c.id,kind:kind.value,title:$('#cpTitle').value.trim(),body:$('#cpBody').value.trim(),tags:$('#cpTags').value.split(',').map(x=>x.trim()).filter(Boolean).slice(0,8),image_url,image_urls,image_display_mode,link_button_label,link_button_url,youtube_url}).select(postRealtimeFields).single();
      createdPost=result.data;postError=result.error;
    }catch(networkError){
      console.error('[NEIS Circle post publish network failure]',networkError);
      toast(t('Connection interrupted while publishing. Check the Circle feed before retrying to avoid a duplicate.','انقطع الاتصال أثناء النشر. تحقق من منشورات المجتمع قبل إعادة المحاولة لتجنب التكرار.'));
      button.disabled=false;return;
    }
    if(postError||!createdPost){for(const uploaded of image_urls)await removeMediaUrl(uploaded);toast(postError?safeError(postError,'publish this post'):t('The post could not be confirmed. Please check the feed and retry if it is missing.','تعذر تأكيد نشر المنشور. تحقق من الصفحة الرئيسية وأعد المحاولة إذا لم يظهر.'));button.disabled=false;return}
    closeModal();await handlePostRealtime({eventType:'INSERT',new:createdPost});if(!window.NEISPatchCircleHomeRealtime?.())render();toast(t('Published in the Circle.','تم النشر في المجتمع.'));
  };
}

function suggestedPersonItem(p){
  const meta=[`@${p.username||'student'}`,p.grade,p.branch].map(value=>String(value||'').trim()).filter(Boolean).join(' · ');
  return `<div class="suggested-person"><button class="suggested-person-profile" data-open-profile="${p.id}">${profileAvatar(p)}<span class="suggested-person-copy"><b>${esc(p.full_name||'Student')}</b>${meta?`<small>${meta}</small>`:''}</span></button><button class="suggested-person-follow" data-v6-follow="${p.id}" aria-label="${t('Follow','متابعة')} ${esc(p.full_name||'Student')}">+</button></div>`;
}
function circleMemberSideItem(member){
  const p=member?.profile||profileData(member?.user_id),id=member?.user_id||p?.id;
  const usernameMarkup=window.NEISI18N?.usernameMarkup(p?.username||'student')||('<bdi class="username-isolate" dir="ltr">@'+esc(p?.username||'student')+'</bdi>');
  const meta=[usernameMarkup,esc(window.NEISI18N?.formatGrade(p?.grade||'',state.lang)??p?.grade??''),esc(window.NEISI18N?.formatBranch(p?.branch||'',state.lang)??p?.branch??'')].filter(Boolean).join(' · ');
  const own=same(id,authUser.id),following=!own&&isFollowing(id);
  return `<div class="suggested-person circle-member-side-item"><button class="suggested-person-profile" data-open-profile="${esc(id)}">${profileAvatar(p)}<span class="suggested-person-copy"><b>${esc(p?.full_name||t('Student','طالب'))}</b>${meta?`<small>${meta}</small>`:''}</span></button>${own?'':`<button class="suggested-person-follow ${following?'active':''}" data-v6-follow="${esc(id)}" aria-label="${following?t('Unfollow','إلغاء المتابعة'):t('Follow','متابعة')} ${esc(p?.full_name||t('Student','طالب'))}">${following?'✓':'+'}</button>`}</div>`;
}

home=function(){
  const sourcePosts=Array.isArray(state.posts)?state.posts:[];
  let posts=sourcePosts.filter(p=>{
    try{return !p?.circle_id&&(!state.query||match(normalize(state.query),p?.title,p?.body,p?.tags,p?.user))}
    catch(error){console.error('[NEIS home post filter]',error,p);return false}
  });
  if(state.filter==='Questions')posts=posts.filter(p=>p?.kind==='Question');
  if(state.filter==='Resources')posts=posts.filter(p=>p?.kind==='Resource');
  if(state.filter==='Latest')posts=[...posts].sort((a,b)=>new Date(b?.created_at||0)-new Date(a?.created_at||0));
  if(state.filter==='For you'){
    const follows=Array.isArray(state.follows)?state.follows:[];
    const memberships=Array.isArray(state.circleMembers)?state.circleMembers:[];
    const following=follows.filter(f=>same(f?.follower_id,authUser?.id)&&f?.status==='accepted').map(f=>f.following_id);
    const joined=memberships.filter(m=>same(m?.user_id,authUser?.id)&&m?.status==='active').map(m=>m.circle_id);
    posts=[...posts].sort((a,b)=>
      Number(same(b?.author_id,authUser?.id)||following.some(id=>same(id,b?.author_id))||joined.some(id=>same(id,b?.circle_id)))-
      Number(same(a?.author_id,authUser?.id)||following.some(id=>same(id,a?.author_id))||joined.some(id=>same(id,a?.circle_id)))||
      new Date(b?.created_at||0)-new Date(a?.created_at||0)
    );
  }

  const articlesSource=Array.isArray(state.articles)?state.articles:[];
  const membersSource=Array.isArray(state.members)?state.members:[];
  const latest=articlesSource.filter(a=>a?.status==='published').slice(0,2);
  const suggested=membersSource.filter(p=>{
    try{return !same(p?.id,authUser?.id)&&!isFollowing(p?.id)}
    catch(error){console.error('[NEIS suggested people filter]',error,p);return false}
  }).slice(0,3);

  const renderPostSafe=post=>{
    try{
      let html=postCard(post);
      if(window.NEISPublicPolls?.isPublicPollPost?.(post)&&window.NEISPublicPolls?.decoratePostCard){
        html=window.NEISPublicPolls.decoratePostCard(post,html);
      }
      return html;
    }
    catch(error){
      console.error('[NEIS home post render]',error,post);
      const id=esc(post?.id||''),title=esc(post?.title||t('Post','منشور')),body=esc(post?.body||''),name=esc(post?.user||t('NEIS Student','طالب NEIS'));
      const own=same(post?.author_id,authUser?.id),mainAdmin=isMainAdminUser(),canDelete=own||mainAdmin||state.isAdmin;
      const menu=(own||mainAdmin)
        ?`<button class="post-owner-menu" data-edit-post="${id}" aria-label="${t('Edit post','تعديل المنشور')}">•••</button>${canDelete?`<button class="danger" data-delete-post="${id}" aria-label="${t('Delete post','حذف المنشور')}">×</button>`:''}`
        :(canDelete?`<button class="danger" data-delete-post="${id}" aria-label="${t('Delete post','حذف المنشور')}">×</button>`:'');
      return `<article class="post" id="post-${id}" data-post="${id}"><div class="post-top"><div class="post-person"><b>${name}</b><small>${esc(post?.meta||'NEIS Circle')}</small></div><div class="post-meta-actions"><span class="post-kind">${esc(window.NEISI18N?.formatPostTag(post?.kind||'Post',state.lang)??post?.kind??'Post')}</span><div class="post-menu">${menu}</div></div></div><h3>${title}</h3><p dir="auto">${body}</p></article>`;
    }
  };
  const renderArticleSafe=article=>{
    try{return articleCard(article)}
    catch(error){
      console.error('[NEIS home article render]',error,article);
      const title=esc(article?.title_en||article?.title_ar||t('Article','مقال'));
      return `<article class="article-card"><div class="article-copy"><h3>${title}</h3></div></article>`;
    }
  };
  const renderSuggestedSafe=person=>{
    try{return suggestedPersonItem(person)}
    catch(error){
      console.error('[NEIS suggested person render]',error,person);
      const id=esc(person?.id||''),name=esc(person?.full_name||t('Student','طالب'));
      return `<div class="suggested-person"><button class="suggested-person-profile" data-open-profile="${id}"><span class="suggested-person-copy"><b>${name}</b></span></button></div>`;
    }
  };

  return `<section class="hero"><div class="hero-main"><p class="kicker"><i></i>${t('Welcome back','مرحبًا بعودتك')}، ${state.profile?.name?'<bdi data-user-content="true" dir="auto">'+esc(state.profile.name)+'</bdi>':t('Student','طالب')}</p><h1>${t('Learn together. Build what matters.','نتعلم معًا ونبني ما يستحق.')}</h1><p>${t('Your feed is connected to people you follow and Circles you joined.','المحتوى الظاهر لك مرتبط بمن تتابعهم والمجتمعات التي انضممت إليها.')}</p><style id="neis-home-actions-mobile">.hero-actions.home-hero-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:20px}.hero-actions.home-hero-actions>*{box-sizing:border-box}@media(max-width:600px){.hero-actions.home-hero-actions{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px;width:100%}.hero-actions.home-hero-actions .hero-explore-cta{grid-column:1;grid-row:1;width:100%;min-width:0;min-height:48px;padding-inline:8px;white-space:normal}.hero-actions.home-hero-actions .neis-home-appy-link{grid-column:2;grid-row:1;width:100%;min-width:0;min-height:48px;padding-inline:8px}.hero-actions.home-hero-actions .hero-whatsapp-cta{grid-column:1 / -1;grid-row:2;width:100%;min-width:0;min-height:50px;padding-inline:14px;white-space:normal;gap:9px}.hero-actions.home-hero-actions .hero-whatsapp-cta span{text-align:center;line-height:1.25}}</style><div class="hero-actions home-hero-actions"><button class="primary hero-explore-cta" data-nav="circles">${t('Explore Circles','استكشف المجتمعات')}</button><a class="secondary hero-whatsapp-cta" href="https://chat.whatsapp.com/D1ElFXDnNebKCjVu640DTb" target="_blank" rel="noopener noreferrer" aria-label="${t('Join our WhatsApp Community','انضم لمجتمع واتساب')}" style="display:inline-flex;align-items:center;justify-content:center;gap:9px;text-decoration:none;white-space:nowrap;font-weight:600"><img src="/assets/whatsapp-mark.png" alt="" aria-hidden="true" width="22" height="22" decoding="async" style="display:block;flex:0 0 22px;width:22px;height:22px;object-fit:contain"><span>${t('Join our WhatsApp Community','انضم لمجتمع واتساب')}</span></a><a class="primary neis-home-appy-link" href="https://appy.neiscircle.site/" target="_blank" rel="noopener noreferrer" aria-label="Open APPY in a new tab" style="display:inline-flex;align-items:center;justify-content:center;min-height:43px;box-sizing:border-box;text-decoration:none;white-space:nowrap;padding:0 16px;border:0;border-radius:13px;background:var(--accent,#2678b3);color:var(--accent-contrast,#fff);font-family:inherit;font-size:13px;font-weight:700;line-height:1.35">APPY</a></div></div><div class="hero-side"><div class="pulse"><div><strong>${membersSource.length}</strong><small>${t('real profiles','ملفات حقيقية')}</small></div><span class="pulse-orb"></span></div><div class="profile-meter"><div class="meter-row"><b>${t('Your identity','هويتك')}</b><strong>${esc(window.NEISI18N?.formatGrade(state.profile?.grade||t('Student','طالب'),state.lang)??state.profile?.grade??t('Student','طالب'))}</strong></div><small>${esc(window.NEISI18N?.formatBranch(state.profile?.branch||t('Add your branch','أضف فرعك'),state.lang)??state.profile?.branch??t('Add your branch','أضف فرعك'))}</small><div class="bar"><i style="width:${state.profile?.branch?'100':'55'}%"></i></div></div></div></section><section class="pwa-install-card" data-pwa-install-card><div><p class="kicker"><i></i>${t('App for iOS, Android & Windows','تطبيق لأجهزة iOS وAndroid وWindows')}</p><h2>${t('Install NEIS Circle','ثبّت NEIS Circle')}</h2><p>${t('Install the secure web app directly from your browser. No APK, no unknown-source permission, and updates arrive automatically.','ثبّت تطبيق الويب الآمن مباشرة من المتصفح. بدون APK أو صلاحية مصادر خارجية، والتحديثات تصل تلقائيًا.')}</p></div><div class="pwa-install-actions"><button class="primary" type="button" data-pwa-install>${t('Install app','تثبيت التطبيق')}</button><button class="secondary" type="button" data-pwa-enable-notifications>${t('Enable notifications','تفعيل الإشعارات')}</button></div></section>${latest.length?`<section class="home-featured-articles" style="margin-bottom:22px"><div class="page-title" style="margin-bottom:14px"><div><h2>${t('Latest articles','أحدث المقالات')}</h2></div><button class="secondary" data-nav="articles">${t('View all','عرض الكل')}</button></div><div class="article-grid">${latest.map(renderArticleSafe).join('')}</div></section>`:''}<div class="dashboard"><div class="main-column"><div class="composer-bar">${profileAvatar(profileData(authUser?.id))}<button data-action="compose">${t('Share something useful…','شارك شيئًا مفيدًا…')}</button><button class="compose" data-action="compose">+</button></div><div class="tabs">${[['For you',t('For you','لك')],['Latest',t('Latest','الأحدث')],['Questions',t('Questions','أسئلة')],['Resources',t('Resources','مصادر')]].map(([v,l])=>`<button type="button" class="${state.filter===v?'active':''}" data-filter="${v}" aria-pressed="${state.filter===v?'true':'false'}">${l}</button>`).join('')}</div><div class="feed">${posts.length?posts.map(renderPostSafe).join(''):emptyState(t('No posts yet','لا توجد منشورات بعد'),t('Create the first meaningful post.','أنشئ أول منشور مفيد.'))}</div></div><aside class="side-column"><section class="side-card"><h3>${t('Suggested people','أشخاص مقترحون')}</h3>${suggested.length?suggested.map(renderSuggestedSafe).join(''):blank(t('No suggestions','لا توجد اقتراحات'),t('Your network is up to date.','شبكتك محدثة.'))}</section><section class="side-card"><h3>${t('Your spaces','مساحاتك')}</h3><div class="account-menu"><button class="account-row" data-nav="gallery"><span>${t('Community gallery','معرض المجتمع')}</span><b>→</b></button><button class="account-row" data-nav="articles"><span>${t('Student journal','مجلة الطلاب')}</span><b>→</b></button></div></section></aside></div>`;
};
opportunities=function(){return `${pageTitle(t('Opportunities','الفرص'),t('Verified opportunities will appear here when publishing is enabled.','ستظهر الفرص الموثقة هنا عند تفعيل النشر.'))}${emptyState(t('No verified opportunities yet','لا توجد فرص موثقة بعد'),t('This page no longer displays demo events.','لم تعد هذه الصفحة تعرض فعاليات تجريبية.'))}`};

const baseRender=render;
let lastMediaRenderRoute=null;
let lastMediaRenderLang=null;
function bindEssentialArticleControls(root=document){
  root.querySelectorAll('[data-article-language-filter]').forEach(button=>{
    button.onclick=()=>{
      state.articleLanguageFilter=button.dataset.articleLanguageFilter||'All';
      render();
    };
  });
  root.querySelectorAll('[data-article-feature-filter]').forEach(button=>{
    button.onclick=()=>{
      state.articleFilter=button.dataset.articleFeatureFilter||'All';
      state.articleAuthor='';
      render();
    };
  });
  root.querySelectorAll('[data-read-article]').forEach(button=>{
    button.onclick=()=>{
      if(typeof readArticle==='function')readArticle(button.dataset.readArticle);
    };
  });
}


/* Refresh Home interface labels/layout while keeping the current feed and all
   embedded media nodes connected. This is used when a loaded player blocks a full Home render. */
function syncHomeChromePreservingFeed(){
  if(state.view!=='home')return false;
  const view=$('#view');
  const currentDashboard=view?.querySelector(':scope > .dashboard');
  const preservedFeed=currentDashboard?.querySelector('.main-column > .feed');
  if(!view||!currentDashboard||!preservedFeed)return false;

  const template=document.createElement('template');
  template.innerHTML=home();
  const nextDashboard=template.content.querySelector('.dashboard');
  if(!nextDashboard||!nextDashboard.querySelector('.main-column > .feed'))return false;

  const replaceTopLevel=selector=>{
    const current=Array.from(view.children).find(node=>node.matches(selector))||null;
    const next=Array.from(template.content.children).find(node=>node.matches(selector))||null;
    if(current&&next)current.replaceWith(next);
    else if(current)current.remove();
    else if(next)view.insertBefore(next,currentDashboard);
  };
  replaceTopLevel('.hero');
  replaceTopLevel('.pwa-install-card');
  replaceTopLevel('.home-featured-articles');

  const currentMain=currentDashboard.querySelector('.main-column');
  const nextMain=nextDashboard.querySelector('.main-column');
  const replaceMainChild=selector=>{
    const current=currentMain?.querySelector(':scope > '+selector)||null;
    const next=nextMain?.querySelector(':scope > '+selector)||null;
    if(current&&next)current.replaceWith(next);
    else if(current)current.remove();
    else if(next)currentMain?.insertBefore(next,preservedFeed);
  };
  replaceMainChild('.composer-bar');
  replaceMainChild('.tabs');

  const currentSide=currentDashboard.querySelector('.side-column');
  const nextSide=nextDashboard.querySelector('.side-column');
  if(currentSide&&nextSide)currentSide.replaceWith(nextSide);
  else if(currentSide)currentSide.remove();
  else if(nextSide)currentDashboard.appendChild(nextSide);

  // This exact feed node must remain mounted for YouTube/Drive playback.
  return preservedFeed.isConnected&&preservedFeed===currentDashboard.querySelector('.main-column > .feed');
}

render=function(){
  const currentRoute=location.hash;
  if((state.view==='circles'||state.view==='circle-detail')&&String(state.anonymousCircleInfoUserId||'')!==String(authUser?.id||''))void ensureAnonymousCircleInfo();
  // Keep the live Circle composer mounted while recording or previewing.
  // Background realtime refreshes update state, but defer full #view replacement.
  if(window.__NEISCircleVoiceBusy===true&&state.view==='circle-detail'&&state.circleTab==='chat'){
    window.__NEISCircleVoiceRenderPending=true;
    updateBadges();
    return;
  }
  if(!(state.view==='circle-detail'&&state.circleTab==='chat'&&activeAnonymousCircle()))window.NEISAnonymousChatLifecycle?.stop?.();
  window.__NEISCircleVoiceRenderPending=false;
  // A same-route state refresh must not reset a playing/visible embedded
  // player. Explicit navigation changes route and still renders normally.
  if(lastMediaRenderRoute===currentRoute&&neisVisibleEmbeddedPlayer()){
    const languageChanged=lastMediaRenderLang!==state.lang;
    if(state.view==='home'){
      const chromeUpdated=syncHomeChromePreservingFeed();
      if(chromeUpdated){
        // Bind only the newly rendered Home filters and suggested-people panel.
        // Avoid running the broad legacy binder over unrelated site controls.
        document.querySelectorAll('#view .dashboard .tabs [data-filter]').forEach(button=>{
          button.onclick=()=>{state.filter=button.dataset.filter||'For you';render()};
        });
        const side=document.querySelector('#view .dashboard .side-column');
        try{if(side&&typeof bindV6==='function')bindV6(side)}catch(error){console.error('[NEIS Home sidebar binding]',error)}
      }
      const forcePostIds=languageChanged?homePostsForRealtimePatch().map(post=>String(post.id)):[];
      patchHomeRealtime({forcePostIds});
    }else if(state.view==='circle-detail'&&state.circleTab==='home')patchCircleHomeRealtime();
    lastMediaRenderLang=state.lang;
    updateBadges();
    return;
  }
  lastMediaRenderRoute=currentRoute;
  lastMediaRenderLang=state.lang;
  if(!authUser||state.onboardingComplete!==true){baseRender();return}
  const custom={connections:connectionsView,search:searchView,notifications:notificationsView,'profile-detail':profileView,'circle-detail':circleView};
  if(typeof window.gallery==='function')custom.gallery=window.gallery;
  if(typeof window.articles==='function')custom.articles=window.articles;
  if(typeof window.admin==='function')custom.admin=window.admin;
  if(custom[state.view]){
    document.body.classList.add('app-ready');
    $('#view').innerHTML=custom[state.view]();
    $$('[data-nav]').forEach(b=>b.classList.toggle('active',b.dataset.nav===state.view));
    try{bindV6()}catch(error){console.error('[NEIS shared interaction binding]',error)}
  }else{
    baseRender();
    try{bindV6()}catch(error){console.error('[NEIS shared interaction binding]',error)}
  }
  // Articles use a separate page binder. Optional shared setup must not
  // prevent the journal's primary controls from receiving their handlers.
  if(state.view==='articles'){
    try{if(typeof bindDynamic==='function')bindDynamic()}
    catch(error){console.error('[NEIS articles dynamic binding]',error)}
    try{bindEssentialArticleControls(document)}
    catch(error){console.error('[NEIS articles essential binding]',error)}
  }
  updateBadges();requestAnimationFrame(()=>{fitMobileConversationList();const chat=$('#chatFlow')||$('#circleChatFlow');if(chat)chat.scrollTop=chat.scrollHeight});
};
window.__NEISFlushCircleVoiceRender=()=>{
  if(!window.__NEISCircleVoiceRenderPending||window.__NEISCircleVoiceBusy===true)return false;
  window.__NEISCircleVoiceRenderPending=false;
  render();
  return true;
};

function openFullImage(src){if(!src)return;const layer=document.createElement('div');layer.className='image-lightbox';layer.innerHTML='<button type="button" class="image-lightbox-close" aria-label="Close">×</button><img src="'+esc(src)+'" alt="">';document.body.appendChild(layer);document.body.classList.add('image-lightbox-open');const close=()=>{layer.remove();document.body.classList.remove('image-lightbox-open');document.removeEventListener('keydown',onKey)};const onKey=e=>{if(e.key==='Escape')close()};layer.addEventListener('click',e=>{if(e.target===layer||e.target.closest('.image-lightbox-close'))close()});document.addEventListener('keydown',onKey);}

function openPostImageGallery(postId,startIndex=0){
  const post=state.posts.find(item=>same(item.id,postId)),images=postImages(post);
  if(!images.length)return;
  if(images.length===1){openFullImage(images[0]);return}
  let index=Math.max(0,Math.min(Number(startIndex)||0,images.length-1));
  let touchStartX=0,touchStartY=0,touchTracking=false,previousFocus=document.activeElement;
  const layer=document.createElement('div');
  layer.className='image-lightbox post-gallery-lightbox';
  layer.setAttribute('role','dialog');
  layer.setAttribute('aria-modal','true');
  layer.setAttribute('aria-label',t('Post image gallery','معرض صور المنشور'));
  layer.innerHTML=`<button type="button" class="image-lightbox-close" data-gallery-close aria-label="${t('Close gallery','إغلاق المعرض')}">×</button>
    <button type="button" class="post-gallery-nav prev" data-gallery-prev aria-label="${t('Previous image','الصورة السابقة')}">‹</button>
    <div class="post-gallery-stage"><img data-gallery-image src="" alt=""><div class="post-gallery-counter" data-gallery-counter></div></div>
    <button type="button" class="post-gallery-nav next" data-gallery-next aria-label="${t('Next image','الصورة التالية')}">›</button>`;
  document.body.appendChild(layer);
  document.body.classList.add('image-lightbox-open');
  const image=layer.querySelector('[data-gallery-image]'),counter=layer.querySelector('[data-gallery-counter]'),prev=layer.querySelector('[data-gallery-prev]'),next=layer.querySelector('[data-gallery-next]'),closeButton=layer.querySelector('[data-gallery-close]');
  const preload=src=>{if(!src)return;const img=new Image();img.src=src};
  const renderImage=()=>{
    image.src=images[index];
    image.alt=`${post?.title||t('Post image','صورة المنشور')} — ${index+1} / ${images.length}`;
    counter.textContent=`${index+1} / ${images.length}`;
    prev.disabled=index===0;
    next.disabled=index===images.length-1;
    prev.setAttribute('aria-disabled',String(index===0));
    next.setAttribute('aria-disabled',String(index===images.length-1));
    preload(images[index-1]);preload(images[index+1]);
  };
  const go=step=>{
    const target=index+step;
    if(target<0||target>=images.length)return;
    index=target;
    renderImage();
  };
  const close=()=>{
    layer.remove();
    document.body.classList.remove('image-lightbox-open');
    document.removeEventListener('keydown',onKey);
    if(previousFocus?.focus)previousFocus.focus({preventScroll:true});
  };
  const onKey=event=>{
    if(event.key==='Escape'){event.preventDefault();close();return}
    if(event.key==='ArrowLeft'){event.preventDefault();go(-1);return}
    if(event.key==='ArrowRight'){event.preventDefault();go(1)}
  };
  prev.onclick=event=>{event.stopPropagation();go(-1)};
  next.onclick=event=>{event.stopPropagation();go(1)};
  closeButton.onclick=event=>{event.stopPropagation();close()};
  layer.addEventListener('click',event=>{if(event.target===layer)close()});
  layer.addEventListener('touchstart',event=>{
    const touch=event.changedTouches?.[0];if(!touch)return;
    touchStartX=touch.clientX;touchStartY=touch.clientY;touchTracking=true;
  },{passive:true});
  layer.addEventListener('touchend',event=>{
    if(!touchTracking)return;touchTracking=false;
    const touch=event.changedTouches?.[0];if(!touch)return;
    const dx=touch.clientX-touchStartX,dy=touch.clientY-touchStartY;
    if(Math.abs(dx)<48||Math.abs(dx)<=Math.abs(dy)*1.15)return;
    if(dx<0)go(1);else go(-1);
  },{passive:true});
  document.addEventListener('keydown',onKey);
  renderImage();
  closeButton.focus({preventScroll:true});
}

function bindV6(root=document){
  // Bind essential navigation before optional integrations or admin setup can fail.
  root.querySelectorAll('[data-connection-tab]').forEach(el=>el.onclick=()=>routeTo(`connections/${el.dataset.connectionTab}`));
  root.querySelectorAll('[data-circle-tab]').forEach(el=>el.onclick=()=>routeTo(`circles/${state.activeCircleId}/${el.dataset.circleTab}`));
  root.querySelectorAll('[data-circle-compose]').forEach(el=>el.onclick=openCirclePost);

  try{if(typeof bindMobileKeyboardNavigation==='function')bindMobileKeyboardNavigation()}catch(error){console.warn('[NEIS optional mobile keyboard navigation]',error)}
  try{window.NEISMagnus?.bind(root,{sb,user:authUser,routeTo,lang:state.lang})}
  catch(error){console.warn('[NEIS optional Magnus binding]',error)}
  if(canControlAuthorLikeEmails()&&sb&&typeof sb.rpc==='function'&&!window.__neisAdminSettingsLoading&&(authorLikeEmailSetting===null||adminDmEmailSetting===null||adminPostEmailSetting===null)){
    window.__neisAdminSettingsLoading=true;
    Promise.allSettled([
      sb.rpc('get_author_like_email_setting'),
      sb.rpc('get_admin_dm_email_setting'),
      sb.rpc('get_admin_post_email_setting')
    ]).then(results=>{
      const valueAt=index=>results[index].status==='fulfilled'&&!results[index].value?.error?!!results[index].value.data:false;
      authorLikeEmailSetting=valueAt(0);
      adminDmEmailSetting=valueAt(1);
      adminPostEmailSetting=valueAt(2);
      window.__neisAdminSettingsLoading=false;
      if(state.view==='admin')render();
    });
  }
  root.querySelectorAll('[data-author-like-email-toggle]').forEach(el=>el.onclick=()=>changeAuthorLikeEmailSetting(el.dataset.authorLikeEmailToggle==='true'));
  root.querySelectorAll('[data-admin-dm-email-toggle]').forEach(el=>el.onclick=()=>changeAdminDmEmailSetting(el.dataset.adminDmEmailToggle==='true'));
  root.querySelectorAll('[data-admin-post-email-toggle]').forEach(el=>el.onclick=()=>changeAdminPostEmailSetting(el.dataset.adminPostEmailToggle==='true'));
  if(state.view==='admin'&&canOpenAdminModerationTargets()&&!adminContentModeration.loaded&&!adminContentModeration.loading)loadAdminModerationEmailData();
  root.querySelectorAll('[data-admin-email-content][data-admin-email-content-id]').forEach(el=>el.onclick=event=>{event.preventDefault();event.stopPropagation();sendAdminContentEmail(el.dataset.adminEmailContent,el.dataset.adminEmailContentId,el.dataset.adminEmailTitle)});
  root.querySelectorAll('[data-delete-admin-feed][data-delete-admin-feed-id]').forEach(el=>el.onclick=event=>{event.preventDefault();event.stopPropagation();deleteAdminModerationFeedItem(el.dataset.deleteAdminFeed,el.dataset.deleteAdminFeedId,el.dataset.deleteAdminFeedTitle)});
  const adminContentType=root.querySelector('[data-admin-content-type]');if(adminContentType)adminContentType.onchange=()=>{adminContentModeration.type=adminContentType.value;loadAdminContentModerationFeed()};
  const adminContentPeriod=root.querySelector('[data-admin-content-period]');if(adminContentPeriod)adminContentPeriod.onchange=()=>{adminContentModeration.period=adminContentPeriod.value;if(adminContentModeration.period!=='custom'){adminContentModeration.from='';adminContentModeration.to='';loadAdminContentModerationFeed()}else render()};
  const adminContentSort=root.querySelector('[data-admin-content-sort]');if(adminContentSort)adminContentSort.onchange=()=>{adminContentModeration.sort=adminContentSort.value;loadAdminContentModerationFeed()};
  const adminContentSearch=root.querySelector('#adminContentSearch');const runAdminContentSearch=()=>{adminContentModeration.query=String(adminContentSearch?.value||'').trim();loadAdminContentModerationFeed()};
  const adminContentSearchButton=root.querySelector('[data-admin-content-search]');if(adminContentSearchButton)adminContentSearchButton.onclick=runAdminContentSearch;
  if(adminContentSearch)adminContentSearch.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();runAdminContentSearch()}};
  const adminContentApplyDates=root.querySelector('[data-admin-content-apply-dates]');if(adminContentApplyDates)adminContentApplyDates.onclick=()=>{adminContentModeration.from=root.querySelector('[data-admin-content-from]')?.value||'';adminContentModeration.to=root.querySelector('[data-admin-content-to]')?.value||'';loadAdminContentModerationFeed()};
  const adminContentLoadMore=root.querySelector('[data-admin-content-load-more]');if(adminContentLoadMore)adminContentLoadMore.onclick=()=>loadAdminContentModerationFeed({append:true});
  const adminDmSafetySearchButton=root.querySelector('[data-admin-dm-safety-search]');if(adminDmSafetySearchButton)adminDmSafetySearchButton.onclick=searchAdminDmSafetyUsers;
  const adminDmSafetySearchInput=root.querySelector('#adminDmSafetySearch');if(adminDmSafetySearchInput)adminDmSafetySearchInput.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();searchAdminDmSafetyUsers()}};
  root.querySelectorAll('[data-admin-dm-safety-user]').forEach(el=>el.onclick=()=>loadAdminDmSafetyConversations(el.dataset.adminDmSafetyUser));
  root.querySelectorAll('[data-admin-dm-review-conversation]').forEach(el=>el.onclick=()=>openAdminDmSafetyReview(el.dataset.adminDmReviewConversation,el.dataset.adminDmReviewTarget));
  root.querySelectorAll('[data-toggle-content-moderation-visibility]').forEach(el=>el.onclick=()=>setAdminContentModerationVisibility(el.dataset.toggleContentModerationVisibility));
  root.querySelectorAll('[data-toggle-members-branches-visibility]').forEach(el=>el.onclick=()=>setAdminMembersBranchesVisibility(el.dataset.toggleMembersBranchesVisibility));
  root.querySelectorAll('[data-post-gallery-id]').forEach(el=>el.onclick=e=>{e.preventDefault();e.stopPropagation();openPostImageGallery(el.dataset.postGalleryId,Number(el.dataset.postGalleryIndex||0))});
  root.querySelectorAll('[data-full-image]').forEach(el=>el.onclick=e=>{e.preventDefault();openFullImage(el.dataset.fullImage)});
  const discoverGrade=root.querySelector('#discoverGradeFilter');if(discoverGrade)discoverGrade.onchange=()=>{state.discoverGrade=discoverGrade.value;render()};
  const discoverBranch=root.querySelector('#discoverBranchFilter');if(discoverBranch)discoverBranch.onchange=()=>{state.discoverBranch=discoverBranch.value;render()};
  root.querySelectorAll('[data-reset-discover]').forEach(el=>el.onclick=()=>{state.discoverGrade='all';state.discoverBranch='all';state.discoverFilter='Recommended';render()});
  root.querySelectorAll('[data-open-profile]').forEach(el=>{el.onclick=e=>{e.stopPropagation();const id=el.dataset.openProfile;if(id)routeTo(`profile/${id}`)}});
  root.querySelectorAll('[role="link"][tabindex="0"]').forEach(el=>el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();el.click()}});
  root.querySelectorAll('[data-v6-follow]').forEach(el=>el.onclick=async e=>{e.stopPropagation();const id=el.dataset.v6Follow,on=isFollowing(id);el.disabled=true;const q=on?sb.from('follows').delete().match({follower_id:authUser.id,following_id:id}).select('follower_id,following_id,status,created_at').maybeSingle():sb.from('follows').upsert({follower_id:authUser.id,following_id:id,status:'accepted'}).select('follower_id,following_id,status,created_at').maybeSingle();const {data,error}=await q;if(error||!data){toast(error?safeError(error,on?'unfollow':'follow'):t('This connection could not be updated.','تعذر تحديث هذه المتابعة.'));el.disabled=false;return}await handleFollowRealtime(on?{eventType:'DELETE',old:data}:{eventType:'UPDATE',new:data});toast(on?t('Unfollowed.','تم إلغاء المتابعة.'):t('Following.','تتم المتابعة.'))});
  root.querySelectorAll('[data-message-user]').forEach(el=>el.onclick=e=>{e.stopPropagation();startConversation(el.dataset.messageUser)});
  root.querySelectorAll('[data-open-conversation]').forEach(el=>el.onclick=async()=>{state.activeConversationId=el.dataset.openConversation;routeTo(`messages/${state.activeConversationId}`);await loadConversationHistory(state.activeConversationId,true);markConversationRead(state.activeConversationId);requestAnimationFrame(()=>scrollActiveDmToBottom({immediate:true}))});
  root.querySelectorAll('[data-new-chat]').forEach(el=>el.onclick=openNewConversation);
  root.querySelectorAll('[data-mobile-threads]').forEach(el=>el.onclick=()=>{state.activeConversationId='';routeTo('messages',true);requestAnimationFrame(()=>{const shell=document.querySelector('.messages');if(shell)shell.classList.remove('mobile-thread-open')})});
  root.querySelectorAll('[data-connection-tab]').forEach(el=>el.onclick=()=>routeTo(`connections/${el.dataset.connectionTab}`));
  root.querySelectorAll('[data-follow-request]').forEach(el=>el.onclick=async e=>{e.stopPropagation();const accepted=el.dataset.followRequest==='accept',q=(accepted?sb.from('follows').update({status:'accepted'}):sb.from('follows').delete()).match({follower_id:el.dataset.user,following_id:authUser.id}).select('follower_id,following_id,status,created_at').maybeSingle(),{data,error}=await q;if(error||!data){toast(error?safeError(error,accepted?'accept this request':'reject this request'):t('This request could not be updated.','تعذر تحديث هذا الطلب.'));return}await handleFollowRealtime(accepted?{eventType:'UPDATE',new:data}:{eventType:'DELETE',old:data});toast(accepted?t('Request accepted.','تم قبول الطلب.'):t('Request rejected.','تم رفض الطلب.'))});
  root.querySelectorAll('[data-new-circle]').forEach(el=>el.onclick=newCircle);
  root.querySelectorAll('[data-circle-filter]').forEach(el=>el.onclick=()=>{state.circleFilter=el.dataset.circleFilter;render()});
  root.querySelectorAll('[data-circle-tab]').forEach(el=>el.onclick=()=>routeTo(`circles/${state.activeCircleId}/${el.dataset.circleTab}`));
  root.querySelectorAll('[data-circle-compose]').forEach(el=>el.onclick=openCirclePost);
  root.querySelectorAll('[data-circle-poll-card] input[type="radio"],[data-circle-poll-card] input[type="checkbox"]').forEach(input=>input.onchange=()=>{
    const card=input.closest('[data-circle-poll-card]'),poll=circlePollStore.polls.find(p=>same(p.id,card?.dataset.circlePollCard));
    if(!card||!poll)return;
    card.querySelectorAll('.circle-poll-option').forEach(label=>label.classList.toggle('selected',!!label.querySelector('input')?.checked));
    if(poll.selection_type==='multiple'&&poll.max_selections){
      const checked=[...card.querySelectorAll('input[type="checkbox"]:checked')];
      if(checked.length>poll.max_selections){
        input.checked=false;input.closest('.circle-poll-option')?.classList.remove('selected');
        toast(t('You can choose up to','يمكنك اختيار حتى')+' '+poll.max_selections);
      }
    }
  });
  root.querySelectorAll('[data-vote-circle-poll]').forEach(button=>button.onclick=async()=>{
    const card=button.closest('[data-circle-poll-card]'),poll=circlePollStore.polls.find(p=>same(p.id,button.dataset.voteCirclePoll));
    if(!card||!poll||button.disabled)return;
    const picked=[...card.querySelectorAll('input:checked')].map(input=>input.value);
    if(!picked.length){toast(t('Choose an option first.','اختر اختيارًا أولًا.'));return}
    if(poll.selection_type==='multiple'&&poll.max_selections&&picked.length>poll.max_selections){toast(t('Too many selections.','عدد الاختيارات أكبر من المسموح.'));return}
    button.disabled=true;
    const {error}=await sb.rpc('cast_circle_poll_vote',{p_poll_id:poll.id,p_option_ids:picked});
    if(error){toast(safeError(error,'submit this vote'));button.disabled=false;return}
    await loadCirclePolls(state.activeCircleId,{force:true});refreshCirclePollCards();toast(t('Vote submitted.','تم تسجيل تصويتك.'));
  });
  root.querySelectorAll('[data-close-circle-poll]').forEach(button=>button.onclick=async()=>{
    const poll=circlePollStore.polls.find(p=>same(p.id,button.dataset.closeCirclePoll));if(!poll||button.disabled)return;
    if(!await confirmAction(t('Close this poll?','إغلاق هذا التصويت؟'),t('Members will no longer be able to vote.','لن يتمكن الأعضاء من التصويت بعد ذلك.')))return;
    button.disabled=true;
    const {error}=await sb.rpc('close_circle_poll',{p_poll_id:poll.id});
    if(error){toast(safeError(error,'close this poll'));button.disabled=false;return}
    await loadCirclePolls(state.activeCircleId,{force:true});refreshCirclePollCards();toast(t('Poll closed.','تم إغلاق التصويت.'));
  });
  root.querySelectorAll('[data-circle-poll-voters]').forEach(button=>button.onclick=e=>{e.preventDefault();e.stopPropagation();openCirclePollVoters(button.dataset.circlePollVoters,button.dataset.circlePollOptionVoters)});
  root.querySelectorAll('[data-circle-poll-settings]').forEach(button=>button.onclick=()=>openCirclePollSettings(button.dataset.circlePollSettings));
  root.querySelectorAll('[data-circle-poll-settings-post]').forEach(button=>button.onclick=e=>{e.stopPropagation();const poll=circlePollForPost(button.dataset.circlePollSettingsPost);if(poll)openCirclePollSettings(poll.id)});
  root.querySelectorAll('[data-new-meeting]').forEach(el=>el.onclick=scheduleMeeting);
  root.querySelectorAll('[data-join-meeting]').forEach(el=>el.onclick=()=>joinMeeting(el.dataset.joinMeeting));
  root.querySelectorAll('[data-copy-meeting-invite]').forEach(el=>el.onclick=()=>copyMeetingInvite(byId(state.circleMeetings,el.dataset.copyMeetingInvite)));
  root.querySelectorAll('[data-end-meeting]').forEach(el=>el.onclick=()=>endMeeting(el.dataset.endMeeting));
  root.querySelectorAll('[data-delete-meeting]').forEach(el=>el.onclick=()=>deleteMeeting(el.dataset.deleteMeeting));
  root.querySelectorAll('[data-edit-post]').forEach(el=>el.onclick=e=>{e.stopPropagation();editOwnPost(el.dataset.editPost)});
  root.querySelectorAll('[data-delete-post]').forEach(el=>el.onclick=()=>deletePost(el.dataset.deletePost));
  root.querySelectorAll('[data-delete-gallery]').forEach(el=>el.onclick=()=>deleteGalleryItem(el.dataset.deleteGallery));
  root.querySelectorAll('[data-delete-article]').forEach(el=>el.onclick=()=>deleteArticle(el.dataset.deleteArticle));
  root.querySelectorAll('[data-delete-circle]').forEach(el=>el.onclick=()=>deleteCircle(el.dataset.deleteCircle));
  root.querySelectorAll('[data-delete-message]').forEach(el=>el.onclick=()=>deleteDirectMessage(el.dataset.deleteMessage));
  root.querySelectorAll('[data-delete-chat]').forEach(el=>el.onclick=()=>deleteConversation(el.dataset.deleteChat));
  root.querySelectorAll('[data-delete-circle-message]').forEach(el=>el.onclick=()=>deleteCircleMessage(el.dataset.deleteCircleMessage));
  root.querySelectorAll('[data-v6-circle-join]').forEach(el=>el.onclick=async()=>{
    const circle=byId(state.circleRows,el.dataset.v6CircleJoin);if(!circle)return;
    if(circle.privacy==='private'){
      if(typeof window.openPrivateCircleJoin==='function'){window.openPrivateCircleJoin(circle.name);return}
      toast(t('Use the Circle name and key to join this private Circle.','استخدم اسم المجتمع والمفتاح للانضمام إلى هذا المجتمع الخاص.'));return;
    }
    if(String(circle.name||'').trim().toLocaleLowerCase()==='anonymous'){
      const {data,error}=await sb.rpc('neis_anonymous_join');
      const row=Array.isArray(data)?data[0]:data;
      if(error||!row){toast(error?safeError(error,'join Anonymous'):t('Could not join Anonymous.','تعذر الانضمام إلى Anonymous.'));return}
      const local={circle_id:row.circle_id,user_id:authUser.id,role:row.role,status:row.status,joined_at:row.joined_at,is_pinned:false,is_anonymous:true,anonymous_id:row.anonymous_id||null,profile:null};
      state.anonymousOwnMembershipRow=local;
      state.circleMembers=state.circleMembers.filter(m=>!(same(m.circle_id,circle.id)&&same(m.user_id,authUser.id))).concat(local);
      state.anonymousMembershipLoadedFor=String(authUser.id)+'|'+String(circle.id);
      state.anonymousMembershipError=null;
      if(row.anonymous_id){
        state.anonymousIdentityId=String(row.anonymous_id);
        state.anonymousChatAccessDenied=false;
        state.anonymousIdentityReadyCircleId=String(circle.id);
        state.anonymousIdentityReadyUserId=String(authUser.id);
      }
      const {data:memberCount}=await sb.rpc('neis_anonymous_member_count');if(memberCount!==null&&memberCount!==undefined)state.anonymousCircleMemberCount=Number(memberCount)||0;
      toast(t('Joined Anonymous.','تم الانضمام إلى Anonymous.'));
      await openAnonymousIdentityPicker(circle.id);
      render();
      return;
    }
    const {data,error}=await sb.from('circle_members').insert({circle_id:circle.id,user_id:authUser.id,role:'member',status:'active'}).select('circle_id,user_id,role,status,joined_at').single();
    if(error||!data){toast(error?safeError(error,'join this Circle'):t('Could not join this Circle.','تعذر الانضمام إلى المجتمع.'));return}
    await handleCircleMemberRealtime({eventType:'INSERT',new:data});
    toast(t('Joined the Circle.','تم الانضمام للمجتمع.'));
  });
  root.querySelectorAll('[data-v6-circle-leave]').forEach(el=>el.onclick=async()=>{
    const circleId=el.dataset.v6CircleLeave,m=membership(circleId),circle=byId(state.circleRows,circleId);
    if(m?.role==='owner'){toast(t('Transfer ownership before leaving.','انقل الملكية قبل المغادرة.'));return}
    if(!m||!await confirmAction(t('Leave this Circle?','مغادرة المجتمع؟'),t('You can join again later if it is public.','يمكنك الانضمام مرة أخرى لاحقًا إذا كان عامًا.')))return;
    if(String(circle?.name||'').trim().toLocaleLowerCase()==='anonymous'){
      const {error}=await sb.rpc('neis_anonymous_leave');
      if(error){toast(safeError(error,'leave Anonymous'));return}
      stopAnonymousChatRealtime();
      state.anonymousChatMessages=[];state.anonymousChatLoadedAt=0;state.anonymousChatReplyTo=null;
      state.anonymousIdentityId='';state.anonymousIdentityReadyCircleId='';state.anonymousIdentityReadyUserId='';state.anonymousChatAccessDenied=false;
      if(same(state.anonymousOwnMembershipRow?.circle_id,circleId)&&same(state.anonymousOwnMembershipRow?.user_id,authUser.id))state.anonymousOwnMembershipRow=null;
      state.circleMembers=state.circleMembers.filter(row=>!(same(row.circle_id,circleId)&&same(row.user_id,authUser.id)));
      state.anonymousMembershipLoadedFor=String(authUser.id)+'|'+String(circleId);
      state.anonymousMembershipError=null;
      const {data:memberCount}=await sb.rpc('neis_anonymous_member_count');if(memberCount!==null&&memberCount!==undefined)state.anonymousCircleMemberCount=Number(memberCount)||0;
      toast(t('Left Anonymous. Your ID is still reserved.','غادرت Anonymous، لكن معرّفك سيظل محفوظًا.'));
      render();return;
    }
    const {error}=await sb.from('circle_members').delete().match({circle_id:circleId,user_id:authUser.id});
    if(error){toast(safeError(error,'leave this Circle'));return}
    await handleCircleMemberRealtime({eventType:'DELETE',old:m});
    toast(t('Left the Circle.','تمت مغادرة المجتمع.'));
  });
  root.querySelectorAll('[data-circle-banner-edit]').forEach(el=>el.onclick=event=>{event.preventDefault();event.stopPropagation();root.querySelector('#circleBannerInput')?.click()});
  root.querySelectorAll('[data-share-circle]').forEach(el=>el.onclick=async()=>{
    const circleId=String(el.dataset.shareCircle||'');
    const selectedTab=same(state.activeCircleId,circleId)?String(state.circleTab||'home'):'home';
    const tab=['home','chat','members','meetings'].includes(selectedTab)?selectedTab:'home';
    const query=tab==='chat'&&state.circleMessageTarget?'?message='+encodeURIComponent(state.circleMessageTarget):tab==='home'&&state.circlePostTarget?'?post='+encodeURIComponent(state.circlePostTarget):tab==='meetings'&&state.meetingInviteId?'?meeting='+encodeURIComponent(state.meetingInviteId):'';
    const link=`${location.origin}${location.pathname}#/circles/${encodeURIComponent(circleId)}/${tab}${query}`;
    try{await navigator.clipboard.writeText(link);toast(t('Circle link copied.','تم نسخ رابط المجتمع.'))}
    catch(_){window.prompt(t('Copy Circle link','انسخ رابط المجتمع'),link)}
  });
  root.querySelectorAll('[data-search-tab]').forEach(el=>el.onclick=()=>{state.searchTab=el.dataset.searchTab;render()});
  root.querySelectorAll('[data-search-open]').forEach(el=>el.onclick=()=>{const type=el.dataset.searchOpen,id=el.dataset.searchId;$('#searchSuggestions')?.classList.add('hidden');routeTo(type==='profile'?`profile/${id}`:type==='circle'?`circles/${id}/home`:type==='article'?`articles/${id}`:type==='opportunity'?`opportunities`:`post/${id}`)});
  root.querySelectorAll('[data-retry-search]').forEach(el=>el.onclick=()=>performSearch(state.query,true));
  root.querySelectorAll('[data-retry-meetings]').forEach(el=>el.onclick=async()=>{el.disabled=true;await refreshCircleMeetingsOnly(state.activeCircleId);render()});
  if(state.view==='circle-detail'&&state.circleTab==='meetings'&&state.meetingInviteId){const card=root.querySelector(`[data-meeting-card="${CSS.escape(String(state.meetingInviteId))}"]`);if(card){card.classList.add('meeting-invite-target');setTimeout(()=>card.scrollIntoView({block:'center',behavior:'smooth'}),50)}}
  if(state.view==='circle-detail'&&state.circleTab==='home'&&state.circlePostTarget){const targetId=String(state.circlePostTarget),post=root.querySelector('#post-'+CSS.escape(targetId));if(post){state.circlePostTarget='';post.classList.add('notification-target-highlight');setTimeout(()=>{post.scrollIntoView({block:'center',behavior:'smooth'});setTimeout(()=>post.classList.remove('notification-target-highlight'),2600)},60)}}
  if(state.view==='messages'&&state.notificationMessageTarget){const targetId=String(state.notificationMessageTarget),row=root.querySelector(`#chatFlow > .chat-message[data-message-id="${CSS.escape(targetId)}"]`);if(row){state.notificationMessageTarget='';row.classList.add('notification-target-highlight');setTimeout(()=>{row.scrollIntoView({block:'center',behavior:'smooth'});setTimeout(()=>row.classList.remove('notification-target-highlight'),2600)},60)}}
  if(state.view==='circle-detail'&&state.circleTab==='chat'&&state.circleMessageTarget){const targetId=String(state.circleMessageTarget),row=root.querySelector(`#circleChatFlow > .chat-message[data-message-id="${CSS.escape(targetId)}"]`);if(row){state.circleMessageTarget='';row.classList.add('notification-target-highlight');setTimeout(()=>{row.scrollIntoView({block:'center',behavior:'smooth'});setTimeout(()=>row.classList.remove('notification-target-highlight'),2600)},60)}}

  root.querySelectorAll('[data-clear-global-search]').forEach(el=>el.onclick=()=>{state.query='';state.searchResults=[];state.searchLoading=false;state.dataErrors.search=null;const input=$('#globalSearch');if(input){input.value='';input.focus()}routeTo('discover')});
  root.querySelectorAll('[data-open-notification]').forEach(el=>el.onclick=async()=>{const readAt=new Date().toISOString(),item=state.notifications.find(n=>same(n.id,el.dataset.openNotification));if(item)item.read_at=readAt;updateBadges();const {error}=await sb.from('notifications').update({read_at:readAt}).eq('id',el.dataset.openNotification);if(error){console.error('[NEIS notification read]',error);refreshNotificationsOnly()}routeTo(notificationTargetRoute(item)||el.dataset.route||'notifications')});
  setTimeout(()=>markVisibleLocationNotificationsRead(),120);
  root.querySelectorAll('[data-mark-all-read]').forEach(el=>el.onclick=async()=>{
    const unreadIds=(state.notifications||[]).filter(n=>!n.read_at&&n.id!=null).map(n=>n.id);
    if(!unreadIds.length||!authUser?.id)return;
    const readAt=new Date().toISOString();
    const readSet=new Set(unreadIds.map(id=>String(id)));
    state.notifications.forEach(n=>{if(readSet.has(String(n.id)))n.read_at=readAt});
    updateBadges();
    render();
    // Mark only the IDs that were unread at click-time. An unscoped
    // is('read_at',null) update can consume an incoming notification that
    // arrived during this request, hiding its normal audio and badge flow.
    const {error}=await sb.from('notifications').update({read_at:readAt})
      .eq('user_id',authUser.id).in('id',unreadIds);
    if(error){
      console.error('[NEIS notifications mark all]',error);
      refreshNotificationsOnly(true,{force:true}).catch(()=>{});
    }
  });
  root.querySelectorAll('[data-report-target]').forEach(el=>el.onclick=e=>{e.stopPropagation();openReport(el.dataset.reportTarget,el.dataset.reportId)});
  root.querySelectorAll('[data-report-status]').forEach(el=>el.onchange=async()=>{const report=state.reports.find(r=>same(r.id,el.dataset.reportStatus)),previous=report?.status||'open',next=normalizedReportStatus(el.value);el.disabled=true;const {data,error}=await sb.rpc('admin_update_report_status',{report_id_input:el.dataset.reportStatus,status_input:next});if(error||!data){el.value=previous;el.disabled=false;toast(error?safeError(error,'update this report'):t('This report could not be updated.','تعذر تحديث هذا البلاغ.'));return}if(report)report.status=next;render();await handleReportRealtime();toast(t('Report status updated.','تم تحديث حالة البلاغ.'))});
  root.querySelectorAll('[data-admin-open-content]').forEach(el=>{
    const open=event=>{
      if(event?.target?.closest?.('button,a,input,select,textarea'))return;
      event?.preventDefault?.();
      openAdminModerationTarget(el.dataset.adminOpenContent,el.dataset.adminContentId);
    };
    el.onclick=open;
    el.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();open(event)}};
  });
  root.querySelectorAll('[data-delete-report]').forEach(el=>el.onclick=()=>deleteResolvedReport(el.dataset.deleteReport));
  root.querySelectorAll('[data-reply-to]').forEach(el=>el.onclick=()=>{const r=byId(state.allComments,el.dataset.replyTo),input=$('#replyInput');$('#replyParent').value=el.dataset.replyTo;input.placeholder=`${t('Reply to','رد على')} ${r?.profile?.full_name||'Student'}…`;input.focus()});
  root.querySelectorAll('[data-delete-reply]').forEach(el=>{if(el.closest('#replyContent'))return;el.onclick=async()=>{const r=byId(state.allComments,el.dataset.deleteReply);if(!r||el.disabled)return;if(el.dataset.confirmDelete!=='1'){el.dataset.confirmDelete='1';el.dataset.originalText=el.textContent;el.textContent=t('Confirm delete','تأكيد الحذف');setTimeout(()=>{if(el.isConnected&&el.dataset.confirmDelete==='1'){el.dataset.confirmDelete='';el.textContent=el.dataset.originalText||t('Delete','حذف')}},5000);return}el.disabled=true;const {data,error}=await sb.from('comments').delete().eq('id',r.id).select('id');if(error||!data?.length){toast(error?safeError(error,'delete this reply'):t('This reply could not be deleted.','تعذر حذف هذا الرد.'));el.disabled=false;el.dataset.confirmDelete='';el.textContent=el.dataset.originalText||t('Delete','حذف');return}handleCommentRealtime({eventType:'DELETE',old:r});render();toast(t('Reply deleted.','تم حذف الرد.'))}});
  root.querySelectorAll('[data-member-role]').forEach(el=>el.onchange=async()=>{
    if(el.disabled)return;
    const userId=el.dataset.memberRole,circleId=state.activeCircleId,previous=membership(circleId,userId),nextRole=el.value;
    if(!previous){render();return}
    el.disabled=true;
    const {data,error}=await sb.from('circle_members')
      .update({role:nextRole})
      .match({circle_id:circleId,user_id:userId})
      .select('circle_id,user_id,role,status,joined_at')
      .maybeSingle();
    if(error||!data||data.role!==nextRole){
      el.value=previous.role;
      el.disabled=false;
      toast(error?safeError(error,'change this role'):t('The role was not saved.','لم يتم حفظ الدور.'));
      return;
    }
    await handleCircleMemberRealtime({eventType:'UPDATE',new:data,old:previous});
    toast(t('Role updated.','تم تحديث الدور.'));
  });
  root.querySelectorAll('[data-remove-member]').forEach(el=>el.onclick=async()=>{const userId=el.dataset.removeMember,circleId=state.activeCircleId,p=profileData(userId),previous=membership(circleId,userId);if(!previous||!await confirmAction(t('Remove member?','إزالة العضو؟'),p.full_name||'Student'))return;const {error}=await sb.from('circle_members').delete().match({circle_id:circleId,user_id:userId});if(error){toast(safeError(error,'remove this member'));return}await handleCircleMemberRealtime({eventType:'DELETE',old:previous})});
  root.querySelectorAll('[data-post-read-more]').forEach(el=>el.onclick=()=>{
    const id=String(el.dataset.postReadMore);
    const post=el.closest('.post');
    const body=post?.querySelector('.post-body');
    if(!body)return;
    const expanding=body.classList.contains('collapsed');
    if(expanding)expandedPostIds.add(id);else expandedPostIds.delete(id);
    body.classList.toggle('collapsed',!expanding);
    el.setAttribute('aria-expanded',expanding?'true':'false');
    el.textContent=expanding?t('Show less','عرض أقل'):t('Read more','اقرأ المزيد');
    if(!expanding){
      const top=post.getBoundingClientRect().top;
      if(top<0)post.scrollIntoView({block:'start',behavior:'smooth'});
    }
  });
  root.querySelectorAll('[data-topic]').forEach(el=>el.onclick=()=>{$('#globalSearch').value=el.dataset.topic;state.query=el.dataset.topic;routeTo(`search?q=${encodeURIComponent(state.query)}`)});
  const rerenderSearchInput=(input,key)=>{const value=input.value,caret=input.selectionStart;state[key]=value;render();requestAnimationFrame(()=>{const next=$(`#${input.id}`);if(next){next.focus({preventScroll:true});next.setSelectionRange(caret,caret)}})};
  const ts=root.querySelector('#conversationSearch');if(ts)ts.oninput=()=>rerenderSearchInput(ts,'conversationQuery');
  root.querySelectorAll('[data-cancel-dm-reply]').forEach(el=>el.onclick=event=>{event.preventDefault();event.stopPropagation();clearDmReplyTarget()});
  root.querySelectorAll('[data-shared-article]').forEach(el=>el.onclick=event=>{event.preventDefault();event.stopPropagation();routeTo(`articles/${el.dataset.sharedArticle}`)});
  root.querySelectorAll('[data-shared-post]').forEach(el=>el.onclick=event=>{event.preventDefault();event.stopPropagation();const id=el.dataset.sharedPost,circleId=el.dataset.sharedPostCircle;if(circleId)routeTo(`circles/${circleId}/home?post=${id}`);else routeTo(`post/${id}`)});

  const liveDraftInput=root.querySelector('#liveChatInput');
  if(liveDraftInput){
    bindDmKeyboardBottom();
    bindComposerKeyboard(liveDraftInput,root.querySelector('#liveChatForm'));
    liveDraftInput.oninput=()=>setDmDraft(state.activeConversationId,liveDraftInput.value);
    liveDraftInput.addEventListener('focus',()=>scrollActiveDmToBottom(),{passive:true});
    liveDraftInput.addEventListener('click',()=>scrollActiveDmToBottom(),{passive:true});
  }
  if(root.querySelector('#liveChatForm'))requestAnimationFrame(()=>scrollActiveDmToBottom({immediate:true}));
  bindChatEmojiPicker(root);bindMessageReactionButtons(root);
  const chat=root.querySelector('#liveChatForm');if(chat){bindChatSendFocus(chat);chat.onsubmit=async e=>{
    e.preventDefault();
    if(chat.dataset.sending==='1')return;
    const input=$('#liveChatInput'),button=chat.querySelector('[data-chat-send]'),conversationId=state.activeConversationId,body=input.value.trim();
    if(!body)return;
    chat.dataset.sending='1';
    button.disabled=true;
    setDmDraft(conversationId,input.value);
    const replyTo=activeDmReply();const {data,error}=await sb.from('messages').insert({conversation_id:conversationId,sender_id:authUser.id,body,reply_to_id:replyTo?.id||null}).select(chatFields.message).single();
    if(error){toast(safeError(error,'send this message'));chat.dataset.sending='';button.disabled=false;keepChatComposerFocused(input);return}
    setDmDraft(conversationId,'');
    input.value='';
    input.dispatchEvent(new Event('input',{bubbles:true}));
    clearDmReplyTarget();
    if(data&&!state.liveMessages.some(m=>same(m.id,data.id)))state.liveMessages.push(data);
    const flow=$('#chatFlow');
    if(flow&&data){
      const previous=state.liveMessages.filter(m=>same(m.conversation_id,conversationId)&&!m.deleted_at&& !same(m.id,data.id)).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at)).at(-1);
      flow.insertAdjacentHTML('beforeend',messageBubble(data,previous));
      flow.scrollTop=flow.scrollHeight;
      bindV6(flow);
    }
    await markConversationRead(conversationId);
    chat.dataset.sending='';
    button.disabled=false;
    keepChatComposerFocused(input);
    scrollActiveDmToBottom();
  };}
  const circleInput=root.querySelector('#circleChatInput');if(circleInput){bindDmKeyboardBottom();bindComposerKeyboard(circleInput,root.querySelector('#circleChatForm'));circleInput.oninput=()=>setCircleDraft(state.activeCircleId,circleInput.value);circleInput.addEventListener('focus',()=>scrollActiveCircleChatToBottom(),{passive:true});circleInput.addEventListener('click',()=>scrollActiveCircleChatToBottom(),{passive:true})}
  root.querySelectorAll('[data-dm-reply-jump]').forEach(el=>{
    const jump=event=>{
      event.preventDefault();event.stopPropagation();
      const id=el.dataset.dmReplyJump;
      const row=root.querySelector(`#chatFlow > .chat-message[data-message-id="${CSS.escape(String(id))}"]`);
      if(!row){toast(t('The original message is not currently loaded.','الرسالة الأصلية غير محملة حاليًا.'));return}
      root.querySelectorAll('#chatFlow > .chat-message.reply-jump-highlight').forEach(node=>node.classList.remove('reply-jump-highlight'));
      row.classList.add('reply-jump-highlight');
      row.scrollIntoView({behavior:'smooth',block:'center'});
      setTimeout(()=>row.classList.remove('reply-jump-highlight'),1800);
    };
    el.onclick=jump;
    el.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){jump(event)}};
  });
  root.querySelectorAll('[data-cancel-circle-reply]').forEach(el=>el.onclick=event=>{event.preventDefault();event.stopPropagation();clearCircleReplyTarget()});
  root.querySelectorAll('[data-circle-pin-jump]').forEach(el=>el.onclick=event=>{event.preventDefault();event.stopPropagation();jumpToPinnedCircleMessage(el.dataset.circlePinJump)});
  root.querySelectorAll('[data-circle-unpin]').forEach(el=>el.onclick=event=>{event.preventDefault();event.stopPropagation();unpinCircleMessage(el.dataset.circleUnpin)});
  root.querySelectorAll('[data-circle-reply-jump]').forEach(el=>{
    const jump=event=>{
      event.preventDefault();event.stopPropagation();
      const id=el.dataset.circleReplyJump;
      const row=root.querySelector(`#circleChatFlow > .chat-message[data-message-id="${CSS.escape(String(id))}"]`);
      if(!row){toast(t('The original message is not currently loaded.','الرسالة الأصلية غير محملة حاليًا.'));return}
      root.querySelectorAll('#circleChatFlow > .chat-message.reply-jump-highlight').forEach(node=>node.classList.remove('reply-jump-highlight'));
      row.classList.add('reply-jump-highlight');
      row.scrollIntoView({behavior:'smooth',block:'center'});
      setTimeout(()=>row.classList.remove('reply-jump-highlight'),1800);
    };
    el.onclick=jump;
    el.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){jump(event)}};
  });
  const circleChat=root.querySelector('#circleChatForm');if(circleChat){bindChatSendFocus(circleChat);circleChat.onsubmit=async e=>{e.preventDefault();if(circleChat.dataset.sending==='1')return;const input=$('#circleChatInput'),button=circleChat.querySelector('[data-chat-send]'),circleId=state.activeCircleId,body=input.value.trim();if(!body)return;circleChat.dataset.sending='1';button.disabled=true;if(activeAnonymousCircle()){const {data:anonymousMessage,error:anonymousError}=await sb.rpc('neis_anonymous_chat_send',{p_body:body,p_reply_to_id:state.anonymousChatReplyTo?Number(state.anonymousChatReplyTo):null});if(anonymousError||!anonymousMessage){toast(anonymousError?safeError(anonymousError,'send this anonymous message'):t('The message could not be confirmed.','تعذر تأكيد إرسال الرسالة.'));circleChat.dataset.sending='';button.disabled=false;keepChatComposerFocused(input);return}state.anonymousChatReplyTo=null;document.querySelector('.anonymous-reply-preview')?.remove();input.value='';state.anonymousChatMessages=[...(state.anonymousChatMessages||[]),anonymousMessage].filter((message,index,list)=>list.findIndex(row=>String(row.id)===String(message.id))===index);circleChat.dataset.sending='';button.disabled=false;patchAnonymousChatFlow(true);keepChatComposerFocused(input);return}setCircleDraft(circleId,input.value);const replyTo=activeCircleReply();const {data,error}=await sb.from('circle_messages').insert({circle_id:circleId,sender_id:authUser.id,body,reply_to_id:replyTo?.id||null}).select(chatFields.circleMessage).single();if(error){toast(safeError(error,'send this message'));circleChat.dataset.sending='';button.disabled=false;keepChatComposerFocused(input);return}setCircleDraft(circleId,'');input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));clearCircleReplyTarget();if(data){data.profile=profileData(authUser.id);if(!state.circleMessages.some(m=>same(m.id,data.id)))state.circleMessages.push(data);const flow=$('#circleChatFlow');if(flow){const previous=state.circleMessages.filter(m=>same(m.circle_id,circleId)&&!m.deleted_at&&!same(m.id,data.id)).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at)).at(-1);flow.insertAdjacentHTML('beforeend',circleMessageBubble(data,previous));flow.scrollTop=flow.scrollHeight;bindV6(flow)}}circleChat.dataset.sending='';button.disabled=false;keepChatComposerFocused(input);scrollActiveCircleChatToBottom()};}
  // Gallery binds only when its controls are inside the rendered scope.
  const hasGalleryControls=root===document||root.querySelector?.(
    '[data-gallery-category], [data-action="new-gallery"], [data-gallery-uploader-filter], [data-gallery-sort]'
  );
  if(hasGalleryControls)window.NEISGalleryPinterest?.bindControls?.(root);
}

function fitMobileConversationList(){
  if(!window.matchMedia('(max-width:760px)').matches)return;
  const messages=document.querySelector('.messages:not(.mobile-thread-open)');
  if(!messages)return;
  const nav=document.querySelector('.bottom-nav');
  const viewportBottom=window.visualViewport?window.visualViewport.height:window.innerHeight;
  const rect=messages.getBoundingClientRect();
  const navTop=nav?.getBoundingClientRect?.().top;
  const bottom=Number.isFinite(navTop)&&navTop>0?Math.min(navTop,viewportBottom):viewportBottom;
  const available=Math.floor(bottom-rect.top-8);
  if(available>180)messages.style.height=available+'px';
}

function updateBadges(){
  const msg=unreadMessages(),not=state.notifications.filter(n=>!n.read_at).length;
  $$('[data-nav="messages"]').forEach(button=>{
    let badge=button.querySelector('.count-badge')||button.querySelector('i');
    if(!badge&&msg){
      badge=document.createElement('i');
      button.append(badge);
    }
    if(badge){
      badge.className='count-badge';
      badge.setAttribute('aria-hidden','true');
      badge.textContent=msg>99?'99+':String(msg||'');
      badge.classList.toggle('hidden',!msg);
    }
    button.setAttribute('aria-label',msg?(t('Messages','الرسائل')+' ('+msg+' '+t('unread','غير مقروء')+')'):t('Messages','الرسائل'));
  });
  const bell=$('[data-action="notifications"]');
  if(bell){
    let badge=bell.querySelector('.count-badge');
    if(not&&!badge){
      badge=document.createElement('i');
      badge.className='count-badge';
      badge.setAttribute('aria-hidden','true');
      bell.append(badge);
    }
    if(badge){
      badge.textContent=not>99?'99+':String(not||'');
      badge.classList.toggle('hidden',!not);
    }
    bell.setAttribute('aria-label',not?(t('Notifications','الإشعارات')+' ('+not+' '+t('unread','غير مقروء')+')'):t('Notifications','الإشعارات'));
  }
  notificationRuntime?.updateTabBadge?.();
}

const searchForm=$('#globalSearchForm'),searchInput6=$('#globalSearch');
const globalSearchClear=$('[data-global-search-clear]');
const syncSearchChrome=()=>{const hasQuery=!!searchInput6?.value.trim();globalSearchClear?.classList.toggle('hidden',!hasQuery);searchInput6?.setAttribute('aria-expanded',String(hasQuery&&!$('#searchSuggestions')?.classList.contains('hidden')))};
if(searchForm)searchForm.onsubmit=e=>{e.preventDefault();const q=searchInput6.value.trim();if(q.length<2){toast(t('Type at least two characters.','اكتب حرفين على الأقل.'));return}state.query=q;routeTo(`search?q=${encodeURIComponent(q)}`)};
if(searchInput6){searchInput6.addEventListener('input',()=>{state.query=searchInput6.value;searchIndex=-1;syncSearchChrome();clearTimeout(searchTimer);searchTimer=setTimeout(()=>performSearch(searchInput6.value,false),260)});searchInput6.addEventListener('keydown',e=>{const items=$$('#searchSuggestions .suggest-item');if(e.key==='ArrowDown'){e.preventDefault();searchIndex=Math.min(items.length-1,searchIndex+1);renderSuggestions()}else if(e.key==='ArrowUp'){e.preventDefault();searchIndex=Math.max(0,searchIndex-1);renderSuggestions()}else if(e.key==='Enter'&&searchIndex>=0&&items[searchIndex]){e.preventDefault();items[searchIndex].click()}else if(e.key==='Escape'){$('#searchSuggestions').classList.add('hidden');syncSearchChrome()}})}
if(globalSearchClear)globalSearchClear.onclick=()=>{clearTimeout(searchTimer);searchRequestId++;searchInput6.value='';state.query='';state.searchResults=[];state.searchLoading=false;state.dataErrors.search=null;$('#searchSuggestions')?.classList.add('hidden');syncSearchChrome();searchInput6.focus();if(state.view==='search')routeTo('discover')};
syncSearchChrome();
window.addEventListener('resize',fitMobileConversationList,{passive:true});window.visualViewport?.addEventListener('resize',fitMobileConversationList,{passive:true});
window.addEventListener('hashchange',applyRoute);
document.addEventListener('click',e=>{if(!e.target.closest('#globalSearchForm')){$('#searchSuggestions')?.classList.add('hidden');syncSearchChrome()}});

window.NEISChatActionBridge={
  getMessageMeta(scope,id){
    const key=String(id||'');
    if(scope==='circle'){
      const message=state.circleMessages.find(item=>same(item.id,key));
      if(!message)return {canDelete:false,canEdit:false,canPin:false,isPinned:false};
      return {
        canDelete:!message.deleted_at&&(same(message.sender_id,authUser?.id)||canModerateCircle(message.circle_id)),
        canEdit:!message.deleted_at&&same(message.sender_id,authUser?.id)&&!String(message.body||'').startsWith('[[NEIS_CIRCLE_VOICE_V1]]'),
        canPin:!message.deleted_at&&canPinCircleMessage(message.circle_id),
        isPinned:circleMessagePinActive(message),
        isVoice:String(message.body||'').startsWith('[[NEIS_CIRCLE_VOICE_V1]]')
      };
    }
    const message=state.liveMessages.find(item=>same(item.id,key));
    if(!message)return {canDelete:false,canEdit:false};
    return {
      canDelete:same(message.sender_id,authUser?.id)||state.isAdmin,
      canEdit:!message.deleted_at&&same(message.sender_id,authUser?.id)
    };
  },
  rowCanDelete(row){
    return row?.dataset?.messageDeletable==='1'||row?.classList?.contains('mine')||false;
  },
  deleteMessage(scope,id){
    if(scope==='circle')return deleteCircleMessage(id);
    return deleteDirectMessage(id);
  },
  editMessage(scope,id){
    const key=String(id||'').trim();
    const isCircle=scope==='circle';
    const message=(isCircle?state.circleMessages:state.liveMessages).find(item=>same(item.id,key));
    if(!message||message.deleted_at||!same(message.sender_id,authUser?.id)){
      toast(t('You can only edit your own messages.','يمكنك تعديل رسائلك فقط.'));
      return;
    }
    openModal(`<div class="modal-head"><div><h2>${t('Edit message','تعديل الرسالة')}</h2></div><button class="close" data-close>×</button></div><form id="editChatMessageForm"><label class="field">${t('Message','الرسالة')}<textarea id="editChatMessageBody" rows="5" maxlength="4000" required dir="auto">${esc(message.body||'')}</textarea></label><div class="modal-actions"><button type="button" class="secondary" data-close>${t('Cancel','إلغاء')}</button><button class="primary" id="saveChatMessageEdit">${t('Save','حفظ')}</button></div></form>`);
    const input=$('#editChatMessageBody');
    input?.focus();
    input?.setSelectionRange?.(input.value.length,input.value.length);
    $('#editChatMessageForm').onsubmit=async event=>{
      event.preventDefault();
      const body=input.value.trim(),button=$('#saveChatMessageEdit');
      if(!body)return;
      if(body===String(message.body||'').trim()){closeModal();return}
      button.disabled=true;
      const editedAt=new Date().toISOString();
      const result=isCircle
        ?await sb.rpc('neis_circle_edit_message',{p_message_id:Number(key),p_body:body})
        :await sb.from('messages').update({body,edited_at:editedAt}).eq('id',key).eq('sender_id',authUser.id).select('id,body,edited_at');
      const {data,error}=result;
      if(error||!(isCircle?data:data?.length)){
        toast(error?safeError(error,'edit this message'):t('This message could not be updated.','تعذر تعديل الرسالة.'));
        button.disabled=false;
        return;
      }
      message.body=body;
      message.edited_at=(isCircle?data.edited_at:data?.[0]?.edited_at)||editedAt;
      closeModal();
      render();
      toast(t('Message updated.','تم تعديل الرسالة.'));
    };
  },
  reactMessage(scope,id){
    openMessageReactionPicker(scope,String(id||''));
  },
  pinMessage(scope,id){
    if(scope==='circle')return pinCircleMessage(id);
  },
  unpinMessage(scope,id){
    if(scope==='circle')return unpinCircleMessage(id);
  }
};
setTimeout(async()=>{if(authUser){await loadLiveData();if(!location.hash)history.replaceState(null,'','#/home');applyRoute()}},250);
})();


/* v131 — scope-safe message actions for mobile + desktop */
(function installMessageActionsV131(){
  if(window.__neisMessageActionsV131)return;
  window.__neisMessageActionsV131=true;

  const mobile=()=>window.matchMedia('(max-width:760px)').matches;
  const tr=(en,ar)=>((typeof state!=='undefined'&&state?.lang==='ar')?ar:en);
  let timer=null,target=null,armed=null,startX=0,startY=0;

  const clearTimer=()=>{
    if(timer){clearTimeout(timer);timer=null}
    target=null;
  };

  const resolve=eventTarget=>{
    // A long press on the empty area of a message card must NOT open
    // an HTML modal dialog or capture interaction with the rest of the app.
    const bubble=eventTarget?.closest?.('#chatFlow > .chat-message .bubble, #circleChatFlow > .chat-message .bubble, #anonymousChatFlow > .chat-message .bubble');
    const row=bubble?.closest?.('.chat-message');
    return row&&bubble?{row,bubble}:null;
  };

  const ensureDialog=()=>{
    let dialog=document.querySelector('#neisMessageActionsDialog');
    if(dialog)return dialog;
    dialog=document.createElement('dialog');
    dialog.id='neisMessageActionsDialog';
    dialog.className='neis-message-actions-dialog';
    document.body.appendChild(dialog);
    dialog.addEventListener('click',event=>{
      if(event.target===dialog){try{dialog.close()}catch(_){}}
    });
    // Native modal dialogs block every tap and scroll in the document.
    // Ensure they cannot survive navigation away from the message context.
    window.addEventListener('hashchange',()=>{if(dialog.open)dialog.close()},{passive:true});
    window.addEventListener('pageshow',()=>{if(dialog.open)dialog.close()},{passive:true});
    return dialog;
  };

  const openActions=(row,bubble)=>{
    const messageId=String(row?.dataset?.messageId||'').trim();
    if(!messageId)return;

    const isAnonymous=!!row.closest('#anonymousChatFlow');
    const isCircle=!!row.closest('#circleChatFlow');
    const scope=isAnonymous?'anonymous':isCircle?'circle':'dm';
    const actionBridge=isAnonymous?window.NEISAnonymousChatActionBridge:window.NEISChatActionBridge;
    const meta=actionBridge?.getMessageMeta?.(scope,messageId);
    const canDelete=meta?.canDelete===true||(!isAnonymous&&(row.dataset?.messageDeletable==='1'||row.classList?.contains('mine')));
    const canEdit=meta?.canEdit===true;
    const canPin=(isCircle||isAnonymous)&&meta?.canPin===true;
    const isPinned=(isCircle||isAnonymous)&&meta?.isPinned===true;
    const isVoice=meta?.isVoice===true;
    const text=bubble?.querySelector?.('.message-text')?.textContent||'';

    const dialog=ensureDialog();
    dialog.innerHTML=`
      <div class="neis-message-dialog-card">
        <div class="neis-message-dialog-head">
          <b>${tr('Message actions','خيارات الرسالة')}</b>
          <button type="button" data-message-dialog-close aria-label="${tr('Close','إغلاق')}">×</button>
        </div>
        <button type="button" class="neis-message-dialog-action" data-message-dialog-reply>
          <span>${tr('Reply','رد')}</span><b>↩</b>
        </button>
        <button type="button" class="neis-message-dialog-action" data-message-dialog-react>
          <span>${tr('React','تفاعل')}</span><b>☺</b>
        </button>
        ${canEdit?`<button type="button" class="neis-message-dialog-action" data-message-dialog-edit><span>${tr('Edit','تعديل')}</span><b>✎</b></button>`:''}
        ${canPin?`<button type="button" class="neis-message-dialog-action" data-message-dialog-pin><span>${isPinned?tr('Unpin message','إلغاء تثبيت الرسالة'):tr('Pin message','تثبيت الرسالة')}</span><b>📌</b></button>`:''}
        ${!isVoice?`<button type="button" class="neis-message-dialog-action" data-message-dialog-copy>
          <span>${tr('Copy message','نسخ الرسالة')}</span><b>⧉</b>
        </button>`:''}
        ${canDelete?`<button type="button" class="neis-message-dialog-action danger" data-message-dialog-delete><span>${tr('Delete message','حذف الرسالة')}</span><b>⌫</b></button>`:''}
      </div>
    `;

    const close=()=>{try{dialog.close()}catch(_){dialog.removeAttribute('open')}};

    dialog.querySelector('[data-message-dialog-close]')?.addEventListener('click',event=>{
      event.preventDefault();event.stopPropagation();close();
    });

    dialog.querySelector('[data-message-dialog-reply]')?.addEventListener('click',event=>{
      event.preventDefault();event.stopPropagation();close();
      setTimeout(()=>{
        if(isAnonymous)actionBridge?.replyMessage?.(scope,messageId);
        else if(isCircle)window.startCircleReply?.(messageId);
        else window.startDmReply?.(messageId);
      },0);
    });

    dialog.querySelector('[data-message-dialog-react]')?.addEventListener('click',event=>{
      event.preventDefault();event.stopPropagation();close();
      setTimeout(()=>actionBridge?.reactMessage?.(scope,messageId),0);
    });

    dialog.querySelector('[data-message-dialog-edit]')?.addEventListener('click',event=>{
      event.preventDefault();event.stopPropagation();close();
      setTimeout(()=>actionBridge?.editMessage?.(scope,messageId),0);
    });

    dialog.querySelector('[data-message-dialog-pin]')?.addEventListener('click',event=>{
      event.preventDefault();event.stopPropagation();close();
      setTimeout(()=>isPinned?actionBridge?.unpinMessage?.(scope,messageId):actionBridge?.pinMessage?.(scope,messageId),0);
    });

    dialog.querySelector('[data-message-dialog-copy]')?.addEventListener('click',async event=>{
      event.preventDefault();event.stopPropagation();
      try{
        await navigator.clipboard.writeText(text);
        if(typeof toast==='function')toast(tr('Message copied.','تم نسخ الرسالة.'));
        close();
      }catch(_){
        if(typeof toast==='function')toast(tr('Could not copy this message.','تعذر نسخ الرسالة.'));
      }
    });

    dialog.querySelector('[data-message-dialog-delete]')?.addEventListener('click',event=>{
      event.preventDefault();event.stopPropagation();close();
      actionBridge?.deleteMessage?.(scope,messageId);
    });

    try{
      if(dialog.open)dialog.close();
      dialog.showModal();
    }catch(error){
      console.error('[NEIS message actions]',error);
      dialog.setAttribute('open','');
    }
  };

  window.NEISMessageActions={
    openByRow(row){
      const bubble=row?.querySelector?.('.bubble');
      if(row&&bubble)openActions(row,bubble);
    }
  };

  // Both desktop and mobile: three-dot trigger opens the same action dialog.
  document.addEventListener('click',event=>{
    const trigger=event.target?.closest?.('[data-message-actions-trigger]');
    if(!trigger)return;
    event.preventDefault();
    event.stopPropagation();
    const row=trigger.closest('.chat-message');
    if(row)window.NEISMessageActions.openByRow(row);
  },true);

  // Mobile long press remains as an optional shortcut.
  document.addEventListener('touchstart',event=>{
    if(!mobile())return;
    const current=resolve(event.target);
    if(!current)return;
    const touch=event.touches?.[0];
    if(!touch)return;
    clearTimer();armed=null;target=current;
    startX=touch.clientX;startY=touch.clientY;
    timer=setTimeout(()=>{
      if(!target)return;
      armed=target;timer=null;
      try{window.getSelection()?.removeAllRanges()}catch(_){}
      if(navigator.vibrate)navigator.vibrate(24);
    },480);
  },{capture:true,passive:true});

  document.addEventListener('touchmove',event=>{
    if(!timer&&!armed)return;
    const touch=event.touches?.[0];
    if(!touch){clearTimer();armed=null;return}
    if(Math.abs(touch.clientX-startX)>38||Math.abs(touch.clientY-startY)>38){
      clearTimer();armed=null;
    }
  },{capture:true,passive:true});

  document.addEventListener('touchend',event=>{
    const selected=armed;
    clearTimer();armed=null;
    if(!selected)return;
    event.preventDefault();event.stopPropagation();
    setTimeout(()=>openActions(selected.row,selected.bubble),50);
  },{capture:true,passive:false});

  document.addEventListener('touchcancel',()=>{clearTimer();armed=null},{capture:true,passive:true});

  // Reply cancel stays capture-first so it never focuses the composer.
  document.addEventListener('pointerdown',event=>{
    const dm=event.target?.closest?.('[data-cancel-dm-reply]');
    const circle=event.target?.closest?.('[data-cancel-circle-reply]');
    if(!dm&&!circle)return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation?.();
    if(dm)window.cancelDmReply?.();
    if(circle)window.cancelCircleReply?.();
  },true);
})();

/* v83 — expose DM delete action for mobile action sheets */
window.neisDeleteDirectMessage=id=>{try{return typeof deleteDirectMessage==='function'?deleteDirectMessage(id):window.deleteDirectMessage?.(id)}catch(_){return window.deleteDirectMessage?.(id)}};

/* v86 — robust delegated cancel for dynamic DM reply previews */
if(!window.__neisDmReplyCancelDelegated){
  window.__neisDmReplyCancelDelegated=true;
  document.addEventListener('click',event=>{
    const cancel=event.target?.closest?.('[data-cancel-dm-reply]');
    if(!cancel)return;
    event.preventDefault();
    event.stopPropagation();
    clearDmReplyTarget();
  },true);
}

/* v125 — cancel reply without reopening the mobile keyboard */
if(!window.__neisCircleReplyCancelDelegated){
  window.__neisCircleReplyCancelDelegated=true;
  document.addEventListener('click',event=>{
    const cancel=event.target?.closest?.('[data-cancel-circle-reply]');
    if(!cancel)return;
    event.preventDefault();
    event.stopPropagation();
    clearCircleReplyTarget();
  },true);
}

/* v95 — keep the DM composer focused while realtime messages arrive. */
if(!window.__neisDmKeyboardFocusGuardV95){
  window.__neisDmKeyboardFocusGuardV95=true;
  document.addEventListener('focusin',event=>{
    if(event.target?.id==='liveChatInput'){
      window.__neisDmComposerFocused=true;
    }
  });
  document.addEventListener('focusout',event=>{
    if(event.target?.id==='liveChatInput'){
      setTimeout(()=>{
        const input=document.querySelector('#liveChatInput');
        if(document.activeElement!==input)window.__neisDmComposerFocused=false;
      },0);
    }
  });
}

/* v101 — execute message deletion directly from the action sheet tap */
window.neisDeleteMessageNow=async(scope,id,button)=>{
  const messageId=String(id||'').trim();
  if(!messageId)return;
  const btn=button||null;
  const original=btn?.innerHTML||'';
  if(btn){btn.disabled=true;btn.innerHTML='<span>'+t('Deleting…','جارٍ الحذف…')+'</span><b>…</b>'}
  try{
    if(scope==='circle'){
      const target=state.circleMessages.find(m=>same(m.id,messageId));
      if(!target){toast(t('This message could not be identified.','تعذر تحديد هذه الرسالة.'));if(btn){btn.disabled=false;btn.innerHTML=original;btn.dataset.deleteBusy='0'}return}
      const {data,error}=await sb.rpc('neis_circle_delete_message',{p_message_id:Number(messageId)});
      if(error||!data){toast(error?safeError(error,'delete this message'):t('This message could not be deleted.','تعذر حذف هذه الرسالة.'));if(btn){btn.disabled=false;btn.innerHTML=original;btn.dataset.deleteBusy='0'}return}
      if(String(target.body||'').startsWith('[[NEIS_CIRCLE_VOICE_V1]]'))await window.NEISCircleVoiceMessages?.removeAttachment?.(target.body);
      const local=state.circleMessages.find(m=>same(m.id,messageId));
      if(local){Object.assign(local,data)}
      closeModal();
      if(state.view==='circle-detail'&&state.circleTab==='chat'){
        const flow=document.querySelector('#circleChatFlow');
        const msgs=state.circleMessages.filter(m=>same(m.circle_id,state.activeCircleId));
        if(flow){flow.innerHTML=msgs.length?msgs.map((m,i)=>circleMessageBubble(m,msgs[i-1])).join(''):emptyState(t('No messages yet','لا توجد رسائل بعد'),t('Send the first message.','أرسل أول رسالة.'));bindV6(flow)}
      }
      toast(t('Message deleted.','تم حذف الرسالة.'));
      return;
    }
    const {data,error}=await sb.rpc('delete_direct_message',{message_id_input:messageId});
    if(error||!data){toast(error?safeError(error,'delete this message'):t('This message could not be deleted.','تعذر حذف هذه الرسالة.'));if(btn){btn.disabled=false;btn.innerHTML=original;btn.dataset.deleteBusy='0'}return}
    state.liveMessages=state.liveMessages.filter(item=>!same(item.id,messageId));
    closeModal();
    if(state.view==='messages'&&state.activeConversationId){
      const flow=document.querySelector('#chatFlow');
      const msgs=state.liveMessages.filter(m=>same(m.conversation_id,state.activeConversationId)&&!m.deleted_at);
      if(flow){flow.innerHTML=msgs.length?msgs.map((m,i)=>messageBubble(m,msgs[i-1])).join(''):emptyState(t('No messages yet','لا توجد رسائل بعد'),t('Send the first message.','أرسل أول رسالة.'));bindV6(flow)}
    }
    toast(t('Message permanently deleted.','تم حذف الرسالة نهائيًا.'));
  }catch(error){
    console.error('[NEIS direct delete v101]',error);
    toast(t('Could not delete this message.','تعذر حذف هذه الرسالة.'));
    if(btn){btn.disabled=false;btn.innerHTML=original;btn.dataset.deleteBusy='0'}
  }
};

/* v102 — inline delete bridge for Android WebView action-sheet taps */
window.neisDeleteFromActionElement=(element,event)=>{
  try{
    event?.preventDefault?.();
    event?.stopPropagation?.();
    if(!element||element.dataset.deleteBusy==='1')return false;
    element.dataset.deleteBusy='1';
    const id=element.dataset.messageActionId||'';
    const scope=element.dataset.messageActionScope||'dm';
    window.neisDeleteMessageNow?.(scope,id,element);
  }catch(error){
    console.error('[NEIS inline delete action]',error);
    try{if(element)element.dataset.deleteBusy='0'}catch(_){}
  }
  return false;
};


/* v176 — unclipped, viewport-aware emoji picker for post discussions. */
(function () {
  'use strict';
  var portalClass = 'neis-discussion-emoji-popover';

  function parts() {
    return {
      toggle: document.getElementById('replyEmojiToggle'),
      popover: document.getElementById('replyEmojiPopover'),
      input: document.getElementById('replyInput')
    };
  }
  function isOpen(popover) {
    return !!popover && popover.classList.contains(portalClass) &&
      !popover.classList.contains('hidden');
  }
  function closeDiscussionEmojiPicker(popover, form) {
    if (!popover) return;
    popover.classList.add('hidden');
    popover.classList.remove(portalClass);
    popover.removeAttribute('style');
    if (form && popover.parentElement !== form) form.appendChild(popover);
  }
  function positionDiscussionEmojiPicker(toggle, popover) {
    if (!toggle || !popover || !isOpen(popover)) return;
    var rect = toggle.getBoundingClientRect();
    var vw = document.documentElement.clientWidth || window.innerWidth;
    var vh = window.innerHeight;
    var width = Math.min(320, Math.max(220, vw - 24));
    var left = document.documentElement.dir === 'rtl' ? rect.right - width : rect.left;
    left = Math.max(12, Math.min(left, vw - width - 12));

    var above = Math.max(0, rect.top - 18);
    var below = Math.max(0, vh - rect.bottom - 18);
    var placeAbove = above >= Math.min(190, below) || above >= below;
    var available = placeAbove ? above : below;
    var maxHeight = Math.max(120, Math.min(360, available));

    popover.style.position = 'fixed';
    popover.style.left = Math.round(left) + 'px';
    popover.style.right = 'auto';
    popover.style.top = '0px';
    popover.style.bottom = 'auto';
    popover.style.width = Math.round(width) + 'px';
    popover.style.maxHeight = Math.round(maxHeight) + 'px';

    var actualHeight = popover.getBoundingClientRect().height;
    var top = placeAbove ? rect.top - actualHeight - 9 : rect.bottom + 9;
    top = Math.max(12, Math.min(top, vh - actualHeight - 12));
    popover.style.top = Math.round(top) + 'px';
  }
  function openDiscussionEmojiPicker(toggle, popover) {
    var form = toggle && toggle.closest('#replyForm');
    if (!toggle || !popover || !form) return;
    document.body.appendChild(popover);
    popover.classList.add(portalClass);
    popover.classList.remove('hidden');
    positionDiscussionEmojiPicker(toggle, popover);
  }

  // Capture only the discussion picker's own controls; the rest of the app is untouched.
  document.addEventListener('click', function (event) {
    var target = event.target;
    if (!target || !target.closest) return;

    var toggle = target.closest('#replyEmojiToggle');
    if (toggle) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      var current = parts();
      if (!current.popover) return;
      if (isOpen(current.popover)) {
        closeDiscussionEmojiPicker(current.popover, toggle.closest('#replyForm'));
      } else {
        openDiscussionEmojiPicker(toggle, current.popover);
      }
      return;
    }

    var choice = target.closest('#replyEmojiPopover [data-comment-emoji-choice]');
    if (!choice) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    var input = parts().input;
    if (!input) return;
    var emoji = choice.getAttribute('data-comment-emoji-choice') || '';
    var start = Number.isInteger(input.selectionStart) ? input.selectionStart : input.value.length;
    var end = Number.isInteger(input.selectionEnd) ? input.selectionEnd : start;
    try {
      input.setRangeText(emoji, start, end, 'end');
    } catch (_) {
      input.value = input.value.slice(0, start) + emoji + input.value.slice(end);
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus({ preventScroll: true });
  }, true);

  document.addEventListener('pointerdown', function (event) {
    var current = parts();
    if (!isOpen(current.popover)) return;
    if (current.popover.contains(event.target) || current.toggle?.contains(event.target)) return;
    closeDiscussionEmojiPicker(current.popover, current.toggle?.closest('#replyForm'));
  }, true);

  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    var current = parts();
    if (isOpen(current.popover)) {
      closeDiscussionEmojiPicker(current.popover, current.toggle?.closest('#replyForm'));
    }
  });

  function repositionDiscussionEmojiPicker() {
    var current = parts();
    if (isOpen(current.popover)) {
      positionDiscussionEmojiPicker(current.toggle, current.popover);
    }
  }
  window.addEventListener('resize', repositionDiscussionEmojiPicker, { passive: true });
  window.addEventListener('scroll', repositionDiscussionEmojiPicker, { passive: true, capture: true });

  // Remove a picker that was portaled if its discussion modal is dismissed.
  var cleanupObserver = new MutationObserver(function () {
    var popover = document.getElementById('replyEmojiPopover');
    if (!popover || !popover.classList.contains(portalClass)) return;
    if (!document.getElementById('replyEmojiToggle') || !document.getElementById('replyForm')) {
      popover.remove();
    }
  });
  cleanupObserver.observe(document.documentElement, { childList: true, subtree: true });
})();
