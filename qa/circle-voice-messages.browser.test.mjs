import assert from 'node:assert/strict';
import fs from 'node:fs';
import {chromium} from 'playwright';

const voice=fs.readFileSync('scripts/circle-voice-messages-v1.js','utf8');
const controls=fs.readFileSync('scripts/neis-circle-voice-recorder-20261201-v5.js','utf8');
const dictation=fs.readFileSync('scripts/neis-chat-dictation-external-20261201-v4.js','utf8');
const social=fs.readFileSync('scripts/05-social.js','utf8');
const index=fs.readFileSync('index.html','utf8');
const css=fs.readFileSync('styles/neis-circle-voice-recorder-20261201-v5.css','utf8');
const migration=fs.readFileSync('supabase/migrations/20261201140000_circle_voice_messages_private_storage.sql','utf8');
assert.equal(index.split('scripts/circle-voice-messages-v1.js').length-1,1);
assert.equal(index.split('scripts/neis-circle-voice-recorder-20261201-v5.js').length-1,1);
assert.equal(index.split('scripts/neis-chat-dictation-external-20261201-v4.js').length-1,1);
assert.equal(index.split('styles/neis-circle-voice-recorder-20261201-v5.css').length-1,1);
assert.ok(!index.includes('scripts/chat-voice-v1.js'));
assert.ok(!index.includes('scripts/circle-chat-controls-v2.js'));
assert.ok(!index.includes('scripts/circle-chat-voice-record-only-v3.js'));
assert.ok(!index.includes('scripts/chat-voice-non-circle-v2.js'));
assert.ok(!index.includes('styles/circle-chat-voice-record-only-v3.css'));
assert.ok(index.indexOf('scripts/circle-voice-messages-v1.js')<index.indexOf('scripts/neis-circle-voice-recorder-20261201-v5.js'));
assert.ok(index.indexOf('scripts/neis-chat-dictation-external-20261201-v4.js')<index.indexOf('scripts/neis-circle-voice-recorder-20261201-v5.js'));
assert.ok(controls.includes('window.NEISCircleVoiceChatBridge.sendVoiceMessage'));
assert.ok(controls.includes('NEISCircleVoiceRecorderV5'));
assert.ok(controls.includes('__neisCircleVoiceRecorderV5'));
assert.ok(controls.includes('boundForms.delete(form)'),'the microphone is restored if the same composer loses its button');
assert.ok(controls.includes('function handleRecordActivation(event)'),'voice-note activation is captured before document handlers');
assert.ok(controls.includes("window.addEventListener('pointerdown',handleRecordActivation,true)"),'voice recording starts before document capture handlers');
assert.ok(controls.includes("window.addEventListener('click',handleRecordActivation,true)"),'keyboard click fallback is registered on window capture');
assert.ok(controls.includes("if(typeof window.PointerEvent!=='function')")||controls.includes("if(typeof window.PointerEvent!== 'function')"),'legacy mouse/touch fallback is limited to browsers without Pointer Events');
assert.ok(controls.includes("event.type==='click'&&event.detail>0"),'compatibility click cannot activate a second time after pointerdown');
assert.ok(controls.includes('event.composedPath()'),'mic activation supports composed and retargeted events');
assert.ok(!controls.includes("form.addEventListener('mousedown'"),'the form does not bind a duplicate mouse activation path');
assert.ok(!controls.includes("form.addEventListener('touchstart'"),'the form does not bind a duplicate touch activation path');
assert.ok(controls.includes('is-requesting'),'the mic shows pending permission feedback');
assert.ok(controls.includes("event.stopImmediatePropagation()"),'legacy document capture cannot swallow Circle recorder activation');
assert.ok(!controls.includes("record.addEventListener('pointerdown'"),'do not cancel pointerdown on the microphone control');
assert.ok(css.includes('.neis-circle-voice-trigger'));
assert.ok(css.includes('.neis-circle-voice-player'));
assert.ok(css.includes('#view #circleChatForm.neis-circle-voice-composing'));
assert.ok(css.includes('.neis-circle-voice-preview-track')&&css.includes('.neis-circle-voice-seek'));
assert.ok(!controls.includes('function pauseRecording(')&&!controls.includes('function resumeRecording('));
assert.ok(!controls.includes('read receipt')&&!controls.includes('checkmark'));
assert.ok(css.includes('#view #circleChatForm.neis-circle-voice-composing'));
assert.ok(css.includes('opacity:0!important')&&css.includes('.neis-circle-voice-preview-track'));
assert.ok(voice.includes('data-circle-voice-wave'));
assert.ok(voice.includes('data-circle-voice-seek'),'the existing accessible range control remains functional under the waveform');
assert.ok(controls.includes("form.querySelector('.neis-voice-controls')?.remove()"));
assert.ok(!controls.includes('Convert speech to text'));
assert.ok(!dictation.includes('"circleChatInput"'),'Circle Chat is no longer a speech-to-text target');
assert.ok(dictation.includes('"liveChatInput"')&&dictation.includes('"magnusInput"'),'non-Circle dictation targets are preserved');
assert.ok(dictation.includes('chat-voice-transcribe'));
assert.ok(voice.includes('window.NEISCircleVoiceMessages='));
assert.ok(social.includes('window.NEISCircleVoiceChatBridge={'));
assert.ok(social.includes("sb.storage.from('circle-audio').upload"));
assert.ok(social.includes("sb.from('circle_messages').insert"));
assert.ok(social.includes('createSignedUrl(path,600)'));
assert.ok(social.includes('window.__NEISCircleVoiceBusy===true'));
assert.ok(social.includes('data-circle-voice-record'),'the real Circle composer renders its microphone control in the markup');
assert.ok(social.includes("same(m.circle_id,c.id)&&!m.deleted_at&&match(query,m.body,m.profile?.full_name)"),'deleted Circle messages are filtered before the first chat render');
assert.ok(social.includes("if(!m||m.deleted_at)return '';"),'deleted Circle messages cannot render as tombstones');
assert.ok(social.includes("if(!reply||reply.deleted_at)return '';"),'deleted reply previews are hidden');
assert.ok(social.includes("message&&!message.deleted_at?message:null"),'deleted messages cannot become an active reply target');
assert.ok(controls.includes('function findRecordButtonAtPoint(event)'),'transparent overlays cannot swallow a microphone tap');
assert.ok(controls.includes('button.getBoundingClientRect()'),'mic hit testing uses the visible button rectangle');
assert.ok(css.includes('z-index:30!important')&&css.includes('pointer-events:auto!important'),'Circle composer stays above overlapping layers');

