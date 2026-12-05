import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const root=process.cwd();
const script=fs.readFileSync(root+'/scripts/gallery-pinterest-v1.js','utf8');
const css=fs.readFileSync(root+'/styles/gallery-pinterest-v1.css','utf8');
const navigationCss=fs.readFileSync(root+'/styles/navigation-accent-v1.css','utf8');
const storageDeleteMigration=fs.readFileSync(root+'/supabase/migrations/20261128170000_main_admin_gallery_delete_storage.sql','utf8');
const ownerDeleteMigration=fs.readFileSync(root+'/supabase/migrations/20261128171000_owner_gallery_delete.sql','utf8');
const deployScript=fs.readFileSync(root+'/scripts/ops/ovh-deploy-gallery-visual-v2.py','utf8');
const html=fs.readFileSync(root+'/index.html','utf8');
const social=fs.readFileSync(root+'/scripts/05-social.js','utf8');
const core=fs.readFileSync(root+'/scripts/01-core.js','utf8');
const runtimeCore=fs.readFileSync(root+'/scripts/runtime-core-v166.js','utf8');
const migration=fs.readFileSync(root+'/supabase/migrations/20261128120000_gallery_categories.sql','utf8');

new vm.Script(script,{filename:'gallery-pinterest-v1.js'});
assert.match(script,/function ensureGalleryLoaded\\(\\)/,'Opening Gallery must initiate its own data load.');
assert.match(script,/if\\(state\\.galleryLoaded!==true\\)ensureGalleryLoaded\\(\\)/,'The Gallery route must trigger its first load rather than wait for another feature.');
assert.match(script,/window\\.NEISSecondaryData\\?\\.loadGallery/,'Gallery entry must use the centralized secondary-data loader.');
assert.match(script,/data-gallery-retry/,'Failed Gallery loads must expose a retry control.');
assert.match(script,/t\\('Loading…','جارٍ التحميل…'\\)/,'The image count must not misleadingly show zero while Gallery is loading.');
assert.match(html,/styles\/gallery-pinterest-v1\.css\?v=/,'Gallery CSS must be loaded');
assert.match(html,/scripts\/gallery-pinterest-v1\.js\?v=/,'Gallery script must be loaded');
assert.match(script,/id:'photograph'/,'Photograph category must exist');
assert.match(script,/id:'art'/,'Art category must exist');
assert.match(script,/category:selectedCategory/,'Uploads must save the selected category');
assert.match(script,/state\.galleryCategory=selectedCategory/,'After upload, the selected gallery must remain active');
assert.match(script,/filter\(item=>\(item\.category\|\|'photograph'\)===category\)/,'Gallery view must isolate each category');
assert.match(script,/MAX_FILES=20/,'Batch upload limit must remain 20');
assert.match(script,/\[data-action="new-gallery"\].*newGallery/,'Gallery upload buttons must open the uploader');
assert.match(script,/function bindGalleryControls\(root=document\)/,'Gallery controls must have a shared scoped binder.');
assert.match(script,/bindControls:bindGalleryControls/,'Gallery must expose its scoped control binder through its public module API.');
assert.doesNotMatch(script,/const previousBindV6=bindV6/,'Gallery must not reach across its IIFE for the app-private bindV6 function.');
assert.match(social,/window\.NEISGalleryPinterest\?\.bindControls\?\.\(root\)/,'The app-private v6 renderer must call the Gallery public binder when the module is available.');
assert.match(script,/role="tab" aria-selected="/,'Gallery category tabs must expose the correct selected state.');
assert.match(script,/navigateGalleryCategory\(category\)/,'Gallery tab clicks must use the shared route helper.');
assert.match(script,/document\.addEventListener\('click',handleGalleryCategoryClick,true\)/,'Gallery tab clicks must be delegated from document capture.');
assert.match(social,/window\.NEISAppNavigation=Object\.freeze/,'The Gallery module must have an explicit bridge to the app-private router.');
assert.ok(social.includes("state.galleryCategory=parts[1]==='art'?'art':'photograph'"),'Gallery deep links must restore the Art or Photograph category.');
assert.ok(social.includes("custom.gallery=window.gallery")&&social.includes("bindV6()"),'The custom Gallery view must render and bind its controls.');
assert.match(core,/e\.target\.closest\("\[data-nav\]"\)/,'Global navigation must use the central delegated click handler.');
assert.match(core,/e\.target\.closest\("\[data-action\]"\)/,'Global action buttons must use the central delegated click handler.');
assert.ok(runtimeCore.includes('bindDynamic()')&&runtimeCore.includes('bindV6()'),'The fallback renderer must attach base and feature event handlers.');

assert.match(script,/\[data-approve-gallery\][\s\S]*moderateGallery/,'Admin approval controls must remain wired');
assert.match(script,/MAX_BYTES=8\*1024\*1024/,'Per-image size limit must remain 8 MB');
assert.ok(script.includes('loading=') && script.includes('lazy'),'Gallery images must lazy-load');
assert.match(script,/gallery-pin-meta/,'Gallery cards must show compact uploader metadata');
assert.match(script,/author\.full_name/,'Gallery metadata must prefer the uploader full name');
assert.match(script,/author\.branch/,'Gallery metadata must include the uploader branch');
assert.match(script,/author\.grade/,'Gallery metadata must include the uploader grade');
assert.match(script,/item\.created_at/,'Gallery metadata must show the upload date');
assert.match(script,/data-gallery-uploader-filter/,'Gallery must expose the Everyone uploader filter');
assert.match(script,/value="everyone"/,'Everyone must be the default uploader filter');
assert.match(script,/data-gallery-sort/,'Gallery must expose a sort selector');
assert.match(script,/value="latest"/,'Latest upload must be the default sort order');
assert.match(script,/galleryVisibleItems/,'Gallery grid and lightbox must share the filtered, sorted image list');
assert.match(script,/galleryVisibleItems\(activeCategory\)/,'Lightbox navigation must use the same uploader filter and chronological sort as the Gallery grid');
assert.match(script,/post-gallery-lightbox gallery-post-lightbox/,'Gallery must use the same fullscreen carousel shell as grouped post images');
assert.match(script,/data-gallery-prev[\s\S]*data-gallery-next/,'Gallery viewer must expose previous and next navigation controls');
assert.match(script,/event\.key==='ArrowLeft'[\s\S]*event\.key==='ArrowRight'/,'Gallery viewer must support keyboard image navigation');
assert.match(script,/touchstart[\s\S]*touchend/,'Gallery viewer must support swipe navigation');
assert.match(script,/data-gallery-counter/,'Gallery viewer must show the current image count');
assert.match(script,/NEISImageEditor\?\.editFile/,'Gallery upload must reuse the existing post image crop editor for each selected image');
assert.match(script,/data-gallery-crop/,'Every valid selected Gallery image must expose its own crop action');
assert.match(script,/item\.cropState/,'Gallery upload must preserve the crop state for each image');
assert.match(script,/uploadMedia\(item\.file,'gallery'\)/,'Gallery must upload the cropped file rather than the original selection');
assert.match(css,/\.gallery-post-lightbox/,'Gallery carousel must inherit the grouped-post image viewer layout');
assert.match(css,/\.gallery-lightbox-delete/,'Gallery delete action must remain available inside the fullscreen viewer');
assert.match(css,/\.gallery-batch-preview \.gallery-batch-editable/,'Gallery crop previews must use the post-style editable image tiles');
assert.match(script,/function canDeleteGallery\(item\)/,'Gallery deletion must be available to the uploader and the main admin');
assert.match(script,/item\.author_id[\s\S]*authUser\.id/,'Uploader ownership must be checked against the signed-in user');
assert.match(script,/sb\.rpc\('delete_gallery_item'/,'Deletion must use the owner-aware protected Gallery RPC');
assert.doesNotMatch(script,/admin_delete_moderation_content/,'Gallery deletion must not use the main-admin-only moderation RPC');
assert.match(script,/storage\.from\('community-media'\)\.remove/,'Gallery deletion must clean up the matching Storage object');
assert.doesNotMatch(script,/data-feature-gallery|Featured|Unfeature/,'Feature controls and badges must be removed');
assert.match(css,/\.gallery-masonry\{columns:/,'Gallery must use masonry columns');
assert.match(script,/function galleryMasonryColumnCount/,'Gallery must calculate masonry columns responsively');
assert.match(script,/function galleryMasonryMarkup/,'Gallery must render independent masonry column containers');
assert.match(script,/function bindGalleryImageLoading/,'Gallery thumbnails must recover from delayed and failed image loads');
assert.match(script,/data-gallery-image/,'Gallery thumbnails must be individually tracked');
assert.match(script,/index<eagerCount\?'eager':'lazy'/,'The first visible masonry images must load eagerly while the rest remain lazy');
assert.match(script,/fetchpriority=/,'The first visible masonry images must receive high fetch priority');
assert.match(script,/neis_image_retry/,'A failed Gallery image request must be retried with a fresh request URL');
assert.match(script,/gallery-image-fallback/,'A failed Gallery thumbnail must show a proper media placeholder rather than a metadata-only card');
assert.match(script,/const imageUrl=String\(item\.image_url\|\|''\)\.trim\(\);[\s\S]*const imageMarkup=imageUrl\s*\?/,'Gallery card rendering must explicitly handle missing image URLs');
assert.match(css,/\.gallery-image-fallback\{[\s\S]*aspect-ratio:4\/3/,'Broken Gallery images must preserve a visible image area');
assert.match(script,/columns\[index%count\]\.push\(\{item,index\}\)/,'Newest images must start across the first horizontal row before stacking vertically');
assert.match(script,/galleryMasonryMarkup\(items\)/,'The Gallery must use the masonry waterfall renderer');
assert.match(script,/bindGalleryMasonryResize/,'Gallery masonry must recalculate its column count when the viewport changes');
assert.match(css,/\.gallery-masonry\.gallery-latest-grid\{[\s\S]*grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/,'Pinterest masonry must keep five independent desktop columns');
assert.match(css,/\.gallery-masonry\.gallery-latest-grid \.gallery-masonry-column\{[\s\S]*display:flex[\s\S]*flex-direction:column[\s\S]*gap:15px/,'Each masonry column must stack naturally with gaps, not align cards to fixed-height rows');
assert.match(css,/@media\(max-width:760px\)[\s\S]*gallery-masonry\.gallery-latest-grid\{grid-template-columns:repeat\(3/,'Pinterest masonry must adapt to three columns on tablets');
assert.match(css,/@media\(max-width:480px\)[\s\S]*gallery-masonry\.gallery-latest-grid\{grid-template-columns:repeat\(2/,'Pinterest masonry must adapt to two columns on phones');
assert.match(css,/@media\(max-width:760px\)/,'Tablet layout breakpoint must exist');
assert.match(css,/@media\(max-width:480px\)/,'Mobile layout breakpoint must exist');
assert.match(css,/\.gallery-pin img\{display:block;width:100%;height:auto/,'Gallery images must preserve intrinsic aspect ratio');
assert.match(css,/\.gallery-pin-meta/,'Gallery metadata must remain compact beneath the image');
assert.match(script,/function handleGalleryImageClick\(event\)[\s\S]*?openGalleryImage\(id\)/,'Every Gallery image click must open the full preview through the delegated handler');
assert.match(script,/document\.addEventListener\('click',handleGalleryImageClick,true\)/,'Gallery image clicks must use document-capture delegation');
assert.doesNotMatch(script,/gallery-actions-visible|isMobileTouch/,'The first image tap must not be consumed by a reveal-first step');
assert.match(css,/@media\s*\(max-width: 760px\)[\s\S]*?\.gallery-pin-tools\{opacity:1;pointer-events:auto\}/,'Mobile image actions must remain independently accessible');
assert.match(navigationCss,/\.nav-btn\.active/,'Active desktop navigation must have an explicit theme override');
assert.match(navigationCss,/background: var\(--accent\)/,'Active navigation must use the currently selected accent');
assert.match(navigationCss,/fill: none/,'Active navigation icons must preserve outline geometry');
assert.match(html,/styles\/navigation-accent-v1\.css\?v=/,'Navigation accent stylesheet must be loaded');
assert.match(migration,/add column if not exists category text not null default 'photograph'/i,'Existing rows must migrate safely to Photograph');
assert.match(migration,/check \(category in \('photograph','art'\)\)/i,'Only the two supported categories should be stored');
assert.match(storageDeleteMigration,/neis_community_media_select_main_admin_gallery_v1/,'Main admin must be able to inspect only Gallery object metadata');
assert.match(storageDeleteMigration,/neis_community_media_delete_main_admin_gallery_v1/,'Main admin must be able to delete Gallery objects');
assert.match(storageDeleteMigration,/name like '%\/gallery\/%'/i,'Storage permission must be scoped to Gallery paths');
assert.match(storageDeleteMigration,/mreyadishere@gmail\.com/i,'Storage permission must use the established main-admin identity');
assert.match(deployScript,/GALLERY_STORAGE_ADMIN_POLICIES=VERIFIED/,'Deployment must verify storage policies before reporting success');
assert.match(deployScript,/GALLERY_VIEWER_CROPPER_CONTRACT/,'Deployment must verify the Gallery carousel and crop integration before activation');
assert.match(deployScript,/LIVE_GALLERY_VIEWER_CROPPER_MISMATCH/,'Deployment must verify the live Gallery carousel and crop integration');
assert.match(ownerDeleteMigration,/create or replace function public\.delete_gallery_item\(p_gallery_id bigint\)/i,'Owner-aware Gallery delete RPC must exist');
assert.match(ownerDeleteMigration,/gi\.author_id\s*=\s*caller/i,'The Gallery delete RPC must permit only the image owner');
assert.match(ownerDeleteMigration,/mreyadishere@gmail\.com/i,'The Gallery delete RPC must retain the main-admin override');
assert.match(ownerDeleteMigration,/revoke all on function public\.delete_gallery_item/i,'The owner delete RPC must not be public');
assert.match(deployScript,/pg_dump/,'Owner deletion migration deployment must make a database backup');
assert.match(deployScript,/pg_restore/,'Owner deletion migration deployment must verify the backup');

{
  const listeners={};
  const routes=[];
  const tabs=[
    {dataset:{galleryCategory:'photograph'},attributes:{},setAttribute(name,value){this.attributes[name]=String(value)},focus(){},closest(selector){return selector==='[data-gallery-category]'?this:null}},
    {dataset:{galleryCategory:'art'},attributes:{},setAttribute(name,value){this.attributes[name]=String(value)},focus(){},closest(selector){return selector==='[data-gallery-category]'?this:null}}
  ];
  let documentMock;
  const body={
    children:[],classList:{add(){},remove(){}},
    appendChild(node){node.parentNode=this;node.isConnected=true;this.children.push(node);return node}
  };
  const part=tag=>({
    tagName:tag,dataset:{},attributes:{},style:{},disabled:false,hidden:false,
    setAttribute(name,value){this.attributes[name]=String(value)},
    focus(){documentMock.activeElement=this},addEventListener(){}
  });
  function element(tag){
    const node={
      tagName:tag,dataset:{},attributes:{},style:{},parts:{},children:[],isConnected:false,
      setAttribute(name,value){this.attributes[name]=String(value)},
      addEventListener(){},querySelector(selector){return this.parts[selector]||null},
      focus(){documentMock.activeElement=this},
      remove(){this.isConnected=false;if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(x=>x!==this)}
    };
    Object.defineProperty(node,'innerHTML',{
      set(value){
        this._innerHTML=value;
        this.parts={
          '[data-gallery-image]':part('img'),
          '[data-gallery-counter]':part('div'),
          '[data-gallery-prev]':part('button'),
          '[data-gallery-next]':part('button'),
          '[data-gallery-viewer-close]':part('button'),
          '[data-delete-gallery-modal]':part('button')
        };
      },
      get(){return this._innerHTML||''}
    });
    return node;
  }
  documentMock={
    documentElement:{dir:'ltr'},body,activeElement:null,
    addEventListener(type,handler,capture){(listeners[type]||(listeners[type]=[])).push({handler,capture})},
    removeEventListener(){},
    createElement(tag){return element(tag)},
    querySelectorAll(selector){return selector==='[data-gallery-category]'?tabs:[]},
    querySelector(selector){return selector.includes('"art"')?tabs[1]:tabs[0]}
  };
  const windowMock={
    __neisPinterestGalleryV1:false,__neisGalleryImageClickEventsV1:false,
    NEISAppNavigation:{navigate(path){routes.push(path)}},requestAnimationFrame(callback){callback()}
  };
  const state={
    galleryCategory:'photograph',galleryUploaderFilter:'everyone',gallerySortOrder:'latest',
    gallery:[
      {id:'photo1',category:'photograph',image_url:'https://example.test/photo.jpg',approved:true,created_at:'2026-12-01T10:00:00Z'},
      {id:'art1',category:'art',image_url:'https://example.test/art.jpg',approved:true,created_at:'2026-12-02T10:00:00Z'}
    ]
  };
  const context={
    window:windowMock,document:documentMock,state,console,authUser:null,
    bindDynamic(){},bindV6(){},render(){routes.push('render')},t:en=>en,isMine(){return false},
    Image:function(){this.src=''},URL,Intl,Date,Array,Math,Number,String,Boolean,Set,Map,Promise
  };
  vm.runInNewContext(script,context,{filename:'gallery-pinterest-behavior.js'});
  const categoryClick=(listeners.click||[]).find(x=>x.handler.name==='handleGalleryCategoryClick');
  const imageClick=(listeners.click||[]).find(x=>x.handler.name==='handleGalleryImageClick');
  const keydown=(listeners.keydown||[]).find(x=>x.handler.name==='handleGalleryCategoryKeydown');
  assert.equal(categoryClick?.capture,true);
  assert.equal(imageClick?.capture,true);
  const artTab={dataset:{galleryCategory:'art'},closest(selector){return selector==='[data-gallery-category]'?this:null}};
  let prevented=0;
  categoryClick.handler({target:artTab,preventDefault(){prevented++}});
  assert.equal(prevented,1);
  assert.equal(state.galleryCategory,'art');
  assert.deepEqual(routes,['gallery/art']);
  keydown.handler({target:tabs[0],key:'ArrowRight',preventDefault(){prevented++}});
  assert.equal(state.galleryCategory,'art');
  assert.deepEqual(routes,['gallery/art','gallery/art']);

  const imageButton={dataset:{galleryOpen:'photo1'}};
  const imageTarget={closest(selector){return selector==='[data-gallery-open]'?imageButton:null}};
  const clickImage=id=>{
    imageButton.dataset.galleryOpen=id;
    let defaultPrevented=0,stopped=0;
    imageClick.handler({target:imageTarget,preventDefault(){defaultPrevented++},stopPropagation(){stopped++}});
    assert.equal(defaultPrevented,1);
    assert.equal(stopped,1);
  };
  state.galleryCategory='photograph';
  clickImage('photo1');
  assert.equal(body.children.length,1,'Photograph opens its viewer on the first click');
  assert.equal(body.children[0].querySelector('[data-gallery-image]').src,'https://example.test/photo.jpg');
  state.galleryCategory='art';
  clickImage('art1');
  assert.equal(body.children.length,1,'Art replaces the current viewer');
  assert.equal(body.children[0].querySelector('[data-gallery-image]').src,'https://example.test/art.jpg');
}

console.log('Gallery Pinterest checks passed.');
