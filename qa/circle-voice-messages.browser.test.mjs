import assert from 'node:assert/strict';
import fs from 'node:fs';
import {chromium} from 'playwright';

const voice=fs.readFileSync('scripts/circle-voice-messages-v1.js','utf8');
const controls=fs.readFileSync('scripts/neis-circle-voice-recorder-20261201-v4.js','utf8');
const dictation=fs.readFileSync('scripts/neis-chat-dictation-external-20261201-v4.js','utf8');
const social=fs.readFileSync('scripts/05-social.js','utf8');
const index=fs.readFileSync('index.html','utf8');
const css=fs.readFileSync('styles/neis-circle-voice-recorder-20261201-v4.css','utf8');
const migration=fs.readFileSync('supabase/migrations/20261201140000_circle_voice_messages_private_storage.sql','utf8');
assert.equal(index.split('scripts/circle-voice-messages-v1.js').length-1,1);
assert.equal(index.split('scripts/neis-circle-voice-recorder-20261201-v4.js').length-1,1);
assert.equal(index.split('scripts/neis-chat-dictation-external-20261201-v4.js').length-1,1);
assert.equal(index.split('styles/neis-circle-voice-recorder-20261201-v4.css').length-1,1);
assert.ok(!index.includes('scripts/chat-voice-v1.js'));
assert.ok(!index.includes('scripts/circle-chat-controls-v2.js'));
assert.ok(!index.includes('scripts/circle-chat-voice-record-only-v3.js'));
assert.ok(!index.includes('scripts/chat-voice-non-circle-v2.js'));
assert.ok(!index.includes('styles/circle-chat-voice-record-only-v3.css'));
assert.ok(index.indexOf('scripts/circle-voice-messages-v1.js')<index.indexOf('scripts/neis-circle-voice-recorder-20261201-v4.js'));
assert.ok(index.indexOf('scripts/neis-chat-dictation-external-20261201-v4.js')<index.indexOf('scripts/neis-circle-voice-recorder-20261201-v4.js'));
assert.ok(controls.includes('bridge.sendVoiceMessage'),'Circle voice recorder keeps the existing send bridge contract');
assert.ok(controls.includes('NEISCircleVoiceRecorderV4'));
assert.ok(css.includes('.neis-circle-voice-trigger'));
assert.ok(css.includes('.neis-circle-voice-player'));
assert.ok(css.includes('#view #circleChatForm.neis-circle-voice-active'),'voice preview replaces the Circle composer in place');
assert.ok(css.includes('.neis-circle-voice-inline-wave'),'recording preview uses a single integrated waveform');
assert.ok(css.includes('.circle-message .neis-circle-voice-player-main'),'sent voice notes use the compact bubble player');
assert.ok(index.includes('neis-circle-voice-recorder-20261201-v4.js?v=20261201-v5'));
assert.ok(index.includes('circle-voice-messages-v1.js?v=20261201-v5'));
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
assert.equal(migration.split('AND name ~*').length-1,3,'storage policies remain scoped to exact UUID audio paths');
assert.ok(migration.includes('neis_circle_audio_select_members_v1'));

