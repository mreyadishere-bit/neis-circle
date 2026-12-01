import assert from 'node:assert/strict';
import fs from 'node:fs';
import {chromium} from 'playwright';

const voice=fs.readFileSync('scripts/circle-voice-messages-v1.js','utf8');
const dictation=fs.readFileSync('scripts/chat-voice-v1.js','utf8');
const social=fs.readFileSync('scripts/05-social.js','utf8');
const index=fs.readFileSync('index.html','utf8');
const migration=fs.readFileSync('supabase/migrations/20261201140000_circle_voice_messages_private_storage.sql','utf8');
assert.equal(index.split('scripts/circle-voice-messages-v1.js').length-1,1);
assert.equal(index.split('styles/circle-voice-messages-v1.css').length-1,1);
assert.ok(index.indexOf('scripts/05-social.js')<index.indexOf('scripts/circle-voice-messages-v1.js'));
assert.ok(index.indexOf('scripts/chat-voice-v1.js')<index.indexOf('scripts/circle-voice-messages-v1.js'));
assert.ok(!voice.includes('liveChatInput')&&!voice.includes('magnusInput'));
assert.ok(social.includes('window.NEISCircleVoiceChatBridge={'));
assert.ok(social.includes('id="circleChatForm"'));
assert.ok(!social.includes('data-circle-voice-record="1"'),'voice-note control is mounted beside the Circle dictation control, not duplicated in static markup');
assert.ok(voice.includes("form.querySelector('.neis-voice-controls')"));
assert.ok(dictation.includes('neis-circle-dictation'),'Circle speech-to-text uses its own non-microphone icon');
assert.ok(dictation.includes('chat-voice-transcribe'));
assert.ok(social.includes("sb.storage.from('circle-audio').upload"));
assert.ok(social.includes("sb.from('circle_messages').insert"));
assert.ok(social.includes('createSignedUrl(path,600)'));
assert.ok(social.includes('window.__NEISCircleVoiceBusy===true'));
assert.ok(social.includes('isVoice:String(message.body||'));
assert.equal(migration.split('AND name ~*').length-1,3,'uploads and reads accept exact UUID audio paths only');
assert.ok(migration.includes("'circle-audio',\n  'circle-audio',\n  false"));
assert.ok(migration.includes('neis_circle_audio_select_members_v1'));

