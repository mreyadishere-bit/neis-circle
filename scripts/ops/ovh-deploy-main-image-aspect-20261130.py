#!/usr/bin/env python3
"""Disable root social-preview metadata; preserve app and Caddy routing.

This release removes crawler-facing social-card tags only; it does not touch route config.
"""
from pathlib import Path
import hashlib,json,os,re,shutil,subprocess,sys

ROOT=Path('/home/ubuntu/neis-supabase')
RELEASES=Path('/home/ubuntu/neis-frontend/releases')
OVERLAY=ROOT/'docker-compose.frontend-public.yml'
STAGE=Path('/home/ubuntu/neis-backups/main-image-aspect-20261130')
DOCKER=['sudo','-n','/usr/bin/docker']
COMPOSE=DOCKER+['compose']+[p for f in (
 'docker-compose.yml','docker-compose.security.yml','docker-compose.caddy.yml',
 'docker-compose.frontend-public.yml','docker-compose.auth-public-direct.yml'
) for p in ('-f',f)]
def need(ok,msg):
 if not ok: raise RuntimeError(msg)
def run(args,timeout=100):
 p=subprocess.run(args,cwd=ROOT,text=True,capture_output=True,timeout=timeout)
 if p.returncode: raise RuntimeError('COMMAND_FAILED_'+(p.stderr or '')[-220:])
 return p.stdout
def digest(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
 rev=os.getenv('GITHUB_SHA','')[:12]
 need(bool(re.fullmatch('[0-9a-f]{12}',rev)),'BAD_REVISION')
 need(OVERLAY.is_file() and RELEASES.is_dir(),'FRONTEND_PATHS_MISSING')
 run(COMPOSE+['config','--quiet'],timeout=55)
 info=json.loads(run(DOCKER+['inspect','supabase-caddy'],timeout=25))[0]
 mounts=info.get('Mounts',[])
 roots=[Path(m['Source']) for m in mounts if m.get('Destination')=='/srv/neis-circle' and m.get('Type')=='bind']
 need(len(roots)==1 and roots[0].parent==RELEASES and roots[0].is_dir(),'LIVE_FRONTEND_MOUNT_UNEXPECTED')
 source=roots[0]
 old_overlay=OVERLAY.read_text()
 need(old_overlay.count(str(source))==1,'FRONTEND_OVERLAY_REFERENCE_UNEXPECTED')
 index=(source/'index.html').read_text()
 index=re.sub(r'^\\s*<meta\\s+(?:property="og:|name="twitter:)[^>]*>\\s*\\n?','',index,flags=re.I|re.M)
 need(not re.search(r'<meta\\s+(?:property="og:|name="twitter:)',index,re.I),'ROOT_SOCIAL_PREVIEW_META_STILL_PRESENT')
 for required in ('scripts/03-auth-i18n.js','scripts/user-activity-v1.js','original-tab-20261119'):
  need(required in index,'APP_MARKER_MISSING_'+required)
 need(not re.search(r'<meta\s+(?:property="og:|name="twitter:)',index,re.I),'ROOT_SOCIAL_PREVIEW_META_STILL_PRESENT')
 dest=RELEASES/('main-image-natural-'+rev)
 temp=Path(str(dest)+'.building')
 need(not dest.exists() and not temp.exists(),'RELEASE_ALREADY_EXISTS')
 shutil.copytree(source,temp)
 (temp/'index.html').write_text(index)
 for path in ('scripts/03-auth-i18n.js','scripts/user-activity-v1.js','scripts/pwa-install-v117.js',
              'styles/ui-v14.css','assets/email-logo.png','favicon.ico'):
  need(digest(temp/path)==digest(source/path),'UNRELATED_APP_FILE_CHANGED_'+path)
 temp.rename(dest)
 STAGE.mkdir(parents=True,exist_ok=True)
 backup=STAGE/('previous-release-'+rev+'.txt')
 backup.write_text(str(source));backup.chmod(0o600)
 changed=False
 try:
  OVERLAY.write_text(old_overlay.replace(str(source),str(dest),1));changed=True
  run(COMPOSE+['config','--quiet'],timeout=55)
  run(COMPOSE+['up','-d','--no-deps','caddy'],timeout=175)
  cid=run(COMPOSE+['ps','-q','caddy'],timeout=25).strip()
  need(bool(cid),'CADDY_NOT_RUNNING')
  live=run(DOCKER+['exec',cid,'cat','/srv/neis-circle/index.html'],timeout=25)
  need(not re.search(r'<meta\s+(?:property="og:|name="twitter:)',live,re.I),'LIVE_SOCIAL_PREVIEW_META_PRESENT')
 except Exception:
  if changed:
   OVERLAY.write_text(old_overlay)
   try: run(COMPOSE+['up','-d','--no-deps','caddy'],timeout=175)
   except Exception: print('MAIN_IMAGE_ROLLBACK=UNVERIFIED')
   else: print('MAIN_IMAGE_ROLLBACK=COMPLETE')
  raise
 print('ROOT_SOCIAL_PREVIEW=DISABLED_AND_METADATA_VERIFIED')
 print('CIRCLES_IMAGE=UNCHANGED')
 print('CADDY_ROUTING=UNCHANGED')
 print('DATABASE_SUPABASE_AUTH_AND_STUDENT_DATA=UNCHANGED')
if __name__=='__main__':
 try: main()
 except Exception as e:
  print('MAIN_IMAGE_DEPLOY=FAILED_'+str(e)[:220],file=sys.stderr);sys.exit(1)
