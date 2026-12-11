import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const social=fs.readFileSync(new URL('../scripts/05-social.js',import.meta.url),'utf8');
const applyStart=social.indexOf('function applyRoute(){');
const applyEnd=social.indexOf('\nconst priorNav=nav;',applyStart);
assert.ok(applyStart>=0&&applyEnd>applyStart,'The main router must be available for direct post links.');
const applySource=social.slice(applyStart,applyEnd);
assert.ok(applySource.includes("openNotificationPostTarget({entity_type:'post',entity_id:postId,route:directRoute}"),
  'Pasted post links must invoke the targeted post hydrator, not only poll the current Home DOM.');
assert.ok(social.includes("const currentHash=typeof location!=='undefined'?String(location.hash||''):'';")&&
  social.includes("if(currentHash!=='#/'+destination)routeTo(destination)"),
  'Post hydration must avoid re-running the route when the exact target hash is already active, while remaining safe outside browsers.');
const routeStart=social.indexOf('function notificationTargetRoute(item){');
const delegateStart=social.indexOf('/* Notifications use one capture-phase click path',routeStart);
assert.ok(routeStart>=0&&delegateStart>routeStart,'Notification route helpers must remain isolated.');
const source=social.slice(routeStart,delegateStart);
const calls={routes:[],queries:[],handled:[],focused:0};
let resolvePost;
const pendingPost=new Promise(resolve=>{resolvePost=resolve});
const postNode={classList:{add(){},remove(){}},scrollIntoView(){calls.focused++}};
const context={
  console,Promise,Date,encodeURIComponent,
  CSS:{escape:value=>String(value)},
  requestAnimationFrame:callback=>callback(),
  setTimeout:callback=>{callback();return 1},
  location:{hash:'#/notifications'},
  state:{posts:[],notificationPostTarget:''},
  authUser:{id:'viewer-1'},
  same:(a,b)=>String(a)===String(b),
  postRealtimeFields:'id,author_id,circle_id',
  document:{querySelector(selector){return selector==='#post-post-1'?postNode:null}},
  routeTo(route){
    calls.routes.push(route);
    context.location.hash='#/'+route;
    context.state.view=route.startsWith('circles/')?'circle-detail':'home';
  },
  handlePostRealtime:async payload=>{
    calls.handled.push(payload);
    const row={...payload.new,user:'Author',likes:0,comments:0};
    const index=context.state.posts.findIndex(item=>String(item.id)===String(row.id));
    if(index>=0)context.state.posts[index]=row;
    else context.state.posts.unshift(row);
  },
  sb:{
    from(table){
      assert.equal(table,'posts');
      return {
        select(fields){calls.queries.push({table,fields,filters:[]});this.q=calls.queries.at(-1);return this},
        eq(column,value){this.q.filters.push([column,value]);return this},
        maybeSingle(){return pendingPost}
      };
    }
  }
};
vm.createContext(context);
vm.runInContext(source,context,{filename:'notification-post-hydration.js'});

const publicPostPromise=context.openNotificationPostTarget({
  entity_type:'post',entity_id:'post-1',route:'post/post-1'
},'post/post-1');
assert.deepEqual(calls.routes,['post/post-1'],'Home must open immediately without waiting for the post query.');
assert.deepEqual(calls.queries,[{
  table:'posts',fields:'id,author_id,circle_id',filters:[['id','post-1']]
}],'Only the notification target post should be fetched.');
resolvePost({data:{id:'post-1',author_id:'author-1',circle_id:null},error:null});
assert.equal(await publicPostPromise,true);
assert.equal(context.state.posts[0].id,'post-1','Fetched post must enter the feed state.');
assert.equal(calls.focused,1,'The hydrated post should be highlighted and focused.');

let resolveCirclePost;
const pendingCirclePost=new Promise(resolve=>{resolveCirclePost=resolve});
context.sb={
  from(table){
    assert.equal(table,'posts');
    return {
      select(fields){calls.queries.push({table,fields,filters:[]});this.q=calls.queries.at(-1);return this},
      eq(column,value){this.q.filters.push([column,value]);return this},
      maybeSingle(){return pendingCirclePost}
    };
  }
};
context.location.hash='#/notifications';
context.state.posts=[];
const circlePostPromise=context.openNotificationPostTarget({
  entity_type:'post',entity_id:'post-2',route:'post/post-2'
},'post/post-2');
assert.equal(calls.routes.at(-1),'post/post-2');
resolveCirclePost({data:{id:'post-2',author_id:'author-2',circle_id:'circle-2'},error:null});
assert.equal(await circlePostPromise,true);
assert.equal(calls.routes.at(-1),'circles/circle-2/home?post=post-2','Circle posts should resolve to their own Circle feed.');
assert.equal(context.state.posts[0].id,'post-2');

console.log('Notification post hydration and immediate feed insertion contract passed.');
