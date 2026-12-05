/* NEIS Circle Gallery refresh — isolated presentation/upload layer.
   Keeps the existing gallery_items table, storage bucket, moderation and resource loader. */
(function(){
  'use strict';
  if(window.__neisPinterestGalleryV1)return;
  window.__neisPinterestGalleryV1=true;

  const MAX_FILES=20;
  const MAX_BYTES=8*1024*1024;
  state.galleryCategory=state.galleryCategory||'photograph';
  state.galleryUploaderFilter=state.galleryUploaderFilter==='mine'?'mine':'everyone';
  state.gallerySortOrder=state.gallerySortOrder==='oldest'?'oldest':'latest';
  const categories=[{id:'photograph',en:'Photograph',ar:'تصوير فوتوغرافي',desc:'Photography, places, people and moments.'},{id:'art',en:'Art',ar:'فن',desc:'Illustrations, sketches, paintings and creative work.'}];
  const categoryLabel=id=>{const item=categories.find(x=>x.id===id)||categories[0];return t(item.en,item.ar)};
  let closeGalleryLightbox=null;
  let galleryLoadPromise=null;

  function ensureGalleryLoaded(){
    if(state.galleryLoaded===true||galleryLoadPromise)return;
    if(!authUser||!sb){
      state.galleryLoading=false;
      state.galleryLoaded=true;
      state.galleryLoadError=false;
      return;
    }
    const loader=window.NEISSecondaryData?.loadGallery;
    if(typeof loader!=='function'){
      state.galleryLoading=false;
      state.galleryLoaded=true;
      state.galleryLoadError=true;
      return;
    }

    state.galleryLoading=true;
    state.galleryLoadError=false;
    galleryLoadPromise=Promise.resolve()
      .then(()=>loader())
      .catch(error=>{
        state.galleryLoadError=true;
        console.warn('[NEIS Gallery] initial data load failed',error);
      })
      .finally(()=>{
        state.galleryLoaded=true;
        state.galleryLoading=false;
        galleryLoadPromise=null;
        if(state.view==='gallery'&&typeof render==='function')render();
      });
  }
  const t=(en,ar)=>state.lang==='ar'?ar:en;
  const canSee=item=>!!(item&&(item.approved||isMine(item)||state.isAdmin));

  function formatGalleryDate(value){
    if(!value)return '';
    const date=new Date(value);
    if(Number.isNaN(date.getTime()))return '';
    try{
      return new Intl.DateTimeFormat(state.lang==='ar'?'ar-EG':'en-GB',{
        day:'numeric',month:'short',year:'numeric'
      }).format(date);
    }catch(_){
      return date.toLocaleDateString();
    }
  }

  const MAIN_ADMIN_ID='25b556a3-ec6f-49e7-ac6c-1b09720e3bfd';

  function galleryVisibleItems(category){
    let items=(Array.isArray(state.gallery)?state.gallery:[]).filter(canSee).filter(item=>(item.category||'photograph')===category);
    if(state.galleryUploaderFilter==='mine')items=items.filter(isMine);
    const direction=state.gallerySortOrder==='oldest'?1:-1;
    return items.slice().sort((a,b)=>{
      const aTime=Date.parse(a.created_at||'')||0;
      const bTime=Date.parse(b.created_at||'')||0;
      return (aTime-bTime)*direction;
    });
  }

  function formatGalleryDate(value){
    if(!value)return '';
    const date=new Date(value);
    if(Number.isNaN(date.getTime()))return '';
    try{return new Intl.DateTimeFormat(state.lang==='ar'?'ar-EG':'en-GB',{day:'numeric',month:'short',year:'numeric'}).format(date)}
    catch(_){return date.toLocaleDateString()}
  }

  function canDeleteGallery(item){
    if(!item||!authUser)return false;
    const isOwner=String(item.author_id||'')===String(authUser.id);
    const isMainAdmin=!!(state.isAdmin&&String(authUser.id)===MAIN_ADMIN_ID);
    return isOwner||isMainAdmin;
  }

  function galleryCard(item,index=0,eagerCount=10){
    const author=Array.isArray(item.author)?(item.author[0]||{}):(item.author||{});
    const authorName=String(author.full_name||author.username||t('NEIS student','طالب NEIS')).trim();
    const branch=String(author.branch||author.campus||'').trim();
    const rawGrade=String(author.grade||'').trim();
    let grade='';
    if(/^graduate$/i.test(rawGrade))grade=t('Graduate','خريج');
    else if(/^grade\s*/i.test(rawGrade))grade=state.lang==='ar'?'الصف '+rawGrade.replace(/^grade\s*/i,''):rawGrade;
    else if(rawGrade)grade=state.lang==='ar'?'الصف '+rawGrade:'Grade '+rawGrade;
    const dateLabel=formatGalleryDate(item.created_at);
    const details=[];
    if(branch)details.push('<span>'+esc(branch)+'</span>');
    if(grade)details.push('<span>'+esc(grade)+'</span>');
    if(dateLabel)details.push('<time datetime="'+esc(item.created_at||'')+'">'+esc(dateLabel)+'</time>');
    const metadata='<div class="gallery-pin-meta"><b class="gallery-pin-meta-name">'+esc(authorName)+'</b>'+
      (details.length?'<div class="gallery-pin-meta-details">'+details.join('<span class="gallery-pin-meta-separator" aria-hidden="true">·</span>')+'</div>':'')+
      '</div>';
    const actionButtons=[];
    if(state.isAdmin&&!item.approved){
      actionButtons.push('<button type="button" data-approve-gallery="'+item.id+'" aria-label="Approve image">'+t('Approve','موافقة')+'</button>');
    }
    if(canDeleteGallery(item)){
      actionButtons.push('<button type="button" class="gallery-delete-button" data-delete-gallery="'+item.id+'" aria-label="Delete image">'+t('Delete','حذف')+'</button>');
    }
    const actions=actionButtons.length?'<div class="gallery-pin-tools">'+actionButtons.join('')+'</div>':'';
    const imageUrl=String(item.image_url||'').trim();
    const imageMarkup=imageUrl
      ? '<img src="'+esc(imageUrl)+'" data-gallery-image data-gallery-original-src="'+esc(imageUrl)+'" alt="" loading="'+(index<eagerCount?'eager':'lazy')+'" decoding="async" fetchpriority="'+(index<eagerCount?'high':'auto')+'">'+
        '<span class="gallery-image-fallback" data-gallery-image-fallback hidden><span aria-hidden="true">⌁</span><small>'+t('Image could not be loaded','تعذر تحميل الصورة')+'</small></span>'
      : '<span class="gallery-image-fallback" data-gallery-image-fallback><span aria-hidden="true">⌁</span><small>'+t('Image link unavailable','رابط الصورة غير متاح')+'</small></span>';
    return '<article class="gallery-pin" data-gallery-pin="'+item.id+'">'+
      '<button type="button" class="gallery-pin-open" data-gallery-open="'+item.id+'" aria-label="Open image">'+
      imageMarkup+'</button>'+
      metadata+actions+'</article>';
  }

  function galleryMasonryColumnCount(){
    const width=window.innerWidth||1280;
    if(width<=480)return 2;
    if(width<=760)return 3;
    if(width<=1100)return 4;
    return 5;
  }

  function galleryMasonryMarkup(items){
    const count=Math.min(galleryMasonryColumnCount(),items.length);
    const columns=Array.from({length:count},()=>[]);
    items.forEach((item,index)=>columns[index%count].push({item,index}));
    const eagerCount=count*3;
    return '<div class="gallery-masonry gallery-latest-grid" data-gallery-masonry data-gallery-columns="'+count+'">'+
      columns.map((column,index)=>'<div class="gallery-masonry-column" data-gallery-column="'+index+'">'+column.map(entry=>galleryCard(entry.item,entry.index,eagerCount)).join('')+'</div>').join('')+
      '</div>';
  }

  let galleryMasonryResizeBound=false;
  let galleryMasonryLastColumnCount=0;
  function bindGalleryMasonryResize(){
    if(galleryMasonryResizeBound||!window.addEventListener)return;
    galleryMasonryResizeBound=true;
    galleryMasonryLastColumnCount=galleryMasonryColumnCount();
    window.addEventListener('resize',()=>{
      const nextCount=galleryMasonryColumnCount();
      if(nextCount===galleryMasonryLastColumnCount)return;
      galleryMasonryLastColumnCount=nextCount;
      if(!document.querySelector('[data-gallery-masonry]'))return;
      if(window.requestAnimationFrame){
        window.requestAnimationFrame(()=>{
          if(document.querySelector('[data-gallery-masonry]'))render();
        });
      }else render();
    },{passive:true});
  }

  function gallerySkeletonMarkup(){
    const columns=Array.from({length:5},(_,column)=>'<div class="gallery-masonry-column" aria-hidden="true">'+
      Array.from({length:3},(_,row)=>'<div class="gallery-skeleton-card gallery-skeleton-card-'+((column+row)%4)+'"></div>').join('')+
      '</div>').join('');
    return '<div class="gallery-masonry gallery-latest-grid gallery-loading-skeleton" aria-busy="true" aria-label="'+t('Loading Gallery images','جارٍ تحميل صور المعرض')+'">'+columns+'</div>';
  }

  window.gallery=function(){
    if(state.galleryLoaded!==true)ensureGalleryLoaded();
    const loading=state.galleryLoaded!==true&&!!authUser&&!!sb;
    const loadFailed=state.galleryLoadError===true;
    const category=state.galleryCategory==='art'?'art':'photograph';
    const items=galleryVisibleItems(category);
    const tabs=categories.map(item=>'<button type="button" role="tab" aria-selected="'+(category===item.id?'true':'false')+'" tabindex="'+(category===item.id?'0':'-1')+'" class="gallery-category-tab '+(category===item.id?'active':'')+'" data-gallery-category="'+item.id+'"><b>'+t(item.en,item.ar)+'</b><span>'+t(item.desc,item.id==='art'?'رسومات ولوحات وأعمال إبداعية.':'صور فوتوغرافية وأماكن ولحظات.')+'</span></button>').join('');
    const controls='<div class="gallery-filter-controls">'+
      '<label class="gallery-control"><span>'+t('Filter','تصفية')+'</span><select data-gallery-uploader-filter aria-label="'+t('Filter gallery images','تصفية صور المعرض')+'">'+
        '<option value="everyone" '+(state.galleryUploaderFilter==='everyone'?'selected':'')+'>'+t('Everyone','الجميع')+'</option>'+
        '<option value="mine" '+(state.galleryUploaderFilter==='mine'?'selected':'')+'>'+t('My uploads','صوري')+'</option>'+
      '</select></label>'+
      '<label class="gallery-control"><span>'+t('Sort by','ترتيب حسب')+'</span><select data-gallery-sort aria-label="'+t('Sort gallery images','ترتيب صور المعرض')+'">'+
        '<option value="latest" '+(state.gallerySortOrder==='latest'?'selected':'')+'>'+t('Latest upload','أحدث رفع')+'</option>'+
        '<option value="oldest" '+(state.gallerySortOrder==='oldest'?'selected':'')+'>'+t('Oldest upload','أقدم رفع')+'</option>'+
      '</select></label></div>';
    return pageTitle('Gallery','A visual collection shared by the NEIS community.',
      '<button class="primary" data-action="new-gallery">＋ '+t('Upload images','رفع الصور')+'</button>')+
      '<div class="gallery-category-switch" role="tablist" aria-label="Gallery category">'+tabs+'</div>'+
      '<div class="gallery-toolbar">'+controls+'<span class="gallery-count">'+
      (loading?t('Loading…','جارٍ التحميل…'):items.length+' '+t('images','صور'))+'</span></div>'+
      (loading?gallerySkeletonMarkup():(loadFailed?
      '<div class="gallery-empty gallery-load-error"><div class="gallery-empty-icon">↻</div><b>'+t('Gallery could not be loaded','تعذر تحميل المعرض')+'</b><span>'+t('Check your connection and try again.','تحقق من الاتصال وحاول مرة أخرى.')+'</span><button type="button" class="primary" data-gallery-retry>'+t('Retry','إعادة المحاولة')+'</button></div>':
      (items.length?galleryMasonryMarkup(items):
      '<div class="gallery-empty"><div class="gallery-empty-icon">＋</div><b>'+t('No images found','لا توجد صور')+'</b><span>'+t('Try another filter or upload the first image.','جرّب فلترًا آخر أو ارفع أول صورة.')+'</span><button class="primary" data-action="new-gallery">'+t('Upload images','رفع الصور')+'</button></div>')));
  };

  function openGalleryImage(id){
    const activeCategory=state.galleryCategory==='art'?'art':'photograph';
    const visible=galleryVisibleItems(activeCategory);
    let index=visible.findIndex(item=>String(item.id)===String(id));
    if(index<0)return;

    if(closeGalleryLightbox){closeGalleryLightbox();closeGalleryLightbox=null}
    let touchStartX=0,touchStartY=0,touchTracking=false;
    const previousFocus=document.activeElement;
    const layer=document.createElement('div');
    layer.className='image-lightbox post-gallery-lightbox gallery-post-lightbox';
    layer.setAttribute('role','dialog');
    layer.setAttribute('aria-modal','true');
    layer.setAttribute('aria-label',t('Gallery image viewer','عارض صور الجاليري'));
    layer.innerHTML=
      '<button type="button" class="image-lightbox-close" data-gallery-viewer-close aria-label="'+t('Close gallery','إغلاق المعرض')+'">×</button>'+
      '<button type="button" class="post-gallery-nav prev" data-gallery-prev aria-label="'+t('Previous image','الصورة السابقة')+'">‹</button>'+
      '<div class="post-gallery-stage"><img data-gallery-image src="" alt=""><div class="post-gallery-counter" data-gallery-counter></div></div>'+
      '<button type="button" class="post-gallery-nav next" data-gallery-next aria-label="'+t('Next image','الصورة التالية')+'">›</button>'+
      '<button type="button" class="gallery-lightbox-delete" data-delete-gallery-modal hidden>'+t('Delete image','حذف الصورة')+'</button>';
    document.body.appendChild(layer);
    document.body.classList.add('image-lightbox-open');

    const image=layer.querySelector('[data-gallery-image]');
    const counter=layer.querySelector('[data-gallery-counter]');
    const prev=layer.querySelector('[data-gallery-prev]');
    const next=layer.querySelector('[data-gallery-next]');
    const closeButton=layer.querySelector('[data-gallery-viewer-close]');
    const deleteButton=layer.querySelector('[data-delete-gallery-modal]');
    const preload=src=>{if(!src)return;const img=new Image();img.src=src};
    const renderImage=()=>{
      const item=visible[index];
      image.src=item.image_url;
      image.alt=(item.title||t('Gallery image','صورة من الجاليري'))+' — '+(index+1)+' / '+visible.length;
      counter.textContent=(index+1)+' / '+visible.length;
      prev.disabled=index===0;
      next.disabled=index===visible.length-1;
      prev.setAttribute('aria-disabled',String(index===0));
      next.setAttribute('aria-disabled',String(index===visible.length-1));
      deleteButton.hidden=!canDeleteGallery(item);
      deleteButton.dataset.deleteGalleryModal=String(item.id);
      preload(visible[index-1]?.image_url);
      preload(visible[index+1]?.image_url);
    };
    const go=step=>{
      const target=index+step;
      if(target<0||target>=visible.length)return;
      index=target;
      renderImage();
    };
    const close=()=>{
      if(!layer.isConnected)return;
      layer.remove();
      document.body.classList.remove('image-lightbox-open');
      document.removeEventListener('keydown',onKey);
      if(closeGalleryLightbox===close)closeGalleryLightbox=null;
      if(previousFocus?.focus)previousFocus.focus({preventScroll:true});
    };
    const onKey=event=>{
      if(event.key==='Escape'){event.preventDefault();close();return}
      if(event.key==='ArrowLeft'){event.preventDefault();go(-1);return}
      if(event.key==='ArrowRight'){event.preventDefault();go(1)}
    };
    prev.onclick=event=>{event.stopPropagation();go(-1)};
    next.onclick=event=>{event.stopPropagation();go(1)};
    closeButton.onclick=event=>{event.stopPropagation();close()};
    deleteButton.onclick=event=>{
      event.stopPropagation();
      deleteGalleryImage(deleteButton.dataset.deleteGalleryModal);
    };
    layer.addEventListener('click',event=>{if(event.target===layer)close()});
    layer.addEventListener('touchstart',event=>{
      const touch=event.changedTouches?.[0];
      if(!touch)return;
      touchStartX=touch.clientX;touchStartY=touch.clientY;touchTracking=true;
    },{passive:true});
    layer.addEventListener('touchend',event=>{
      if(!touchTracking)return;
      touchTracking=false;
      const touch=event.changedTouches?.[0];
      if(!touch)return;
      const dx=touch.clientX-touchStartX,dy=touch.clientY-touchStartY;
      if(Math.abs(dx)<48||Math.abs(dx)<=Math.abs(dy)*1.15)return;
      if(dx<0)go(1);else go(-1);
    },{passive:true});
    document.addEventListener('keydown',onKey);
    closeGalleryLightbox=close;
    renderImage();
    closeButton.focus({preventScroll:true});
  }

  function handleGalleryImageClick(event){
    const target=event.target;
    const button=target?.closest?.('[data-gallery-open]');
    if(!button||target?.closest?.('.gallery-pin-tools'))return;
    const id=String(button.dataset?.galleryOpen||'').trim();
    if(!id)return;
    event.preventDefault();
    event.stopPropagation?.();
    openGalleryImage(id);
  }
  if(!window.__neisGalleryImageClickEventsV1){
    window.__neisGalleryImageClickEventsV1=true;
    document.addEventListener('click',handleGalleryImageClick,true);
  }

  function newGallery(){
    if(!requireAccount())return;
    openModal('<div class="modal-head"><div><p class="kicker"><i></i>Gallery</p><h2>'+t('Upload images','رفع الصور')+'</h2>'+
      '<p>'+t('Choose up to 20 images. No title, caption or tags required.','اختر حتى 20 صورة. لا تحتاج إلى كتابة عنوان أو وصف أو تصنيفات.')+'</p></div>'+
      '<button class="close" data-close aria-label="Close">×</button></div>'+
      '<form id="galleryBatchForm"><label class="gallery-category-select-label" for="galleryUploadCategory">'+t('Add images to','أضف الصور إلى')+'</label><select id="galleryUploadCategory" class="gallery-category-select">'+categories.map(item=>'<option value="'+item.id+'" '+(item.id===state.galleryCategory?'selected':'')+'>'+t(item.en,item.ar)+'</option>').join('')+'</select><label class="gallery-dropzone" for="galleryBatchFiles">'+
      '<span class="gallery-dropzone-icon">＋</span><b>'+t('Choose images','اختر الصور')+'</b>'+
      '<small>'+t('JPG, PNG, WebP or other image formats · up to 8 MB each','صور JPG وPNG وWebP وغيرها · حتى 8 ميجابايت للصورة')+'</small></label>'+
      '<input id="galleryBatchFiles" class="gallery-file-input" type="file" accept="image/*" multiple>'+
      '<p class="post-image-edit-hint">'+t('Tap any selected image to crop it before uploading. Each image can be cropped separately.','اضغط على أي صورة مختارة لقصّها قبل الرفع. يمكنك قص كل صورة بشكل منفصل.')+'</p>'+
      '<div id="galleryBatchPreview" class="gallery-batch-preview post-upload-preview-grid"></div>'+
      '<div class="modal-actions"><button type="button" class="secondary" data-close>'+t('Cancel','إلغاء')+'</button>'+
      '<button type="submit" class="primary" id="galleryBatchSubmit" disabled>'+t('Upload images','رفع الصور')+'</button></div></form>');
    const input=document.getElementById('galleryBatchFiles');
    const preview=document.getElementById('galleryBatchPreview');
    const submit=document.getElementById('galleryBatchSubmit');
    let chosen=[],previewUrls=[];
    const releasePreviewUrls=()=>{
      previewUrls.forEach(url=>{try{URL.revokeObjectURL(url)}catch(_){}});
      previewUrls=[];
    };
    const updateSubmit=()=>{
      submit.disabled=!chosen.length||chosen.some(item=>
        !item.file?.type?.startsWith('image/')||!item.file.size||item.file.size>MAX_BYTES
      );
    };
    const renderChosen=()=>{
      releasePreviewUrls();
      preview.innerHTML=chosen.map((item,index)=>{
        const file=item.file;
        const valid=file?.type?.startsWith('image/')&&file.size>0&&file.size<=MAX_BYTES;
        const previewUrl=URL.createObjectURL(file);
        previewUrls.push(previewUrl);
        if(!valid){
          const reason=file.size>MAX_BYTES?t('Over 8 MB','أكبر من 8 ميجابايت'):t('Invalid image','صورة غير صالحة');
          return '<div class="gallery-batch-item invalid"><img src="'+previewUrl+'" alt=""><span>'+reason+'</span></div>';
        }
        return '<button type="button" class="post-upload-preview-item post-upload-editable gallery-batch-editable" data-gallery-crop="'+index+'" aria-label="'+t('Crop image','قص الصورة')+' '+(index+1)+'">'+
          '<img src="'+previewUrl+'" alt=""><span>'+(index+1)+'</span><em>'+t('Crop','قص')+'</em></button>';
      }).join('');
      preview.querySelectorAll('[data-gallery-crop]').forEach(button=>{
        button.onclick=async()=>{
          const index=Number(button.dataset.galleryCrop),item=chosen[index];
          if(!item||!window.NEISImageEditor?.editFile){
            toast(t('The image editor is still loading. Please try again.','محرر الصور ما زال قيد التحميل. حاول مرة أخرى.'));
            return;
          }
          button.disabled=true;
          let result=null;
          try{
            result=await window.NEISImageEditor.editFile(item.file,'natural',item.cropState||null);
          }catch(error){
            console.error('[NEIS gallery crop]',error);
          }
          if(result?.file){
            if(result.file.size>MAX_BYTES){
              toast(t('The cropped image is still over 8 MB. Try a smaller crop.','الصورة بعد القص ما زالت أكبر من 8 ميجابايت. جرّب قصًّا أصغر.'));
            }else{
              item.file=result.file;
              item.cropState=result.state||null;
            }
          }
          renderChosen();
          updateSubmit();
        };
      });
      updateSubmit();
    };
    input.onchange=()=>{
      releasePreviewUrls();
      const files=Array.from(input.files||[]);
      chosen=files.slice(0,MAX_FILES).map(file=>({file,cropState:null}));
      input.value='';
      if(files.length>MAX_FILES)toast(t('You can upload up to 20 images at once.','يمكنك رفع 20 صورة كحد أقصى في المرة الواحدة.'));
      renderChosen();
    };
    document.querySelectorAll('#galleryBatchForm [data-close]').forEach(button=>{
      button.addEventListener('click',releasePreviewUrls,{once:true});
    });
    document.getElementById('galleryBatchForm').onsubmit=async event=>{
      event.preventDefault();
      if(!chosen.length||submit.disabled)return;
      submit.disabled=true;
      input.disabled=true;
      preview.querySelectorAll('[data-gallery-crop]').forEach(button=>{button.disabled=true});
      const selectedCategory=document.getElementById('galleryUploadCategory').value==='art'?'art':'photograph';
      state.galleryCategory=selectedCategory;
      let uploaded=0,failed=0;
      const uploadedImages=[];
      for(const item of chosen){
        const image_url=await uploadMedia(item.file,'gallery');
        if(!image_url){failed++;continue}
        uploadedImages.push(image_url);
      }
      if(uploadedImages.length){
        const uploadBatchId=window.crypto.randomUUID();
        const uploadBatchSize=uploadedImages.length;
        const rows=uploadedImages.map(image_url=>({
          author_id:authUser.id,image_url,category:selectedCategory,caption_en:'',caption_ar:'',tags:[],
          approved:state.isAdmin,upload_batch_id:uploadBatchId,upload_batch_size:uploadBatchSize
        }));
        const {error}=await sb.from('gallery_items').insert(rows);
        if(error){
          console.error('[NEIS gallery batch insert]',error);
          failed+=rows.length;
        }else uploaded=rows.length;
      }
      releasePreviewUrls();
      closeModal();
      if(window.NEISSecondaryData)await window.NEISSecondaryData.loadGallery({force:true,useCache:false});
      nav('gallery');
      toast(failed
        ?t(uploaded+' image(s) uploaded; '+failed+' failed.','تم رفع '+uploaded+' صورة؛ فشل رفع '+failed+'.')
        :t(uploaded+' image(s) added to the gallery.','تمت إضافة '+uploaded+' صورة إلى المعرض.'));
    };
  }

  function galleryStoragePath(imageUrl){
    try{
      const url=new URL(String(imageUrl||''));
      const marker='/storage/v1/object/public/community-media/';
      const index=url.pathname.indexOf(marker);
      if(index<0)return '';
      const encoded=url.pathname.slice(index+marker.length);
      if(!encoded)return '';
      return encoded.split('/').map(segment=>decodeURIComponent(segment)).join('/');
    }catch(_){return ''}
  }

  async function deleteGalleryImage(id){
    const item=(state.gallery||[]).find(row=>String(row.id)===String(id));
    if(!item||!canDeleteGallery(item)||!sb)return;
    const confirmed=window.confirm(t(
      'Delete this image permanently from the Gallery? This cannot be undone.',
      'هل تريد حذف هذه الصورة نهائيًا من المعرض؟ لا يمكن التراجع عن هذا الإجراء.'
    ));
    if(!confirmed)return;

    const safeId=String(id).replace(/[^0-9]/g,'');
    const buttons=Array.from(document.querySelectorAll('[data-delete-gallery="'+safeId+'"],[data-delete-gallery-modal="'+safeId+'"]'));
    buttons.forEach(button=>{button.disabled=true;button.textContent=t('Deleting…','جارٍ الحذف…')});

    try{
      const galleryId=Number(item.id);
      if(!Number.isSafeInteger(galleryId)||galleryId<=0){
        throw new Error(t('Invalid gallery image ID.','معرّف الصورة غير صالح.'));
      }
      const {data,error}=await sb.rpc('delete_gallery_item',{
        p_gallery_id:galleryId
      });
      if(error)throw error;
      if(data!==true)throw new Error(t('The image was not found or was already deleted.','لم يتم العثور على الصورة أو أنها حُذفت بالفعل.'));

      state.gallery=(state.gallery||[]).filter(row=>String(row.id)!==String(id));
      window.NEISSecondaryData?.invalidate?.('gallery');
      if(closeGalleryLightbox){closeGalleryLightbox();closeGalleryLightbox=null}
      closeModal();

      const path=galleryStoragePath(item.image_url);
      let cleanupError=null;
      if(path){
        const {error:storageError}=await sb.storage.from('community-media').remove([path]);
        if(storageError)cleanupError=storageError;
      }else{
        cleanupError=new Error('Storage URL was not a recognized community-media public URL');
      }

      try{
        if(window.NEISSecondaryData)await window.NEISSecondaryData.loadGallery({force:true,useCache:false});
      }catch(loadError){
        console.warn('[NEIS gallery] refresh after delete failed',loadError);
      }
      render();
      if(cleanupError){
        console.warn('[NEIS gallery] database row removed but Storage cleanup failed',cleanupError);
        toast(t('Image removed from the Gallery. Storage cleanup needs attention.','تم حذف الصورة من المعرض، لكن تنظيف ملف التخزين يحتاج إلى مراجعة.'));
      }else{
        toast(t('Image deleted from the Gallery.','تم حذف الصورة من المعرض.'));
      }
    }catch(error){
      console.error('[NEIS gallery delete]',error);
      buttons.forEach(button=>{button.disabled=false;button.textContent=t('Delete','حذف')});
      toast(t('Could not delete this image: ','تعذر حذف الصورة: ')+String(error?.message||error).slice(0,170));
    }
  }

  function bindGalleryImageLoading(){
    document.querySelectorAll('[data-gallery-image]').forEach(img=>{
      if(img.dataset.galleryImageBound==='1')return;
      img.dataset.galleryImageBound='1';
      const card=img.closest('.gallery-pin');
      const fallback=img.parentElement?.querySelector('[data-gallery-image-fallback]');
      const showLoaded=()=>{
        img.hidden=false;
        if(fallback)fallback.hidden=true;
        card?.classList.remove('gallery-image-unavailable');
        card?.classList.add('gallery-image-loaded');
      };
      const showFallback=()=>{
        img.hidden=true;
        if(fallback)fallback.hidden=false;
        card?.classList.add('gallery-image-unavailable');
      };
      const retry=()=>{
        const attempts=Number(img.dataset.galleryRetryCount||'0');
        if(attempts>=2){showFallback();return}
        img.dataset.galleryRetryCount=String(attempts+1);
        const original=img.dataset.galleryOriginalSrc||img.currentSrc||img.src;
        try{
          const retryUrl=new URL(original,window.location.href);
          retryUrl.searchParams.set('neis_image_retry',String(Date.now())+'-'+attempts);
          window.setTimeout(()=>{img.src=retryUrl.toString()},250*(attempts+1));
        }catch(_){showFallback()}
      };
      img.addEventListener('load',showLoaded);
      img.addEventListener('error',retry);
      if(img.complete){
        if(img.naturalWidth>0)showLoaded();
        else retry();
      }
    });
  }

  function navigateGalleryCategory(category){
    const next=category==='art'?'art':'photograph';
    state.galleryCategory=next;
    const navigation=window.NEISAppNavigation;
    if(navigation&&typeof navigation.navigate==='function'){
      navigation.navigate('gallery/'+next);
      return true;
    }
    if(typeof window.nav==='function'){
      window.nav('gallery');
      return true;
    }
    if(typeof window.render==='function'){
      window.render();
      return true;
    }
    return false;
  }
  function handleGalleryCategoryClick(event){
    const button=event.target?.closest?.('[data-gallery-category]');
    if(!button)return;
    event.preventDefault();
    navigateGalleryCategory(button.dataset.galleryCategory);
  }
  function handleGalleryCategoryKeydown(event){
    const button=event.target?.closest?.('[data-gallery-category]');
    if(!button||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    const tabs=[...document.querySelectorAll('[data-gallery-category]')];
    const index=tabs.indexOf(button);
    if(index<0||!tabs.length)return;
    event.preventDefault();
    const rtl=document.documentElement.dir==='rtl';
    let next=index;
    if(event.key==='Home')next=0;
    else if(event.key==='End')next=tabs.length-1;
    else{
      const forward=(event.key==='ArrowRight')!==rtl;
      next=(index+(forward?1:-1)+tabs.length)%tabs.length;
    }
    const target=tabs[next];
    navigateGalleryCategory(target?.dataset?.galleryCategory);
    const focusNext=()=>{
      const selector='[data-gallery-category="'+(target?.dataset?.galleryCategory==='art'?'art':'photograph')+'"]';
      document.querySelector(selector)?.focus?.({preventScroll:true});
    };
    if(typeof window.requestAnimationFrame==='function')window.requestAnimationFrame(focusNext);
    else focusNext();
  }
  if(!window.__neisGalleryCategoryEventsV2){
    window.__neisGalleryCategoryEventsV2=true;
    document.addEventListener('click',handleGalleryCategoryClick,true);
    document.addEventListener('keydown',handleGalleryCategoryKeydown,true);
  }

  function bindGalleryControls(root=document){
    const scope=root&&typeof root.querySelectorAll==='function'?root:document;
    scope.querySelectorAll('[data-action="new-gallery"]').forEach(button=>{button.onclick=newGallery;});
    scope.querySelectorAll('[data-gallery-category]').forEach(button=>{
      const active=(button.dataset.galleryCategory==='art'?'art':'photograph')===
        (state.galleryCategory==='art'?'art':'photograph');
      button.setAttribute('role','tab');
      button.setAttribute('aria-selected',String(active));
      button.setAttribute('tabindex',active?'0':'-1');
    });
    scope.querySelectorAll('[data-gallery-uploader-filter]').forEach(select=>{
      select.onchange=()=>{state.galleryUploaderFilter=select.value==='mine'?'mine':'everyone';render();};
    });
    scope.querySelectorAll('[data-gallery-sort]').forEach(select=>{
      select.onchange=()=>{state.gallerySortOrder=select.value==='oldest'?'oldest':'latest';render();};
    });
    scope.querySelectorAll('[data-gallery-retry]').forEach(button=>{
      button.onclick=()=>{
        state.galleryLoaded=false;
        state.galleryLoadError=false;
        galleryLoadPromise=null;
        ensureGalleryLoaded();
        render();
      };
    });
    scope.querySelectorAll('[data-approve-gallery]').forEach(button=>{
      button.onclick=()=>window.moderateGallery?.(button.dataset.approveGallery,{approved:true});
    });
    scope.querySelectorAll('[data-delete-gallery]').forEach(button=>{
      button.onclick=()=>deleteGalleryImage(button.dataset.deleteGallery);
    });
    scope.querySelectorAll('[data-delete-gallery-modal]').forEach(button=>{
      button.onclick=()=>deleteGalleryImage(button.dataset.deleteGalleryModal);
    });
    bindGalleryImageLoading();
    bindGalleryMasonryResize();
  }

  /* Gallery uses the custom route renderer, which calls bindV6 rather than bindDynamic. */
  const previousBind=bindDynamic;
  bindDynamic=function(){
    const result=previousBind.apply(this,arguments);
    bindGalleryControls(document);
    return result;
  };
  window.newGallery=newGallery;
  window.NEISGalleryPinterest={
    version:'1.9.1',
    openImage:openGalleryImage,
    deleteImage:deleteGalleryImage,
    navigateCategory:navigateGalleryCategory,
    bindControls:bindGalleryControls
  };
  bindGalleryControls(document);
})();