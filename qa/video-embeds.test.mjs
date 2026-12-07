import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source=fs.readFileSync(new URL('../scripts/social/video-embeds-v176.js',import.meta.url),'utf8');

function createFrame(src){
  const attributes={'data-neis-youtube-src':src};
  const dataset={};
  return {
    isConnected:true,
    dataset,
    attributes,
    matches(selector){return selector==='iframe[data-neis-youtube-src]'&&!!attributes['data-neis-youtube-src']},
    querySelectorAll(){return []},
    getAttribute(name){return Object.hasOwn(attributes,name)?attributes[name]:null},
    setAttribute(name,value){attributes[name]=String(value)},
    removeAttribute(name){delete attributes[name]}
  };
}

function createPlayerContext(desktop,initialFrames=[]){
  const observers=[];
  const mutations=[];
  class FakeIntersectionObserver{
    constructor(callback,options){this.callback=callback;this.options=options;this.targets=new Set();observers.push(this)}
    observe(frame){this.targets.add(frame)}
    unobserve(frame){this.targets.delete(frame)}
    trigger(frame,isIntersecting=true){
      this.callback([{target:frame,isIntersecting,intersectionRatio:isIntersecting?1:0}],this);
    }
  }
  class FakeMutationObserver{
    constructor(callback){this.callback=callback;this.options=null;mutations.push(this)}
    observe(_target,options){this.options=options}
  }
  const root={
    nodeType:1,
    matches(){return false},
    querySelectorAll(selector){return selector==='iframe[data-neis-youtube-src]'?initialFrames:[]}
  };
  const document={readyState:'complete',documentElement:root};
  const context={
    URL,console,document,
    IntersectionObserver:FakeIntersectionObserver,
    MutationObserver:FakeMutationObserver,
    matchMedia(query){return {matches:desktop&&query==='(min-width: 761px)'}}
  };
  context.window=context;
  vm.createContext(context);
  vm.runInContext(source,context,{filename:'video-embeds-v176.js'});
  return {api:context.NEISVideoEmbeds,observers,mutations,root};
}

const context={URL,console};
context.window=context;
vm.createContext(context);
vm.runInContext(source,context,{filename:'video-embeds-v176.js'});

const api=context.NEISVideoEmbeds;
assert.equal(api.version,'176.4');

const yt=api.parse('https://youtu.be/dQw4w9WgXcQ');
assert.equal(yt.provider,'youtube');
assert.equal(yt.id,'dQw4w9WgXcQ');
assert.equal(yt.embedUrl,'https://www.youtube.com/embed/dQw4w9WgXcQ?playsinline=1&rel=0');
assert.ok(!source.includes('youtube-nocookie.com/embed/'),'The active player must use the standard YouTube embed host.');

const drive=api.parse('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz_12345/view?usp=sharing');
assert.equal(drive.provider,'google-drive');
assert.equal(drive.id,'1AbCdEfGhIjKlMnOpQrStUvWxYz_12345');
assert.equal(drive.embedUrl,'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz_12345/preview');

const driveOpen=api.parse('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWxYz_12345');
assert.equal(driveOpen.provider,'google-drive');

assert.equal(api.parse('https://example.com/video.mp4'),null);
assert.equal(api.parse('http://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz_12345/view'),null);
assert.equal(api.isValid('https://youtube.com/watch?v=dQw4w9WgXcQ'),true);
assert.equal(api.isValid('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz_12345/view'),true);

