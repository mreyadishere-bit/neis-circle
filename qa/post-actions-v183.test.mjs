import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync('scripts/social/post-actions-v183.js','utf8');
const social=fs.readFileSync('scripts/05-social.js','utf8');
const listeners={};
const calls={db:[],comments:[],shares:[],toasts:[],saves:0,patches:[]};
const posts=[
  {id:'circle-post-1',circle_id:'circle-1',likes:4},
  {id:'home-post-2',likes:2}
];
const state={posts,liked:[],saved:[]};
const dbCounts=new Map([['circle-post-1',4],['home-post-2',2]]);\nlet failNext=false,canUseAccount=true,holdNextRefresh=false,refreshStartedResolve=null,releaseHeldRefresh=null;
const document={addEventListener(type,handler,options){(listeners[type]??=[]).push({handler,options})}};
const window={prompt:()=>null,__NEISPostActions183:false};
const context={
  window,document,state,
  location:{origin:'https://neiscircle.site',pathname:'/'},
  navigator:{clipboard:{writeText:async value=>calls.shares.push(value)}},
  console,URL,URLSearchParams,setTimeout,clearTimeout,
  sb:{from(){}},authUser:{id:'student-1'},
  requireAccount:()=>canUseAccount,
  liveToggle:async(table,id,on)=>{
    calls.db.push({table,id,on});
    if(failNext){failNext=false;throw new Error('simulated db failure')}
    if(table==='reactions'){
      dbCounts.set(id,Math.max(0,(dbCounts.get(id)||0)+(on?1:-1)));
      // Simulate the realtime event arriving before the write promise settles.
      const post=posts.find(item=>item.id===id);
      if(post)post.likes=Math.max(0,Number(post.likes||0)+(on?1:-1));
    }
  },
  save:()=>{calls.saves++},
  refreshPostReactionCount:async id=>{
    if(holdNextRefresh){
      holdNextRefresh=false;
      refreshStartedResolve?.();
      await new Promise(resolve=>{releaseHeldRefresh=resolve});
    }
    const post=posts.find(item=>item.id===id);
    if(post)post.likes=dbCounts.get(id)||0;
  },
  patchVisiblePostState:id=>calls.patches.push(id),
  comments:async id=>calls.comments.push(id),
  toast:message=>calls.toasts.push(String(message)),
  safeError:error=>error.message
};
vm.runInNewContext(source,context,{filename:'post-actions-v183.js'});
assert.equal(listeners.click.length,1,'one delegated click handler should be installed');
assert.equal(listeners.click[0].options,true,'capture phase must run before legacy bubbling');
const handle=listeners.click[0].handler;
function makeButton(action,id){
  const classes=new Set(),attributes={};
  return {
    dataset:{action,id},disabled:false,isConnected:true,
    classList:{toggle(name,enabled){if(enabled)classes.add(name);else classes.delete(name)},contains(name){return classes.has(name)}},
    setAttribute(name,value){attributes[name]=String(value)},
    getAttribute(name){return attributes[name]??null},
    classes,attributes
  };
}
async function click(button){
  const event={
    target:{closest:selector=>selector==='#view .post .post-actions [data-action]'?button:null},
    prevented:false,stopped:false,immediate:false,
    preventDefault(){this.prevented=true},stopPropagation(){this.stopped=true},
    stopImmediatePropagation(){this.immediate=true}
  };
  await handle(event);
  return event;
}
let button=makeButton('like','circle-post-1');
let refreshWait;
const refreshStarted=new Promise(resolve=>{refreshStartedResolve=resolve});
holdNextRefresh=true;
const inFlightClick=click(button);
await refreshStarted;
// A single database/realtime like may change the count once, never twice.
assert.equal(posts[0].likes,5,'optimistic UI plus realtime must not double-increment the count');
releaseHeldRefresh();
let event=await inFlightClick;
assert.ok(event.prevented&&event.stopped&&event.immediate,'legacy bubble handler must not double-run');
assert.deepEqual(calls.db.at(-1),{table:'reactions',id:'circle-post-1',on:true});
assert.ok(state.liked.includes('circle-post-1'));
assert.equal(button.getAttribute('aria-pressed'),'true');
assert.equal(posts[0].likes,5,'authoritative refresh must preserve the single like');

button=makeButton('like','circle-post-1');
await click(button);
assert.deepEqual(calls.db.at(-1),{table:'reactions',id:'circle-post-1',on:false});
assert.equal(state.liked.includes('circle-post-1'),false);
assert.equal(posts[0].likes,4,'unlike must decrement exactly once');

button=makeButton('save','circle-post-1');
await click(button);
assert.deepEqual(calls.db.at(-1),{table:'bookmarks',id:'circle-post-1',on:true});
assert.ok(state.saved.includes('circle-post-1'));
assert.ok(calls.patches.includes('circle-post-1'));

button=makeButton('comments','circle-post-1');
await click(button);
assert.deepEqual(calls.comments,['circle-post-1']);

button=makeButton('share','circle-post-1');
await click(button);
assert.equal(calls.shares.at(-1),'https://neiscircle.site/#/circles/circle-1/home?post=circle-post-1');
button=makeButton('share','home-post-2');
await click(button);
assert.equal(calls.shares.at(-1),'https://neiscircle.site/#/post/home-post-2');

// The exact same delegate handles ordinary Home cards.
button=makeButton('like','home-post-2');
await click(button);
assert.ok(state.liked.includes('home-post-2'));
assert.deepEqual(calls.db.at(-1),{table:'reactions',id:'home-post-2',on:true});

// A failed write rolls back optimistic state and restores the control.
failNext=true;
button=makeButton('save','home-post-2');
await click(button);
assert.equal(state.saved.includes('home-post-2'),false);
assert.equal(button.getAttribute('aria-pressed'),'false');
assert.equal(button.disabled,false);
assert.ok(calls.toasts.some(message=>message.includes('simulated db failure')));

// Keep the account gate whenever a live Supabase client is available.
canUseAccount=false;
const before=calls.db.length;
button=makeButton('like','circle-post-1');
await click(button);
assert.equal(calls.db.length,before);
assert.equal(button.disabled,false);

// Unrelated action buttons retain their own handlers.
button=makeButton('edit-post','circle-post-1');
event=await click(button);
assert.equal(event.prevented,false);
assert.equal(event.immediate,false);

for(const selector of [
  '[data-circle-compose]','[data-vote-circle-poll]','[data-close-circle-poll]',
  '[data-circle-poll-settings]','[data-circle-poll-settings-post]',
  '[data-circle-poll-voters]','[data-edit-post]','[data-delete-post]',
  '[data-report-target]','[data-topic]'
])assert.ok(social.includes(selector),'Circle binder missing '+selector);
assert.ok(social.includes('const baseRender=render;')&&social.includes('bindV6()'));
assert.ok(window.NEISPostActionDelegate);
assert.ok(calls.saves>=3);
console.log('POST_ACTIONS_V183=PASS');
