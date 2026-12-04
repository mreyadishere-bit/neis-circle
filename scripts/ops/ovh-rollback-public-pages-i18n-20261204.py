#!/usr/bin/env python3
from pathlib import Path
import json,os,subprocess,sys
ROOT=Path('/home/ubuntu/neis-supabase')
RELEASES=Path('/home/ubuntu/neis-frontend/releases')
OVERLAY=ROOT/'docker-compose.frontend-public.yml'
RUN=os.environ.get('GITHUB_RUN_ID','manual')
ATTEMPT=os.environ.get('GITHUB_RUN_ATTEMPT','1')
REV=os.environ.get('GITHUB_SHA','')[:12]
STAGE=Path('/home/ubuntu/neis-backups')/f'public-pages-i18n-{RUN}-{ATTEMPT}'
DOCKER=['sudo','-n','/usr/bin/docker']
COMPOSE=DOCKER+['compose']+[v for name in (
 'docker-compose.yml','docker-compose.security.yml','docker-compose.caddy.yml',
 'docker-compose.frontend-public.yml','docker-compose.auth-public-direct.yml'
) for v in ('-f',name)]
def run(args,timeout=160):
 p=subprocess.run(args,cwd=ROOT,capture_output=True,text=True,timeout=timeout)
 if p.returncode:raise RuntimeError((p.stderr or '')[-250:])
 return p.stdout
def main():
 pointer=STAGE/'previous-release.txt'
 backup=STAGE/'Caddyfile.before'
 if not pointer.is_file() or not backup.is_file():
  print('PUBLIC_PAGES_ROLLBACK=NO_BACKUP');return
 info=json.loads(run(DOCKER+['inspect','supabase-caddy'],timeout=25))[0]
 live=[Path(m['Source']) for m in info.get('Mounts',[]) if m.get('Destination')=='/srv/neis-circle' and m.get('Type')=='bind']
 cfg=[Path(m['Source']) for m in info.get('Mounts',[]) if m.get('Destination')=='/etc/caddy/Caddyfile' and m.get('Type')=='bind']
 if not cfg:
  dirs=[Path(m['Source']) for m in info.get('Mounts',[]) if m.get('Destination')=='/etc/caddy' and m.get('Type')=='bind']
  cfg=[p/'Caddyfile' for p in dirs]
 previous=Path(pointer.read_text().strip())
 expected=RELEASES/('public-pages-i18n-'+REV)
 if len(live)!=1 or len(cfg)!=1 or live[0]!=expected or previous.parent!=RELEASES or not previous.is_dir():
  print('PUBLIC_PAGES_ROLLBACK=SKIPPED_UNEXPECTED_ACTIVE_RELEASE');return
 overlay=OVERLAY.read_text()
 if overlay.count(str(expected))!=1:
  print('PUBLIC_PAGES_ROLLBACK=SKIPPED_OVERLAY_MISMATCH');return
 OVERLAY.write_text(overlay.replace(str(expected),str(previous),1))
 cfg[0].write_text(backup.read_text())
 run(COMPOSE+['config','--quiet'],timeout=60)
 run(COMPOSE+['up','-d','--no-deps','caddy'],timeout=180)
 print('PUBLIC_PAGES_ROLLBACK=COMPLETE')
if __name__=='__main__':
 try:main()
 except Exception as error:
  print('PUBLIC_PAGES_ROLLBACK=FAILED_'+str(error)[:220],file=sys.stderr)
  sys.exit(1)
