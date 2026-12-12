import assert from 'node:assert/strict';
import fs from 'node:fs';
import {chromium} from 'playwright';

const voice=fs.readFileSync('scripts/circle-voice-messages-v1.js','utf8');
const legacyV2=fs.readFileSync('scripts/circle-chat-controls-v2.js','utf8');
const legacyV3=fs.readFileSync('scripts/circle-chat-voice-record-only-v3.js','utf8');
const controls=fs.readFileSync('scripts/neis-circle-voice-recorder-20261201-v4.js','utf8');
const dictation=fs.readFileSync('scripts/neis-chat-dictation-external-20261201-v4.js','utf8');
const social=fs.readFileSync('scripts/05-social.js','utf8');
const conversationData=fs.readFileSync('scripts/social/conversation-data-v179.js','utf8');
const index=fs.readFileSync('index.html','utf8');
const css=fs.readFileSync('styles/neis-circle-voice-recorder-20261201-v4.css','utf8');
const migration=fs.readFileSync('supabase/migrations/20261201140000_circle_voice_messages_private_storage.sql','utf8');
assert.equal(index.split('scripts/circle-voice-messages-v1.js').length-1,1);
assert.equal(index.split('scripts/neis-circle-voice-recorder-20261201-v4.js').length-1,1);
assert.equal(index.split('scripts/neis-chat-dictation-external-20261201-v4.js').length-1,1);
assert.equal(index.split('styles/neis-circle-voice-recorder-20261201-v4.css').length-1,1);
const stylesheetLinks=[...index.matchAll(/<link\b[^>]*>/g)].filter(match=>/rel=["']stylesheet["']/.test(match[0]));
assert.equal(stylesheetLinks.filter(match=>match[0].includes('styles/neis-circle-voice-recorder-20261201-v4.css')).length,1,'the V4 recorder stylesheet must be loaded exactly once; the guarded OVH hotfix promotes it to the final stylesheet after later body stylesheets');
assert.ok(legacyV2.includes('function bindForm(form){return;'),'V2 legacy recorder must not mount');
assert.ok(legacyV3.includes('function bindForm(form){return;'),'V3 legacy recorder must not mount');
const activeRender=social.slice(social.indexOf('render=function(){'),social.indexOf('function openFullImage',social.indexOf('render=function(){')));
assert.match(activeRender,/__NEISCircleVoiceBusy===true&&state\.view==='circle-detail'&&state\.circleTab==='chat'/,'same-route rerenders must defer while Circle recording/preview is active');
assert.ok(social.includes('window.__NEISFlushCircleVoiceRender='));
assert.match(social,/const msgs=state\.circleMessages\.filter\(m=>same\(m\.circle_id,c\.id\)&&!m\.deleted_at&&match\(/,'full Circle renders must not include deleted messages');
const circleRealtime=social.slice(social.indexOf('async function handleCircleMessageRealtime'),social.indexOf('function handleMessageReactionRealtime',social.indexOf('async function handleCircleMessageRealtime')));
assert.match(circleRealtime,/event==='UPDATE'&&incoming\.deleted_at/,'soft-delete realtime updates must remove the row from state');
assert.equal(index.split('scripts/social/conversation-data-v179.js').length-1,1);
assert.match(conversationData,/\.is\('deleted_at',null\)/,'initial conversation hydration excludes deleted messages at query time');
assert.match(conversationData,/filter\(message=>!message\.deleted_at&&\(!cleared\|\|/,'initial conversation hydration refuses deleted rows even if returned');
const circleHistorySource=social.slice(social.indexOf('async function loadCircleHistory'),social.indexOf('const dmHistoryLoadedAt'));
assert.match(circleHistorySource,/\.is\('deleted_at',null\)/,'Circle history excludes deleted rows at query time');
assert.match(circleHistorySource,/filter\(message=>!message\.deleted_at\)/,'Circle refresh filters deleted rows before merging');
assert.match(circleHistorySource,/&& !m\.deleted_at|&&!m\.deleted_at/,'Circle refresh cannot preserve a deleted local message');
const dmHistorySource=social.slice(social.indexOf('async function loadConversationHistory'),social.indexOf('function conversationName'));
assert.match(dmHistorySource,/\.is\('deleted_at',null\)/,'DM history excludes deleted rows at query time');
assert.match(dmHistorySource,/filter\(m=>!m\.deleted_at&&\(!cleared\|\|/,'DM refresh refuses deleted rows even if returned');
assert.match(dmHistorySource,/&& !m\.deleted_at|&&!m\.deleted_at/,'DM refresh cannot preserve a deleted local message');
assert.ok(!index.includes('scripts/chat-voice-v1.js'));
assert.ok(!index.includes('scripts/circle-chat-controls-v2.js'));
assert.ok(!index.includes('scripts/circle-chat-voice-record-only-v3.js'));
assert.ok(!index.includes('scripts/chat-voice-non-circle-v2.js'));
assert.ok(!index.includes('styles/circle-chat-voice-record-only-v3.css'));
assert.ok(index.indexOf('scripts/circle-voice-messages-v1.js')<index.indexOf('scripts/neis-circle-voice-recorder-20261201-v4.js'));
assert.ok(index.indexOf('scripts/neis-chat-dictation-external-20261201-v4.js')<index.indexOf('scripts/neis-circle-voice-recorder-20261201-v4.js'));
assert.ok(controls.includes('window.NEISCircleVoiceChatBridge.sendVoiceMessage'));
assert.ok(controls.includes('NEISCircleVoiceRecorderV4'));
assert.ok(css.includes('.neis-circle-voice-trigger'));
assert.ok(css.includes('.neis-circle-voice-player'));
assert.ok(css.includes(':is(#view,.circle-chat-fullscreen-shell) #circleChatForm.neis-circle-voice-composing'));
assert.ok(css.includes('.neis-circle-voice-preview-track')&&css.includes('.neis-circle-voice-seek'));
assert.ok(!controls.includes('function pauseRecording(')&&!controls.includes('function resumeRecording('));
assert.ok(!controls.includes('read receipt')&&!controls.includes('checkmark'));
assert.ok(css.includes(':is(#view,.circle-chat-fullscreen-shell) #circleChatForm.neis-circle-voice-composing'));
assert.ok(css.includes('opacity:0!important')&&css.includes('.neis-circle-voice-preview-track'));
assert.ok(css.includes('html[data-theme="dark"] :is(#view,.circle-chat-fullscreen-shell) #circleChatFlow .chat-message.mine'));
assert.ok(css.includes(':is(#view,.circle-chat-fullscreen-shell) #circleChatFlow .bubble:has(.neis-circle-voice-player)'));
assert.ok(css.includes('transform:translateY(-6px)!important'),'sent waveform bars are raised above the progress rail');
assert.ok(css.includes('height:50px!important;')&&css.includes('height:32px!important;'),'sent player reserves vertical space between waveform and timeline');
assert.ok(css.includes('bottom:2px!important;')&&css.includes('height:2px!important;'),'sent player progress rail is separated beneath the waveform');
assert.ok(css.includes('width:min(420px,calc(100% - 16px))!important;'),'active recording card is capped at 420px and remains responsive');
assert.ok(css.includes(':is(#view,.circle-chat-fullscreen-shell) #circleChatForm .neis-circle-voice-composer.is-recording{'),'active recording has its own dedicated layout rather than inheriting preview sizing');
assert.ok(css.includes('grid-template-rows:minmax(0,1fr)!important;'),'active recording controls stay on one row');
assert.ok(css.includes('.neis-circle-voice-live b{')&&css.includes('display:inline!important;'),'the active Recording label remains visible');
assert.ok(css.includes(':is(#view,.circle-chat-fullscreen-shell) #circleChatForm .neis-circle-voice-composer.is-preview{')&&css.includes('width:min(460px,calc(100% - 16px))!important;')&&css.includes('flex-wrap:nowrap!important;'),'stopped preview uses the responsive wide single-row layout');
assert.ok(css.includes('left:50%!important;')&&css.includes('right:auto!important;'),'active recording card is centered rather than docked to an edge');
assert.ok(css.includes('grid-template-columns:30px max-content minmax(0,1fr) 34px!important;'),'Circle recorder uses one compact horizontal row');
assert.ok(css.includes(':is(#view,.circle-chat-fullscreen-shell) #circleChatForm .neis-circle-voice-stop{'),'Stop control must keep the original visible recording style in fullscreen.');
assert.ok(css.includes('background:color-mix(in srgb,#dc454b 11%,var(--card,#fff))!important;')&&css.includes('color:#d94349!important;'),'Stop icon must retain its red foreground and contrasting tinted surface.');
assert.ok(css.includes(':is(#view,.circle-chat-fullscreen-shell) #circleChatForm .neis-circle-voice-cancel,'),'Discard control must keep its normal bordered surface in fullscreen.');
assert.ok(css.includes(':is(#view,.circle-chat-fullscreen-shell) #circleChatForm .neis-circle-voice-composer.is-recording{')&&css.includes(':is(#view,.circle-chat-fullscreen-shell) #circleChatForm .neis-circle-voice-composer.is-preview{'),'Recording and preview layouts apply to fullscreen chats too.');
assert.ok(css.includes(':is(#view,.circle-chat-fullscreen-shell) #circleChatForm.neis-circle-voice-composing:has(> .neis-circle-voice-composer.is-recording)')&&css.includes('background:transparent!important;')&&css.includes('box-shadow:none!important;'),'full-width parent form is visually removed while recording');
assert.ok(css.includes(':is(#view,.circle-chat-fullscreen-shell) #circleChatForm.neis-circle-voice-composing:has(> .neis-circle-voice-composer.is-recording)')&&css.includes('border:0!important;')&&css.includes('outline:0!important;')&&css.includes('border-radius:0!important;'),'full-width parent form border is removed while recording');
assert.ok(css.includes(':is(#view,.circle-chat-fullscreen-shell) #circleChatForm .neis-circle-voice-composer.is-recording{')&&css.includes(':is(#view,.circle-chat-fullscreen-shell) #circleChatForm .neis-circle-voice-composer.is-preview{'),'recording and preview cards each have dedicated compact layouts');
assert.ok(controls.includes('function normalizeLegacyPanel(form){'),'V4 actively adopts the actual legacy sibling recorder panel');
assert.ok(controls.includes("const currentPanel=form.querySelector('.neis-circle-voice-composer[data-circle-voice-panel]')||form.querySelector('.neis-circle-voice-composer.is-recording,.neis-circle-voice-composer.is-preview')||panel;"),'the microphone resolves the adopted current panel after composer replacement');
assert.ok(controls.includes("session.panel.className='neis-circle-voice-composer hidden'"),'discarding a preview removes preview-specific CSS state and hides the neutral placeholder');
assert.ok(controls.includes('session.blob=null')&&controls.includes('session.objectUrl=null')&&controls.includes('session.audio=null'),'discarding a preview clears Blob, URL and audio state');
assert.ok(voice.includes('function ensurePlaybackEntry(card){')&&voice.includes('function voiceDuration(card,audio){'),'sent voice seeking initializes paused players and falls back to stored durations');
assert.ok(voice.includes('audio.durationchange')||voice.includes("'durationchange'"),'voice seeking retries when media duration metadata changes');
assert.ok(css.includes('pointer-events:auto!important;')&&css.includes('touch-action:pan-y!important;'),'sent voice progress range keeps an interactive touch/mouse hit area');
assert.ok(controls.includes("if(!stop.querySelector('svg'))stop.innerHTML=voiceIcon('stop');"),'legacy text Stop control is converted to the V4 icon without detaching its handler');
assert.ok(controls.includes("'grid-template-columns':'30px max-content minmax(0,1fr) 34px'"),'legacy panel uses a horizontal grid without a fixed minimum-width waveform track');
assert.ok(controls.includes("const panelWidth=recording?'min(420px, calc(100% - 16px))':'min(460px, calc(100% - 16px))'"),'recording and preview use their dedicated responsive widths');
assert.ok(controls.includes("'left':'50%'"),'recorder controller centers the active recording panel');
assert.ok(voice.includes('data-circle-voice-wave'));
assert.ok(voice.includes('data-circle-voice-seek'),'the existing accessible range control remains functional under the waveform');
assert.ok(voice.includes('entry.pendingSeek=target')&&voice.includes('applyPendingSeek(entry)'),'seek input stores and applies scrub targets across asynchronous media loading');
assert.ok(controls.includes("form.querySelector('.neis-voice-controls')?.remove()"));
assert.ok(!controls.includes('Convert speech to text'));
assert.ok(!dictation.includes('"circleChatInput"'),'Circle Chat is no longer a speech-to-text target');
assert.ok(dictation.includes('"liveChatInput"')&&dictation.includes('"magnusInput"'),'non-Circle dictation targets are preserved');
assert.ok(dictation.includes('chat-voice-transcribe'));
assert.ok(voice.includes('window.NEISCircleVoiceMessages='));
assert.ok(voice.includes('function mountComposer(){return;}'),'legacy text-button recorder must remain disabled');
assert.ok(controls.includes('function adoptDetachedSession('),'active recording sessions must survive Circle form replacement');
assert.ok(controls.includes("window.addEventListener('beforeunload'"),'browser refresh must be guarded while a voice recording or preview is active');
assert.ok(controls.includes('window.__NEISCircleVoiceBusy===true'),'the refresh guard also protects recorder sessions owned by a legacy controller');
assert.ok(social.includes('window.NEISCircleVoiceChatBridge={'));
assert.ok(social.includes("sb.storage.from('circle-audio').upload"));
assert.ok(social.includes("sb.from('circle_messages').insert"));
assert.ok(social.includes('createSignedUrl(path,600)'));
assert.ok(social.includes('window.__NEISCircleVoiceBusy===true'));
assert.equal(migration.split('AND name ~*').length-1,3,'storage policies remain scoped to exact UUID audio paths');
assert.ok(migration.includes('neis_circle_audio_select_members_v1'));

const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']});
try {
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setContent(`
  <main id="view">
   <form id="liveChatForm"><textarea id="liveChatInput"></textarea><button type="submit" data-chat-send>Send</button></form>
   <section class="circle-panel circle-chat dm-like-circle-chat">
    <div class="chat-head circle-chat-head">Circle</div>
    <div class="chat-flow" id="circleChatFlow"></div>
    <form class="chat-form" id="circleChatForm">
     <button type="button" class="chat-emoji-toggle" data-chat-emoji-toggle="circle">☺</button>
     <textarea id="circleChatInput"></textarea>
     <button type="submit" data-chat-send>Send</button>
    </form>
   </section>
  </main>
 `);
 await page.evaluate(()=>{document.documentElement.dataset.theme='light';document.documentElement.dir='ltr'});
 await page.addStyleTag({path:'styles/app.css'});
 await page.addStyleTag({path:'styles/mobile-v30.css'});
 await page.addStyleTag({path:'styles/neis-circle-voice-recorder-20261201-v4.css'});
 await page.evaluate(()=>{
  Object.defineProperty(window,'isSecureContext',{configurable:true,value:true});
  window.AudioContext=undefined;window.webkitAudioContext=undefined;
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>({getTracks:()=>[{stop(){},addEventListener(){}}]})}});
  window.__recorders=[];window.__sent=[];window.__signed=[];window.__dictationCalls=0;window.__audioInstances=[];window.__flushCalls=0;window.__fakeAudioDuration=3;window.__createdVoiceObjectUrls=[];window.__revokedVoiceObjectUrls=[];window.__NEISFlushCircleVoiceRender=()=>{window.__flushCalls++;return true};
  const nativeCreateObjectURL=URL.createObjectURL.bind(URL),nativeRevokeObjectURL=URL.revokeObjectURL.bind(URL);
  URL.createObjectURL=blob=>{const url=nativeCreateObjectURL(blob);window.__createdVoiceObjectUrls.push(url);return url};
  URL.revokeObjectURL=url=>{window.__revokedVoiceObjectUrls.push(url);return nativeRevokeObjectURL(url)};
  class Recorder {
   static isTypeSupported(t){return ['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg;codecs=opus'].includes(t)}
   constructor(stream,options={}){this.mimeType=options.mimeType||'audio/webm';this.state='inactive';this.events={};this.ondataavailable=null;this.onstop=null;window.__recorders.push(this)}
   addEventListener(k,f){(this.events[k]??=[]).push(f)}
   emit(k,e){for(const f of this.events[k]||[])f(e)}
   start(){this.state='recording'}
   pause(){if(this.state==='recording')this.state='paused'}
   resume(){if(this.state==='paused')this.state='recording'}
   requestData(){
    if(!['recording','paused'].includes(this.state))return;
    setTimeout(()=>{
     const data=new Blob([new Uint8Array(2400)],{type:this.mimeType.split(';')[0]});
     this.emit('dataavailable',{data});
    },0);
   }
   stop(){
    if(!['recording','paused'].includes(this.state))return;
    this.state='inactive';
    setTimeout(()=>{
     const data=new Blob([new Uint8Array(2400)],{type:this.mimeType.split(';')[0]});
     const event={data};
     this.ondataavailable?.(event);this.emit('dataavailable',event);
     const stopped={};this.onstop?.(stopped);this.emit('stop',stopped);
    },0);
   }
  }
  window.MediaRecorder=Recorder;
  class FakeAudio {
   constructor(src){this.src=src;this.paused=true;this.currentTime=0;this.duration=window.__fakeAudioDuration??3;this.readyState=1;this.events={};this.playbackRate=1;this.loadCalls=0;window.__audioInstances.push(this)}
   addEventListener(k,f){(this.events[k]??=[]).push(f)}
   emit(k){for(const f of this.events[k]||[])f()}
   play(){this.paused=false;this.playCalls=(this.playCalls||0)+1;return Promise.resolve()}
   pause(){this.paused=true}
   removeAttribute(name){if(name==='src')this.src=''}
   load(){this.loadCalls++}
  }
  window.Audio=FakeAudio;
  window.NEISCircleVoiceChatBridge={
   sendVoiceMessage:async x=>window.__sent.push(x),
   createPlaybackUrl:async p=>{window.__signed.push(p);return 'https://example.invalid/audio'},
   removeAttachment:async()=>true
  };
  window.supabaseClient={functions:{invoke:async(name,{body})=>{
   window.__dictationCalls++;
   if(name!=='chat-voice-transcribe'||!body?.audio)throw new Error('Invalid transcription request');
   return {data:{text:'recognized words'},error:null};
  }}};
  window.toast=()=>{};
 });

 // Load the standard bilingual transcription module: it must keep Live Chat, but skip Circle Chat.
 await page.addScriptTag({path:'scripts/neis-chat-dictation-external-20261201-v4.js'});
 await page.waitForSelector('#liveChatForm .neis-voice-controls .neis-voice-mic');
 assert.equal(await page.locator('#circleChatForm .neis-voice-controls').count(),0);
 await page.addScriptTag({path:'scripts/circle-chat-controls-v2.js'});
 await page.addScriptTag({path:'scripts/circle-chat-voice-record-only-v3.js'});
 assert.equal(await page.locator('#circleChatForm .neis-circle-voice-composer').count(),0,'legacy recorder bundles must never create the old composer UI');
 await page.addScriptTag({path:'scripts/circle-voice-messages-v1.js'});
 await page.addScriptTag({path:'scripts/neis-circle-voice-recorder-20261201-v4.js'});
 const record=page.locator('#circleChatForm [data-circle-voice-record]');
 await record.waitFor();
 assert.equal(await record.count(),1);
 assert.equal(await page.locator('#circleChatForm .neis-voice-controls').count(),0);
 assert.equal(await page.locator('#circleChatForm .neis-circle-dictation').count(),0);
 assert.equal(await page.locator('#circleChatForm button[data-circle-voice-record] svg').count(),1);
 assert.equal(await page.locator('#liveChatForm .neis-voice-controls .neis-voice-mic').count(),1);

 // The single Circle microphone survives dynamic composer recreation.
 await page.locator('#circleChatForm').evaluate(form=>{
  const replacement=document.createElement('form');
  replacement.id='circleChatForm';replacement.className='chat-form';
  replacement.innerHTML='<button type="button" class="chat-emoji-toggle" data-chat-emoji-toggle="circle">☺</button><textarea id="circleChatInput"></textarea><button type="submit" data-chat-send>Send</button>';
  form.replaceWith(replacement);
 });
 await page.waitForFunction(()=>document.querySelectorAll('#circleChatForm [data-circle-voice-record]').length===1);
 assert.equal(await page.locator('#circleChatForm .neis-voice-controls').count(),0);
 const micRestingStyle=await page.locator('#circleChatForm [data-circle-voice-record]').evaluate(el=>{const s=getComputedStyle(el);return {width:s.width,height:s.height,borderRadius:s.borderRadius,background:s.backgroundColor,color:s.color}});
 const defaultComposerWidth=await page.locator('#circleChatForm').evaluate(el=>el.getBoundingClientRect().width);

 // Original voice-note flow remains record -> stop -> preview -> send.
 await page.locator('#circleChatForm [data-circle-voice-record]').click();
 await page.locator('.neis-circle-voice-composer.is-recording').waitFor();
 await page.waitForTimeout(450);
 const recordingVisual=await page.locator('.neis-circle-voice-composer.is-recording').evaluate(el=>{const s=getComputedStyle(el),wave=getComputedStyle(el.querySelector('.neis-circle-voice-record-wave i')),label=el.querySelector('.neis-circle-voice-live b'),labelStyle=getComputedStyle(label);return {display:s.display,height:s.height,radius:s.borderRadius,background:s.backgroundColor,waveAnimation:wave.animationName,label:label.textContent.trim(),labelVisible:labelStyle.display!=='none'&&label.getBoundingClientRect().width>0}});
 // Replacing Circle's chat form while recording must move the active panel/session, not cancel it.
 await page.locator('#circleChatForm').evaluate(form=>{
  const replacement=document.createElement('form');
  replacement.id='circleChatForm';replacement.className='chat-form';
  replacement.innerHTML='<button type="button" class="chat-emoji-toggle" data-chat-emoji-toggle="circle">☺</button><textarea id="circleChatInput"></textarea><button type="submit" data-chat-send>Send</button>';
  form.replaceWith(replacement);
 });
 await page.waitForFunction(()=>{
  const form=document.querySelector('#circleChatForm'),panel=form?.querySelector('.neis-circle-voice-composer.is-recording');
  const record=form?.querySelector('[data-circle-voice-record]');
  return !!panel&&!!record&&record.getAttribute('aria-pressed')==='true'&&window.__NEISCircleVoiceBusy===true;
 });
 assert.equal(await page.locator('#circleChatForm .neis-circle-voice-composer.is-recording').count(),1);
 assert.equal(await page.locator('#circleChatForm [data-circle-voice-stop]').count(),1);
 assert.equal(await page.evaluate(()=>window.__recorders.at(-1)?.state),'recording','MediaRecorder must remain active after a Circle composer rerender');
 assert.doesNotMatch(await page.locator('#circleChatForm .neis-circle-voice-composer.is-recording').innerText(),/Cancel|Stop/,'the legacy text-button recorder UI must not appear');
 assert.equal(await page.locator('#circleChatForm .neis-circle-voice-composer.is-recording').getAttribute('data-recorder-version'),'v4','the visible active panel must be V4');

 assert.equal(recordingVisual.display,'grid');assert.equal(recordingVisual.height,'56px');assert.equal(recordingVisual.radius,'13px');assert.notEqual(recordingVisual.background,'rgba(0, 0, 0, 0)');assert.equal(recordingVisual.waveAnimation,'neis-circle-record-bars');assert.equal(recordingVisual.label,'Recording');assert.equal(recordingVisual.labelVisible,true,'Recording label stays visible beside its timer');
 await page.setViewportSize({width:1280,height:900});
 const recordingDesktopWidth=await page.locator('.neis-circle-voice-composer.is-recording').evaluate(el=>el.getBoundingClientRect().width);
 assert.ok(recordingDesktopWidth>=419&&recordingDesktopWidth<=420,'recording card uses the compact 420px width on desktop');
 // Prove the stylesheet itself is correct even without the recorder's inline layout styles.
 const cssOnlyRecording=await page.locator('.neis-circle-voice-composer.is-recording').evaluate(panel=>{
  const form=panel.closest('#circleChatForm');
  const nodes=[form,panel,...panel.querySelectorAll('*')];
  const saved=nodes.map(node=>[node,node.getAttribute('style')]);
  try{
   nodes.forEach(node=>node.removeAttribute('style'));
   const r=panel.getBoundingClientRect(),f=form.getBoundingClientRect();
   const selectors=['.neis-circle-voice-cancel','.neis-circle-voice-live','.neis-circle-voice-record-wave','.neis-circle-voice-actions'];
   const parts=selectors.map(selector=>{const node=panel.querySelector(selector),b=node.getBoundingClientRect();return {selector,left:b.left,right:b.right,top:b.top,bottom:b.bottom}});
   const label=panel.querySelector('.neis-circle-voice-live b'),labelRect=label.getBoundingClientRect();
   return {width:r.width,height:r.height,centerOffset:Math.abs((r.left+r.right)/2-(f.left+f.right)/2),position:getComputedStyle(panel).position,columns:getComputedStyle(panel).gridTemplateColumns,labelVisible:getComputedStyle(label).display!=='none'&&labelRect.width>0,parts};
  }finally{
   for(const [node,style] of saved){if(style===null)node.removeAttribute('style');else node.setAttribute('style',style)}
  }
 });
 assert.ok(cssOnlyRecording.width>=419&&cssOnlyRecording.width<=420,'the CSS-only recording card remains 420px on desktop: '+JSON.stringify(cssOnlyRecording));
 assert.equal(cssOnlyRecording.height,'56px'.replace('px','')*1,'the CSS-only recording card stays compact');
 assert.ok(cssOnlyRecording.centerOffset<=1,'the CSS-only recording card is centered');
 assert.equal(cssOnlyRecording.position,'absolute');
 assert.ok(cssOnlyRecording.labelVisible,'the CSS-only recording label remains visible');
 assert.ok(cssOnlyRecording.parts.every(p=>p.right>p.left),'the CSS-only controls remain laid out on one row');

 const recordingDesktopFormWidth=await page.locator('#circleChatForm').evaluate(el=>el.getBoundingClientRect().width);
 assert.ok(recordingDesktopFormWidth>560,'the parent form retains the full chat layout width without becoming the visible card');
  const canonicalDock=await page.locator('#circleChatForm').evaluate(form=>{const card=form.querySelector(':scope > .neis-circle-voice-composer'),r=card.getBoundingClientRect(),f=form.getBoundingClientRect(),fs=getComputedStyle(form),cs=getComputedStyle(card);return {centerOffset:Math.abs((r.left+r.right)/2-(f.left+f.right)/2),formPosition:fs.position,formDisplay:fs.display,cardPosition:cs.position,cardLeft:cs.left,cardRight:cs.right}});
  assert.ok(canonicalDock.centerOffset<=1,'normal V4 recording card is horizontally centered inside its full-width shell');
  assert.equal(canonicalDock.formPosition,'relative');
  assert.equal(canonicalDock.formDisplay,'block');
  assert.equal(canonicalDock.cardPosition,'absolute');
 const recordingDock=await page.locator('.neis-circle-voice-composer.is-recording').evaluate(el=>{const r=el.getBoundingClientRect(),p=el.closest('.circle-panel').getBoundingClientRect();return Math.abs((r.left+r.right)/2-(p.left+p.right)/2)});
 assert.ok(recordingDock<=18,'the recording card is centered within its Circle chat panel');
  await page.setViewportSize({width:390,height:844});
 const recordingMobileWidth=await page.locator('.neis-circle-voice-composer.is-recording').evaluate(el=>el.getBoundingClientRect().width);
 assert.ok(recordingMobileWidth>280&&recordingMobileWidth<=390,'recording card expands to the usable mobile width');
 const recordingMobileFormWidth=await page.locator('#circleChatForm').evaluate(el=>el.getBoundingClientRect().width);
 assert.ok(recordingMobileFormWidth>280&&recordingMobileFormWidth<=390,'the recording form stays within the mobile chat width');
 const recordingButtonsLayout=await page.locator('.neis-circle-voice-composer.is-recording').evaluate(el=>{const p=el.getBoundingClientRect(),selectors=['.neis-circle-voice-cancel','.neis-circle-voice-live','.neis-circle-voice-record-wave','.neis-circle-voice-actions','.neis-circle-voice-stop'];return {panel:{left:p.left,right:p.right,top:p.top,bottom:p.bottom,width:p.width,height:p.height,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth},parts:selectors.flatMap(selector=>[...el.querySelectorAll(selector)].map(node=>{const r=node.getBoundingClientRect();return {selector,left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}}))}});
 const recordingButtonsFit=recordingButtonsLayout.parts.every(r=>r.width>0&&r.left>=recordingButtonsLayout.panel.left-1&&r.right<=recordingButtonsLayout.panel.right+1&&r.top>=recordingButtonsLayout.panel.top-1&&r.bottom<=recordingButtonsLayout.panel.bottom+1)&&recordingButtonsLayout.panel.scrollWidth<=recordingButtonsLayout.panel.clientWidth+1;
 assert.ok(recordingButtonsFit,'recording label, waveform, Cancel, and Stop remain inside the compact horizontal bar: '+JSON.stringify(recordingButtonsLayout));
 await page.evaluate(()=>document.documentElement.dataset.theme='dark');
 const recordingDarkBg=await page.locator('.neis-circle-voice-composer.is-recording').evaluate(el=>getComputedStyle(el).backgroundColor);
 assert.notEqual(recordingDarkBg,recordingVisual.background,'recording panel surface adapts to dark mode');
 await page.evaluate(()=>document.documentElement.dataset.theme='light');
 assert.equal(await page.locator('#circleChatForm.neis-circle-voice-composing > .neis-circle-voice-composer').count(),1);
 assert.equal(await page.locator('body > .neis-circle-voice-composer').count(),0,'the composer is inside Circle Chat input');
 await page.locator('[data-circle-voice-stop]').click();
 await page.locator('.neis-circle-voice-composer.is-preview').waitFor();
 const previewVisual=await page.locator('.neis-circle-voice-composer.is-preview').evaluate(el=>{const s=getComputedStyle(el),seek=el.querySelector('.neis-circle-voice-seek');return {display:s.display,height:s.height,width:el.getBoundingClientRect().width,background:s.backgroundColor,seekOpacity:getComputedStyle(seek).opacity,seekAppearance:getComputedStyle(seek).appearance}});
 assert.equal(previewVisual.display,'flex');assert.equal(previewVisual.height,'56px');assert.ok(previewVisual.width>280&&previewVisual.width<=390,'preview spans the usable mobile width');assert.notEqual(previewVisual.seekOpacity,'0');
 await page.setViewportSize({width:1280,height:900});
 const previewDesktopWidth=await page.locator('.neis-circle-voice-composer.is-preview').evaluate(el=>el.getBoundingClientRect().width);
 assert.ok(previewDesktopWidth>=380&&previewDesktopWidth<=460,'preview keeps its proper desktop width');
 const previewDesktopFormWidth=await page.locator('#circleChatForm').evaluate(el=>el.getBoundingClientRect().width);
 assert.ok(previewDesktopFormWidth>560,'the preview parent retains the full chat layout width');
  const previewDock=await page.locator('#circleChatForm').evaluate(form=>{const card=form.querySelector(':scope > .neis-circle-voice-composer'),r=card.getBoundingClientRect(),f=form.getBoundingClientRect(),cs=getComputedStyle(card);return {centerOffset:Math.abs((r.left+r.right)/2-(f.left+f.right)/2),position:cs.position,left:cs.left,right:cs.right}});
  assert.ok(previewDock.centerOffset<=1,'preview card stays centered in the recording shell');
  assert.equal(previewDock.position,'absolute');
 await page.setViewportSize({width:390,height:844});
 const previewMobileFormWidth=await page.locator('#circleChatForm').evaluate(el=>el.getBoundingClientRect().width);
 assert.ok(previewMobileFormWidth>280&&previewMobileFormWidth<=390,'the preview form stays inside the mobile chat width');
 const previewMobileWidth=await page.locator('.neis-circle-voice-composer.is-preview').evaluate(el=>el.getBoundingClientRect().width);
 assert.ok(previewMobileWidth>280&&previewMobileWidth<=390,'preview spans the usable mobile composer width');
 const previewRow=await page.locator('.neis-circle-voice-composer.is-preview').evaluate(el=>{
  const selectors=['.neis-circle-voice-cancel','.neis-circle-voice-preview-play','.neis-circle-voice-preview-track','.neis-circle-voice-preview-time','.neis-circle-voice-redo','.neis-circle-voice-send'];
  const items=selectors.map(selector=>{const node=el.querySelector(selector),r=node.getBoundingClientRect(),s=getComputedStyle(node);return {selector,left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,flexShrink:s.flexShrink}});
  const track=el.querySelector('.neis-circle-voice-preview-track'),time=el.querySelector('.neis-circle-voice-preview-time');
  return {items,flexWrap:getComputedStyle(el).flexWrap,trackMinWidth:parseFloat(getComputedStyle(track).minWidth),timeWhiteSpace:getComputedStyle(time).whiteSpace};
 });
 assert.equal(previewRow.flexWrap,'nowrap','preview uses one unwrapped horizontal row');
 assert.equal(previewRow.trackMinWidth,0,'waveform/progress track can shrink without pushing into controls');
 assert.equal(previewRow.timeWhiteSpace,'nowrap','duration timer never wraps');
 assert.ok(previewRow.items.every((item,i)=>item.width>0&&(i===2||item.flexShrink==='0')),'buttons and timer keep their size while the waveform track stays flexible');
 assert.equal(previewRow.items[2].flexShrink,'1','the waveform track remains the only shrinkable middle section');
 assert.ok(previewRow.items.every((item,i)=>i===0||item.left>=previewRow.items[i-1].right-1),'delete, play, waveform, timer, mic and send stay separated without overlap');
 assert.ok(previewRow.items[2].width>=45,'waveform/progress receives the available middle width');
 assert.ok(previewRow.items.every(item=>Math.abs((item.top+item.bottom)/2-(previewRow.items[0].top+previewRow.items[0].bottom)/2)<=3),'all preview elements share one aligned row');
 const previewButtonsFit=await page.locator('.neis-circle-voice-composer.is-preview').evaluate(el=>{const p=el.getBoundingClientRect();return [...el.querySelectorAll('button')].every(button=>{const r=button.getBoundingClientRect();return r.width>0&&r.left>=p.left-1&&r.right<=p.right+1&&r.top>=p.top-1&&r.bottom<=p.bottom+1})});
 assert.ok(previewButtonsFit,'preview controls remain visible and contained inside the horizontal bar');
 await page.evaluate(()=>document.documentElement.dataset.theme='dark');
 const previewDarkBg=await page.locator('.neis-circle-voice-composer.is-preview').evaluate(el=>getComputedStyle(el).backgroundColor);
 assert.notEqual(previewDarkBg,previewVisual.background,'preview panel surface adapts to dark mode');
 await page.evaluate(()=>document.documentElement.dataset.theme='light');
 const micAfterPreview=await page.locator('#circleChatForm [data-circle-voice-record]').evaluate(el=>{const s=getComputedStyle(el);return {width:s.width,height:s.height,borderRadius:s.borderRadius,background:s.backgroundColor,color:s.color}});
 assert.deepEqual(micAfterPreview,micRestingStyle,'the microphone button resting appearance must remain unchanged');
 assert.equal(await page.locator('[data-circle-voice-discard] svg').count(),1);
 assert.equal(await page.locator('[data-circle-preview-play] svg').count(),1);
 assert.equal(await page.locator('[data-circle-voice-redo] svg').count(),1);
 assert.equal(await page.locator('[data-circle-voice-send] svg').count(),1);
 assert.equal(await page.locator('.neis-circle-voice-composer').innerText().then(x=>/Voice message preview|Record again|Discard/.test(x)),false);
 // Discard an actively playing preview: the full default input row must return immediately.
 await page.locator('[data-circle-preview-play]').click();
 const discardedPreviewUrl=await page.evaluate(()=>window.__createdVoiceObjectUrls.at(-1));
 const discardedPreviewAudioIndex=await page.evaluate(()=>window.__audioInstances.length-1);
 await page.locator('[data-circle-voice-discard]').click();
 await page.waitForFunction(()=>{
  const form=document.querySelector('#circleChatForm'),panel=form?.querySelector('.neis-circle-voice-composer[data-circle-voice-panel]');
  return !!form&&!form.classList.contains('neis-circle-voice-composing')&&panel?.className==='neis-circle-voice-composer hidden'&&window.__NEISCircleVoiceBusy===false;
 });
 assert.equal(await page.locator('#circleChatForm .neis-circle-voice-composer.is-preview').count(),0,'discard fully removes preview mode');
 assert.equal(await page.locator('#circleChatForm .neis-circle-voice-composer').count(),1,'only the neutral hidden placeholder remains');
 assert.equal(await page.locator('#circleChatForm .neis-circle-voice-composer').getAttribute('class'),'neis-circle-voice-composer hidden');
 assert.equal(await page.locator('#circleChatForm .chat-emoji-toggle').isVisible(),true,'discard restores the emoji control');
 assert.equal(await page.locator('#circleChatForm #circleChatInput').isVisible(),true,'discard restores the full-width message input');
 assert.equal(await page.locator('#circleChatForm [data-circle-voice-record]').isVisible(),true,'discard restores the microphone button');
 assert.equal(await page.locator('#circleChatForm [data-chat-send]').isVisible(),true,'discard restores the normal send button');
 const idleAfterDiscard=await page.locator('#circleChatForm').evaluate(el=>({width:el.getBoundingClientRect().width,position:getComputedStyle(el).position,height:el.getBoundingClientRect().height}));
 assert.ok(Math.abs(idleAfterDiscard.width-defaultComposerWidth)<=1,'discard restores the original full-width composer');
 assert.ok(idleAfterDiscard.height>40,'discard restores the normal composer height');
 const discardedAudio=await page.evaluate(index=>{const audio=window.__audioInstances[index];return {paused:audio.paused,src:audio.src,loadCalls:audio.loadCalls}},discardedPreviewAudioIndex);
 assert.equal(discardedAudio.paused,true,'discard stops preview playback');
 assert.equal(discardedAudio.src,'','discard detaches the preview Blob URL from audio');
 assert.ok(discardedAudio.loadCalls>0,'discard resets the detached audio element');
 assert.ok(await page.evaluate(url=>window.__revokedVoiceObjectUrls.includes(url),discardedPreviewUrl),'discard revokes the preview object URL');
 assert.equal(await page.evaluate(()=>window.__NEISCircleVoiceBusy),false,'discard clears the refresh/busy state');

 // Record again and complete a normal preview -> send flow.
 await page.locator('#circleChatForm [data-circle-voice-record]').click();
 await page.locator('.neis-circle-voice-composer.is-recording').waitFor();
 await page.waitForTimeout(450);
 await page.locator('[data-circle-voice-stop]').click();
 await page.locator('.neis-circle-voice-composer.is-preview').waitFor();
 await page.locator('[data-circle-preview-play]').click();
 await page.locator('[data-circle-voice-send]').click();
 await page.waitForFunction(()=>window.__sent.length===1);
 const sent=await page.evaluate(()=>({size:window.__sent[0].blob.size,duration:window.__sent[0].durationMs,mime:window.__sent[0].mimeType,busy:window.__NEISCircleVoiceBusy,dictationCalls:window.__dictationCalls}));
 assert.ok(sent.size>1200);assert.ok(sent.duration>=400);assert.equal(sent.mime,'audio/webm');assert.equal(sent.busy,false);
 assert.equal(sent.dictationCalls,0,'Circle voice-note recording must never transcribe');
 assert.ok(await page.evaluate(()=>window.__flushCalls>0),'deferred Circle render is flushed after the voice workflow ends');

 const body=await page.evaluate(()=>{const id=n=>n.toString(16).padStart(8,'0')+'-1111-4111-8111-111111111111';return window.NEISCircleVoiceMessages.encodeBody({path:id(1)+'/'+id(2)+'/'+id(3)+'.webm',durationMs:3200,mimeType:'audio/webm',bytes:2400})});
 await page.locator('#circleChatFlow').evaluate((flow,body)=>{flow.innerHTML='<div class="chat-message circle-message mine" data-message-id="5"><span class="bubble"><span class="message-text"></span><time>16:48</time><div class="message-reactions"></div><button type="button" class="message-actions-trigger">•••</button></span></div>';flow.querySelector('.message-text').textContent=body},body);
 await page.waitForSelector('#circleChatFlow .neis-circle-voice-player');
 await page.locator('#circleChatFlow').evaluate((flow,body)=>{const row=document.createElement('div');row.className='chat-message circle-message';row.innerHTML='<span class="bubble"><span class="message-text"></span><time>16:49</time><div class="message-reactions"></div><button type="button" class="message-actions-trigger">•••</button></span>';row.querySelector('.message-text').textContent=body;flow.append(row)},body);
 await page.waitForFunction(()=>document.querySelectorAll('#circleChatFlow .neis-circle-voice-player').length===2);
 const player=page.locator('#circleChatFlow .neis-circle-voice-player').first();
 assert.equal(await player.locator('[data-circle-voice-seek]').count(),1);
 assert.equal(await player.locator('[data-circle-voice-wave]').count(),1);
 assert.equal(await page.locator('#circleChatFlow .bubble > time').first().innerText(),'16:48');
 assert.doesNotMatch(await player.innerText(),/Voice message/i);
 const lightVisual=await page.evaluate(()=>{const own=document.querySelector('#circleChatFlow .chat-message.mine .bubble:has(.neis-circle-voice-player)'),incoming=document.querySelector('#circleChatFlow .chat-message:not(.mine) .bubble:has(.neis-circle-voice-player)'),p=own.querySelector('.neis-circle-voice-player'),track=own.querySelector('.neis-circle-voice-track'),wave=own.querySelector('.neis-circle-voice-wave'),progress=own.querySelector('.neis-circle-voice-progress'),seek=own.querySelector('.neis-circle-voice-seek');return {ownBg:getComputedStyle(own).backgroundColor,incomingBg:getComputedStyle(incoming).backgroundColor,playerDisplay:getComputedStyle(p).display,grid:getComputedStyle(p).gridTemplateColumns,waveDirection:getComputedStyle(wave).direction,waveTransform:getComputedStyle(wave).transform,barTransform:getComputedStyle(wave.querySelector('i')).transform,waveHeight:getComputedStyle(wave).height,trackHeight:getComputedStyle(track).height,progressBottom:getComputedStyle(progress).bottom,progressHeight:getComputedStyle(progress).height,seekTop:getComputedStyle(seek).top,seekHeight:getComputedStyle(seek).height,width:own.getBoundingClientRect().width}});
 assert.notEqual(lightVisual.ownBg,lightVisual.incomingBg,'sender and recipient voice bubbles keep a visual distinction');assert.equal(lightVisual.playerDisplay,'grid');assert.equal(lightVisual.waveDirection,'ltr');assert.equal(lightVisual.waveTransform,'none');assert.equal(lightVisual.barTransform,'matrix(1, 0, 0, 1, 0, -6)');assert.equal(lightVisual.waveHeight,'32px');assert.equal(lightVisual.trackHeight,'50px');assert.equal(lightVisual.progressBottom,'2px');assert.equal(lightVisual.progressHeight,'2px');assert.equal(lightVisual.seekTop,'17px');assert.equal(lightVisual.seekHeight,'33px');assert.ok(lightVisual.width<=340);
 await page.evaluate(()=>document.documentElement.dir='rtl');
 const rtlVoice=await page.locator('#circleChatFlow .chat-message.mine .bubble:has(.neis-circle-voice-player)').evaluate(el=>({direction:getComputedStyle(el.querySelector('.neis-circle-voice-wave')).direction,width:el.getBoundingClientRect().width,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth}));
 assert.equal(rtlVoice.direction,'ltr','waveform fill and playback direction must remain chronological in RTL');assert.ok(rtlVoice.scrollWidth<=rtlVoice.clientWidth+1,'RTL voice bubble has no horizontal overflow');
 await page.evaluate(()=>document.documentElement.dir='ltr');
 await page.evaluate(()=>document.documentElement.dataset.theme='dark');
 const darkVisual=await page.evaluate(()=>{const own=document.querySelector('#circleChatFlow .chat-message.mine .bubble:has(.neis-circle-voice-player)'),incoming=document.querySelector('#circleChatFlow .chat-message:not(.mine) .bubble:has(.neis-circle-voice-player)');return {ownBg:getComputedStyle(own).backgroundColor,incomingBg:getComputedStyle(incoming).backgroundColor,ownColor:getComputedStyle(own).color}});
 assert.notEqual(darkVisual.ownBg,lightVisual.ownBg,'sent bubble surface adapts to dark mode');assert.notEqual(darkVisual.incomingBg,lightVisual.incomingBg,'received bubble surface adapts to dark mode');
 await page.setViewportSize({width:360,height:780});
 const mobileVoiceWidth=await page.locator('#circleChatFlow .chat-message.mine .bubble:has(.neis-circle-voice-player)').evaluate(el=>({width:el.getBoundingClientRect().width,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth}));
 assert.ok(mobileVoiceWidth.width<=296,'sent voice bubble stays within mobile viewport width');assert.ok(mobileVoiceWidth.scrollWidth<=mobileVoiceWidth.clientWidth+1,'sent voice bubble has no horizontal overflow on mobile');
 await page.setViewportSize({width:1280,height:900});
 const desktopVoiceWidth=await page.locator('#circleChatFlow .chat-message.mine .bubble:has(.neis-circle-voice-player)').evaluate(el=>el.getBoundingClientRect().width);
 assert.ok(desktopVoiceWidth<=340,'sent voice bubble remains compact on desktop');
 await page.evaluate(()=>document.documentElement.dataset.theme='light');
 const playControl=player.locator('[data-circle-voice-play]');
 let playback;

 const seekControl=player.locator('[data-circle-voice-seek]');
 const seekBox=await seekControl.boundingBox();
 assert.ok(seekBox&&seekBox.width>100,'seek hit area covers the waveform');
 // Seek before pressing Play and with WebM-style Infinity metadata: stored message duration is authoritative.
 await page.evaluate(()=>{window.__fakeAudioDuration=Infinity});
 await page.mouse.click(seekBox.x+seekBox.width*.75,seekBox.y+seekBox.height/2);
 await page.waitForFunction(()=>window.__audioInstances.length>=3,'scrubbing initializes an audio element even before Play');
 playback=await page.evaluate(()=>({currentTime:window.__audioInstances.at(-1).currentTime,duration:window.__audioInstances.at(-1).duration,range:document.querySelector('#circleChatFlow [data-circle-voice-seek]').value,progress:document.querySelector('#circleChatFlow [data-circle-voice-progress]').style.width}));
 assert.equal(playback.duration,Infinity,'test media reproduces the WebM Infinity metadata edge case');
 assert.ok(Math.abs(playback.currentTime-2.4)<0.15,'first scrub seeks to 75% using the stored 3.2s duration even before playback');
 assert.ok(Number(playback.range)>=730&&Number(playback.range)<=790,'waveform tap lands near the requested position');
 assert.equal(playback.progress,(Number(playback.range)/10)+'%','visual playback progress follows the seek position');
 await playControl.click();
 await page.waitForFunction(()=>window.__audioInstances.at(-1)&&!window.__audioInstances.at(-1).paused,'voice playback to start from a preselected seek position');
 await page.waitForFunction(()=>document.querySelector('#circleChatFlow [data-circle-voice-play]')?.getAttribute('aria-pressed')==='true','playing control state to update');
 playback=await page.evaluate(()=>({paused:window.__audioInstances.at(-1).paused,currentTime:window.__audioInstances.at(-1).currentTime,pressed:document.querySelector('#circleChatFlow [data-circle-voice-play]').getAttribute('aria-pressed'),label:document.querySelector('#circleChatFlow [data-circle-voice-play]').getAttribute('aria-label')}));
 assert.equal(playback.paused,false,'voice playback starts');
 assert.ok(Math.abs(playback.currentTime-2.4)<0.15,'playback starts from the scrubbed position');
 assert.equal(playback.pressed,'true');
 assert.match(playback.label,/Pause|إيقاف مؤقت/);
 await page.evaluate(()=>{const audio=window.__audioInstances.at(-1);audio.currentTime=1.1;audio.emit('timeupdate')});
 playback=await page.evaluate(()=>({range:document.querySelector('#circleChatFlow [data-circle-voice-seek]').value,progress:document.querySelector('#circleChatFlow [data-circle-voice-progress]').style.width}));
 assert.ok(Number(playback.range)>=330&&Number(playback.range)<=360,'timeupdate moves the range thumb while playing');
 assert.ok(Math.abs(parseFloat(playback.progress)-Number(playback.range)/10)<0.1,'timeupdate keeps the visible progress fill aligned with the range thumb');
 await playControl.click();
 playback=await page.evaluate(()=>({paused:window.__audioInstances.at(-1).paused,currentTime:window.__audioInstances.at(-1).currentTime,pressed:document.querySelector('#circleChatFlow [data-circle-voice-play]').getAttribute('aria-pressed'),label:document.querySelector('#circleChatFlow [data-circle-voice-play]').getAttribute('aria-label')}));
 assert.equal(playback.paused,true,'play button pauses the active voice note');
 assert.ok(Math.abs(playback.currentTime-1.1)<0.01,'pausing preserves the current playback position');
 assert.equal(playback.pressed,'false');
 assert.match(playback.label,/Play|تشغيل/);
 await playControl.click();
 await page.waitForFunction(()=>window.__audioInstances.at(-1)&&!window.__audioInstances.at(-1).paused,'paused voice note to resume');
 await page.waitForFunction(()=>document.querySelector('#circleChatFlow [data-circle-voice-play]')?.getAttribute('aria-pressed')==='true','resume control state to update');
 playback=await page.evaluate(()=>({paused:window.__audioInstances.at(-1).paused,currentTime:window.__audioInstances.at(-1).currentTime}));
 assert.equal(playback.paused,false,'the same button resumes playback');
 assert.ok(Math.abs(playback.currentTime-1.1)<0.01,'resume continues from the paused position');
 await player.locator('[data-circle-voice-speed]').click();
 assert.equal(await player.locator('[data-circle-voice-speed]').innerText(),'1.5x');
 const seekBox2=await seekControl.boundingBox();
 await page.mouse.move(seekBox2.x+seekBox2.width*.78,seekBox2.y+seekBox2.height/2);
 await page.mouse.down();
 await page.mouse.move(seekBox2.x+seekBox2.width*.25,seekBox2.y+seekBox2.height/2,{steps:6});
 await page.mouse.up();
 playback=await page.evaluate(()=>({currentTime:window.__audioInstances.at(-1).currentTime,range:document.querySelector('#circleChatFlow [data-circle-voice-seek]').value}));
 assert.ok(Math.abs(playback.currentTime-.8)<0.2,'dragging the waveform backward seeks while playing with Infinity metadata');
 assert.ok(Number(playback.range)>=230&&Number(playback.range)<=270,'drag thumb follows backward scrub');

 // NaN duration also falls back to the stored metadata; timeupdate continues to synchronize the range.
 await page.evaluate(()=>{const audio=window.__audioInstances.at(-1);audio.duration=NaN;audio.emit('durationchange')});
 await page.mouse.click(seekBox2.x+seekBox2.width*.5,seekBox2.y+seekBox2.height/2);
 playback=await page.evaluate(()=>({currentTime:window.__audioInstances.at(-1).currentTime,range:document.querySelector('#circleChatFlow [data-circle-voice-seek]').value}));
 assert.ok(Math.abs(playback.currentTime-1.6)<0.15,'scrubbing with NaN duration uses the stored 3.2s duration');
 await page.evaluate(()=>{const audio=window.__audioInstances.at(-1);audio.currentTime=2;audio.emit('timeupdate')});
 playback=await page.evaluate(()=>({range:document.querySelector('#circleChatFlow [data-circle-voice-seek]').value,progress:document.querySelector('#circleChatFlow [data-circle-voice-progress]').style.width}));
 assert.ok(Number(playback.range)>=610&&Number(playback.range)<=640,'timeupdate keeps the scrubber thumb synchronized');
 assert.equal(playback.progress,(Number(playback.range)/10)+'%','timeupdate keeps the progress fill synchronized');


 // Adopt the real legacy DOM shape (a sibling card with text Cancel / Stop) into V4.
 await page.locator('#circleChatForm').evaluate(form=>{
  const placeholder=form.querySelector('.neis-circle-voice-composer[data-circle-voice-panel]');
  if(!placeholder)throw new Error('expected the hidden V4 placeholder before legacy-panel adoption');
  form.classList.remove('neis-circle-voice-composing');
  const legacy=document.createElement('div');
  legacy.className='neis-circle-voice-composer is-recording';
  // Match the exact production legacy markup: sibling panel, no data-circle-voice-panel marker.
  legacy.innerHTML='<div class="neis-circle-voice-live"><span class="neis-circle-voice-dot"></span><b>Recording</b><time>0:44</time></div><div class="neis-circle-voice-record-wave"><i></i><i></i><i></i></div><div class="neis-circle-voice-actions"><button type="button" class="neis-circle-voice-cancel" data-circle-voice-cancel>Cancel</button><button type="button" class="neis-circle-voice-stop" data-circle-voice-stop>■ Stop</button></div>';
  const reply=document.createElement('div');reply.className='circle-reply-preview';reply.textContent='Reply preview';form.before(legacy,reply);
 });
 await page.evaluate(()=>window.NEISCircleVoiceRecorderV4.scan());
 const adopted=page.locator('#circleChatForm > .neis-circle-voice-composer.is-recording');
 await adopted.waitFor();
 assert.equal(await adopted.getAttribute('data-recorder-version'),'v4-compat','V4 adopts the older sibling recorder panel');
 assert.equal(await page.locator('#circleChatForm > .neis-circle-voice-composer[data-circle-voice-panel]:not(.is-recording):not(.is-preview)').count(),0,'the empty V4 placeholder is removed after adopting a visible legacy panel');
 assert.equal(await adopted.locator('[data-circle-voice-cancel] svg').count(),1,'legacy Cancel becomes the discard icon');
 assert.equal(await adopted.locator('[data-circle-voice-stop] svg').count(),1,'legacy Stop becomes the stop icon');
 assert.doesNotMatch(await adopted.innerText(),/Cancel|Stop/,'legacy text buttons are converted to icon controls');
 assert.match(await adopted.innerText(),/Recording/,'legacy Recording label remains visible');
 const adoptedMetrics=await page.locator('#circleChatForm').evaluate(form=>{const card=form.querySelector(':scope > .neis-circle-voice-composer'),r=card.getBoundingClientRect(),f=form.getBoundingClientRect(),fs=getComputedStyle(form),cs=getComputedStyle(card);return {width:r.width,centerOffset:Math.abs((r.left+r.right)/2-(f.left+f.right)/2),isInside:card.parentElement===form,formWidth:f.width,formBorder:fs.borderTopWidth,formBackground:fs.backgroundColor,formShadow:fs.boxShadow,formPosition:fs.position,cardPosition:cs.position,cardLeft:cs.left,cardRight:cs.right}});
 assert.ok(adoptedMetrics.width>=419&&adoptedMetrics.width<=420,'recording card is constrained to 420px');
 console.log('LEGACY_RECORDER_ALIGNMENT_METRICS',JSON.stringify(adoptedMetrics));
 assert.ok(adoptedMetrics.centerOffset<=1,'legacy recording card is centered inside its full-width composer shell');
 assert.equal(adoptedMetrics.formPosition,'relative','full-width composer shell anchors the compact card');
 assert.equal(adoptedMetrics.cardPosition,'absolute','compact card uses centered positioning');
 assert.ok(adoptedMetrics.isInside,'legacy card is adopted inside the chat form despite the intervening reply preview');
 assert.ok(adoptedMetrics.formWidth>560,'form keeps full layout width without drawing a full-width card');
 assert.equal(adoptedMetrics.formBorder,'0px','full-width parent form border is removed while recording');
 assert.equal(adoptedMetrics.formBackground,'rgba(0, 0, 0, 0)','full-width parent form background is transparent');
 assert.equal(adoptedMetrics.formShadow,'none','full-width parent form shadow is removed');
 // Speech-to-text remains functional on the regular Live Chat composer.
 const liveDictation=page.locator('#liveChatForm .neis-voice-controls .neis-voice-mic');
 await liveDictation.click();
 await page.waitForFunction(()=>document.querySelector('#liveChatForm .neis-voice-mic')?.classList.contains('is-listening'));
 await liveDictation.click();
 await page.waitForFunction(()=>document.querySelector('#liveChatInput')?.value==='recognized words');
 assert.equal(await page.evaluate(()=>window.__dictationCalls),1);
 assert.equal(await page.evaluate(()=>window.__sent.length),1,'speech-to-text outside Circle must not send a voice message');
 assert.equal(errors.length,0,errors.join('; '));
 await page.close();

 // Fullscreen moves the chat form outside #view. The same V4 styles must apply.
 const fullscreenPage=await browser.newPage({viewport:{width:1280,height:900}});
 const fullscreenErrors=[];
 fullscreenPage.on('pageerror',error=>fullscreenErrors.push(error.message));
 await fullscreenPage.setContent(`
  <!doctype html>
  <html lang="en" data-theme="light" dir="ltr">
   <head><meta charset="utf-8"></head>
   <body>
    <main class="circle-chat-fullscreen-shell" style="width:100%;padding:36px">
     <section class="circle-chat-fullscreen-main" style="width:100%;max-width:920px;margin:auto">
      <section class="circle-panel circle-chat dm-like-circle-chat">
       <div class="chat-flow" id="circleChatFlow"></div>
       <form class="chat-form neis-circle-voice-composing" id="circleChatForm" style="width:100%;max-width:850px;margin:16px auto">
        <button type="button" class="neis-circle-voice-trigger" aria-label="Record a voice message"><svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="12" rx="3"></rect><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8"></path></svg></button>
        <div class="neis-circle-voice-composer is-recording" id="fullscreenRecording">
         <button type="button" class="neis-circle-voice-cancel"><svg viewBox="0 0 24 24"><path d="M3 6h18"></path></svg></button>
         <div class="neis-circle-voice-live"><span class="neis-circle-voice-dot"></span><b>Recording</b><time>0:04</time></div>
         <div class="neis-circle-voice-record-wave"><i></i><i></i><i></i><i></i><i></i></div>
         <div class="neis-circle-voice-actions"><button type="button" class="neis-circle-voice-stop"><svg viewBox="0 0 24 24"><rect x="6.5" y="6.5" width="11" height="11" rx="1"></rect></svg></button></div>
        </div>
       </form>
      </section>
     </section>
    </main>
   </body>
  </html>`);
 await fullscreenPage.addStyleTag({path:'styles/app.css'});
 await fullscreenPage.addStyleTag({path:'styles/mobile-v30.css'});
 await fullscreenPage.addStyleTag({path:'styles/neis-circle-voice-recorder-20261201-v4.css'});
 const fullscreenRecording=await fullscreenPage.evaluate(()=>{
  const form=document.querySelector('#circleChatForm'),mic=form.querySelector('.neis-circle-voice-trigger'),card=form.querySelector('.neis-circle-voice-composer'),stop=form.querySelector('.neis-circle-voice-stop'),cancel=form.querySelector('.neis-circle-voice-cancel');
  const style=element=>{const s=getComputedStyle(element),r=element.getBoundingClientRect();return {width:r.width,height:r.height,display:s.display,color:s.color,background:s.backgroundColor,borderColor:s.borderColor}};
  return {mic:style(mic),micSvg:getComputedStyle(mic.querySelector('svg')).stroke,card:style(card),stop:style(stop),cancel:style(cancel),waveAnimation:getComputedStyle(card.querySelector('.neis-circle-voice-record-wave i')).animationName};
 });
 assert.equal(fullscreenRecording.mic.width,36,'fullscreen microphone retains the original 36px size');
 assert.equal(fullscreenRecording.mic.height,36);
 assert.notEqual(fullscreenRecording.mic.color,'rgb(255, 255, 255)','fullscreen mic must not inherit invisible white send-button color');
 assert.notEqual(fullscreenRecording.micSvg,'none','fullscreen microphone SVG remains visible');
 assert.equal(fullscreenRecording.card.display,'grid','fullscreen recording card retains the V4 one-row layout');
 assert.equal(fullscreenRecording.card.height,56);
 assert.equal(fullscreenRecording.stop.width,34);
 assert.equal(fullscreenRecording.stop.height,34);
 assert.equal(fullscreenRecording.stop.color,'rgb(217, 67, 73)','fullscreen Stop icon keeps its contrasting red color');
 assert.notEqual(fullscreenRecording.stop.color,fullscreenRecording.stop.background,'fullscreen Stop icon contrasts with its button surface');
 assert.notEqual(fullscreenRecording.stop.background,'rgba(0, 0, 0, 0)','fullscreen Stop control has its tinted red surface');
 assert.equal(fullscreenRecording.cancel.width,30);
 assert.equal(fullscreenRecording.cancel.height,30);
 assert.notEqual(fullscreenRecording.cancel.background,'rgba(0, 0, 0, 0)','fullscreen discard control keeps its visible soft surface');
 assert.equal(fullscreenRecording.waveAnimation,'neis-circle-record-bars','fullscreen recording waveform keeps its animation');

 await fullscreenPage.locator('#fullscreenRecording').evaluate(card=>{
  card.className='neis-circle-voice-composer is-preview';
  card.innerHTML='<button type="button" class="neis-circle-voice-cancel"><svg viewBox="0 0 24 24"><path d="M3 6h18"></path></svg></button><div class="neis-circle-voice-preview-main"><button type="button" class="neis-circle-voice-preview-play"><svg viewBox="0 0 24 24"><path d="m8 5 11 7-11 7z"></path></svg></button><div class="neis-circle-voice-preview-track"><div class="neis-circle-voice-wave"><i></i><i></i><i></i></div><input class="neis-circle-voice-seek" type="range"></div><time class="neis-circle-voice-preview-time">0:04</time></div><div class="neis-circle-voice-actions"><button type="button" class="neis-circle-voice-redo"><svg viewBox="0 0 24 24"><path d="M5 4v5h5"></path></svg></button><button type="button" class="neis-circle-voice-send"><svg viewBox="0 0 24 24"><path d="m3 11 18-8-7 18-3-7-8-3Z"></path></svg></button></div>';
 });
 const fullscreenPreview=await fullscreenPage.evaluate(()=>{
  const card=document.querySelector('#fullscreenRecording');
  const style=selector=>{const el=card.querySelector(selector),s=getComputedStyle(el),r=el.getBoundingClientRect();return {width:r.width,height:r.height,display:s.display,color:s.color,background:s.backgroundColor}};
  return {card:getComputedStyle(card).display,play:style('.neis-circle-voice-preview-play'),redo:style('.neis-circle-voice-redo'),send:style('.neis-circle-voice-send'),cancel:style('.neis-circle-voice-cancel')};
 });
 assert.equal(fullscreenPreview.card,'flex','fullscreen preview keeps the compact horizontal layout');
 assert.equal(fullscreenPreview.play.width,34);
 assert.equal(fullscreenPreview.redo.width,32);
 assert.equal(fullscreenPreview.send.width,36);
 assert.notEqual(fullscreenPreview.send.background,'rgba(0, 0, 0, 0)','fullscreen Send preview control has its accent surface');
 assert.notEqual(fullscreenPreview.send.color,fullscreenPreview.send.background,'fullscreen Send preview icon contrasts with its accent surface');
 assert.notEqual(fullscreenPreview.redo.color,'rgb(255, 255, 255)','fullscreen Record again icon is not washed out');
 assert.equal(fullscreenErrors.length,0,fullscreenErrors.join('; '));
 await fullscreenPage.close();

 console.log('CIRCLE_SINGLE_MICROPHONE_RECORD_ONLY=PASS');
 console.log('CIRCLE_VOICE_NOTE_RECORD_PREVIEW_SEND_AND_PLAYBACK=PASS');
 console.log('CIRCLE_MICROPHONE_SURVIVES_DYNAMIC_FORM_RENDER=PASS');
 console.log('CIRCLE_TRANSCRIPTION_REMOVED_AND_NON_CIRCLE_DICTATION_PRESERVED=PASS');
 console.log('VOICE_MESSAGES_CIRCLE_ONLY=PASS');
} finally {await browser.close()}
