/* NEIS Circle — compact WhatsApp-style voice notes for Circle Chat only.
 * Recording, preview, playback and upload remain on the existing Circle voice pipeline.
 * The normal composer is preserved and temporarily replaced in-place while recording.
 */
(()=>{
'use strict';
if(window.__neisCircleVoiceRecorderV4)return;
window.__neisCircleVoiceRecorderV4=true;

const FORMATS=[
 {mime:'audio/webm;codecs=opus',base:'audio/webm'},
 {mime:'audio/webm',base:'audio/webm'},
 {mime:'audio/mp4',base:'audio/mp4'},
 {mime:'audio/ogg;codecs=opus',base:'audio/ogg'}
];
const MAX_DURATION=5*60*1000;
const MAX_BYTES=7_800_000;
let active=null;
let preview=null;
const boundForms=new WeakSet();
const isArabic=()=>String(document.documentElement.lang||'').toLowerCase().startsWith('ar');
const tr=(en,ar)=>isArabic()?ar:en;
const timeText=ms=>{
 const n=Math.max(0,Math.floor((Number(ms)||0)/1000));
 return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
};
const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
const bars=(seed,count=42)=>{
 let hash=0;
 for(const ch of String(seed))hash=(hash*31+ch.charCodeAt(0))>>>0;
 return Array.from({length:count},()=>{
  hash=(hash*1664525+1013904223)>>>0;
  return '<i style="--bar-height:'+(4+hash%19)+'px"></i>';
 }).join('');
};
const icon={
 mic:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"></rect><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8"></path></svg>',
 trash:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6Z"></path><path d="M10 11v6M14 11v6"></path></svg>',
 pause:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5h3v14H8zM15 5h3v14h-3z"></path></svg>',
 play:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.8a1 1 0 0 1 1.52-.85l10.1 6.2a2.2 2.2 0 0 1 0 3.7l-10.1 6.2A1 1 0 0 1 7 19.2Z" fill="currentColor" stroke="none"></path></svg>',
 send:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.5 2.8 14.6 21a1 1 0 0 1-1.9-.05l-2.2-7.4-7.4-2.2a1 1 0 0 1-.05-1.9l18.2-6.9a1 1 0 0 1 1.25 1.25Z"></path><path d="m10.5 13.5 5-5"></path></svg>'
};
function toast(en,ar){
 const message=tr(en,ar);
 if(typeof window.toast==='function'){window.toast(message);return}
 const el=document.querySelector('#toast');
 if(el){el.textContent=message;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),2600)}
}
function setBusy(value){window.__NEISCircleVoiceBusy=!!value}
function ensurePanel(form){
 let panel=form.querySelector(':scope > .neis-circle-voice-composer[data-circle-voice-panel]');
 if(panel)return panel;
 panel=document.createElement('div');
 panel.className='neis-circle-voice-composer hidden';
 panel.dataset.circleVoicePanel='1';
 panel.setAttribute('aria-live','polite');
 form.insertBefore(panel,form.firstElementChild);
 return panel;
}
function micMarkup(){return icon.mic}
function bindForm(form){
 if(!form)return;
 const input=form.querySelector('#circleChatInput');
 const send=form.querySelector('[data-chat-send]');
 if(!input||!send)return;

 // Circle Chat uses the voice-note recorder only; transcription stays in other chats.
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
  if(active?.form===form){void pauseRecording(active);return}
  if(active||preview)return;
  void startRecording(form,record,panel);
 });
 boundForms.add(form);
}
function cleanupStream(stream){
 try{stream?.getTracks?.().forEach(track=>track.stop())}catch(_){}
}
function releasePreviewAudio(session){
 try{session.previewAudio?.pause()}catch(_){}
 try{if(session.previewAudio)session.previewAudio.src=''}catch(_){}
 session.previewAudio=null;
 if(session.previewUrl){try{URL.revokeObjectURL(session.previewUrl)}catch(_){}session.previewUrl=''}
}
function elapsedMs(session){
 const live=session.recorder?.state==='recording'&&Number.isFinite(session.activeStartedAt)
  ?performance.now()-session.activeStartedAt:0;
 return clamp((Number(session.accumulatedMs)||0)+live,0,MAX_DURATION);
}
function showComposer(session,visible){
 if(!session?.form)return;
 session.form.classList.toggle('neis-circle-voice-active',!!visible);
 session.form.classList.toggle('neis-circle-voice-recording',!!(visible&&active===session));
}
function setRecordButtonState(button,recording){
 if(!button?.isConnected)return;
 button.classList.toggle('is-recording',!!recording);
 button.setAttribute('aria-pressed',String(!!recording));
 button.setAttribute('aria-label',recording?tr('Recording voice message','تسجيل رسالة صوتية'):tr('Record a voice message','تسجيل رسالة صوتية'));
}
function resetUi(session){
 if(session?.timer)clearInterval(session.timer);
 releasePreviewAudio(session);
 if(session?.previewUrl){try{URL.revokeObjectURL(session.previewUrl)}catch(_){}session.previewUrl=''}
 if(session?.objectUrl){try{URL.revokeObjectURL(session.objectUrl)}catch(_){}session.objectUrl=''}
 cleanupStream(session?.stream);
 if(session?.panel){
  session.panel.className='neis-circle-voice-composer hidden';
  session.panel.innerHTML='';
 }
 showComposer(session,false);
 setRecordButtonState(session?.button,false);
 if(active===session)active=null;
 if(preview===session)preview=null;
 setBusy(false);
}
function discardSession(session){
 if(!session)return;
 session.discarded=true;
 if(session.timer)clearInterval(session.timer);
 if(session.recorder&&session.recorder.state!=='inactive'){
  try{session.recorder.stop()}catch(_){}
 }
 resetUi(session);
}
function renderWaveMarkup(seed,count=42){
 return '<div class="neis-circle-voice-inline-wave" data-circle-inline-wave role="slider" tabindex="0" aria-label="'+tr('Recording playback position','موضع تشغيل التسجيل')+'" aria-valuemin="0" aria-valuemax="1000" aria-valuenow="0">'+bars(seed,count)+'<span class="neis-circle-voice-wave-progress" data-circle-inline-progress></span><span class="neis-circle-voice-wave-dot" data-circle-inline-dot></span></div>';
}
function renderRecording(session){
 const p=session.panel;
 p.className='neis-circle-voice-composer is-recording';
 p.innerHTML=
  '<div class="neis-circle-voice-inline-row">'+
   '<button type="button" class="neis-circle-voice-icon-btn neis-circle-voice-discard-icon" data-circle-voice-discard aria-label="'+tr('Discard recording','حذف التسجيل')+'" title="'+tr('Discard','حذف')+'">'+icon.trash+'</button>'+
   '<div class="neis-circle-voice-record-status"><span class="neis-circle-voice-dot"></span><time data-circle-voice-timer>0:00</time></div>'+
   '<div class="neis-circle-voice-record-wave" aria-hidden="true">'+bars('live-'+Date.now(),34)+'</div>'+
   '<button type="button" class="neis-circle-voice-icon-btn neis-circle-voice-pause" data-circle-voice-pause aria-label="'+tr('Pause recording','إيقاف التسجيل مؤقتًا')+'" title="'+tr('Pause','إيقاف مؤقت')+'">'+icon.pause+'</button>'+
   '<button type="button" class="neis-circle-voice-icon-btn neis-circle-voice-send" data-circle-voice-send aria-label="'+tr('Send voice message','إرسال الرسالة الصوتية')+'" title="'+tr('Send','إرسال')+'">'+icon.send+'</button>'+
  '</div>';
 p.querySelector('[data-circle-voice-discard]').onclick=()=>discardSession(session);
 p.querySelector('[data-circle-voice-pause]').onclick=()=>void pauseRecording(session);
 p.querySelector('[data-circle-voice-send]').onclick=()=>void sendVoice(session);
 showComposer(session,true);
}
function updateWave(wave,ratio){
 if(!wave)return;
 const value=clamp(Number(ratio)||0,0,1);
 wave.setAttribute('aria-valuenow',String(Math.round(value*1000)));
 const progress=wave.querySelector('[data-circle-inline-progress]');
 const dot=wave.querySelector('[data-circle-inline-dot]');
 if(progress)progress.style.width=(value*100)+'%';
 if(dot)dot.style.left=(value*100)+'%';
 const bars=wave.querySelectorAll('i');
 bars.forEach((bar,index)=>bar.classList.toggle('is-played',index<Math.round(value*bars.length)));
}
function bindWaveSeek(wave,session,audio){
 if(!wave)return;
 const seek=clientX=>{
  const rect=wave.getBoundingClientRect();
  if(!rect.width)return;
  const ratio=clamp((clientX-rect.left)/rect.width,0,1);
  const duration=Number.isFinite(audio.duration)&&audio.duration>0?audio.duration:0;
  if(duration)audio.currentTime=ratio*duration;
  else session.pendingPreviewSeek=ratio;
  updateWave(wave,ratio);
 };
 wave.addEventListener('pointerdown',event=>{
  event.preventDefault();
  seek(event.clientX);
  try{wave.setPointerCapture(event.pointerId)}catch(_){}
 });
 wave.addEventListener('pointermove',event=>{
  if(event.buttons===1&&wave.hasPointerCapture?.(event.pointerId))seek(event.clientX);
 });
 wave.addEventListener('keydown',event=>{
  const current=Number(wave.getAttribute('aria-valuenow')||0)/1000;
  let next=current;
  if(event.key==='ArrowRight'||event.key==='ArrowUp')next=clamp(current+.03,0,1);
  else if(event.key==='ArrowLeft'||event.key==='ArrowDown')next=clamp(current-.03,0,1);
  else if(event.key==='Home')next=0;
  else if(event.key==='End')next=1;
  else return;
  event.preventDefault();
  const duration=Number.isFinite(audio.duration)&&audio.duration>0?audio.duration:0;
  if(duration)audio.currentTime=next*duration;
  else session.pendingPreviewSeek=next;
  updateWave(wave,next);
 });
}
function renderPreview(session){
 const p=session.panel;
 const blob=session.blob||new Blob(session.chunks,{type:session.mime});
 session.previewBlob=blob;
 if(session.previewUrl){try{URL.revokeObjectURL(session.previewUrl)}catch(_){}}
 session.previewUrl=URL.createObjectURL(blob);
 p.className='neis-circle-voice-composer is-preview';
 const canResume=session.recorder?.state==='paused'&&!session.maxReached;
 p.innerHTML=
  '<div class="neis-circle-voice-inline-row">'+
   '<button type="button" class="neis-circle-voice-icon-btn neis-circle-voice-discard-icon" data-circle-voice-discard aria-label="'+tr('Discard recording','حذف التسجيل')+'" title="'+tr('Discard','حذف')+'">'+icon.trash+'</button>'+
   '<button type="button" class="neis-circle-voice-icon-btn neis-circle-voice-preview-play" data-circle-preview-play aria-label="'+tr('Play preview','تشغيل المعاينة')+'" title="'+tr('Play','تشغيل')+'">'+icon.play+'</button>'+
   '<div class="neis-circle-voice-preview-track">'+renderWaveMarkup('preview-'+session.durationMs,42)+'</div>'+
   '<time class="neis-circle-voice-preview-time" data-circle-preview-time>'+timeText(session.durationMs)+'</time>'+
   '<button type="button" class="neis-circle-voice-icon-btn neis-circle-voice-resume" data-circle-voice-resume aria-label="'+(canResume?tr('Resume recording','استكمال التسجيل'):tr('Record again','إعادة التسجيل'))+'" title="'+(canResume?tr('Resume recording','استكمال التسجيل'):tr('Record again','إعادة التسجيل'))+'">'+icon.mic+'</button>'+
   '<button type="button" class="neis-circle-voice-icon-btn neis-circle-voice-send" data-circle-voice-send aria-label="'+tr('Send voice message','إرسال الرسالة الصوتية')+'" title="'+tr('Send','إرسال')+'">'+icon.send+'</button>'+
  '</div>';
 const audio=new Audio(session.previewUrl);
 audio.preload='metadata';
 session.previewAudio=audio;
 preview=session;
 active=null;
 showComposer(session,true);
 setBusy(true);
 const play=p.querySelector('[data-circle-preview-play]');
 const wave=p.querySelector('[data-circle-inline-wave]');
 const time=p.querySelector('[data-circle-preview-time]');
 const update=()=>{
  const duration=Number.isFinite(audio.duration)&&audio.duration>0?audio.duration:session.durationMs/1000;
  if(Number.isFinite(audio.duration)&&audio.duration>0&&Number.isFinite(session.pendingPreviewSeek)){
   audio.currentTime=session.pendingPreviewSeek*audio.duration;
   delete session.pendingPreviewSeek;
  }
  const current=audio.ended?duration:(audio.currentTime||0);
  updateWave(wave,duration?current/duration:0);
  if(time)time.textContent=audio.ended?timeText(session.durationMs):timeText(current*1000)+' / '+timeText(session.durationMs);
 };
 audio.addEventListener('timeupdate',update);
 audio.addEventListener('loadedmetadata',update);
 audio.addEventListener('ended',()=>{
  audio.currentTime=0;
  play.innerHTML=icon.play;
  play.setAttribute('aria-label',tr('Play preview','تشغيل المعاينة'));
  update();
 });
 play.onclick=async()=>{
  if(audio.paused){
   try{await audio.play();play.innerHTML=icon.pause;play.setAttribute('aria-label',tr('Pause preview','إيقاف المعاينة مؤقتًا'))}
   catch(_){toast('Could not play the preview.','تعذّر تشغيل المعاينة.')}
  }else{
   audio.pause();play.innerHTML=icon.play;play.setAttribute('aria-label',tr('Play preview','تشغيل المعاينة'));
  }
 };
 bindWaveSeek(wave,session,audio);
 p.querySelector('[data-circle-voice-discard]').onclick=()=>discardSession(session);
 p.querySelector('[data-circle-voice-resume]').onclick=()=>{
  if(session.recorder?.state==='paused'&&!session.maxReached)void resumeRecording(session);
  else void recordAgain(session);
 };
 p.querySelector('[data-circle-voice-send]').onclick=()=>void sendVoice(session);
}
async function pauseRecording(session,maxReached=false){
 if(!session||active!==session||session.recorder?.state!=='recording')return;
 const recorder=session.recorder;
 const now=performance.now();
 session.accumulatedMs=clamp(session.accumulatedMs+(now-session.activeStartedAt),0,MAX_DURATION);
 session.activeStartedAt=null;
 session.paused=true;
 session.maxReached=!!maxReached;
 active=null;
 if(session.timer){clearInterval(session.timer);session.timer=null}
 let resolveFlush;
 const flushed=new Promise(resolve=>{resolveFlush=resolve});
 let flushTimer=setTimeout(resolveFlush,650);
 const onData=()=>{
  clearTimeout(flushTimer);
  resolveFlush();
 };
 recorder.addEventListener('dataavailable',onData,{once:true});
 try{recorder.requestData()}catch(_){clearTimeout(flushTimer);resolveFlush()}
 try{recorder.pause()}catch(error){
  clearTimeout(flushTimer);
  active=session;
  session.paused=false;
  session.activeStartedAt=performance.now();
  session.accumulatedMs=Math.max(0,session.accumulatedMs);
  session.timer=setInterval(()=>updateRecordingClock(session),200);
  toast('Could not pause the recording.','تعذّر إيقاف التسجيل مؤقتًا.');
  return;
 }
 await flushed;
 session.durationMs=elapsedMs(session);
 const partial=new Blob(session.chunks,{type:session.mime});
 if(session.durationMs<250||partial.size<1000){
  if(!session.maxReached){
   try{recorder.resume();active=session;preview=null;session.paused=false;session.activeStartedAt=performance.now();session.timer=setInterval(()=>updateRecordingClock(session),200);renderRecording(session);toast('Record for a little longer before previewing.','سجّل لمدة أطول قليلًا قبل المعاينة.');return}catch(_){}
  }
 }
 renderPreview(session);
}
function updateRecordingClock(session){
 if(active!==session)return;
 session.durationMs=elapsedMs(session);
 const time=session.panel?.querySelector('[data-circle-voice-timer]');
 if(time)time.textContent=timeText(session.durationMs);
 if(session.durationMs>=MAX_DURATION)void pauseRecording(session,true);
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
 if(!form.isConnected||!document.querySelector('#circleChatForm')?.isSameNode(form)||active||preview){
  cleanupStream(stream);return;
 }
 let recorder;
 try{recorder=new MediaRecorder(stream,{mimeType:format.mime,audioBitsPerSecond:32000})}
 catch(_){cleanupStream(stream);toast('Could not start the microphone.','تعذّر بدء الميكروفون.');return}
 const session={
  form,button,panel,stream,recorder,chunks:[],mime:format.base,
  activeStartedAt:performance.now(),accumulatedMs:0,durationMs:0,timer:null,
  blob:null,previewBlob:null,previewUrl:'',previewAudio:null,sending:false,
  paused:false,maxReached:false,discarded:false,stopResolve:null
 };
 active=session;
 preview=null;
 setRecordButtonState(button,true);
 renderRecording(session);
 setBusy(true);
 session.timer=setInterval(()=>updateRecordingClock(session),200);
 recorder.addEventListener('dataavailable',event=>{
  if(event.data?.size&&!session.discarded)session.chunks.push(event.data);
 });
 recorder.addEventListener('error',()=>{
  if(active===session||preview===session){
   toast('Recording stopped because of an audio error.','توقف التسجيل بسبب خطأ في الصوت.');
   discardSession(session);
  }
 });
 recorder.addEventListener('stop',()=>{
  if(session.timer){clearInterval(session.timer);session.timer=null}
  cleanupStream(session.stream);
  session.durationMs=Math.min(MAX_DURATION,elapsedMs(session));
  if(session.discarded){session.stopResolve?.();return}
  session.blob=new Blob(session.chunks,{type:format.base});
  if(active===session)active=null;
  if(session.sending){session.stopResolve?.();return}
  if(session.durationMs<250||session.blob.size<1000){
   resetUi(session);
   toast('The recording is too short. Try again.','التسجيل قصير جدًا. حاول مرة أخرى.');
   session.stopResolve?.();
   return;
  }
  if(session.blob.size>MAX_BYTES){
   resetUi(session);
   toast('This recording is too large. Record a shorter message.','حجم التسجيل كبير جدًا. سجّل رسالة أقصر.');
   session.stopResolve?.();
   return;
  }
  session.previewBlob=session.blob;
  session.maxReached=true;
  renderPreview(session);
  session.stopResolve?.();
 });
 try{recorder.start(500)}
 catch(_){discardSession(session);toast('Could not start recording.','تعذّر بدء التسجيل.')}
}
async function resumeRecording(session){
 if(!session||preview!==session||session.recorder?.state!=='paused'||session.maxReached)return;
 releasePreviewAudio(session);
 preview=null;
 try{session.recorder.resume()}
 catch(_){renderPreview(session);toast('Could not resume recording.','تعذّر استكمال التسجيل.');return}
 active=session;
 session.paused=false;
 session.activeStartedAt=performance.now();
 setRecordButtonState(session.button,true);
 renderRecording(session);
 session.timer=setInterval(()=>updateRecordingClock(session),200);
 setBusy(true);
}
async function recordAgain(session){
 if(!session)return;
 const form=session.form,button=session.button,panel=session.panel;
 discardSession(session);
 await startRecording(form,button,panel);
}
function waitForStop(session){
 if(session.recorder?.state==='inactive')return Promise.resolve();
 return new Promise(resolve=>{
  session.stopResolve=resolve;
  try{session.recorder.stop()}catch(_){session.stopResolve=null;resolve()}
 });
}
async function sendVoice(session){
 if(!session||session.sending)return;
 const bridge=window.NEISCircleVoiceChatBridge;
 if(!bridge?.sendVoiceMessage){toast('Circle chat is not ready. Try again.','دردشة الـCircle غير جاهزة. حاول مرة أخرى.');return}
 session.sending=true;
 setBusy(true);
 const send=session.panel?.querySelector('[data-circle-voice-send]');
 if(send)send.disabled=true;
 try{
  if(session.recorder&&session.recorder.state!=='inactive'){
   if(session.recorder.state==='recording'){
    session.accumulatedMs=clamp(session.accumulatedMs+(performance.now()-session.activeStartedAt),0,MAX_DURATION);
    session.activeStartedAt=null;
   }
   if(session.timer){clearInterval(session.timer);session.timer=null}
   await waitForStop(session);
  }
  const blob=session.blob||new Blob(session.chunks,{type:session.mime});
  const durationMs=session.durationMs||elapsedMs(session);
  if(blob.size<1000||durationMs<250)throw new Error('Recording is too short');
  if(blob.size>MAX_BYTES||durationMs>MAX_DURATION)throw new Error('Recording exceeds the allowed limits');
  await bridge.sendVoiceMessage({blob,durationMs,mimeType:session.mime});
  resetUi(session);
  toast('Voice message sent.','تم إرسال الرسالة الصوتية.');
 }catch(error){
  console.warn('[NEIS Circle voice send]',String(error?.message||error).slice(0,140));
  session.sending=false;
  if(send)send.disabled=false;
  if(session.recorder?.state==='inactive'&&session.blob){
   session.maxReached=true;
   renderPreview(session);
  }
  setBusy(true);
  toast('Could not send the voice message. Check your connection and try again.','تعذّر إرسال الرسالة الصوتية. تحقق من الاتصال وحاول مرة أخرى.');
 }
}
function scan(){
 const form=document.querySelector('#circleChatForm');
 if(form)bindForm(form);
 if(active&&!active.form.isConnected)discardSession(active);
 if(preview&&!preview.form.isConnected)discardSession(preview);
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
window.addEventListener('pagehide',()=>{
 if(active)discardSession(active);
 if(preview)discardSession(preview);
});
window.NEISCircleVoiceRecorderV4={version:'5.0',scan};
})();