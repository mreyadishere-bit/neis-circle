import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src=fs.readFileSync('scripts/05-social.js','utf8');
const videoRuntime=fs.readFileSync('scripts/social/video-embeds-v176.js','utf8');
const coreRuntime=fs.readFileSync('scripts/runtime-core-v166.js','utf8');
const deployHelper=fs.readFileSync('scripts/ops/ovh-deploy-professional-circle-ux.py','utf8');
const deployWorkflow=fs.readFileSync('.github/workflows/ovh-professional-circle-ux.yml','utf8');
const indexHtml=fs.readFileSync('index.html','utf8');
const helperStart=src.indexOf('function neisMediaPlayingOrVisible(post){');
const helperEnd=src.indexOf('function patchHomeRealtime(options={}){',helperStart);
const homePatchStart=helperEnd;
const homeMarker='window.NEISPatchHomeRealtime=patchHomeRealtime;';
const homePatchEnd=src.indexOf(homeMarker,homePatchStart)+homeMarker.length;
const circlePatchStart=src.indexOf('function circlePostsForRealtimePatch(){',homePatchEnd);
const circleMarker='window.NEISPatchCircleHomeRealtime=patchCircleHomeRealtime;';
const circlePatchEnd=src.indexOf(circleMarker,circlePatchStart)+circleMarker.length;
const renderStart=src.indexOf('const baseRender=render;');
const renderEnd=src.indexOf('\nfunction openFullImage(',renderStart);
assert.ok(helperStart>=0&&helperEnd>helperStart&&homePatchEnd>homePatchStart&&circlePatchEnd>circlePatchStart&&renderEnd>renderStart);
const helper=src.slice(helperStart,helperEnd);
const homePatch=src.slice(homePatchStart,homePatchEnd);
const circlePatch=src.slice(circlePatchStart,circlePatchEnd);
const renderWrapper=src.slice(renderStart,renderEnd);

assert.match(src,/NEIS_YOUTUBE_IFRAME_STAYS_MOUNTED_OFFSCREEN_V1/,'player lifecycle guard must be viewport-independent');
assert.equal((homePatch.match(/if\(!wanted\.has\(id\)\)/g)||[]).length,1,
  'Home cleanup must explicitly handle posts excluded by the active filter or stale snapshot');
