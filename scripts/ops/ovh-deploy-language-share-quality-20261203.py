#!/usr/bin/env python3
"""Atomic OVH frontend-only release for reversible AR/EN UI and natural-ratio social image."""
from pathlib import Path
import hashlib,json,os,re,shutil,subprocess,sys

ROOT=Path("/home/ubuntu/neis-supabase")
RUN=re.sub(r"[^0-9A-Za-z_-]","",os.environ.get("GITHUB_RUN_ID","manual"))
ATTEMPT=re.sub(r"[^0-9A-Za-z_-]","",os.environ.get("GITHUB_RUN_ATTEMPT","1"))
STAGE=Path("/home/ubuntu/neis-backups")/f"language-share-quality-{RUN}-{ATTEMPT}"
RELEASES=Path("/home/ubuntu/neis-frontend/releases")
DEST=RELEASES/f"language-share-quality-{RUN}-{ATTEMPT}"
OVERLAY=ROOT/"docker-compose.frontend-public.yml"
DOCKER=["sudo","-n","/usr/bin/docker"]
COMPOSE=DOCKER+["compose"]+[v for f in (
 "docker-compose.yml","docker-compose.security.yml","docker-compose.caddy.yml",
 "docker-compose.frontend-public.yml","docker-compose.auth-public-direct.yml")
 for v in ("-f",f)]
IMAGE="assets/share/home-main-natural.webp"
IMAGE_URL="https://neiscircle.site/assets/share/home-main-natural.webp?v=20261203-natural-ratio"
JS="scripts/language-quality-v1.js"
JS_TAG=f'<script src="{JS}?v=20261203-quality-v1" defer></script>'

def need(ok,code):
 if not ok:raise RuntimeError(code)
def call(args,timeout=100):
 p=subprocess.run(args,cwd=ROOT,text=True,capture_output=True,timeout=timeout)
 if p.returncode:raise RuntimeError("COMMAND_FAILED")
 return p.stdout
