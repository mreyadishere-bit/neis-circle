/* NEIS Circle — WhatsApp-style voice notes for Circle Chats only. */
(()=>{
'use strict';
if(window.__neisCircleVoiceMessagesV1)return;
window.__neisCircleVoiceMessagesV1=true;

const PREFIX='[[NEIS_CIRCLE_VOICE_V1]]';
const BUCKET='circle-audio';
const MAX_DURATION_MS=5*60*1000;
const MAX_BYTES=7_800_000;
const SIGNED_URL_SECONDS=600;
const FORMATS=[
  {mime:'audio/webm;codecs=opus',base:'audio/webm',ext:'webm'},
  {mime:'audio/webm',base:'audio/webm',ext:'webm'},
  {mime:'audio/mp4',base:'audio/mp4',ext:'m4a'},
  {mime:'audio/ogg;codecs=opus',base:'audio/ogg',ext:'ogg'}
];
let activeRecording=null;
let activePreview=null;
let activePlayback=null;
function protectRefresh(){window.__NEISCircleVoiceBusy=!!(activeRecording||activePreview)}
const playbackByCard=new WeakMap();
const pendingSignedUrls=new WeakMap();
const pendingAudioEntries=new WeakMap();

const isArabic=()=>String(document.documentElement.lang||'').toLowerCase().startsWith('ar');
const tr=(en,ar)=>isArabic()?ar:en;
const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function uuid(){
 if(window.crypto?.randomUUID)return window.crypto.randomUUID();
 return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,ch=>{
  const r=Math.random()*16|0;return (ch==='x'?r:(r&3|8)).toString(16);
 });
}
function formatTime(ms){
 const seconds=Math.max(0,Math.floor((Number(ms)||0)/1000));
 const minutes=Math.floor(seconds/60);
 return String(minutes)+':'+String(seconds%60).padStart(2,'0');
}
function validPath(path){
 return typeof path==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webm|m4a|ogg)$/i.test(path);
}
function isVoiceBody(body){return typeof body==='string'&&body.startsWith(PREFIX)}
function parseBody(body){
 if(!isVoiceBody(body))return null;
 try{
  const value=JSON.parse(decodeURIComponent(body.slice(PREFIX.length)));
  const durationMs=Number(value.durationMs),bytes=Number(value.bytes);
  if(value.version!==1||value.bucket!==BUCKET||!validPath(value.path))return {invalid:true};
  if(!Number.isFinite(durationMs)||durationMs<250||durationMs>MAX_DURATION_MS)return {invalid:true};
  if(!Number.isFinite(bytes)||bytes<1000||bytes>MAX_BYTES)return {invalid:true};
  if(!['audio/webm','audio/mp4','audio/ogg'].includes(value.mimeType))return {invalid:true};
  return {version:1,bucket:BUCKET,path:value.path,durationMs:Math.round(durationMs),bytes,mimeType:value.mimeType};
 }catch(_){return {invalid:true}}
}
function encodeBody(meta){
 if(!meta||!validPath(meta.path)||!['audio/webm','audio/mp4','audio/ogg'].includes(meta.mimeType))throw new Error('Invalid voice-message metadata');
 const durationMs=Math.round(Number(meta.durationMs)),bytes=Math.round(Number(meta.bytes));
 if(!Number.isFinite(durationMs)||durationMs<250||durationMs>MAX_DURATION_MS||!Number.isFinite(bytes)||bytes<1000||bytes>MAX_BYTES)throw new Error('Voice message is outside the allowed limits');
 return PREFIX+encodeURIComponent(JSON.stringify({version:1,bucket:BUCKET,path:meta.path,durationMs,mimeType:meta.mimeType,bytes}));
}
function displayLabel(body){
 if(!isVoiceBody(body))return String(body??'');
 const meta=parseBody(body);
 return meta&&!meta.invalid?tr('Voice message · ','رسالة صوتية · ')+formatTime(meta.durationMs):tr('Voice message','رسالة صوتية');
}
function notify(en,ar){
 const message=tr(en,ar);
 if(typeof window.toast==='function'){window.toast(message);return}
 const toast=document.querySelector('#toast');
 if(toast){toast.textContent=message;toast.classList.add('show');setTimeout(()=>toast.classList.remove('show'),2600)}
}
function buildBars(seed,count= thirtyTwo()){
 let value=0;
 for(let i=0;i<String(seed).length;i++)value=(value*31+String(seed).charCodeAt(i))>>>0;
 const bars=[];
 for(let i=0;i<count;i++){
  value=(value*1664525+1013904223)>>>0;
  const height=5+(value%17);
  bars.push('<i style="--bar-height:'+height+'px"></i>');
 }
 return bars.join('');
}
function thirtyTwo(){return 34}
function renderPlayer(body){
 const meta=parseBody(body);
 if(!meta||meta.invalid)return '<div class="neis-circle-voice-unavailable">'+tr('Voice message unavailable','التسجيل الصوتي غير متاح')+'</div>';
 return '<div class="neis-circle-voice-player" data-neis-circle-voice-player data-voice-path="'+escapeHtml(meta.path)+'" data-voice-duration="'+meta.durationMs+'">'+
  '<div class="neis-circle-voice-player-main">'+
   '<button type="button" class="neis-circle-voice-play" data-circle-voice-play aria-label="'+tr('Play voice message','تشغيل الرسالة الصوتية')+'"><span class="neis-circle-voice-play-icon" aria-hidden="true">▶</span></button>'+
   '<div class="neis-circle-voice-track">'+
    '<div class="neis-circle-voice-wave" data-circle-voice-wave role="slider" tabindex="0" aria-label="'+tr('Seek voice message','تقديم أو إرجاع التسجيل')+'" aria-valuemin="0" aria-valuemax="1000" aria-valuenow="0">'+
     buildBars(meta.path,28)+
     '<span class="neis-circle-voice-progress" data-circle-voice-progress></span>'+
     '<span class="neis-circle-voice-scrubber" data-circle-voice-scrubber></span>'+
    '</div>'+
   '</div>'+
   '<button type="button" class="neis-circle-voice-speed" data-circle-voice-speed data-speed-index="0" aria-label="'+tr('Playback speed','سرعة التشغيل')+'">1×</button>'+
  '</div>'+
  '<div class="neis-circle-voice-footer">'+
   '<time class="neis-circle-voice-time" data-circle-voice-time>'+formatTime(meta.durationMs)+'</time>'+
   '<span class="neis-circle-voice-message-meta" data-circle-voice-message-meta></span>'+
  '</div>'+
 '</div>';
}
function makePanel(form){
 const panel=document.createElement('div');
 panel.className='neis-circle-voice-composer hidden';
 panel.dataset.circleVoicePanel='1';
 panel.setAttribute('aria-live','polite');
 form.insertAdjacentElement('beforebegin',panel);
 return panel;
}
function setMicState(form,listening){
 const button=form?.querySelector('[data-circle-voice-record]');
 if(!button)return;
 button.classList.toggle('is-recording',!!listening);
 button.setAttribute('aria-pressed',String(!!listening));
 button.setAttribute('aria-label',listening?tr('Recording voice message','تسجيل رسالة صوتية'):tr('Record voice message','تسجيل رسالة صوتية'));
}
function mountComposer(){
 const form=document.querySelector('#circleChatForm');
 if(!form)return;
 // The speech-to-text control is mounted first by chat-voice-v1.js.
 // Wait for it so the original microphone can be reused for voice notes,
 // with both controls kept together immediately before Send.
 const dictationWrap=form.querySelector('.neis-voice-controls');
 if(!dictationWrap)return;
 if(form.dataset.circleVoiceBound==='1')return;
 form.dataset.circleVoiceBound='1';
 let button=form.querySelector('[data-circle-voice-record]');
 if(!button){
  button=document.createElement('button');
  button.type='button';
  button.className='neis-circle-voice-trigger';
  button.dataset.circleVoiceRecord='1';
  button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"></rect><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8"></path></svg>';
  form.insertBefore(button,dictationWrap);
 }
 button.classList.add('neis-circle-voice-trigger');
 button.type='button';
 button.setAttribute('aria-label',tr('Record voice message','تسجيل رسالة صوتية'));
 button.title=tr('Record a voice message','سجّل رسالة صوتية');
 const previous=form.previousElementSibling;
 const panel=previous?.matches('.neis-circle-voice-composer[data-circle-voice-panel]')
  ?previous:makePanel(form);
 button.addEventListener('click',()=>{
  if(activeRecording?.form===form){stopRecording(activeRecording);return}
  if(activeRecording)return;
  void startRecording(form,panel);
 });
}
function waveformMarkup(){
 return '<div class="neis-circle-voice-record-wave" aria-hidden="true">'+buildBars('recording-'+Date.now(),28)+'</div>';
}
function renderRecordingPanel(session){
 const panel=session.panel;
 panel.className='neis-circle-voice-composer is-recording';
 panel.innerHTML=
  '<div class="neis-circle-voice-live"><span class="neis-circle-voice-dot"></span><b>'+tr('Recording','جارٍ التسجيل')+'</b><time data-circle-voice-timer>0:00</time></div>'+
  waveformMarkup()+
  '<div class="neis-circle-voice-actions"><button type="button" class="neis-circle-voice-cancel" data-circle-voice-cancel>'+tr('Cancel','إلغاء')+'</button><button type="button" class="neis-circle-voice-stop" data-circle-voice-stop><span aria-hidden="true">■</span>'+tr('Stop','إيقاف')+'</button></div>';
 panel.querySelector('[data-circle-voice-cancel]').onclick=()=>discardRecording(session);
 panel.querySelector('[data-circle-voice-stop]').onclick=()=>stopRecording(session);
}
function renderPreviewPanel(session){
 const panel=session.panel;
 panel.className='neis-circle-voice-composer is-preview';
 panel.innerHTML=
  '<div class="neis-circle-voice-preview-main"><button type="button" class="neis-circle-voice-preview-play" data-circle-preview-play aria-label="'+tr('Play preview','تشغيل المعاينة')+'">▶</button>'+
  '<div class="neis-circle-voice-preview-track"><div class="neis-circle-voice-track-top"><b>'+tr('Preview voice message','معاينة الرسالة الصوتية')+'</b><time data-circle-preview-time>0:00 / '+formatTime(session.durationMs)+'</time></div>'+
  '<div class="neis-circle-voice-wave" data-circle-preview-wave>'+buildBars('preview-'+session.durationMs,34)+'</div>'+
  '<input class="neis-circle-voice-seek" type="range" min="0" max="1000" step="1" value="0" data-circle-preview-seek aria-label="'+tr('Seek preview','تقديم أو إرجاع المعاينة')+'"></div></div>'+
  '<div class="neis-circle-voice-actions"><button type="button" class="neis-circle-voice-cancel" data-circle-voice-discard>'+tr('Discard','حذف التسجيل')+'</button><button type="button" class="neis-circle-voice-redo" data-circle-voice-redo>'+tr('Record again','إعادة التسجيل')+'</button><button type="button" class="neis-circle-voice-send" data-circle-voice-send>'+tr('Send','إرسال')+' <span aria-hidden="true">➤</span></button></div>';
 const audio=new Audio(session.objectUrl);audio.preload='metadata';session.previewAudio=audio;activePreview=session;protectRefresh();
 const play=panel.querySelector('[data-circle-preview-play]');
 const seek=panel.querySelector('[data-circle-preview-seek]');
 const time=panel.querySelector('[data-circle-preview-time]');
 const update=()=>{
  const duration=Number.isFinite(audio.duration)?audio.duration*1000:session.durationMs;
  const now=(audio.currentTime||0)*1000;
  seek.value=String(Math.round(duration?now/duration*1000:0));
  time.textContent=formatTime(now)+' / '+formatTime(session.durationMs);
 };
 audio.addEventListener('timeupdate',update);
 audio.addEventListener('ended',()=>{play.textContent='▶';audio.currentTime=0;update()});
 play.onclick=async()=>{
  if(audio.paused){try{await audio.play();play.textContent='Ⅱ'}catch(_){notify('Could not play the recording preview.','تعذّر تشغيل معاينة التسجيل.')}}else{audio.pause();play.textContent='▶'}
 };
 seek.oninput=()=>{if(Number.isFinite(audio.duration))audio.currentTime=Number(seek.value)/1000*audio.duration};
 panel.querySelector('[data-circle-voice-discard]').onclick=()=>resetComposer(session.form);
 panel.querySelector('[data-circle-voice-redo]').onclick=async()=>{
  resetComposer(session.form);
  await startRecording(session.form,session.panel);
 };
 panel.querySelector('[data-circle-voice-send]').onclick=()=>void sendVoiceMessage(session);
}
function resetSession(session,{keepPanel=false}={}){
 if(!session)return;
 if(session.timer)clearInterval(session.timer);
 if(session.recorder&&session.recorder.state==='recording'){
  try{session.recorder.stop()}catch(_){}
 }
 try{session.stream?.getTracks?.().forEach(track=>track.stop())}catch(_){}
 if(session.previewAudio){session.previewAudio.pause();session.previewAudio.src='';session.previewAudio=null}
 if(session.objectUrl){URL.revokeObjectURL(session.objectUrl);session.objectUrl=''}
 if(activeRecording===session)activeRecording=null;
 if(activePreview===session)activePreview=null;
 protectRefresh();
 if(session.form?.isConnected)setMicState(session.form,false);
 if(!keepPanel&&session.panel?.isConnected){session.panel.className='neis-circle-voice-composer hidden';session.panel.innerHTML=''}
}
function resetComposer(form){
 const session=activePreview?.form===form?activePreview:activeRecording?.form===form?activeRecording:null;
 if(session)resetSession(session);
}
async function startRecording(form,panel){
 if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){
  notify('This browser does not support voice recording.','المتصفح لا يدعم تسجيل الصوت.');
  return;
 }
 const chosen=FORMATS.find(format=>MediaRecorder.isTypeSupported(format.mime));
 if(!chosen){notify('No supported recording format was found.','لم يتم العثور على صيغة تسجيل مدعومة.');return}
 let stream;
 try{
  stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
 }catch(_){
  notify('Allow microphone access in your browser settings.','اسمح باستخدام الميكروفون من إعدادات المتصفح.');
  return;
 }
 if(!form.isConnected||!document.querySelector('#circleChatForm')?.isSameNode(form)||activeRecording){
  stream.getTracks().forEach(track=>track.stop());return;
 }
 let recorder;
 try{recorder=new MediaRecorder(stream,{mimeType:chosen.mime,audioBitsPerSecond:32000})}
 catch(_){stream.getTracks().forEach(track=>track.stop());notify('Could not start the microphone.','تعذّر بدء الميكروفون.');return}
 const session={form,panel,stream,recorder,chunks:[],mime:chosen.base,ext:chosen.ext,startAt:performance.now(),durationMs:0,timer:null,discard:false,objectUrl:'',previewAudio:null};
 activeRecording=session;
 protectRefresh();
 setMicState(form,true);
 renderRecordingPanel(session);
 const updateTimer=()=>{
  session.durationMs=Math.min(MAX_DURATION_MS,Math.max(0,performance.now()-session.startAt));
  const clock=panel.querySelector('[data-circle-voice-timer]');
  if(clock)clock.textContent=formatTime(session.durationMs);
  if(session.durationMs>=MAX_DURATION_MS)stopRecording(session);
 };
 session.timer=setInterval(updateTimer,200);
 recorder.addEventListener('dataavailable',event=>{if(event.data?.size)session.chunks.push(event.data)});
 recorder.addEventListener('error',()=>{session.discard=true;resetSession(session);notify('Audio recording failed. Please try again.','حدث خطأ في تسجيل الصوت. حاول مرة أخرى.')},{once:true});
 recorder.addEventListener('stop',()=>{
  if(session.timer)clearInterval(session.timer);
  session.durationMs=Math.min(MAX_DURATION_MS,Math.max(0,performance.now()-session.startAt));
  try{session.stream.getTracks().forEach(track=>track.stop())}catch(_){}
  if(activeRecording===session)activeRecording=null;
  if(session.discard||!session.form.isConnected){resetSession(session);return}
  const blob=new Blob(session.chunks,{type:recorder.mimeType||chosen.mime});
  session.chunks=[];
  if(blob.size<1200||session.durationMs<400){
   resetSession(session);
   notify('The recording was too short. Try again.','التسجيل قصير جدًا. حاول مرة أخرى.');
   return;
  }
  if(blob.size>MAX_BYTES){
   resetSession(session);
   notify('The recording is too large. Try a shorter clip.','حجم التسجيل كبير جدًا. جرّب تسجيلًا أقصر.');
   return;
  }
  session.blob=blob;
  session.mime=(blob.type||chosen.base).split(';')[0];
  if(!['audio/webm','audio/mp4','audio/ogg'].includes(session.mime))session.mime=chosen.base;
  session.objectUrl=URL.createObjectURL(blob);
  renderPreviewPanel(session);
 });
 try{recorder.start(1000)}catch(_){session.discard=true;resetSession(session);notify('Could not start recording.','تعذّر بدء التسجيل.');return}
}
function stopRecording(session){
 if(!session||session.recorder?.state!=='recording')return;
 session.durationMs=Math.min(MAX_DURATION_MS,Math.max(0,performance.now()-session.startAt));
 try{session.recorder.stop()}catch(_){}
}
function discardRecording(session){
 if(!session)return;
 session.discard=true;
 resetSession(session);
}
async function sendVoiceMessage(session){
 if(!session?.blob||session.sending)return;
 const bridge=window.NEISCircleVoiceChatBridge;
 if(!bridge?.sendVoiceMessage){notify('Circle chat is not ready. Try again.','دردشة الـCircle غير جاهزة. حاول مرة أخرى.');return}
 session.sending=true;
 const button=session.panel.querySelector('[data-circle-voice-send]');
 if(button){button.disabled=true;button.textContent=tr('Sending…','جارٍ الإرسال…')}
 try{
  await bridge.sendVoiceMessage({blob:session.blob,durationMs:session.durationMs,mimeType:session.mime});
  resetSession(session);
  notify('Voice message sent.','تم إرسال الرسالة الصوتية.');
 }catch(error){
  console.warn('[NEIS Circle voice message]',String(error?.message||error).slice(0,140));
  session.sending=false;
  if(button){button.disabled=false;button.innerHTML=tr('Send','إرسال')+' <span aria-hidden="true">➤</span>'}
  notify('Could not send this voice message. Check your connection and try again.','تعذّر إرسال الرسالة الصوتية. تحقق من الاتصال وحاول مرة أخرى.');
 }
}

