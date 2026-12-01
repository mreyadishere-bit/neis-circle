#!/usr/bin/env python3
"""Deploy only the NEIS Circle admin member directory into an immutable frontend release."""
import json, os, re, shutil, subprocess, sys
from pathlib import Path

ROOT=Path("/home/ubuntu/neis-supabase")
RUN_ID=re.sub(r"[^0-9A-Za-z_-]","",os.environ.get("GITHUB_RUN_ID","manual"))
ATTEMPT=re.sub(r"[^0-9A-Za-z_-]","",os.environ.get("GITHUB_RUN_ATTEMPT","1"))
STAGE=Path("/home/ubuntu/neis-backups")/f"admin-members-directory-{RUN_ID}-{ATTEMPT}"
DEST=Path("/home/ubuntu/neis-frontend/releases")/f"admin-members-directory-{RUN_ID}-{ATTEMPT}"
OVERLAY=ROOT/"docker-compose.frontend-public.yml"
BACKUP=STAGE/"frontend-public.before-admin-members-directory.yml"
DOCKER=["sudo","-n","/usr/bin/docker"]
COMPOSE=DOCKER+["compose"]+[x for name in (
 "docker-compose.yml","docker-compose.security.yml","docker-compose.caddy.yml",
 "docker-compose.frontend-public.yml","docker-compose.auth-public-direct.yml")
 for x in ("-f",name)]
CSS_REF="styles/admin-members-directory-v1.css?v=20261202-v1"
JS_REF="scripts/admin-members-directory-v1.js?v=20261202-v1"
phase="preflight"

def call(command,timeout=90,check=True):
 result=subprocess.run(command,cwd=ROOT,capture_output=True,text=True,timeout=timeout)
 if check and result.returncode: raise RuntimeError("COMMAND_FAILED")
 return result

def ensure(condition,label):
 if not condition: raise RuntimeError(label)

def active_release():
 obj=json.loads(call(DOCKER+["inspect","supabase-caddy"],timeout=25).stdout)[0]
 mounts=[entry.get("Source") for entry in obj.get("Mounts",[])
  if entry.get("Type")=="bind" and entry.get("Destination")=="/srv/neis-circle"]
 ensure(len(mounts)==1,"FRONTEND_BIND_INVALID")
 path=Path(mounts[0])
 ensure(path.is_dir() and str(path).startswith("/home/ubuntu/neis-frontend/releases/"),"ACTIVE_RELEASE_INVALID")
 return path

def rollback():
 if not BACKUP.is_file():
  print("ADMIN_MEMBERS_DIRECTORY_ROLLBACK=NOT_REQUIRED")
  return
 ensure(OVERLAY.is_file(),"ROLLBACK_OVERLAY_MISSING")
 original=BACKUP.read_text()
 if OVERLAY.read_text()!=original:
  OVERLAY.write_text(original)
  call(COMPOSE+["config","--quiet"],timeout=40)
  call(COMPOSE+["up","-d","--no-deps","caddy"],timeout=110)
 print("ADMIN_MEMBERS_DIRECTORY_ROLLBACK=RESTORED")

