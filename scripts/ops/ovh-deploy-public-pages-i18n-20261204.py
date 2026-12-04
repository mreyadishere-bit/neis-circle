#!/usr/bin/env python3
"""Atomic frontend-only release for public SSR pages, Arabic i18n, and the original boys image."""
from pathlib import Path
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys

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
 'index.html','about.html','team.html','privacy.html','robots.txt','sitemap.xml','llms.txt',
 'scripts/i18n-formatters-v1.js','scripts/05-social.js','scripts/03-auth-i18n.js','scripts/language-quality-v1.js','scripts/articles-v27.js',
 'assets/share-link/home-boys-original.jpg'
)
IMAGE='assets/share-link/home-boys-original.jpg'
IMAGE_URL='/assets/share-link/home-boys-original.jpg?v=20261204-boys-original-1491x1055'

def need(ok,code):
 if not ok:raise RuntimeError(code)
def run(args,timeout=100,check=True):
 p=subprocess.run(args,cwd=ROOT,capture_output=True,text=True,timeout=timeout)
 if check and p.returncode:raise RuntimeError('COMMAND_FAILED_'+(p.stderr or '')[-260:])
 return p.stdout
def digest(path):
 return hashlib.sha256(path.read_bytes()).hexdigest()
def jpeg_dimensions(path):
 data=path.read_bytes()
 need(data[:3]==b'\xff\xd8\xff' and len(data)>30000,'BOYS_JPEG_INVALID')
 offset=2
 while offset+4<len(data):
  if data[offset]!=0xff:
   offset+=1
   continue
  while offset<len(data) and data[offset]==0xff:offset+=1
  if offset>=len(data):break
  marker=data[offset];offset+=1
  if marker in (0xd8,0xd9) or 0xd0<=marker<=0xd7:continue
  if offset+2>len(data):break
  size=int.from_bytes(data[offset:offset+2],'big')
  if size<2 or offset+size>len(data):break
  if marker in (0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf):
   height=int.from_bytes(data[offset+3:offset+5],'big')
   width=int.from_bytes(data[offset+5:offset+7],'big')
   return width,height
  offset+=size
 raise RuntimeError('BOYS_JPEG_DIMENSIONS_UNREADABLE')
def mounts(container,destination):
 info=json.loads(run(DOCKER+['inspect',container],timeout=25))[0]
 return [Path(m['Source']) for m in info.get('Mounts',[])
         if m.get('Type')=='bind' and m.get('Destination')==destination]
def add_clean_routes(path):
 config=path.read_text()
 site='neiscircle.site, www.neiscircle.site {'
 need(config.count(site)==1,'PUBLIC_CADDY_SITE_BLOCK_NOT_UNIQUE')
 start=config.index(site)
 # Caddy directive ordering applies rewrite before try_files; place exact routes beside
 # the current SPA fallback, preserving every unrelated host and directive.
 matches=list(re.finditer(r'(?m)^(\s*)try_files\s+\{path\}(?:\s+\{path\}/index\.html)?\s+/index\.html\s*$',config[start:]))
 need(len(matches)==1,'PUBLIC_CADDY_TRY_FILES_NOT_UNIQUE')
 m=matches[0]
 absolute=start+m.start()
 indent=m.group(1)
 block=config[start: start+m.end()]
 additions=[]
 for slug in ('about','team','privacy'):
  if not re.search(r'(?m)^\s*rewrite\s+/'+slug+r'\s+/'+slug+r'\.html\s*$',block) and not re.search(r'(?m)^\s*handle(?:_path)?\s+/'+slug+r'(?:\s|$)',block):
   additions.append(indent+'rewrite /'+slug+' /'+slug+'.html')
 if additions:
  config=config[:absolute]+'\n'.join(additions)+'\n'+config[absolute:]
 return config
