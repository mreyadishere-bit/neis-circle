/* NEIS Circle — compact inline voice-note composer, Circle Chat only.
 * Preserves the existing message-storage bridge and never transcribes Circle audio.
 */
(()=>{
'use strict';
if(window.__neisCircleVoiceRecorderV5)return;
window.__neisCircleVoiceRecorderV5=true;

const FORMATS=[
 {mime:'audio/webm;codecs=opus',base:'audio/webm'},
 {mime:'audio/webm',base:'audio/webm'},
 {mime:'audio/mp4',base:'audio/mp4'},
 {mime:'audio/ogg;codecs=opus',base:'audio/ogg'}
];
const MAX_DURATION=5*60*1000;
const MAX_BYTES=7_800_000;
let active=null;
const boundForms=new WeakSet();
const isArabic=()=>String(document.documentElement.lang||'').toLowerCase().startsWith('ar');
const tr=(en,ar)=>isArabic()?ar:en;
const timeText=ms=>{
 const n=Math.max(0,Math.floor((Number(ms)||0)/1000));
 return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
};
const bars=(seed,count=32)=>{
 let hash=0;
 for(const ch of String(seed))hash=(hash*31+ch.charCodeAt(0))>>>0;
 return Array.from({length:count},()=>{
  hash=(hash*1664525+1013904223)>>>0;
  return '<i style="--bar-height:'+(4+hash%17)+'px"></i>';
 }).join('');
};
function toast(en,ar){
 const message=tr(en,ar);
 if(typeof window.toast==='function'){window.toast(message);return}
 const el=document.querySelector('#toast');
 if(el){el.textContent=message;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),2600)}
}
function setBusy(value){window.__NEISCircleVoiceBusy=!!value}
function icon(name){
 const paths={
  mic:'<rect x="9" y="2" width="6" height="12" rx="3"></rect><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8"></path>',
  trash:'<path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v7m6-7v7"></path>',
  pause:'<path d="M8 5h3v14H8zM15 5h3v14h-3z" fill="currentColor" stroke="none"></path>',
  play:'<path d="m8 5 11 7-11 7z" fill="currentColor" stroke="none"></path>',
  send:'<path d="m3 11 18-8-7 18-3-7-8-3Z"></path><path d="m11 14 5-5"></path>'
 };
 return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[name]||paths.mic)+'</svg>';
}
function ensurePanel(form){
 let panel=form.querySelector('.neis-circle-voice-composer[data-circle-voice-panel]');
 if(!panel&&form.previousElementSibling?.matches('.neis-circle-voice-composer[data-circle-voice-panel]')){
  panel=form.previousElementSibling;
  form.insertBefore(panel,form.firstChild);
 }
 if(!panel){
  panel=document.createElement('div');
  panel.className='neis-circle-voice-composer hidden';
  panel.dataset.circleVoicePanel='1';
  panel.setAttribute('aria-live','polite');
  form.insertBefore(panel,form.firstChild);
 }
 form.querySelectorAll('.neis-circle-voice-composer[data-circle-voice-panel]').forEach(node=>{
  if(node!==panel)node.remove();
 });
 return panel;
}
function micMarkup(){return icon('mic')}
function bindForm(form){
 if(!form)return;
 const input=form.querySelector('#circleChatInput');
 const send=form.querySelector('[data-chat-send]');
 if(!input||!send)return;

 // Circle Chat has one control only: recording, not speech-to-text.
 form.querySelector('.neis-voice-controls')?.remove();
 form.querySelector('.neis-circle-dictation')?.remove();
 if(form.nextElementSibling?.matches('.neis-voice-status'))form.nextElementSibling.remove();
 if(boundForms.has(form))return;

 form.querySelectorAll('[data-circle-voice-record]').forEach(node=>node.remove());
 form.dataset.circleVoiceBound='1';
 const record=document.createElement('button');
 record.type='button';
 record.className='neis-circle-voice-trigger';
 record.dataset.circleVoiceRecord='1';
 record.innerHTML=micMarkup();
 record.setAttribute('aria-label',tr('Record a voice message','تسجيل رسالة صوتية'));
 record.title=tr('Record a voice message','تسجيل رسالة صوتية');
 form.insertBefore(record,send);
 const panel=ensurePanel(form);
 record.addEventListener('pointerdown',event=>event.preventDefault());
 record.addEventListener('click',()=>{
  if(active?.form===form){
   if(active.paused)resumeRecording(active);
   else pauseRecording(active);
   return;
  }
  if(active)return;
  void startRecording(form,record,panel);
 });
 boundForms.add(form);
}
function cleanupStream(stream){
 try{stream?.getTracks?.().forEach(track=>track.stop())}catch(_){}
}
function updateRecordButton(button,recording){
 if(!button?.isConnected)return;
 button.classList.toggle('is-recording',!!recording);
 button.setAttribute('aria-pressed',String(!!recording));
 button.setAttribute('aria-label',recording?tr('Recording voice message','تسجيل رسالة صوتية'):tr('Record a voice message','تسجيل رسالة صوتية'));
}
function elapsedMs(session){
 return Math.max(0,session.elapsedMs+(session.paused||!session.segmentStarted?0:performance.now()-session.segmentStarted));
}
function showPanel(session,state){
 session.form.classList.add('neis-circle-voice-composing');
 session.panel.className='neis-circle-voice-composer '+state;
}
function hidePanel(session){
 session.form?.classList.remove('neis-circle-voice-composing');
 if(session.panel){session.panel.className='neis-circle-voice-composer hidden';session.panel.innerHTML=''}
}
function releasePreviewAudio(session){
 try{session.audio?.pause()}catch(_){}
 try{if(session.audio)session.audio.src=''}catch(_){}
 session.audio=null;
 if(session.objectUrl){URL.revokeObjectURL(session.objectUrl);session.objectUrl=''}
}
function resetSession(session=active){
 if(!session)return;
 session.discarded=true;
 if(session.timer)clearInterval(session.timer);
 releasePreviewAudio(session);
 try{
  if(session.recorder&&session.recorder.state!=='inactive')session.recorder.stop();
 }catch(_){}
 cleanupStream(session.stream);
 updateRecordButton(session.button,false);
 hidePanel(session);
 if(active===session)active=null;
 setBusy(false);
}
function updateWave(wave,audio,totalMs){
 if(!wave)return;
 const duration=Number.isFinite(audio?.duration)&&audio.duration>0?audio.duration:totalMs/1000;
 const fraction=duration>0?Math.max(0,Math.min(1,(audio?.currentTime||0)/duration)):0;
 wave.style.setProperty('--voice-progress',(fraction*100)+'%');
 wave.setAttribute('aria-valuenow',String(Math.round(fraction*1000)));
 const all=wave.querySelectorAll('i'),played=Math.round(fraction*all.length);
 all.forEach((bar,index)=>bar.classList.toggle('is-played',index<played));
}
function attachWaveSeek(wave,audio,totalMs){
 const seek=event=>{
  const rect=wave.getBoundingClientRect();
  if(!rect.width)return;
  const fraction=Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width));
  const duration=Number.isFinite(audio.duration)&&audio.duration>0?audio.duration:totalMs/1000;
  if(duration>0)audio.currentTime=fraction*duration;
  updateWave(wave,audio,totalMs);
 };
 wave.addEventListener('pointerdown',event=>{
  if(event.button!==undefined&&event.button!==0)return;
  seek(event);
 });
 wave.addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
  event.preventDefault();
  const current=Number(wave.getAttribute('aria-valuenow')||0)/1000;
  const next=event.key==='Home'?0:event.key==='End'?1:Math.max(0,Math.min(1,current+(event.key==='ArrowRight'?.05:-.05)));
  const duration=Number.isFinite(audio.duration)&&audio.duration>0?audio.duration:totalMs/1000;
  if(duration>0)audio.currentTime=next*duration;
  updateWave(wave,audio,totalMs);
 });
}
function renderRecording(session){
 const p=session.panel;
 showPanel(session,'is-recording');
 p.innerHTML=
  '<button type="button" class="neis-circle-voice-discard" data-circle-voice-cancel aria-label="'+tr('Discard recording','حذف التسجيل')+'" title="'+tr('Discard','حذف')+'">'+icon('trash')+'</button>'+
  '<div class="neis-circle-voice-live"><span class="neis-circle-voice-dot"></span><time data-circle-voice-timer>'+timeText(elapsedMs(session))+'</time></div>'+
  '<div class="neis-circle-voice-record-wave" aria-hidden="true">'+bars('live-'+session.startedAt,38)+'</div>'+
  '<button type="button" class="neis-circle-voice-pause" data-circle-voice-pause aria-label="'+tr('Pause recording','إيقاف التسجيل مؤقتًا')+'">'+icon('pause')+'</button>'+
  '<button type="button" class="neis-circle-voice-send-now" data-circle-voice-send aria-label="'+tr('Send voice message','إرسال الرسالة الصوتية')+'" title="'+tr('Send','إرسال')+'">'+icon('send')+'</button>';
 p.querySelector('[data-circle-voice-cancel]').onclick=()=>cancelRecording(session);
 p.querySelector('[data-circle-voice-pause]').onclick=()=>pauseRecording(session);
 p.querySelector('[data-circle-voice-send]').onclick=()=>void sendVoice(session);
}
function renderPreview(session){
 const p=session.panel;
 showPanel(session,'is-preview');
 p.innerHTML=
  '<button type="button" class="neis-circle-voice-discard" data-circle-voice-discard aria-label="'+tr('Discard recording','حذف التسجيل')+'" title="'+tr('Discard','حذف')+'">'+icon('trash')+'</button>'+
  '<button type="button" class="neis-circle-voice-preview-play" data-circle-preview-play aria-label="'+tr('Play preview','تشغيل المعاينة')+'">'+icon('play')+'</button>'+
  '<div class="neis-circle-voice-preview-track"><div class="neis-circle-voice-preview-wave" data-circle-preview-wave role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="1000" aria-valuenow="0" aria-label="'+tr('Seek preview','تقديم أو إرجاع المعاينة')+'">'+bars('preview-'+session.durationMs,34)+'</div></div>'+
  '<time class="neis-circle-voice-preview-time" data-circle-preview-time>'+timeText(session.durationMs)+'</time>'+
  '<button type="button" class="neis-circle-voice-resume" data-circle-voice-resume aria-label="'+tr('Resume recording','استكمال التسجيل')+'" title="'+tr('Resume recording','استكمال التسجيل')+'">'+icon('mic')+'</button>'+
  '<button type="button" class="neis-circle-voice-send" data-circle-voice-send aria-label="'+tr('Send voice message','إرسال الرسالة الصوتية')+'" title="'+tr('Send','إرسال')+'">'+icon('send')+'</button>';
 const play=p.querySelector('[data-circle-preview-play]');
 const wave=p.querySelector('[data-circle-preview-wave]');
 const time=p.querySelector('[data-circle-preview-time]');
 const resume=p.querySelector('[data-circle-voice-resume]');
 const send=p.querySelector('[data-circle-voice-send]');
 const snapshot=new Blob(session.chunks,{type:session.mime});
 if(snapshot.size){
  if(session.objectUrl)URL.revokeObjectURL(session.objectUrl);
  session.objectUrl=URL.createObjectURL(snapshot);
  session.audio=new Audio(session.objectUrl);
  session.audio.preload='metadata';
  session.audio.addEventListener('timeupdate',()=>updateWave(wave,session.audio,session.durationMs));
  session.audio.addEventListener('ended',()=>{
   play.innerHTML=icon('play');
   play.setAttribute('aria-label',tr('Play preview','تشغيل المعاينة'));
   if(session.audio){session.audio.currentTime=0;updateWave(wave,session.audio,session.durationMs)}
  });
  play.onclick=async()=>{
   if(!session.audio)return;
   if(session.audio.paused){
    try{await session.audio.play();play.innerHTML=icon('pause');play.setAttribute('aria-label',tr('Pause preview','إيقاف المعاينة مؤقتًا'))}
    catch(_){toast('Could not play the preview.','تعذّر تشغيل المعاينة.')}
   }else{
    session.audio.pause();play.innerHTML=icon('play');play.setAttribute('aria-label',tr('Play preview','تشغيل المعاينة'));
   }
  };
  attachWaveSeek(wave,session.audio,session.durationMs);
 }else{
  play.disabled=true;
  wave.setAttribute('aria-disabled','true');
 }
 resume.disabled=session.recorder?.state!=='paused'||session.maxReached===true;
 resume.onclick=()=>resumeRecording(session);
 p.querySelector('[data-circle-voice-discard]').onclick=()=>cancelRecording(session);
 send.onclick=()=>void sendVoice(session);
 setBusy(true);
}
function requestSnapshot(session){
 return new Promise(resolve=>{
  let settled=false;
  const finish=()=>{if(settled)return;settled=true;resolve()};
  try{
   session.recorder.addEventListener('dataavailable',finish,{once:true});
   session.recorder.requestData();
  }catch(_){finish()}
  setTimeout(finish,220);
 });
}
async function pauseRecording(session=active){
 if(!session||active!==session||session.paused||session.recorder?.state!=='recording')return;
 session.elapsedMs=elapsedMs(session);
 session.segmentStarted=0;
 session.paused=true;
 try{session.recorder.pause()}catch(error){
  session.paused=false;
  session.segmentStarted=performance.now();
  toast('Pause is not supported by this browser.','المتصفح لا يدعم الإيقاف المؤقت.');
  return;
 }
 updateRecordButton(session.button,false);
 await requestSnapshot(session);
 if(active!==session||session.discarded)return;
 session.durationMs=session.elapsedMs;
 renderPreview(session);
}
function resumeRecording(session=active){
 if(!session||active!==session||!session.paused||session.maxReached||session.recorder?.state!=='paused')return;
 releasePreviewAudio(session);
 try{session.recorder.resume()}catch(_){toast('Could not resume recording.','تعذّر استكمال التسجيل.');return}
 session.paused=false;
 session.segmentStarted=performance.now();
 updateRecordButton(session.button,true);
 renderRecording(session);
}
async function startRecording(form,button,panel){
 if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){
  toast('This browser does not support voice recording.','المتصفح لا يدعم تسجيل الصوت.');
  return;
 }
 if(!window.NEISCircleVoiceChatBridge?.sendVoiceMessage){
  toast('Circle chat is not ready yet. Refresh and try again.','دردشة الـCircle لم تجهز بعد. حدّث الصفحة وحاول مرة أخرى.');
  return;
 }
 const format=FORMATS.find(item=>MediaRecorder.isTypeSupported(item.mime));
 if(!format){toast('No supported recording format was found.','المتصفح لا يدعم صيغة تسجيل مناسبة.');return}
 let stream;
 try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}})}
 catch(error){
  console.warn('[NEIS Circle recorder permission]',String(error?.name||error).slice(0,100));
  toast('Allow microphone access in your browser settings.','اسمح باستخدام الميكروفون من إعدادات المتصفح.');
  return;
 }
 if(!form.isConnected||!document.querySelector('#circleChatForm')?.isSameNode(form)||active){
  cleanupStream(stream);return;
 }
 let recorder;
 try{recorder=new MediaRecorder(stream,{mimeType:format.mime,audioBitsPerSecond:32000})}
 catch(_){cleanupStream(stream);toast('Could not start the microphone.','تعذّر بدء الميكروفون.');return}
 const session={
  form,button,panel,stream,recorder,chunks:[],mime:format.base,
  startedAt:performance.now(),segmentStarted:performance.now(),elapsedMs:0,durationMs:0,
  timer:null,paused:false,blob:null,objectUrl:'',audio:null,discarded:false,
  finalized:false,sendAfterStop:false,sending:false,maxReached:false
 };
 active=session;
 updateRecordButton(button,true);
 renderRecording(session);
 setBusy(true);
 recorder.addEventListener('dataavailable',event=>{
  if(event.data?.size&&!session.discarded)session.chunks.push(event.data);
 });
 recorder.addEventListener('error',()=>{
  if(active===session){toast('Recording stopped because of an audio error.','توقف التسجيل بسبب خطأ في الصوت.');cancelRecording(session)}
 });
 recorder.addEventListener('stop',()=>void handleRecorderStopped(session));
 try{recorder.start(500)}
 catch(_){cancelRecording(session);toast('Could not start recording.','تعذّر بدء التسجيل.');return}
 session.timer=setInterval(()=>{
  if(active!==session||session.paused)return;
  const elapsed=elapsedMs(session);
  const time=panel.querySelector('[data-circle-voice-timer]');
  if(time)time.textContent=timeText(elapsed);
  if(elapsed>=MAX_DURATION){
   session.elapsedMs=MAX_DURATION;
   session.segmentStarted=0;
   session.paused=true;
   session.maxReached=true;
   try{recorder.pause()}catch(_){}
   clearInterval(session.timer);
   session.durationMs=MAX_DURATION;
   void requestSnapshot(session).then(()=>{if(active===session&&!session.discarded)renderPreview(session)});
   toast('Maximum recording length reached.','وصلت للحد الأقصى لمدة التسجيل.');
  }
 },200);
}
async function handleRecorderStopped(session){
 if(session.timer)clearInterval(session.timer);
 if(session.discarded)return;
 if(!session.paused)session.elapsedMs=elapsedMs(session);
 session.durationMs=Math.min(MAX_DURATION,Math.max(0,session.elapsedMs));
 session.segmentStarted=0;
 session.paused=true;
 cleanupStream(session.stream);
 const blob=new Blob(session.chunks,{type:session.recorder?.mimeType||session.mime});
 session.mime=(blob.type||session.mime).split(';')[0];
 if(!['audio/webm','audio/mp4','audio/ogg'].includes(session.mime))session.mime='audio/webm';
 if(blob.size<1000||session.durationMs<250){
  resetSession(session);
  toast('The recording is too short. Try again.','التسجيل قصير جدًا. حاول مرة أخرى.');
  return;
 }
 if(blob.size>MAX_BYTES){
  resetSession(session);
  toast('This recording is too large. Record a shorter message.','حجم التسجيل كبير جدًا. سجّل رسالة أقصر.');
  return;
 }
 session.blob=blob;
 session.finalized=true;
 if(session.sendAfterStop)await uploadVoice(session);
 else renderPreview(session);
}
async function sendVoice(session=active){
 if(!session||active!==session||session.sending)return;
 if(session.finalized){await uploadVoice(session);return}
 session.sendAfterStop=true;
 const send=session.panel.querySelector('[data-circle-voice-send]');
 if(send){send.disabled=true;send.setAttribute('aria-label',tr('Sending voice message','جارٍ إرسال الرسالة الصوتية'))}
 try{
  if(session.recorder?.state==='recording'||session.recorder?.state==='paused')session.recorder.stop();
  else if(session.recorder?.state==='inactive'){
   session.finalized=true;
   await handleRecorderStopped(session);
  }
 }catch(error){
  session.sendAfterStop=false;
  if(send){send.disabled=false;send.setAttribute('aria-label',tr('Send voice message','إرسال الرسالة الصوتية'))}
  toast('Could not finish the recording. Try again.','تعذّر إنهاء التسجيل. حاول مرة أخرى.');
 }
}
async function uploadVoice(session){
 if(!session?.blob||session.sending)return;
 const bridge=window.NEISCircleVoiceChatBridge;
 if(!bridge?.sendVoiceMessage){
  session.sendAfterStop=false;
  renderPreview(session);
  toast('Circle chat is not ready. Try again.','دردشة الـCircle غير جاهزة. حاول مرة أخرى.');
  return;
 }
 session.sending=true;
 const button=session.panel.querySelector('[data-circle-voice-send]');
 if(button){button.disabled=true;button.innerHTML=tr('…','…')}
 try{
  await bridge.sendVoiceMessage({blob:session.blob,durationMs:session.durationMs,mimeType:session.mime});
  resetSession(session);
  toast('Voice message sent.','تم إرسال الرسالة الصوتية.');
 }catch(error){
  console.warn('[NEIS Circle voice send]',String(error?.message||error).slice(0,140));
  session.sending=false;session.sendAfterStop=false;
  if(session.recorder?.state==='inactive'){session.finalized=true;session.paused=true;renderPreview(session)}
  else renderPreview(session);
  toast('Could not send the voice message. Check your connection and try again.','تعذّر إرسال الرسالة الصوتية. تحقق من الاتصال وحاول مرة أخرى.');
 }
}
function cancelRecording(session=active){
 if(!session)return;
 resetSession(session);
}
function scan(){
 const form=document.querySelector('#circleChatForm');
 if(form)bindForm(form);
 if(active&&!active.form.isConnected)cancelRecording(active);
}
let scanPending=false;
function schedule(){
 if(scanPending)return;
 scanPending=true;
 requestAnimationFrame(()=>{scanPending=false;scan()});
}
if(document.documentElement)new MutationObserver(schedule).observe(document.documentElement,{childList:true,subtree:true});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',scan,{once:true});
else scan();
window.addEventListener('pagehide',()=>{if(active)cancelRecording(active)});
window.NEISCircleVoiceRecorderV4={version:'5.0',scan};
})();