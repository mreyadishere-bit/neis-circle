/* NEIS Circle — shared image compression before every community-media upload.
 * WebP at 84% by default, aspect-preserving 1600px output (512px for avatars).
 * Small files and GIF animations pass through unchanged; canvas output strips EXIF.
 */
(()=>{
  'use strict';
  if(window.__NEISImageCompressionV1)return;

  const MIB=1024*1024;
  const MAX_UPLOAD=Math.floor(7.5*MIB);
  const MAX_SOURCE=100*MIB;
  const DEFAULT_EDGE=1600;
  const DEFAULT_QUALITY=.84;
  const SMALL_FILE_BYTES=220*1024;
  const cache=new WeakMap();
  const optimizedFiles=new WeakSet();

  const tr=(en,ar)=>(
    (typeof state!=='undefined'&&state?.lang==='ar')||
    document.documentElement?.lang==='ar'||
    document.body?.classList.contains('rtl')
  )?ar:en;
  const fail=(en,ar)=>new Error(tr(en,ar));
  const notify=message=>{if(typeof window.toast==='function')window.toast(message)};

  function normalizeOptions(options={}){
    const folder=String(options.folder||options.kind||'').toLowerCase();
    const avatar=/avatar|profile|portrait/.test(folder);
    const edge=Number(options.maxDimension||options.maxEdge||(avatar?512:DEFAULT_EDGE));
    const quality=Number(options.quality||DEFAULT_QUALITY);
    return {
      maxDimension:Math.max(128,Math.min(4096,Number.isFinite(edge)?Math.round(edge):DEFAULT_EDGE)),
      quality:Math.max(.8,Math.min(.85,Number.isFinite(quality)?quality:DEFAULT_QUALITY)),
      maxBytes:Math.max(256*1024,Math.min(MAX_UPLOAD,Number(options.maxBytes)||MAX_UPLOAD)),
      smallFileBytes:Math.max(0,Math.min(512*1024,Number(options.smallFileBytes)||SMALL_FILE_BYTES))
    };
  }

  function unchanged(file){
    return {file,changed:false,before:file?.size||0,after:file?.size||0,
      width:0,height:0};
  }

  function makeFile(blob,source){
    const mime=String(blob.type||'').toLowerCase();
    const ext=mime==='image/webp'?'webp':mime==='image/jpeg'?'jpg':'png';
    const base=String(source.name||'image').replace(/\\.[^.]*$/,'')
      .replace(/[^a-zA-Z0-9_\\-\\u0600-\\u06FF ]/g,'').trim().slice(0,70)||'image';
    return new File([blob],base+'-compressed.'+ext,
      {type:mime,lastModified:Date.now()});
  }

  function readImage(file){
    return new Promise((resolve,reject)=>{
      let url='';
      let settled=false;
      const image=new Image();
      const timer=setTimeout(()=>finish(fail(
        'Image preparation timed out. Please choose the image again.',
        'انتهت مهلة تجهيز الصورة. اختر الصورة مرة أخرى.'
      )),20000);
      function cleanup(){
        clearTimeout(timer);
        image.onload=null;
        image.onerror=null;
        if(url){URL.revokeObjectURL(url);url='';}
      }
      function finish(error,value){
        if(settled)return;
        settled=true;
        cleanup();
        if(error)reject(error);else resolve(value);
      }
      image.decoding='async';
      image.onload=()=>{
        if(!image.naturalWidth||!image.naturalHeight){
          finish(fail('This image has invalid dimensions.','أبعاد الصورة غير صالحة.'));
          return;
        }
        finish(null,{image,width:image.naturalWidth,height:image.naturalHeight});
      };
      image.onerror=()=>finish(fail(
        'This image format could not be opened by this browser.',
        'هذا المتصفح لم يتمكن من فتح صيغة الصورة.'
      ));
      try{url=URL.createObjectURL(file);image.src=url;}
      catch(error){finish(error);}
    });
  }

  function encode(canvas,type,quality){
    return new Promise((resolve,reject)=>{
      let settled=false;
      const timer=setTimeout(()=>{
        if(settled)return;
        settled=true;
        reject(fail('Image conversion timed out. Try a smaller image.',
          'انتهت مهلة تحويل الصورة. جرّب صورة أصغر.'));
      },20000);
      try{
        canvas.toBlob(blob=>{
          if(settled)return;
          settled=true;
          clearTimeout(timer);
          if(blob)resolve(blob);
          else reject(fail('The browser could not convert this image.',
            'تعذر تحويل الصورة في المتصفح.'));
        },type,quality);
      }catch(error){
        if(!settled){settled=true;clearTimeout(timer);reject(error);}
      }
    });
  }

  function alphaPresent(context,width,height){
    try{
      const pixels=context.getImageData(0,0,width,height).data;
      for(let i=3;i<pixels.length;i+=4)if(pixels[i]<255)return true;
      return false;
    }catch(_){
      // Preserve possible transparency when pixel inspection is restricted.
      return true;
    }
  }

  async function bitmapAtSize(file,metadata,width,height){
    if(typeof createImageBitmap==='function'){
      try{
        const bitmap=await createImageBitmap(file,{
          imageOrientation:'from-image',
          resizeWidth:width,
          resizeHeight:height,
          resizeQuality:'high'
        });
        if(bitmap?.width&&bitmap?.height)
          return {source:bitmap,release:()=>bitmap.close()};
        bitmap?.close();
      }catch(error){
        console.warn('[NEIS image compression] Resized bitmap unavailable; using decoded image.',error);
      }
    }
    return {source:metadata.image,release:()=>{}};
  }

  async function compressImage(file,options={}){
    if(!file||!Number.isFinite(file.size)||file.size<=0)
      throw fail('Choose a valid image file.','اختر ملف صورة صالحًا.');
    const mime=String(file.type||'').toLowerCase();
    if(!mime.startsWith('image/'))return unchanged(file);
    // Never flatten, trim or re-encode animation or vector artwork.
    if(mime==='image/gif'||mime==='image/svg+xml'||optimizedFiles.has(file))
      return unchanged(file);
    if(file.size>MAX_SOURCE)
      throw fail('This image exceeds the 100 MB safety limit.',
        'الصورة تتجاوز حد الأمان البالغ 100 ميجابايت.');

    const cfg=normalizeOptions(options);
    const key=[cfg.maxDimension,cfg.quality,cfg.maxBytes,cfg.smallFileBytes].join(':');
    let byOptions=cache.get(file);
    if(byOptions?.has(key))return byOptions.get(key);
    if(!byOptions){byOptions=new Map();cache.set(file,byOptions);}
    const job=(async()=>{
      let metadata=null,bitmap=null,canvas=null;
      try{
        metadata=await readImage(file);
        const originalWidth=metadata.width,originalHeight=metadata.height;
        const longest=Math.max(originalWidth,originalHeight);
        if(!longest)throw fail('This image has invalid dimensions.','أبعاد الصورة غير صالحة.');
        const needsResize=longest>cfg.maxDimension;
        if(!needsResize&&file.size<=cfg.smallFileBytes)return unchanged(file);

        const dimensionScales=[1,.9,.78];
        let best=null;
        for(const dimensionScale of dimensionScales){
          const scale=Math.min(1,(cfg.maxDimension*dimensionScale)/longest);
          const width=Math.max(1,Math.round(originalWidth*scale));
          const height=Math.max(1,Math.round(originalHeight*scale));
          bitmap=await bitmapAtSize(file,metadata,width,height);
          canvas=document.createElement('canvas');
          canvas.width=width;canvas.height=height;
          const context=canvas.getContext('2d',{alpha:true});
          if(!context)throw fail('This device cannot process the image.',
            'هذا الجهاز لا يستطيع معالجة الصورة.');
          context.imageSmoothingEnabled=true;
          context.imageSmoothingQuality='high';
          context.drawImage(bitmap.source,0,0,width,height);

          const hasAlpha=alphaPresent(context,width,height);
          const qualities=[cfg.quality,Math.max(.8,cfg.quality-.02),.8]
            .filter((value,index,list)=>list.indexOf(value)===index);
          for(const quality of qualities){
            let blob=await encode(canvas,'image/webp',quality);
            if(blob.type!=='image/webp'){
              // JPEG is the fallback for opaque pixels; keep PNG for alpha.
              blob=hasAlpha
                ?await encode(canvas,'image/png')
                :await encode(canvas,'image/jpeg',quality);
            }
            const output=makeFile(blob,file);
            const candidate={
              file:output,changed:true,before:file.size,after:output.size,
              width,height,format:blob.type,quality:blob.type==='image/webp'||blob.type==='image/jpeg'?quality:null
            };
            if(!best||candidate.after<best.after)best=candidate;
            if(candidate.after<=cfg.maxBytes&&
               (needsResize||candidate.after<file.size*.985)){
              optimizedFiles.add(output);
              return candidate;
            }
            if(blob.type==='image/png')break;
          }
          canvas.width=1;canvas.height=1;canvas=null;
          bitmap?.release?.();bitmap=null;
        }

        if(best&&best.after<=cfg.maxBytes&&(needsResize||best.after<file.size*.985)){
          optimizedFiles.add(best.file);
          return best;
        }
        // Avoid storing a larger file when the original already fits the
        // authenticated storage uploader's existing 8 MiB policy.
        if(file.size<=cfg.maxBytes)return unchanged(file);
        if(best&&best.after<file.size){
          optimizedFiles.add(best.file);
          return best;
        }
        throw fail('This image could not be reduced enough to upload. Try a smaller image.',
          'تعذر تقليل حجم الصورة بما يكفي للرفع. جرّب صورة أصغر.');
      }finally{
        if(canvas){canvas.width=1;canvas.height=1;}
        bitmap?.release?.();
      }
    })();
    byOptions.set(key,job);
    try{return await job;}
    catch(error){byOptions.delete(key);throw error;}
  }

  function folderOptions(folder){
    return {folder:String(folder||'')};
  }

  function showCompression(result){
    if(!result?.changed||!result.before||!result.after)return;
    const before=(result.before/MIB).toFixed(2);
    const after=(result.after/MIB).toFixed(2);
    notify(tr('Image optimized: '+before+' MB → '+after+' MB',
      'تم تحسين الصورة: '+before+' ميجابايت ← '+after+' ميجابايت'));
  }

  function installUploadBridge(name,emptyValue){
    const original=window[name];
    if(typeof original!=='function'||original.__neisImageCompressionBridge)return;
    const wrapped=async function(file,folder,...rest){
      if(!file||!String(file.type||'').toLowerCase().startsWith('image/'))
        return original.call(this,file,folder,...rest);
      let prepared;
      try{
        prepared=await compressImage(file,folderOptions(folder));
      }catch(error){
        console.error('[NEIS image compression] Keeping upload lifecycle safe.',error);
        notify(error?.message||tr('Image preparation failed.','تعذر تجهيز الصورة.'));
        // Do not break a small-file upload when the browser's image codec
        // cannot handle it. Existing size guards remain authoritative.
        if(file.size<=MAX_UPLOAD)prepared=unchanged(file);
        else return emptyValue;
      }
      showCompression(prepared);
      try{return await original.call(this,prepared.file,folder,...rest);}
      catch(error){
        console.error('[NEIS image compression] Upload failed.',error);
        notify(error?.message||tr('Image upload failed. Please try again.',
          'فشل رفع الصورة. حاول مرة أخرى.'));
        return emptyValue;
      }
    };
    Object.defineProperty(wrapped,'__neisImageCompressionBridge',{value:true});
    window[name]=wrapped;
  }

  // Keep the existing upload API and storage paths; only replace the File
  // passed to the storage layer. This covers posts, polls, gallery and banners.
  installUploadBridge('uploadMedia','');
  // Older article/gallery flows use uploadRecord instead of uploadMedia.
  installUploadBridge('uploadRecord',null);

  // Existing cropper/article code uses this API. Keep its result contract while
  // moving all new optimization through the same shared implementation.
  window.compressImage=compressImage;
  window.NEISImageCompression=Object.freeze({
    compressImage,
    maxBytes:MAX_UPLOAD,
    defaultMaxDimension:DEFAULT_EDGE,
    avatarMaxDimension:512,
    version:1
  });
  window.NEISImageOptimizer=Object.freeze({
    prepare:(file,options={})=>compressImage(file,options),
    maxBytes:MAX_UPLOAD,
    version:3
  });
  window.__NEISImageCompressionV1=true;
})();