def deploy():
 global phase
 ensure(STAGE.is_dir() and OVERLAY.is_file(),"STAGED_FILES_MISSING")
 staged_js=STAGE/"admin-members-directory-v1.js"
 staged_css=STAGE/"admin-members-directory-v1.css"
 ensure(staged_js.is_file() and staged_css.is_file(),"STAGED_FILES_MISSING")
 js=staged_js.read_text()
 css=staged_css.read_text()
 ensure(all(token in js for token in (
  "data-admin-members-branches","data-member-filter","data-member-search",
  "data-member-export","amd-table-scroll","state.members")),"DIRECTORY_SCRIPT_CONTRACT_FAILED")
 ensure("amd-table-scroll" in css and "position:sticky" in css and "amd-directory" in css,
  "DIRECTORY_STYLE_CONTRACT_FAILED")
 call(["node","--check",str(staged_js)],timeout=18)
 call(COMPOSE+["config","--quiet"],timeout=40)
 source=active_release()
 live_index=(source/"index.html").read_text()
 ensure("scripts/02-content-admin.js" in live_index and
  "scripts/multi-school-v1.js" in live_index and
  "</head>" in live_index and "</body>" in live_index,"EXPECTED_ADMIN_APP_MISSING")
 css_already=CSS_REF in live_index
 js_already=JS_REF in live_index
 ensure(css_already==js_already,"DIRECTORY_REFERENCE_MISMATCH")
 ensure(live_index.count("scripts/multi-school-v1.js")==1,"MULTI_SCHOOL_SCRIPT_COUNT_INVALID")
 ensure(not DEST.exists() and not Path(str(DEST)+".building").exists(),"RELEASE_ALREADY_EXISTS")
 original_overlay=OVERLAY.read_text()
 ensure(original_overlay.count(str(source))==1,"OVERLAY_SOURCE_MISMATCH")
 files_before=sum(item.is_file() for item in source.rglob("*"))
 ensure(files_before>100,"SOURCE_RELEASE_INCOMPLETE")
 additional_files=sum(not (source/relative).is_file() for relative in (
  "scripts/admin-members-directory-v1.js","styles/admin-members-directory-v1.css"))

 phase="build_release"
 temp=Path(str(DEST)+".building")
 shutil.copytree(source,temp)
 shutil.copy2(staged_js,temp/"scripts/admin-members-directory-v1.js")
 shutil.copy2(staged_css,temp/"styles/admin-members-directory-v1.css")
 html=live_index
 updated=html
 if CSS_REF not in html:
  html=html.replace("</head>",'  <link rel="stylesheet" href="'+CSS_REF+'">'+"\n"+'</head>',1)
 if JS_REF not in html:
  pattern=r'(<script\b[^>]*src="scripts/multi-school-v1\.js(?:\?[^"]*)?"[^>]*></script>)'
  updated,count=re.subn(pattern,lambda match:match.group(1)+'\n  <script src="'+JS_REF+'" defer></script>',html,count=1)
  ensure(count==1,"MULTI_SCHOOL_INSERTION_FAILED")
 (temp/"index.html").write_text(updated)
 ensure(sum(item.is_file() for item in temp.rglob("*"))==files_before+additional_files,"RELEASE_FILE_COUNT_MISMATCH")
 ensure(CSS_REF in updated and JS_REF in updated and updated.count("scripts/admin-members-directory-v1.js")==1,
  "RELEASE_INDEX_INVALID")
 temp.rename(DEST)

 phase="activate_release"
 BACKUP.write_text(original_overlay)
 changed=False
 try:
  OVERLAY.write_text(original_overlay.replace(str(source),str(DEST),1))
  changed=True
  call(COMPOSE+["config","--quiet"],timeout=40)
  call(COMPOSE+["up","-d","--no-deps","caddy"],timeout=110)
  cid=call(COMPOSE+["ps","-q","caddy"],timeout=30).stdout.strip()
  ensure(bool(cid),"CADDY_NOT_RUNNING")
  active_html=call(DOCKER+["exec",cid,"cat","/srv/neis-circle/index.html"],timeout=25).stdout
  active_js=call(DOCKER+["exec",cid,"cat","/srv/neis-circle/scripts/admin-members-directory-v1.js"],timeout=25).stdout
  active_css=call(DOCKER+["exec",cid,"cat","/srv/neis-circle/styles/admin-members-directory-v1.css"],timeout=25).stdout
  ensure(CSS_REF in active_html and JS_REF in active_html and
   "Members &amp; branches" in active_js and "data-member-export" in active_js and
   "amd-table-scroll" in active_css and "position:sticky" in active_css,"ACTIVE_FRONTEND_VERIFICATION_FAILED")
  ensure(active_release()==DEST,"ACTIVE_MOUNT_MISMATCH")
  caddy=call(DOCKER+["exec",cid,"cat","/etc/caddy/Caddyfile"],timeout=25).stdout
  ensure(all(route in caddy for route in ("reverse_proxy rest:3000","reverse_proxy auth:9999","basic_auth")),
   "CADDY_PROXY_ROUTES_CHANGED")
 except Exception:
  if changed:
   OVERLAY.write_text(original_overlay)
   call(COMPOSE+["up","-d","--no-deps","caddy"],timeout=110,check=False)
   print("ADMIN_MEMBERS_DIRECTORY_ROLLBACK=RESTORED")
  raise
 print("ADMIN_MEMBERS_DIRECTORY_DEPLOY=SUCCESS")
 print("ADMIN_MEMBERS_DIRECTORY_RELEASE=IMMUTABLE")
 print("ADMIN_MEMBERS_DIRECTORY_TABLE=VERIFIED_IN_ACTIVE_CADDY")
 print("ADMIN_MEMBERS_DIRECTORY_FILTERS=SEARCH_SCHOOL_BRANCH_GRADE_ROLE_PROFILE_DETAILS")
 print("ADMIN_MEMBERS_DIRECTORY_EXPORT=CSV")
 print("ADMIN_MEMBERS_DIRECTORY_DATABASE_CHANGES=NONE")
 print("ADMIN_MEMBERS_DIRECTORY_NON_FRONTEND_SERVICES=UNCHANGED")

if __name__=="__main__":
 try:
  if sys.argv[1:] and sys.argv[1]=="--rollback": rollback()
  else: deploy()
 except Exception as error:
  allowed={"STAGED_FILES_MISSING","DIRECTORY_SCRIPT_CONTRACT_FAILED","DIRECTORY_STYLE_CONTRACT_FAILED",
   "EXPECTED_ADMIN_APP_MISSING","DIRECTORY_ALREADY_REFERENCED","MULTI_SCHOOL_SCRIPT_COUNT_INVALID",
   "RELEASE_ALREADY_EXISTS","OVERLAY_SOURCE_MISMATCH","SOURCE_RELEASE_INCOMPLETE",
   "RELEASE_FILE_COUNT_MISMATCH","RELEASE_INDEX_INVALID","DUPLICATE_DIRECTORY_SCRIPT",
   "MULTI_SCHOOL_INSERTION_FAILED","ACTIVE_FRONTEND_VERIFICATION_FAILED","ACTIVE_MOUNT_MISMATCH",
   "CADDY_PROXY_ROUTES_CHANGED","FRONTEND_BIND_INVALID","ACTIVE_RELEASE_INVALID",
   "CADDY_NOT_RUNNING","ROLLBACK_OVERLAY_MISSING","COMMAND_FAILED"}
  reason=str(error) if str(error) in allowed else "UNEXPECTED"
  print("ADMIN_MEMBERS_DIRECTORY_DEPLOY=FAILED_"+phase.upper()+"_"+reason,file=sys.stderr)
  raise SystemExit(1)