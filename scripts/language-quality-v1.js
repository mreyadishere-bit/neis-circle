/* NEIS Circle language quality layer — reversible UI localization and safe text direction. */
(function(){
  'use strict';
  if(window.__NEIS_LANGUAGE_QUALITY_V1)return;
  window.__NEIS_LANGUAGE_QUALITY_V1=true;

  const EXTRA_AR={
    'English':'الإنجليزية','Arabic':'العربية','Study':'الدراسة','Timetable':'الجدول الدراسي',
    'Connections':'العلاقات','More':'المزيد','Search':'بحث','People':'الأشخاص','Students':'الطلاب',
    'No results':'لا توجد نتائج','No results found':'لم يتم العثور على نتائج','No matching conversations':'لا توجد محادثات مطابقة',
    'No posts yet':'لا توجد منشورات بعد','No articles yet':'لا توجد مقالات بعد','No articles found':'لم يتم العثور على مقالات',
    'No opportunities yet':'لا توجد فرص بعد','No notifications yet':'لا توجد إشعارات بعد','No messages yet':'لا توجد رسائل بعد',
    'Create':'إنشاء','Join':'انضمام','Leave':'مغادرة','Open':'فتح','Close':'إغلاق','Done':'تم',
    'Cancel':'إلغاء','Delete':'حذف','Edit':'تعديل','Save':'حفظ','Share':'مشاركة','Copy link':'نسخ الرابط',
    'Refresh':'تحديث','Retry':'إعادة المحاولة','Loading…':'جارٍ التحميل…','Loading...':'جارٍ التحميل…',
    'Sign in':'تسجيل الدخول','Sign out':'تسجيل الخروج','Continue':'متابعة','Settings':'الإعدادات',
    'Account':'الحساب','Profile':'الملف الشخصي','Your profile':'ملفك الشخصي','Your connections':'علاقاتك',
    'View profile':'عرض الملف الشخصي','Follow':'متابعة','Following':'تتم المتابعة','Unfollow':'إلغاء المتابعة',
    'Block':'حظر','Unblock':'إلغاء الحظر','Report':'إبلاغ','Send':'إرسال','Reply':'رد','Replies':'الردود',
    'Like':'إعجاب','Helpful':'مفيد','Comment':'تعليق','Comments':'التعليقات','Write a comment…':'اكتب تعليقًا…',
    'Write a message…':'اكتب رسالة…','Send message':'إرسال رسالة','Online':'متصل','Offline':'غير متصل',
    'Active now':'نشط الآن','Active recently':'نشط مؤخرًا','Start a conversation':'ابدأ محادثة',
    'Type a message…':'اكتب رسالة…','Message sent':'تم إرسال الرسالة','New message':'رسالة جديدة',
    'Notifications':'الإشعارات','Mark all as read':'تحديد الكل كمقروء','Clear all':'مسح الكل',
    'Filter':'تصفية','Sort':'ترتيب','Newest':'الأحدث','Oldest':'الأقدم','Latest':'الأحدث',
    'For you':'مناسب لك','Questions':'الأسئلة','Resources':'المصادر','Competitions':'المسابقات',
    'Ending soon':'تنتهي قريبًا','Categories':'التصنيفات','Apply now':'قدّم الآن','Register':'سجّل',
    'Participants':'المشاركون','Members':'الأعضاء','members':'أعضاء','students':'طلاب','Posts':'المنشورات',
    'Account, appearance, language and privacy.':'الحساب والمظهر واللغة والخصوصية.',
    'Appearance':'المظهر','Language':'اللغة','Light':'فاتح','Dark':'داكن','Custom':'مخصص',
    'Theme':'السمة','Privacy':'الخصوصية','About':'حول','Notification settings':'إعدادات الإشعارات',
    'Push & preferences':'الإشعارات والتفضيلات','Read article':'اقرأ المقال','Read more':'اقرأ المزيد',
    'Write article':'اكتب مقالًا','Publish article':'نشر المقال','Draft':'مسودة','Published':'منشور',
    'Pending review':'قيد المراجعة','Article preview':'معاينة المقال','English editor':'المحرر الإنجليزي',
    'Arabic editor':'المحرر العربي','Title':'العنوان','Details':'التفاصيل','Excerpt':'مقتطف',
    'Cover image':'صورة الغلاف','Author':'الكاتب','Writer':'المؤلف','Edit article':'تعديل المقال',
    'Save draft':'حفظ كمسودة','Photograph':'تصوير فوتوغرافي','Art':'فن','Gallery':'المعرض',
    'Image':'الصورة','Images':'الصور','Add image':'إضافة صورة','Upload image':'رفع صورة',
    'Image display':'طريقة عرض الصورة','Fit':'احتواء','Fill':'ملء','Choose file':'اختر ملفًا',
    'Type':'النوع','Circle':'المجتمع','Choose':'اختر','Choose branch':'اختر الفرع',
    'Full name':'الاسم الكامل','Username':'اسم المستخدم','Grade':'الصف','Branch':'الفرع',
    'Campus':'الحرم المدرسي','Bio':'نبذة','Interests':'الاهتمامات','Name':'الاسم',
    'Administrator':'مسؤول','Student':'طالب','Graduate':'خريج','Undergraduate':'طالب جامعي',
    'Save profile':'حفظ الملف الشخصي','Update profile':'تحديث الملف الشخصي',
    'Search people, posts, circles…':'ابحث عن طلاب أو منشورات أو مجتمعات…',
    'Search articles…':'ابحث في المقالات…','Search connections…':'ابحث في العلاقات…',
    'Search your Circles…':'ابحث في مجتمعاتك…','No connections found':'لا توجد علاقات',
    'No joined Circles found':'لا توجد مجتمعات منضم إليها','Try another name.':'جرّب اسمًا آخر.',
    'Try another search.':'جرّب بحثًا آخر.','Try another search or filter.':'جرّب بحثًا أو فلترًا آخر.',
    'Change the filter or search phrase.':'غيّر الفلتر أو عبارة البحث.',
    'Share with NEIS Circle':'شارك مع NEIS Circle','Share post':'مشاركة المنشور',
    'Share article':'مشاركة المقال','Copy link':'نسخ الرابط','Send':'إرسال',
    'No replies yet':'لا توجد ردود بعد','Start a useful discussion.':'ابدأ نقاشًا مفيدًا.',
    'Add a useful reply…':'أضف ردًا مفيدًا…','Reply added.':'تمت إضافة الرد.',
    'Article published':'تم نشر المقال','Draft saved':'تم حفظ المسودة',
    'Published successfully.':'تم النشر بنجاح.','Profile updated.':'تم تحديث الملف الشخصي.',
    'Signed out safely.':'تم تسجيل الخروج بأمان.','Your library':'مكتبتك',
    'Your library is quiet':'مكتبتك فارغة','Everything useful you saved for later.':'كل ما حفظته للرجوع إليه لاحقًا.',
    'Opportunity board':'لوحة الفرص','Community gallery':'معرض المجتمع',
    'Student journal':'مجلة الطلاب','Admin workspace':'مساحة الإدارة',
    'Private admin workspace':'مساحة الإدارة الخاصة','Members & branches':'الأعضاء والفروع',
    'Moderation queue':'قائمة المراجعة','Technical settings':'الإعدادات التقنية',
    'Your private control room.':'لوحة التحكم الخاصة بك.',
    'View all':'عرض الكل','See all':'عرض الكل','All':'الكل','Featured':'مميز','Mine':'مشاركاتي',
    'Feature':'تمييز','Unfeature':'إلغاء التمييز','Approve':'موافقة','Reject':'رفض',
    'Submit':'إرسال','Submit request':'إرسال الطلب','Send for review':'إرسال للمراجعة',
    'Cancel request':'إلغاء الطلب','Search this section':'ابحث في هذا القسم',
    'No students match':'لا يوجد طلاب مطابقون','No circles match':'لا توجد مجتمعات مطابقة',
    'No saved items match':'لا توجد عناصر محفوظة مطابقة','No gallery items yet':'لا توجد صور بعد',
    'Share the first meaningful visual story.':'شارك أول قصة بصرية مفيدة.',
    'Students active today':'طلاب نشطون اليوم','Your signal':'مستوى اكتمال ملفك',
    'Complete your profile to improve your matches.':'أكمل ملفك لتحسين النتائج المقترحة لك.',
    'Open threads':'نقاشات مفتوحة','Coming up':'قريبًا','People worth knowing':'طلاب يستحقون التعرف عليهم',
    'A better student network starts with you.':'شبكة طلاب أفضل تبدأ بك.',
    'Sign in before entering the student network.':'سجّل الدخول قبل دخول شبكة الطلاب.',
    'Create your account':'أنشئ حسابك','Welcome back':'مرحبًا بعودتك',
    'Continue with Google':'المتابعة باستخدام Google','Create account with Google':'إنشاء حساب باستخدام Google',
    'Preparing your account…':'جارٍ تجهيز حسابك…','Could not connect. Please refresh the page.':'تعذر الاتصال. حدّث الصفحة وحاول مرة أخرى.',
    'Connection problem. Check your internet and try again.':'مشكلة في الاتصال. تحقق من الإنترنت وحاول مرة أخرى.',
    'Something went wrong. Please try again.':'حدث خطأ. حاول مرة أخرى.',
    'The item was deleted.':'تم حذف العنصر.','Changes saved.':'تم حفظ التغييرات.',
    'Yesterday':'أمس','Today':'اليوم','Tomorrow':'غدًا','Sunday':'الأحد','Monday':'الاثنين',
    'Tuesday':'الثلاثاء','Wednesday':'الأربعاء','Thursday':'الخميس','Friday':'الجمعة','Saturday':'السبت',
    'January':'يناير','February':'فبراير','March':'مارس','April':'أبريل','May':'مايو','June':'يونيو',
    'July':'يوليو','August':'أغسطس','September':'سبتمبر','October':'أكتوبر','November':'نوفمبر','December':'ديسمبر'
  };

  const base=window.NEIS_UI_AR_TRANSLATIONS||{};
  const enToAr=Object.assign(Object.create(null),base,EXTRA_AR);
  const arToEn=Object.create(null);
  for(const [en,ar] of Object.entries(base)){
    if(ar && ar!==en && !arToEn[ar])arToEn[ar]=en;
  }
  for(const [en,ar] of Object.entries(EXTRA_AR)){
    if(ar && ar!==en)arToEn[ar]=en;
  }
  // Resolve a few intentional duplicate labels when switching back to English.
  Object.assign(arToEn,{
    'محفوظ':'Saved','الأحدث':'Latest','المعرض':'Gallery','الإدارة':'Admin',
    'الرسائل':'Messages','المجتمعات':'Circles','الملف الشخصي':'Profile'
  });

  const protectedSelector=[
    '[data-user-content]','.post h3','.post > p','.post-person',
    '.message-text','.chat-message','.bubble','.reader-body','.article-reader-body',
    '.rich-editor','.gallery-copy h3','.gallery-copy > p',
    '.article-copy h3','.article-copy > p','.thread-list b','.thread-list small',
    '.chat-head b','.profile-name','.user-name','.author-copy b'
  ].join(',');
  const isProtected=el=>!!el?.closest?.(protectedSelector);
  const lang=()=>typeof state!=='undefined'&&state.lang==='ar'?'ar':'en';

  function translateValue(value,language){
    const raw=String(value??''),trim=raw.trim();
    if(!trim)return raw;
    let translated=language==='ar'?enToAr[trim]:arToEn[trim];
    if(!translated && language==='ar'){
      let m=trim.match(/^Grade\s+(10|11|12)$/i);
      if(m)translated='الصف '+m[1];
      m=trim.match(/^(\d+)\s+members?$/i);
      if(m)translated=m[1]+' أعضاء';
      m=trim.match(/^(\d+)\s+students?$/i);
      if(m)translated=m[1]+' طلاب';
      m=trim.match(/^(\d+)\s+posts?$/i);
      if(m)translated=m[1]+' منشورات';
      m=trim.match(/^(\d+)\s+comments?$/i);
      if(m)translated=m[1]+' تعليقات';
      m=trim.match(/^(\d+)\s+connections?$/i);
      if(m)translated=m[1]+' علاقات';
    }else if(!translated && language==='en'){
      let m=trim.match(/^الصف\s+(10|11|12)$/);
      if(m)translated='Grade '+m[1];
    }
    if(!translated)return raw;
    const leading=raw.match(/^\s*/)?.[0]||'',trailing=raw.match(/\s*$/)?.[0]||'';
    return leading+translated+trailing;
  }

  function applyToElement(el){
    if(!(el instanceof Element)||isProtected(el))return;
    for(const attribute of ['placeholder','title','aria-label']){
      if(!el.hasAttribute(attribute))continue;
      const current=el.getAttribute(attribute),next=translateValue(current,lang());
      if(next!==current)el.setAttribute(attribute,next);
    }
    if(el.matches('input,textarea,[contenteditable="true"]')){
      const type=(el.getAttribute('type')||'text').toLowerCase();
      if(!['email','url','tel','password','number','date','datetime-local','time'].includes(type)&&!el.hasAttribute('dir')){
        el.setAttribute('dir','auto');
      }
    }
  }

  function applyTextNode(node){
    const parent=node.parentElement;
    if(!parent||isProtected(parent)||parent.closest('script,style,noscript,textarea,option[data-user-content]'))return;
    const next=translateValue(node.nodeValue,lang());
    if(next!==node.nodeValue)node.nodeValue=next;
  }

  function applyAll(root=document.body){
    if(!root)return;
    if(root.nodeType===Node.TEXT_NODE){applyTextNode(root);return;}
    const start=root instanceof Element?root:document.body;
    if(start instanceof Element)applyToElement(start);
    const walker=document.createTreeWalker(start,NodeFilter.SHOW_TEXT);
    let node;
    while((node=walker.nextNode()))applyTextNode(node);
    if(start.querySelectorAll){
      start.querySelectorAll('*').forEach(applyToElement);
    }
  }

  function syncDirection(){
    const language=lang(),root=document.documentElement;
    root.lang=language;root.dir=language==='ar'?'rtl':'ltr';
    if(document.body)document.body.classList.toggle('rtl',language==='ar');
  }

  let scheduled=false;
  function schedule(){
    if(scheduled)return;
    scheduled=true;
    Promise.resolve().then(()=>{
      scheduled=false;
      syncDirection();
      applyAll();
    });
  }

  const oldRender=window.render;
  if(typeof oldRender==='function'&&!oldRender.__neisLanguageQuality){
    const wrapped=function(...args){
      const result=oldRender.apply(this,args);
      schedule();
      return result;
    };
    wrapped.__neisLanguageQuality=true;
    window.render=wrapped;
  }
  const oldPrefs=window.applyPrefs;
  if(typeof oldPrefs==='function'&&!oldPrefs.__neisLanguageQuality){
    const wrapped=function(...args){
      const result=oldPrefs.apply(this,args);
      schedule();
      return result;
    };
    wrapped.__neisLanguageQuality=true;
    window.applyPrefs=wrapped;
  }

  syncDirection();
  applyAll();
  const observer=new MutationObserver(records=>{
    for(const record of records){
      if(record.type==='characterData')applyTextNode(record.target);
      else if(record.type==='attributes')applyToElement(record.target);
      else record.addedNodes.forEach(node=>applyAll(node));
    }
  });
  if(document.body)observer.observe(document.body,{
    subtree:true,childList:true,characterData:true,attributes:true,
    attributeFilter:['placeholder','title','aria-label']
  });
  window.NEISLanguageQuality={
    apply:applyAll,
    get language(){return lang()},
    translate:(value)=>translateValue(value,lang())
  };
})();
