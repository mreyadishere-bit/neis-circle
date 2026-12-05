import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const social=fs.readFileSync('scripts/05-social.js','utf8');
const css=fs.readFileSync('styles/theme-refinements-v1.css','utf8');
const html=fs.readFileSync('index.html','utf8');

const routeStart=social.indexOf('function notificationTargetRoute(item){');
const delegateStart=social.indexOf('/* Notifications use one capture-phase click path',routeStart);
const delegateEnd=social.indexOf('\n\nconst originalAdmin=admin;',delegateStart);
assert.ok(routeStart>=0&&delegateStart>routeStart&&delegateEnd>delegateStart,
  'Notification route and delegated click implementation must remain present.');
const routeSource=social.slice(routeStart,delegateStart);
const delegateSource=social.slice(delegateStart,delegateEnd);
new vm.Script(routeSource+'\n'+delegateSource,{filename:'notification-click-path.js'});

const calls={route:[],badge:0,db:[],listener:null,capture:false,refresh:0};
let resolveDb;
const pendingDb=new Promise(resolve=>{resolveDb=resolve});
const context={
  console,
  Date,
  Promise,
  encodeURIComponent,
  state:{
    notifications:[{id:'n-post',entity_type:'post',entity_id:'post-1',route:'post/post-1',read_at:null}],
    posts:[{id:'post-1',circle_id:'circle-1'}]
  },
  authUser:{id:'user-1'},
  same:(a,b)=>String(a)===String(b),
  updateBadges(){calls.badge++},
  routeTo(route){calls.route.push(route)},
  refreshNotificationsOnly(){calls.refresh++;return Promise.resolve()},
  sb:{
    from(table){
      assert.equal(table,'notifications');
      const query={
        update(payload){calls.db.push({payload,filters:[]});this.current=calls.db.at(-1);return this},
        eq(column,value){this.current?.filters.push([column,value]);return this},
        then(resolve,reject){return pendingDb.then(resolve,reject)}
      };
      return query;
    }
  },
  document:{
    addEventListener(type,handler,capture){
      assert.equal(type,'click');
      calls.listener=handler;
      calls.capture=!!capture;
    }
  }
};
context.window=context;
vm.createContext(context);
vm.runInContext(routeSource+'\n'+delegateSource,context,{filename:'notification-click-path.js'});

assert.equal(calls.capture,true,'Notification handler must run in capture phase.');
assert.equal(calls.route.length,0);
const button={
  dataset:{openNotification:'n-post',route:'post/post-1'},
  closest(selector){return selector==='[data-open-notification]'?this:null}
};
const child={closest(selector){return selector==='[data-open-notification]'?button:null}};
let prevented=0,stopped=0,immediate=0;
calls.listener({
  target:child,
  preventDefault(){prevented++},
  stopPropagation(){stopped++},
  stopImmediatePropagation(){immediate++}
});

// Navigation and local read state must be synchronous; Supabase is still pending.
assert.deepEqual(calls.route,['circles/circle-1/home?post=post-1']);
assert.ok(context.state.notifications[0].read_at,'The notification must be marked read immediately.');
assert.equal(calls.badge,1);
assert.equal(prevented,1);
assert.equal(stopped,1);
assert.equal(immediate,1);
assert.equal(calls.db.length,0,'The database request must not block the initial navigation.');
await new Promise(resolve=>setTimeout(resolve,0));
assert.equal(calls.db.length,1);
assert.deepEqual(calls.db[0].payload,{read_at:context.state.notifications[0].read_at});
assert.deepEqual(calls.db[0].filters,[['user_id','user-1'],['id','n-post']]);
resolveDb({error:null});
await new Promise(resolve=>setTimeout(resolve,0));

assert.equal(context.notificationTargetRoute({
  entity_type:'profile',entity_id:'student-7',
  route:'https://neiscircle.site/#/profile/student-7'
}),'profile/student-7','Absolute/hash profile links must normalize to the app route.');
assert.equal(context.notificationTargetRoute({
  entity_type:'article',entity_id:'article-5',route:''
}),'articles/article-5','Article notifications need a direct fallback target.');
assert.equal(context.notificationTargetRoute({
  entity_type:'opportunity',entity_id:'opp-2',route:''
}),'opportunities?opportunity=opp-2','Opportunity notifications need a direct fallback target.');
assert.equal(context.notificationTargetRoute({
  entity_type:'study_resource',entity_id:'resource-3',route:''
}),'study?resource=resource-3','Study notifications need a direct fallback target.');

assert.match(css,/#view \\.notification-row\\s*\\{/);
assert.match(css,/cursor: pointer !important/);
assert.match(css,/pointer-events: auto !important/);
assert.match(css,/#view \\.notification-row > \\*\\s*\\{\\s*pointer-events: none !important/s);
assert.match(html,/scripts\\/05-social\\.js\\?v=20261205-notification-click-routing-v1/);
assert.match(html,/styles\\/theme-refinements-v1\\.css\\?v=20261205-notifications-clickability-v1/);

console.log('Notification click, immediate navigation, target fallback, and affordance tests passed.');