const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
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
   makeDataEvent(){
    const data=new Blob([new Uint8Array(2400)],{type:this.mimeType.split(';')[0]});
    const event={data};
    this.ondataavailable?.(event);this.emit('dataavailable',event);
   }
   start(){this.state='recording'}
   requestData(){this.makeDataEvent()}
   pause(){if(this.state!=='recording')throw new Error('not recording');this.state='paused'}
   resume(){if(this.state!=='paused')throw new Error('not paused');this.state='recording'}
   stop(){
    if(this.state==='inactive')return;
    this.state='inactive';
    setTimeout(()=>{
     this.makeDataEvent();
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
 });

 // Load the standard bilingual transcription module: it must keep Live Chat, but skip Circle Chat.
 await page.addScriptTag({path:'scripts/neis-chat-dictation-external-20261201-v4.js'});
 await page.waitForSelector('#liveChatForm .neis-voice-controls .neis-voice-mic');
 assert.equal(await page.locator('#circleChatForm .neis-voice-controls').count(),0);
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
  replacement.id='circleChatForm';
  replacement.innerHTML='<textarea id="circleChatInput"></textarea><button type="submit" data-chat-send>Send</button>';
  form.replaceWith(replacement);
 });
 await page.waitForFunction(()=>document.querySelectorAll('#circleChatForm [data-circle-voice-record]').length===1);
 assert.equal(await page.locator('#circleChatForm .neis-voice-controls').count(),0);

 // Voice-note flow: record -> pause -> preview -> resume -> pause -> send -> playback.
 await page.locator('#circleChatForm [data-circle-voice-record]').click();
 await page.locator('.neis-circle-voice-composer.is-recording').waitFor();
 assert.equal(await page.locator('#circleChatForm > .neis-circle-voice-composer').count(),1,'recorder is embedded in the original composer');
 assert.equal(await page.locator('#circleChatForm.neis-circle-voice-active').count(),1,'composer enters its integrated voice state');
 await page.waitForTimeout(350);
 await page.locator('[data-circle-voice-pause]').click();
 await page.locator('.neis-circle-voice-composer.is-preview').waitFor();
 assert.equal(await page.locator('[data-circle-voice-seek],.neis-circle-voice-seek').count(),0,'preview has no separate range slider');
 assert.equal(await page.locator('.neis-circle-voice-track-top b').count(),0,'preview has no redundant title');
 await page.locator('[data-circle-voice-resume]').click();
 await page.locator('.neis-circle-voice-composer.is-recording').waitFor();
 await page.waitForTimeout(350);
 await page.locator('[data-circle-voice-pause]').click();
 await page.locator('.neis-circle-voice-composer.is-preview').waitFor();
 await page.locator('[data-circle-preview-play]').click();
 await page.locator('[data-circle-voice-send]').click();
 await page.waitForFunction(()=>window.__sent.length===1);
 const sent=await page.evaluate(()=>({size:window.__sent[0].blob.size,duration:window.__sent[0].durationMs,mime:window.__sent[0].mimeType,busy:window.__NEISCircleVoiceBusy,dictationCalls:window.__dictationCalls}));
 assert.ok(sent.size>1200);assert.ok(sent.duration>=400);assert.equal(sent.mime,'audio/webm');assert.equal(sent.busy,false);
 assert.equal(sent.dictationCalls,0,'Circle voice-note recording must never transcribe');

 const body=await page.evaluate(()=>{const id=n=>n.toString(16).padStart(8,'0')+'-1111-4111-8111-111111111111';return window.NEISCircleVoiceMessages.encodeBody({path:id(1)+'/'+id(2)+'/'+id(3)+'.webm',durationMs:3200,mimeType:'audio/webm',bytes:2400})});
 await page.locator('#circleChatFlow').evaluate((flow,body)=>{flow.innerHTML='<div class="chat-message circle-message mine" data-message-id="5"><span class="bubble"><span class="message-text"></span><time>1 Dec, 16:48</time></span></div>';flow.querySelector('.message-text').textContent=body},body);
 await page.waitForSelector('#circleChatFlow .neis-circle-voice-player');
 assert.equal(await page.locator('#circleChatFlow .neis-circle-voice-seek,[data-circle-voice-seek]').count(),0,'sent voice messages use a single waveform scrubber');
 assert.equal(await page.locator('#circleChatFlow .neis-circle-voice-player .neis-circle-voice-track-top').count(),0,'sent voice messages omit the redundant label row');
 assert.equal(await page.locator('#circleChatFlow .neis-circle-voice-player .neis-circle-voice-message-meta time').count(),1,'message timestamp is integrated into the player footer');
 await page.locator('#circleChatFlow [data-circle-voice-play]').click();
 await page.locator('#circleChatFlow [data-circle-voice-speed]').click();
 assert.equal(await page.locator('#circleChatFlow [data-circle-voice-speed]').innerText(),'1.5×');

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
 console.log('CIRCLE_VOICE_NOTE_PAUSE_RESUME_PREVIEW_SEND_AND_PLAYBACK=PASS');
 console.log('CIRCLE_COMPOSER_INLINE_PREVIEW_AND_SINGLE_WAVEFORM=PASS');
 console.log('CIRCLE_MICROPHONE_SURVIVES_DYNAMIC_FORM_RENDER=PASS');
 console.log('CIRCLE_TRANSCRIPTION_REMOVED_AND_NON_CIRCLE_DICTATION_PRESERVED=PASS');
 console.log('VOICE_MESSAGES_CIRCLE_ONLY=PASS');
} finally {await browser.close()}
