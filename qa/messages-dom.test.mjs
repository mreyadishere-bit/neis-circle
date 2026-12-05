import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source=fs.readFileSync(new URL('../scripts/social/messages-dom-v178.js',import.meta.url),'utf8');
const context={console};
context.window=context;
vm.createContext(context);
vm.runInContext(source,context,{filename:'messages-dom-v178.js'});

const api=context.NEISMessageDom;
assert.equal(api.version,'178.0');

const state={
  view:'messages',
  activeConversationId:'c1',
  liveMessages:[
    {id:'m2',conversation_id:'c1',body:'two',created_at:'2026-10-03T11:00:00Z'},
    {id:'m0',conversation_id:'c2',body:'other',created_at:'2026-10-03T09:00:00Z'},
    {id:'m1',conversation_id:'c1',body:'one',created_at:'2026-10-03T10:00:00Z'},
    {id:'deleted',conversation_id:'c1',deleted_at:'2026-10-03T12:00:00Z',created_at:'2026-10-03T12:00:00Z'}
  ],
  conversations:[]
};

const runtime=api.createRuntime({
  state,
  document:{querySelector:()=>null},
  CSS:{escape:String},
  requestAnimationFrame:fn=>fn(),
  conversationIsVisible:()=>true,
  dmThreadMarkup:()=>'<button></button>',
  messageBubble:()=>'<div></div>',
  emptyState:()=>'<div></div>',
  t:en=>en,
  bindV6:()=>{},
  sortConversations:()=>{}
});

assert.deepEqual(runtime.activeMessages().map(x=>x.id),['m1','m2']);
assert.equal(runtime.patchActiveFlow(),false,'missing flow must not trigger unrelated rendering');
assert.equal(runtime.patchThread('c1'),false,'missing thread container must be a no-op');
assert.equal(runtime.patchCircleFlow({circleId:'circle1',id:'cm1',event:'INSERT',newlyInserted:true}),false,'missing Circle flow must be a no-op');

function makeFlowWithEmptyState(){
  const empty={removed:false,remove(){this.removed=true}};
  const flow={
    scrollHeight:200,scrollTop:100,clientHeight:100,lastElementChild:null,innerHTML:'',
    querySelector(selector){return selector==='.empty'&&!empty.removed?empty:null},
    insertAdjacentHTML(position,markup){this.insertedMarkup=markup;this.lastElementChild={}}
  };
  return {flow,empty};
}
const dmEmpty=makeFlowWithEmptyState();
const dmState={
  view:'messages',activeConversationId:'dm-first',
  liveMessages:[{id:'dm-message-1',conversation_id:'dm-first',body:'Hello',created_at:'2026-12-05T09:00:00Z'}],
  conversations:[]
};
const dmRuntime=api.createRuntime({
  state:dmState,document:{querySelector:selector=>selector==='#chatFlow'?dmEmpty.flow:null},
  CSS:{escape:String},requestAnimationFrame:fn=>fn(),conversationIsVisible:()=>true,
  dmThreadMarkup:()=>'<div></div>',messageBubble:()=>'<div data-message-id="dm-message-1"></div>',
  circleMessageBubble:()=>'<div></div>',emptyState:()=>'<div class="empty">No messages yet</div>',
  t:en=>en,bindV6:()=>{},sortConversations:()=>{}
});
assert.equal(dmRuntime.patchActiveFlow({insertedId:'dm-message-1'}),true);
assert.equal(dmEmpty.empty.removed,true,'DM empty-state must disappear before the first message appears');

const circleEmpty=makeFlowWithEmptyState();
const circleState={
  view:'circle-detail',circleTab:'chat',activeCircleId:'circle-first',
  circleMessages:[{id:'circle-message-1',circle_id:'circle-first',body:'Hello circle',created_at:'2026-12-05T09:00:00Z'}]
};
const circleRuntime=api.createRuntime({
  state:circleState,document:{querySelector:selector=>selector==='#circleChatFlow'?circleEmpty.flow:null},
  CSS:{escape:String},requestAnimationFrame:fn=>fn(),conversationIsVisible:()=>true,
  dmThreadMarkup:()=>'<div></div>',messageBubble:()=>'<div></div>',
  circleMessageBubble:()=>'<div data-message-id="circle-message-1"></div>',
  emptyState:()=>'<div class="empty">No messages yet</div>',
  t:en=>en,bindV6:()=>{},sortConversations:()=>{}
});
assert.equal(circleRuntime.patchCircleFlow({circleId:'circle-first',id:'circle-message-1',event:'INSERT',newlyInserted:true}),true);
assert.equal(circleEmpty.empty.removed,true,'Circle Chat empty-state must disappear before the first message appears');

console.log('Message DOM unit test passed.');
