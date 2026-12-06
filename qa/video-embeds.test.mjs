import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source=fs.readFileSync(new URL('../scripts/social/video-embeds-v176.js',import.meta.url),'utf8');
const context={URL,console};
context.window=context;
vm.createContext(context);
vm.runInContext(source,context,{filename:'video-embeds-v176.js'});

const api=context.NEISVideoEmbeds;
assert.equal(api.version,'176.1');

const yt=api.parse('https://youtu.be/dQw4w9WgXcQ');
assert.equal(yt.provider,'youtube');
assert.equal(yt.id,'dQw4w9WgXcQ');
assert.equal(yt.embedUrl,'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
assert.equal(api.youtubePlayerUrl(yt.id),'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&rel=0');
assert.equal(api.youtubePlayerUrl('invalid'),'');

const drive=api.parse('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz_12345/view?usp=sharing');
assert.equal(drive.provider,'google-drive');
assert.equal(drive.id,'1AbCdEfGhIjKlMnOpQrStUvWxYz_12345');
assert.equal(drive.embedUrl,'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz_12345/preview');

const driveOpen=api.parse('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWxYz_12345');
assert.equal(driveOpen.provider,'google-drive');

assert.equal(api.parse('https://example.com/video.mp4'),null);
assert.equal(api.parse('http://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz_12345/view'),null);
assert.equal(api.isValid('https://youtube.com/watch?v=dQw4w9WgXcQ'),true);
assert.equal(api.isValid('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz_12345/view'),true);

const social=fs.readFileSync(new URL('../scripts/05-social.js',import.meta.url),'utf8');
const videoMarkupStart=social.indexOf('function videoEmbedMarkup(post){');
const videoMarkupEnd=social.indexOf('\nasync function editOwnPost',videoMarkupStart);
assert.ok(videoMarkupStart>=0&&videoMarkupEnd>videoMarkupStart,'The post video markup must remain isolated.');
const videoMarkup=social.slice(videoMarkupStart,videoMarkupEnd);
assert.ok(videoMarkup.includes('post-youtube-lazy'));
assert.ok(videoMarkup.includes('data-neis-youtube-load'));
assert.ok(videoMarkup.includes('mqdefault.jpg'));
const youtubeBranch=videoMarkup.slice(videoMarkup.indexOf('  const videoId=esc(parsed.id);'));
assert.ok(videoMarkup.includes('post-drive-video'),'Google Drive embeds must retain their existing path.');
assert.ok(youtubeBranch&&!youtubeBranch.includes('<iframe'),'YouTube iframe must not be built during feed rendering.');
assert.ok(source.includes("document.addEventListener('click',onPlayerClick,true)"));
assert.ok(source.includes("iframe.loading='eager'"));
assert.ok(source.includes('autoplay=1&playsinline=1&rel=0'));
const profileCss=fs.readFileSync(new URL('../styles/professional-circle-ux-v1.css',import.meta.url),'utf8');
assert.ok(profileCss.includes('.post-youtube-lazy .post-youtube-preview'));
console.log('Video embed parser and lazy YouTube player contract passed.');
