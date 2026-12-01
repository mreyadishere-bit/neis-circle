import assert from 'node:assert/strict';
import fs from 'node:fs';
import {chromium} from 'playwright';

const voice=fs.readFileSync('scripts/circle-voice-messages-v1.js','utf8');
const controls=fs.readFileSync('scripts/circle-chat-controls-v2.js','utf8');
const dictation=fs.readFileSync('scripts/chat-voice-v1.js','utf8');
const social=fs.readFileSync('scripts/05-social.js','utf8');
const index=fs.readFileSync('index.html','utf8');
const migration=fs.readFileSync('supabase/migrations/20261201140000_circle_voice_messages_private_storage.sql','utf8');
assert.equal(index.split('scripts/circle-voice-messages-v1.js').length-1,1);
assert.equal(index.split('scripts/circle-chat-controls-v2.js').length-1,1);
assert.ok(index.indexOf('scripts/circle-voice-messages-v1.js')<index.indexOf('scripts/circle-chat-controls-v2.js'));
assert.ok(index.indexOf('scripts/chat-voice-v1.js')<index.indexOf('scripts/circle-chat-controls-v2.js'));
assert.ok(controls.includes('window.NEISCircleVoiceChatBridge.sendVoiceMessage'));
assert.ok(controls.includes('Convert speech to text'));
assert.ok(controls.includes('form.dataset.circleVoiceBound=\\'1\\''));
assert.ok(dictation.includes('chat-voice-transcribe'));
assert.ok(voice.includes('window.NEISCircleVoiceMessages='));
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
 await page.setContent('<main id="view"><form id="liveChatForm"><textarea id="liveChatInput"></textarea><button type="submit" data-chat-send>Send</button></form><div id="circleChatFlow"></div><form id="circleChatForm"><textarea id="circleChatInput"></textarea><button type="submit" data-chat-send>Send</button></form></main>');
 await page.evaluate(()=>{
  Object.defineProperty(window,'isSecureContext',{configurable:true,value:true});
  window.AudioContext=undefined;window.webkitAudioContext=undefined;
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>({getTracks:()=>[{stop(){},addEventListener(){}}]})}});
  window.__sent=[];window.__signed=[];window.__dictationCalls=0;
  class Recorder {
   static isTypeSupported(t){return ['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg;codecs=opus'].includes(t)}
   constructor(stream,options={}){this.mimeType=options.mimeType||'audio/webm';this.state='inactive';this.events={};this.ondataavailable=null;this.onstop=null}
   addEventListener(k,f){(this.events[k]??=[]).push(f)}
   emit(k,e){for(const f of this.events[k]||[])f(e)}
   start(){this.state='recording'}
   stop(){
    if(this.state!=='recording')return;
    this.state='inactive';
    setTimeout(()=>{
     const data=new Blob([new Uint8Array(2400)],{type:this.mimeType.split(';')[0]});
     const event={data};
     this.ondataavailable?.(event);this.emit('dataavailable',event);
     const stopped={};
     this.onstop?.(stopped);this.emit('stop',stopped);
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
 });

 // Existing dictation and voice-player modules load first, as they do in the app.
 await page.addScriptTag({path:'scripts/chat-voice-v1.js'});
 await page.waitForSelector('#circleChatForm .neis-voice-controls .neis-voice-mic');
 await page.addScriptTag({path:'scripts/circle-voice-messages-v1.js'});
 await page.waitForSelector('#circleChatForm [data-circle-voice-record]');
 // The dedicated controller now owns both Circle controls; it replaces only the legacy record button.
 await page.addScriptTag({path:'scripts/circle-chat-controls-v2.js'});
 await page.waitForSelector('#circleChatForm [data-circle-voice-record]');
 const record=page.locator('#circleChatForm [data-circle-voice-record]');
 const dictationButton=page.locator('#circleChatForm .neis-circle-dictation');
 assert.equal(await record.count(),1);
 assert.equal(await dictationButton.count(),1);
 assert.equal(await page.locator('#liveChatForm [data-circle-voice-record]').count(),0);
 assert.equal(await page.locator('#liveChatForm .neis-circle-dictation').count(),0);
 assert.ok((await dictationButton.innerHTML()).includes('<path d="M5 4.5'),'the old dictation control is visibly re-skinned as speech-to-text');
 const order=await page.locator('#circleChatForm').evaluate(form=>{
  const mic=form.querySelector('[data-circle-voice-record]');
  const text=form.querySelector('.neis-circle-dictation');
  return !!mic&&!!text&&!!(mic.compareDocumentPosition(text)&Node.DOCUMENT_POSITION_FOLLOWING);
 });
 assert.equal(order,true,'record microphone appears before the separate speech-to-text icon');

 // Ensure both controls survive the real Circle form being replaced during navigation.
 await page.locator('#circleChatForm').evaluate(form=>{
  const replacement=document.createElement('form');
  replacement.id='circleChatForm';
  replacement.innerHTML='<textarea id="circleChatInput"></textarea><button type="submit" data-chat-send>Send</button>';
  form.replaceWith(replacement);
 });
 await page.waitForFunction(()=>document.querySelectorAll('#circleChatForm [data-circle-voice-record]').length===1&&document.querySelectorAll('#circleChatForm .neis-circle-dictation').length===1);

 // Voice messages: record -> stop -> preview -> send -> playback.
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
 assert.equal(sent.dictationCalls,0,'voice-note recording must not transcribe or change the text input');

 const body=await page.evaluate(()=>{const id=n=>n.toString(16).padStart(8,'0')+'-1111-4111-8111-111111111111';return window.NEISCircleVoiceMessages.encodeBody({path:id(1)+'/'+id(2)+'/'+id(3)+'.webm',durationMs:3200,mimeType:'audio/webm',bytes:2400})});
 await page.locator('#circleChatFlow').evaluate((flow,body)=>{flow.innerHTML='<div class="chat-message circle-message mine" data-message-id="5"><span class="bubble"><span class="message-text"></span></span></div>';flow.querySelector('.message-text').textContent=body},body);
 await page.waitForSelector('#circleChatFlow .neis-circle-voice-player');
 await page.locator('#circleChatFlow [data-circle-voice-play]').click();
 await page.locator('#circleChatFlow [data-circle-voice-speed]').click();
 assert.equal(await page.locator('#circleChatFlow [data-circle-voice-speed]').innerText(),'1.5×');

 // Speech-to-text: same old transcription handler, now with a dedicated non-microphone icon.
 await dictationButton.click();
 await page.waitForFunction(()=>document.querySelector('#circleChatForm .neis-circle-dictation')?.classList.contains('is-listening'));
 await dictationButton.click();
 await page.waitForFunction(()=>document.querySelector('#circleChatInput')?.value==='recognized words');
 assert.equal(await page.evaluate(()=>window.__dictationCalls),1);
 assert.equal(await page.evaluate(()=>window.__sent.length),1,'speech-to-text must never send a voice message');
 assert.equal(await page.locator('#circleChatForm [data-circle-voice-record]').count(),1);
 assert.equal(errors.length,0,errors.join('; '));
 await page.close();
 console.log('CIRCLE_VOICE_NOTE_MICROPHONE_PREVIEW_SEND_PLAYER=PASS');
 console.log('CIRCLE_SPEECH_TO_TEXT_REUSES_EXISTING_TRANSCRIPTION=PASS');
 console.log('CIRCLE_CONTROLS_SURVIVE_DYNAMIC_FORM_RENDER=PASS');
 console.log('VOICE_MESSAGES_CIRCLE_ONLY=PASS');
} finally {await browser.close()}
