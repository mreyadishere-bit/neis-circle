import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import fs from 'node:fs';
const bannerSource=fs.readFileSync('scripts/05-social.js','utf8');
const cropperSource=fs.readFileSync('scripts/06-image-editor.js','utf8');
assert.match(bannerSource,/CIRCLE_BANNER_UPLOAD_TIMEOUT/,'Banner storage uploads must have a finite timeout.');
assert.match(bannerSource,/CIRCLE_BANNER_SAVE_TIMEOUT/,'Banner database saves must have a finite timeout.');
assert.match(bannerSource,/if\(circleBannerCropPending\|\|circleBannerUploadBusy\)\{[\s\S]*?input\.value=''/,'A repeated selection must clear the input instead of leaving the picker stuck.');
assert.match(bannerSource,/finally\{[\s\S]*?input\.value='';[\s\S]*?circleBannerCropPending=false/,'Every banner-selection path must clear the input and release its lock.');
assert.match(bannerSource,/applyCircleBannerState\(circleId,imageUrl\)/,'The header and Circle cards must update before the database round-trip finishes.');
assert.match(bannerSource,/neis_banner_revision/,'Banner image URLs must be cache-busted in the live DOM.');
assert.match(cropperSource,/image_decode_timeout/,'Image decoding must have a bounded timeout.');
assert.match(cropperSource,/encodeTimer/,'Crop encoding must have a bounded timeout.');

// Circle banners use NEISImageEditor.editFile() directly and pass its returned
// File to the uploader; verify that the cropper returns it without optimizer
// or DataTransfer support.
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
  await page.evaluate(()=>{
    window.toast=()=>{};
    Object.defineProperty(window,'DataTransfer',{
      configurable:true,
      value:class { constructor(){throw new Error('DataTransfer must not be required')} }
    });
    window.__optimizerWasMissing=!window.NEISImageOptimizer;
  });
  await page.addScriptTag({path:'scripts/06-image-editor.js'});
  await page.evaluate(async()=>{
    const canvas=document.createElement('canvas');canvas.width=32;canvas.height=20;
    const context=canvas.getContext('2d');
    context.fillStyle='#146b58';context.fillRect(0,0,32,20);
    context.fillStyle='#f3c96b';context.fillRect(5,5,22,10);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    const file=new File([blob],'circle-banner.png',{type:'image/png'});
    window.__editPromise=window.NEISImageEditor.editFile(file,16/9,null,{outputFormat:'webp'}).then(result=>{
      window.__editResult=result;
      return result;
    });
  });
  await page.locator('.neis-crop-dialog').waitFor({state:'visible',timeout:5000});
  await page.locator('[data-neis-apply]').click();
  await page.waitForFunction(()=>!!window.__editResult?.file,{timeout:5000});
  const result=await page.evaluate(async()=>({
    optimizerWasMissing:window.__optimizerWasMissing,
    name:window.__editResult.file.name,
    type:window.__editResult.file.type,
    size:window.__editResult.file.size,
    aspect:window.__editResult.state.aspect,
    dimensions:await new Promise(resolve=>{
      const image=new Image();
      const url=URL.createObjectURL(window.__editResult.file);
      image.onload=()=>{URL.revokeObjectURL(url);resolve({width:image.naturalWidth,height:image.naturalHeight})};
      image.onerror=()=>{URL.revokeObjectURL(url);resolve({width:0,height:0})};
      image.src=url;
    })
  }));
  assert.equal(result.optimizerWasMissing,true);
  assert.match(result.name,/-cropped\.(webp|jpg)$/);
  assert.ok(['image/webp','image/jpeg'].includes(result.type),'cropper must export WebP or JPEG');
  assert.equal(result.aspect,16/9);
  assert.deepEqual(result.dimensions,{width:1600,height:900});
  assert.ok(result.size>0,'cropper must return a non-empty edited File');
  console.log('CIRCLE_BANNER_CROPPER_FILE_API=PASS');
  // Cancel must resolve the editor and release its global busy lock so the
  // same picker can immediately be used again.
  await page.evaluate(async()=>{
    const canvas=document.createElement('canvas');canvas.width=24;canvas.height=16;
    canvas.getContext('2d').fillRect(0,0,24,16);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    const file=new File([blob],'retry.png',{type:'image/png'});
    window.__cancelledEditor=window.NEISImageEditor.editFile(file,'natural',null)
      .then(result=>{window.__cancelResult=result;return result});
  });
  await page.locator('.neis-crop-dialog').waitFor({state:'visible',timeout:5000});
  await page.locator('[data-neis-cancel]').first().click();
  await page.waitForFunction(()=>window.__cancelResult===null,{timeout:5000});
  await page.evaluate(async()=>{
    const canvas=document.createElement('canvas');canvas.width=24;canvas.height=16;
    canvas.getContext('2d').fillRect(0,0,24,16);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    const file=new File([blob],'retry-again.png',{type:'image/png'});
    window.__retryPromise=window.NEISImageEditor.editFile(file,'natural',null)
      .then(result=>{window.__retryResult=result;return result});
  });
  await page.locator('.neis-crop-dialog').waitFor({state:'visible',timeout:5000});
  await page.locator('[data-neis-apply]').click();
  await page.waitForFunction(()=>!!window.__retryResult?.file,{timeout:5000});
  console.log('CIRCLE_BANNER_CANCEL_RETRY=PASS');
  await page.close();
}finally{
  await browser.close();
}
