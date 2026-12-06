#!/usr/bin/env python3
# Re-run full-site click, notification, responsive sidebar and route regression checks.
# Full-site regression audit: notifications, sidebar layout and shared route checks.
"""Atomic frontend-only release: app-only homepage with an AI-readable profile."""
from pathlib import Path
import fcntl
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET

ROOT=Path('/home/ubuntu/neis-supabase')
RELEASES=Path('/home/ubuntu/neis-frontend/releases')
OVERLAY=ROOT/'docker-compose.frontend-public.yml'
RUN=re.sub(r'[^0-9A-Za-z_-]','',os.environ.get('GITHUB_RUN_ID','manual'))
ATTEMPT=re.sub(r'[^0-9A-Za-z_-]','',os.environ.get('GITHUB_RUN_ATTEMPT','1'))
REV=os.environ.get('GITHUB_SHA','')[:12]
STAGE=Path('/home/ubuntu/neis-backups')/f'public-pages-i18n-{RUN}-{ATTEMPT}'
DOCKER=['sudo','-n','/usr/bin/docker']
COMPOSE=DOCKER+['compose']+[v for name in (
 'docker-compose.yml','docker-compose.security.yml','docker-compose.caddy.yml',
 'docker-compose.frontend-public.yml','docker-compose.auth-public-direct.yml'
) for v in ('-f',name)]
COPY_FILES=(
 'index.html','assets/share/home-main.jpg','ai.html','robots.txt','sitemap.xml','llms.txt','public/llms.txt',
 'scripts/01-core.js','scripts/02-content-admin.js','scripts/i18n-formatters-v1.js','scripts/05-social.js','scripts/social/post-actions-v183.js','scripts/desktop-hover-rail-rtl-v4.js','scripts/03-auth-i18n.js','scripts/featured-articles-v160.js',
 'scripts/language-quality-v1.js','scripts/articles-v27.js','scripts/multi-school-v1.js',
 'scripts/search-result-avatars-v1.js','scripts/runtime-core-v166.js','scripts/main-admin-auth-studio-v5.js','scripts/secondary-data-v173.js',
 'scripts/06-image-editor.js','scripts/image-compression-v1.js','scripts/gallery-pinterest-v1.js','scripts/social/messages-dom-v178.js',
 'styles/gallery-pinterest-v1.css','styles/neis-circle-voice-recorder-20261201-v4.css','styles/app.css','styles/ui-v14.css','styles/mobile-v30.css',
 'styles/desktop-hover-rail-rtl-v4.css',
 'scripts/professional-circle-ux-v1.js','styles/professional-circle-ux-v1.css',
 'styles/theme-refinements-v1.css','styles/admin-control-room-v1.css',
 'scripts/main-admin-roles-v1.js','scripts/server-usage-admin-v1.js',
 'scripts/main-admin-db-storage-v1.js','scripts/admin-control-room-v1.js'
)
REMOVED_FILES=('about.html','team.html','privacy.html','assets/share-link/home-boys-original.jpg')

def need(ok,code):
 if not ok:
  raise RuntimeError(code)
def run(args,timeout=100,check=True):
 p=subprocess.run(args,cwd=ROOT,capture_output=True,text=True,timeout=timeout)
 if check and p.returncode:
  raise RuntimeError('COMMAND_FAILED_'+(p.stderr or '')[-260:])
 return p.stdout
def digest(path):
 return hashlib.sha256(path.read_bytes()).hexdigest()
def mounts(container,destination):
 info=json.loads(run(DOCKER+['inspect',container],timeout=25))[0]
 return [Path(m['Source']) for m in info.get('Mounts',[])
         if m.get('Type')=='bind' and m.get('Destination')==destination]

def normalize_frontend_overlay(content,live_source):
 pattern=re.compile(r'(/home/ubuntu/neis-frontend/releases/[^:\s]+)(?=:/srv/neis-circle\b)')
 matches=list(pattern.finditer(content))
 need(len(matches)==1,'FRONTEND_OVERLAY_BIND_AMBIGUOUS')
 configured=Path(matches[0].group(1))
 need(configured.parent==RELEASES and configured.is_dir(),'FRONTEND_OVERLAY_SOURCE_INVALID')
 if configured!=live_source:
  content=content[:matches[0].start(1)]+str(live_source)+content[matches[0].end(1):]
  print('FRONTEND_OVERLAY_REALIGNED_TO_LIVE_MOUNT=YES')
 return content

