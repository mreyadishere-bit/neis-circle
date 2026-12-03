/* NEIS Circle centralized display-only localization helpers. */
(function(root){
  'use strict';
  const gradeMap={
    '1':'أولى ابتدائي','2':'تانية ابتدائي','3':'تالتة ابتدائي','4':'رابعة ابتدائي',
    '5':'خامسة ابتدائي','6':'سادسة ابتدائي','7':'أولى إعدادي','8':'تانية إعدادي',
    '9':'تالتة إعدادي','10':'أولى ثانوي','11':'تانية ثانوي','12':'تالتة ثانوي'
  };
  const branchMap={
    '10th of ramadan':'العاشر من رمضان','10th ramadan':'العاشر من رمضان',
    '6th of october':'السادس من أكتوبر','6th october':'السادس من أكتوبر','6 october':'السادس من أكتوبر',
    'al-andalus':'الأندلس','al andalus':'الأندلس','al-yasmine':'الياسمين','al yasmine':'الياسمين',
    'damietta':'دمياط','new damietta':'دمياط الجديدة',
    'el-obour':'العبور','el obour':'العبور','obour':'العبور',
    'el-sadat':'السادات','el sadat':'السادات','sadat':'السادات',
    'el-shorouk':'الشروق','el shorouk':'الشروق','shorouk':'الشروق',
    'luxor':'الأقصر','minya':'المنيا','n/a':'غير محدد','na':'غير محدد',
    'new administrative capital':'العاصمة الإدارية الجديدة',
    'new assiut':'أسيوط الجديدة','new asyut':'أسيوط الجديدة',
    'new aswan':'أسوان الجديدة','port said':'بورسعيد','qena':'قنا',
    'new tiba - luxor':'طيبة الجديدة - الأقصر','new tiba – luxor':'طيبة الجديدة - الأقصر',
    'sheikh zayed':'الشيخ زايد','new cairo':'القاهرة الجديدة','suez':'السويس',
    'sharm el-sheikh':'شرم الشيخ'
  };
  const gradeStatus={undergraduate:'طالب جامعي','undergraduate student':'طالب جامعي',graduate:'خريج','graduate student':'خريج'};
  const postTags={
    discussion:'نقاش',question:'سؤال',resource:'مصدر',experience:'تجربة',
    announcement:'إعلان',poll:'تصويت',event:'فعالية',opportunity:'فرصة',
    project:'مشروع','study resource':'مصدر تعليمي'
  };
  const clean=v=>String(v??'').trim();
  const key=v=>clean(v).toLocaleLowerCase('en').replace(/[’]/g,"'").replace(/\s+/g,' ');
  function formatGrade(grade,lang='en'){
    const raw=clean(grade);if(lang!=='ar'||!raw)return raw;
    const normalized=key(raw);
    if(gradeStatus[normalized])return gradeStatus[normalized];
    const found=normalized.match(/^(?:grade|year|level)\s*(\d{1,2})$/);
    if(found&&gradeMap[found[1]])return gradeMap[found[1]];
    if(/^\d{1,2}$/.test(normalized)&&gradeMap[normalized])return gradeMap[normalized];
    return raw;
  }
  function formatBranch(branch,lang='en'){
    const raw=clean(branch);if(lang!=='ar'||!raw)return raw;
    const normalized=key(raw).replace(/\s+(?:branch|campus)$/,'');
    return branchMap[normalized]||raw;
  }
  function formatPostTag(tag,lang='en'){
    const raw=clean(tag);if(lang!=='ar'||!raw)return raw;
    return postTags[key(raw).replace(/[_-]+/g,' ')]||raw;
  }
  function escapeHtml(value){
    return String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  }
  function usernameMarkup(username){
    const value=clean(username);if(!value)return '';
    return '<span class="neis-username" dir="ltr" style="unicode-bidi:isolate">@'+escapeHtml(value)+'</span>';
  }
  function formatNotification(row,lang='en'){
    const title=String(row?.title||''),body=String(row?.body||''),type=String(row?.type||row?.entity_type||'').toLowerCase();
    if(lang!=='ar')return {title,body};
    const meta=row?.metadata&&typeof row.metadata==='object'?row.metadata:{};
    const actor=String(meta.actorName??meta.actor_name??'').trim();
    const article=String(meta.articleTitle??meta.article_title??'').trim();
    const circle=String(meta.circleName??meta.circle_name??'').trim();
    const preview=String(meta.messagePreview??meta.message_preview??'');
    const likeQuote=body.match(/^(.+?)\s+liked\s+[“"'](.+?)[”"']\.?$/i);
    const commentQuote=body.match(/^(.+?)\s+commented on\s+[“"'](.+?)[”"']\.?$/i);
    const replyMatch=body.match(/^(.+?)\s+replied to your message\.?$/i);
    const messageMatch=title.match(/^New messages? in\s+(.+)$/i);
    const output={title,body};
    if(/^New Circle$/i.test(title)||type==='new_circle'){
      output.title='مجتمع جديد';
      return output; // User-entered Circle name remains verbatim.
    }
    if(type==='reaction'||/^New like on your article$/i.test(title)){
      output.title='إعجاب جديد على مقالك';
      if(actor&&article)output.body='أعجب '+actor+' بمقالك «'+article+'».';
      else if(likeQuote)output.body='أعجب '+likeQuote[1]+' بمقالك «'+likeQuote[2]+'».';
      return output;
    }
    if(replyMatch){output.title='رد جديد';output.body='ردّ '+replyMatch[1]+' على رسالتك.';return output;}
    if(type==='reply'||/^New article comment$/i.test(title)||/^New reply on your article$/i.test(title)){
      output.title=/reply/i.test(title)?'رد جديد على مقالك':'تعليق جديد على مقالك';
      if(actor&&article)output.body=actor+(/reply/i.test(title)?' ردّ على مقالك «':' علّق على مقالك «')+article+'».';
      else if(commentQuote)output.body=commentQuote[1]+' علّق على مقالك «'+commentQuote[2]+'».';
      return output;
    }
    if(/^Open the Circle chat to see the latest messages\.?$/i.test(body)){
      output.body='افتح محادثة المجتمع لعرض أحدث الرسائل.';
      return output;
    }
    if(type==='circle_message'||messageMatch){
      const name=circle||(messageMatch&&messageMatch[1].trim())||'';
      if(name)output.title='رسائل جديدة في '+name;
      if(preview)output.body=preview;
      return output;
    }
    if(type==='message'){
      output.title=actor?'رسالة جديدة من '+actor:'رسالة جديدة';
      if(preview)output.body=preview;
      return output;
    }
    const genericTitles={follow:'متابع جديد',new_article:'مقال جديد',new_opportunity:'فرصة جديدة',new_gallery:'إضافة جديدة للمعرض',new_study_resource:'مصدر تعليمي جديد',circle_post:'منشور جديد في المجتمع',circle_meeting:'اجتماع جديد في المجتمع',membership_request:'طلب انضمام جديد',membership_accepted:'تم قبول طلب الانضمام',membership_rejected:'تم رفض طلب الانضمام'};
    if(genericTitles[type])output.title=genericTitles[type];
    const followMatch=body.match(/^(.+?) started following you\.?$/i);
    if(type==='follow'&&followMatch)output.body='بدأ '+followMatch[1]+' بمتابعتك.';
    const exact={
      'New article comment':'تعليق جديد على مقالك',
      'New like on your article':'إعجاب جديد على مقالك',
      'New Circle':'مجتمع جديد',
      'Open the Circle chat to see the latest messages.':'افتح محادثة المجتمع لعرض أحدث الرسائل.',
      'You have a new notification.':'لديك إشعار جديد.'
    };
    if(exact[title])output.title=exact[title];
    if(exact[body])output.body=exact[body];
    return output;
  }
  root.NEISLocale=Object.freeze({formatGrade,formatBranch,formatPostTag,usernameMarkup,formatNotification,escapeHtml});
  function isolateUsernames(rootNode){
    if(!rootNode||typeof document==='undefined')return;
    const walker=rootNode.nodeType===Node.TEXT_NODE?null:document.createTreeWalker(rootNode,NodeFilter.SHOW_TEXT);
    const nodes=[];let node;
    if(rootNode.nodeType===Node.TEXT_NODE)nodes.push(rootNode);
    while(walker&&(node=walker.nextNode())){
      const parent=node.parentElement;
      if(!parent||parent.closest('.neis-username,input,textarea,[contenteditable="true"],script,style,noscript,code,pre'))continue;
      if(!/(^|[^\w.%+-])@[A-Za-z0-9_][A-Za-z0-9_.-]{0,29}/.test(node.nodeValue||''))continue;
      nodes.push(node);
    }
    for(const textNode of nodes){
      const raw=textNode.nodeValue||'',pattern=/(^|[^\w.%+-])(@[A-Za-z0-9_][A-Za-z0-9_.-]{0,29})/g,fragment=document.createDocumentFragment();
      let last=0,match;
      while((match=pattern.exec(raw))){
        fragment.append(document.createTextNode(raw.slice(last,match.index)));
        fragment.append(document.createTextNode(match[1]));
        const span=document.createElement('span');span.className='neis-username';span.dir='ltr';span.style.unicodeBidi='isolate';span.textContent=match[2];fragment.append(span);
        last=pattern.lastIndex;
      }
      if(last){fragment.append(document.createTextNode(raw.slice(last)));textNode.parentNode?.replaceChild(fragment,textNode)}
    }
  }
  function setMixedDirection(rootNode){
    if(!rootNode||typeof document==='undefined')return;
    const selector='.notification-snippet,.notification-row p,.post h3,.post > p,.post-person small,.profile-bio,.user-bio,.person-interests,.article-copy h3,.article-copy > p,.reader-body,.message-text,.chat-message .bubble,.comment-body,.comment-text,.article-comment-body';
    if(rootNode.nodeType===Node.ELEMENT_NODE&&rootNode.matches?.(selector))rootNode.setAttribute('dir','auto');
    rootNode.querySelectorAll?.(selector).forEach(el=>el.setAttribute('dir','auto'));
  }
  function decorate(rootNode=document.body){isolateUsernames(rootNode);setMixedDirection(rootNode)}
  if(typeof document!=='undefined'&&document.body){
    decorate(document.body);
    const observer=new MutationObserver(records=>{
      for(const record of records){
        if(record.type==='characterData')decorate(record.target.parentElement||document.body);
        else record.addedNodes.forEach(node=>{if(node.nodeType===Node.ELEMENT_NODE||node.nodeType===Node.TEXT_NODE)decorate(node.nodeType===Node.TEXT_NODE?(node.parentElement||document.body):node)});
      }
    });
    observer.observe(document.body,{subtree:true,childList:true,characterData:true});
    root.NEISLocaleObserver=observer;
  }
})(typeof window!=='undefined'?window:globalThis);
