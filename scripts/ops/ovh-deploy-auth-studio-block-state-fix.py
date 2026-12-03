#!/usr/bin/env python3
"""Atomically deploy the Auth Studio block/deactivation state-label fix.
Frontend-only: no database, auth-user, email, OAuth, or Caddy-route changes.
"""
from pathlib import Path
import hashlib, json, os, re, shutil, subprocess, sys

ROOT=Path("/home/ubuntu/neis-supabase")
STAGE=Path("/home/ubuntu/neis-backups/auth-studio-block-state-fix")
RELEASES=Path("/home/ubuntu/neis-frontend/releases")
OVERLAY=ROOT/"docker-compose.frontend-public.yml"
DOCKER=["sudo","-n","/usr/bin/docker"]
COMPOSE=DOCKER+["compose"]+[x for f in (
  "docker-compose.yml","docker-compose.security.yml","docker-compose.caddy.yml",
  "docker-compose.frontend-public.yml","docker-compose.auth-public-direct.yml"
) for x in ("-f",f)]
ASSET="scripts/main-admin-auth-studio-v5.js"
MARKER="20261203-block-state-fix"
phase="preflight"

def require(ok,reason):
  if not ok: raise RuntimeError(reason)

def run(cmd,timeout=100):
  p=subprocess.run(cmd,cwd=ROOT,capture_output=True,text=True,timeout=timeout)
  if p.returncode:
    raise RuntimeError("COMMAND_FAILED_"+str(p.returncode)+":"+(p.stderr or "")[-180:])
  return p.stdout

def digest(value):
  return hashlib.sha256(value.encode()).hexdigest()