function updatePlayer(card){
 const entry=playbackByCard.get(card);
 if(!entry)return;
 const audio=entry.audio;
 const storedDuration=Number(card.dataset.voiceDuration||0)/1000;
 const duration=Number.isFinite(audio.duration)&&audio.duration>0?audio.duration:storedDuration;
 const current=audio.ended?duration:Math.max(0,audio.currentTime||0);
 const fraction=duration>0?Math.min(1,current/duration):0;
 const wave=card.querySelector('[data-circle-voice-wave]');
 const progress=card.querySelector('[data-circle-voice-progress]');
 const scrubber=card.querySelector('[data-circle-voice-scrubber]');
 const time=card.querySelector('[data-circle-voice-time]');
 if(wave)wave.setAttribute('aria-valuenow',String(Math.round(fraction*1000)));
 if(progress)progress.style.width=(fraction*100)+'%';
 if(scrubber)scrubber.style.left=(fraction*100)+'%';
 if(wave){
  const bars=wave.querySelectorAll('i');
  bars.forEach((bar,index)=>bar.classList.toggle('is-played',index<Math.round(fraction*bars.length)));
 }
 if(time)time.textContent=formatTime(audio.ended?Number(card.dataset.voiceDuration):current*1000);
}
function stopPlayback(card){
 const entry=card&&playbackByCard.get(card);
 if(!entry)return;
 try{entry.audio.pause()}catch(_){}
 if(card.isConnected){
  const play=card.querySelector('[data-circle-voice-play]');if(play){play.innerHTML='<span class="neis-circle-voice-play-icon" aria-hidden="true">▶</span>';play.setAttribute('aria-label',tr('Play voice message','تشغيل الرسالة الصوتية'))}
 }
 if(activePlayback===entry)activePlayback=null;
}
async function signedUrlFor(card){
 const existing=pendingSignedUrls.get(card);
 if(existing)return existing;
 const path=card.dataset.voicePath;
 const bridge=window.NEISCircleVoiceChatBridge;
 if(!validPath(path)||!bridge?.createPlaybackUrl)throw new Error('Voice storage is unavailable');
 const promise=bridge.createPlaybackUrl(path);
 pendingSignedUrls.set(card,promise);
 try{
  const url=await promise;
  pendingSignedUrls.set(card,Promise.resolve(url));
  return url;
 }catch(error){pendingSignedUrls.delete(card);throw error}
}
async function preparePlayback(card){
 const current=playbackByCard.get(card);
 if(current)return current;
 const pending=pendingAudioEntries.get(card);
 if(pending)return pending;
 const promise=(async()=>{
  const url=await signedUrlFor(card);
  const audio=new Audio(url);
  audio.preload='metadata';
  const entry={card,audio};
  playbackByCard.set(card,entry);
  audio.addEventListener('timeupdate',()=>updatePlayer(card));
  audio.addEventListener('loadedmetadata',()=>{
   const pendingSeek=card.dataset.voicePendingSeek;
   if(pendingSeek!==undefined){
    delete card.dataset.voicePendingSeek;
    const fraction=Math.max(0,Math.min(1,Number(pendingSeek)||0));
    if(Number.isFinite(audio.duration)&&audio.duration>0)audio.currentTime=fraction*audio.duration;
   }
   updatePlayer(card);
  });
  audio.addEventListener('ended',()=>{audio.currentTime=0;updatePlayer(card);stopPlayback(card)});
  audio.addEventListener('error',()=>{
   playbackByCard.delete(card);pendingSignedUrls.delete(card);pendingAudioEntries.delete(card);stopPlayback(card);
  });
  return entry;
 })();
 pendingAudioEntries.set(card,promise);
 try{return await promise}
 finally{pendingAudioEntries.delete(card)}
}
function bindPlayer(card){
 if(card.dataset.voicePlayerBound==='1')return;
 card.dataset.voicePlayerBound='1';
 const path=card.dataset.voicePath;
 if(!validPath(path)){card.classList.add('is-unavailable');return}
 const wave=card.querySelector('[data-circle-voice-wave]');
 const applySeek=(fraction,entry)=>{
  const value=Math.max(0,Math.min(1,fraction));
  wave.setAttribute('aria-valuenow',String(Math.round(value*1000)));
  const progress=card.querySelector('[data-circle-voice-progress]');
  const scrubber=card.querySelector('[data-circle-voice-scrubber]');
  if(progress)progress.style.width=(value*100)+'%';
  if(scrubber)scrubber.style.left=(value*100)+'%';
  const bars=wave.querySelectorAll('i');
  bars.forEach((bar,index)=>bar.classList.toggle('is-played',index<Math.round(value*bars.length)));
  if(entry){
   const audio=entry.audio;
   if(Number.isFinite(audio.duration)&&audio.duration>0)audio.currentTime=value*audio.duration;
   else card.dataset.voicePendingSeek=String(value);
  }else{
   card.dataset.voicePendingSeek=String(value);
   void preparePlayback(card).then(ready=>applySeek(value,ready)).catch(()=>{
    delete card.dataset.voicePendingSeek;
    notify('Could not load this voice message. Try again.','تعذّر تحميل الرسالة الصوتية. حاول مرة أخرى.');
   });
  }
 };
 if(wave){
  wave.addEventListener('pointerdown',event=>{
   event.preventDefault();event.stopPropagation();
   const rect=wave.getBoundingClientRect();
   if(rect.width)applySeek((event.clientX-rect.left)/rect.width,playbackByCard.get(card));
   try{wave.setPointerCapture(event.pointerId)}catch(_){}
  });
  wave.addEventListener('pointermove',event=>{
   if(event.buttons!==1||!wave.hasPointerCapture?.(event.pointerId))return;
   const rect=wave.getBoundingClientRect();
   if(rect.width)applySeek((event.clientX-rect.left)/rect.width,playbackByCard.get(card));
  });
  wave.addEventListener('keydown',event=>{
   const current=Number(wave.getAttribute('aria-valuenow')||0)/1000;
   let next=current;
   if(event.key==='ArrowRight'||event.key==='ArrowUp')next=Math.min(1,current+.03);
   else if(event.key==='ArrowLeft'||event.key==='ArrowDown')next=Math.max(0,current-.03);
   else if(event.key==='Home')next=0;
   else if(event.key==='End')next=1;
   else return;
   event.preventDefault();
   applySeek(next,playbackByCard.get(card));
  });
 }
 const speed=card.querySelector('[data-circle-voice-speed]');
 if(speed)speed.addEventListener('click',event=>{
  event.preventDefault();event.stopPropagation();
  const entry=playbackByCard.get(card);
  const speeds=[1,1.5,2],index=(Number(speed.dataset.speedIndex||0)+1)%speeds.length;
  speed.dataset.speedIndex=String(index);speed.textContent=String(speeds[index])+'×';
  if(entry)entry.audio.playbackRate=speeds[index];
 });
 const play=card.querySelector('[data-circle-voice-play]');
 if(play)play.addEventListener('click',async event=>{
  event.preventDefault();event.stopPropagation();
  let entry=playbackByCard.get(card);
  if(entry&&!entry.audio.paused){stopPlayback(card);return}
  if(activePlayback&&activePlayback.card!==card)stopPlayback(activePlayback.card);
  play.disabled=true;play.classList.add('is-loading');
  try{
   if(!entry){entry=await preparePlayback(card)}
   const speedIndex=Number(speed?.dataset.speedIndex||0);
   entry.audio.playbackRate=[1,1.5,2][speedIndex]||1;
   await entry.audio.play();
   activePlayback=entry;
   play.innerHTML='<span class="neis-circle-voice-pause-icon" aria-hidden="true">Ⅱ</span>';
   play.setAttribute('aria-label',tr('Pause voice message','إيقاف مؤقت للرسالة الصوتية'));
  }catch(error){
   console.warn('[NEIS Circle voice playback]',String(error?.message||error).slice(0,100));
   notify('Could not play this voice message. Tap again to retry.','تعذّر تشغيل الرسالة الصوتية. اضغط مرة أخرى للمحاولة.');
   if(entry){try{entry.audio.pause()}catch(_){}playbackByCard.delete(card);pendingSignedUrls.delete(card)}
  }finally{play.disabled=false;play.classList.remove('is-loading')}
 });
}
function bindPlayers(root){
 root.querySelectorAll?.('[data-neis-circle-voice-player]').forEach(card=>{
  bindPlayer(card);
  if('IntersectionObserver'in window&&!card.dataset.voicePrefetchBound){
   card.dataset.voicePrefetchBound='1';
   const observer=new IntersectionObserver(entries=>{
    if(entries.some(entry=>entry.isIntersecting)){
     observer.disconnect();
     signedUrlFor(card).catch(()=>{});
    }
   },{rootMargin:'160px'});
   observer.observe(card);
  }
 });
}
function transformBodyLabels(root){
 root.querySelectorAll?.('#circleChatFlow .message-text').forEach(span=>{
  if(!isVoiceBody(span.textContent)||span.dataset.circleVoiceRendered==='1')return;
  const body=span.textContent,meta=parseBody(body);
  span.dataset.circleVoiceRendered='1';
  span.classList.add('neis-circle-voice-sr-label');
  span.textContent=displayLabel(body);
  if(!meta||meta.invalid)return;
  const host=document.createElement('div');host.innerHTML=renderPlayer(body);
  const player=host.firstElementChild;
  if(player){
   span.insertAdjacentElement('afterend',player);
   const bubble=span.closest('.bubble');
   const timestamp=bubble?.querySelector(':scope > time');
   const footer=player.querySelector('[data-circle-voice-message-meta]');
   if(timestamp&&footer)footer.append(timestamp);
  }
 });
 root.querySelectorAll?.('.message-reply-quote > span,[data-circle-reply-preview] [dir="auto"],.circle-pinned-item small').forEach(span=>{
  if(isVoiceBody(span.textContent)&&span.dataset.circleVoiceLabel!=='1'){
   span.dataset.circleVoiceLabel='1';
   span.textContent=displayLabel(span.textContent);
  }
 });
 bindPlayers(root);
}
function pruneDetachedPlayers(){
 if(activePlayback?.card&&!activePlayback.card.isConnected)stopPlayback(activePlayback.card);
}
function scan(){
 mountComposer();
 const form=document.querySelector('#circleChatForm');
 if(activeRecording&&!activeRecording.form.isConnected)discardRecording(activeRecording);
 if(activePreview&&!activePreview.form.isConnected)resetSession(activePreview);
 const root=document.getElementById('view')||document;
 transformBodyLabels(root);
 pruneDetachedPlayers();
}
let scanQueued=false;
function scheduleScan(){
 if(scanQueued)return;
 scanQueued=true;
 requestAnimationFrame(()=>{scanQueued=false;scan()});
}
const observer=new MutationObserver(scheduleScan);
if(document.documentElement)observer.observe(document.documentElement,{childList:true,subtree:true});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',scan,{once:true});else scan();
window.addEventListener('pagehide',()=>{if(activeRecording)discardRecording(activeRecording);if(activePreview)resetSession(activePreview);if(activePlayback)stopPlayback(activePlayback.card);window.__NEISCircleVoiceBusy=false});

window.NEISCircleVoiceMessages={
 version:'1.0',
 prefix:PREFIX,
 isVoiceBody,
 parseBody,
 encodeBody,
 displayLabel,
 renderPlayer,
 removeAttachment:async body=>{
  const meta=parseBody(body);if(!meta||meta.invalid)return false;
  const bridge=window.NEISCircleVoiceChatBridge;
  if(!bridge?.removeAttachment)return false;
  try{await bridge.removeAttachment(meta.path);return true}catch(error){console.warn('[NEIS Circle voice cleanup]',String(error?.message||error).slice(0,100));return false}
 }
};
})();