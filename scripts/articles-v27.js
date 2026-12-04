/* NEIS Circle v27 — resilient article autosave and database-backed article comments. */
(function(){
  'use strict';
  const VERSION='v27';
  const tr=(en,ar)=>state.lang==='ar'?ar:en;
  const same=(a,b)=>String(a)===String(b);
  const uid=()=>authUser?.id||'';
  const DRAFT_PREFIX=`neis:article-autosave:${VERSION}:`;
  let autosaveContext=null;
  let articleCommentChannel=null;
  let commentRequest=0;
  let engagementRequest=0;
  let deepLinkOpened='';
  let pendingArticleCommentTarget='';
  let pendingArticleCommentAttempts=0;
  let articleDeepLinkTimer=null;

  function contentDirection(...values){
    const text=values.join(' ').replace(/<[^>]*>/g,' '),arabic=(text.match(/[\u0600-\u06ff]/g)||[]).length,latin=(text.match(/[A-Za-z]/g)||[]).length;
    return arabic>latin?'rtl':'ltr';
  }

  const originalCloseModal=closeModal;
  closeModal=function(){
    if(autosaveContext&&!autosaveContext.cleared)persistArticleAutosave(true);
    stopArticleAutosave();
    stopArticleCommentRealtime();
    originalCloseModal();
  };

  function indexKey(){return `${DRAFT_PREFIX}${uid()}:index`}
  function articleDraftKey(articleId){return `${DRAFT_PREFIX}${uid()}:article:${articleId}`}
  function newDraftKey(instance){return `${DRAFT_PREFIX}${uid()}:new:${instance}`}
  function parseJson(value,fallback=null){try{return JSON.parse(value)??fallback}catch{return fallback}}
  function draftIndex(){return parseJson(localStorage.getItem(indexKey()),[]).filter(Boolean)}
  function saveDraftIndex(items){localStorage.setItem(indexKey(),JSON.stringify([...new Set(items)].slice(-20)))}
  function removeDraftKey(key){
    if(!key)return;
    localStorage.removeItem(key);
    saveDraftIndex(draftIndex().filter(item=>item!==key));
  }
  function clearCurrentDraft(){
    if(!autosaveContext)return;
    autosaveContext.cleared=true;
    removeDraftKey(autosaveContext.key);
    if(!autosaveContext.articleId)sessionStorage.removeItem(`${DRAFT_PREFIX}${uid()}:current-new`);
  }
  function newestNewDraft(){
    const candidates=draftIndex().map(key=>({key,value:parseJson(localStorage.getItem(key))})).filter(item=>item.value&&!item.value.article_id);
    candidates.sort((a,b)=>new Date(b.value.saved_at||0)-new Date(a.value.saved_at||0));
    return candidates[0]||null;
  }
  function prepareDraftContext(article){
    const articleId=article?.id?String(article.id):'';
    let key,instance,stored=null;
    if(articleId){key=articleDraftKey(articleId);stored=parseJson(localStorage.getItem(key));instance=`article-${articleId}`}
    else{
      const sessionKey=`${DRAFT_PREFIX}${uid()}:current-new`,remembered=sessionStorage.getItem(sessionKey),recent=newestNewDraft();
      key=remembered&&localStorage.getItem(remembered)?remembered:recent?.key;
      if(!key){instance=crypto.randomUUID();key=newDraftKey(instance);saveDraftIndex([...draftIndex(),key])}
      else instance=key.split(':').pop();
      sessionStorage.setItem(sessionKey,key);stored=parseJson(localStorage.getItem(key));
    }
    if(stored&&stored.user_id!==uid()){stored=null;removeDraftKey(key)}
    if(stored&&articleId&&String(stored.article_id)!==articleId){stored=null;removeDraftKey(key)}
    if(stored&&article?.updated_at&&new Date(stored.saved_at)<=new Date(article.updated_at)&&!stored.dirty){stored=null;removeDraftKey(key)}
    autosaveContext={key,instance,articleId,stored,timer:null,interval:null,dirty:false,saveFailed:false,lastSavedAt:stored?.saved_at||null,awaitingRestore:!!stored,restoredCoverFile:null,cleared:false,writeToken:0,lastFileSig:''};
  }
  function draftHasContent(data){return !![data.title_en,data.title_ar,data.excerpt_en,data.excerpt_ar,data.content_en,data.content_ar,(data.tags||[]).join('')].some(value=>String(value||'').replace(/<[^>]+>/g,'').trim())||!!data.cover_url||!!data.cover_data_url}
  function collectArticleDraft(){
    if(!autosaveContext||!$('#articleId'))return null;
    return {
      version:VERSION,user_id:uid(),instance_id:autosaveContext.instance,article_id:$('#articleId').value||null,
      title_en:$('#articleTitleEn').value,title_ar:$('#articleTitleAr').value,
      excerpt_en:$('#articleExcerptEn').value,excerpt_ar:$('#articleExcerptAr').value,
      content_en:$('#articleEditorEn').innerHTML,content_ar:$('#articleEditorAr').innerHTML,
      category:$('#articleCategory')?.value||'General',tags:($('#articleTags')?.value||'').split(',').map(x=>x.trim()).filter(Boolean).slice(0,12),
      cover_url:$('#articleCoverPreview')?.dataset.persistedUrl||'',cover_name:$('#articleCover')?.files?.[0]?.name||autosaveContext.stored?.cover_name||'',
      cover_type:$('#articleCover')?.files?.[0]?.type||autosaveContext.stored?.cover_type||'',
      cover_data_url:autosaveContext.stored?.cover_data_url||'',saved_at:new Date().toISOString(),dirty:true
    };
  }
  function readSmallImage(file){return new Promise(resolve=>{if(!file||file.size>750*1024){resolve('');return}const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||''));reader.onerror=()=>resolve('');reader.readAsDataURL(file)})}
  function setAutosaveStatus(mode,label,time=''){
    const status=$('#articleAutosaveStatus');if(!status)return;
    status.className=`article-autosave-status ${mode?`is-${mode}`:''}`;
    status.innerHTML=`<i></i><span>${esc(label)}</span>${time?`<time class="article-autosave-time">${esc(time)}</time>`:''}`;
  }
  function savedTime(value){return new Intl.DateTimeFormat(state.lang==='ar'?'ar-EG':'en-GB',{hour:'2-digit',minute:'2-digit'}).format(new Date(value))}
  async function persistArticleAutosave(immediate=false){
    const context=autosaveContext;if(!context||context.cleared||context.awaitingRestore)return;
    const currentFile=$('#articleCover')?.files?.[0]||context.restoredCoverFile,fileSig=currentFile?`${currentFile.name}:${currentFile.size}:${currentFile.lastModified}`:'';
    if(!immediate&&!context.dirty&&fileSig===context.lastFileSig)return;
    clearTimeout(context.timer);context.timer=null;
    const data=collectArticleDraft();if(!data)return;
    if(!draftHasContent(data)){removeDraftKey(context.key);context.dirty=false;setAutosaveStatus('',tr('Nothing to save yet','لا يوجد محتوى للحفظ بعد'));return}
    const token=++context.writeToken;
    if(!immediate)setAutosaveStatus('saving',tr('Saving…','جارٍ الحفظ…'));
    const file=currentFile;
    if(file)data.cover_data_url=await readSmallImage(file);
    if((autosaveContext!==context&&!immediate)||token!==context.writeToken)return;
    try{
      localStorage.setItem(context.key,JSON.stringify(data));
      saveDraftIndex([...draftIndex(),context.key]);
    }catch(error){
      try{data.cover_data_url='';localStorage.setItem(context.key,JSON.stringify(data));saveDraftIndex([...draftIndex(),context.key])}
      catch(secondError){context.saveFailed=true;setAutosaveStatus('error',tr('Local saving failed','تعذر الحفظ المحلي'));return}
    }
    context.stored=data;context.lastSavedAt=data.saved_at;context.lastFileSig=fileSig;context.dirty=false;context.saveFailed=false;
    setAutosaveStatus('saved',tr('Saved locally','تم الحفظ محليًا'),savedTime(data.saved_at));
  }
  function scheduleArticleAutosave(){
    const context=autosaveContext;if(!context||context.awaitingRestore||context.cleared)return;
    context.dirty=true;clearTimeout(context.timer);setAutosaveStatus('saving',tr('Saving…','جارٍ الحفظ…'));
    context.timer=setTimeout(()=>persistArticleAutosave(),850);
  }
  function stopArticleAutosave(){
    if(!autosaveContext)return;
    clearTimeout(autosaveContext.timer);clearInterval(autosaveContext.interval);autosaveContext.timer=null;autosaveContext.interval=null;autosaveContext=null;
  }
  function dataUrlFile(dataUrl,name,type){
    try{const parts=dataUrl.split(','),mime=type||parts[0].match(/data:([^;]+)/)?.[1]||'image/jpeg',bytes=atob(parts[1]),buffer=new Uint8Array(bytes.length);for(let i=0;i<bytes.length;i++)buffer[i]=bytes.charCodeAt(i);return new File([buffer],name||'recovered-cover.jpg',{type:mime})}catch{return null}
  }
  function applyRecoveredDraft(data){
    $('#articleTitleEn').value=data.title_en||'';$('#articleTitleAr').value=data.title_ar||'';
    $('#articleExcerptEn').value=data.excerpt_en||'';$('#articleExcerptAr').value=data.excerpt_ar||'';
    $('#articleEditorEn').innerHTML=safeRich(data.content_en||'');$('#articleEditorAr').innerHTML=safeRich(data.content_ar||'');
    if($('#articleCategory'))$('#articleCategory').value=data.category||'General';if($('#articleTags'))$('#articleTags').value=(data.tags||[]).join(', ');
    if(data.cover_data_url){const preview=$('#articleCoverPreview');preview.src=data.cover_data_url;preview.classList.remove('hidden');autosaveContext.restoredCoverFile=dataUrlFile(data.cover_data_url,data.cover_name,data.cover_type)}
    else if(data.cover_url){const preview=$('#articleCoverPreview');preview.src=data.cover_url;preview.dataset.persistedUrl=data.cover_url;preview.classList.remove('hidden')}
  }
  function resolveRestore(restore){
    if(!autosaveContext)return;
    if(restore)applyRecoveredDraft(autosaveContext.stored);
    else{removeDraftKey(autosaveContext.key);autosaveContext.stored=null}
    autosaveContext.awaitingRestore=false;autosaveContext.dirty=!!restore;
    $('#articleRestorePrompt')?.remove();
    setAutosaveStatus(restore?'saved':'',restore?tr('Draft restored — autosave is active','تم استرجاع المسودة — الحفظ التلقائي يعمل'):tr('Autosave is active','الحفظ التلقائي يعمل'),restore&&autosaveContext.lastSavedAt?savedTime(autosaveContext.lastSavedAt):'');
    if(restore)scheduleArticleAutosave();
  }

  openArticleEditor=function(article=null){
    if(!requireAccount())return;
    stopArticleCommentRealtime();
    const editing=!!article,canEdit=!article||same(article.author_id,uid())||state.isAdmin;
    if(!canEdit){toast(tr('You cannot edit this article.','لا يمكنك تعديل هذا المقال.'));return}
    prepareDraftContext(article);
    const restore=autosaveContext.stored;
    openModal(`<div class="modal-head"><div><p class="kicker"><i></i>${tr('Student journal','مجلة الطلاب')}</p><h2>${editing?tr('Edit article','تعديل المقال'):tr('Write a complete article','اكتب مقالًا كاملًا')}</h2><p>${tr('Your work is saved locally while you type.','يُحفظ عملك محليًا أثناء الكتابة.')}</p></div><button class="close" data-close>×</button></div>
      ${restore?`<section id="articleRestorePrompt" class="article-restore"><div><b>${tr('A recoverable draft was found','تم العثور على مسودة قابلة للاسترجاع')}</b><p>${tr('Last saved locally','آخر حفظ محلي')}: ${esc(new Intl.DateTimeFormat(state.lang==='ar'?'ar-EG':'en-GB',{dateStyle:'medium',timeStyle:'short'}).format(new Date(restore.saved_at)))}</p></div><div class="article-restore-actions"><button class="primary" type="button" data-restore-article>${tr('Restore Draft','استرجاع المسودة')}</button><button class="secondary danger" type="button" data-discard-article>${tr('Discard Draft','حذف المسودة')}</button></div></section>`:''}
      <div class="article-autosave-bar"><div id="articleAutosaveStatus" class="article-autosave-status"><i></i><span>${restore?tr('Recovery available','توجد مسودة للاسترجاع'):tr('Autosave is active','الحفظ التلقائي يعمل')}</span></div></div>
      <input type="hidden" id="articleId" value="${esc(article?.id||'')}">
      <div class="row"><label class="field">${tr('English title','العنوان الإنجليزي')}<input id="articleTitleEn" maxlength="180" value="${esc(article?.title_en||'')}" placeholder="Clear, valuable title"></label><label class="field">العنوان العربي<input id="articleTitleAr" maxlength="180" dir="rtl" value="${esc(article?.title_ar||'')}" placeholder="عنوان واضح ومفيد"></label></div>
      <div class="row"><label class="field">${tr('English excerpt','الملخص الإنجليزي')}<textarea id="articleExcerptEn" rows="3">${esc(article?.excerpt_en||'')}</textarea></label><label class="field">الملخص العربي<textarea id="articleExcerptAr" dir="rtl" rows="3">${esc(article?.excerpt_ar||'')}</textarea></label></div>
      <div class="article-editor-meta"><label class="field">${tr('Category','التصنيف')}<select id="articleCategory">${['General','Education','Science','Technology','Student Life','Opinion','Guide'].map(value=>`<option ${value===(article?.category||'General')?'selected':''}>${value}</option>`).join('')}</select></label><label class="field">${tr('Tags','الوسوم')}<input id="articleTags" value="${esc((article?.tags||[]).join(', '))}" placeholder="Physics, Study tips, Grade 11"></label></div>
      <label class="field">${tr('Cover image','صورة الغلاف')}<input id="articleCover" type="file" accept="image/*"></label>
      ${article?.cover_url?`<img id="articleCoverPreview" class="upload-preview" data-persisted-url="${esc(article.cover_url)}" src="${esc(article.cover_url)}" alt="">`:`<img id="articleCoverPreview" class="upload-preview hidden" alt="">`}
      <div class="editor-tabs"><button class="active" data-editor-tab="en">English editor</button><button data-editor-tab="ar">المحرر العربي</button></div>
      <div class="editor-pane active" data-editor-pane="en"><div class="editor-shell">${editorToolbar('articleEditorEn')}<div id="articleEditorEn" class="rich-editor" contenteditable="true" data-placeholder="Write your English article…">${safeRich(article?.content_en||'')}</div></div></div>
      <div class="editor-pane" data-editor-pane="ar"><div class="editor-shell" dir="rtl">${editorToolbar('articleEditorAr')}<div id="articleEditorAr" class="rich-editor" contenteditable="true" data-placeholder="اكتب المقال العربي…">${safeRich(article?.content_ar||'')}</div></div></div>
      <section id="articlePreview" class="module-card hidden" style="margin-top:16px"></section>
      <div class="modal-actions"><button class="secondary" type="button" data-article-preview>${tr('Preview','معاينة')}</button><button class="secondary" type="button" data-save-article="draft">${tr('Save draft','حفظ كمسودة')}</button><button class="primary" type="button" data-save-article="published">${tr('Publish article','نشر المقال')}</button></div>`,true);
    bindArticleEditor();
    const editor=$('#modalRoot .modal');editor?.classList.add('article-editor-modal');
    editor?.querySelectorAll('input:not([type=file]),textarea,select,[contenteditable=true]').forEach(element=>{element.addEventListener('input',scheduleArticleAutosave);element.addEventListener('change',scheduleArticleAutosave)});
    autosaveContext.interval=setInterval(()=>persistArticleAutosave(),5000);
    $('[data-restore-article]')?.addEventListener('click',()=>resolveRestore(true));$('[data-discard-article]')?.addEventListener('click',()=>resolveRestore(false));
    if(!restore)setAutosaveStatus('',tr('Autosave is active','الحفظ التلقائي يعمل'));
  };

  saveArticle=async function(status){
    if(!sb||!authUser){toast(tr('Sign in first.','سجّل الدخول أولًا.'));return}
    const id=$('#articleId')?.value||'',titleEn=$('#articleTitleEn').value.trim(),titleAr=$('#articleTitleAr').value.trim();
    if(!titleEn&&!titleAr){toast(tr('Add at least one title.','أضف عنوانًا واحدًا على الأقل.'));return}
    const button=$(`[data-save-article="${status}"]`);if(button?.disabled)return;if(button)button.disabled=true;
    const existing=state.articles.find(item=>same(item.id,id));let file=$('#articleCover')?.files?.[0]||autosaveContext?.restoredCoverFile||null;
    let coverUrl=existing?.cover_url||$('#articleCoverPreview')?.dataset.persistedUrl||'',uploadedPath='';
    if(file){
      // Both the older uploadRecord and newer uploadMedia enforce an 8 MiB limit.
      // Optimize before either storage path; never publish without the chosen cover.
      try{
        if(!window.NEISImageOptimizer)throw new Error(tr('Image optimizer is loading. Refresh and try again.','أداة ضغط الصور لم تُحمّل بعد. حدّث الصفحة وحاول مجددًا.'));
        const optimized=await window.NEISImageOptimizer.prepare(file);
        file=optimized.file;
        if(optimized.changed)toast(tr('Cover optimized from ','تم ضغط صورة الغلاف من ')+
          (optimized.before/1048576).toFixed(1)+' MB '+tr('to','إلى')+' '+
          (optimized.after/1048576).toFixed(1)+' MB');
      }catch(err){
        toast(err?.message||tr('Could not optimize this image.','تعذر ضغط هذه الصورة.'));
        if(button)button.disabled=false;
        return;
      }
      if(typeof uploadRecord==='function'){const media=await uploadRecord(file,'article-covers');if(!media){if(button)button.disabled=false;return}coverUrl=media.url;uploadedPath=media.path||''}
      else{coverUrl=await uploadMedia(file,'article-covers');if(!coverUrl){if(button)button.disabled=false;return}}
    }
    const payload={author_id:existing?.author_id||authUser.id,title_en:titleEn,title_ar:titleAr,excerpt_en:$('#articleExcerptEn').value.trim(),excerpt_ar:$('#articleExcerptAr').value.trim(),content_en:safeRich($('#articleEditorEn').innerHTML),content_ar:safeRich($('#articleEditorAr').innerHTML),category:$('#articleCategory')?.value||'General',tags:($('#articleTags')?.value||'').split(',').map(value=>value.trim()).filter(Boolean).slice(0,12),cover_url:coverUrl,status,published_at:status==='published'?(existing?.published_at||new Date().toISOString()):null,updated_at:new Date().toISOString()};
    const query=id?sb.from('articles').update(payload).eq('id',id).select('id').single():sb.from('articles').insert(payload).select('id').single();
    const {data,error}=await query;
    if(error){if(uploadedPath)await sb.storage.from('community-media').remove([uploadedPath]);toast(window.neisFriendlyError?.(error,'save this article')||error.message);if(button)button.disabled=false;return}
    clearCurrentDraft();stopArticleAutosave();originalCloseModal();if(window.NEISSecondaryData)await window.NEISSecondaryData.loadArticles({force:true,useCache:false});nav('articles');
    toast(status==='published'?tr('Article published.','تم نشر المقال.'):tr('Draft saved to your account.','تم حفظ المسودة في حسابك.'));
  };

  function stopArticleCommentRealtime(){engagementRequest++;if(articleCommentChannel&&sb)sb.removeChannel(articleCommentChannel);articleCommentChannel=null}
  function commentAvatar(profile){return avatar({name:profile?.full_name||tr('Student','طالب'),initials:(profile?.full_name||'ST').split(/\s+/).map(x=>x[0]).join('').slice(0,2).toUpperCase(),color:'#7056d8'})}
  function commentTime(value){return new Intl.DateTimeFormat(state.lang==='ar'?'ar-EG':'en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(value))}
  function renderArticleComment(item,isReply,likesByComment=new Map(),heartsByComment=new Map(),articleAuthorId=''){
    const own=same(item.author_id,uid()),canDelete=own||state.isAdmin,profile=item.profile||{},like=likesByComment.get(String(item.id))||{count:0,mine:false};
    const creatorCanHeart=same(articleAuthorId,uid())&&!same(item.author_id,uid()),hearted=heartsByComment.has(String(item.id));
    return `<article class="article-comment ${isReply?'is-reply':''}" data-article-comment="${esc(item.id)}">
      <div class="article-comment-head">
        ${commentAvatar(profile)}
        <div class="article-comment-identity">
          <b>${esc(profile.full_name||tr('NEIS Student','طالب NEIS'))}</b>
          <small>${profile.username?(window.NEISI18N?.usernameMarkup(profile.username)+' · '):''}${commentTime(item.created_at)}${item.updated_at&&new Date(item.updated_at)-new Date(item.created_at)>1000?` · ${tr('edited','معدّل')}`:''}</small>
        </div>
      </div>
      <p class="article-comment-body" dir="auto">${window.NEISI18N?.isolateMentions(item.body)??esc(item.body)}</p>
      <div class="article-comment-actions">
        <button class="${like.mine?'active':''}" data-article-comment-like="${esc(item.id)}" aria-pressed="${like.mine?'true':'false'}"><span class="like-heart">♡</span><span>${tr('Like','إعجاب')}</span><b>${like.count}</b></button>
        ${creatorCanHeart?`<button class="creator-heart-toggle ${hearted?'active':''}" data-article-creator-heart="${esc(item.id)}" aria-label="${tr('Creator heart','قلب الناشر')}">♥</button>`:hearted?`<span class="creator-heart" title="${tr('Hearted by creator','أعجب به الناشر')}">♥</span>`:''}
        <button data-article-reply="${esc(item.id)}">${tr('Reply','رد')}</button>
        ${profile.username?`<button class="article-mention-action native-mention-action" data-native-mention data-article-mention="${esc(item.id)}">@ ${tr('Mention','منشن')}</button>`:''}
        ${own?`<button data-article-edit="${esc(item.id)}">${tr('Edit','تعديل')}</button>`:''}
        ${state.isAdmin&&!own?`<button data-article-admin-edit="${esc(item.id)}">${tr('Edit','تعديل')}</button>`:''}
        ${canDelete?`<button class="danger" data-article-delete="${esc(item.id)}">${tr('Delete','حذف')}</button>`:''}
      </div>
    </article>`;
  }

  function buildArticleCommentThreads(comments,likesByComment,heartsByComment,articleAuthorId){
    const childrenByParent=new Map();
    comments.forEach(item=>{
      const key=item.parent_id?String(item.parent_id):'__root__';
      const list=childrenByParent.get(key)||[];
      list.push(item);
      childrenByParent.set(key,list);
    });
    const roots=childrenByParent.get('__root__')||[];
    const descendantsOf=root=>{
      const out=[];
      const walk=rows=>rows.forEach(row=>{out.push(row);walk(childrenByParent.get(String(row.id))||[])});
      walk(childrenByParent.get(String(root.id))||[]);
      return out;
    };
    return roots.map(root=>{
      const descendants=descendantsOf(root);
      return `<section class="article-comment-thread" data-article-thread="${esc(root.id)}">
        ${renderArticleComment(root,false,likesByComment,heartsByComment,articleAuthorId)}
        ${descendants.length?`<button type="button" class="article-replies-toggle" data-article-toggle-replies="${esc(root.id)}" aria-expanded="false"><span aria-hidden="true"></span><span class="article-replies-label">${tr('View replies','عرض الردود')} (${descendants.length})</span></button><div class="article-comment-replies hidden" data-article-replies="${esc(root.id)}">${descendants.map(child=>renderArticleComment(child,true,likesByComment,heartsByComment,articleAuthorId)).join('')}</div>`:''}
      </section>`;
    }).join('');
  }

  async function loadArticleComments(articleId){
    const root=$('#articleCommentsBody'),request=++commentRequest;if(!root)return;
    root.innerHTML='<div class="loading-card"></div>';
    const {data,error}=await sb.from('article_comments').select('id,article_id,parent_id,author_id,body,created_at,updated_at,profile:profiles!article_comments_author_id_fkey(id,full_name,username,avatar_url)').eq('article_id',articleId).order('created_at');
    if(request!==commentRequest||!$('#articleCommentsBody'))return;
    if(error){root.innerHTML=`<div class="article-comment-error">${esc(window.neisFriendlyError?.(error,'load article comments')||tr('Comments could not load.','تعذر تحميل التعليقات.'))}</div>`;return}
    const comments=data||[],article=state.articles.find(x=>same(x.id,articleId));
    const {data:commentLikes,error:likesError}=comments.length?await sb.from('article_comment_likes').select('comment_id,user_id').in('comment_id',comments.map(x=>x.id)):{data:[],error:null};
    if(likesError)console.warn('[NEIS article comment likes]',likesError);
    const likesByComment=new Map();(commentLikes||[]).forEach(x=>{const key=String(x.comment_id),row=likesByComment.get(key)||{count:0,mine:false};row.count++;if(same(x.user_id,uid()))row.mine=true;likesByComment.set(key,row)});
    const {data:creatorHearts}=comments.length?await sb.from('article_comment_creator_hearts').select('comment_id,creator_id').in('comment_id',comments.map(x=>x.id)):{data:[]};
    const heartsByComment=new Map((creatorHearts||[]).map(x=>[String(x.comment_id),x]));
    root.innerHTML=`<div class="article-comment-list">${comments.length?buildArticleCommentThreads(comments,likesByComment,heartsByComment,article?.author_id||''):`<div class="empty"><b>${tr('No comments yet','لا توجد تعليقات بعد')}</b><span>${tr('Start a thoughtful conversation about this article.','ابدأ نقاشًا مفيدًا حول هذا المقال.')}</span></div>`}</div>`;
    $('#articleCommentCount').textContent=String(comments.length);
    bindArticleCommentActions(articleId,comments);
    if(pendingArticleCommentTarget){
      const targetId=String(pendingArticleCommentTarget);
      const targetItem=comments.find(item=>same(item.id,targetId));
      if(targetItem){
        let rootItem=targetItem;
        const byId=new Map(comments.map(item=>[String(item.id),item]));
        while(rootItem?.parent_id&&byId.has(String(rootItem.parent_id)))rootItem=byId.get(String(rootItem.parent_id));
        if(rootItem&&!same(rootItem.id,targetItem.id)){
          const replies=root.querySelector(`[data-article-replies="${CSS.escape(String(rootItem.id))}"]`);
          const toggle=root.querySelector(`[data-article-toggle-replies="${CSS.escape(String(rootItem.id))}"]`);
          if(replies){replies.classList.remove('hidden');toggle?.setAttribute('aria-expanded','true')}
        }
        pendingArticleCommentTarget='';
        pendingArticleCommentAttempts=0;
        setTimeout(()=>{
          const target=root.querySelector(`[data-article-comment="${CSS.escape(targetId)}"]`);
          if(target){
            target.classList.add('notification-target-highlight');
            target.scrollIntoView({behavior:'smooth',block:'center'});
            setTimeout(()=>target.classList.remove('notification-target-highlight'),2600);
          }
        },120);
      }else if(pendingArticleCommentAttempts<12){
        pendingArticleCommentAttempts++;
        setTimeout(()=>{
          if(pendingArticleCommentTarget&&$('#articleCommentsBody'))loadArticleComments(articleId);
        },300);
      }else{
        pendingArticleCommentTarget='';
        pendingArticleCommentAttempts=0;
      }
    }
  }

  function bindArticleCommentActions(articleId,comments){
    const container=$('#articleComments');if(!container)return;

    const insertMention=(input,item)=>{
      const username=item?.profile?.username;if(!input||!username)return;
      const mention='@'+username,current=String(input.value||'');
      if(!current.includes(mention))input.value=current.trim()?current.replace(/\s*$/,' ') + mention + ' ':mention+' ';
      input.dispatchEvent(new Event('input',{bubbles:true}));
      input.focus();
      try{input.setSelectionRange(input.value.length,input.value.length)}catch(_){}
      input.scrollIntoView({block:'nearest',behavior:'smooth'});
    };

    container.querySelectorAll('[data-article-toggle-replies]').forEach(button=>button.onclick=()=>{
      const replies=container.querySelector(`[data-article-replies="${CSS.escape(button.dataset.articleToggleReplies)}"]`);if(!replies)return;
      const opening=replies.classList.contains('hidden'),count=replies.querySelectorAll('.article-comment').length,label=button.querySelector('.article-replies-label');
      replies.classList.toggle('hidden',!opening);
      button.setAttribute('aria-expanded',opening?'true':'false');
      if(label)label.textContent=`${opening?tr('Hide replies','إخفاء الردود'):tr('View replies','عرض الردود')} (${count})`;
    });

    container.querySelectorAll('[data-article-creator-heart]').forEach(button=>button.onclick=async()=>{if(button.disabled)return;button.disabled=true;const commentId=button.dataset.articleCreatorHeart,hearted=button.classList.contains('active');const {error}=hearted?await sb.from('article_comment_creator_hearts').delete().eq('comment_id',commentId):await sb.from('article_comment_creator_hearts').insert({comment_id:commentId,creator_id:uid()});if(error){toast(window.neisFriendlyError?.(error,'creator heart')||error);button.disabled=false;return}await loadArticleComments(articleId)});
    container.querySelectorAll('[data-article-comment-like]').forEach(button=>button.onclick=async()=>{if(button.disabled)return;button.disabled=true;const commentId=button.dataset.articleCommentLike,mine=button.getAttribute('aria-pressed')==='true';const {error}=mine?await sb.from('article_comment_likes').delete().match({comment_id:commentId,user_id:uid()}):await sb.from('article_comment_likes').insert({comment_id:commentId,user_id:uid()});if(error){toast(window.neisFriendlyError?.(error,mine?'unlike this comment':'like this comment')||error);button.disabled=false;return}await loadArticleComments(articleId)});

    container.querySelectorAll('[data-article-reply]').forEach(button=>button.onclick=()=>{
      const item=comments.find(row=>same(row.id,button.dataset.articleReply)),parent=$('#articleCommentParent'),notice=$('#articleCommentReplying'),noticeText=$('#articleCommentReplyingText'),input=$('#articleCommentInput');if(!item||!parent||!notice||!noticeText||!input)return;
      parent.value=item.id;notice.classList.remove('hidden');noticeText.textContent=`${tr('Replying to','الرد على')} ${item.profile?.full_name||tr('Student','طالب')}`;
      insertMention(input,item);
    });
    container.querySelectorAll('[data-article-mention]').forEach(button=>button.onclick=()=>{
      const item=comments.find(row=>same(row.id,button.dataset.articleMention));insertMention($('#articleCommentInput'),item);
    });
    $('[data-cancel-article-reply]')?.addEventListener('click',()=>{$('#articleCommentParent').value='';$('#articleCommentReplying').classList.add('hidden')});

    container.onclick=async event=>{
      const adminEditButton=event.target.closest('[data-article-admin-edit]');
      if(adminEditButton&&container.contains(adminEditButton)){
        event.preventDefault();event.stopPropagation();
        window.NEISAdminContentEditor?.open('article comment',adminEditButton.dataset.articleAdminEdit);return;
      }
      const editButton=event.target.closest('[data-article-edit]');
      if(editButton&&container.contains(editButton)){
        event.preventDefault();event.stopPropagation();
        const card=editButton.closest('.article-comment'),item=comments.find(row=>same(row.id,editButton.dataset.articleEdit));
        if(!card||!item||card.querySelector('.article-comment-edit'))return;
        const bodyEl=card.querySelector('.article-comment-body'),actions=card.querySelector('.article-comment-actions');
        bodyEl?.classList.add('hidden');actions?.classList.add('hidden');
        card.insertAdjacentHTML('beforeend',`<form class="article-comment-edit"><textarea maxlength="4000" dir="auto">${esc(item.body||'')}</textarea><div class="article-comment-actions"><button type="button" data-cancel-edit>${tr('Cancel','إلغاء')}</button><button class="primary" type="submit">${tr('Save changes','حفظ التعديل')}</button></div></form>`);
        const form=card.querySelector('.article-comment-edit'),textarea=form.querySelector('textarea'),saveButton=form.querySelector('[type=submit]');
        textarea.focus();textarea.setSelectionRange(textarea.value.length,textarea.value.length);
        form.querySelector('[data-cancel-edit]').onclick=()=>{form.remove();bodyEl?.classList.remove('hidden');actions?.classList.remove('hidden')};
        form.onsubmit=async submitEvent=>{
          submitEvent.preventDefault();const body=textarea.value.trim();
          if(!body){toast(tr('Comment cannot be empty.','لا يمكن أن يكون التعليق فارغًا.'));return}
          saveButton.disabled=true;
          const {data:updated,error}=await sb.from('article_comments').update({body}).eq('id',item.id).eq('author_id',uid()).select('id');
          if(error||!updated?.length){toast(error?(window.neisFriendlyError?.(error,'edit this comment')||error.message):tr('This comment could not be updated.','تعذر تعديل التعليق.'));saveButton.disabled=false;return}
          await loadArticleComments(articleId);toast(tr('Comment updated.','تم تعديل التعليق.'));
        };
        return;
      }

      const deleteButton=event.target.closest('[data-article-delete]');
      if(deleteButton&&container.contains(deleteButton)){
        event.preventDefault();event.stopPropagation();
        const item=comments.find(row=>same(row.id,deleteButton.dataset.articleDelete));
        if(!item||deleteButton.disabled)return;
        if(deleteButton.dataset.confirmDelete!=='1'){
          deleteButton.dataset.confirmDelete='1';deleteButton.dataset.originalText=deleteButton.textContent;deleteButton.textContent=tr('Confirm delete','تأكيد الحذف');
          setTimeout(()=>{if(deleteButton.isConnected&&deleteButton.dataset.confirmDelete==='1'){deleteButton.dataset.confirmDelete='';deleteButton.textContent=deleteButton.dataset.originalText||tr('Delete','حذف')}},5000);return;
        }
        deleteButton.disabled=true;
        const {data:deleted,error}=await sb.from('article_comments').delete().eq('id',item.id).select('id');
        if(error||!deleted?.length){toast(error?(window.neisFriendlyError?.(error,'delete this comment')||error.message):tr('This comment could not be deleted.','تعذر حذف التعليق.'));deleteButton.disabled=false;deleteButton.dataset.confirmDelete='';deleteButton.textContent=deleteButton.dataset.originalText||tr('Delete','حذف');return}
        await loadArticleComments(articleId);toast(tr('Comment deleted.','تم حذف التعليق.'));
      }
    };
  }

  window.NEISAdminArticleCommentRefresh=loadArticleComments;

  async function loadArticleEngagement(articleId){
    const request=++engagementRequest,likeButton=$('[data-article-like]'),shareButton=$('[data-article-share]');
    if(!likeButton||!shareButton)return;
    const [likesResult,sharesResult]=await Promise.all([
      sb.from('article_reactions').select('user_id').eq('article_id',articleId),
      sb.from('article_shares').select('id').eq('article_id',articleId)
    ]);
    if(request!==engagementRequest||!$('[data-article-like]'))return;
    if(likesResult.error||sharesResult.error){
      console.error('[NEIS article engagement]',likesResult.error||sharesResult.error);
      return;
    }
    const likes=likesResult.data||[],liked=likes.some(item=>same(item.user_id,uid()));
    likeButton.classList.toggle('active',liked);likeButton.setAttribute('aria-pressed',String(liked));
    likeButton.querySelector('b').textContent=String(likes.length);
    shareButton.querySelector('b').textContent=String((sharesResult.data||[]).length);
  }
  async function toggleArticleLike(article){
    const button=$('[data-article-like]');if(!button||button.disabled)return;
    button.disabled=true;const liked=button.classList.contains('active');
    const query=liked
      ?sb.from('article_reactions').delete().eq('article_id',article.id).eq('user_id',uid())
      :sb.from('article_reactions').insert({article_id:article.id,user_id:uid()});
    const {error}=await query;
    if(error)toast(window.neisFriendlyError?.(error,liked?'remove this like':'like this article')||error.message);
    else await loadArticleEngagement(article.id);
    button.disabled=false;
  }
  async function copyArticleLink(url){
    if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);return}
    const input=document.createElement('textarea');input.value=url;input.setAttribute('readonly','');input.style.position='fixed';input.style.opacity='0';document.body.appendChild(input);input.select();document.execCommand('copy');input.remove();
  }
  function articleConnectionRows(query=''){
    const me=uid(),ids=new Set();
    (state.follows||[]).filter(f=>f.status==='accepted').forEach(f=>{
      if(same(f.follower_id,me)&&!same(f.following_id,me))ids.add(String(f.following_id));
      if(same(f.following_id,me)&&!same(f.follower_id,me))ids.add(String(f.follower_id));
    });
    const q=String(query||'').trim().toLocaleLowerCase(state.lang==='ar'?'ar':'en');
    return (state.members||[])
      .filter(p=>ids.has(String(p.id))&&!same(p.id,me))
      .filter(p=>!q||[p.full_name,p.username,p.grade,p.branch].some(v=>String(v||'').toLocaleLowerCase(state.lang==='ar'?'ar':'en').includes(q)))
      .sort((a,b)=>String(a.full_name||'').localeCompare(String(b.full_name||''),state.lang==='ar'?'ar':'en'));
  }
  function articleSharePersonRow(person,selected){
    const name=person.full_name||tr('NEIS Student','طالب NEIS'),initials=String(name).split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase();
    return `<button type="button" class="article-share-person ${selected?'selected':''}" data-article-share-person="${esc(String(person.id))}" aria-pressed="${selected?'true':'false'}"><span class="article-share-avatar">${esc(initials||'NC')}</span><span><b>${esc(name)}</b><small>${window.NEISI18N?.usernameMarkup(person.username||'student')||('<bdi dir="ltr">@'+esc(person.username||'student')+'</bdi>')}${person.branch?' · '+esc(window.NEISI18N?.formatBranch(person.branch,state.lang)??person.branch):''}</small></span><i>${selected?'✓':''}</i></button>`;
  }
  function openArticleConnectionShare(article,title){
    document.querySelector('#articleConnectionShareOverlay')?.remove();
    const selected=new Set(),people=articleConnectionRows();
    const overlay=document.createElement('div');
    overlay.id='articleConnectionShareOverlay';
    overlay.className='article-connection-share-overlay';
    overlay.innerHTML=`<section class="article-connection-share-sheet" role="dialog" aria-modal="true" aria-label="${tr('Share article','مشاركة المقال')}">
      <header><div><h2>${tr('Send to connections','إرسال إلى العلاقات')}</h2><p>${esc(title)}</p></div><button type="button" class="close" data-article-share-close>×</button></header>
      <label class="article-share-search"><input id="articleShareConnectionSearch" placeholder="${tr('Search connections…','ابحث في العلاقات…')}" autocomplete="off"></label>
      <div id="articleShareConnectionList" class="article-share-people">${people.length?people.map(p=>articleSharePersonRow(p,false)).join(''):`<div class="empty"><b>${tr('No connections yet','لا توجد علاقات بعد')}</b><span>${tr('Follow or connect with students first.','تابع أو تواصل مع الطلاب أولًا.')}</span></div>`}</div>
      <footer><button type="button" class="secondary" data-article-copy-link>${tr('Copy link','نسخ الرابط')}</button><button type="button" class="primary" id="sendArticleToConnections" disabled>${tr('Send','إرسال')} <b id="articleShareSelectedCount">0</b></button></footer>
    </section>`;
    document.body.appendChild(overlay);
    const close=()=>overlay.remove(),list=overlay.querySelector('#articleShareConnectionList'),send=overlay.querySelector('#sendArticleToConnections'),count=overlay.querySelector('#articleShareSelectedCount'),search=overlay.querySelector('#articleShareConnectionSearch');
    const sync=()=>{count.textContent=String(selected.size);send.disabled=!selected.size};
    const renderPeople=()=>{
      const rows=articleConnectionRows(search.value);
      list.innerHTML=rows.length?rows.map(p=>articleSharePersonRow(p,selected.has(String(p.id)))).join(''):`<div class="empty"><b>${tr('No connections found','لا توجد نتائج')}</b><span>${tr('Try another name.','جرّب اسمًا آخر.')}</span></div>`;
    };
    list.addEventListener('click',event=>{
      const button=event.target.closest('[data-article-share-person]');
      if(!button||!list.contains(button))return;
      event.preventDefault();
      const id=button.dataset.articleSharePerson;
      selected.has(id)?selected.delete(id):selected.add(id);
      renderPeople();
      sync();
    });
    overlay.querySelectorAll('[data-article-share-close]').forEach(button=>button.onclick=close);
    overlay.addEventListener('click',event=>{if(event.target===overlay)close()});
    search.oninput=renderPeople;
    renderPeople();
    sync();
    overlay.querySelector('[data-article-copy-link]').onclick=async()=>{
      const url=`${location.origin}${location.pathname}#/articles/${article.id}`;
      await copyArticleLink(url);
      toast(tr('Article link copied.','تم نسخ رابط المقال.'));
    };
    send.onclick=async()=>{
      if(!selected.size||send.disabled)return;
      send.disabled=true;
      const targetIds=[...selected];
      let sent=0,failed=0;
      for(const targetUser of targetIds){
        const started=await sb.rpc('start_direct_conversation',{target_user:targetUser});
        if(started.error||!started.data){failed++;continue}
        const conversationId=started.data;
        await sb.rpc('restore_own_conversation',{conversation_id_input:conversationId});
        const {error}=await sb.from('messages').insert({
          conversation_id:conversationId,
          sender_id:uid(),
          body:`📖 ${title}`,
          shared_article_id:article.id
        });
        error?failed++:sent++;
      }
      if(sent){
        const {error:trackError}=await sb.from('article_shares').insert({article_id:article.id,user_id:uid(),method:'connections'});
        if(trackError)console.error('[NEIS article share tracking]',trackError);
        await loadArticleEngagement(article.id);
        close();
        toast(sent===1?tr('Article sent.','تم إرسال المقال.'):tr(`Article sent to ${sent} connections.`,`تم إرسال المقال إلى ${sent} من العلاقات.`));
      }
      if(failed){
        toast(tr(`${failed} connection(s) could not receive the article.`,`تعذر إرسال المقال إلى ${failed} من العلاقات.`));
        send.disabled=false;
      }
    };
    search.focus({preventScroll:true});
  }
  async function shareArticle(article,title){
    const button=$('[data-article-share]');if(!button||button.disabled)return;
    if(window.NEISContentShare?.open){
      window.NEISContentShare.open({type:'article',id:article.id,title});
      return;
    }
    openArticleConnectionShare(article,title);
  }
  function articleCommentEmojiGroups(){
    return window.NEIS_COMMENT_EMOJI_GROUPS||[
      {en:'Faces',ar:'وجوه',items:['😀','😂','😍','🤔','😮','😢']},
      {en:'Hearts',ar:'قلوب',items:['❤️','🩷','💙','💜']},
      {en:'Hands',ar:'إشارات',items:['👍','👏','🙏','👌']},
      {en:'Celebration',ar:'احتفال',items:['🔥','🎉','✨','💯']},
      {en:'Symbols',ar:'رموز',items:['✅','❌','💡','📚']},
      {en:'Activities',ar:'أنشطة',items:['♟️','⚽','🏀','🎨']}
    ];
  }
  function articleCommentEmojiMarkup(){
    return articleCommentEmojiGroups().map(group=>`<section class="chat-emoji-group"><b>${tr(group.en,group.ar)}</b><div class="chat-emoji-group-grid">${group.items.map(emoji=>`<button type="button" data-article-comment-emoji-choice="${esc(emoji)}" aria-label="${esc(emoji)}">${esc(emoji)}</button>`).join('')}</div></section>`).join('');
  }
  function bindArticleCommentEmojiPicker(){
    const toggle=$('[data-article-comment-emoji-toggle]'),popover=$('[data-article-comment-emoji-popover]'),input=$('#articleCommentInput');
    if(!toggle||!popover||!input)return;
    toggle.addEventListener('pointerdown',event=>event.preventDefault(),{passive:false});
    toggle.onclick=event=>{event.preventDefault();event.stopPropagation();popover.classList.toggle('hidden')};
    popover.querySelectorAll('[data-article-comment-emoji-choice]').forEach(button=>{
      button.addEventListener('pointerdown',event=>event.preventDefault(),{passive:false});
      button.onclick=event=>{
        event.preventDefault();event.stopPropagation();
        const emoji=button.dataset.articleCommentEmojiChoice,start=Number.isInteger(input.selectionStart)?input.selectionStart:input.value.length,end=Number.isInteger(input.selectionEnd)?input.selectionEnd:start;
        try{input.setRangeText(emoji,start,end,'end')}catch(_){input.value=input.value.slice(0,start)+emoji+input.value.slice(end)}
        input.dispatchEvent(new Event('input',{bubbles:true}));
        input.focus({preventScroll:true});
      };
    });
    if(popover.dataset.outsideBound!=='1'){
      popover.dataset.outsideBound='1';
      document.addEventListener('pointerdown',event=>{
        if(!popover.isConnected)return;
        if(popover.contains(event.target)||toggle.contains(event.target))return;
        popover.classList.add('hidden');
      },{passive:true});
    }
  }

  function setupArticleComments(article){
    const form=$('#articleCommentForm');if(!form)return;
    bindArticleCommentEmojiPicker();
    const input=$('#articleCommentInput');
    if(input&&input.dataset.articleAutosizeBound!=='1'){
      input.dataset.articleAutosizeBound='1';
      const resize=()=>{
        input.style.height='auto';
        input.style.height=Math.min(input.scrollHeight,160)+'px';
      };
      input.addEventListener('input',resize);
      requestAnimationFrame(resize);
    }
    if(input&&input.dataset.composerKeyboardBound!=='1'){
      input.dataset.composerKeyboardBound='1';
      input.addEventListener('keydown',event=>{
        const mobileEnter=document.documentElement.classList.contains('neis-native-app')||
          window.matchMedia('(max-width:760px)').matches||
          window.matchMedia('(hover:none) and (pointer:coarse)').matches;
        if(event.key!=='Enter'||event.isComposing||mobileEnter)return;
        if(event.shiftKey||event.ctrlKey||event.metaKey||event.altKey)return;
        event.preventDefault();
        form.requestSubmit();
      });
    }
    form.onsubmit=async event=>{event.preventDefault();const input=$('#articleCommentInput'),button=form.querySelector('[type=submit]'),body=input.value.trim();if(!body||button.disabled)return;button.disabled=true;const {error}=await sb.from('article_comments').insert({article_id:article.id,parent_id:$('#articleCommentParent').value||null,author_id:uid(),body});if(error){toast(window.neisFriendlyError?.(error,'post this comment')||error.message);button.disabled=false;return}input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));$('#articleCommentParent').value='';$('#articleCommentReplying').classList.add('hidden');await loadArticleComments(article.id);toast(tr('Comment posted.','تم نشر التعليق.'))};
    stopArticleCommentRealtime();
    loadArticleComments(article.id);loadArticleEngagement(article.id);
    articleCommentChannel=sb.channel(`article-activity-${article.id}-${uid()}`)
      .on('postgres_changes',{event:'*',schema:'public',table:'article_comments',filter:`article_id=eq.${article.id}`},()=>{if($('#articleComments'))loadArticleComments(article.id)})
      .on('postgres_changes',{event:'*',schema:'public',table:'article_reactions',filter:`article_id=eq.${article.id}`},()=>{if($('#articleComments'))loadArticleEngagement(article.id)})
      .on('postgres_changes',{event:'*',schema:'public',table:'article_shares',filter:`article_id=eq.${article.id}`},()=>{if($('#articleComments'))loadArticleEngagement(article.id)})
      .on('postgres_changes',{event:'*',schema:'public',table:'article_comment_likes'},()=>{if($('#articleComments'))loadArticleComments(article.id)})
      .on('postgres_changes',{event:'*',schema:'public',table:'article_comment_creator_hearts'},()=>{if($('#articleComments'))loadArticleComments(article.id)})
      .subscribe();
  }

  readArticle=function(id){
    const article=state.articles.find(item=>same(item.id,id));if(!article)return;
    const language=window.NEISArticleLanguage?.display?.(article)||(state.articleLanguage==='ar'?'ar':'en');
    const title=window.NEISArticleLanguage?.field?.(article,'title',language)||(language==='ar'?article.title_ar:article.title_en)||article.title_en||article.title_ar;
    const rawBody=window.NEISArticleLanguage?.field?.(article,'content',language)||(language==='ar'?article.content_ar:article.content_en)||article.content_en||article.content_ar;
    const body=safeRich(rawBody),direction=language==='ar'?'rtl':'ltr',articleArabic=language==='ar',editable=same(article.author_id,uid()),adminCanEdit=!same(article.author_id,uid())&&state.isAdmin,published=article.status==='published';
    openModal(`<article class="reader" data-reader-article="${esc(String(article.id))}" dir="${direction}" lang="${articleArabic?'ar':'en'}">${article.cover_url?`<img class="reader-cover" src="${esc(article.cover_url)}" alt="${esc(title)}">`:''}<div class="article-meta" style="margin-top:18px"><span class="post-kind">${articleArabic?'مقال':'Article'}</span>${article.category?`<span>${esc(article.category)}</span>`:''}<span>${formatDate(article.published_at||article.created_at)}</span></div><h1>${esc(title)}</h1><button class="author-link" data-author="${article.author_id}">${avatar({name:authorName(article.author),initials:initials(authorName(article.author)),color:'#006f5b'},true)}<span class="author-copy"><b>${esc(authorName(article.author))}</b><small>${esc(authorMeta(article.author))}</small></span></button>${article.tags?.length?`<div class="tag-row">${article.tags.map(tag=>`<span>#${esc(tag)}</span>`).join('')}</div>`:''}<div class="reader-body">${body}</div>${published?`<section id="articleComments" class="article-comments" dir="${state.lang==='ar'?'rtl':'ltr'}"><div class="article-engagement" dir="${state.lang==='ar'?'rtl':'ltr'}"><button type="button" data-article-like aria-pressed="false">${icon('heart')}<span>${tr('Like','إعجاب')}</span><b>0</b></button><button type="button" data-article-comments-jump>${icon('chat')}<span>${tr('Comments','التعليقات')}</span><b id="articleCommentCount">0</b></button><button type="button" data-article-share>${icon('share')}<span>${tr('Share','مشاركة')}</span><b>0</b></button></div><header class="article-comments-head" dir="${state.lang==='ar'?'rtl':'ltr'}"><div><h2>${tr('Comments','التعليقات')}</h2><p>${tr('Join the discussion respectfully and constructively.','شارك في النقاش باحترام وبشكل بنّاء.')}</p></div></header><div id="articleCommentsBody"><div class="loading-card"></div></div><form id="articleCommentForm" class="article-comment-composer" dir="${state.lang==='ar'?'rtl':'ltr'}"><input type="hidden" id="articleCommentParent"><div id="articleCommentReplying" class="article-comment-replying hidden"><span id="articleCommentReplyingText"></span><button type="button" data-cancel-article-reply>${tr('Cancel reply','إلغاء الرد')}</button></div><div class="article-comment-input-wrap"><button type="button" class="comment-emoji-toggle" data-article-comment-emoji-toggle aria-label="${tr('Add emoji','إضافة إيموجي')}">☺</button><textarea id="articleCommentInput" required maxlength="4000" dir="auto" placeholder="${tr('Write a thoughtful comment…','اكتب تعليقًا مفيدًا…')}"></textarea><div class="chat-emoji-popover hidden article-comment-emoji-popover" data-article-comment-emoji-popover>${articleCommentEmojiMarkup()}</div></div><footer><small>${tr('Your name and profile will appear with your comment.','سيظهر اسمك وملفك الشخصي مع التعليق.')}</small><button class="primary" type="submit">${tr('Post comment','نشر التعليق')}</button></footer></form></section>`:''}<div class="modal-actions" dir="${state.lang==='ar'?'rtl':'ltr'}"><button class="secondary" data-close>${tr('Close','إغلاق')}</button>${editable?`<button class="primary" data-edit-article="${article.id}">${tr('Edit article','تعديل المقال')}</button>`:''}${adminCanEdit?`<button class="primary" data-admin-edit-article="${article.id}">${tr('Edit article','تعديل المقال')}</button>`:''}</div></article>`,true);
    const readerRoot=document.querySelector('#modalRoot .reader[data-reader-article="'+CSS.escape(String(article.id))+'"]');
    readerRoot?.querySelectorAll('[data-author]').forEach(button=>button.onclick=()=>{state.articleAuthor=button.dataset.author;closeModal();nav('articles')});
    readerRoot?.querySelectorAll('[data-edit-article]').forEach(button=>button.onclick=()=>openArticleEditor(article));
    readerRoot?.querySelectorAll('[data-admin-edit-article]').forEach(button=>button.onclick=()=>window.NEISAdminContentEditor?.open('article',button.dataset.adminEditArticle));
    if(published){setupArticleComments(article);$('[data-article-like]').onclick=()=>toggleArticleLike(article);$('[data-article-share]').onclick=()=>shareArticle(article,title);$('[data-article-comments-jump]').onclick=()=>$('#articleCommentsBody')?.scrollIntoView({behavior:'smooth',block:'start'})}
  };

  window.addEventListener('beforeunload',event=>{if(autosaveContext&&(autosaveContext.saveFailed||autosaveContext.dirty||autosaveContext.timer)){persistArticleAutosave(true);if(autosaveContext?.saveFailed){event.preventDefault();event.returnValue=''}}});
  window.addEventListener('pagehide',()=>{if(autosaveContext)persistArticleAutosave(true)});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&autosaveContext)persistArticleAutosave(true)});
  function openArticleDeepLink(attempt=0){
    const match=location.hash.match(/^#\/articles\/([^/?]+)/);
    if(!match){clearTimeout(articleDeepLinkTimer);articleDeepLinkTimer=null;return}

    const id=decodeURIComponent(match[1]);
    const query=(location.hash.split('?')[1]||''),params=new URLSearchParams(query);
    const requestedComment=params.get('comment')||'';
    if(requestedComment&&requestedComment!==pendingArticleCommentTarget){
      pendingArticleCommentTarget=requestedComment;
      pendingArticleCommentAttempts=0;
    }

    const article=state.articles.find(item=>same(item.id,id));
    if(!article){
      if(attempt<40){
        clearTimeout(articleDeepLinkTimer);
        articleDeepLinkTimer=setTimeout(()=>openArticleDeepLink(attempt+1),250);
      }
      return;
    }

    const signature=`${location.hash}:${article.updated_at||article.created_at||''}`;
    const activeReader=document.querySelector(`#modalRoot .reader[data-reader-article="${CSS.escape(String(id))}"]`);

    if(!activeReader){
      deepLinkOpened=signature;
      readArticle(id);
    }else if(requestedComment&&pendingArticleCommentTarget&&$('#articleCommentsBody')){
      loadArticleComments(id);
    }else{
      deepLinkOpened=signature;
    }

    clearTimeout(articleDeepLinkTimer);
    articleDeepLinkTimer=null;

    if(requestedComment&&pendingArticleCommentTarget&&attempt<40){
      articleDeepLinkTimer=setTimeout(()=>{
        if(location.hash.startsWith('#/articles/'+encodeURIComponent(String(id)))&&pendingArticleCommentTarget){
          const target=document.querySelector(`#articleCommentsBody [data-article-comment="${CSS.escape(String(pendingArticleCommentTarget))}"]`);
          if(target){
            pendingArticleCommentTarget='';
            pendingArticleCommentAttempts=0;
            target.classList.add('notification-target-highlight');
            target.scrollIntoView({behavior:'smooth',block:'center'});
            setTimeout(()=>target.classList.remove('notification-target-highlight'),2600);
          }else{
            openArticleDeepLink(attempt+1);
          }
        }
      },250);
    }
  }
  window.NEISOpenArticleDeepLink=openArticleDeepLink;
  window.addEventListener('hashchange',()=>setTimeout(()=>openArticleDeepLink(),80));
  setTimeout(()=>openArticleDeepLink(),450);
})();