assert.match(homePatch,/if\(neisMediaPlayingOrVisible\(node\)\)[\s\S]*media-preserved-outside-filter[\s\S]*else\{\s*node\.remove\(\)/,
  'Home cleanup must keep mounted media connected but hide it from filtered results');
assert.equal((circlePatch.match(/if\(!wanted\.has\(id\)&&!neisMediaPlayingOrVisible\(node\)\)/g)||[]).length,1,
  'Circle cleanup must not remove a card containing a mounted player');
assert.match(homePatch,/if\(!posts\.length\)\{[\s\S]*emptyTemplate\.innerHTML=emptyState/,
  'Home empty state must be updated without replacing the feed node');
assert.equal((circlePatch.match(/retainedMedia=Array\.from\(existing\.values\(\)\)\.some\(neisMediaPlayingOrVisible\)/g)||[]).length,1,
  'Circle empty state must not replace a retained video card');
assert.match(renderWrapper,/lastMediaRenderRoute===currentRoute&&neisVisibleEmbeddedPlayer\(\)/,
  'Same-route render must protect media');
assert.match(renderWrapper,/patchHomeRealtime\(\{forcePostIds\}\)/,
  'Home posts can still update without deleting player');
assert.match(renderWrapper,/lastMediaRenderLang!==state\.lang/,
  'A language change must be detected while an embedded player is mounted');
assert.match(coreRuntime,/NEIS_HOME_FALLBACK_PRESERVES_EMBEDDED_MEDIA_V1/,
  'The direct Home fallback path must also preserve an active embedded player');
assert.match(coreRuntime,/window\.NEISMediaPlaybackGuard\?\.isActive\?\.\(\)/,
  'The fallback guard must check for mounted media before replacing the page');
assert.match(coreRuntime,/window\.NEISPatchHomeRealtime\?\.\(\)/,
  'The fallback guard should still attempt narrow Home card updates');
const videoMarkupStart=src.indexOf('function videoEmbedMarkup(post){');
const videoMarkupEnd=src.indexOf('\nasync function editOwnPost',videoMarkupStart);
assert.ok(videoMarkupStart>=0&&videoMarkupEnd>videoMarkupStart,'The post video renderer must be present.');
const videoMarkup=src.slice(videoMarkupStart,videoMarkupEnd);
assert.match(videoMarkup,/parsed\.embedUrl/,'The original iframe URL must be used directly.');
assert.match(videoMarkup,/loading="lazy"/,'Videos must use native browser lazy loading.');
assert.doesNotMatch(videoMarkup,/post-youtube-lazy|data-neis-youtube-load|mqdefault\.jpg/,'The custom poster loader must not replace the original iframe player.');
assert.match(videoRuntime,/version:'176\.4'/,'The parser runtime must be cache-versioned.');
assert.match(videoRuntime,/rootMargin:'520px 0px'/,'Desktop YouTube players must load only near the viewport.');
assert.match(videoRuntime,/IntersectionObserver/,'Desktop YouTube requests must be gated by viewport proximity.');
assert.match(videoRuntime,/MutationObserver/,'Newly-rendered feed players must also be deferred.');
assert.match(videoMarkup,/data-neis-youtube-src/,'Desktop iframe sources must remain deferred before entering the proximity window.');
assert.match(videoRuntime,/www\.youtube\.com\/embed\//,'The standard YouTube player endpoint must be used.');
assert.doesNotMatch(videoRuntime,/youtube-nocookie\.com\/embed\//,'The old privacy-host endpoint must not remain in the active parser.');
assert.match(deployHelper,/staged_runtime_core = STAGE \/ "runtime-core-v166\.js"/,
  'The focused OVH release must stage the guarded runtime-core asset');
assert.match(deployHelper,/shutil\.copy2\(staged_runtime_core, temporary \/ RUNTIME_CORE_PATH\)/,
  'The focused OVH release must include the guarded fallback runtime');
assert.match(deployHelper,/LIVE_RUNTIME_CORE_HASH_MISMATCH/,
  'The live runtime-core asset must be verified by SHA-256');
assert.match(deployWorkflow,/node qa\/video-playback-stability\.test\.mjs/,
  'The focused release must run the video lifecycle regression');
assert.match(deployWorkflow,/scripts\/runtime-core-v166\.js/,
  'The focused release must stage and verify the fallback runtime');
assert.match(indexHtml,/scripts\/05-social\.js\?v=20261207-youtube-near-viewport-load-v2/,
  'The social feed runtime must use a fresh cache key');
assert.match(indexHtml,/scripts\/social\/video-embeds-v176\.js\?v=176\.4-desktop-proximity-load-v1/,
  'The player activation runtime must use a fresh cache key');
assert.match(indexHtml,/scripts\/runtime-core-v166\.js\?v=166\.2-youtube-fallback-preserve/,
  'The fallback guard runtime must use a fresh cache key');

function createNode(id,feed,iframe){
  const node={
    isConnected:true,
    dataset:{post:String(id),postVersion:'old'},
    classList:{
      contains(name){return name==='post'},
      toggle(){},
      add(){},
      remove(){}
    },
    attributes:{},
    setAttribute(name,value){this.attributes[name]=value},
    removeAttribute(name){delete this.attributes[name]},
    querySelectorAll(){return iframe?[iframe]:[]},
    querySelector(){return null},
    remove(){
      this.isConnected=false;
      feed.children=feed.children.filter(item=>item!==this);
    },
    replaceWith(replacement){
      const index=feed.children.indexOf(this);
      if(index>=0)feed.children.splice(index,1,replacement);
      this.isConnected=false;
      replacement.isConnected=true;
    }
  };
  return node;
}
function createFeed(initialNode){
  let html='';
  let writes=0;
  const feed={
    children:initialNode?[initialNode]:[],
    querySelector(){return this.children.find(node=>node.classList?.contains('empty'))||null},
    querySelectorAll(){return this.children.filter(node=>node.classList?.contains('empty'))},
    appendChild(node){this.children.push(node);node.isConnected=true;return node},
    insertBefore(node,anchor){
      const index=this.children.indexOf(anchor);
      if(index<0)this.children.push(node);else this.children.splice(index,0,node);
      node.isConnected=true;
      return node;
    }
  };
  Object.defineProperty(feed,'innerHTML',{
    get(){return html},
    set(value){writes++;html=String(value);feed.children.forEach(node=>{node.isConnected=false});feed.children=[]}
  });
  return {feed,get writes(){return writes},get html(){return html}};
}
function createPatchContext(view,feedSelector,node){
  const state={
    view,
    circleTab:'home',
    activeCircleId:'circle-1',
    circleQuery:'',
    posts:[],
    liked:[],
    saved:[]
  };
  const feedRoot={querySelectorAll(){return feedSelector==='#view .feed'?feed.children:[]}};
  const document={
    querySelector(selector){
      if(selector===feedSelector)return patchDom.feed;
      if(selector==='#view')return feedRoot;
      return null;
    },
    querySelectorAll(){return []},
    createElement(tag){
      if(tag!=='template')throw new Error('Unexpected element type: '+tag);
      const template={content:{firstElementChild:null}};
      Object.defineProperty(template,'innerHTML',{set(value){
        template.content.firstElementChild={
          isConnected:false,
          classList:{contains(name){return name==='empty'}}
        };
      }});
      return template;
    }
  };
  const patchDom=createFeed(node);
  const context={
    window:{innerHeight:900,innerWidth:1440,NEISPublicPolls:{}},
    document,
    state,
    authUser:{id:'student'},
    same:(a,b)=>String(a)===String(b),
    normalize:value=>String(value||'').toLowerCase(),
    match:()=>true,
    homePostsForRealtimePatch:()=>[],
    renderHomePostNode:()=>{throw new Error('No replacement node should be required in this stale-row test')},
    circlePostCard:()=>'<article class="post"></article>',
    syncHomePostEngagement(){},
    updateBadges(){},
    bindV6(){},
    emptyState:()=>'<div class="empty">No posts</div>',
    t:()=> 'No posts'
  };
  vm.createContext(context);
  vm.runInContext(helper+'\n'+homePatch+'\n'+circlePatch,context);
  return {context,state,patchDom,node};
}

// Regression: a transient data snapshot that omits a visible YouTube post must
// not remove its card, even when it is scrolled far outside the viewport.
{
  const iframe={
    tagName:'IFRAME',
    src:'https://www.youtube.com/embed/dQw4w9WgXcQ?playsinline=1&rel=0',
    getAttribute(name){return name==='src'?this.src:null},
    getBoundingClientRect(){return {top:1400,bottom:1800,left:30,right:750,width:720,height:400}}
  };
  const {context,patchDom,node}=createPatchContext('home','#view .feed',null);
  const card=createNode('video-post',patchDom.feed,iframe);
  patchDom.feed.children.push(card);
  card.isConnected=true;
  assert.equal(context.neisMediaPlayingOrVisible(card),true);
  assert.equal(context.patchHomeRealtime(),true);
  assert.equal(card.isConnected,true,'Home refresh must retain the post if its row is temporarily absent');
  assert.equal(card.querySelectorAll()[0],iframe,'Home refresh must preserve the exact iframe node');
  assert.equal(iframe.src,'https://www.youtube.com/embed/dQw4w9WgXcQ?playsinline=1&rel=0','Home refresh must not change the iframe URL');
  assert.equal(patchDom.writes,0,'Home refresh must not replace the feed with its empty state');
  assert.equal(card.attributes['aria-hidden'],'true','A filtered-out mounted player must be removed from the visible result set');
  assert.ok(patchDom.feed.children.some(node=>node.classList?.contains('empty')),'A filtered result with no visible posts should show its empty state');
}
// Ordinary stale cards without an initialized player remain removable.
{
  const {context,patchDom,node}=createPatchContext('home','#view .feed',null);
  const card=createNode('stale-post',patchDom.feed,null);
  patchDom.feed.children.push(card);
  card.isConnected=true;
  context.patchHomeRealtime();
  assert.equal(card.isConnected,false,'A stale ordinary card should still be removed');
  assert.equal(patchDom.writes,0,'Empty-state updates must not clear and rebuild the feed container');
  assert.ok(patchDom.feed.children.some(node=>node.classList?.contains('empty')),'An actually empty feed should still show its empty state');
}
// The same protection applies to Circle Home feeds.
{
  const iframe={
    tagName:'IFRAME',
    src:'https://www.youtube.com/embed/dQw4w9WgXcQ?playsinline=1&rel=0',
    getAttribute(name){return name==='src'?this.src:null}
  };
  const {context,patchDom}=createPatchContext('circle-detail','#view .circle-home-feed',null);
  const card=createNode('circle-video-post',patchDom.feed,iframe);
  patchDom.feed.children.push(card);
  card.isConnected=true;
  context.patchCircleHomeRealtime();
  assert.equal(card.isConnected,true,'Circle refresh must retain the post if its row is temporarily absent');
  assert.equal(card.querySelectorAll()[0],iframe,'Circle refresh must preserve the exact iframe node');
  assert.equal(patchDom.writes,0,'Circle refresh must not replace the feed with its empty state');
}

// Same-route render protection remains active off-screen, while real navigation
// still performs the normal page render.
const iframe={tagName:'IFRAME',src:'https://www.youtube.com/embed/dQw4w9WgXcQ?playsinline=1&rel=0',
  getAttribute(name){return name==='src'?this.src:null}};
const player={isConnected:true,querySelectorAll(){return [iframe]}};
let mediaMounted=true,baseRenders=0,partialUpdates=0,badgeUpdates=0;
const context={
  window:{innerHeight:900,innerWidth:1440,NEISPublicPolls:{}},
  location:{hash:'#/home'},
  document:{
    querySelector(selector){
      if(selector==='#view')return {querySelectorAll(){return mediaMounted?[player]:[]}};
      return null;
    },
    querySelectorAll(){return []}
  },
  state:{view:'home',onboardingComplete:true,lang:'en'},
  authUser:{id:'student'},
  render(){baseRenders++},
  syncHomeChromePreservingFeed(){return false},
  homePostsForRealtimePatch(){return []},
  patchHomeRealtime(){partialUpdates++},
  patchCircleHomeRealtime(){partialUpdates++},
  updateBadges(){badgeUpdates++},
  requestAnimationFrame(){},
  fitMobileConversationList(){},
  $(){return null},
  bindV6(){},
  connectionsView(){},searchView(){},notificationsView(){},profileView(){},circleView(){}
};
vm.createContext(context);
vm.runInContext(helper+'\n'+renderWrapper,context);
assert.equal(context.window.NEISMediaPlaybackGuard.isProtected(player),true,'mounted iframe stays protected below the viewport');
assert.equal(context.window.NEISMediaPlaybackGuard.isActive(),true,'off-screen embedded player still blocks same-route full render');
context.render();
assert.equal(baseRenders,1,'initial render must work');
context.render();
assert.equal(baseRenders,1,'same-route refresh must NOT tear down iframe');
assert.equal(partialUpdates,1,'Home updates may patch other cards');
assert.equal(badgeUpdates,2);
context.location.hash='#/notifications';
context.render();
assert.equal(baseRenders,2,'different route must perform full render for navigation');
assert.equal(context.state.view,'home');
mediaMounted=false;context.location.hash='#/home';context.render();
assert.equal(baseRenders,3,'when media is gone a full refresh is allowed');

console.log('VIDEO_EMBED_STAYS_MOUNTED_DURING_ALL_SAME_ROUTE_REFRESHES=PASS');
