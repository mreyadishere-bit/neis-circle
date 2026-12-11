import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync('scripts/hash-route-open-v1.js','utf8');
const listeners={};
const calls=[];
let hash='#/profile/student-7';
const storage=new Map();
const context={
  Date,JSON,URLSearchParams,decodeURIComponent,
  location:{get hash(){return hash}},
  sessionStorage:{
    setItem(key,value){storage.set(key,String(value))},
    getItem(key){return storage.get(key)||null},
    removeItem(key){storage.delete(key)}
  },
  document:{
    readyState:'complete',
    body:{classList:{contains(name){return name==='app-ready'}}},
    addEventListener(){}
  },
  state:{view:'home'},
  addEventListener(type,handler){listeners[type]=handler},
  MutationObserver:class{observe(){}},
  window:{NEISAppNavigation:{navigate(route){calls.push(route)}}}
};
vm.createContext(context);
vm.runInContext(source,context,{filename:'hash-route-open-v1.js'});

assert.deepEqual(calls,['profile/student-7'],
  'An initial pasted Profile URL must resolve to its exact profile ID.');

for(const route of [
  'post/post-9',
  'messages/conversation-3?message=message-8',
  'connections/followers',
  'articles/article-4',
  'gallery/art',
  'opportunities?opportunity=opp-2',
  'study?resource=resource-6',
  'circles/circle-5'
]){
  hash='#/'+route;
  listeners.hashchange();
}
assert.deepEqual(calls.slice(1),[
  'post/post-9',
  'messages/conversation-3?message=message-8',
  'connections/followers',
  'articles/article-4',
  'gallery/art',
  'opportunities?opportunity=opp-2',
  'study?resource=resource-6',
  'circles/circle-5'
],'Nested links and target query parameters must be handed to the main router unchanged.');

hash='#/profile/student-7';
listeners.hashchange();
assert.equal(calls.at(-1),'profile/student-7',
  'Revisiting a specific Profile URL must remain supported after another route.');

console.log('Direct nested-route dispatch and query preservation tests passed.');