def main():
  global phase
  incoming=STAGE/"main-admin-auth-studio-v5.js"
  require(incoming.is_file() and OVERLAY.is_file(),"STAGED_FILE_MISSING")
  js=incoming.read_text()
  require(all(x in js for x in (
    "function accountStateOf(u)",
    "if(status==='deactivated')return 'deactivated'",
    "if(status==='blocked'||u.banned===true)return 'blocked'",
    "Unavailable · deactivated separately",
    "blocked?'Unblock':'Block'",
    "main_admin_auth_set_block"
  )),"INVALID_AUTH_STUDIO_SOURCE")
  run(["node","--check",str(incoming)],timeout=18)
  run(COMPOSE+["config","--quiet"],timeout=55)

  obj=json.loads(run(DOCKER+["inspect","supabase-caddy"],timeout=25))[0]
  mounts=[x.get("Source") for x in obj.get("Mounts",[])
          if x.get("Type")=="bind" and x.get("Destination")=="/srv/neis-circle"]
  require(len(mounts)==1,"CADDY_MOUNT_MISSING")
  old=Path(mounts[0])
  require(old.parent==RELEASES and old.is_dir(),"UNEXPECTED_LIVE_RELEASE")
  original=OVERLAY.read_text()
  require(original.count(str(old))==1,"OVERLAY_SOURCE_CHANGED")
  html=(old/"index.html").read_text()
  require(html.count(ASSET)==1 and "scripts/user-activity-v1.js" in html,
          "LIVE_AUTH_STUDIO_ASSET_MISSING")
  require((old/ASSET).is_file(),"LIVE_AUTH_STUDIO_FILE_MISSING")
  count=sum(p.is_file() for p in old.rglob("*"))
  require(count>100,"LIVE_RELEASE_INCOMPLETE")

  revision=os.getenv("GITHUB_SHA","")[:12]
  require(bool(re.fullmatch(r"[a-f0-9]{12}",revision)),"INVALID_REVISION")
  target=RELEASES/("auth-studio-block-state-fix-"+revision)
  temp=Path(str(target)+".building")
  require(not target.exists() and not temp.exists(),"RELEASE_ALREADY_EXISTS")

  phase="prepare_release"
  shutil.copytree(old,temp)
  shutil.copy2(incoming,temp/ASSET)
  patched,n=re.subn(
    r"scripts/main-admin-auth-studio-v5\.js(?:\?[^\"\s]*)?",
    ASSET+"?v="+MARKER,
    html,count=1
  )
  require(n==1,"HTML_ASSET_PATCH_FAILED")
  (temp/"index.html").write_text(patched)
  require(sum(p.is_file() for p in temp.rglob("*"))==count,"RELEASE_FILE_COUNT_CHANGED")
  require(digest((temp/ASSET).read_text())==digest(js),"RELEASE_ASSET_MISMATCH")
  temp.rename(target)

  phase="activate_frontend"
  changed=False
  try:
    OVERLAY.write_text(original.replace(str(old),str(target),1))
    changed=True
    run(COMPOSE+["config","--quiet"],timeout=55)
    run(COMPOSE+["up","-d","--no-deps","caddy"],timeout=160)
    cid=run(COMPOSE+["ps","-q","caddy"],timeout=30).strip()
    require(bool(cid),"CADDY_UNAVAILABLE")
    live_html=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/index.html"],timeout=35)
    live_js=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/"+ASSET],timeout=35)
    require(ASSET+"?v="+MARKER in live_html and digest(live_js)==digest(js),
            "LIVE_ASSET_MISMATCH")
    require("function accountStateOf(u)" in live_js and
            "blocked?'Unblock':'Block'" in live_js,"LIVE_BLOCK_ACTION_MISSING")
    caddy=run(DOCKER+["exec",cid,"cat","/etc/caddy/Caddyfile"],timeout=35)
    require(all(x in caddy for x in (
      "reverse_proxy rest:3000","reverse_proxy auth:9999","basic_auth"
    )),"CADDY_ROUTING_CHANGED")
  except Exception:
    if changed:
      OVERLAY.write_text(original)
      try:
        run(COMPOSE+["up","-d","--no-deps","caddy"],timeout=150)
      except Exception:
        print("AUTH_STUDIO_BLOCK_FIX_ROLLBACK=UNVERIFIED")
      else:
        print("AUTH_STUDIO_BLOCK_FIX_ROLLBACK=OK")
    raise

  print("AUTH_STUDIO_BLOCK_STATE_FIX=DEPLOYED_VERIFIED")
  print("TRUE_BLOCKED_ACCOUNTS=UNBLOCK_ACTION")
  print("SELF_DEACTIVATED_ACCOUNTS=SEPARATE_STATUS_NO_UNBLOCK")
  print("DATABASE_AND_AUTH_USERS=UNCHANGED")
  print("EMAIL_AND_OAUTH=UNCHANGED")
  print("CADDY_ROUTES=UNCHANGED")
  print("PREVIOUS_RELEASE=RETAINED")

if __name__=="__main__":
  try:
    main()
  except Exception as error:
    safe=str(error)
    allowed={
      "STAGED_FILE_MISSING","INVALID_AUTH_STUDIO_SOURCE","CADDY_MOUNT_MISSING",
      "UNEXPECTED_LIVE_RELEASE","OVERLAY_SOURCE_CHANGED","LIVE_AUTH_STUDIO_ASSET_MISSING",
      "LIVE_AUTH_STUDIO_FILE_MISSING","LIVE_RELEASE_INCOMPLETE","INVALID_REVISION",
      "RELEASE_ALREADY_EXISTS","HTML_ASSET_PATCH_FAILED","RELEASE_FILE_COUNT_CHANGED",
      "RELEASE_ASSET_MISMATCH","CADDY_UNAVAILABLE","LIVE_ASSET_MISMATCH",
      "LIVE_BLOCK_ACTION_MISSING","CADDY_ROUTING_CHANGED"
    }
    if safe not in allowed and not safe.startswith("COMMAND_FAILED_"):
      safe="UNEXPECTED_FAILURE"
    print("AUTH_STUDIO_BLOCK_STATE_FIX=FAILED_"+phase.upper()+"_"+safe,file=sys.stderr)
    raise SystemExit(1)