const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']});
try {
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setContent('<main id="view"><form id="liveChatForm"><textarea id="liveChatInput"></textarea><button type="submit" id="liveSend">Send</button></form><div id="circleChatFlow"></div><form id="circleChatForm"><textarea id="circleChatInput"></textarea><button type="submit" data-chat-send>Send</button></form></main>');
 await page.evaluate(()=>{
  Object.defineProperty(window,'isSecureContext',{configurable:true,value:true});
  window.AudioContext=undefined;window.webkitAudioContext=undefined;
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>({getTracks:()=>[{stop(){},addEventListener(){}}]})}});
  window.__sent=[];window.__signed=[];window.__dictationCalls=0;
  class Recorder {
   static isTypeSupported(t){return ['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg;codecs=opus'].includes(t)}
   constructor(stream,options={}){this.mimeType=options.mimeType||'audio/webm';this.state='inactive';this.events={}}
   addEventListener(k,f){(this.events[k]??=[]).push(f)}
   emit(k,e){for(const f of this.events[k]||[])f(e)}
   start(){this.state='recording'}
   stop(){
    if(this.state!=='recording')return;
    this.state='inactive';
    setTimeout(()=>{
     const data=new Blob([new Uint8Array(2400)],{type:this.mimeType.split(';')[0]});
     this.ondataavailable?.({data});this.emit('dataavailable',{data});
     this.onstop?.({});this.emit('stop',{});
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
 // The existing dictation script creates a dedicated speech-to-text icon in Circle Chats.
 await page.addScriptTag({path:'scripts/chat-voice-v1.js'});
 await page.waitForSelector('#circleChatForm .neis-circle-dictation');
 // The voice-note module reuses the original-style microphone and places it before dictation.
 await page.addScriptTag({path:'scripts/circle-voice-messages-v1.js'});
 await page.waitForSelector('#circleChatForm [data-circle-voice-record]');
 assert.equal(await page.locator('#circleChatForm [data-circle-voice-record]').count(),1);
 assert.equal(await page.locator('#circleChatForm .neis-circle-dictation').count(),1);
 assert.equal(await page.locator('#liveChatForm [data-circle-voice-record]').count(),0);
 assert.equal(await page.locator('#liveChatForm .neis-circle-dictation').count(),0);
 const order=await page.locator('#circleChatForm').evaluate(form=>{
  const record=form.querySelector('[data-circle-voice-record]');
  const dictation=form.querySelector('.neis-circle-dictation');
  return !!record&&!!dictation&&!!(record.compareDocumentPosition(dictation)&Node.DOCUMENT_POSITION_FOLLOWING);
 });
 assert.equal(order,true,'record microphone appears immediately before the speech-to-text icon');

 // Verify a Circle route re-render remounts both controls without duplicates.
 await page.locator('#circleChatForm').evaluate(form=>{
  const replacement=document.createElement('form');
  replacement.id='circleChatForm';
  replacement.innerHTML='<textarea id="circleChatInput"></textarea><button type="submit" data-chat-send>Send</button>';
  form.replaceWith(replacement);
 });
 await page.waitForFunction(()=>document.querySelectorAll('#circleChatForm [data-circle-voice-record]').length===1&&document.querySelectorAll('#circleChatForm .neis-circle-dictation').length===1);

 // Test voice-note capture, preview, send and playback.
 await page.locator('#circleChatForm [data-circle-voice-record]').click();
 await page.locator('.neis-circle-voice-composer.is-recording').waitFor();
 await page.waitForTimeout(450);
 await page.locator('[data-circle-voice-stop]').click();
 await page.locator('.neis-circle-voice-composer.is-preview').waitFor();
 await page.locator('[data-circle-preview-play]').click();
 await page.locator('[data-circle-voice-send]').click();
 await page.waitForFunction(()=>window.__sent.length===1);
 const sent=await page.evaluate(()=>({size:window.__sent[0].blob.size,duration:window.__sent[0].durationMs,mime:window.__sent[0].mimeType,busy:window.__NEISCircleVoiceBusy,dictationCalls:window.__dictationCalls}));
 assert.ok(sent.size>1200);assert.ok(sent.duration>=400);assert.equal(sent.mime,'audio/webm');assert.equal(sent.busy,false);assert.equal(sent.dictationCalls,0,'voice recording must not launch speech-to-text');
 const body=await page.evaluate(()=>{const id=n=>n.toString(16).padStart(8,'0')+'-1111-4111-8111-111111111111';return window.NEISCircleVoiceMessages.encodeBody({path:id(1)+'/'+id(2)+'/'+id(3)+'.webm',durationMs:3200,mimeType:'audio/webm',bytes:2400})});
 await page.locator('#circleChatFlow').evaluate((flow,body)=>{flow.innerHTML='<div class="chat-message circle-message mine" data-message-id="5"><span class="bubble"><span class="message-text"></span></span></div>';flow.querySelector('.message-text').textContent=body},body);
 await page.waitForSelector('#circleChatFlow .neis-circle-voice-player');
 await page.locator('#circleChatFlow [data-circle-voice-play]').click();
 await page.locator('#circleChatFlow [data-circle-voice-speed]').click();
 assert.equal(await page.locator('#circleChatFlow [data-circle-voice-speed]').innerText(),'1.5×');

 // Test the new speech-to-text icon: it inserts text, not an audio message.
 const dictationButton=page.locator('#circleChatForm .neis-circle-dictation');
 await dictationButton.click();
 await page.waitForFunction(()=>document.querySelector('#circleChatForm .neis-circle-dictation')?.classList.contains('is-listening'));
 await dictationButton.click();
 await page.waitForFunction(()=>document.querySelector('#circleChatInput')?.value==='recognized words');
 assert.equal(await page.evaluate(()=>window.__dictationCalls),1);
 assert.equal(await page.locator('#circleChatForm [data-circle-voice-record]').count(),1);
 assert.equal(errors.length,0,errors.join('; '));
 await page.close();
 console.log('CIRCLE_VOICE_NOTE_MICROPHONE_PREVIEW_SEND_PLAYER=PASS');
 console.log('CIRCLE_SPEECH_TO_TEXT_SEPARATE_ICON=PASS');
 console.log('VOICE_MESSAGES_CIRCLE_ONLY=PASS');
} finally {await browser.close()}
