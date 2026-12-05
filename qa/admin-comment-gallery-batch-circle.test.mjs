import assert from 'node:assert/strict';
import fs from 'node:fs';

const read=path=>fs.readFileSync(path,'utf8');
const social=read('scripts/05-social.js');
const pro=read('scripts/professional-circle-ux-v1.js');
const articles=read('scripts/articles-v27.js');
const cropper=read('scripts/06-image-editor.js');
const gallery=read('scripts/gallery-pinterest-v1.js');
const css=read('styles/app.css');
const mobileCss=read('styles/mobile-v30.css');
const circleCoverCss=read('styles/professional-circle-ux-v1.css');
const html=read('index.html');
const sql=read('supabase/migrations/20261204170000_admin_comment_gallery_batch_circle_banners.sql');
const bannerPermissions=read('supabase/migrations/20261204183000_circle_banner_owner_admin_permissions.sql');
const directorySnapshot=read('supabase/migrations/20261205170000_circle_directory_snapshot.sql');
const schemaWorkflow=read('.github/workflows/ovh-admin-comment-gallery-batch.yml');

// Any signed-in admin sees Edit on all discussion comments; only non-admin saves
// are constrained client-side to their own author_id. RLS remains authoritative.
assert.match(social,/editable=own\|\|state\.isAdmin/);
assert.match(social,/if\(!state\.isAdmin\)updateQuery=updateQuery\.eq\('author_id',authUser\.id\)/);
assert.match(sql,/create policy comments_update_author_admin[\s\S]*?author_id=auth\.uid\(\) or public\.is_admin\(\)/);
assert.match(sql,/create policy article_comments_update_owner_admin[\s\S]*?author_id=auth\.uid\(\) or public\.is_admin\(\)/);
assert.match(articles,/canEdit=own\|\|state\.isAdmin/);
assert.match(articles,/if\(!state\.isAdmin\)updateQuery=updateQuery\.eq\('author_id',uid\(\)\)/);

// Circle members' username markup must be inserted as markup, not escaped again.
const memberStart=social.indexOf('function circleMemberSideItem(');
const memberEnd=social.indexOf('\n}\n',memberStart);
assert.ok(memberStart>=0&&memberEnd>memberStart);
const memberMarkup=social.slice(memberStart,memberEnd);
assert.match(memberMarkup,/username-isolate/);
assert.match(memberMarkup,/<small>\$\{meta\}<\/small>/);
assert.doesNotMatch(memberMarkup,/<small>\$\{esc\(meta\)\}<\/small>/);

// Chat send must not explicitly blur mobile inputs, and the button must not take focus.
const sendStart=social.indexOf("const chat=root.querySelector('#liveChatForm')");
const sendEnd=social.indexOf('function fitMobileConversationList()',sendStart);
assert.ok(sendStart>=0&&sendEnd>sendStart);
const sendHandlers=social.slice(sendStart,sendEnd);
assert.doesNotMatch(sendHandlers,/input\.blur\(\)/);
assert.match(sendHandlers,/bindChatSendFocus\(chat\)/);
assert.match(sendHandlers,/bindChatSendFocus\(circleChat\)/);
assert.match(social,/addEventListener\(type,event=>event\.preventDefault\(\),\{passive:false\}\)/);
assert.match(social,/window\.visualViewport/);
assert.match(social,/mobile-keyboard-open/);
assert.match(css,/html\.mobile-keyboard-open \.bottom-nav/);

// Per-page search fields are gone; the global search implementation is untouched.
const connectionsStart=social.indexOf('function connectionsView()');
const connectionsEnd=social.indexOf('\nfunction ',connectionsStart+20);
assert.ok(connectionsStart>=0&&connectionsEnd>connectionsStart);
assert.doesNotMatch(social.slice(connectionsStart,connectionsEnd),/connectionSearch|Search connections/);
const circleTabStart=social.indexOf('function circleTabContent(c,mine,members)');
const circleTabEnd=social.indexOf('\nfunction meetingInviteLink',circleTabStart);
assert.ok(circleTabStart>=0&&circleTabEnd>circleTabStart);
assert.doesNotMatch(social.slice(circleTabStart,circleTabEnd),/circleSearch|Search this Circle|const search=/);

