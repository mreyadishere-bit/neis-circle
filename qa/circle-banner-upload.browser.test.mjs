import assert from 'node:assert/strict';
import { chromium } from 'playwright';

// The Circle handler calls NEISImageEditor.editFile() and uploads its returned
// File directly. Verify that the cropper API opens and returns that File
// without relying on the generic input change/DataTransfer pipeline.
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"></head><body>
    <img id="circleBannerPreview" class="hidden" alt="">
  </body></html>`);
  await page.evaluate(()=>{
    window.toast=()=>{};
    Object.defineProperty(window,'DataTransfer',{
      configurable:true,
      value:class { constructor(){throw new Error('DataTransfer must not be required')} }
    });
  });
  await page.addScriptTag({path:'scripts/06-image-editor.js'});
  await page.evaluate(async()=>{
    const canvas=document.createElement('canvas');canvas.width=32;canvas.height=20;
    const context=canvas.getContext('2d');
    context.fillStyle='#146b58';context.fillRect(0,0,32,20);
    context.fillStyle='#f3c96b';context.fillRect(5,5,22,10);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    const file=new File([blob],'circle-banner.png',{type:'image/png'});
    window.__editPromise=window.NEISImageEditor.editFile(file,'natural',null).then(result=>{
      window.__editResult=result;
      return result;
    });
  });
  await page.locator('.neis-crop-dialog').waitFor({state:'visible',timeout:5000});
  await page.locator('[data-neis-apply]').click();
  await page.waitForFunction(()=>!!window.__editResult?.file,{timeout:5000});
  const result=await page.evaluate(()=>({
    name:window.__editResult.file.name,
    type:window.__editResult.file.type,
    size:window.__editResult.file.size,
    width:window.__editResult.file.size>0
  }));
  assert.match(result.name,/-cropped\.png$/);
  assert.equal(result.type,'image/png');
  assert.ok(result.size>0,'cropper must return a non-empty edited File');
  console.log('CIRCLE_BANNER_CROPPER_FILE_API=PASS');
  await page.close();
}finally{
  await browser.close();
}
