/* NEIS Circle v168 — stable Home recovery without request loops. */
(function(){
  'use strict';
  if(window.__neisStableHomeRecoveryV168)return;
  window.__neisStableHomeRecoveryV168=true;

  const safeArray=value=>Array.isArray(value)?value:[];
  const same=(a,b)=>String(a??'')===String(b??'');
  const timeout=(label,ms)=>new Promise((_,reject)=>setTimeout(()=>reject(new Error(label+'_timeout')),ms));
  let hydratePromise=null;
  let startupRetryUsed=false;
  let lastSuccessAt=0;

  async function safeQuery(label,request,ms=8000){
    try{
      const result=await Promise.race([request,timeout(label,ms)]);
      return result&&typeof result==='object'?result:{data:null,error:new Error(label+'_invalid_result')};
    }catch(error){
      console.error('[NEIS] '+label+' load failed',error);
      return {data:null,error};
    }
  }

  // Compact aggregation with backward-compatible fallback.
  async function loadCommentsCompact(){
    const compact=await safeQuery('comment_counts',sb.rpc('neis_post_comment_counts'),8000);
    if(!compact.error&&Array.isArray(compact.data))return compact;
    console.warn('[NEIS] Comment count RPC unavailable; falling back');
    return safeQuery('comments',sb.from('comments').select('post_id').is('deleted_at',null),8000);
  }

  function applyCore(posts,profiles,comments,reactions,bookmarks){
    const commentCounts={},reactionCounts={};
    if(!comments?.error)safeArray(comments?.data).forEach(row=>commentCounts[row.post_id]=(commentCounts[row.post_id]||0)+Number(row.comment_count??1));
    if(!reactions?.error)safeArray(reactions?.data).forEach(row=>reactionCounts[row.post_id]=(reactionCounts[row.post_id]||0)+1);

    if(!profiles?.error){
      const rows=safeArray(profiles.data);
      state.members=rows;
      const own=rows.find(row=>same(row.id,authUser?.id));
      if(own){
        if(!profiles.cached){
          state.isAdmin=own.role==='admin'||same(authUser?.id,typeof NEIS_ADMIN_ID!=='undefined'?NEIS_ADMIN_ID:'25b556a3-ec6f-49e7-ac6c-1b09720e3bfd');
          if(own.onboarding_complete===true)state.onboardingComplete=true;
        }
        state.profile={
          ...state.profile,
          name:own.full_name||authUser?.user_metadata?.full_name||state.profile?.name||'Student',
          username:own.username||'',
          grade:own.grade||'',
          branch:own.branch||'',
          campus:own.campus||own.branch||'',
          bio:own.bio||'',
          interests:Array.isArray(own.interests)?own.interests.join(', '):(own.interests||''),
          role:state.isAdmin?'admin':'student'
        };
        document.body.classList.toggle('is-admin',state.isAdmin);
      }
    }

    if(!posts?.error){
      const profileById=new Map(safeArray(state.members).map(p=>[String(p.id),p]));
      const previousById=new Map(safeArray(state.posts).map(p=>[String(p.id),p]));
      state.posts=safeArray(posts.data).map(row=>{
        const author=profileById.get(String(row.author_id))||{};
        const previous=previousById.get(String(row.id))||{};
        const name=author.full_name||previous.user||'NEIS Student';
        return {
          ...previous,
          id:row.id,author_id:row.author_id,circle_id:row.circle_id,pinned:!!row.pinned,
          post_type:row.post_type||'post',is_live:true,created_at:row.created_at,
          user:name,initials:typeof initials==='function'?initials(name):String(name).slice(0,2).toUpperCase(),
          meta:[...new Set([author.grade,author.branch,author.campus].filter(Boolean).map(v=>String(v).trim()))].join(' · ')||previous.meta||'NEIS Circle',
          time:typeof formatDate==='function'?formatDate(row.created_at):(previous.time||''),
          kind:row.kind||'Discussion',title:row.title||'',body:row.body||'',tags:safeArray(row.tags),
          image_url:row.image_url||'',image_urls:safeArray(row.image_urls).filter(Boolean),
          image_display_mode:row.image_display_mode==='fill'?'fill':'fit',
          link_button_label:row.link_button_label||'',link_button_url:row.link_button_url||'',
          youtube_url:row.youtube_url||'',
          likes:reactions?.error?(previous.likes||0):(reactionCounts[row.id]||0),
          comments:comments?.error?(previous.comments||0):(commentCounts[row.id]||0)
        };
      });
    }

    if(!reactions?.error){state.postReactionKeys=safeArray(reactions.data).map(row=>[row.post_id,row.user_id,row.reaction||'like'].map(String).join('|'));state.liked=safeArray(reactions.data).filter(row=>same(row.user_id,authUser?.id)).map(row=>row.post_id)}
    if(!bookmarks?.error)state.saved=safeArray(bookmarks.data).map(row=>row.post_id);
    state.platformReady=!posts?.error&&!profiles?.error;
    try{save()}catch(error){console.warn('[NEIS] cache save skipped',error)}
  }

  function renderHomeFallback(error){
    console.error('[NEIS] Home render fallback activated',error);
    window.__neisLastRenderError=String(error?.stack||error?.message||error||'unknown');
    // NEIS_HOME_FALLBACK_PRESERVES_EMBEDDED_MEDIA_V1
    // The error fallback normally replaces the entire #view tree. That is a
    // last-resort recovery path, but it must not unload an active cross-origin
    // player after the regular render guard has deliberately preserved it.
    if(state?.view==='home'&&window.NEISMediaPlaybackGuard?.isActive?.()){
      try{window.NEISPatchHomeRealtime?.()}catch(patchError){
        console.warn('[NEIS] Home fallback media-preserving patch failed',patchError);
      }
      window.__neisHomeFallbackDeferred=true;
      console.warn('[NEIS] Home fallback deferred to preserve a mounted embedded player.');
      return;
    }
    window.__neisHomeFallbackDeferred=false;
    const view=document.querySelector('#view');
    if(!view)return;
    const tr=(en,ar)=>typeof t==='function'?t(en,ar):(state.lang==='ar'?ar:en);
    const formatGrade=value=>window.NEISI18N?.formatGrade(value,state.lang)??String(value??'');
    const formatBranch=value=>window.NEISI18N?.formatBranch(value,state.lang)??String(value??'');
    const posts=safeArray(state.posts).filter(post=>!post?.circle_id);
    const members=safeArray(state.members);
    const card=post=>{
      try{return typeof postCard==='function'?postCard(post):''}
      catch(cardError){
        console.error('[NEIS] post card fallback',cardError,post);
        return '<article class="post" data-post="'+esc(post?.id||'')+'"><div class="post-top"><div class="post-person"><b>'+esc(post?.user||'NEIS Student')+'</b><small>'+esc(post?.meta||'NEIS Circle')+'</small></div></div><h3>'+esc(post?.title||'')+'</h3><p dir="auto">'+esc(post?.body||'')+'</p></article>';
      }
    };
    view.innerHTML='<section class="hero"><div class="hero-main"><p class="kicker"><i></i>'+tr('Welcome back, ','مرحبًا بعودتك، ')+(state.profile?.name?'<bdi data-user-content="true" dir="auto">'+esc(state.profile.name)+'</bdi>':tr('Student','طالب'))+'.</p><h1>'+tr('Learn together. Build what matters.','نتعلم معًا ونبني ما يستحق.')+'</h1><p>'+tr('Your feed is connected to people you follow and Circles you joined.','المحتوى الظاهر لك مرتبط بمن تتابعهم والمجتمعات التي انضممت إليها.')+'</p><div class="hero-actions" style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:20px"><button class="primary" data-nav="circles">'+tr('Explore Circles','استكشف المجتمعات')+'</button><a class="secondary hero-whatsapp-cta" href="https://chat.whatsapp.com/D1ElFXDnNebKCjVu640DTb" target="_blank" rel="noopener noreferrer" aria-label="'+tr('Join our WhatsApp Community','انضم لمجتمع واتساب')+'" style="text-decoration:none"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="#25D366" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.198-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51l-.57-.01c-.198 0-.52.074-.792.372-.273.297-1.04 1.016-1.04 2.479s1.065 2.875 1.213 3.074c.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.693.626.711.226 1.358.194 1.87.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.999-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.002-5.45 4.437-9.884 9.893-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.438 9.884-9.891 9.884"/></svg><span>'+tr('Join our WhatsApp Community','انضم لمجتمع واتساب')+'</span></a></div></div><div class="hero-side"><div class="pulse"><div><strong>'+members.length+'</strong><small>'+tr('real profiles','ملفات حقيقية')+'</small></div><span class="pulse-orb"></span></div><div class="profile-meter"><div class="meter-row"><b>'+tr('Your identity','هويتك')+'</b><strong>'+esc(formatGrade(state.profile?.grade||tr('Student','طالب')))+'</strong></div><small>'+esc(formatBranch(state.profile?.branch||tr('Add your branch','أضف فرعك')))+'</small><div class="bar"><i style="width:'+(state.profile?.branch?'100':'55')+'%"></i></div></div></div></section><div class="dashboard"><div class="main-column"><div class="composer-bar"><button data-action="compose">'+tr('Share something useful…','شارك شيئًا مفيدًا…')+'</button><button class="compose" data-action="compose">+</button></div><div class="tabs"><button data-filter="For you">'+tr('For you','لك')+'</button><button class="active" data-filter="Latest">'+tr('Latest','الأحدث')+'</button><button data-filter="Questions">'+tr('Questions','أسئلة')+'</button><button data-filter="Resources">'+tr('Resources','مصادر')+'</button></div><div class="feed">'+(posts.length?posts.map(card).join(''):'<div class="empty"><b>'+tr('No posts yet','لا توجد منشورات بعد')+'</b><span>'+tr('Create the first meaningful post.','أنشئ أول منشور مفيد.')+'</span></div>')+'</div></div><aside class="side-column"><section class="side-card"><h3>'+tr('Suggested people','أشخاص مقترحون')+'</h3><div class="empty"><b>'+members.length+' '+tr('profiles loaded','ملفًا شخصيًا متاحًا')+'</b><span>'+tr('Open Discover to explore the network.','افتح قسم اكتشف لاستعراض المجتمع.')+'</span></div></section></aside></div>';
    document.body.classList.add('app-ready');
    document.querySelectorAll('[data-nav]').forEach(button=>button.classList.toggle('active',button.dataset.nav==='home'));
    try{if(typeof bindDynamic==='function')bindDynamic()}catch(bindError){console.error('[NEIS] fallback bindDynamic',bindError)}
    try{if(typeof bindV6==='function')bindV6()}catch(bindError){console.error('[NEIS] fallback bindV6',bindError)}
    try{if(typeof syncChrome==='function')syncChrome()}catch(_){}
  }

  if(typeof render==='function'&&!window.__neisRenderGuardV168){
    window.__neisRenderGuardV168=true;
    const appRender=render;
    render=function(){
      try{return appRender()}
      catch(error){
        console.error('[NEIS] render failed',error);
        if(state?.view==='home'&&authUser&&state.onboardingComplete===true){
          renderHomeFallback(error);
          return;
        }
        throw error;
      }
    };
  }

  async function hydrate(options={}){
    if(hydratePromise)return hydratePromise;
    if(!options.force&&lastSuccessAt&&Date.now()-lastSuccessAt<15000)return true;
    hydratePromise=(async()=>{
      if(!sb&&typeof initSupabase==='function')await initSupabase();
      if(!sb)return false;
      const sessionResult=await safeQuery('session',sb.auth.getSession(),5000);
      const session=sessionResult.data?.session||null;
      if(sessionResult.error||!session)return false;
      authUser=session.user;

      const profileCache=window.NEISProfileCache?.read?.(authUser.id)||null;
      const canUseProfileCache=!!(
        profileCache?.fresh &&
        Array.isArray(profileCache.rows) &&
        profileCache.rows.length &&
        state.onboardingComplete===true
      );
      const profileRequest=canUseProfileCache
        ? Promise.resolve({data:profileCache.rows,error:null,cached:true})
        : safeQuery('profiles',sb.from('profiles').select('id,full_name,username,avatar_url,grade,branch,campus,bio,interests,role,onboarding_complete').order('full_name'),8000);

      const articlesPromise=window.NEISSecondaryData?.loadArticles
        ? window.NEISSecondaryData.loadArticles().catch(error=>{console.warn('[NEIS] articles secondary load failed',error);return safeArray(state.articles)})
        : Promise.resolve(safeArray(state.articles));

      const [posts,comments,reactions,bookmarks,profiles]=await Promise.all([
        safeQuery('posts',sb.from('posts').select('id,kind,title,body,tags,image_url,image_urls,image_display_mode,link_button_label,link_button_url,youtube_url,created_at,author_id,circle_id,pinned,post_type').order('created_at',{ascending:false}),8000),
        loadCommentsCompact(),
        safeQuery('reactions',sb.from('reactions').select('post_id,user_id,reaction'),8000),
        safeQuery('bookmarks',sb.from('bookmarks').select('post_id,user_id').eq('user_id',authUser.id),8000),
        profileRequest
      ]);
      // Articles are secondary content. Never hold post counts and the Home
      // feed hostage while their independent request is in flight.
      void articlesPromise.then(()=>{
        if(state?.view==='home'&&typeof window.NEISPatchHomeRealtime==='function'){
          window.NEISPatchHomeRealtime();
        }else if(state?.view==='articles'&&typeof render==='function'){
          render();
        }
      }).catch(()=>{});

      if(!profiles.error&&!profiles.cached&&Array.isArray(profiles.data)){
        window.NEISProfileCache?.write?.(authUser.id,profiles.data);
      }
      applyCore(posts,profiles,comments,reactions,bookmarks);
      const criticalOk=!posts.error&&!profiles.error;
      if(criticalOk)lastSuccessAt=Date.now();
      if(state?.view==='home'&&typeof window.NEISPatchHomeRealtime==='function'){
        const patched=window.NEISPatchHomeRealtime();
        if(!patched&&typeof render==='function')render();
      }else if(typeof render==='function')render();
      return criticalOk;
    })().catch(error=>{
      console.error('[NEIS] recovery hydration failed',error);
      return false;
    }).finally(()=>{hydratePromise=null});
    return hydratePromise;
  }


  // Articles were previously requested only by the slow recovery path.
  // Start them during NORMAL Home startup, independently of feed/profile queries.
  // The secondary loader is single-flight and uses its existing short-lived cache.
  let articleRequestUser='';
  let articleRequestAt=0;
  function primeArticles(){
    if(!sb||!authUser||!window.NEISSecondaryData?.loadArticles)return false;
    const uid=String(authUser.id);
    if(articleRequestUser===uid&&Date.now()-articleRequestAt<180000)return true;
    articleRequestUser=uid;
    articleRequestAt=Date.now();
    const before=JSON.stringify(safeArray(state.articles).map(row=>[row.id,row.updated_at,row.status,row.featured]));
    Promise.resolve().then(()=>window.NEISSecondaryData.loadArticles()).then(()=>{
      if(String(authUser?.id)!==uid)return;
      const after=JSON.stringify(safeArray(state.articles).map(row=>[row.id,row.updated_at,row.status,row.featured]));
      if(before===after)return;
      if((state.view==='home'||state.view==='articles')&&state.onboardingComplete===true&&typeof render==='function'){
        // One update after the article response, not a Home refresh per item.
        render();
      }
    }).catch(error=>{
      console.warn('[NEIS] article startup fetch failed',error);
      if(articleRequestUser===uid)articleRequestUser='';
    });
    return true;
  }

  // Authentication and the secondary-data layer may initialize after this file.
  // Bounded retry only during startup; no continuous polling or server cost.
  let articleStartupAttempts=0;
  function startArticlesWhenReady(){
    if(primeArticles())return;
    if(++articleStartupAttempts<36)setTimeout(startArticlesWhenReady,250);
  }
  setTimeout(startArticlesWhenReady,100);

  window.NEISHydrateCore=hydrate;

  if(typeof nav==='function'&&!window.__neisHomeNavGuardV168){
    window.__neisHomeNavGuardV168=true;
    const previousNav=nav;
    nav=function(view){
      const result=previousNav(view);
      if(view==='home'||view==='articles')primeArticles();
      if(view==='home'&&!primaryReady()){
        setTimeout(()=>{if(!primaryReady())hydrate({reason:'home-nav'});},0);
      }
      return result;
    };
  }

  // Recovery is a fallback, not a second mandatory full bootstrap.
  // Wait briefly for the primary loader; do not duplicate its successful
  // posts/profiles/reactions reads during a normal startup.
  const primaryReady=()=>!!(
    state?.platformReady &&
    Array.isArray(state?.posts) &&
    (Array.isArray(state?.members)||!!state?.profile?.name)
  );
  // Do not start a second parallel feed/profile hydration while the primary
  // loader is still fetching. On a failed/stuck request, recovery remains bounded.
  async function recoverIfStillNeeded(){
    if(primaryReady())return;
    const primaryAge=Date.now()-Number(window.__neisPrimaryStartedAt||0);
    if(window.__neisPrimaryLoading&&primaryAge<9500){
      setTimeout(recoverIfStillNeeded,850);
      return;
    }
    const ok=await hydrate({force:true,reason:'startup-recovery'});
    if(!ok&&!startupRetryUsed){
      startupRetryUsed=true;
      setTimeout(()=>{
        if(!primaryReady())hydrate({force:true,reason:'startup-retry'});
      },1800);
    }
  }
  setTimeout(recoverIfStillNeeded,2450);
})();