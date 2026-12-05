(function(){
  'use strict';
  var targets={
    postImage:{preview:'postImagePreview',aspect:'natural'},
    galleryFile:{preview:'galleryPreview',aspect:'natural'},
    articleCover:{preview:'articleCoverPreview',aspect:'natural'},
    cpImage:{preview:'cpImagePreview',aspect:'natural'},
    circleBanner:{preview:'circleBannerPreview',aspect:16/9,locked:true,outputFormat:'webp'}
  };
  var records=new WeakMap();
  var fileStates=new WeakMap();
  var active=false;
  function arabic(){return document.documentElement.lang==='ar'||document.documentElement.dir==='rtl'}
  function tr(en,ar){return arabic()?ar:en}
  function tell(message){if(typeof window.toast==='function')window.toast(message);else window.alert(message)}
  function loadImage(file){
    return new Promise(function(resolve,reject){
      if(!file||!file.size){reject(new Error('image_file_empty'));return}
      var image=new Image(),url='',reader=null,finished=false,fallbackStarted=false;
      var timer=setTimeout(function(){finish(new Error('image_decode_timeout'))},25000);
      function cleanup(){
        clearTimeout(timer);
        image.onload=null;image.onerror=null;
        if(url){URL.revokeObjectURL(url);url=''}
        if(reader){
          reader.onload=null;reader.onerror=null;
          try{if(reader.readyState===1)reader.abort()}catch(_){}
        }
      }
      function finish(error,value){
        if(finished)return;
        finished=true;cleanup();
        if(error)reject(error);else resolve(value);
      }
      function fallback(){
        if(finished||fallbackStarted)return;
        fallbackStarted=true;
        if(url){URL.revokeObjectURL(url);url=''}
        reader=new FileReader();
        reader.onload=function(){
          if(finished)return;
          image.onload=function(){
            if(!image.naturalWidth||!image.naturalHeight){finish(new Error('image_decode_failed'));return}
            finish(null,image);
          };
          image.onerror=function(){finish(new Error('image_decode_failed'))};
          try{image.src=String(reader.result||'')}catch(error){finish(error)}
        };
        reader.onerror=function(){finish(new Error('image_read_failed'))};
        try{reader.readAsDataURL(file)}catch(error){finish(error)}
      }
      image.decoding='async';
      image.onload=function(){
        if(!image.naturalWidth||!image.naturalHeight){fallback();return}
        finish(null,image);
      };
      image.onerror=fallback;
      try{url=URL.createObjectURL(file);image.src=url}catch(error){fallback()}
    });
  }
  function editor(file,preferredAspect,savedState,options){
    return new Promise(async function(resolve){
      var image;
      try{image=await loadImage(file)}catch(error){tell(tr('This image could not be opened.','تعذر فتح هذه الصورة.'));resolve(null);return}
      var natural=image.naturalWidth/image.naturalHeight;
      var lockedAspect=Number(preferredAspect)>0?Number(preferredAspect):0;
      var remembered=lockedAspect?null:(savedState||fileStates.get(file)||null);
      var initialAspect=lockedAspect||natural;
      var crop={
        aspect:lockedAspect||(remembered&&Number(remembered.aspect)>0?Number(remembered.aspect):initialAspect),
        aspectMode:lockedAspect?'locked':(remembered&&remembered.aspectMode?remembered.aspectMode:'natural'),
        zoom:remembered&&Number(remembered.zoom)>0?Number(remembered.zoom):1,
        rotation:remembered&&Number.isFinite(Number(remembered.rotation))?Number(remembered.rotation):0,
        x:remembered&&Number.isFinite(Number(remembered.x))?Number(remembered.x):0,
        y:remembered&&Number.isFinite(Number(remembered.y))?Number(remembered.y):0
      };
      var aspectControls=lockedAspect
        ?'<div class="neis-crop-control"><span class="neis-crop-label">'+tr('Aspect ratio','نسبة العرض إلى الارتفاع')+'</span><div class="neis-crop-help neis-crop-locked-aspect">16:9 · '+tr('Locked for Circle covers','مقفل لأغلفة المجتمعات')+'</div></div>'
        :'<div class="neis-crop-control"><span class="neis-crop-label">'+tr('Frame','الإطار')+'</span><div class="neis-crop-options"><button type="button" data-neis-aspect="1">1:1</button><button type="button" data-neis-aspect="1.333333">4:3</button><button type="button" data-neis-aspect="1.777778">16:9</button><button type="button" data-neis-aspect="natural">'+tr('Original','الأصلي')+'</button></div></div>';
      var cropActionLabel=lockedAspect?tr('Crop & Save','قص وحفظ'):tr('Apply crop','تطبيق القص');
      var layer=document.createElement('div');
      layer.className='neis-crop-layer';
      layer.dir=arabic()?'rtl':'ltr';
      layer.innerHTML='<section class="neis-crop-dialog" role="dialog" aria-modal="true" aria-labelledby="neisCropTitle">'+
        '<header class="neis-crop-head"><div class="neis-crop-title"><h2 id="neisCropTitle">'+tr('Adjust image','ضبط الصورة')+'</h2><p>'+tr('Drag the image, then zoom or rotate it before applying.','اسحب الصورة، ثم كبّرها أو دوّرها قبل التطبيق.')+'</p></div><button type="button" class="neis-crop-close" data-neis-cancel aria-label="'+tr('Close','إغلاق')+'">×</button></header>'+
        '<div class="neis-crop-body"><div class="neis-crop-stage"><div class="neis-crop-frame"><canvas class="neis-crop-canvas"></canvas><i class="neis-crop-grid"></i></div></div>'+
        '<aside class="neis-crop-controls"><label class="neis-crop-control"><span class="neis-crop-label">'+tr('Zoom','التكبير')+'</span><input data-neis-zoom type="range" min="1" max="3" step="0.01" value="'+crop.zoom+'"></label>'+
        aspectControls+
        '<div class="neis-crop-control"><span class="neis-crop-label">'+tr('Rotate','التدوير')+'</span><div class="neis-crop-options"><button type="button" data-neis-rotate="-90">↶ 90°</button><button type="button" data-neis-rotate="90">↷ 90°</button></div></div>'+
        '<button type="button" class="neis-crop-reset" data-neis-reset>'+tr('Reset','إعادة ضبط')+'</button><p class="neis-crop-help">'+tr('The framed area is exactly what will be uploaded.','المساحة داخل الإطار هي ما سيتم رفعه بالضبط.')+'</p></aside></div>'+
        '<footer class="neis-crop-actions"><button type="button" class="neis-crop-cancel" data-neis-cancel>'+tr('Cancel','إلغاء')+'</button><button type="button" class="neis-crop-apply" data-neis-apply>'+cropActionLabel+'</button></footer></section>';
      document.body.appendChild(layer);
      var oldOverflow=document.body.style.overflow;
      document.body.style.overflow='hidden';
      var canvas=layer.querySelector('.neis-crop-canvas');
      var context=canvas.getContext('2d');
      var frame=layer.querySelector('.neis-crop-frame');
      var zoom=layer.querySelector('[data-neis-zoom]');
      var dragging=false,lastX=0,lastY=0,finished=false;
      var activePointers=new Map(),pinchStartDistance=0,pinchStartZoom=1;
      function sizeCanvas(){
        var max=1600;
        if(lockedAspect&&Math.abs(lockedAspect-(16/9))<0.000001){canvas.width=1600;canvas.height=900}
        else{
          canvas.width=Math.max(64,Math.round(crop.aspect>=1?max:max*crop.aspect));
          canvas.height=Math.max(64,Math.round(crop.aspect>=1?max/crop.aspect:max));
        }
        frame.style.aspectRatio=canvas.width+' / '+canvas.height;
      }
      function draw(){
        var cw=canvas.width,ch=canvas.height;
        var turned=Math.abs(crop.rotation%180)===90;
        var rotatedWidth=turned?image.naturalHeight:image.naturalWidth;
        var rotatedHeight=turned?image.naturalWidth:image.naturalHeight;
        var scale=Math.max(cw/rotatedWidth,ch/rotatedHeight)*crop.zoom;
        var boundsWidth=rotatedWidth*scale,boundsHeight=rotatedHeight*scale;
        var maxX=Math.max(0,(boundsWidth-cw)/2),maxY=Math.max(0,(boundsHeight-ch)/2);
        crop.x=Math.max(-maxX,Math.min(maxX,crop.x));
        crop.y=Math.max(-maxY,Math.min(maxY,crop.y));
        context.clearRect(0,0,cw,ch);
        context.save();
        context.translate(cw/2+crop.x,ch/2+crop.y);
        context.rotate(crop.rotation*Math.PI/180);
        context.drawImage(image,-image.naturalWidth*scale/2,-image.naturalHeight*scale/2,image.naturalWidth*scale,image.naturalHeight*scale);
        context.restore();
      }
      function markAspect(){
        layer.querySelectorAll('[data-neis-aspect]').forEach(function(button){
          var mode=button.dataset.neisAspect;
          var activeMode=crop.aspectMode==='natural'?mode==='natural':mode===crop.aspectMode;
          button.classList.toggle('is-active',activeMode);
        });
      }
      function finish(value){
        if(finished)return;
        finished=true;
        document.removeEventListener('keydown',onKey);
        document.body.style.overflow=oldOverflow;
        layer.remove();
        active=false;
        resolve(value);
      }
      function onKey(event){if(event.key==='Escape')finish(null)}
      sizeCanvas();markAspect();draw();
      function pointerPair(){return Array.from(activePointers.values()).slice(0,2)}
      function pointerDistance(pair){var dx=pair[0].x-pair[1].x,dy=pair[0].y-pair[1].y;return Math.sqrt(dx*dx+dy*dy)}
      frame.addEventListener('pointerdown',function(event){
        event.preventDefault();
        activePointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
        try{frame.setPointerCapture(event.pointerId)}catch(_){}
        if(activePointers.size===1){dragging=true;lastX=event.clientX;lastY=event.clientY;frame.classList.add('is-dragging')}
        else if(activePointers.size>=2){dragging=false;pinchStartDistance=pointerDistance(pointerPair());pinchStartZoom=crop.zoom;frame.classList.add('is-dragging')}
      });
      frame.addEventListener('pointermove',function(event){
        if(!activePointers.has(event.pointerId))return;
        activePointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
        if(activePointers.size>=2){
          var pair=pointerPair(),distance=pointerDistance(pair);
          if(pinchStartDistance>0){crop.zoom=Math.max(1,Math.min(3,pinchStartZoom*(distance/pinchStartDistance)));zoom.value=String(crop.zoom);draw()}
          return;
        }
        if(!dragging)return;
        var box=canvas.getBoundingClientRect();
        crop.x+=(event.clientX-lastX)*canvas.width/box.width;
        crop.y+=(event.clientY-lastY)*canvas.height/box.height;
        lastX=event.clientX;lastY=event.clientY;draw();
      });
      function stopDrag(event){
        if(event&&activePointers.has(event.pointerId))activePointers.delete(event.pointerId);
        pinchStartDistance=0;
        if(activePointers.size===1){var remaining=Array.from(activePointers.values())[0];dragging=true;lastX=remaining.x;lastY=remaining.y;frame.classList.add('is-dragging')}
        else{dragging=false;frame.classList.remove('is-dragging')}
      }
      frame.addEventListener('pointerup',stopDrag);frame.addEventListener('pointercancel',stopDrag);frame.addEventListener('lostpointercapture',stopDrag);
      frame.addEventListener('wheel',function(event){event.preventDefault();crop.zoom=Math.max(1,Math.min(3,crop.zoom+(event.deltaY<0?.08:-.08)));zoom.value=String(crop.zoom);draw()},{passive:false});
      zoom.addEventListener('input',function(){crop.zoom=Number(zoom.value);draw()});
      layer.querySelectorAll('[data-neis-aspect]').forEach(function(button){button.addEventListener('click',function(){
        crop.aspectMode=button.dataset.neisAspect;
        crop.aspect=crop.aspectMode==='natural'?natural:Number(crop.aspectMode);
        crop.zoom=1;crop.x=0;crop.y=0;zoom.value='1';sizeCanvas();markAspect();draw();
      })});
      layer.querySelectorAll('[data-neis-rotate]').forEach(function(button){button.addEventListener('click',function(){crop.rotation=(crop.rotation+Number(button.dataset.neisRotate)+360)%360;crop.x=0;crop.y=0;draw()})});
      layer.querySelector('[data-neis-reset]').addEventListener('click',function(){crop={aspect:initialAspect,aspectMode:lockedAspect?'locked':'natural',zoom:1,rotation:0,x:0,y:0};zoom.value='1';sizeCanvas();markAspect();draw()});
      layer.querySelectorAll('[data-neis-cancel]').forEach(function(button){button.addEventListener('click',function(){finish(null)})});
      layer.addEventListener('mousedown',function(event){if(event.target===layer)finish(null)});
      layer.querySelector('[data-neis-apply]').addEventListener('click',function(){
        var apply=layer.querySelector('[data-neis-apply]');
        apply.disabled=true;apply.textContent=tr('Preparing…','جارٍ التجهيز…');
        var encodeTimer=setTimeout(function(){
          if(finished)return;
          tell(tr('Image preparation timed out. Choose the image again.','انتهت مهلة تجهيز الصورة. اختر الصورة مرة أخرى.'));
          finish(null);
        },25000);
        function encodingFailed(error){
          clearTimeout(encodeTimer);
          if(error)console.error('[NEIS image editor] Crop encoding failed',error);
          apply.disabled=false;apply.textContent=cropActionLabel;
          tell(tr('Could not prepare this image.','تعذر تجهيز الصورة.'));
        }
        function finishEncoded(blob){
          if(finished)return;
          if(!blob){encodingFailed();return}
          clearTimeout(encodeTimer);
          var outputType=blob.type==='image/webp'?'image/webp':blob.type==='image/png'?'image/png':'image/jpeg';
          var base=(file.name||'image').replace(/\.[^.]+$/,'');
          var extension=outputType==='image/webp'?'.webp':outputType==='image/png'?'.png':'.jpg';
          var edited=new File([blob],base+'-cropped'+extension,{type:outputType,lastModified:Date.now()});
          var state={aspect:crop.aspect,aspectMode:crop.aspectMode,zoom:crop.zoom,rotation:crop.rotation,x:crop.x,y:crop.y};
          fileStates.set(edited,state);
          finish({file:edited,state:state});
        }
        function encodeJpeg(){
          try{canvas.toBlob(finishEncoded,'image/jpeg',.9)}
          catch(error){encodingFailed(error)}
        }
        if(options?.outputFormat==='webp'){
          try{
            canvas.toBlob(function(blob){
              if(finished)return;
              if(blob&&blob.type==='image/webp')finishEncoded(blob);
              else encodeJpeg();
            },'image/webp',.86);
          }catch(error){
            console.warn('[NEIS image editor] WebP encoding unavailable; using JPEG',error);
            encodeJpeg();
          }
        }else{
          var outputType=file.type==='image/png'?'image/png':'image/jpeg';
          try{canvas.toBlob(finishEncoded,outputType,outputType==='image/jpeg'?.9:undefined)}
          catch(error){encodingFailed(error)}
        }
      });
      document.addEventListener('keydown',onKey);
      requestAnimationFrame(function(){layer.querySelector('.neis-crop-close').focus()});
    });
  }
  function restorePreview(record){
    var preview=record.preview;
    if(!preview)return;
    if(record.objectUrl){URL.revokeObjectURL(record.objectUrl);record.objectUrl=''}
    preview.classList.remove('neis-edited-preview');
    preview.style.removeProperty('aspect-ratio');
    if(record.originalSrc){preview.src=record.originalSrc;preview.classList.toggle('hidden',record.originalHidden)}
    else{preview.removeAttribute('src');preview.classList.add('hidden')}
    if(record.adjust)record.adjust.remove();
  }
  function ensureAdjust(record){
    if(record.adjust&&record.adjust.isConnected)return;
    var button=document.createElement('button');
    button.type='button';
    button.className='secondary neis-image-adjust';
    button.textContent=tr('Adjust crop','تعديل القص');
    button.addEventListener('click',async function(){
      if(active||!record.source)return;
      active=true;
      var result=await editor(record.source,record.config.aspect,record.state);
      if(result)applyResult(record,result);
    });
    record.preview.insertAdjacentElement('afterend',button);
    record.adjust=button;
  }
  function applyResult(record,result){
    const circleBanner=record.input?.id==='circleBannerInput';
    if(record.objectUrl)URL.revokeObjectURL(record.objectUrl);
    record.objectUrl=URL.createObjectURL(result.file);
    record.state=result.state;
    record.preview.src=record.objectUrl;
    record.preview.classList.remove('hidden');
    record.preview.classList.add('neis-edited-preview');
    record.preview.style.aspectRatio=String(result.state.aspect);
    ensureAdjust(record);

    // Circle banners upload from the cropped File itself. Notify the Circle
    // handler before attempting DataTransfer, which is restricted in some
    // browser/file-picker contexts and is only needed by form-based uploads.
    const dispatchCropEvent=()=>{
      document.dispatchEvent(new CustomEvent('neis:image-cropped',{detail:{
        inputId:record.input?.id||'',
        circleId:record.input?.dataset?.circleId||'',
        file:result.file
      }}));
    };
    if(circleBanner)dispatchCropEvent();

    try{
      const transfer=new DataTransfer();
      transfer.items.add(result.file);
      record.input.files=transfer.files;
    }catch(error){
      console.warn('[NEIS image editor] Could not attach edited file to input',error);
      if(!circleBanner){
        tell(tr('Your browser could not attach the edited image. Please use a current Chrome, Edge, Safari, or Firefox version.','تعذر إرفاق الصورة المعدلة. استخدم إصدارًا حديثًا من Chrome أو Edge أو Safari أو Firefox.'));
        return false;
      }
    }
    if(!circleBanner)dispatchCropEvent();
    return true;
  }
  window.NEISImageEditor={
    editFile:async function(file,preferredAspect,savedState,options){
      if(!file||active)return null;
      active=true;
      try{return await editor(file,preferredAspect,savedState||fileStates.get(file)||null,options)}
      finally{active=false}
    },
    editUrl:async function(url,preferredAspect,savedState,name){
      if(!url||active)return null;
      active=true;
      try{
        var response=await fetch(url,{mode:'cors',credentials:'omit'});
        if(!response.ok)throw new Error('image_fetch_failed');
        var blob=await response.blob();
        var type=blob.type||'image/jpeg';
        var ext=type.indexOf('png')>=0?'.png':type.indexOf('webp')>=0?'.webp':type.indexOf('gif')>=0?'.gif':'.jpg';
        var file=new File([blob],String(name||'post-image').replace(/\.[^.]+$/,'')+ext,{type:type,lastModified:Date.now()});
        return await editor(file,preferredAspect,savedState||null);
      }catch(error){
        tell(tr('This image could not be opened for editing.','تعذر فتح هذه الصورة للتعديل.'));
        return null;
      }finally{active=false}
    }
  };
  document.addEventListener('change',async function(event){
    var input=event.target;
    var config=input&&targets[input.id];
    if(!config||active)return;
    // Multi-image post inputs must keep the complete FileList intact.
    // The legacy crop flow replaces input.files with one edited file,
    // which would discard every other selected image.
    if(input.multiple)return;
    var file=input.files&&input.files[0];
    if(!file)return;
    event.stopImmediatePropagation();
    if(!file.type.startsWith('image/')){input.value='';tell(tr('Choose a valid image file.','اختر ملف صورة صالحًا.'));return}
    var preview=document.getElementById(config.preview);
    if(!preview)return;
    var previous=records.get(input);
    if(previous)restorePreview(previous);
    var record={
      input:input,preview:preview,config:config,source:file,state:null,objectUrl:'',
      originalSrc:preview.getAttribute('src')||'',originalHidden:preview.classList.contains('hidden'),adjust:null
    };
    records.set(input,record);
    active=true;
    try{
      // The cropper can safely create a bounded 1600px output. Pre-optimization
      // is helpful but must never prevent the editor (or Circle banner upload) opening.
      var sourceFile=file;
      if(window.NEISImageOptimizer&&typeof window.NEISImageOptimizer.prepare==='function'){
        try{
          if(file.size>Number(window.NEISImageOptimizer.maxBytes||0))
            tell(tr('Preparing image for editing…','جارٍ تجهيز الصورة للتعديل…'));
          var optimized=await window.NEISImageOptimizer.prepare(file);
          sourceFile=optimized?.file||file;
        }catch(optimizerError){
          console.warn('[NEIS image editor] Pre-optimization skipped; continuing with cropper',optimizerError);
          tell(tr('Image optimization was skipped. You can still crop and upload this image.','تم تخطي ضغط الصورة. لا يزال بإمكانك قص الصورة ورفعها.'));
        }
      }
      record.source=sourceFile;
      var result=await editor(record.source,config.aspect,null,config);
      if(result)applyResult(record,result);
      else{input.value='';restorePreview(record)}
    }catch(error){
      input.value='';
      restorePreview(record);
      tell(error?.message||tr('Could not optimize this image.','تعذر ضغط هذه الصورة.'));
    }finally{active=false}
  },true);
})();