def main():
 need(bool(re.fullmatch(r'[0-9a-f]{12}',REV)),'INVALID_GITHUB_SHA')
 need(STAGE.is_dir() and RELEASES.is_dir() and OVERLAY.is_file(),'DEPLOY_PATHS_MISSING')
 staged={name:STAGE/name for name in COPY_FILES}
 for name,path in staged.items():need(path.is_file() and path.stat().st_size>0,'STAGED_FILE_MISSING_'+name)
 image=staged[IMAGE]
 need(jpeg_dimensions(image)==(1491,1055),'BOYS_IMAGE_NOT_ORIGINAL_1491x1055')
 home=staged['index.html'].read_text()
 need(IMAGE_URL in home and 'id="publicSeoFallback"' in home,'HOMEPAGE_IMAGE_OR_SSR_MISSING')
 need('<h1>' in home and '<nav' in home and '<footer' in home,'HOMEPAGE_NOT_SEMANTIC')
 for name in ('about.html','team.html','privacy.html'):
  page=staged[name].read_text()
  for marker in ('<title>','<meta name="description"','<h1>','<nav','<footer','rel="canonical"'):
   need(marker in page,'PUBLIC_PAGE_SEMANTIC_MISSING_'+name+'_'+marker)
 robots=staged['robots.txt'].read_text()
 for bot in ('GPTBot','OAI-SearchBot','ClaudeBot','PerplexityBot','Google-Extended'):
  need('User-agent: '+bot in robots,'ROBOTS_BOT_MISSING_'+bot)
 sitemap=staged['sitemap.xml'].read_text()
 for slug in ('about','team','privacy'):
  need('https://neiscircle.site/'+slug in sitemap,'SITEMAP_ROUTE_MISSING_'+slug)
 llms=staged['llms.txt'].read_text()
 need('NEIS Circle Student Team' in llms and 'Eyad Ahmed' in llms and
      'https://neiscircle.site/team' in llms,'LLMS_PROFILE_INCOMPLETE')
 run(COMPOSE+['config','--quiet'],timeout=60)
 live=mounts('supabase-caddy','/srv/neis-circle')
 caddy_paths=mounts('supabase-caddy','/etc/caddy/Caddyfile')
 if not caddy_paths:
  caddy_dirs=mounts('supabase-caddy','/etc/caddy')
  caddy_paths=[p/'Caddyfile' for p in caddy_dirs]
 need(len(live)==len(caddy_paths)==1,'LIVE_MOUNTS_AMBIGUOUS')
 old=live[0];caddy_file=caddy_paths[0]
 need(old.parent==RELEASES and old.is_dir(),'LIVE_RELEASE_NOT_IMMUTABLE')
 need(caddy_file.is_file(),'CADDYFILE_MISSING')
 overlay_before=OVERLAY.read_text()
 need(overlay_before.count(str(old))==1,'FRONTEND_OVERLAY_BIND_MISMATCH')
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
 # Verify every existing file outside the allowlist is byte-for-byte identical.
 allowed=set(COPY_FILES)
 for old_file in old.rglob('*'):
  if not old_file.is_file():continue
  rel=str(old_file.relative_to(old))
  if rel in allowed:continue
  new_file=temp/rel
  need(new_file.is_file() and digest(old_file)==digest(new_file),'UNRELATED_FILE_CHANGED_'+rel)
 new_count=sum(p.is_file() for p in temp.rglob('*'))
 expected_new=sum(1 for name in COPY_FILES if not (old/name).is_file())
 need(new_count==count+expected_new,'RELEASE_FILE_COUNT_MISMATCH')
 need(jpeg_dimensions(temp/IMAGE)==(1491,1055),'LIVE_RELEASE_BOYS_IMAGE_INVALID')
 target_index=(temp/'index.html').read_text()
 need('scripts/i18n-formatters-v1.js?v=20261204-ar-rtl-v4' in target_index and
      'scripts/03-auth-i18n.js?v=20261204-ar-rtl-v3' in target_index and
      'scripts/05-social.js?v=20261204-ar-rtl-v5' in target_index and
      'scripts/articles-v27.js?v=20261204-ar-rtl-v2' in target_index and
      'scripts/language-quality-v1.js?v=20261204-quality-v5' in target_index,
      'LOCALIZATION_ASSET_CACHE_VERSIONS_MISMATCH')
 temp.rename(target)
 caddy_before=caddy_file.read_text()
 backup=STAGE/'previous-release.txt'
 backup.write_text(str(old));backup.chmod(0o600)
 caddy_backup=STAGE/'Caddyfile.before'
 caddy_backup.write_text(caddy_before);caddy_backup.chmod(0o600)
 switched=False
 try:
  updated=add_clean_routes(caddy_file)
  caddy_file.write_text(updated)
  run(DOCKER+['exec','supabase-caddy','caddy','validate','--config','/etc/caddy/Caddyfile'],timeout=50)
  OVERLAY.write_text(overlay_before.replace(str(old),str(target),1))
  run(COMPOSE+['config','--quiet'],timeout=60)
  switched=True
  run(COMPOSE+['up','-d','--no-deps','caddy'],timeout=180)
  cid=run(COMPOSE+['ps','-q','caddy'],timeout=25).strip()
  need(bool(cid),'CADDY_CONTAINER_NOT_RUNNING')
  live_root=run(DOCKER+['exec',cid,'cat','/srv/neis-circle/index.html'],timeout=30)
  need('id="publicSeoFallback"' in live_root and IMAGE_URL in live_root,'LIVE_HOMEPAGE_IMAGE_MISSING')
  live_image=run(DOCKER+['exec',cid,'sha256sum','/srv/neis-circle/'+IMAGE],timeout=25).split()[0]
  need(live_image==digest(image),'LIVE_BOYS_IMAGE_HASH_MISMATCH')
  live_config=run(DOCKER+['exec',cid,'cat','/etc/caddy/Caddyfile'],timeout=25)
  for slug in ('about','team','privacy'):
   need('rewrite /'+slug+' /'+slug+'.html' in live_config or 'handle /'+slug in live_config,
        'LIVE_CADDY_ROUTE_MISSING_'+slug)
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
 print('PUBLIC_SSR_HOME_ABOUT_TEAM_PRIVACY=DEPLOYED')
 print('HOMEPAGE_BOYS_IMAGE=VISIBLE_1491x1055')
 print('ARABIC_I18N_HELPERS_AND_RTL=DEPLOYED')
 print('CADDY_PUBLIC_ROUTES=ABOUT_TEAM_PRIVACY')
 print('DATABASE_AUTH_SUPABASE_AND_OTHER_SERVICES=UNCHANGED')
if __name__=='__main__':
 try:main()
 except Exception as error:
  print('PUBLIC_PAGES_DEPLOY=FAILED_'+str(error)[:260],file=sys.stderr)
  sys.exit(1)
