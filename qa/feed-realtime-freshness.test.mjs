import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source=fs.readFileSync(new URL('../scripts/05-social.js',import.meta.url),'utf8');
const start=source.indexOf('function syncPostTextContent(node,post){');
const end=source.indexOf('\nasync function refreshPostReactionCount',start);
assert.ok(start>=0&&end>start,'visible post update helpers must exist');
const subject=source.slice(start,end);

function fixture({view='saved',circleId=null,mediaProtected=false,insideHome=false,insideCircle=false}={}){
  const post={id:42,author_id:'u1',user:'Updated name',meta:'Grade 11 · Sadat City',time:'Now',kind:'Discussion',title:'Updated title',body:'Updated body',tags:['Physics','Robotics'],likes:3,comments:2,circle_id:circleId};
  const title={textContent:'Old title'};
  const body={textContent:'Old body',dir:'',setAttribute(name,value){this[name]=value}};
  const author={textContent:'Old name'};
  const meta={textContent:'Old meta'};
  const kind={textContent:'Old kind'};
  const tagRow={children:[],replaceChildren(...children){this.children=children}};
  const node={
    mediaProtected,
    replacedWith:null,
    closest(selector){return selector==='.feed'&&insideHome?{}:selector==='.circle-home-feed'&&insideCircle?{}:null},
    querySelector(selector){
      return {'.post-person b':author,'.post-person small':meta,'.post-kind':kind,'h3':title,'.post-body':body,'.tag-row':tagRow}[selector]||null;
    },
    replaceWith(replacement){this.replacedWith=replacement}
  };
  const engagement=[];
  let homeOptions=null,circleOptions=null,homeRenders=0,circleRenders=0;
  const document={
    querySelectorAll(selector){assert.equal(selector,'#view .post[data-post="42"]');return [node]},
    createElement(tag){return {tagName:tag,dataset:{},setAttribute(name,value){this[name]=value}}}
  };
  const window={
    NEISPatchHomeRealtime(options){homeOptions=options;return true},
    NEISPatchCircleHomeRealtime(options){circleOptions=options;return true}
  };
  const context={
    state:{view,circleTab:'home',posts:[post],liked:[],saved:[],lang:'en'},
    window,document,CSS:{escape:String},same:(a,b)=>String(a)===String(b),
    neisMediaPlayingOrVisible:element=>element.mediaProtected===true,
    renderHomePostNode(value){homeRenders++;return {type:'home-post',post:value}},
    renderCirclePostNode(value){circleRenders++;return {type:'circle-post',post:value}},
    syncHomePostEngagement(element,value){engagement.push({element,value})},
    t:(english)=>english,
    console,Array
  };
  vm.runInNewContext('(function(){'+subject+';window.patchVisiblePostState=patchVisiblePostState})()',context);
  return {post,node,title,body,author,meta,kind,tagRow,engagement,window,context,get homeOptions(){return homeOptions},get circleOptions(){return circleOptions},get homeRenders(){return homeRenders},get circleRenders(){return circleRenders}};
}

{
  const f=fixture({view:'saved'});
  f.window.patchVisiblePostState(42,{force:true});
  assert.equal(f.homeRenders,1,'an edited standard post is replaced in a non-Home feed');
  assert.equal(f.node.replacedWith.type,'home-post');
  assert.equal(f.node.replacedWith.post.title,'Updated title');
  assert.equal(f.engagement.length,1,'engagement is synchronized after replacement');
}
{
  const f=fixture({view:'saved',mediaProtected:true});
  f.window.patchVisiblePostState(42,{force:true});
  assert.equal(f.node.replacedWith,null,'a mounted player card is never replaced during an edit');
  assert.equal(f.title.textContent,'Updated title','visible title updates without destroying the player');
  assert.equal(f.body.textContent,'Updated body','visible body updates without destroying the player');
  assert.equal(f.author.textContent,'Updated name','visible author updates without destroying the player');
  assert.equal(f.tagRow.children.length,2,'tags update without replacing the player card');
  assert.equal(f.engagement.length,1);
}
{
  const f=fixture({view:'saved',circleId:'circle-1'});
  f.window.patchVisiblePostState(42,{force:true});
  assert.equal(f.circleRenders,1,'Circle posts retain their specialized card renderer outside the Circle feed');
  assert.equal(f.node.replacedWith.type,'circle-post');
}
{
  const f=fixture({view:'home',insideHome:true});
  f.window.patchVisiblePostState(42,{force:true});
  assert.equal(Array.from(f.homeOptions.forcePostIds).join(','),'42','Home feed reconciliation remains the owner of Home card updates');
  assert.equal(f.node.replacedWith,null);
}
{
  const f=fixture({view:'circle-detail',insideCircle:true});
  f.window.patchVisiblePostState(42,{force:true});
  assert.equal(Array.from(f.circleOptions.forcePostIds).join(','),'42','Circle feed reconciliation remains the owner of Circle card updates');
  assert.equal(f.node.replacedWith,null);
}
assert.ok(source.includes('function syncPostTextContent(node,post){'),'the in-place feed freshness helper must exist in the deployed source');
assert.ok(source.includes("patchVisiblePostState(id,{force:event==='UPDATE'})"),'Post UPDATE events must request an immediate visible-card patch');
console.log('Feed realtime freshness tests passed.');