// Desktop: an iframe is not initialized until it enters the tighter viewport window.
{
  const frame=createFrame(yt.embedUrl);
  const test=createPlayerContext(true,[frame]);
  assert.equal(test.observers.length,1);
  assert.equal(test.observers[0].options.rootMargin,'300px 0px');
  assert.equal(frame.getAttribute('src'),null,'Desktop players outside the viewport must not fetch yet.');
  assert.equal(frame.getAttribute('data-neis-youtube-src'),yt.embedUrl);
  test.observers[0].trigger(frame,false);
  assert.equal(frame.getAttribute('src'),null,'A non-intersecting player must remain deferred.');
  test.observers[0].trigger(frame,true);
  assert.equal(frame.getAttribute('src'),yt.embedUrl,'The native iframe source must attach when near the viewport.');
  assert.equal(frame.getAttribute('data-neis-youtube-src'),null);
  assert.equal(frame.dataset.neisYoutubeLoaded,'1');
  assert.equal(test.observers[0].targets.has(frame),false,'Loaded players must stop observing.');
  const snapshot=test.api.viewportLoading.snapshot();
  assert.equal(snapshot.queued,1);
  assert.equal(snapshot.loaded,1);
  assert.equal(snapshot.desktop,true);
}

// Mobile keeps its larger lead-in so fast scrolling does not show a blank player.
{
  const frame=createFrame(yt.embedUrl);
  const test=createPlayerContext(false,[frame]);
  assert.equal(test.observers[0].options.rootMargin,'560px 0px');
  assert.equal(frame.getAttribute('src'),null);
  test.observers[0].trigger(frame,true);
  assert.equal(frame.getAttribute('src'),yt.embedUrl);
  assert.equal(test.api.viewportLoading.snapshot().desktop,false);
}

// New posts inserted after initial page load are observed as well.
{
  const test=createPlayerContext(true,[]);
  const added=createFrame(yt.embedUrl);
  test.mutations[0].callback([{addedNodes:[added]}]);
  assert.equal(test.observers.length,1);
  assert.equal(test.observers[0].targets.has(added),true);
  test.observers[0].trigger(added,true);
  assert.equal(added.getAttribute('src'),yt.embedUrl);
}

// Without IntersectionObserver, preserve the native iframe by loading immediately.
{
  const frame=createFrame(yt.embedUrl);
  const context={URL,console,IntersectionObserver:undefined};
  context.window=context;
  context.document={readyState:'complete',documentElement:{
    matches(){return false},
    querySelectorAll(){return [frame]}
  }};
  vm.createContext(context);
  vm.runInContext(source,context,{filename:'video-embeds-fallback.test.js'});
  assert.equal(frame.getAttribute('src'),yt.embedUrl);
}

const social=fs.readFileSync(new URL('../scripts/05-social.js',import.meta.url),'utf8');
const videoMarkupStart=social.indexOf('function videoEmbedMarkup(post){');
const videoMarkupEnd=social.indexOf('\nasync function editOwnPost',videoMarkupStart);
assert.ok(videoMarkupStart>=0&&videoMarkupEnd>videoMarkupStart,'The post video markup must remain isolated.');
const videoMarkup=social.slice(videoMarkupStart,videoMarkupEnd);
assert.ok(videoMarkup.includes('post-youtube post-drive-video'),'Google Drive embeds must retain their existing path.');
assert.ok(videoMarkup.includes('data-neis-youtube-src='),'YouTube uses a deferred native iframe source.');
assert.ok(videoMarkup.includes('<iframe'),'Embedded players must remain native iframes.');
assert.ok(videoMarkup.includes('loading="lazy"'),'Native browser lazy loading remains enabled.');
assert.ok(videoMarkup.includes('src='),'Google Drive keeps its direct iframe source.');
assert.ok(!videoMarkup.includes('post-youtube-lazy'),'Poster-only mode must not replace the player.');
assert.ok(!videoMarkup.includes('data-neis-youtube-load'),'Custom Play activation must not intercept playback.');
assert.ok(!videoMarkup.includes('mqdefault.jpg'),'The post renderer must not substitute a thumbnail for the player.');
console.log('Viewport-deferred native YouTube and Google Drive iframe rendering contract passed.');
console.log('Video embed parser, desktop/mobile viewport loading, and dynamic post observer tests passed.');
