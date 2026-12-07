import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source=fs.readFileSync(new URL('../scripts/social/video-embeds-v176.js',import.meta.url),'utf8');
const context={URL,console};
context.window=context;
vm.createContext(context);
vm.runInContext(source,context,{filename:'video-embeds-v176.js'});

const api=context.NEISVideoEmbeds;
assert.equal(api.version,'176.4');

const yt=api.parse('https://youtu.be/dQw4w9WgXcQ');
assert.equal(yt.provider,'youtube');
assert.equal(yt.id,'dQw4w9WgXcQ');
assert.equal(yt.embedUrl,'https://www.youtube.com/embed/dQw4w9WgXcQ?playsinline=1&rel=0');
assert.ok(!source.includes('youtube-nocookie.com/embed/'),'The active player must use the standard YouTube embed host.');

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
assert.ok(videoMarkup.includes('post-youtube post-drive-video'),'Google Drive embeds must retain their existing path.');
assert.ok(videoMarkup.includes('parsed.embedUrl'),'Both providers must use their canonical embed URL.');
assert.ok(videoMarkup.includes('<iframe'),'Embedded players must be native iframes.');
assert.ok(videoMarkup.includes('loading="lazy"'),'The browser must lazy-load embeds without a custom click step.');
assert.ok(videoMarkup.includes('videoEmbeds.shouldDeferYoutube()'),'Desktop YouTube players must use proximity-based source attachment.');
assert.ok(videoMarkup.includes('data-neis-youtube-src'),'The desktop embed must keep its source deferred until near the viewport.');
assert.ok(!videoMarkup.includes('post-youtube-lazy'),'Poster-only mode must not replace the player.');
assert.ok(!videoMarkup.includes('data-neis-youtube-load'),'Custom Play activation must not intercept playback.');
assert.ok(!videoMarkup.includes('mqdefault.jpg'),'The post renderer must not substitute a thumbnail for the player.');
console.log('Native lazy YouTube and Google Drive iframe rendering contract passed.');
console.log('Video embed parser and lazy YouTube player contract passed.');
