import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source=fs.readFileSync(new URL('../scripts/secondary-data-v173.js',import.meta.url),'utf8');

class SessionStorageMock {
  constructor(){this.map=new Map()}
  get length(){return this.map.size}
  key(index){return [...this.map.keys()][index]??null}
  getItem(key){return this.map.has(String(key))?this.map.get(String(key)):null}
  setItem(key,value){this.map.set(String(key),String(value))}
  removeItem(key){this.map.delete(String(key))}
}

function makeContext(storage,counts,{hangGallery=false,fastTimers=false}={}){
  const rows={
    articles:[{id:1,title_en:'A',status:'published'}],
    gallery_items:[{id:2,caption_en:'G'}],
    profile_badges:[{user_id:'u1',badge_key:'community_builder'}]
  };
  class Query {
    constructor(table){this.table=table}
    select(){return this}
    order(){return this}
    abortSignal(signal){this.signal=signal;return this}
    then(resolve,reject){
      counts[this.table]=(counts[this.table]||0)+1;
      if(this.table==='gallery_items'&&hangGallery)return new Promise(()=>{});
      return Promise.resolve({data:rows[this.table]||[],error:null}).then(resolve,reject);
    }
  }
  const context={
    console,
    setTimeout:fastTimers?(fn)=>setTimeout(fn,5):setTimeout,
    clearTimeout,
    AbortController,
    sessionStorage:storage,
    state:{articles:[],gallery:[],profileBadges:[],reports:[],isAdmin:true,view:'home'},
    authUser:{id:'u1'},
    sb:{
      from(table){return new Query(table)},
      rpc(name){
        assert.equal(name,'admin_report_details');
        counts.reports=(counts.reports||0)+1;
        return Promise.resolve({data:[{id:'r1'}],error:null});
      }
    },
    render(){counts.render=(counts.render||0)+1}
  };
  context.window=context;
  vm.createContext(context);
  vm.runInContext(source,context,{filename:'secondary-data-v173.js'});
  return context;
}

const storage=new SessionStorageMock();
const counts={};
let context=makeContext(storage,counts);

assert.equal(context.NEISSecondaryData.version,'173.2');

await context.NEISSecondaryData.loadArticles();
await context.NEISSecondaryData.loadArticles();
assert.equal(counts.articles,1,'fresh articles must be single-flight/cached in memory');

await context.NEISSecondaryData.loadGallery();
await context.NEISSecondaryData.loadGallery();
assert.equal(counts.gallery_items,1,'fresh gallery must not refetch');

await context.NEISSecondaryData.loadBadges();
await context.NEISSecondaryData.loadBadges();
assert.equal(counts.profile_badges,1,'fresh badges must not refetch');

await context.NEISSecondaryData.loadReports();
await context.NEISSecondaryData.loadReports();
assert.equal(counts.reports,1,'reports may use short in-memory TTL');

context=makeContext(storage,counts);
await context.NEISSecondaryData.loadArticles();
await context.NEISSecondaryData.loadGallery();
await context.NEISSecondaryData.loadBadges();
assert.equal(counts.articles,1,'articles should reuse session cache after runtime reload');
assert.equal(counts.gallery_items,1,'gallery should reuse session cache after runtime reload');
assert.equal(counts.profile_badges,1,'badges should reuse session cache after runtime reload');

await context.NEISSecondaryData.loadReports();
assert.equal(counts.reports,2,'private reports must not persist in session storage');

await context.NEISSecondaryData.loadArticles({force:true,useCache:false});
assert.equal(counts.articles,2,'forced article refresh must hit the backend');


storage.setItem('neis-secondary-v173:u1:gallery',JSON.stringify({
  savedAt:Date.now()-10*60*1000,
  rows:[{id:99,category:'art',image_url:'/stale.jpg'}]
}));
context=makeContext(storage,counts);
context.state.view='gallery';
const staleGallery=await context.NEISSecondaryData.loadGallery();
assert.equal(staleGallery[0].id,99,'stale Gallery rows must be returned immediately');
await new Promise(resolve=>setTimeout(resolve,0));
assert.equal(context.state.gallery[0].id,2,'background refresh must replace stale Gallery rows');
assert.equal(context.state.galleryLoading,false,'Gallery loading state must clear after the refresh');
assert.ok(counts.gallery_items>=2,'stale Gallery cache must trigger a background request');
assert.ok(counts.render>=1,'the visible Gallery must render after changed rows arrive');

context.NEISSecondaryData.clearUser();
assert.equal(storage.length,0,'clearUser must clear persistent secondary caches');

console.log('Secondary data unit test passed.');


// A stalled Gallery request must settle instead of leaving its skeleton indefinitely.
const timeoutCounts={};
const timeoutContext=makeContext(new SessionStorageMock(),timeoutCounts,{hangGallery:true,fastTimers:true});
await assert.rejects(timeoutContext.NEISSecondaryData.loadGallery(),/gallery_load_timeout/);
assert.equal(timeoutContext.state.galleryLoaded,true,'timed-out Gallery load must finish its loading state');
assert.equal(timeoutContext.state.galleryLoading,false,'timed-out Gallery load must clear its loading flag');
assert.equal(timeoutContext.state.galleryLoadError,true,'timed-out Gallery load must expose an error for retry');
