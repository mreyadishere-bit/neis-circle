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
    const title=String(row?.title||''),body=String(row?.body||'');
    const type=String(row?.type||'').toLowerCase();
    const entity=String(row?.entity_type||'').toLowerCase();
    if(lang!=='ar')return {title,body};
    const meta=row?.metadata&&typeof row.metadata==='object'?row.metadata:{};
    const actor=String(meta.actorName??meta.actor_name??'').trim();
    const article=String(meta.articleTitle??meta.article_title??'').trim();
    const circle=String(meta.circleName??meta.circle_name??'').trim();
    const preview=String(meta.messagePreview??meta.message_preview??'');
    const postTitle=String(meta.postTitle??meta.post_title??'').trim();
    const opportunityTitle=String(meta.opportunityTitle??meta.opportunity_title??'').trim();
    const resourceTitle=String(meta.resourceTitle??meta.resource_title??'').trim();
    const capture=(value,pattern)=>String(value||'').match(pattern);
    const likedQuote=capture(body,/^(.+?)\s+liked\s+[“"'](.+?)[”"']\.?$/i);
    const commentQuote=capture(body,/^(.+?)\s+commented on\s+[“"'](.+?)[”"']\.?$/i);
    const replyPostQuote=capture(body,/^(.+?)\s+replied to\s+[“"'](.+?)[”"']\.?$/i);
    const replyCommentQuote=capture(body,/^(.+?)\s+replied to your comment on\s+[“"'](.+?)[”"']\.?$/i);
    const replyMessageTitle=capture(title,/^(.+?)\s+replied to your message\.?$/i);
    const replyMessageBody=capture(body,/^(.+?)\s+replied to your message\.?$/i);
    const circleMessages=capture(title,/^New messages? in\s+(.+)$/i);
    const circlePost=capture(title,/^New post in\s+(.+)$/i);
    const circleMeeting=capture(title,/^New meeting in\s+(.+)$/i);
    const newCircle=capture(title,/^New Circle(?:\s*:\s*(.+))?$/i);
    const newArticle=capture(title,/^New article(?:\s*:\s*(.+))?$/i);
    const newPost=capture(title,/^New post(?:\s*:\s*(.+))?$/i);
    const newOpportunity=capture(title,/^New opportunity(?:\s*:\s*(.+))?$/i);
    const newResource=capture(title,/^New Study resource(?:\s*:\s*(.+))?$/i);
    const membershipRequest=capture(body,/^(.+?)\s+requested to join\s+[“"'](.+?)[”"']\.?$/i);
    const membershipUsage=capture(body,/^Your membership status changed in\s+[“"'](.+?)[”"']\.?$/i);
    const membershipAccepted=capture(body,/^You can now participate in\s+[“"'](.+?)[”"']\.?$/i);
    const membershipRejected=capture(body,/^Your membership request for\s+[“"'](.+?)[”"']\s+was not accepted\.?$/i);
    const follow=capture(body,/^(.+?)\s+started following you\.?$/i);
    const reminder=capture(body,/^(.+?)\s+starts in about\s+(\d+)\s+minutes?(?:\s*[·•]\s*(.+))?$/i);
    const output={title,body};
    const named=(prefix,value)=>value?prefix+value:prefix.replace(/[:：]\s*$/,'');
    if(type==='new_circle'||newCircle){
      output.title=named('مجتمع جديد: ',(newCircle&&newCircle[1])||'');
      return output; // Circle names and descriptions are user-entered content.
    }
    if(type==='reaction'||type==='article_like'||/^New like on your article$/i.test(title)){
      output.title='إعجاب جديد على مقالك';
      if(actor&&article)output.body='أعجب '+actor+' بمقالك «'+article+'».';
      else if(likedQuote)output.body='أعجب '+likedQuote[1]+' بمقالك «'+likedQuote[2]+'».';
      return output;
    }
    if(['comment_like','article_comment_like','comment_heart','article_comment_heart'].includes(type)){
      output.title=type.startsWith('article_')?'إعجاب جديد على تعليقك في المقال':'إعجاب جديد على تعليقك';
      return output; // Keep comment and message previews verbatim.
    }
    if(replyMessageTitle){
      output.title='ردّ '+replyMessageTitle[1]+' على رسالتك';
      if(preview)output.body=preview;
      return output;
    }
    if(replyMessageBody){
      output.title='رد جديد على رسالتك';
      output.body='ردّ '+replyMessageBody[1]+' على رسالتك.';
      return output;
    }
    if(type==='circle_message'||circleMessages){
      const name=circle||((circleMessages&&circleMessages[1])||'').trim();
      if(name)output.title='رسائل جديدة في '+name;
      if(/^Open the Circle chat to see the latest messages\.?$/i.test(body)){
        output.body='افتح محادثة المجتمع لعرض أحدث الرسائل.';
      }else if(preview){
        output.body=preview;
      }
      return output;
    }
    if(type==='message'){
      output.title=actor?'رسالة جديدة من '+actor:'رسالة جديدة';
      if(preview)output.body=preview;
      return output;
    }
    if(type==='comment_reply'){
      output.title=entity==='article_comment'?'رد جديد على تعليقك في المقال':'رد جديد على تعليقك';
      if(replyCommentQuote)output.body='ردّ '+replyCommentQuote[1]+' على تعليقك على «'+replyCommentQuote[2]+'».';
      return output;
    }
    if(type==='reply'||type==='article_reply'||type==='comment_reply'){
      if(entity==='article_comment'||/article/i.test(title)||/^New article comment$/i.test(title)){
        output.title=/comment/i.test(title)?'تعليق جديد على مقالك':'رد جديد على مقالك';
        if(actor&&article)output.body=actor+(/reply/i.test(title)?' ردّ على مقالك «':' علّق على مقالك «')+article+'».';
        else if(commentQuote)output.body=commentQuote[1]+' علّق على مقالك «'+commentQuote[2]+'».';
        else if(replyCommentQuote)output.body='ردّ '+replyCommentQuote[1]+' على تعليقك على «'+replyCommentQuote[2]+'».';
        return output;
      }
      if(entity==='comment'||/discussion/i.test(title)||/post/i.test(title)){
        output.title=/comment/i.test(title)?'رد جديد على تعليقك':(/discussion/i.test(title)?'رد جديد في نقاشك':'رد جديد على منشورك');
        if(replyPostQuote)output.body='ردّ '+replyPostQuote[1]+' على منشورك «'+replyPostQuote[2]+'».';
        else if(replyCommentQuote)output.body='ردّ '+replyCommentQuote[1]+' على تعليقك على «'+replyCommentQuote[2]+'».';
        return output;
      }
      output.title='رد جديد';
      return output;
    }
    if(type==='comment_edit'||type==='article_comment_edit'){
      output.title=type==='article_comment_edit'?(/reply/i.test(title)?'تم تعديل رد على مقالك':'تم تعديل تعليق على مقالك'):(/reply/i.test(title)?'تم تعديل رد في نقاشك':'تم تعديل تعليق على منشورك');
      return output;
    }
    if(type==='membership_request'){
      output.title='طلب انضمام جديد لمجتمع';
      if(membershipRequest)output.body='طلب '+membershipRequest[1]+' الانضمام إلى مجتمع «'+membershipRequest[2]+'».';
      return output;
    }
    if(type==='membership_accepted'){
      output.title='تم قبول طلب انضمامك للمجتمع';
      if(membershipAccepted)output.body='يمكنك الآن المشاركة في مجتمع «'+membershipAccepted[1]+'».';
      return output;
    }
    if(type==='membership_rejected'){
      output.title='تحديث طلب انضمامك للمجتمع';
      if(membershipRejected)output.body='لم تتم الموافقة على طلب انضمامك إلى مجتمع «'+membershipRejected[1]+'».';
      return output;
    }
    if(type==='membership_updated'){
      output.title='تم تحديث عضويتك في المجتمع';
      if(membershipUsage)output.body='تم تغيير حالة عضويتك في مجتمع «'+membershipUsage[1]+'».';
      return output;
    }
    if(type==='follow'){
      output.title='متابع جديد';
      if(follow)output.body='بدأ '+follow[1]+' بمتابعتك.';
      return output;
    }
    if(type==='new_article'||newArticle){
      output.title=named('مقال جديد: ',article||postTitle||(newArticle&&newArticle[1])||'');
      return output;
    }
    if(type==='new_post'||type==='admin_post'||type==='new_public_post'||newPost){
      output.title=named('منشور جديد: ',postTitle||(newPost&&newPost[1])||'');
      return output;
    }
    if(type==='circle_post'||type==='new_circle_post'||circlePost){
      const name=circle||((circlePost&&circlePost[1])||'').trim();
      output.title=name?'منشور جديد في '+name:'منشور جديد في المجتمع';
      return output;
    }
    if(type==='new_opportunity'||type==='important_opportunity'||newOpportunity){
      output.title=named('فرصة جديدة: ',opportunityTitle||(newOpportunity&&newOpportunity[1])||'');
      return output;
    }
    if(type==='new_study_resource'||type==='study_resource'||newResource){
      output.title=named('مصدر تعليمي جديد: ',resourceTitle||(newResource&&newResource[1])||'');
      return output;
    }
    if(type==='new_gallery'){
      output.title='إضافة جديدة إلى المعرض';
      return output; // Gallery caption is user-generated content.
    }
    if(type==='circle_meeting'||type==='new_meeting'||circleMeeting){
      const name=circle||((circleMeeting&&circleMeeting[1])||'').trim();
      output.title=name?'اجتماع جديد في '+name:'اجتماع جديد في المجتمع';
      return output;
    }
    if(type==='timetable_reminder'){
      output.title=title.replace(/^Upcoming:\s*/i,'موعد قادم: ');
      if(reminder){
        output.body='تبدأ «'+reminder[1]+'» خلال نحو '+reminder[2]+' دقيقة'+(reminder[3]?' · '+reminder[3]:'');
      }else{
        output.body=body.replace(/\s+starts in about\s+/i,' يبدأ بعد نحو ');
      }
      return output;
    }
    if(type==='admin_report'){
      output.title='تم استلام بلاغ جديد';
      return output;
    }
    if(type==='admin_gallery_submission'){
      output.title='مراجعة صورة جديدة في المعرض';
      const submitted=capture(body,/^(.+?)\s+submitted a new image to the Gallery\.?$/i);
      if(submitted)output.body='قدّم '+submitted[1]+' صورة جديدة للمعرض.';
      return output;
    }
    if(/^Open the Circle chat to see the latest messages\.?$/i.test(body)){
      output.body='افتح محادثة المجتمع لعرض أحدث الرسائل.';
      return output;
    }
    if(/^New Circle$/i.test(title))output.title='مجتمع جديد';
    if(/^New like on your article$/i.test(title))output.title='إعجاب جديد على مقالك';
    if(/^New article comment$/i.test(title))output.title='تعليق جديد على مقالك';
    if(/^New report received$/i.test(title))output.title='تم استلام بلاغ جديد';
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
    const selector='.notification-snippet,.notification-row p,.thread-list .thread small,.post h3,.post > p,.post-person small,.profile-bio,.user-bio,.person-interests,.article-copy h3,.article-copy > p,.reader-body,.message-text,.chat-message .bubble,.comment-body,.comment-text,.article-comment-body';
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
