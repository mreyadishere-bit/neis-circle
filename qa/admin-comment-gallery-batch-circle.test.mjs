import assert from 'node:assert/strict';
import fs from 'node:fs';

const read=path=>fs.readFileSync(path,'utf8');
const social=read('scripts/05-social.js');
const articles=read('scripts/articles-v27.js');
const cropper=read('scripts/06-image-editor.js');
const gallery=read('scripts/gallery-pinterest-v1.js');
const css=read('styles/app.css');
const html=read('index.html');
const sql=read('supabase/migrations/20261204170000_admin_comment_gallery_batch_circle_banners.sql');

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
assert.match(social,/uploadMedia\(file,'circle-banners'\)/);
assert.match(social,/sb\.rpc\('update_circle_banner'/);
assert.match(cropper,/circleBanner:\{preview:'circleBannerPreview'/);
assert.match(cropper,/neis:image-cropped/);
assert.match(sql,/add column if not exists banner_url text/);
assert.match(sql,/create or replace function public\.update_circle_banner/);
assert.match(sql,/public\.is_admin\(\)/);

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

assert.match(html,/styles\/app\.css\?v=20261204-circle-cards-kbd-v1/);
assert.match(html,/scripts\/05-social\.js\?v=20261204-admin-edit-circle-v6/);
assert.match(html,/scripts\/06-image-editor\.js\?v=18\.5-circle-banner-crop/);
assert.match(html,/scripts\/articles-v27\.js\?v=20261204-admin-comment-edit-v3/);
assert.match(html,/scripts\/gallery-pinterest-v1\.js\?v=20261204-gallery-batch-v4/);

console.log('NEIS admin comments, Circle cards, mobile keyboard, and Gallery batch checks passed.');
