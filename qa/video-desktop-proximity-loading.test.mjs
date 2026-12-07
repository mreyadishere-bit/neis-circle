import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync('scripts/social/video-embeds-v176.js','utf8');
const social=fs.readFileSync('scripts/05-social.js','utf8');
const start=social.indexOf('function videoEmbedMarkup(post){');
const end=social.indexOf('\nasync function editOwnPost',start);
assert.ok(start>=0&&end>start,'Video renderer must be present.');
const markup=social.slice(start,end);
assert.match(markup,/videoEmbeds\.shouldDeferYoutube\(\)/);
assert.match(markup,/iframeSrc=deferYoutube\?'about:blank':parsed\.embedUrl/);
assert.match(markup,/data-neis-youtube-src/);

function makeFrame(source){
  const attrs={
    src:'about:blank',
    loading:'lazy',
    'data-neis-youtube-src':source
  };
  return {
    nodeType:1,
    src:'about:blank',
    loading:'lazy',
    getAttribute(name){return Object.hasOwn(attrs,name)?attrs[name]:null},
    setAttribute(name,value){
      attrs[name]=String(value);
      if(name==='src')this.src=String(value);
      if(name==='loading')this.loading=String(value);
    },
    removeAttribute(name){delete attrs[name]},
    matches(selector){return selector==='iframe[data-neis-youtube-src]'&&!!attrs['data-neis-youtube-src']},
    querySelectorAll(){return []}
  };
}

function makeRuntime(isDesktop){
  const frames=[];
  const root={
    nodeType:1,
    matches(){return false},
    querySelectorAll(selector){
      assert.equal(selector,'iframe[data-neis-youtube-src]');
      return frames.filter(frame=>frame.getAttribute('data-neis-youtube-src'));
    }
  };
  const document={
    documentElement:root,
    querySelectorAll:root.querySelectorAll.bind(root)
  };
  const media={matches:isDesktop,onChange:null,
    addEventListener(type,callback){if(type==='change')this.onChange=callback}};
  let ioInstance=null,mutationInstance=null;
  class MockIntersectionObserver{
    constructor(callback,options){this.callback=callback;this.options=options;this.observed=[];this.unobserved=[];ioInstance=this}
    observe(frame){this.observed.push(frame)}
    unobserve(frame){this.unobserved.push(frame)}
    trigger(frame){
      this.callback([{target:frame,isIntersecting:true,intersectionRatio:1}]);
    }
  }
  class MockMutationObserver{
    constructor(callback){this.callback=callback;mutationInstance=this}
    observe(target,options){this.target=target;this.options=options}
  }
  const window={
    document,
    matchMedia(query){assert.equal(query,'(min-width: 761px)');return media},
    IntersectionObserver:MockIntersectionObserver,
    MutationObserver:MockMutationObserver
  };
  const context={URL,console,window};
  vm.createContext(context);
  vm.runInContext(source,context,{filename:'video-embeds-v176.js'});
  return {api:window.NEISVideoEmbeds,frames,media,get io(){return ioInstance},get mutations(){return mutationInstance}};
}

const embedUrl='https://www.youtube.com/embed/dQw4w9WgXcQ?playsinline=1&rel=0';
const desktop=makeRuntime(true);
assert.equal(desktop.api.shouldDeferYoutube(),true,'Desktop browsers with observers must defer YouTube iframe requests.');
assert.equal(desktop.io.options.rootMargin,'520px 0px','Desktop players should load only near the viewport.');
assert.equal(desktop.io.options.threshold,0.01);
const first=makeFrame(embedUrl);
desktop.frames.push(first);
desktop.mutations.callback([{addedNodes:[first]}]);
assert.equal(first.src,'about:blank','An off-screen desktop iframe must not start a YouTube request.');
assert.equal(first.getAttribute('data-neis-youtube-src'),embedUrl);
assert.equal(desktop.io.observed.length,1,'Newly-rendered desktop players must be observed.');
desktop.io.trigger(first);
assert.equal(first.src,embedUrl,'The original YouTube embed URL must be attached as the player nears the viewport.');
assert.equal(first.getAttribute('data-neis-youtube-src'),null,'The deferred URL must be cleared after hydration.');
assert.equal(first.loading,'eager','A player entering the proximity window must start without a second lazy threshold.');
assert.equal(desktop.io.unobserved[0],first);

const second=makeFrame(embedUrl);
desktop.frames.push(second);
desktop.mutations.callback([{addedNodes:[second]}]);
assert.equal(second.src,'about:blank','New desktop feed cards must also stay unloaded while distant.');
assert.equal(desktop.io.observed.length,2);

desktop.media.matches=false;
desktop.media.onChange({matches:false});
assert.equal(second.src,embedUrl,'Switching to the mobile breakpoint must hydrate any pending desktop iframe.');
assert.equal(second.loading,'lazy','The mobile breakpoint keeps the existing native lazy-loading behavior.');
assert.equal(second.getAttribute('data-neis-youtube-src'),null);

const mobile=makeRuntime(false);
assert.equal(mobile.api.shouldDeferYoutube(),false,'Mobile keeps the existing immediate native-lazy iframe source path.');
assert.equal(mobile.io.observed.length,0,'Mobile must not use the new desktop proximity observer.');

const fallbackContext={URL,console};
fallbackContext.window=fallbackContext;
vm.createContext(fallbackContext);
vm.runInContext(source,fallbackContext,{filename:'video-embeds-no-observer.js'});
assert.equal(fallbackContext.NEISVideoEmbeds.shouldDeferYoutube(),false,
  'Browsers without IntersectionObserver/MutationObserver must keep the direct source fallback.');

console.log('DESKTOP_YOUTUBE_PROXIMITY_LOADING=PASS');
console.log('MOBILE_YOUTUBE_LOADING_BEHAVIOUR=UNCHANGED');