// Circle cards use their creator's profile image and banner; authorized users
// can choose a banner, crop it with the shared image editor, and save by RPC.
const cardStart=social.indexOf('function circleCard(c)');
const cardEnd=social.indexOf('\nfunction circleView()',cardStart);
assert.match(social.slice(cardStart,cardEnd),/circle-card-banner/);
assert.match(social.slice(cardStart,cardEnd),/profileData\(c\.owner_id\)/);
assert.match(social,/data-circle-banner-edit/);
assert.match(social,/uploader\.call\(window,file,'circle-banners'\)/);
assert.match(social,/sb\.rpc\('update_circle_banner'/);
assert.match(cropper,/circleBanner:\{preview:'circleBannerPreview',aspect:16\/9,locked:true,outputFormat:'webp'/);
assert.match(cropper,/neis:image-cropped/);
assert.match(sql,/add column if not exists banner_url text/);
assert.match(sql,/create or replace function public\.update_circle_banner/);
assert.match(sql,/public\.is_admin\(\)/);

const creatorAvatarStart=social.indexOf('function circleCreatorAvatar(');
const creatorAvatarEnd=social.indexOf('\nfunction circleCard(c)',creatorAvatarStart);
assert.ok(creatorAvatarStart>=0&&creatorAvatarEnd>creatorAvatarStart);
const creatorAvatar=social.slice(creatorAvatarStart,creatorAvatarEnd);
assert.match(creatorAvatar,/circle-card-owner-photo/);
assert.match(creatorAvatar,/circle-card-owner-initials/);
assert.match(creatorAvatar,/p\?\.avatar_url/);
const circleViewStart=social.indexOf('function circleView()');
const circleViewEnd=social.indexOf('\nfunction circleTabContent',circleViewStart);
assert.ok(circleViewStart>=0&&circleViewEnd>circleViewStart);
const circleView=social.slice(circleViewStart,circleViewEnd);
assert.match(circleView,/circle-header-media/);
assert.match(circleView,/circle-header-banner-image/);
assert.match(circleView,/circle-header-actions/);
assert.doesNotMatch(circleView,/circle-detail-banner/);
assert.match(circleView,/const canEditBanner=!!\(state\.isAdmin\|\|isCreator\)/);
assert.doesNotMatch(circleView,/\['owner','admin'\]\.includes/);
const bannerSaveStart=social.indexOf('async function saveCircleBannerFromCroppedFile');
const bannerSaveEnd=social.indexOf('\n}',bannerSaveStart)+2;
const bannerSave=social.slice(bannerSaveStart,bannerSaveEnd);
assert.match(bannerSave,/state\.isAdmin\|\|same\(circle\.owner_id,authUser\.id\)/);
assert.doesNotMatch(bannerSave,/myRole|circle_members|\['owner','admin'\]/);
// Banner upload must be keyed to the originating Circle and must not silently
// depend on current route state, pre-optimization, or DataTransfer support.
assert.match(circleView,/data-circle-id="\$\{esc\(c\.id\)\}"/);
assert.match(bannerSave,/targetCircleId\|\|input\?\.dataset\.circleId\|\|state\.activeCircleId/);
assert.doesNotMatch(bannerSave,/state\.view!==['"]circle-detail/);
assert.match(bannerSave,/window\.uploadMedia/);
assert.match(bannerSave,/if\(!imageUrl\)throw new Error/);
assert.match(bannerSave,/CIRCLE_BANNER_UPLOAD_TIMEOUT/);
assert.match(bannerSave,/CIRCLE_BANNER_SAVE_TIMEOUT/);
assert.match(bannerSave,/applyCircleBannerState\(circleId,imageUrl\)/);
assert.match(social,/neis_banner_revision/);
assert.match(bannerSave,/finally\{/);

assert.match(bannerSave,/catch\(error\)/);
assert.match(bannerSave,/savedUrl=check\.data\?\.banner_url/);
const bannerSelectStart=social.indexOf('async function handleCircleBannerFileSelection(');
const bannerSelectEnd=social.indexOf('\nif(!window.__neisCircleBannerSelectBound)',bannerSelectStart);
assert.ok(bannerSelectStart>=0&&bannerSelectEnd>bannerSelectStart);
const bannerSelect=social.slice(bannerSelectStart,bannerSelectEnd);
assert.match(bannerSelect,/window\.NEISImageEditor/);
assert.match(bannerSelect,/editor\.editFile\(file,16\/9,null,\{outputFormat:'webp'\}\)/);
assert.match(cropper,/var lockedAspect=Number\(preferredAspect\)>0\?Number\(preferredAspect\):0/);
assert.match(cropper,/aspectMode:lockedAspect\?'locked'/);
assert.match(cropper,/canvas\.width=1600;canvas\.height=900/);
assert.match(cropper,/Crop & Save/);
assert.match(cropper,/pinchStartDistance/);
assert.match(cropper,/canvas\.toBlob\(finishEncoded,'image\/jpeg',\.9\)/);
assert.match(cropper,/'image\/webp',\.86/);
const createStart=social.indexOf('newCircle=function()');
const createEnd=social.indexOf('\n\nfunction additionalSearchFallback',createStart);
assert.ok(createStart>=0&&createEnd>createStart);
const createCircleSource=social.slice(createStart,createEnd);
assert.match(createCircleSource,/circleCreateBannerInput/);
assert.match(createCircleSource,/imageEditor\.editFile\(file,16\/9,null,\{outputFormat:'webp'\}\)/);
assert.match(createCircleSource,/saveCircleBannerFromCroppedFile\(croppedCoverFile,String\(data\),null,\{quiet:true\}\)/);
assert.match(circleCoverCss,/#view \.circle-card-banner\{[\s\S]*?aspect-ratio:16 \/ 9!important/);
assert.match(circleCoverCss,/#view \.circle-card-banner-image\{[\s\S]*?object-fit:cover/);
assert.match(circleCoverCss,/#view \.circle-header-media\{[\s\S]*?aspect-ratio:16 \/ 9!important/);
assert.match(circleCoverCss,/#view \.circle-header-banner-image,[\s\S]*?object-fit:cover/);
assert.match(bannerSelect,/saveCircleBannerFromCroppedFile\(result\.file,circleId,input\)/);
assert.match(social,/event\.stopImmediatePropagation\(\)/);
assert.match(social,/document\.addEventListener\('change',event=>/);
assert.doesNotMatch(social,/document\.addEventListener\('neis:image-cropped'/);
assert.match(cropper,/var sourceFile=file/);
assert.doesNotMatch(cropper,/Image optimizer is loading\. Refresh and try again\./);
assert.match(cropper,/if\(circleBanner\)dispatchCropEvent\(\)/);
assert.match(cropper,/circleId:record\.input\?\.dataset\?\.circleId/);
assert.match(css,/border-radius:50%/);
assert.match(css,/align-items:center;[\s\S]*justify-content:center/);
assert.match(css,/object-fit:cover;[\s\S]*object-position:center/);
assert.match(css,/circle-hero\.circle-header-card/);
assert.match(css,/grid-template-columns:minmax\(190px,240px\) minmax\(0,1fr\) minmax\(132px,164px\)/);
assert.match(css,/@media\(max-width:640px\)[\s\S]*\.circle-header-media/);
assert.match(mobileCss,/\.circle-hero\.circle-header-card \.circle-header-actions\{[\s\S]*?display:flex!important/);
assert.match(mobileCss,/white-space:normal!important/);
assert.match(html,/styles\/mobile-v30\.css\?v=20261204-circle-header-mobile-override-v1/);
assert.match(bannerPermissions,/v_circle\.owner_id=v_actor/);
assert.doesNotMatch(bannerPermissions,/cm\.role|circle_members/);
assert.match(bannerPermissions,/guard_circle_banner_owner_admin/);
assert.match(bannerPermissions,/before insert or update of banner_url on public\.circles/);
assert.match(bannerPermissions,/auth\.role\(\)/);

// Batch uploads insert once with a shared batch ID/size. The DB only broadcasts
// after the expected number of rows exists and all of them are approved.
assert.match(gallery,/const uploadedImages=\[\]/);
assert.match(gallery,/const uploadBatchId=window\.crypto\.randomUUID\(\)/);
assert.match(gallery,/upload_batch_id:uploadBatchId,upload_batch_size:uploadBatchSize/);
assert.match(gallery,/sb\.from\('gallery_items'\)\.insert\(rows\)/);
assert.match(sql,/add column if not exists upload_batch_id uuid/);
assert.match(sql,/add column if not exists upload_batch_size integer/);
assert.match(sql,/v_total<>v_expected or v_approved<>v_expected/);
assert.match(sql,/uploaded an image to the gallery/);
assert.match(sql,/uploaded '\|\|v_expected::text\|\|' images to the gallery/);
assert.match(sql,/values\('new_gallery',true,false\)/);
assert.match(sql,/site_on:=true/);
assert.match(sql,/email_on:=false/);
assert.match(sql,/to_regclass\('public\.notification_broadcast_settings'\)/);
assert.match(sql,/'gallery_batch',v_batch_id::text,'gallery'/);
assert.match(sql,/gallery-approved-batch:/);

assert.match(html,/styles\/app\.css\?v=20261204-theme-primary-avatars-v1/);
assert.match(html,/scripts\/05-social\.js\?v=20261205-circle-profile-rebuild-v1/);
assert.match(html,/scripts\/06-image-editor\.js\?v=20261205-circle-cover-16x9-v1/);
assert.match(html,/styles\/professional-circle-ux-v1\.css\?v=20261205-circle-profile-rebuild-v1/);
assert.match(html,/scripts\/03-auth-i18n\.js\?v=20261205-upload-record-bridge-v1/);
assert.match(html,/scripts\/image-compression-v1\.js\?v=20261205-site-image-compression-v1/);
assert.match(html,/scripts\/articles-v27\.js\?v=20261204-theme-primary-avatars-v4/);
assert.match(html,/scripts\/gallery-pinterest-v1\.js\?v=20261205-gallery-bindv6-bridge-v2/);


/* Route/render regression coverage: Circle cards, Gallery categories, guards and fullscreen cleanup. */
const circleCardStart=social.indexOf('function circleCard(c)');
const circleCardEnd=social.indexOf('\nfunction circleView()',circleCardStart);
assert.ok(circleCardStart>=0&&circleCardEnd>circleCardStart,'Circle card renderer must exist');
const circleCardSource=social.slice(circleCardStart,circleCardEnd);
assert.match(circleCardSource,/const initials=/);
assert.match(circleCardSource,/circle-card-banner-placeholder[\s\S]*?initials/);
assert.doesNotMatch(circleCardSource,/creatorInitials/,'Circle cards must not reference an undefined creatorInitials variable.');
assert.match(social,/Array\.isArray\(state\.circleRows\)/,'Circles must tolerate missing row arrays.');
assert.match(social,/Array\.isArray\(state\.circleMembers\)/,'Circle cards must tolerate missing member arrays.');
assert.match(social,/if\(typeof window\.gallery==='function'\)custom\.gallery=window\.gallery/,'The active renderer must mount the Gallery view.');
assert.match(social,/if\(typeof window\.articles==='function'\)custom\.articles=window\.articles/,'The active renderer must mount Articles.');
assert.match(social,/if\(typeof window\.admin==='function'\)custom\.admin=window\.admin/,'The active renderer must mount Admin.');
assert.match(social,/head==='gallery'&&parts\[1\]\)state\.galleryCategory=parts\[1\]==='art'\?'art':'photograph'/,'Gallery deep links must sync the selected category.');
assert.match(gallery,/window\.gallery=function\(\)/,'Gallery renderer must be exposed safely from its strict IIFE.');
assert.match(gallery,/document\.addEventListener\('click',handleGalleryCategoryClick,true\)/,'Photograph and Art tabs must use delegated route activation.');
assert.match(gallery,/navigateGalleryCategory\(category\)/,'Both Gallery categories must share the public route bridge.');
assert.match(social,/window\.NEISAppNavigation=Object\.freeze/,'The Gallery module must reach the app-private route handler through its explicit bridge.');
assert.match(pro,/if \(!authUser \|\| mayUseStudy\(\) \|\| !routeIsStudy\(\)\) return false/,'Study guard must only block entry to Study, never navigation away.');
assert.match(pro,/function exitFullscreen\(\)/);
assert.match(pro,/shell\.remove\(\)/,'Fullscreen shell must be removed during route cleanup.');

assert.match(pro,/if \(!String\(location\.hash \|\| ''\)\.includes\('\/chat'\)\) exitFullscreen\(\)/,'Leaving the Circle chat hash route must close the fullscreen overlay.');
assert.match(pro,/if \(!String\(destination \|\| ''\)\.startsWith\('circles\/'\)\) exitFullscreen\(\)/,'Sidebar navigation must close fullscreen chat before rendering another section.');
assert.match(social,/const mine=membership\(c\.id\),members=\(Array\.isArray\(state\.circleMembers\)\?state\.circleMembers:\[\]\)/,'Circle detail must tolerate missing member data.');
assert.match(gallery,/Array\.isArray\(state\.gallery\)\?state\.gallery:\[\]/,'Gallery must tolerate missing gallery data.');


console.log('NEIS admin comments, Circle cards, mobile keyboard, and Gallery batch checks passed.');


// The aggregate schema must be staged and applied after the personal-pin schema dependency.
assert.match(directorySnapshot,/get_circle_directory_snapshot/);
assert.match(schemaWorkflow,/20261205170000_circle_directory_snapshot\.sql/);
assert.match(schemaWorkflow,/circle-directory-snapshot\.sql/);
assert.match(schemaWorkflow,/get_circle_directory_snapshot\(uuid\[\],uuid\)/);
assert.match(schemaWorkflow,/CIRCLE_DIRECTORY_SNAPSHOT_AND_PRIVACY=VERIFIED/);