def hide_public_routes(path):
 config=path.read_text()
 site='neiscircle.site, www.neiscircle.site {'
 need(config.count(site)==1,'PUBLIC_CADDY_SITE_BLOCK_NOT_UNIQUE')
 start=config.index(site)
 end=config.find('\n}\n',start)
 need(end>start,'PUBLIC_CADDY_SITE_BLOCK_UNTERMINATED')
 before=config[:start]
 section=config[start:end]
 after=config[end:]

 # The live Caddy site serves an SPA with try_files followed by file_server.
 # Keep those handlers together in an explicit route so hidden paths can return
 # 404 before the SPA fallback rewrites them to /index.html.
 marker='@neis_hidden_public path /about* /team* /privacy* /assets/share-link/home-boys-original.jpg*'
 response='respond @neis_hidden_public 404'
 fallback='try_files {path} /index.html'
 if marker in section:
  marker_at=section.find(marker)
  response_at=section.find(response,marker_at)
  fallback_at=section.find(fallback,marker_at)
  server_at=section.find('file_server',fallback_at)
  need(0 <= marker_at < response_at < fallback_at < server_at,
       'PUBLIC_CADDY_EXISTING_HIDE_ROUTE_INVALID')
  return config

 lines=section.splitlines()
 cleaned=[]
 i=0
 while i<len(lines):
  line=lines[i]
  stripped=line.strip()
  hidden_handler=re.match(r'^(?:handle|handle_path)\s+/(about|team|privacy|assets/share-link/home-boys-original\.jpg)(?:\*|\.html|/|\s|$)',stripped)
  redirect=re.match(r'^(?:rewrite|redir)\s+/(about|team|privacy|assets/share-link/home-boys-original\.jpg)(?:\*|\.html|/|\s|$)',stripped)
  if redirect:
   i+=1
   continue
  if hidden_handler:
   depth=line.count('{')-line.count('}')
   i+=1
   while depth>0 and i<len(lines):
    depth+=lines[i].count('{')-lines[i].count('}')
    i+=1
   continue
  cleaned.append(line)
  i+=1

 # Find the existing top-level SPA fallback handlers, not similarly named
 # directives that may belong to another nested handler.
 depth=0
 try_files=[]
 file_servers=[]
 for i,line in enumerate(cleaned):
  stripped=line.strip()
  if depth==1:
   if stripped.startswith('try_files '):
    try_files.append(i)
   if stripped=='file_server' or stripped.startswith('file_server '):
    file_servers.append(i)
  depth+=line.count('{')-line.count('}')

 need(len(try_files)==1 and len(file_servers)==1,
      'PUBLIC_CADDY_SPA_HANDLERS_NOT_UNIQUE')
 try_index=try_files[0]
 server_index=file_servers[0]
 need(server_index>try_index,'PUBLIC_CADDY_SPA_HANDLER_ORDER_INVALID')
 need(cleaned[try_index].strip()==fallback and cleaned[server_index].strip()=='file_server',
      'PUBLIC_CADDY_SPA_HANDLER_SHAPE_UNEXPECTED')
 between=cleaned[try_index+1:server_index]
 need(all(not line.strip() or line.strip().startswith('#') for line in between),
      'PUBLIC_CADDY_SPA_HANDLER_GAP_UNEXPECTED')

 indent=re.match(r'^\s*',cleaned[try_index]).group(0)
 inner=indent+'    '
 route_block=[
  indent+'route {',
  inner+marker,
  inner+response,
 ]
 route_block.extend(inner+line.strip() if line.strip() else '' for line in between)
 route_block.extend([inner+fallback,inner+'file_server',indent+'}'])
 cleaned[try_index:server_index+1]=route_block

 updated=before+'\n'.join(cleaned)+after
 need(updated!=config,'PUBLIC_CADDY_HIDE_ROUTE_PATCH_NOOP')
 marker_at=updated.find(marker)
 response_at=updated.find(response,marker_at)
 fallback_at=updated.find(fallback,marker_at)
 server_at=updated.find('file_server',fallback_at)
 need(0 <= marker_at < response_at < fallback_at < server_at,
      'PUBLIC_CADDY_HIDE_ROUTE_ORDER_INVALID')
 return updated

