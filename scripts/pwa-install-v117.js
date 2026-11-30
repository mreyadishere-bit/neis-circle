/* NEIS Circle PWA — install flow, web push, and browser/system theme sync. */
(function(){
  'use strict';

  const VAPID_PUBLIC_KEY='BKPTZrkpcjMsJHXVOCnZHW-ht94oEPCIvZ8HMu65tQEnfjhoi5-HdBODDt1iNVBFIgsZoyMwXQxQJLJ62ZQoWYw';
  let deferredInstallPrompt=null;
  let serviceWorkerRegistration=null;
  let signOutHookInstalled=false;
  let authPushHookInstalled=false;
  let pushHealthPromise=null;
  let lastPushHealthAt=0;
  let lastPushHealthFailedAt=0;
  function pushWithTimeout(promise,label,ms=10000){
    let timer;
    return Promise.race([
      Promise.resolve(promise),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('push_'+label+'_timeout')),ms);})
    ]).finally(()=>clearTimeout(timer));
  }
  function pushFailure(error,notify){
    console.warn('[NEIS web push]',error?.message||error);
    if(notify&&typeof toast==='function')toast(lang(
      'Could not connect notifications. Try again or check site permissions.',
      'تعذر توصيل الإشعارات. حاول مرة أخرى أو راجع أذونات الموقع.'
    ));
  }


  const lang=(en,arText)=>{
    try{return typeof state!=='undefined'&&state.lang==='ar'?arText:en}catch(_){return en}
  };

  function isStandalone(){
    return window.matchMedia?.('(display-mode: standalone)')?.matches===true ||
      window.navigator.standalone===true;
  }

  function base64UrlToUint8Array(value){
    const padding='='.repeat((4-value.length%4)%4);
    const base64=(value+padding).replace(/-/g,'+').replace(/_/g,'/');
    const raw=atob(base64);
    return Uint8Array.from([...raw].map(ch=>ch.charCodeAt(0)));
  }

  function syncThemeChrome(){
    try{
      const root=document.documentElement;
      const style=getComputedStyle(root);
      const theme=(root.dataset.theme||localStorage.getItem('neis-theme')||'light').toLowerCase();
      const background=(style.getPropertyValue('--paper')||'').trim() || (theme==='dark'?'#0d1512':'#f3f6f2');
      let meta=document.querySelector('meta[name="theme-color"]');
      if(!meta){
        meta=document.createElement('meta');
        meta.name='theme-color';
        document.head.appendChild(meta);
      }
      meta.content=background;

      let scheme=document.querySelector('meta[name="color-scheme"]');
      if(!scheme){
        scheme=document.createElement('meta');
        scheme.name='color-scheme';
        document.head.appendChild(scheme);
      }
      scheme.content=theme==='dark'?'dark':'light';
      root.style.colorScheme=theme==='dark'?'dark':'light';
      document.body?.style.setProperty('background-color',background);
    }catch(_){}
  }

  async function registerServiceWorker(){
    if(!('serviceWorker' in navigator))return null;
    try{
      const migrationKey='neis-pwa-sw-migrated-v6';
      if(localStorage.getItem(migrationKey)!=='1'){
        const registrations=await navigator.serviceWorker.getRegistrations();
        for(const reg of registrations){
          try{await reg.unregister()}catch(_){}
        }
        localStorage.setItem(migrationKey,'1');
      }
      serviceWorkerRegistration=await pushWithTimeout(navigator.serviceWorker.register('/neis-pwa-sw.js?v=15',{scope:'/'}),'worker_register',10000);
      serviceWorkerRegistration.update().catch(()=>{});
      navigator.serviceWorker.ready.then(reg=>{
        serviceWorkerRegistration=reg;
        reg.update().catch(()=>{});
        if(('Notification' in window)&&Notification.permission==='granted'){
          setTimeout(()=>{ensureWebPush(false).catch(()=>{})},300);
        }
      }).catch(()=>{});
      return serviceWorkerRegistration;
    }catch(error){
      console.error('[NEIS PWA service worker]',error);
      return null;
    }
  }

  // Only mobile and tablet browsers need the in-feed installation card.
  // Desktop web browsers still keep all other PWA/notification functionality.
  function isMobileOrTabletBrowser(){
    const ua=navigator.userAgent||'';
    const handheld=/Android|iPad|iPhone|iPod|Mobile|Tablet|Silk|Kindle/i.test(ua);
    const ipadDesktopUA=/Macintosh/i.test(ua)&&navigator.maxTouchPoints>1;
    const windowsTouchTablet=/Windows/i.test(ua)&&navigator.maxTouchPoints>1&&
      window.matchMedia?.('(pointer: coarse)')?.matches===true;
    return handheld||ipadDesktopUA||windowsTouchTablet;
  }
  const showInstallCardOnThisDevice=isMobileOrTabletBrowser();
  document.documentElement.classList.toggle('neis-desktop-browser',!showInstallCardOnThisDevice);
  function updateInstallUI(){
    const installed=isStandalone();
    const hideInstallCard=installed||!showInstallCardOnThisDevice;
    document.querySelectorAll('[data-pwa-install-card]').forEach(card=>{
      card.classList.toggle('hidden',hideInstallCard);
    });
    document.querySelectorAll('[data-pwa-install]').forEach(button=>{
      if(installed){
        button.disabled=true;
        button.textContent=lang('Installed','مثبّت');
      }else if(deferredInstallPrompt){
        button.disabled=false;
        button.textContent=lang('Install app','تثبيت التطبيق');
      }else{
        button.disabled=false;
        button.textContent=lang('Add to Home Screen','إضافة للشاشة الرئيسية');
      }
    });
  }

  async function installPwa(){
    if(isStandalone()){
      if(typeof toast==='function')toast(lang('NEIS Circle is already installed.','NEIS Circle مثبت بالفعل.'));
      return;
    }
    if(deferredInstallPrompt){
      const prompt=deferredInstallPrompt;
      deferredInstallPrompt=null;
      await prompt.prompt();
      const result=await prompt.userChoice.catch(()=>null);
      updateInstallUI();
      if(result?.outcome==='accepted'){
        updateInstallUI();
        if(typeof toast==='function')toast(lang('NEIS Circle installed.','تم تثبيت NEIS Circle.'));
      }
      return;
    }
    if(typeof toast==='function'){
      toast(lang('Open your browser menu and choose “Install app” or “Add to Home screen”.','افتح قائمة المتصفح واختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».'));
    }
  }

  async function currentSubscription(){
    const registration=serviceWorkerRegistration||await registerServiceWorker();
    if(!registration?.pushManager)return null;
    return registration.pushManager.getSubscription();
  }

  async function rememberSubscriptionInWorker(subscription){
    if(!subscription)return;
    try{
      const registration=serviceWorkerRegistration||await navigator.serviceWorker.ready;
      const target=registration?.active||navigator.serviceWorker.controller;
      target?.postMessage?.({type:'NEIS_PUSH_SUBSCRIPTION',subscription:subscription.toJSON()});
    }catch(_){}
  }

  async function serverSubscriptionStatus(subscription){
    if(!subscription||!(typeof sb!=='undefined'?sb:null))return 'unknown';
    const {data,error}=await pushWithTimeout(sb.rpc('get_web_push_subscription_status',{endpoint_input:subscription.endpoint}),'subscription_status_rpc',8000);
    if(error){
      console.warn('[NEIS web push status]',error);
      return 'unknown';
    }
    return String(data||'missing');
  }

  async function registerSubscriptionWithServer(subscription){
    if(!subscription||!(typeof sb!=='undefined'?sb:null))return false;
    const json=subscription.toJSON();
    const {error}=await pushWithTimeout(sb.rpc('register_web_push_subscription',{
      endpoint_input:subscription.endpoint,
      p256dh_input:json.keys?.p256dh||'',
      auth_input:json.keys?.auth||'',
      user_agent_input:navigator.userAgent||''
    }),'register_rpc',10000);
    if(error){
      console.error('[NEIS web push registration]',error);
      return false;
    }
    await rememberSubscriptionInWorker(subscription);
    // Restore this browser's own settings when a push endpoint is registered/refreshed.
    const local=localDevicePushSettings();
    if(Object.keys(local).length){
      await pushWithTimeout(sb.rpc('set_web_push_device_preferences',{endpoint_input:subscription.endpoint,preferences_input:local}),'push_preferences',7000).catch(error=>console.warn('[NEIS push settings]',error));
    }
    lastPushHealthAt=Date.now();
    return true;
  }


  async function ensureWebPush(requestPermission,renewSubscription=false){
    if(!('Notification' in window)||!('PushManager' in window)||!('serviceWorker' in navigator)){
      if(requestPermission&&typeof toast==='function')toast(lang(
        'For iPhone notifications, add NEIS Circle to the Home Screen in Safari and open the installed app (iOS 16.4+). On Android, use a browser that supports Web Push.',
        'لاستقبال الإشعارات على الآيفون، أضف NEIS Circle للشاشة الرئيسية من Safari وافتح التطبيق المثبّت (iOS 16.4 أو أحدث). على أندرويد استخدم متصفحًا يدعم Web Push.'
      ));
      return false;
    }
    if(!(typeof sb!=='undefined'?sb:null)){
      if(requestPermission&&typeof toast==='function')toast(lang('Sign in first to enable notifications.','سجّل الدخول أولًا لتفعيل الإشعارات.'));
      return false;
    }

    // Keep the browser's transient user activation: do not await Auth or
    // Service Worker registration BEFORE requesting permission in this click.
    let permission=Notification.permission;
    try{
      if(permission==='default'&&requestPermission){
        permission=await pushWithTimeout(Notification.requestPermission(),'browser_permission',20000);
      }
      if(permission!=='granted'){
        if(requestPermission&&typeof toast==='function')toast(permission==='denied'
          ?lang('Notifications are blocked. Enable them from browser settings.','الإشعارات محظورة. فعّلها من إعدادات المتصفح.')
          :lang('Allow notifications to receive alerts.','اسمح بالإشعارات لاستقبال التنبيهات.'));
        return false;
      }
      const {data}=await pushWithTimeout(sb.auth.getSession(),'auth_session',7000);
      if(!data?.session?.user){
        if(requestPermission&&typeof toast==='function')toast(lang('Sign in first to enable notifications.','سجّل الدخول أولًا لتفعيل الإشعارات.'));
        return false;
      }
      const registration=serviceWorkerRegistration||await pushWithTimeout(registerServiceWorker(),'worker_ready',12000);
      if(!registration?.pushManager)throw new Error('push_worker_unavailable');
      let subscription=await pushWithTimeout(registration.pushManager.getSubscription(),'get_subscription',8000);
      let mustRenew=renewSubscription;
      if(subscription&&!mustRenew){
        // Edge may retain an endpoint generated for an old VAPID identity.
        const actualKey=subscription.options?.applicationServerKey;
        const expectedKey=base64UrlToUint8Array(VAPID_PUBLIC_KEY);
        if(actualKey){
          const actual=new Uint8Array(actualKey);
          mustRenew=actual.length!==expectedKey.length||actual.some((byte,i)=>byte!==expectedKey[i]);
        }
        if(!mustRenew){
          const serverStatus=await serverSubscriptionStatus(subscription);
          mustRenew=serverStatus==='disabled';
        }
      }
      if(subscription&&mustRenew){
        const unsubscribed=await pushWithTimeout(subscription.unsubscribe(),'unsubscribe',8000);
        if(!unsubscribed)throw new Error('push_unsubscribe_failed');
        subscription=null;
      }
      if(!subscription){
        subscription=await pushWithTimeout(registration.pushManager.subscribe({
          userVisibleOnly:true,
          applicationServerKey:base64UrlToUint8Array(VAPID_PUBLIC_KEY)
        }),'browser_subscribe',15000);
      }
      const registered=await pushWithTimeout(registerSubscriptionWithServer(subscription),'save_subscription',12000);
      if(!registered){
        if(requestPermission&&typeof toast==='function')toast(lang('Could not save notification subscription. Please retry.','تعذر حفظ اشتراك الإشعارات. حاول مجددًا.'));
        return false;
      }
      const verified=await serverSubscriptionStatus(subscription);
      if(verified!=='enabled')throw new Error('push_server_verification_'+verified);
      lastPushHealthAt=Date.now();
      lastPushHealthFailedAt=0;
      if(requestPermission&&typeof toast==='function')toast(lang('Notifications enabled.','تم تفعيل الإشعارات.'));
      return true;
    }catch(error){
      lastPushHealthFailedAt=Date.now();
      pushFailure(error,requestPermission);
      return false;
    }
  }

  async function ensurePushHealth(force=false){
    if(!('Notification' in window)||Notification.permission!=='granted')return false;
    const now=Date.now();
    if(!force&&lastPushHealthAt&&now-lastPushHealthAt<60000)return true;
    if(!force&&lastPushHealthFailedAt&&now-lastPushHealthFailedAt<120000)return false;
    if(pushHealthPromise)return pushHealthPromise;
    pushHealthPromise=ensureWebPush(false).finally(()=>{pushHealthPromise=null});
    return pushHealthPromise;
  }

  function refreshNotificationsNow(){
    try{
      window.NEISNotificationRuntime?.refresh?.(true,{force:true});
    }catch(_){}
  }

  function recoverNotificationDelivery(force=false){
    if(('Notification' in window)&&Notification.permission==='granted')ensurePushHealth(force).catch(()=>{});
    refreshNotificationsNow();
  }

  async function disableWebPush(){
    try{
      const subscription=await currentSubscription();
      if(!subscription)return true;
      if((typeof sb!=='undefined'?sb:null)&&(typeof authUser!=='undefined'?authUser:null)){
        await sb.rpc('disable_web_push_subscription',{endpoint_input:subscription.endpoint});
      }
      await subscription.unsubscribe().catch(()=>{});
      return true;
    }catch(error){
      console.error('[NEIS web push disable]',error);
      return false;
    }
  }

  // Notification settings are local to this browser and its push endpoint, not global user preferences.
  const devicePushPreferenceKeys=['direct_messages','post_comments_replies','article_comments_replies','post_likes','article_likes','comment_reactions','new_posts','new_articles','new_circles','circle_posts','circle_messages','circle_meetings','circle_membership','followers','timetable_reminders','sound'];
  function devicePushSettingsKey(){
    return 'neis-device-push-prefs-v1:'+String((typeof authUser!=='undefined'&&authUser?.id)||'guest');
  }
  function localDevicePushSettings(){
    try{
      const value=JSON.parse(localStorage.getItem(devicePushSettingsKey())||'{}');
      return value&&typeof value==='object'?value:{};
    }catch(_){return {}}
  }
  async function saveDevicePushSettings(values){
    const prefs={};
    devicePushPreferenceKeys.forEach(key=>{prefs[key]=values[key]!==false});
    try{localStorage.setItem(devicePushSettingsKey(),JSON.stringify(prefs))}catch(_){}
    // Sound belongs to this browser, not a Push subscription on the server.
    window.NEISNotificationRuntime?.setDeviceSoundEnabled?.(prefs.sound);
    if(('Notification' in window)&&Notification.permission==='granted')await ensureWebPush(false);
    const sub=await currentSubscription();
    if(sub&&typeof sb!=='undefined'&&sb){
      const {data,error}=await sb.rpc('set_web_push_device_preferences',{endpoint_input:sub.endpoint,preferences_input:prefs});
      if(error||data!==true)throw error||new Error('Could not save device preferences');
    }
    return prefs;
  }
  async function loadDevicePushSettings(){
    const local=localDevicePushSettings();
    const sub=await currentSubscription().catch(()=>null);
    if(!sub)return local;
    const {data,error}=await sb.rpc('get_web_push_device_preferences',{endpoint_input:sub.endpoint});
    if(error)return local;
    const remote=data&&typeof data==='object'?data:{};
    // Local values take priority when first binding a new push subscription.
    if(Object.keys(local).length && !Object.keys(remote).length){
      await sb.rpc('set_web_push_device_preferences',{endpoint_input:sub.endpoint,preferences_input:local});
      return local;
    }
    // Remote Push settings must not undo a local preference after a previous
    // registration or migration. In-app chimes still work without Web Push.
    const merged={...remote,...local};
    const uid=String((typeof authUser!=='undefined'&&authUser?.id)||'guest');
    const explicitSound=localStorage.getItem('neis-local-notification-sound-v1:'+uid);
    if(explicitSound==='on')merged.sound=true;
    else if(explicitSound==='off')merged.sound=false;
    try{localStorage.setItem(devicePushSettingsKey(),JSON.stringify(merged))}catch(_){}
    return merged;
  }

  async function openPwaNotificationSettings(){
    if(!(typeof authUser!=='undefined'?authUser:null)||!(typeof sb!=='undefined'?sb:null)){
      if(typeof toast==='function')toast(lang('Sign in first.','سجّل الدخول أولًا.'));
      return;
    }
    const prefs=await loadDevicePushSettings();
    const notificationPermission=('Notification' in window)?Notification.permission:'unsupported';
    const row=(key,en,arText)=>`<label class="account-row" style="cursor:pointer"><span><b>${lang(en,arText)}</b></span><input type="checkbox" data-pwa-push-pref="${key}" ${prefs[key]!==false?'checked':''}></label>`;

    openModal(`
      <div class="modal-head">
        <div>
          <h2>${lang('Notifications','الإشعارات')}</h2>
          <p>${lang('Choose what NEIS Circle may notify you about on this device.','اختر أنواع الإشعارات التي تريد استقبالها على هذا الجهاز.')}</p>
        </div>
        <button class="close" data-close>×</button>
      </div>
      <div class="account-menu">
        ${row('direct_messages','Direct messages','الرسائل الخاصة')}
        ${row('post_comments_replies','Post comments & replies','تعليقات وردود المنشورات')}
        ${row('article_comments_replies','Article comments & replies','تعليقات وردود المقالات')}
        ${row('post_likes','Likes on your posts','الإعجابات على منشوراتك')}
        ${row('article_likes','Likes on your articles','الإعجابات على مقالاتك')}
        ${row('comment_reactions','Likes & hearts on comments','الإعجابات والقلوب على التعليقات')}
        ${row('new_posts','New public posts','المنشورات العامة الجديدة')}
        ${row('new_articles','New articles','المقالات الجديدة')}
        ${row('new_circles','New Circles','المجتمعات الجديدة')}
        ${row('circle_posts','New posts in your Circles','منشورات جديدة في مجتمعاتك')}
        ${row('circle_messages','Circle chat messages','رسائل دردشة المجتمعات')}
        ${row('circle_meetings','Circle meetings','اجتماعات المجتمعات')}
        ${row('circle_membership','Circle membership updates','تحديثات عضوية المجتمعات')}
        ${row('followers','New followers','المتابعون الجدد')}
        ${row('timetable_reminders','Timetable reminders','تذكيرات الجدول')}
        ${row('sound','Notification sound','صوت الإشعارات')}
      </div>
      <div class="modal-actions pwa-notification-actions">
        <button type="button" class="secondary" data-pwa-toggle-all></button>
        <p data-pwa-push-health role="status" style="margin:4px 0;font-size:12px;line-height:1.5"></p>
        <button type="button" class="secondary" data-test-system-notification>${lang('Test device notification','اختبار إشعار الجهاز')}</button>
        <button type="button" class="secondary" data-pwa-repair-push>${lang('Repair background notifications','إصلاح إشعارات الخلفية')}</button>
        <button type="button" class="secondary" data-test-notification-sound>${lang('Test sound','اختبار الصوت')}</button>
        <button type="button" class="secondary" data-test-incoming-alert>${lang('Test incoming alert','اختبار تنبيه رسالة واردة')}</button>
        <p data-incoming-audio-diagnostic style="margin:6px 0;font-size:12px;opacity:.85"></p>
        <button type="button" class="secondary" data-pwa-notification-permission>${notificationPermission==='granted'?lang('Notifications enabled','الإشعارات مفعلة'):lang('Enable notifications','تفعيل الإشعارات')}</button>
        <button type="button" class="primary" data-save-pwa-push>${lang('Save','حفظ')}</button>
      </div>
    `);

    const health=document.querySelector('[data-pwa-push-health]');
    async function checkDesktopPushHealth(){
      if(!health?.isConnected)return;
      if(!('Notification' in window)||Notification.permission!=='granted'){
        health.textContent=lang('Desktop alerts are blocked or not enabled in this browser.',
          'إشعارات سطح المكتب غير مفعلة أو محظورة في هذا المتصفح.');
        return;
      }
      health.textContent=lang('Checking background push subscription…','جاري فحص اشتراك إشعارات الخلفية…');
      try{
        const sub=await pushWithTimeout(currentSubscription(),'desktop_subscription',8000);
        const status=sub?await serverSubscriptionStatus(sub):'missing';
        health.textContent= status==='active'||status==='enabled'||status==='registered'
          ?lang('Subscription registered. For closed-app alerts, enable Edge background apps and Windows notification banners. Test using a real message from another account.',
                'الإشعارات مسموحة والاشتراك مسجل. قد تمنع إعدادات عدم الإزعاج في ويندوز ظهور التنبيه.')
          :sub&&status==='unknown'
            ?lang('Browser subscription exists, but server delivery could not be verified. Use Repair background notifications.',
                  'يوجد اشتراك في المتصفح لكن لم يمكن التحقق من وصوله للسيرفر. استخدم إصلاح إشعارات الخلفية.')
            :lang('Background push subscription is missing or disabled. Click Repair background notifications.',
                  'اشتراك إشعارات الخلفية غير موجود أو معطل. اضغط إصلاح إشعارات الخلفية.');
      }catch(_){
        health.textContent=lang('Could not check push delivery. Please retry.','تعذر فحص الإشعارات. حاول مرة أخرى.');
      }
    }
    void checkDesktopPushHealth();
    const repair=document.querySelector('[data-pwa-repair-push]');
    if(repair)repair.onclick=async()=>{
      repair.disabled=true;
      try{
        const ok=await ensureWebPush(true,true);
        if(typeof toast==='function')toast(ok
          ?lang('Background push registered successfully.','تم تسجيل اشتراك إشعارات الخلفية بنجاح.')
          :lang('Could not register background push. Check browser and Windows permissions.','تعذر تسجيل الإشعارات. افحص أذونات المتصفح وويندوز.'));
      }finally{repair.disabled=false;await checkDesktopPushHealth()}
    };
    const testSystem=document.querySelector('[data-test-system-notification]');
    if(testSystem)testSystem.onclick=async()=>{
      testSystem.disabled=true;
      try{
        if(!('Notification' in window)||Notification.permission!=='granted'){
          if(typeof toast==='function')toast(lang('Enable notifications first.','فعّل الإشعارات أولًا.'));return;
        }
        const reg=serviceWorkerRegistration||await navigator.serviceWorker.ready;
        await reg.showNotification('NEIS Circle', {
          body:lang('Windows notification test — if this appears, system notifications are working.','اختبار إشعارات ويندوز — إذا ظهر التنبيه فإشعارات النظام تعمل.'),
          icon:'/assets/email-logo.png',badge:'/assets/notification-badge.png?v=2',
          tag:'neis-desktop-notification-test',data:{route:'notifications'},
          silent:false,renotify:true
        });
        if(typeof toast==='function')toast(lang('Test notification sent to Windows.','تم إرسال إشعار اختباري إلى ويندوز.'));
      }catch(error){
        console.warn('[NEIS desktop notification test]',error);
        if(typeof toast==='function')toast(lang('System notification failed. Check Edge and Windows notification permissions.','فشل إشعار النظام. راجع أذونات Edge وويندوز.'));
      }finally{testSystem.disabled=false}
    };
    const preferenceInputs=()=>[...document.querySelectorAll('[data-pwa-push-pref]')];
    const toggleAllButton=document.querySelector('[data-pwa-toggle-all]');
    const syncToggleAllLabel=()=>{
      if(!toggleAllButton)return;
      const inputs=preferenceInputs();
      const anyEnabled=inputs.some(input=>input.checked);
      toggleAllButton.textContent=anyEnabled?lang('Disable all notifications','إيقاف كل الإشعارات'):lang('Enable all notifications','تفعيل كل الإشعارات');
      toggleAllButton.dataset.enableAll=anyEnabled?'0':'1';
    };
    const persistAllPreferences=async enabled=>{
      const values={};
      preferenceInputs().forEach(input=>{input.checked=enabled;values[input.dataset.pwaPushPref]=enabled});
      syncToggleAllLabel();
      if(toggleAllButton)toggleAllButton.disabled=true;
      let bulkError=null;
      try{await saveDevicePushSettings(values)}catch(error){bulkError=error}
      if(toggleAllButton)toggleAllButton.disabled=false;
      if(bulkError){
        preferenceInputs().forEach(input=>{input.checked=!enabled});
        syncToggleAllLabel();
        if(typeof toast==='function')toast(lang('Could not update notification settings.','تعذر تحديث إعدادات الإشعارات.'));
        return;
      }
      if(enabled&&'Notification' in window&&Notification.permission==='granted')await ensureWebPush(false);
      if(typeof toast==='function')toast(enabled?lang('All notifications enabled.','تم تفعيل كل الإشعارات.'):lang('All notifications disabled.','تم إيقاف كل الإشعارات.'));
    };
    if(toggleAllButton)toggleAllButton.onclick=()=>persistAllPreferences(toggleAllButton.dataset.enableAll==='1');
    preferenceInputs().forEach(input=>input.addEventListener('change',syncToggleAllLabel));
    syncToggleAllLabel();

    const testSoundButton=document.querySelector('[data-test-notification-sound]');
    if(testSoundButton)testSoundButton.onclick=async()=>{
      const ok=await window.NEISNotificationRuntime?.playSound?.(true);
      // Test Sound deliberately bypasses the mute preference. Clarify that a
      // successful test does NOT mean actual notifications can ring.
      const muted=document.querySelector('[data-pwa-push-pref="sound"]')?.checked===false;
      if(typeof toast==='function')toast(ok
        ?muted
          ?lang('Test sound works, but Notification sound is OFF. Turn it on and press Save to hear messages.','صوت الاختبار يعمل لكن صوت الإشعارات مقفول. فعّله واضغط حفظ لسماع الرسائل.')
          :lang('Test sound played. Keep Notification sound enabled to hear new messages.','تم تشغيل صوت الاختبار. اترك صوت الإشعارات مفعّلًا لسماع الرسائل الجديدة.')
        :lang('Browser sound is blocked. Check site audio permissions and device volume.','صوت المتصفح محظور. راجع إذن الصوت ومستوى صوت الجهاز.'));
    };

    const incomingTest=document.querySelector('[data-test-incoming-alert]');
    const diag=document.querySelector('[data-incoming-audio-diagnostic]');
    const describe=()=>{
      const snap=window.NEISNotificationRuntime?.snapshot?.()||{};
      const detail=snap.lastChimeResult||'none';
      const map={
        played:lang('Sound was scheduled successfully.','تم تشغيل صوت التنبيه بنجاح.'),
        'device-sound-disabled':lang('In-app sound is OFF on this device. Enable Notification sound and save.','صوت التنبيهات مقفول على هذا الجهاز. فعّله واضغط حفظ.'),
        'browser-audio-blocked':lang('Browser blocked audio. Try again with the page active.','المتصفح منع الصوت. جرب مع فتح الصفحة والتفاعل معها.'),
        'already-read':lang('Notification was already read.','الإشعار مقروء بالفعل.'),
        'silent-by-event':lang('This alert was marked silent.','التنبيه محدد كصامت.'),
        none:lang('No incoming alert sound attempt detected yet.','لم تُكتشف محاولة صوت لتنبيه وارد حتى الآن.')
      };
      if(diag)diag.textContent=map[detail]||detail;
    };
    describe();
    if(incomingTest)incomingTest.onclick=async()=>{
      incomingTest.disabled=true;
      try{await window.NEISNotificationRuntime?.testIncomingAlert?.()}finally{
        incomingTest.disabled=false;
        describe();
      }
    };
    const permissionButton=document.querySelector('[data-pwa-notification-permission]');
    if(permissionButton)permissionButton.onclick=async()=>{
      permissionButton.disabled=true;
      try{await pushWithTimeout(ensureWebPush(true),'settings_button',35000)}
      catch(error){pushFailure(error,true)}
      finally{permissionButton.disabled=false}
      permissionButton.textContent=('Notification' in window&&Notification.permission==='granted')?lang('Notifications enabled','الإشعارات مفعلة'):lang('Enable notifications','تفعيل الإشعارات');
    };

    const saveButton=document.querySelector('[data-save-pwa-push]');
    if(saveButton)saveButton.onclick=async()=>{
      const values={};
      document.querySelectorAll('[data-pwa-push-pref]').forEach(input=>{values[input.dataset.pwaPushPref]=!!input.checked});
      saveButton.disabled=true;
      let saveError=null;
      try{await saveDevicePushSettings(values)}catch(error){saveError=error}
      if(saveError){
        saveButton.disabled=false;
        if(typeof toast==='function')toast(lang('Could not save notification settings.','تعذر حفظ إعدادات الإشعارات.'));
        return;
      }
      if('Notification' in window&&Notification.permission==='granted')await ensureWebPush(false);
      closeModal();
      if(typeof toast==='function')toast(lang('Notification settings saved.','تم حفظ إعدادات الإشعارات.'));
    };
  }

  function addPwaSettingsEntry(){
    const modal=document.querySelector('#modalRoot .modal');
    if(!modal||modal.querySelector('[data-pwa-notification-settings]'))return;
    if(!modal.querySelector('[data-setting="theme"],[data-setting=theme]'))return;
    const button=document.createElement('button');
    button.type='button';
    button.className='module-card';
    button.style.cssText='width:100%;margin-top:12px;text-align:start';
    button.dataset.pwaNotificationSettings='';
    const permission=('Notification' in window)?Notification.permission:'unsupported';
    button.innerHTML=`<b>${lang('Notifications','الإشعارات')}</b><p>${permission==='granted'?lang('Enabled on this device','مفعلة على هذا الجهاز'):lang('Push alerts and preferences','التنبيهات وإعداداتها')}</p>`;
    const action=modal.querySelector('[data-action="setup"]')||modal.querySelector('[data-action=setup]');
    if(action)action.before(button); else modal.appendChild(button);
    button.onclick=openPwaNotificationSettings;
  }

  function installSettingsHook(){
    if(typeof settings==='function'&&!settings.__neisPwaWrapped){
      const previous=settings;
      const wrapped=function(){
        const result=previous.apply(this,arguments);
        addPwaSettingsEntry();
        return result;
      };
      wrapped.__neisPwaWrapped=true;
      settings=wrapped;
    }
  }

  function installAuthPushHook(){
    if(authPushHookInstalled||!(typeof sb!=='undefined'?sb:null)?.auth?.onAuthStateChange)return;
    authPushHookInstalled=true;
    sb.auth.onAuthStateChange((event,session)=>{
      if(event==='SIGNED_OUT'){
        notificationOnboardingShown=false;
        notificationPromptUid='';
        return;
      }
      if(!session?.user)return;
      if(['INITIAL_SESSION','SIGNED_IN'].includes(event)){
        const uid=String(session.user.id||'');
        if(uid&&notificationPromptUid!==uid){
          notificationPromptUid=uid;
          notificationOnboardingShown=false;
          scheduleNotificationOnboarding();
        }
      }
      if(!('Notification' in window)||Notification.permission!=='granted')return;
      if(['INITIAL_SESSION','SIGNED_IN','TOKEN_REFRESHED','USER_UPDATED'].includes(event)){
        setTimeout(()=>ensurePushHealth(true).catch(()=>{}),0);
      }
    });
    sb.auth.getSession().then(({data})=>{
      if(data?.session?.user){
        const uid=String(data.session.user.id||'');
        if(uid&&!notificationPromptUid){
          notificationPromptUid=uid;
          scheduleNotificationOnboarding();
        }
        if(('Notification' in window)&&Notification.permission==='granted')ensurePushHealth(true).catch(()=>{});
      }
    }).catch(()=>{});
  }

  function installSignOutHook(){
    if(signOutHookInstalled||!(typeof sb!=='undefined'?sb:null)?.auth?.signOut)return;
    signOutHookInstalled=true;
    const original=sb.auth.signOut.bind(sb.auth);
    sb.auth.signOut=async function(){
      await disableWebPush();
      return original.apply(this,arguments);
    };
  }

  let notificationOnboardingTimer=null;
  let notificationOnboardingShown=false;
  let notificationPromptUid='';
  let notificationPromptRetries=0;
  let notificationHiddenAt=0;

  function notificationOnboardingMarkup(mode='permission'){
    const permission=('Notification' in window)?Notification.permission:'unsupported';
    if(permission==='unsupported'){
      return {
        title:lang('Notifications unavailable','الإشعارات غير متاحة'),
        body:lang('This browser does not support web push notifications.','المتصفح الحالي لا يدعم إشعارات الويب.'),
        action:''
      };
    }
    if(mode==='sound-muted'||mode==='sound-check'){
      return {
        title:lang('Enable notification sound','تفعيل صوت الإشعارات'),
        body:mode==='sound-muted'
          ?lang('Sound is turned off for this device. Enable it to hear new alerts.','الصوت متوقف على الجهاز ده. فعّله لسماع التنبيهات الجديدة.')
          :lang('Tap to enable sound in this browser. If you hear nothing, unmute the tab and check device volume.','اضغط لتفعيل الصوت في المتصفح. لو مسمعتش حاجة، ألغِ كتم التاب وراجع صوت الجهاز.'),
        action:'<button type="button" class="primary" data-pwa-onboarding-sound>'+lang('Enable & test sound','تفعيل واختبار الصوت')+'</button>'
      };
    }
    if(mode==='push-health'){
      return {
        title:lang('Fix notifications','إصلاح الإشعارات'),
        body:lang('Notifications are allowed, but this device is not connected to background alerts yet. Retry to register this device so messages can reach you while NEIS Circle is in the background.','الإشعارات مسموحة، لكن هذا الجهاز غير متصل بتنبيهات الخلفية بعد. أعد المحاولة لتسجيل الجهاز حتى تصلك الرسائل أثناء وجود NEIS Circle في الخلفية.'),
        action:`<button type="button" class="primary" data-pwa-onboarding-retry>${lang('Retry notifications','إعادة تفعيل الإشعارات')}</button>`
      };
    }
    if(permission==='denied'){
      return {
        title:lang('Notifications are blocked','الإشعارات محظورة'),
        body:lang('Enable Notifications for NEIS Circle from this site’s browser settings so messages can alert you on desktop and mobile even when the tab is in the background.','فعّل Notifications لموقع NEIS Circle من إعدادات الموقع في المتصفح حتى تصلك تنبيهات الرسائل على الديسكتوب والموبايل حتى عندما يكون التاب في الخلفية.'),
        action:''
      };
    }
    return {
      title:lang('Enable notifications','فعّل الإشعارات'),
      body:lang('Enable alerts so messages, replies and other activity can notify you on desktop and mobile even when NEIS Circle is in the background or closed.','فعّل التنبيهات حتى تصلك الرسائل والردود وباقي النشاط على الديسكتوب والموبايل حتى عندما يكون NEIS Circle في الخلفية أو مغلقًا.'),
      action:`<button type="button" class="primary" data-pwa-onboarding-enable>${lang('Enable notifications','تفعيل الإشعارات')}</button>`
    };
  }

  async function showNotificationOnboarding(){
    if(!('Notification' in window)||Notification.permission==='granted')return;
    // Permission is a browser-level choice, independent from background Push
    // delivery and the Web Audio autoplay state. Never nag an already
    // permission-granted device just because VAPID, Push or audio is unhealthy.
    let session=null;
    try{session=(await sb?.auth?.getSession?.())?.data?.session||null}catch(_){}
    if(!session?.user)return;

    // Never place a notification modal over account creation or the
    // mandatory phone-verification gate. Resume the prompt once the app is
    // fully ready, so onboarding controls remain clickable on every device.
    const registrationInProgress=!!document.querySelector('#onboardForm, #phoneGateForm');
    const accountBootstrapPending=typeof state!=='undefined'&&state.onboardingComplete!==true;
    const phoneVerificationPending=typeof state==='undefined'||
      state.identityVerification?.__loaded!==true||
      !(state.identityVerification.phone_validated||state.identityVerification.phone_verified);
    const appNotReady=!document.body.classList.contains('app-ready');
    if(registrationInProgress||accountBootstrapPending||phoneVerificationPending||appNotReady){
      scheduleNotificationOnboarding(2500);
      return;
    }

    const mode='permission';
    if(notificationOnboardingShown||typeof openModal!=='function')return;
    if(document.querySelector('#modalRoot .modal')){
      if(notificationPromptRetries++<10)scheduleNotificationOnboarding(1700);
      return;
    }
    notificationOnboardingShown=true;
    notificationPromptRetries=0;
    const copy=notificationOnboardingMarkup(mode);
    openModal(`
      <div class="modal-head">
        <div>
          <h2>${copy.title}</h2>
          <p>${copy.body}</p>
        </div>
        <button class="close" data-close>×</button>
      </div>
      <div class="modal-actions">
        <button type="button" class="secondary" data-pwa-not-now>${lang('Not now','ليس الآن')}</button>
        ${copy.action}
      </div>
    `);

    const soundButton=document.querySelector('[data-pwa-onboarding-sound]');
    if(soundButton)soundButton.onclick=async()=>{
      soundButton.disabled=true;
      const played=await window.NEISNotificationRuntime?.playSound?.(true);
      try{
        if(played){
          const local=localDevicePushSettings();
          if(local.sound===false)await saveDevicePushSettings({...local,sound:true});
          if(typeof toast==='function')toast(lang('Test sound played. If you heard nothing, unmute this tab and device.','تم تشغيل اختبار الصوت. لو مسمعتش حاجة، ألغِ كتم التاب والجهاز.'));
          closeModal();
        }else if(typeof toast==='function')toast(lang('Browser audio is blocked. Check the sound permission.','المتصفح يمنع الصوت. راجع إعدادات صوت الموقع.'));
      }catch(error){pushFailure(error,true)}
      finally{soundButton.disabled=false}
    };
    const notNow=document.querySelector('[data-pwa-not-now]');
    if(notNow)notNow.onclick=()=>{try{closeModal()}catch(_){}};

    const enable=document.querySelector('[data-pwa-onboarding-enable]');
    if(enable)enable.onclick=async()=>{
      enable.disabled=true;
      let ok=false;
      try{ok=await pushWithTimeout(ensureWebPush(true),'onboarding_button',35000)}
      catch(error){pushFailure(error,true)}
      finally{enable.disabled=false}
      if(ok)try{closeModal()}catch(_){}
    };

    const retry=document.querySelector('[data-pwa-onboarding-retry]');
    if(retry)retry.onclick=async()=>{
      retry.disabled=true;
      let ok=false;
      try{ok=await pushWithTimeout(ensurePushHealth(true),'retry_button',35000)}
      catch(error){pushFailure(error,true)}
      finally{retry.disabled=false}
      if(ok){
        if(typeof toast==='function')toast(lang('Notifications are connected on this device.','تم توصيل الإشعارات على هذا الجهاز.'));
        try{closeModal()}catch(_){}
      }else if(typeof toast==='function'){
        toast(lang('Could not connect background notifications yet.','تعذر توصيل إشعارات الخلفية حتى الآن.'));
      }
    };
  }

  function scheduleNotificationOnboarding(delay=700){
    if(!('Notification' in window)||Notification.permission==='granted'){
      clearTimeout(notificationOnboardingTimer);
      return;
    }
    if(notificationOnboardingShown)return;
    clearTimeout(notificationOnboardingTimer);
    notificationOnboardingTimer=setTimeout(()=>showNotificationOnboarding().catch(()=>{}),delay);
  }

  function hookLiveData(){
    if(typeof loadLiveData!=='function'||loadLiveData.__neisPwaWrapped)return;
    const previous=loadLiveData;
    const wrapped=async function(){
      const result=await previous.apply(this,arguments);
      installSignOutHook();
      installAuthPushHook();
      if(('Notification' in window)&&Notification.permission==='granted'){
        ensurePushHealth().catch(()=>{});
      }
      scheduleNotificationOnboarding();
      return result;
    };
    wrapped.__neisPwaWrapped=true;
    loadLiveData=wrapped;
  }

  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();
    deferredInstallPrompt=event;
    updateInstallUI();
  });
  window.addEventListener('appinstalled',()=>{
    deferredInstallPrompt=null;
    updateInstallUI();
    if(typeof toast==='function')toast(lang('NEIS Circle installed.','تم تثبيت NEIS Circle.'));
  });

  document.addEventListener('click',event=>{
    if(event.target?.closest?.('[data-pwa-install]')){
      event.preventDefault();
      installPwa();
    }
    if(event.target?.closest?.('[data-pwa-enable-notifications]')){
      event.preventDefault();
      ensureWebPush(true);
    }
  });

  const themeObserver=new MutationObserver(()=>{
    syncThemeChrome();
  });
  themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','data-style-theme']});

  const view=document.querySelector('#view');
  if(view){
    const viewObserver=new MutationObserver(()=>{
      updateInstallUI();
    });
    viewObserver.observe(view,{childList:true,subtree:false});
  }

  registerServiceWorker().then(()=>{
    hookLiveData();
    installSettingsHook();
    installSignOutHook();
    installAuthPushHook();
    if(('Notification' in window)&&Notification.permission==='granted'){
      ensurePushHealth().catch(()=>{});
    }
    scheduleNotificationOnboarding();
  });

  syncThemeChrome();
  updateInstallUI();
  hookLiveData();
  installSettingsHook();
  installAuthPushHook();

  [900,2200,4500].forEach(delay=>{
    setTimeout(()=>{
      if((typeof authUser!=='undefined'?authUser:null))scheduleNotificationOnboarding();
    },delay);
  });

  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){
      notificationHiddenAt=Date.now();
      return;
    }
    if(('Notification' in window)&&Notification.permission!=='granted'&&
       notificationHiddenAt&&Date.now()-notificationHiddenAt>4000){
      if(!notificationOnboardingShown)scheduleNotificationOnboarding();
    }else{
      recoverNotificationDelivery(true);
      if(!notificationOnboardingShown)scheduleNotificationOnboarding(1000);
    }
  });
  window.addEventListener('focus',()=>recoverNotificationDelivery(false),{passive:true});
  window.addEventListener('pageshow',()=>recoverNotificationDelivery(true),{passive:true});
  window.addEventListener('online',()=>recoverNotificationDelivery(true),{passive:true});
  navigator.serviceWorker?.addEventListener?.('message',event=>{
    if(event.data?.type==='NEIS_PUSH_ROTATED'){
      recoverNotificationDelivery(true);
      return;
    }
    if(event.data?.type==='NEIS_PUSH_NOTIFICATION'){
      window.NEISNotificationRuntime?.ingestPush?.(event.data.notification||{});
    }
  });

  window.NEISPWA={
    install:installPwa,
    enableNotifications:()=>ensureWebPush(true),
    openNotificationSettings:openPwaNotificationSettings,
    ensurePushHealth:()=>ensurePushHealth(true),
    syncTheme:syncThemeChrome
  };
})();