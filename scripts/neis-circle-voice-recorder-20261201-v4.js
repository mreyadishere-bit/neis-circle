/* NEIS Circle — deterministic voice-note control for Circle Chat.
 * Keeps the existing dictation recorder and its transcription handler intact.
 * Adds a separate microphone that records, previews, and sends audio messages.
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
const bars=(seed,count=32)=>{
 let hash=0;
 for(const ch of String(seed))hash=(hash*31+ch.charCodeAt(0))>>>0;
 return Array.from({length:count},()=>{
  hash=(hash*1664525+1013904223)>>>0;
  return '<i style="--bar-height:'+(5+hash%17)+'px"></i>';
 }).join('');
};
function toast(en,ar){
 const message=tr(en,ar);
 if(typeof window.toast==='function'){window.toast(message);return}
 const el=document.querySelector('#toast');
 if(el){el.textContent=message;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),2600)}
}
function setBusy(value){
 window.__NEISCircleVoiceBusy=!!value;
 if(!value)Promise.resolve().then(()=>window.__NEISFlushCircleVoiceRender?.());
}
const composerLayoutSnapshots=new WeakMap();
function restoreComposerLayout(form){
 const snapshot=form&&composerLayoutSnapshots.get(form);
 if(!snapshot)return;
 for(const [node,properties] of snapshot.saved){
  for(const [property,previous] of properties){
   if(previous.value)node.style.setProperty(property,previous.value,previous.priority);
   else node.style.removeProperty(property);
  }
 }
 composerLayoutSnapshots.delete(form);
}
function applyComposerLayout(form,panel,mode){
 if(!form||!panel)return;
 form.classList.add('neis-circle-voice-composing');
 const recording=mode==='recording';
 const panelWidth=recording?'min(420px, calc(100% - 16px))':'min(460px, calc(100% - 16px))';
 let snapshot=composerLayoutSnapshots.get(form);
 if(snapshot&&snapshot.panel!==panel){restoreComposerLayout(form);snapshot=null}
 if(!snapshot){snapshot={panel,saved:new Map()};composerLayoutSnapshots.set(form,snapshot)}
 const set=(node,styles)=>{
  if(!node)return;
  let saved=snapshot.saved.get(node);
  if(!saved){saved=new Map();snapshot.saved.set(node,saved)}
  for(const [property,value] of Object.entries(styles)){
   if(!saved.has(property))saved.set(property,{value:node.style.getPropertyValue(property),priority:node.style.getPropertyPriority(property)});
   node.style.setProperty(property,value,'important');
  }
 };
 // Keep the form as a full-width transparent shell; the active recording card is centered within it.
 set(form,{
  'box-sizing':'border-box','display':'block','position':'relative','direction':'ltr',
  'width':'100%','min-width':'0','max-width':'100%',
  'height':'66px','min-height':'66px','max-height':'66px',
  'margin':'10px 0','padding':'0','border':'0','outline':'0','border-radius':'0',
  'background':'transparent','box-shadow':'none','overflow':'visible'
 });
 for(const child of [...form.children])if(child!==panel)set(child,{'display':'none'});
 set(panel,{
  'box-sizing':'border-box','display':'grid','position':'absolute',
  'left':'50%','right':'auto','top':'50%','transform':'translate(-50%, -50%)',
  'width':panelWidth,'min-width':recording?'0':'min(380px, calc(100% - 16px))','max-width':recording?'420px':'460px',
  'height':'56px','min-height':'56px','max-height':'56px',
  'margin':'0','padding':recording?'0 10px':'0 12px','overflow':'hidden','direction':'ltr',
  'border':'1px solid var(--line, #dce3e8)','border-radius':'13px',
  'background':'var(--card, #fff)','box-shadow':'0 2px 10px rgba(20,40,60,.06)'
 });
 const cancel=panel.querySelector('.neis-circle-voice-cancel,[data-circle-voice-cancel],[data-circle-voice-discard]');
 const actions=panel.querySelector('.neis-circle-voice-actions');
 if(recording){
  const live=panel.querySelector('.neis-circle-voice-live');
  const wave=panel.querySelector('.neis-circle-voice-record-wave');
  const stop=panel.querySelector('[data-circle-voice-stop]');
  set(panel,{
   'grid-template-columns':'30px max-content minmax(0,1fr) 34px',
   'grid-template-rows':'minmax(0,1fr)','align-items':'center','justify-items':'stretch',
   'column-gap':'clamp(6px, 1.4vw, 10px)','row-gap':'0'
  });
  set(cancel,{
   'grid-column':'1','grid-row':'1','z-index':'2','display':'grid','place-items':'center',
   'width':'30px','min-width':'30px','max-width':'30px','height':'30px',
   'min-height':'30px','max-height':'30px','padding':'0'
  });
  set(live,{
   'grid-column':'2','grid-row':'1','display':'flex','align-items':'center',
   'justify-content':'flex-start','gap':'6px','width':'max-content',
   'min-width':'max-content','max-width':'100%','font-size':'11px','white-space':'nowrap'
  });
  set(live?.querySelector('b'),{
   'position':'static','display':'inline','width':'auto','height':'auto',
   'margin':'0','padding':'0','overflow':'visible','clip':'auto',
   'color':'var(--muted, #66736f)','font-size':'10px',
   'font-weight':'650','white-space':'nowrap'
  });
  set(live?.querySelector('.neis-circle-voice-dot'),{
   'width':'7px','height':'7px','min-width':'7px','flex':'0 0 7px','box-shadow':'none'
  });
  set(live?.querySelector('time'),{
   'min-width':'34px','width':'auto','font-size':'11px','white-space':'nowrap',
   'font-variant-numeric':'tabular-nums'
  });
  set(wave,{
   'grid-column':'3','grid-row':'1','display':'flex','flex':'1 1 auto',
   'align-items':'center','justify-content':'space-between','width':'100%',
   'min-width':'0','max-width':'100%','height':'28px','overflow':'hidden',
   'direction':'ltr','pointer-events':'none'
  });
  set(actions,{
   'display':'flex','grid-column':'4','grid-row':'1','align-items':'center',
   'justify-content':'center','gap':'0','width':'34px','min-width':'34px',
   'max-width':'34px','height':'34px','margin':'0','padding':'0','z-index':'2'
  });
  set(stop,{
   'display':'grid','place-items':'center','width':'34px','min-width':'34px',
   'max-width':'34px','height':'34px','min-height':'34px','max-height':'34px',
   'margin':'0','padding':'0','z-index':'3'
  });
 }else{
  const main=panel.querySelector('.neis-circle-voice-preview-main');
  const play=panel.querySelector('[data-circle-preview-play]');
  const track=panel.querySelector('.neis-circle-voice-preview-track');
  const time=panel.querySelector('.neis-circle-voice-preview-time');
  const redo=panel.querySelector('[data-circle-voice-redo]');
  const send=panel.querySelector('[data-circle-voice-send]');
  set(panel,{'display':'flex','align-items':'center','justify-content':'center','flex-wrap':'nowrap','gap':'8px','grid-template-columns':'none','grid-template-rows':'none','padding':'0 12px'});
  set(cancel,{'display':'grid','place-items':'center','flex':'0 0 30px','width':'30px','min-width':'30px','max-width':'30px','height':'30px','min-height':'30px','max-height':'30px','padding':'0','z-index':'2'});
  set(main,{'display':'flex','flex':'1 1 0%','align-items':'center','gap':'8px','width':'auto','min-width':'0','max-width':'none'});
  set(play,{'display':'grid','place-items':'center','flex':'0 0 34px','width':'34px','min-width':'34px','max-width':'34px','height':'34px','min-height':'34px','max-height':'34px','padding':'0','z-index':'2'});
  set(track,{'display':'flex','flex':'1 1 0%','flex-direction':'column','align-items':'stretch','justify-content':'center','gap':'4px','width':'auto','min-width':'0','max-width':'none','z-index':'1'});
  set(track?.querySelector('.neis-circle-voice-wave'),{'height':'18px','min-width':'0','width':'100%'});
  set(track?.querySelector('.neis-circle-voice-seek'),{'height':'4px','min-height':'4px','margin':'0','width':'100%'});
  set(time,{'flex':'0 0 auto','width':'auto','min-width':'36px','font-size':'10.5px','text-align':'end','white-space':'nowrap'});
  set(actions,{'display':'flex','flex':'0 0 auto','align-items':'center','justify-content':'center','gap':'6px','width':'auto','min-width':'0','max-width':'none','height':'auto','margin':'0','padding':'0','z-index':'2'});
  set(redo,{'flex':'0 0 32px','width':'32px','min-width':'32px','max-width':'32px','height':'32px','min-height':'32px','max-height':'32px','padding':'0'});
  set(send,{'flex':'0 0 36px','width':'36px','min-width':'36px','max-width':'36px','height':'36px','min-height':'36px','max-height':'36px','padding':'0'});
 }
 panel.dataset.composerLayout='v4-inline';
}
function ensurePanel(form){
 let panel=form.querySelector('.neis-circle-voice-composer[data-circle-voice-panel]');
 if(!panel&&form.previousElementSibling?.matches('.neis-circle-voice-composer[data-circle-voice-panel]')){
  panel=form.previousElementSibling;
  form.insertBefore(panel,form.firstChild);
 }
 if(panel)return panel;
 panel=document.createElement('div');
 panel.className='neis-circle-voice-composer hidden';
 panel.dataset.circleVoicePanel='1';
 panel.setAttribute('aria-live','polite');
 form.insertBefore(panel,form.firstChild);
 return panel;
}
function micMarkup(){
 return '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"></rect><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8"></path></svg>';
}
function voiceIcon(name){
 const paths={
  trash:'<path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v7m6-7v7"></path>',
  play:'<path d="m8 5 11 7-11 7z" fill="currentColor" stroke="none"></path>',
  pause:'<path d="M8 5h3v14H8zM15 5h3v14h-3z" fill="currentColor" stroke="none"></path>',
  stop:'<rect x="6.5" y="6.5" width="11" height="11" rx="1" fill="currentColor" stroke="none"></rect>',
  mic:'<rect x="9" y="2" width="6" height="12" rx="3"></rect><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8"></path>',
  send:'<path d="m3 11 18-8-7 18-3-7-8-3Z"></path><path d="m11 14 5-5"></path>'
 };
 return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[name]||paths.mic)+'</svg>';
}
function dictationMarkup(){
 return '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4.5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-5 3v-5a2 2 0 0 1-3-2v-6a2 2 0 0 1 2-2Z"></path><path d="M8 9v3M11 7.5v6M14 9v3M17 10v2"></path></svg>';
}
function bindForm(form){
 if(!form)return;
 const input=form.querySelector('#circleChatInput');
 const send=form.querySelector('[data-chat-send]');
 if(!input||!send)return;

 // Circle Chat has one microphone only: the voice-note recorder.
 // Remove stale speech-to-text UI from previously cached page versions.
 form.querySelector('.neis-voice-controls')?.remove();
 form.querySelector('.neis-circle-dictation')?.remove();
 if(form.nextElementSibling?.matches('.neis-voice-status'))form.nextElementSibling.remove();
 if(boundForms.has(form))return;

 // Clear any legacy duplicate recorder before binding the single canonical control.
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
  if(active?.form===form){stopRecording(active);return}
  if(active||preview)return;
  // Resolve the current adopted panel at click time; a previous panel may have been replaced during chat rerender.
  const currentPanel=form.querySelector('.neis-circle-voice-composer[data-circle-voice-panel]')||form.querySelector('.neis-circle-voice-composer.is-recording,.neis-circle-voice-composer.is-preview')||panel;
  void startRecording(form,record,currentPanel);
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
 button.setAttribute('aria-label',recording?tr('Stop recording','إيقاف التسجيل'):tr('Record a voice message','تسجيل رسالة صوتية'));
}
function resetPreview(session=preview){
 if(!session)return;
 // Stop and fully detach the preview media before releasing its Blob URL.
 const audio=session.audio;
 if(audio){
  try{audio.pause()}catch(_){}
  try{audio.removeAttribute?.('src')}catch(_){}
  try{audio.src=''}catch(_){}
  try{audio.load?.()}catch(_){}
 }
 const objectUrl=session.objectUrl;
 session.objectUrl=null;
 if(objectUrl)try{URL.revokeObjectURL(objectUrl)}catch(_){}
 if(session.detachTimeout)clearTimeout(session.detachTimeout);
 session.detachTimeout=null;
 // Restore the original composer children and return the panel to its neutral placeholder state.
 restoreComposerLayout(session.form);
 session.form?.classList.remove('neis-circle-voice-composing');
 if(session.panel){
  session.panel.className='neis-circle-voice-composer hidden';
  session.panel.innerHTML='';
  delete session.panel.dataset.composerLayout;
 }
 updateRecordButton(session.button,false);
 session.audio=null;
 session.blob=null;
 session.chunks=[];
 session.mime=null;
 session.durationMs=0;
 session.sending=false;
 if(preview===session)preview=null;
 setBusy(false);
}
function resetRecording(session=active){
 if(!session)return;
 if(session.timer)clearInterval(session.timer);
 if(session.detachTimeout)clearTimeout(session.detachTimeout);
 session.detachTimeout=null;
 try{if(session.recorder?.state==='recording')session.recorder.stop()}catch(_){}
 cleanupStream(session.stream);
 updateRecordButton(session.button,false);
 session.form?.classList.remove('neis-circle-voice-composing');
 if(session.panel){session.panel.className='neis-circle-voice-composer hidden';session.panel.innerHTML=''}
 if(active===session)active=null;
 setBusy(false);
}
function renderRecording(session){
 const p=session.panel;
 session.form.classList.add('neis-circle-voice-composing');
 p.className='neis-circle-voice-composer is-recording';
 p.dataset.recorderVersion='v4';
 p.innerHTML=
  '<button type="button" class="neis-circle-voice-cancel" data-circle-voice-cancel aria-label="'+tr('Discard recording','حذف التسجيل')+'" title="'+tr('Discard','حذف')+'">'+voiceIcon('trash')+'</button>'+
  '<div class="neis-circle-voice-live"><span class="neis-circle-voice-dot"></span><b>'+tr('Recording','جارٍ التسجيل')+'</b><time data-circle-voice-timer>0:00</time></div>'+
  '<div class="neis-circle-voice-record-wave" aria-hidden="true">'+bars('live-'+Date.now(),28)+'</div>'+
  '<div class="neis-circle-voice-actions"><button type="button" class="neis-circle-voice-stop" data-circle-voice-stop aria-label="'+tr('Stop recording','إيقاف التسجيل')+'" title="'+tr('Stop','إيقاف')+'">'+voiceIcon('stop')+'</button></div>';
 p.querySelector('[data-circle-voice-cancel]').onclick=()=>cancelRecording(session);
 p.querySelector('[data-circle-voice-stop]').onclick=()=>stopRecording(session);
 applyComposerLayout(session.form,p,'recording');
}
function renderPreview(session){
 const p=session.panel;
 session.form.classList.add('neis-circle-voice-composing');
 p.className='neis-circle-voice-composer is-preview';
 p.dataset.recorderVersion='v4';
 p.innerHTML=
  '<button type="button" class="neis-circle-voice-cancel" data-circle-voice-discard aria-label="'+tr('Discard recording','حذف التسجيل')+'" title="'+tr('Discard','حذف')+'">'+voiceIcon('trash')+'</button>'+
  '<div class="neis-circle-voice-preview-main"><button type="button" class="neis-circle-voice-preview-play" data-circle-preview-play aria-label="'+tr('Play preview','تشغيل المعاينة')+'">'+voiceIcon('play')+'</button>'+
  '<div class="neis-circle-voice-preview-track">'+
  '<div class="neis-circle-voice-wave" data-circle-preview-wave>'+bars('preview-'+session.durationMs,34)+'</div>'+
  '<input class="neis-circle-voice-seek" type="range" min="0" max="1000" step="1" value="0" data-circle-preview-seek aria-label="'+tr('Seek preview','تقديم أو إرجاع المعاينة')+'"></div>'+
  '<time class="neis-circle-voice-preview-time" data-circle-preview-time>'+timeText(session.durationMs)+'</time></div>'+
  '<div class="neis-circle-voice-actions"><button type="button" class="neis-circle-voice-redo" data-circle-voice-redo aria-label="'+tr('Record again','إعادة التسجيل')+'" title="'+tr('Record again','إعادة التسجيل')+'">'+voiceIcon('mic')+'</button><button type="button" class="neis-circle-voice-send" data-circle-voice-send aria-label="'+tr('Send','إرسال')+'" title="'+tr('Send','إرسال')+'">'+voiceIcon('send')+'</button></div>';
 const audio=new Audio(session.objectUrl);
 audio.preload='metadata';
 session.audio=audio;
 preview=session;
 setBusy(true);
 const play=p.querySelector('[data-circle-preview-play]');
 const seek=p.querySelector('[data-circle-preview-seek]');
 const time=p.querySelector('[data-circle-preview-time]');
 const update=()=>{
  const duration=Number.isFinite(audio.duration)?audio.duration*1000:session.durationMs;
  const current=(audio.currentTime||0)*1000;
  seek.value=String(Math.round(duration?current/duration*1000:0));
  time.textContent=timeText(session.durationMs);
 };
 audio.addEventListener('timeupdate',update);
 audio.addEventListener('ended',()=>{play.innerHTML=voiceIcon('play');audio.currentTime=0;update()});
 play.onclick=async()=>{
  if(audio.paused){try{await audio.play();play.innerHTML=voiceIcon('pause')}catch(_){toast('Could not play the preview.','تعذّر تشغيل المعاينة.')}}else{audio.pause();play.innerHTML=voiceIcon('play')}
 };
 seek.oninput=()=>{if(Number.isFinite(audio.duration))audio.currentTime=Number(seek.value)/1000*audio.duration};
 p.querySelector('[data-circle-voice-discard]').onclick=()=>resetPreview(session);
 p.querySelector('[data-circle-voice-redo]').onclick=async()=>{
  resetPreview(session);
  await startRecording(session.form,session.button,session.panel);
 };
 p.querySelector('[data-circle-voice-send]').onclick=()=>void sendVoice(session);
 applyComposerLayout(session.form,p,'preview');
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
 const session={form,button,panel,stream,recorder,chunks:[],mime:format.base,startAt:performance.now(),durationMs:0,timer:null,blob:null,objectUrl:null,audio:null,detachTimeout:null};
 active=session;
 updateRecordButton(button,true);
 renderRecording(session);
 setBusy(true);
 session.timer=setInterval(()=>{
  if(active!==session)return;
  const elapsed=performance.now()-session.startAt;
  const time=panel.querySelector('[data-circle-voice-timer]');
  if(time)time.textContent=timeText(elapsed);
  if(elapsed>=MAX_DURATION)stopRecording(session);
 },250);
 recorder.addEventListener('dataavailable',event=>{if(event.data?.size)session.chunks.push(event.data)});
 recorder.addEventListener('error',()=>{if(active===session){toast('Recording stopped because of an audio error.','توقف التسجيل بسبب خطأ في الصوت.');cancelRecording(session)}});
 recorder.addEventListener('stop',()=>{
  if(active!==session)return;
  if(session.timer)clearInterval(session.timer);
  cleanupStream(session.stream);
  session.durationMs=Math.min(MAX_DURATION,Math.max(0,performance.now()-session.startAt));
  session.blob=new Blob(session.chunks,{type:format.base});
  session.chunks=[];
  active=null;
  updateRecordButton(session.button,false);
  if(session.detachTimeout)clearTimeout(session.detachTimeout);
  session.detachTimeout=null;
  if(session.durationMs<250||session.blob.size<1000){
   session.panel.className='neis-circle-voice-composer hidden';session.panel.innerHTML='';
   setBusy(false);
   toast('The recording is too short. Try again.','التسجيل قصير جدًا. حاول مرة أخرى.');
   return;
  }
  if(session.blob.size>MAX_BYTES){
   session.panel.className='neis-circle-voice-composer hidden';session.panel.innerHTML='';
   setBusy(false);
   toast('This recording is too large. Record a shorter message.','حجم التسجيل كبير جدًا. سجّل رسالة أقصر.');
   return;
  }
  session.objectUrl=URL.createObjectURL(session.blob);
  renderPreview(session);
 });
 try{recorder.start(500)}
 catch(_){cancelRecording(session);toast('Could not start recording.','تعذّر بدء التسجيل.')}
}
function stopRecording(session=active){
 if(!session||active!==session)return;
 if(session.recorder?.state==='recording'){
  try{session.recorder.stop()}catch(_){cancelRecording(session)}
 }
}
function cancelRecording(session=active){
 if(!session)return;
 if(session.timer)clearInterval(session.timer);
 active=null;
 try{if(session.recorder?.state==='recording')session.recorder.stop()}catch(_){}
 cleanupStream(session.stream);
 session.chunks=[];
 restoreComposerLayout(session.form);
 session.form?.classList.remove('neis-circle-voice-composing');
 session.panel.className='neis-circle-voice-composer hidden';session.panel.innerHTML='';
 updateRecordButton(session.button,false);
 setBusy(false);
}
async function sendVoice(session){
 if(!session?.blob||preview!==session||session.sending)return;
 const send=session.panel.querySelector('[data-circle-voice-send]');
 session.sending=true;
 if(send){send.disabled=true;send.textContent=tr('Sending…','جارٍ الإرسال…')}
 try{
  await window.NEISCircleVoiceChatBridge.sendVoiceMessage({
   blob:session.blob,
   durationMs:session.durationMs,
   mimeType:session.mime
  });
  resetPreview(session);
  toast('Voice message sent.','تم إرسال الرسالة الصوتية.');
 }catch(error){
  console.warn('[NEIS Circle voice send]',String(error?.message||error).slice(0,140));
  session.sending=false;
  if(send){send.disabled=false;send.innerHTML=tr('Send','إرسال')+' <span aria-hidden="true">➤</span>'}
  toast('Could not send the voice message. Check your connection and try again.','تعذّر إرسال الرسالة الصوتية. تحقق من الاتصال وحاول مرة أخرى.');
 }
}
function adoptDetachedSession(session,form,isRecording){
 if(!session||!form||session.form===form)return;
 restoreComposerLayout(session.form);
 const placeholder=form.querySelector('.neis-circle-voice-composer[data-circle-voice-panel]');
 if(placeholder&&placeholder!==session.panel)placeholder.remove();
 if(session.panel)form.insertBefore(session.panel,form.firstChild);
 session.form=form;
 session.button=form.querySelector('[data-circle-voice-record]');
 form.classList.add('neis-circle-voice-composing');
 updateRecordButton(session.button,isRecording);
 applyComposerLayout(form,session.panel,isRecording?'recording':'preview');
 if(session.detachTimeout)clearTimeout(session.detachTimeout);
 session.detachTimeout=null;
 setBusy(true);
}
function deferDetachedSessionCleanup(session,isRecording){
 if(!session||session.detachTimeout)return;
 session.detachTimeout=setTimeout(()=>{
  session.detachTimeout=null;
  if(isRecording&&active===session&&!session.form?.isConnected)cancelRecording(session);
  if(!isRecording&&preview===session&&!session.form?.isConnected)resetPreview(session);
 },1800);
}
function normalizeLegacyPanel(form){
 if(!form)return null;
 // Prefer a visible active recorder over V4's own hidden empty placeholder.
 // A legacy recorder can be inserted after V4 initially bound the form.
 const activeSelector='.neis-circle-voice-composer.is-recording:not(.hidden),.neis-circle-voice-composer.is-preview:not(.hidden)';
 const panelSelector='.neis-circle-voice-composer.is-recording,.neis-circle-voice-composer.is-preview,.neis-circle-voice-composer[data-circle-voice-panel]';
 const scope=form.closest('.circle-panel.circle-chat,.circle-chat,.dm-like-circle-chat')||form.parentElement;
 const activePanel=scope?[...scope.querySelectorAll(activeSelector)].find(node=>node!==form):null;
 const siblingPanel=form.previousElementSibling?.matches(activeSelector)?form.previousElementSibling:null;
 let panel=activePanel||siblingPanel||form.querySelector(panelSelector)||scope?.querySelector(panelSelector)||null;
 // Old reply previews or wrappers can sit between the legacy recorder and the form.
 // Adopt the active card into the form so the production V4 layout owns its width and alignment.
 if(panel&&panel.parentElement!==form)form.insertBefore(panel,form.firstChild);
 if(!panel)return null;
 // Remove V4's empty placeholder; otherwise the stale node could be selected again on the next scan.
 const emptyPlaceholder=form.querySelector('.neis-circle-voice-composer[data-circle-voice-panel]:not(.is-recording):not(.is-preview)');
 if(emptyPlaceholder&&emptyPlaceholder!==panel)emptyPlaceholder.remove();
 const recording=panel.classList.contains('is-recording'),previewing=panel.classList.contains('is-preview');
 if(!recording&&!previewing)return panel;
 if(panel.dataset.recorderVersion==='v4'){
  applyComposerLayout(form,panel,recording?'recording':'preview');
  return panel;
 }
 panel.classList.remove('hidden');panel.dataset.circleVoicePanel='1';panel.dataset.recorderVersion='v4-compat';
 const important=(node,styles)=>{if(!node)return;for(const [key,value] of Object.entries(styles))node.style.setProperty(key,value,'important')};
 applyComposerLayout(form,panel,recording?'recording':'preview');
 if(recording){
  important(panel,{'display':'grid','grid-template-columns':'30px max-content minmax(48px,1fr) 34px','grid-template-rows':'40px','align-items':'center','justify-items':'center','column-gap':'10px','row-gap':'0','min-height':'58px','height':'58px'});
  const cancel=panel.querySelector('.neis-circle-voice-cancel,[data-circle-voice-cancel]'),stop=panel.querySelector('[data-circle-voice-stop]'),live=panel.querySelector('.neis-circle-voice-live'),wave=panel.querySelector('.neis-circle-voice-record-wave'),actions=panel.querySelector('.neis-circle-voice-actions');
  if(cancel){if(!cancel.querySelector('svg'))cancel.innerHTML=voiceIcon('trash');const label=tr('Discard recording','حذف التسجيل');cancel.setAttribute('aria-label',label);cancel.title=label;important(cancel,{'grid-column':'1','grid-row':'1','display':'grid','place-items':'center','width':'30px','height':'30px','min-width':'30px','padding':'0','border-radius':'50%'});}
  if(live)important(live,{'grid-column':'2','grid-row':'1','display':'flex','align-items':'center','justify-content':'center','gap':'6px','width':'auto','min-width':'max-content','font-size':'12px','white-space':'nowrap'});
  if(wave)important(wave,{'grid-column':'3','grid-row':'1','display':'flex','align-items':'center','justify-content':'space-between','gap':'3px','width':'100%','min-width':'0','height':'28px','overflow':'hidden'});
  if(actions){
   important(actions,{'display':'flex','margin':'0','padding':'0'});
   if(cancel&&cancel.parentElement!==panel)panel.insertBefore(cancel,live||wave||actions);
   if(stop&&stop.parentElement!==actions)actions.appendChild(stop);
  }
  if(stop){if(!stop.querySelector('svg'))stop.innerHTML=voiceIcon('stop');const label=tr('Stop recording','إيقاف التسجيل');stop.setAttribute('aria-label',label);stop.title=label;important(stop,{'grid-column':'4','grid-row':'1','display':'grid','place-items':'center','width':'34px','height':'34px','min-width':'34px','padding':'0','border-radius':'50%'});}
 }else{
  const main=panel.querySelector('.neis-circle-voice-preview-main'),actions=panel.querySelector('.neis-circle-voice-actions');
  important(panel,{'display':'flex','align-items':'center','gap':'10px','min-height':'68px','height':'auto'});
  if(main)important(main,{'display':'flex','flex':'1 1 auto','min-width':'0','gap':'10px','align-items':'center'});
  if(actions)important(actions,{'display':'flex','flex':'0 0 auto','gap':'6px','align-items':'center'});
  const play=panel.querySelector('[data-circle-preview-play]'),redo=panel.querySelector('[data-circle-voice-redo]'),send=panel.querySelector('[data-circle-voice-send]'),discard=panel.querySelector('[data-circle-voice-discard]');
  for(const [node,iconName,label] of [[play,'play',tr('Play preview','تشغيل المعاينة')],[redo,'mic',tr('Record again','إعادة التسجيل')],[send,'send',tr('Send voice message','إرسال الرسالة الصوتية')],[discard,'trash',tr('Discard recording','حذف التسجيل')]])if(node){if(!node.querySelector('svg'))node.innerHTML=voiceIcon(iconName);node.setAttribute('aria-label',label);node.title=label;important(node,{'display':'grid','place-items':'center','width':'34px','height':'34px','min-width':'34px','padding':'0','border-radius':'50%'});}
 }
 // Re-apply the compact card after converting legacy markup.
 applyComposerLayout(form,panel,recording?'recording':'preview');
 setBusy(true);return panel;
}
function scan(){
 const form=document.querySelector('#circleChatForm');
 if(form){normalizeLegacyPanel(form);bindForm(form);}
 if(active&&!active.form.isConnected){
  if(form)adoptDetachedSession(active,form,true);
  else deferDetachedSessionCleanup(active,true);
 }
 if(preview&&!preview.form.isConnected){
  if(form)adoptDetachedSession(preview,form,false);
  else deferDetachedSessionCleanup(preview,false);
 }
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
window.addEventListener('beforeunload',event=>{
 if(active||preview||window.__NEISCircleVoiceBusy===true){event.preventDefault();event.returnValue='';return '';}
});
window.addEventListener('pagehide',()=>{
 if(active)cancelRecording(active);
 if(preview)resetPreview(preview);
});
window.NEISCircleVoiceRecorderV4={version:'4.0',scan};
})();