assert.ok(social.includes('window.NEISCircleVoiceRecorderV5?.scan()'),'the real Circle render path explicitly binds the microphone after rendering');
assert.equal(migration.split('AND name ~*').length-1,3,'storage policies remain scoped to exact UUID audio paths');
assert.ok(migration.includes('neis_circle_audio_select_members_v1'));

const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']});
try {
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setContent(`
<body class="app-ready">
 <header class="top"></header>
 <main class="stage">
  <div id="view">
   <section class="circle-panel circle-chat dm-like-circle-chat">
    <div class="chat-head circle-chat-head"><span>Circle</span></div>
    <div class="chat-flow" id="circleChatFlow"></div>
    <form class="chat-form" id="circleChatForm">
     <button type="button" class="chat-emoji-toggle" data-chat-emoji-toggle="circle">☺</button>
     <textarea id="circleChatInput" rows="1" required></textarea>
     <button type="button" class="neis-circle-voice-trigger" data-circle-voice-record aria-label="Record a voice message"><svg viewBox="0 0 24 24" width="21" height="21"><rect x="9" y="2" width="6" height="12" rx="3"></rect></svg></button>
     <button type="submit" data-chat-send>Send</button>
    </form>
   </section>
   <form id="liveChatForm"><textarea id="liveChatInput"></textarea><button type="submit" data-chat-send>Send</button></form>
  </div>
 </main>
 <nav class="bottom-nav"></nav>
</body>`);
 await page.addStyleTag({path:'styles/app.css'});
 await page.addStyleTag({path:'styles/mobile-v30.css'});
 await page.addStyleTag({path:'styles/neis-circle-voice-recorder-20261201-v5.css'});
 await page.evaluate(()=>{
  Object.defineProperty(window,'isSecureContext',{configurable:true,value:true});
  window.AudioContext=undefined;window.webkitAudioContext=undefined;
  window.__micRequests=0;window.__documentMicEvents=0;
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{window.__micRequests++;return {getTracks:()=>[{stop(){},addEventListener(){}}]}}}});
  window.__sent=[];window.__signed=[];window.__dictationCalls=0;
  class Recorder {
   static isTypeSupported(t){return ['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg;codecs=opus'].includes(t)}
   constructor(stream,options={}){this.mimeType=options.mimeType||'audio/webm';this.state='inactive';this.events={};this.ondataavailable=null;this.onstop=null}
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
   constructor(src){this.src=src;this.paused=true;this.currentTime=0;this.duration=3;this.events={};this.playbackRate=1}
   addEventListener(k,f){(this.events[k]??=[]).push(f)}
   play(){this.paused=false;return Promise.resolve()}
   pause(){this.paused=true}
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
  // Older document-capture handlers must not swallow the voice button gesture.
  const hitsMic=(event)=>{
   const button=document.querySelector('#circleChatForm [data-circle-voice-record]');
   if(!button)return false;
   const r=button.getBoundingClientRect();
   return event.clientX>=r.left&&event.clientX<=r.right&&event.clientY>=r.top&&event.clientY<=r.bottom;
  };
  document.addEventListener('pointerdown',event=>{
   if(hitsMic(event)){window.__documentMicEvents++;event.stopImmediatePropagation()}
  },true);
  document.addEventListener('click',event=>{
   if(hitsMic(event)){window.__documentMicEvents++;event.stopImmediatePropagation()}
  },true);
 });

 // Load the standard bilingual transcription module: it must keep Live Chat, but skip Circle Chat.
 await page.addScriptTag({path:'scripts/neis-chat-dictation-external-20261201-v4.js'});
 await page.waitForSelector('#liveChatForm .neis-voice-controls .neis-voice-mic');
 assert.equal(await page.locator('#circleChatForm .neis-voice-controls').count(),0);
 await page.addScriptTag({path:'scripts/circle-voice-messages-v1.js'});
 // A previous V4 global must not prevent V5 from initializing.
 await page.evaluate(()=>{window.__neisCircleVoiceRecorderV4=true});
 await page.addScriptTag({path:'scripts/neis-circle-voice-recorder-20261201-v5.js'});
 await page.waitForFunction(()=>window.NEISCircleVoiceRecorderV5?.version==='5.5');
 const record=page.locator('#circleChatForm [data-circle-voice-record]');
 await record.waitFor();
 assert.equal(await record.count(),1);
 assert.equal(await page.locator('#circleChatForm .neis-voice-controls').count(),0);
 assert.equal(await page.locator('#circleChatForm .neis-circle-dictation').count(),0);
 assert.equal(await page.locator('#circleChatForm button[data-circle-voice-record] svg').count(),1);
 assert.equal(await page.locator('#liveChatForm .neis-voice-controls .neis-voice-mic').count(),1);

 // The same form can survive a child-only rerender that removes the microphone.
 await record.evaluate(button=>button.remove());
 await page.waitForFunction(()=>document.querySelectorAll('#circleChatForm [data-circle-voice-record]').length===1);
 assert.equal(await record.count(),1,'V5 restores the microphone on the same form node');

 // The single Circle microphone survives dynamic composer recreation.
 await page.locator('#circleChatForm').evaluate(form=>{
  const replacement=document.createElement('form');
  replacement.id='circleChatForm';
  replacement.innerHTML='<textarea id="circleChatInput"></textarea><button type="submit" data-chat-send>Send</button>';
  form.replaceWith(replacement);
 });
 await page.waitForFunction(()=>document.querySelectorAll('#circleChatForm [data-circle-voice-record]').length===1);
 assert.equal(await page.locator('#circleChatForm .neis-voice-controls').count(),0);

 // Simulate the app replacing only the microphone button while retaining the same form.
 // The replacement has no node-local listener; delegated handling must still start recording.
 await page.locator('#circleChatForm [data-circle-voice-record]').evaluate(button=>button.replaceWith(button.cloneNode(true)));
 await page.waitForTimeout(40);

 // Hit-test the styled Circle mic at mobile and desktop widths.
 for(const viewport of [{width:390,height:844},{width:1280,height:850}]){
  await page.setViewportSize(viewport);
  await page.waitForTimeout(30);
  const hit=await page.locator('#circleChatForm [data-circle-voice-record]').evaluate(button=>{
   const r=button.getBoundingClientRect();
   const top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
   return {topIsButton:top===button||button.contains(top),width:r.width,height:r.height,pointerEvents:getComputedStyle(button).pointerEvents};
  });
  assert.ok(hit.topIsButton,'mic must be the top hit target at '+viewport.width+'px: '+JSON.stringify(hit));
  assert.ok(hit.width>=32&&hit.height>=32,'original microphone tap target remains intact');
 }
 await page.setViewportSize({width:390,height:844});
 // Test a normal direct press on the microphone itself before the overlay case.
 await record.click();
 await page.locator('.neis-circle-voice-composer.is-recording').waitFor();
 await page.waitForTimeout(320);
 assert.ok(await page.locator('.neis-circle-voice-composer.is-recording').count()===1,'one physical press must not immediately stop the recorder');
 assert.equal(await page.evaluate(()=>window.__micRequests),1,'a direct microphone press starts recording');
 await page.locator('[data-circle-voice-stop]').click();
 await page.locator('.neis-circle-voice-composer.is-preview').waitFor();
 await page.locator('[data-circle-voice-discard]').click();
 await page.waitForFunction(()=>!document.querySelector('#circleChatForm')?.classList.contains('neis-circle-voice-composing'));

 // Simulate a transparent high-z-index layer covering the mic. The actual pointer
 // target becomes the blocker, but coordinate recovery must still activate recording.
 await page.locator('#circleChatForm [data-circle-voice-record]').evaluate(button=>{
  const r=button.getBoundingClientRect(),blocker=document.createElement('div');
  blocker.id='mic-hit-test-blocker';
  Object.assign(blocker.style,{position:'fixed',left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',zIndex:'2147483647',background:'transparent'});
  document.body.appendChild(blocker);
 });
 const blockerBox=await page.locator('#mic-hit-test-blocker').boundingBox();
 assert.ok(blockerBox,'overlay fixture must cover the microphone');
 await page.mouse.click(blockerBox.x+blockerBox.width/2,blockerBox.y+blockerBox.height/2);
 await page.locator('.neis-circle-voice-composer.is-recording').waitFor();
 await page.waitForTimeout(120);
 assert.ok(await page.locator('.neis-circle-voice-composer.is-recording').count()===1,'overlay-recovered press must remain one recording');
 assert.equal(await page.evaluate(()=>window.__micRequests),2,'a press intercepted by a transparent overlay still starts recording');
 assert.equal(await page.evaluate(()=>window.__documentMicEvents),0,'window capture handles the mic before document handlers');
 await page.locator('#mic-hit-test-blocker').evaluate(blocker=>blocker.remove());

 await page.waitForTimeout(450);
 assert.equal(await page.locator('#circleChatForm.neis-circle-voice-composing > .neis-circle-voice-composer').count(),1);
 assert.equal(await page.locator('body > .neis-circle-voice-composer').count(),0,'the composer is inside Circle Chat input');
 await page.locator('[data-circle-voice-stop]').click();
 await page.locator('.neis-circle-voice-composer.is-preview').waitFor();
 assert.equal(await page.locator('[data-circle-voice-discard] svg').count(),1);
 assert.equal(await page.locator('[data-circle-preview-play] svg').count(),1);
 assert.equal(await page.locator('[data-circle-voice-redo] svg').count(),1);
 assert.equal(await page.locator('[data-circle-voice-send] svg').count(),1);
 assert.equal(await page.locator('.neis-circle-voice-composer').innerText().then(x=>/Voice message preview|Record again|Discard/.test(x)),false);
 await page.locator('[data-circle-preview-play]').click();
 await page.locator('[data-circle-voice-send]').click();
 await page.waitForFunction(()=>window.__sent.length===1);
 const sent=await page.evaluate(()=>({size:window.__sent[0].blob.size,duration:window.__sent[0].durationMs,mime:window.__sent[0].mimeType,busy:window.__NEISCircleVoiceBusy,dictationCalls:window.__dictationCalls}));
 assert.ok(sent.size>1200);assert.ok(sent.duration>=400);assert.equal(sent.mime,'audio/webm');assert.equal(sent.busy,false);
 assert.equal(sent.dictationCalls,0,'Circle voice-note recording must never transcribe');

 const body=await page.evaluate(()=>{const id=n=>n.toString(16).padStart(8,'0')+'-1111-4111-8111-111111111111';return window.NEISCircleVoiceMessages.encodeBody({path:id(1)+'/'+id(2)+'/'+id(3)+'.webm',durationMs:3200,mimeType:'audio/webm',bytes:2400})});
 await page.locator('#circleChatFlow').evaluate((flow,body)=>{flow.innerHTML='<div class="chat-message circle-message mine" data-message-id="5"><span class="bubble"><span class="message-text"></span><time>16:48</time><div class="message-reactions"></div><button type="button" class="message-actions-trigger">•••</button></span></div>';flow.querySelector('.message-text').textContent=body},body);
 await page.waitForSelector('#circleChatFlow .neis-circle-voice-player');
 const player=page.locator('#circleChatFlow .neis-circle-voice-player');
 assert.equal(await player.locator('[data-circle-voice-seek]').count(),1);
 assert.equal(await player.locator('[data-circle-voice-wave]').count(),1);
 assert.equal(await page.locator('#circleChatFlow .bubble > time').innerText(),'16:48');
 assert.doesNotMatch(await player.innerText(),/Voice message/i);
 await page.locator('#circleChatFlow [data-circle-voice-play]').click();
 await page.locator('#circleChatFlow [data-circle-voice-speed]').click();
 assert.equal(await page.locator('#circleChatFlow [data-circle-voice-speed]').innerText(),'1.5x');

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
 console.log('CIRCLE_SINGLE_MICROPHONE_RECORD_ONLY=PASS');
 console.log('CIRCLE_VOICE_NOTE_RECORD_PREVIEW_SEND_AND_PLAYBACK=PASS');
 console.log('CIRCLE_MICROPHONE_SURVIVES_DYNAMIC_FORM_RENDER=PASS');
 console.log('CIRCLE_TRANSCRIPTION_REMOVED_AND_NON_CIRCLE_DICTATION_PRESERVED=PASS');
 console.log('VOICE_MESSAGES_CIRCLE_ONLY=PASS');
} finally {await browser.close()}
