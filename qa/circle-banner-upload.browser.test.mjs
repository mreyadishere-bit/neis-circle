import assert from 'node:assert/strict';
import { chromium } from 'playwright';

// Regression: selecting a banner must still open the cropper without the
// optional optimizer, and the cropped File must be emitted even when the
// browser refuses DataTransfer-based reassignment of input.files.
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"></head><body>
    <input id="circleBannerInput" type="file" accept="image/*" data-circle-id="circle-test-1">
    <img id="circleBannerPreview" class="hidden" alt="">
  </body></html>`);
  await page.evaluate(()=>{
    window.__toasts=[];
    window.toast=message=>window.__toasts.push(String(message));
    window.__changeCount=0;
    document.addEventListener('change',event=>{
      if(event.target?.id==='circleBannerInput')window.__changeCount++;
    },true);
    window.__croppedBanner=null;
    document.addEventListener('neis:image-cropped',event=>{
      window.__croppedBanner={
        inputId:event.detail?.inputId||'',
        circleId:event.detail?.circleId||'',
        fileName:event.detail?.file?.name||'',
        fileType:event.detail?.file?.type||'',
        fileSize:event.detail?.file?.size||0
      };
    });
    // Simulate browsers / embedded webviews where DataTransfer cannot be
    // constructed by application JavaScript.
    Object.defineProperty(window,'DataTransfer',{
      configurable:true,
      value:class { constructor(){throw new Error('DataTransfer blocked by test')} }
    });
  });
  const png=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=24;canvas.height=16;
    const context=canvas.getContext('2d');
    context.fillStyle='#146b58';context.fillRect(0,0,24,16);
    context.fillStyle='#f3c96b';context.fillRect(4,4,16,8);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.addScriptTag({path:'scripts/06-image-editor.js'});
  await page.locator('#circleBannerInput').setInputFiles({
    name:'circle-banner.png',
    mimeType:'image/png',
    buffer:Buffer.from(png,'base64')
  });
  await page.waitForTimeout(250);
  const cropState=await page.evaluate(()=>({
    editorReady:!!window.NEISImageEditor,
    optimizerReady:!!window.NEISImageOptimizer,
    changeCount:window.__changeCount,
    fileCount:document.querySelector('#circleBannerInput')?.files?.length||0,
    fileType:document.querySelector('#circleBannerInput')?.files?.[0]?.type||'',
    cropLayer:!!document.querySelector('.neis-crop-layer'),
    cropDialog:!!document.querySelector('.neis-crop-dialog'),
    toasts:window.__toasts
  }));
  assert.ok(cropState.cropDialog,'Circle banner crop dialog did not open: '+JSON.stringify(cropState));
  await page.locator('.neis-crop-dialog').waitFor({state:'visible',timeout:5000});
  await page.locator('[data-neis-apply]').click();
  await page.waitForFunction(()=>!!window.__croppedBanner,{timeout:5000});
  const result=await page.evaluate(()=>({
    ...window.__croppedBanner,
    previewVisible:!document.querySelector('#circleBannerPreview').classList.contains('hidden'),
    previewIsBlob:document.querySelector('#circleBannerPreview').src.startsWith('blob:')
  }));
  assert.equal(result.inputId,'circleBannerInput');
  assert.equal(result.circleId,'circle-test-1');
  assert.equal(result.fileType,'image/png');
  assert.match(result.fileName,/-cropped\.png$/,'the event must carry the actual cropped output file');
  assert.ok(result.fileSize>0,'cropper must emit a non-empty cropped file');
  assert.ok(result.previewVisible&&result.previewIsBlob,'cropped preview must be shown');
  console.log('CIRCLE_BANNER_CROP_UPLOAD_HANDOFF=PASS');
  await page.close();
}finally{
  await browser.close();
}
