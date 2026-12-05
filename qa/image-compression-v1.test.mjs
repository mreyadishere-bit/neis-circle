import assert from 'node:assert/strict';
import fs from 'node:fs';
import {chromium} from 'playwright';

const source=fs.readFileSync('scripts/image-compression-v1.js','utf8');
assert.match(source,/window\.compressImage=compressImage/,'Shared compression utility must be globally available.');
assert.match(source,/installUploadBridge\('uploadMedia',''\)/,'The primary community-media uploader must be wrapped.');
assert.match(source,/installUploadBridge\('uploadRecord',null\)/,'Legacy article/gallery uploader must be wrapped.');
assert.match(source,/image\/gif/,'GIF animation must be preserved.');
assert.match(source,/maxDimension:Math\.max/,'Output dimensions must be explicitly bounded.');
assert.match(source,/quality:Math\.max\(\.8,Math\.min\(\.85/,'Compression quality must remain between 80% and 85%.');

const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
  for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
    const page=await browser.newPage({viewport});
    try{
      await page.setContent('<!doctype html><html lang="en"><body></body></html>');
      await page.evaluate(()=>{
        window.state={lang:'en'};
        window.__messages=[];
        window.__mediaUploads=[];
        window.__recordUploads=[];
        window.toast=message=>window.__messages.push(String(message));
        async function details(file){
          const bitmap=await createImageBitmap(file);
          const result={name:file.name,type:file.type,size:file.size,width:bitmap.width,height:bitmap.height};
          const canvas=document.createElement('canvas');
          canvas.width=bitmap.width;canvas.height=bitmap.height;
          const ctx=canvas.getContext('2d',{willReadFrequently:true});
          ctx.drawImage(bitmap,0,0);
          result.cornerAlpha=ctx.getImageData(0,0,1,1).data[3];
          bitmap.close();canvas.width=1;canvas.height=1;
          return result;
        }
        window.uploadMedia=async(file,folder)=>{
          const info=await details(file);
          window.__mediaUploads.push({...info,folder});
          return 'https://storage.example.invalid/community-media/'+folder+'/'+encodeURIComponent(file.name);
        };
        window.uploadRecord=async(file,folder)=>{
          const info=await details(file);
          window.__recordUploads.push({...info,folder});
          return {path:folder+'/'+file.name,url:'https://storage.example.invalid/community-media/'+folder+'/'+encodeURIComponent(file.name)};
        };
        window.__makeLargeJpeg=async()=>{
          const width=2400,height=1600,canvas=document.createElement('canvas');
          canvas.width=width;canvas.height=height;
          const ctx=canvas.getContext('2d');
          const pixels=ctx.createImageData(width,height);
          let seed=7919;
          for(let i=0;i<pixels.data.length;i+=4){
            seed=(seed*48271)%2147483647;
            pixels.data[i]=seed%256;
            seed=(seed*48271)%2147483647;
            pixels.data[i+1]=seed%256;
            seed=(seed*48271)%2147483647;
            pixels.data[i+2]=seed%256;
            pixels.data[i+3]=255;
          }
          ctx.putImageData(pixels,0,0);
          const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.97));
          canvas.width=1;canvas.height=1;
          return new File([blob],'large-photo.jpg',{type:'image/jpeg'});
        };
        window.__makeTransparentPng=async()=>{
          const canvas=document.createElement('canvas');canvas.width=1800;canvas.height=1100;
          const ctx=canvas.getContext('2d');
          ctx.clearRect(0,0,canvas.width,canvas.height);
          ctx.fillStyle='rgba(25,110,190,.8)';
          ctx.fillRect(320,180,1100,720);
          ctx.fillStyle='rgba(244,190,74,.95)';
          ctx.beginPath();ctx.arc(900,550,250,0,Math.PI*2);ctx.fill();
          const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
          canvas.width=1;canvas.height=1;
          return new File([blob],'transparent.png',{type:'image/png'});
        };
      });
      await page.addScriptTag({path:'scripts/image-compression-v1.js'});
      const result=await page.evaluate(async()=>{
        if(!window.__NEISImageCompressionV1||window.NEISImageOptimizer.version!==3)
          throw new Error('Shared image compression did not initialize.');
        const large=await window.__makeLargeJpeg();
        const prepared=await window.compressImage(large,{folder:'posts'});
        const preparedDetails=await (async()=>{
          const b=await createImageBitmap(prepared.file);
          const v={width:b.width,height:b.height};
          b.close();return v;
        })();
        const repeated=await window.compressImage(large,{folder:'posts'});
        const postUrl=await window.uploadMedia(large,'posts');
        const avatarResult=await window.uploadRecord(large,'avatars');
        const smallCanvas=document.createElement('canvas');smallCanvas.width=80;smallCanvas.height=50;
        smallCanvas.getContext('2d').fillRect(0,0,80,50);
        const smallBlob=await new Promise(resolve=>smallCanvas.toBlob(resolve,'image/png'));
        const small=new File([smallBlob],'small.png',{type:'image/png'});
        const smallResult=await window.compressImage(small,{folder:'posts'});
        const gif=new File([new Uint8Array([71,73,70,56,57,97,1,0,1,0,0,0,0,59])],
          'animated.gif',{type:'image/gif'});
        const gifResult=await window.compressImage(gif,{folder:'gallery'});
        const transparent=await window.__makeTransparentPng();
        const transparentResult=await window.compressImage(transparent,{folder:'gallery'});
        const transparentBitmap=await createImageBitmap(transparentResult.file);
        const alphaCanvas=document.createElement('canvas');
        alphaCanvas.width=transparentBitmap.width;alphaCanvas.height=transparentBitmap.height;
        const alphaContext=alphaCanvas.getContext('2d',{willReadFrequently:true});
        alphaContext.drawImage(transparentBitmap,0,0);
        const preservedAlpha=alphaContext.getImageData(0,0,1,1).data[3];
        transparentBitmap.close();alphaCanvas.width=1;alphaCanvas.height=1;
        return {
          original:{size:large.size,type:large.type},
          prepared:{size:prepared.file.size,type:prepared.file.type,name:prepared.file.name,
            changed:prepared.changed,width:preparedDetails.width,height:preparedDetails.height,
            quality:prepared.quality},
          samePreparedFile:repeated.file===prepared.file,
          postUrl,
          mediaUploads:window.__mediaUploads,
          recordUploads:window.__recordUploads,
          small:{same:smallResult.file===small,changed:smallResult.changed},
          gif:{same:gifResult.file===gif,changed:gifResult.changed},
          transparent:{type:transparentResult.file.type,changed:transparentResult.changed,
            alpha:preservedAlpha,width:transparentResult.width,height:transparentResult.height},
          optimizerVersion:window.NEISImageOptimizer.version,
          maxBytes:window.NEISImageCompression.maxBytes
        };
      });
      assert.ok(result.postUrl.includes('/posts/'));
      assert.equal(result.prepared.changed,true,'Large photo must be compressed.');
      assert.equal(result.prepared.type,'image/webp','WebP is the preferred output.');
      assert.match(result.prepared.name,/\.webp$/);
      assert.ok(result.prepared.size<result.original.size*.9,'Compression must materially reduce bytes.');
      assert.ok(Math.max(result.prepared.width,result.prepared.height)<=1600);
      assert.ok(Math.abs(result.prepared.width/result.prepared.height-1.5)<.01,'Aspect ratio must be preserved.');
      assert.ok(result.prepared.quality>=.8&&result.prepared.quality<=.85);
      assert.equal(result.samePreparedFile,true,'Repeated preparation should reuse the result.');
      assert.equal(result.mediaUploads.length,1);
      assert.equal(result.mediaUploads[0].folder,'posts');
      assert.ok(Math.max(result.mediaUploads[0].width,result.mediaUploads[0].height)<=1600);
      assert.equal(result.recordUploads.length,1);
      assert.equal(result.recordUploads[0].folder,'avatars');
      assert.ok(Math.max(result.recordUploads[0].width,result.recordUploads[0].height)<=512,
        'Avatar uploads must be limited to 512px.');
      assert.equal(result.small.same,true,'Small images must remain untouched.');
      assert.equal(result.small.changed,false);
      assert.equal(result.gif.same,true,'GIF animations must remain untouched.');
      assert.equal(result.gif.changed,false);
      assert.equal(result.transparent.type,'image/webp');
      assert.equal(result.transparent.alpha,0,'Transparency must survive WebP encoding.');
      assert.ok(Math.max(result.transparent.width,result.transparent.height)<=1600);
      console.log('SITE_IMAGE_COMPRESSION_'+viewport.width+'=PASS '+JSON.stringify({
        original:result.original.size,compressed:result.prepared.size,
        avatar:result.recordUploads[0].width+'x'+result.recordUploads[0].height,
        alphaPreserved:result.transparent.alpha===0
      }));
    }finally{await page.close();}
  }
}finally{await browser.close();}