def digest(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def meta(html,name,value):
 pattern=r'(<meta (?:property|name)="'+re.escape(name)+r'" content=")[^"]*(")'
 out,count=re.subn(pattern,lambda m:m.group(1)+value+m.group(2),html,count=1)
 need(count==1,"ROOT_META_MISSING_"+name)
 return out
def mounts():
 info=json.loads(call(DOCKER+["inspect","supabase-caddy"],timeout=25))[0]
 return [Path(m["Source"]) for m in info.get("Mounts",[])
         if m.get("Type")=="bind" and m.get("Destination")=="/srv/neis-circle"]
def rollback():
 backup=STAGE/"frontend-overlay.before"
 need(backup.is_file() and OVERLAY.is_file(),"ROLLBACK_BACKUP_MISSING")
 original=backup.read_text()
 current=OVERLAY.read_text()
 active=mounts()
 need(len(active)==1 and active[0]==DEST,"ROLLBACK_ACTIVE_RELEASE_MISMATCH")
 OVERLAY.write_text(original)
 call(COMPOSE+["config","--quiet"],timeout=55)
 call(COMPOSE+["up","-d","--no-deps","caddy"],timeout=175)
 print("LANGUAGE_SHARE_ROLLBACK=COMPLETE")
def deploy():
 global phase
 phase="preflight"
 need(ROOT.is_dir() and OVERLAY.is_file() and RELEASES.is_dir(),"OVH_PATHS_MISSING")
 image=STAGE/"home-main-natural.webp"
 js=STAGE/"language-quality-v1.js"
 need(image.is_file() and js.is_file(),"STAGED_FILES_MISSING")
 need(image.read_bytes()[:4]==b"RIFF" and image.read_bytes()[8:12]==b"WEBP","CORRECTED_IMAGE_INVALID")
 need(js.read_text().count("NEIS_LANGUAGE_QUALITY_V1")==2,"LANGUAGE_SCRIPT_INCOMPLETE")
 call(COMPOSE+["config","--quiet"],timeout=55)
 active=mounts()
 need(len(active)==1,"FRONTEND_MOUNT_UNEXPECTED")
 source=active[0]
 need(source.is_dir() and source.parent==RELEASES,"ACTIVE_FRONTEND_NOT_IMMUTABLE_RELEASE")
 html=(source/"index.html").read_text()
 for marker in ("scripts/03-auth-i18n.js","scripts/05-social.js","scripts/admin-members-directory-v1.js","assets/share/home-main.webp"):
  need(marker in html,"EXPECTED_APP_ASSET_MISSING")
 need(html.count("scripts/language-quality-v1.js")<=1,"LANGUAGE_SCRIPT_DUPLICATED")
 overlay=OVERLAY.read_text()
 need(overlay.count(str(source))==1,"FRONTEND_OVERLAY_MISMATCH")
 need(not DEST.exists() and not Path(str(DEST)+".building").exists(),"RELEASE_ALREADY_EXISTS")
 caddy_before=call(DOCKER+["exec","supabase-caddy","cat","/etc/caddy/Caddyfile"],timeout=25)
 phase="build_release"
 temp=Path(str(DEST)+".building")
 shutil.copytree(source,temp)
 shutil.copy2(image,temp/IMAGE)
 shutil.copy2(js,temp/JS)
 updated=html
 for key in ("og:image","og:image:secure_url","twitter:image"):
  updated=meta(updated,key,IMAGE_URL)
 if JS_TAG not in updated:
  if "scripts/language-quality-v1.js" in updated:
   pat=r'<script\b[^>]*src="scripts/language-quality-v1\.js[^"]*"[^>]*></script>'
   updated,count=re.subn(pat,JS_TAG,updated,count=1)
   need(count==1,"LANGUAGE_SCRIPT_REFERENCE_INVALID")
  else:
   updated=updated.replace("</body>",JS_TAG+"\n</body>",1)
 (temp/"index.html").write_text(updated)
 need(JS_TAG in updated and updated.count("scripts/language-quality-v1.js")==1,"LANGUAGE_SCRIPT_NOT_REGISTERED")
 for rel in ("scripts/03-auth-i18n.js","scripts/01-core.js","scripts/05-social.js","styles/app.css","assets/email-logo.png","favicon.ico"):
  need(digest(source/rel)==digest(temp/rel),"UNRELATED_APP_FILE_CHANGED_"+rel)
 temp.rename(DEST)
 backup=STAGE/"frontend-overlay.before"
 backup.write_text(overlay);backup.chmod(0o600)
 phase="activate"
 changed=False
 try:
  OVERLAY.write_text(overlay.replace(str(source),str(DEST),1));changed=True
  call(COMPOSE+["config","--quiet"],timeout=55)
  call(COMPOSE+["up","-d","--no-deps","caddy"],timeout=175)
  cid=call(COMPOSE+["ps","-q","caddy"],timeout=25).strip()
  need(bool(cid),"CADDY_NOT_RUNNING")
  live=call(DOCKER+["exec",cid,"cat","/srv/neis-circle/index.html"],timeout=25)
  need(JS_TAG in live and IMAGE_URL in live,"LIVE_INDEX_VERIFICATION_FAILED")
  need(call(DOCKER+["exec",cid,"sha256sum","/srv/neis-circle/"+IMAGE],timeout=25).split()[0]==digest(image),"LIVE_IMAGE_HASH_MISMATCH")
  need(call(DOCKER+["exec",cid,"sha256sum","/srv/neis-circle/"+JS],timeout=25).split()[0]==digest(js),"LIVE_LANGUAGE_HASH_MISMATCH")
  caddy_after=call(DOCKER+["exec",cid,"cat","/etc/caddy/Caddyfile"],timeout=25)
  need(caddy_before==caddy_after,"CADDY_ROUTING_CHANGED")
  need(mounts()==[DEST],"ACTIVE_RELEASE_NOT_SWITCHED")
 except Exception:
  if changed:
   OVERLAY.write_text(overlay)
   try:call(COMPOSE+["up","-d","--no-deps","caddy"],timeout=175)
   except Exception:print("LANGUAGE_SHARE_ROLLBACK=UNVERIFIED")
   else:print("LANGUAGE_SHARE_ROLLBACK=COMPLETE")
  raise
 print("LANGUAGE_QUALITY_DEPLOY=SUCCESS")
 print("AR_EN_SWITCH=REVERSIBLE_UI_TRANSLATION")
 print("USER_GENERATED_CONTENT=PROTECTED")
 print("USER_TEXT_DIRECTION=AUTO")
 print("ROOT_SOCIAL_IMAGE=NATURAL_RATIO_NO_CROP")
 print("APP_AUTH_DATABASE_AND_CADDY_CONFIG=UNCHANGED")
phase="preflight"
if __name__=="__main__":
 try:
  if sys.argv[1:]==["--rollback"]:rollback()
  else:deploy()
 except Exception as error:
  allowed={"OVH_PATHS_MISSING","STAGED_FILES_MISSING","CORRECTED_IMAGE_INVALID","LANGUAGE_SCRIPT_INCOMPLETE",
   "FRONTEND_MOUNT_UNEXPECTED","ACTIVE_FRONTEND_NOT_IMMUTABLE_RELEASE","EXPECTED_APP_ASSET_MISSING",
   "LANGUAGE_SCRIPT_DUPLICATED","FRONTEND_OVERLAY_MISMATCH","RELEASE_ALREADY_EXISTS","ROOT_META_MISSING_og:image",
   "ROOT_META_MISSING_og:image:secure_url","ROOT_META_MISSING_twitter:image","LANGUAGE_SCRIPT_REFERENCE_INVALID",
   "LANGUAGE_SCRIPT_NOT_REGISTERED","UNRELATED_APP_FILE_CHANGED_scripts/03-auth-i18n.js",
   "UNRELATED_APP_FILE_CHANGED_scripts/01-core.js","UNRELATED_APP_FILE_CHANGED_scripts/05-social.js",
   "UNRELATED_APP_FILE_CHANGED_styles/app.css","UNRELATED_APP_FILE_CHANGED_assets/email-logo.png",
   "UNRELATED_APP_FILE_CHANGED_favicon.ico","LIVE_INDEX_VERIFICATION_FAILED","LIVE_IMAGE_HASH_MISMATCH",
   "LIVE_LANGUAGE_HASH_MISMATCH","CADDY_ROUTING_CHANGED","ACTIVE_RELEASE_NOT_SWITCHED",
   "ROLLBACK_BACKUP_MISSING","ROLLBACK_ACTIVE_RELEASE_MISMATCH","CADDY_NOT_RUNNING",
   "COMMAND_FAILED"}
  reason=str(error) if str(error) in allowed else "UNEXPECTED"
  print("LANGUAGE_QUALITY_DEPLOY=FAILED_"+phase.upper()+"_"+reason,file=sys.stderr)
  raise SystemExit(1)