def _deploy():
 need(bool(re.fullmatch(r'[0-9a-f]{12}',REV)),'INVALID_GITHUB_SHA')
 need(STAGE.is_dir() and RELEASES.is_dir() and OVERLAY.is_file(),'DEPLOY_PATHS_MISSING')
 staged={name:STAGE/name for name in COPY_FILES}
 for name,path in staged.items():
  need(path.is_file() and path.stat().st_size>0,'STAGED_FILE_MISSING_'+name)
 home=staged['index.html'].read_text()
 preview_url='https://neiscircle.site/assets/share/home-main.jpg?v=20261206-whatsapp-main'
 for marker in ('<meta property="og:image" content="'+preview_url+'">',
                '<meta property="og:image:type" content="image/jpeg">',
                '<meta property="og:image:width" content="1200">',
                '<meta property="og:image:height" content="630">',
                '<meta name="twitter:card" content="summary_large_image">',
                '<meta name="twitter:image" content="'+preview_url+'">'):
  need(marker in home,'HOMEPAGE_WHATSAPP_PREVIEW_METADATA_MISSING')
 preview_bytes=staged['assets/share/home-main.jpg'].read_bytes()
 need(preview_bytes.startswith(b'\xff\xd8\xff') and len(preview_bytes)<900000,
      'HOMEPAGE_WHATSAPP_JPEG_INVALID')
 need('<title>NEIS Circle</title>' in home and 'id="publicSeoFallback"' not in home,
      'HOMEPAGE_NOT_APP_ONLY')
 need('<link rel="alternate" type="text/plain" href="https://neiscircle.site/llms.txt"' in home,
      'HOMEPAGE_AI_PROFILE_LINK_MISSING')
 need('<link rel="alternate" type="text/html" href="https://neiscircle.site/ai.html"' in home,
      'HOMEPAGE_AI_HTML_PROFILE_LINK_MISSING')
 need('scripts/01-core.js?v=159.20-theme-primary-avatars-v1' in home,
      'CORE_ASSET_REFERENCE_MISSING')
 need('styles/ui-v14.css?v=20261204-theme-primary-avatars-v1' in home,
      'NAVBAR_AVATAR_THEME_REFERENCE_MISSING')
 need('scripts/02-content-admin.js?v=20261204-theme-primary-avatars-v4' in home,
      'ADMIN_CONTENT_ASSET_REFERENCE_MISSING')
 need('firstHomePaint' in staged['scripts/02-content-admin.js'].read_text() and
      'avatar_url:m.avatar_url||""' in staged['scripts/02-content-admin.js'].read_text(),
      'DISCOVER_AVATAR_SOURCE_MISSING')
 need('profiles!posts_author_id_fkey(full_name,grade,campus,avatar_url)' in staged['scripts/01-core.js'].read_text() and
      'author_id:p.author_id,avatar_url:p.profiles?.avatar_url' in staged['scripts/01-core.js'].read_text(),
      'CORE_POST_AVATAR_SOURCE_MISSING')
 need('styles/admin-control-room-v1.css?v=20261205-admin-control-room-v2' in home and
      'scripts/admin-control-room-v1.js?v=20261205-admin-control-room-v4' in home,
      'ADMIN_CONTROL_ROOM_REFERENCE_MISSING')
 need('scripts/main-admin-roles-v1.js?v=20261205-main-owner-only-lazy-v2' in home and
      'scripts/main-admin-auth-studio-v5.js?v=20261205-main-owner-only-lazy-v2' in home and
      'scripts/server-usage-admin-v1.js?v=20261205-main-owner-only-lazy-v2' in home and
      'scripts/main-admin-db-storage-v1.js?v=20261205-main-owner-counts-lazy-v2' in home,
      'MAIN_ADMIN_ONLY_REFERENCES_MISSING')
 need('scripts/featured-articles-v160.js?v=20261104-home-best-removed' in home, 'FEATURED_ARTICLES_SCRIPT_REFERENCE_MISSING')
 need('styles/theme-refinements-v1.css?v=20261205-notifications-clickability-v1' in home,
      'THEME_REFINEMENTS_REFERENCE_MISSING')
 theme_css=staged['styles/theme-refinements-v1.css'].read_text()
 need('#view .notification-row' in theme_css and 'cursor: pointer !important' in theme_css and 'pointer-events: auto !important' in theme_css, 'NOTIFICATION_CLICK_AFFORDANCE_MISSING')
 need('Minimal Dark: true obsidian' in theme_css and
      '--primary-foreground: #FFFFFF !important' in theme_css and
      'html[data-theme="dark"] .tt-event' in theme_css,
      'THEME_REFINEMENTS_CONTRACT_MISSING')
 need('styles/app.css?v=20261204-theme-primary-avatars-v1' in home and
      'styles/professional-circle-ux-v1.css?v=20261205-profile-editorial-private-circle-v3' in home and
      'scripts/professional-circle-ux-v1.js?v=20261205-fullscreen-member-profiles-v1' in home,
      'PROFESSIONAL_CIRCLE_UX_REFERENCES_MISSING')
 app_css=staged['styles/app.css'].read_text()
 ui_css=staged['styles/ui-v14.css'].read_text()
 professional_css=staged['styles/professional-circle-ux-v1.css'].read_text()
 need('background:var(--primary,var(--accent))' in app_css,
      'BASE_AVATAR_PRIMARY_COLOR_MISSING')
 need('top-actions #topAvatar' in ui_css and
      'var(--primary,var(--accent))' in ui_css and 'avatar-purple' not in ui_css,
      'NAVBAR_AVATAR_PRIMARY_COLOR_MISSING')
 need('--primary: var(--accent)' in professional_css and
      '--avatar-image-surface: #eef1f3' in professional_css and
      'background: var(--avatar-image-surface) !important' in professional_css and
      ':has(img)' in professional_css,
      'IMAGE_AVATAR_NEUTRAL_SURFACE_MISSING')
 need('circle-discovery-card[href]' in professional_css and
      'margin-top: auto !important' in professional_css and 'line-clamp: 2' in professional_css,
      'CIRCLE_CARD_ALIGNMENT_MISSING')
 need('#neisIllustrationPicker .neis-avatar-dialog' in professional_css and
      '#neisIllustrationPicker .neis-avatar-footer' in professional_css and
      '#neisIllustrationPicker .neis-avatar-filters' in professional_css and
      'background: transparent !important' in professional_css,
      'ILLUSTRATION_MODAL_SURFACE_MISSING')
 need('@media (min-width: 1101px)' in professional_css and
      'grid-template-columns: minmax(0, 1fr) 330px' in professional_css and
      'gap: 22px' in professional_css,
      'HOME_DESKTOP_GRID_ALIGNMENT_MISSING')
 need('--surface-border: rgba(' in professional_css and
      '--surface-shadow: 0 10px 32px' in professional_css and
      '--primary-button-surface: var(--accent)' in professional_css and
      '--primary-button-ink: var(--accent-contrast, var(--on-accent, #fff))' in professional_css and
      'radial-gradient(ellipse at 84% 7%' in professional_css,
      'FLAGSHIP_THEME_SURFACES_MISSING')
 need('#view .circle-discovery-grid .circle-card-banner' in professional_css and
      'aspect-ratio:16 / 9!important' in professional_css and
      'object-fit:cover' in professional_css and
      'border-radius: 50% !important' in professional_css,
      'CIRCLE_CARD_16X9_GEOMETRY_MISSING')
 featured_articles_js=staged['scripts/featured-articles-v160.js'].read_text()
 gallery_js=staged['scripts/gallery-pinterest-v1.js'].read_text()
 social_js=staged['scripts/05-social.js'].read_text()
 post_actions_js=staged['scripts/social/post-actions-v183.js'].read_text()
 sidebar_route_js=staged['scripts/desktop-hover-rail-rtl-v4.js'].read_text()
 image_editor_js=staged['scripts/06-image-editor.js'].read_text()
 compression_js=staged['scripts/image-compression-v1.js'].read_text()
 secondary_js=staged['scripts/secondary-data-v173.js'].read_text()
 multi_school_js=staged['scripts/multi-school-v1.js'].read_text()
 need('function ensureGalleryLoaded()' in gallery_js and 'if(state.galleryLoaded!==true)ensureGalleryLoaded()' in gallery_js and 'data-gallery-retry' in gallery_js, 'GALLERY_AUTOLOAD_AND_RETRY_CONTRACT_MISSING')
 need('gallery_load_timeout' in secondary_js and 'state.galleryLoadError=true' in secondary_js and 'state.galleryLoading=false' in secondary_js, 'GALLERY_LOAD_TIMEOUT_CONTRACT_MISSING')
 need('/* Notifications use one capture-phase click path' in social_js and 'routeTo(route)' in social_js and ".eq('user_id',authUser.id)" in social_js, 'NOTIFICATION_CLICK_ROUTING_CONTRACT_MISSING')
 need("function bindV6(root=document){" in social_js and
      "if(typeof bindMobileKeyboardNavigation==='function')bindMobileKeyboardNavigation()" in social_js and
      "$$('[data-nav]').forEach" in social_js and "$('[data-nav]').forEach" not in social_js.replace("$$('[data-nav]').forEach", "") and
      "catch(error){console.warn('[NEIS optional mobile keyboard navigation]',error)}" in social_js and
      "'[data-circle-tab]'" in social_js and "'[data-connection-tab]'" in social_js,
      'SHARED_INTERACTION_BINDER_GUARD_MISSING')
 need('NEISPostActionDelegate' in post_actions_js and
      'circleId' in post_actions_js and 'home?post=' in post_actions_js,
      'FEED_POST_ACTION_DELEGATE_MISSING')
 need('function activeNavigation()' in sidebar_route_js and
      'gallery-category-switch' in sidebar_route_js and
      'circle-home-dashboard' in sidebar_route_js and 'aria-current' in sidebar_route_js,
      'SIDEBAR_ROUTE_ACTIVE_STATE_MISSING')
 sidebar_css=staged['styles/desktop-hover-rail-rtl-v4.css'].read_text()
 need('transition: margin-left 245ms' in sidebar_css and
      'opacity: 0 !important' in sidebar_css and
      'visibility:hidden!important' not in sidebar_css and
      'max-width:var(--neis-rail-closed,84px)' not in sidebar_css,
      'SIDEBAR_REVERSE_TRANSITION_CONTRACT_MISSING')
 need('window.compressImage=compressImage' in compression_js and
      "installUploadBridge('uploadMedia','')" in compression_js and
      'maxDimension:Math.max' in compression_js and
      'DEFAULT_QUALITY=.84' in compression_js and
      "mime==='image/gif'" in compression_js,
      'SITE_IMAGE_COMPRESSION_CONTRACT_MISSING')
 need('CIRCLE_BANNER_UPLOAD_TIMEOUT' in social_js and
      'CIRCLE_BANNER_SAVE_TIMEOUT' in social_js and
      'applyCircleBannerState(circleId,imageUrl)' in social_js and
      'neis_banner_revision' in social_js and
      "input.value=''" in social_js and
      'finally{' in social_js,
      'CIRCLE_BANNER_LIFECYCLE_GUARDS_MISSING')
 need('image_decode_timeout' in image_editor_js and
      'encodeTimer' in image_editor_js,
      'CIRCLE_BANNER_CROPPER_TIMEOUT_GUARDS_MISSING')
 need("if(state.view==='articles'){" in social_js and
      "try{if(typeof bindDynamic==='function')bindDynamic()}" in social_js and
      "try{bindEssentialArticleControls(document)}" in social_js,
      'ARTICLES_PAGE_BINDER_MISSING')
 need('bindControls:bindGalleryControls' in gallery_js and
      'bindGalleryControls(document)' in gallery_js and
      'window.NEISGalleryPinterest?.bindControls?.(root)' in social_js and
      'aria-selected=' in gallery_js and
      "document.addEventListener('click',handleGalleryCategoryClick,true)" in gallery_js and
      'navigateGalleryCategory(category)' in gallery_js,
      'GALLERY_ART_TAB_BEHAVIOR_MISSING')
 gallery_css=staged['styles/gallery-pinterest-v1.css'].read_text()
 need('function handleGalleryImageClick(event)' in gallery_js and
      "document.addEventListener('click',handleGalleryImageClick,true)" in gallery_js and
      '.gallery-pin-tools{opacity:1;pointer-events:auto}' in gallery_css,
      'GALLERY_FIRST_TAP_LIGHTBOX_MISSING')
 message_dom=staged['scripts/social/messages-dom-v178.js'].read_text()
 need('function clearConversationEmptyState(flow)' in message_dom and
      message_dom.count('clearConversationEmptyState(flow)')>=2,
      'CHAT_EMPTY_STATE_APPEND_GUARD_MISSING')
 voice_css=staged['styles/neis-circle-voice-recorder-20261201-v4.css'].read_text()
 need(':is(#view,.circle-chat-fullscreen-shell) #circleChatFlow' in voice_css and
      ':is(#view,.circle-chat-fullscreen-shell) .neis-circle-voice-player' in voice_css,
      'FULLSCREEN_CIRCLE_VOICE_LAYOUT_SCOPE_MISSING')
 need('const DISCOVER_PAGE_SIZE=24' in multi_school_js and
      'visiblePeople=people.slice(0,currentPage*DISCOVER_PAGE_SIZE)' in multi_school_js and
      'data-discover-load-more' in multi_school_js and
      'Promise.all([' in multi_school_js,
      'DISCOVER_PAGINATION_AND_PARALLEL_LOAD_MISSING')
 need('grid-auto-rows: 398px !important' in staged['styles/professional-circle-ux-v1.css'].read_text() and
      'neutral flagship surface system' in staged['styles/professional-circle-ux-v1.css'].read_text(),
      'FLAGSHIP_NEUTRAL_DARK_SURFACES_MISSING')
 need('window.NEISAppNavigation=Object.freeze({navigate:(path,replace=false)=>routeTo(path,replace)})' in social_js,
      'GALLERY_ROUTE_BRIDGE_MISSING')
 need("version:'173.2'" in secondary_js and
      'function requestRows(name,{background=false}={})' in secondary_js and
      'if(!cached.fresh)void requestRows(name,{background:true})' in secondary_js,
      'SECONDARY_STALE_WHILE_REVALIDATE_MISSING')
 need('heading.appendChild(badge)' in staged['scripts/professional-circle-ux-v1.js'].read_text(),
      'GENERAL_CIRCLE_BADGE_ALIGNMENT_MISSING')
 need('circle-fullscreen-member' in staged['scripts/professional-circle-ux-v1.js'].read_text() and
      'window.routeTo(destination)' in staged['scripts/professional-circle-ux-v1.js'].read_text(),
      'FULLSCREEN_MEMBER_PROFILE_NAVIGATION_MISSING')
 need('style="--avatar:' not in staged['scripts/01-core.js'].read_text(),
      'PER_PERSON_AVATAR_COLOR_REMAINS')
 need('circle-chat-fullscreen-shell' in staged['scripts/professional-circle-ux-v1.js'].read_text() and
      'safeAvatarUrl' in staged['scripts/professional-circle-ux-v1.js'].read_text(),
      'PROFESSIONAL_CIRCLE_UX_SCRIPT_CONTRACT_MISSING')
 need('circle-chat-fullscreen-shell' in staged['styles/professional-circle-ux-v1.css'].read_text() and
      'border-radius: 50% !important' in staged['styles/professional-circle-ux-v1.css'].read_text(),
      'PROFESSIONAL_CIRCLE_UX_CSS_CONTRACT_MISSING')
 for marker in ('Eyad Ahmed','Abdelrahman Ahmed','Fatema Rateb','Bassant Asaad','Reham Khaled',
                'home-boys-original.jpg','href="/about"','href="/team"','href="/privacy"'):
  need(marker not in home,'HOMEPAGE_HIDDEN_COPY_REMAINS_'+marker.replace('/','_'))
 robots=staged['robots.txt'].read_text()
 for bot in ('GPTBot','OAI-SearchBot','ClaudeBot','PerplexityBot','Google-Extended'):
  need('User-agent: '+bot in robots,'ROBOTS_BOT_MISSING_'+bot)
 for route in ('Allow: /llms.txt','Allow: /public/llms.txt'):
  need(route in robots,'ROBOTS_AI_ROUTE_MISSING')
 sitemap=staged['sitemap.xml'].read_text()
 try:
  locations=[node.text for node in ET.fromstring(sitemap).iter() if node.tag.endswith('}loc')]
 except ET.ParseError as error:
  raise RuntimeError('SITEMAP_XML_INVALID') from error
 need(locations==['https://neiscircle.site/','https://neiscircle.site/ai.html'],
      'SITEMAP_MUST_LIST_HOMEPAGE_AND_AI_PROFILE_ONLY')
 ai=staged['ai.html'].read_text()
 for marker in ('<title>NEIS Circle Egypt | Student Community Platform for Nile Egyptian International Schools</title>',
                'What is NEIS Circle?', 'Who created NEIS Circle?',
                'NEIS Circle Student Team', 'https://neiscircle.site/llms.txt',
                'Which NEIS does NEIS Circle refer to?', 'https://neis.ng/'):
  need(marker in ai,'AI_HTML_PROFILE_INCOMPLETE_'+marker[:40])
 for marker in ('Eyad Ahmed','Abdelrahman Ahmed','Fatema Rateb','Bassant Asaad',
                'Reham Khaled','/about','/team','/privacy'):
  need(marker not in ai,'AI_HTML_PROFILE_UNEXPECTED_CONTENT_'+marker.replace('/','_'))
 llms=staged['llms.txt'].read_text()
 public_llms=staged['public/llms.txt'].read_text()
 need(llms==public_llms,'LLMS_COPIES_MISMATCH')
 need('NEIS Circle Student Team' in llms and 'Eyad Ahmed' in llms and
      'AI-readable project profile: https://neiscircle.site/llms.txt' in llms and
      'Nigerian Election Intelligence System' in llms and 'https://neis.ng/' in llms,
      'LLMS_PROFILE_INCOMPLETE')
 for route in ('https://neiscircle.site/about','https://neiscircle.site/team','https://neiscircle.site/privacy'):
  need(route not in llms,'LLMS_HIDDEN_PAGE_REFERENCE_REMAINS')
 run(COMPOSE+['config','--quiet'],timeout=60)
 live=mounts('supabase-caddy','/srv/neis-circle')
 caddy_paths=mounts('supabase-caddy','/etc/caddy/Caddyfile')
 if not caddy_paths:
  caddy_dirs=mounts('supabase-caddy','/etc/caddy')
  caddy_paths=[p/'Caddyfile' for p in caddy_dirs]
 need(len(live)==len(caddy_paths)==1,'LIVE_MOUNTS_AMBIGUOUS')
 old=live[0]
 caddy_file=caddy_paths[0]
 need(old.parent==RELEASES and old.is_dir(),'LIVE_RELEASE_NOT_IMMUTABLE')
 need(caddy_file.is_file(),'CADDYFILE_MISSING')
 overlay_original=OVERLAY.read_text()
 overlay_before=normalize_frontend_overlay(overlay_original,old)
 current_index=(old/'index.html').read_text()
 for marker in ('scripts/03-auth-i18n.js','scripts/user-activity-v1.js','original-tab-20261119'):
  need(marker in current_index,'LIVE_APP_MARKER_MISSING_'+marker)
 count=sum(p.is_file() for p in old.rglob('*'))
 need(count>150,'LIVE_RELEASE_INCOMPLETE')
 target=RELEASES/('public-pages-i18n-'+REV)
 temp=Path(str(target)+'.building')
 need(not target.exists() and not temp.exists(),'TARGET_RELEASE_EXISTS')
 shutil.copytree(old,temp)
 for name,path in staged.items():
  dest=temp/name
  dest.parent.mkdir(parents=True,exist_ok=True)
  shutil.copy2(path,dest)
 for name in REMOVED_FILES:
  (temp/name).unlink(missing_ok=True)
 allowed=set(COPY_FILES)|set(REMOVED_FILES)
 for old_file in old.rglob('*'):
  if not old_file.is_file():
   continue
  rel=str(old_file.relative_to(old))
  if rel in allowed:
   continue
  new_file=temp/rel
  need(new_file.is_file() and digest(old_file)==digest(new_file),'UNRELATED_FILE_CHANGED_'+rel)
 new_count=sum(p.is_file() for p in temp.rglob('*'))
 expected_count=count-sum(1 for name in REMOVED_FILES if (old/name).is_file())+sum(1 for name in COPY_FILES if not (old/name).is_file())
 need(new_count==expected_count,'RELEASE_FILE_COUNT_MISMATCH')
 for name in REMOVED_FILES:
  need(not (temp/name).exists(),'HIDDEN_PUBLIC_FILE_REMAINS_'+name)
 target_index=(temp/'index.html').read_text()
 need('<meta property="og:image" content="'+preview_url+'">' in target_index and
      '<meta name="twitter:image" content="'+preview_url+'">' in target_index and
      '<meta name="twitter:card" content="summary_large_image">' in target_index and
      (temp/'assets/share/home-main.jpg').read_bytes().startswith(b'\xff\xd8\xff'),
      'WHATSAPP_SOCIAL_PREVIEW_METADATA_OR_ASSET_INVALID')
 target_index=(temp/'index.html').read_text()
 for marker in ('scripts/i18n-formatters-v1.js?v=20261204-ar-rtl-v4',
                'scripts/03-auth-i18n.js?v=20261205-general-circle-enrollment-v6',
                'scripts/05-social.js?v=20261205-resilient-page-interaction-bindings-v3',
                'scripts/articles-v27.js?v=20261204-theme-primary-avatars-v4',
                'scripts/featured-articles-v160.js?v=20261104-home-best-removed',
                'scripts/02-content-admin.js?v=20261204-theme-primary-avatars-v4',
                'scripts/multi-school-v1.js?v=20261205-general-circle-enrollment-v6',
                'scripts/search-result-avatars-v1.js?v=20261204-theme-primary-avatars-v3',
                'scripts/runtime-core-v166.js?v=20261204-theme-primary-avatars-v3',
                'scripts/main-admin-auth-studio-v5.js?v=20261205-main-owner-only-lazy-v2',
                'scripts/06-image-editor.js?v=20261205-circle-cover-16x9-v1',
                'scripts/image-compression-v1.js?v=20261205-site-image-compression-v1',
                'scripts/gallery-pinterest-v1.js?v=20261205-gallery-autoload-timeout-v1',
                'scripts/social/messages-dom-v178.js?v=178.0-empty-state-remove-v1',
                'styles/gallery-pinterest-v1.css?v=20261205-gallery-lightbox-mobile-v2',
                'styles/neis-circle-voice-recorder-20261201-v4.css?v=20261205-fullscreen-voice-same-layout-v1',
                'styles/desktop-hover-rail-rtl-v4.css?v=20261205-sidebar-exit-transition-v6',
                'scripts/desktop-hover-rail-rtl-v4.js?v=20261205-sidebar-exit-transition-v6',
                'scripts/social/post-actions-v183.js?v=183.0-circle-feed-actions-v1',
                'scripts/secondary-data-v173.js?v=173.2-gallery-load-timeout',
                'styles/app.css?v=20261204-theme-primary-avatars-v1',
                 'styles/ui-v14.css?v=20261204-theme-primary-avatars-v1',
                'styles/mobile-v30.css?v=20261204-circle-header-mobile-override-v1',
                'scripts/language-quality-v1.js?v=20261204-quality-v5',
                 'scripts/01-core.js?v=159.20-theme-primary-avatars-v1',
                 'scripts/02-content-admin.js?v=20261204-theme-primary-avatars-v4',
                'styles/professional-circle-ux-v1.css?v=20261205-profile-editorial-private-circle-v3',
                'scripts/professional-circle-ux-v1.js?v=20261205-fullscreen-member-profiles-v1'):
  need(marker in target_index,'LOCALIZATION_ASSET_CACHE_VERSIONS_MISMATCH')
 temp.rename(target)
 caddy_before=caddy_file.read_text()
 backup=STAGE/'previous-release.txt'
 backup.write_text(str(old))
 backup.chmod(0o600)
 caddy_backup=STAGE/'Caddyfile.before'
 caddy_backup.write_text(caddy_before)
 caddy_backup.chmod(0o600)
 try:
  caddy_file.write_text(hide_public_routes(caddy_file))
  run(DOCKER+['exec','supabase-caddy','caddy','validate','--config','/etc/caddy/Caddyfile'],timeout=50)
  OVERLAY.write_text(overlay_before.replace(str(old),str(target),1))
  run(COMPOSE+['config','--quiet'],timeout=60)
  run(COMPOSE+['up','-d','--no-deps','caddy'],timeout=180)
  cid=run(COMPOSE+['ps','-q','caddy'],timeout=25).strip()
  need(bool(cid),'CADDY_CONTAINER_NOT_RUNNING')
  live_root=run(DOCKER+['exec',cid,'cat','/srv/neis-circle/index.html'],timeout=30)
  need('<title>NEIS Circle</title>' in live_root and 'publicSeoFallback' not in live_root and
       'llms.txt' in live_root,'LIVE_HOMEPAGE_CONTRACT_FAILED')
  for name in ('Eyad Ahmed','Abdelrahman Ahmed','Fatema Rateb','Bassant Asaad','Reham Khaled','home-boys-original.jpg'):
   need(name not in live_root,'LIVE_HOMEPAGE_HIDDEN_COPY_REMAINS')
  live_caddy=run(DOCKER+['exec',cid,'cat','/etc/caddy/Caddyfile'],timeout=25)
  site_start=live_caddy.find('neiscircle.site, www.neiscircle.site {')
  need(site_start>=0,'LIVE_CADDY_PUBLIC_SITE_MISSING')
  marker='@neis_hidden_public path /about* /team* /privacy* /assets/share-link/home-boys-original.jpg*'
  marker_at=live_caddy.find(marker,site_start)
  need(marker_at>=0,'LIVE_CADDY_HIDE_ROUTE_MARKER_MISSING')
  response_at=live_caddy.find('respond @neis_hidden_public 404',marker_at)
  fallback_at=live_caddy.find('try_files {path} /index.html',marker_at)
  server_at=live_caddy.find('file_server',fallback_at)
  need(marker_at<response_at<fallback_at<server_at,
       'LIVE_CADDY_HIDE_ROUTE_ORDER_INVALID')
  need('<meta property="og:image" content="'+preview_url+'">' in live_root and
       '<meta name="twitter:image" content="'+preview_url+'">' in live_root and
       '<meta name="twitter:card" content="summary_large_image">' in live_root,
       'LIVE_WHATSAPP_SOCIAL_PREVIEW_METADATA_MISSING')
  live_image_hash=run(DOCKER+['exec',cid,'sha256sum','/srv/neis-circle/assets/share/home-main.jpg'],timeout=25).split()[0]
  need(live_image_hash==digest(staged['assets/share/home-main.jpg']),
       'LIVE_WHATSAPP_HOME_JPEG_HASH_MISMATCH')
  run(DOCKER+['exec',cid,'sh','-c',
      'for f in /srv/neis-circle/about.html /srv/neis-circle/team.html /srv/neis-circle/privacy.html /srv/neis-circle/assets/share-link/home-boys-original.jpg; do test ! -e "$f" || exit 1; done'],timeout=25)
 except Exception:
  OVERLAY.write_text(overlay_before)
  caddy_file.write_text(caddy_before)
  try:
   run(COMPOSE+['up','-d','--no-deps','caddy'],timeout=180)
   print('PUBLIC_PAGES_INTERNAL_ROLLBACK=COMPLETE')
  except Exception:
   print('PUBLIC_PAGES_INTERNAL_ROLLBACK=UNVERIFIED')
  raise
 print('PUBLIC_PAGES_RELEASE='+str(target))
 print('WHATSAPP_MAIN_LINK_PREVIEW=JPEG_METADATA_AND_ASSET_VERIFIED')
 print('APP_ONLY_HOMEPAGE=DEPLOYED')
 print('ABOUT_TEAM_PRIVACY=REMOVED_AND_404')
 print('AI_READABLE_PROFILE=RETAINED_AT_LLM_TXT')
 print('ARABIC_I18N_HELPERS_AND_RTL=DEPLOYED')
 print('DATABASE_AUTH_SUPABASE_AND_OTHER_SERVICES=UNCHANGED')

def main():
 LOCK=Path('/home/ubuntu/neis-backups/locks/frontend-release.lock')
 LOCK.parent.mkdir(parents=True,exist_ok=True)
 with LOCK.open('a') as lock:
  fcntl.flock(lock,fcntl.LOCK_EX)
  _deploy()

if __name__=='__main__':
 try:
  main()
 except Exception as error:
  print('PUBLIC_PAGES_DEPLOY=FAILED_'+str(error)[:260],file=sys.stderr)
  sys.exit(1)
