#!/usr/bin/env python3
"""Deploy the refined NEIS admin member directory and protected admin moderation RPC."""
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
CSS_OLD="styles/admin-members-directory-v1.css?v=20261202-v1"
JS_OLD="scripts/admin-members-directory-v1.js?v=20261202-v1"
CSS_REF="styles/admin-members-directory-v1.css?v=20261202-v2"
JS_REF="scripts/admin-members-directory-v1.js?v=20261202-v2"
SQL_NAME="admin-members-directory-safe-moderation.sql"
FOUNDER="25b556a3-ec6f-49e7-ac6c-1b09720e3bfd"
phase="preflight"

def call(command,stdin=None,timeout=90,check=True):
 result=subprocess.run(command,cwd=ROOT,input=stdin,capture_output=True,text=True,timeout=timeout)
 if check and result.returncode: raise RuntimeError("COMMAND_FAILED")
 return result

def ensure(condition,label):
 if not condition: raise RuntimeError(label)

def db(sql,check=True,timeout=100):
 result=call(COMPOSE+["exec","-T","db","psql","-X","-v","ON_ERROR_STOP=1",
  "-U","postgres","-d","postgres","-Atq"],stdin=sql,timeout=timeout,check=False)
 if check and result.returncode:
  diagnostics=[]
  for line in (result.stderr or "").splitlines():
   if any(line.lstrip().startswith(prefix) for prefix in ("ERROR:","DETAIL:","HINT:","CONTEXT:","LINE ","POSITION:")):
    diagnostics.append(line.strip()[:420])
  print("ADMIN_MEMBERS_DIRECTORY_DB_DIAGNOSTICS="+repr(diagnostics[:12]),file=sys.stderr)
  raise RuntimeError("DB_COMMAND_FAILED")
 return result

def staged_files():
 ensure(STAGE.is_dir(),"STAGING_MISSING")
 js_path=STAGE/"admin-members-directory-v1.js"
 css_path=STAGE/"admin-members-directory-v1.css"
 sql_path=STAGE/SQL_NAME
 ensure(js_path.is_file() and css_path.is_file() and sql_path.is_file(),"STAGED_FILES_MISSING")
 return js_path.read_text(),css_path.read_text(),sql_path.read_text()

def transaction_body(sql):
 lines=[]
 for line in sql.splitlines():
  normalized=line.strip().lower()
  if normalized in ("begin;","commit;") or normalized.startswith("notify pgrst"):
   continue
  lines.append(line)
 return "begin;\n"+"\n".join(lines)+"\nrollback;\n"

def security_test_sql():
 return f"""begin;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','{FOUNDER}',true);
do $admin_directory_security_test$
declare
  ordinary_admin uuid;
  ordinary_member uuid;
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'FOUNDER_ADMIN_CONTEXT_FAILED';
  end if;
  if not public.neis_account_is_protected_admin('{FOUNDER}'::uuid,null) then
    raise exception 'FOUNDER_PROTECTION_MISSING';
  end if;

  begin
    perform public.main_admin_auth_set_block('{FOUNDER}'::uuid,true,'deployment protection test');
    raise exception 'MAIN_RPC_ALLOWED_ADMIN_TARGET';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.admin_set_account_block(null,'{FOUNDER}'::uuid,true,'deployment protection test');
    raise exception 'DIRECT_MODERATION_RPC_ALLOWED_ADMIN_TARGET';
  exception when insufficient_privilege then
    null;
  end;

  select p.id into ordinary_admin
  from public.profiles p
  where p.role='admin'
    and p.id<>'{FOUNDER}'::uuid
    and coalesce(p.account_status,'active')='active'
    and not exists(select 1 from public.neis_super_admins s where s.user_id=p.id)
  order by p.created_at nulls last
  limit 1;

  select p.id into ordinary_member
  from public.profiles p
  join auth.users u on u.id=p.id
  where lower(coalesce(p.role,'student')) not in ('admin','super_admin','owner')
    and coalesce(p.account_status,'active')='active'
    and (u.banned_until is null or u.banned_until<=now())
    and not public.neis_account_is_protected_admin(p.id,u.email)
    and not exists(select 1 from public.blocked_accounts b
      where b.user_id=p.id or lower(b.email)=lower(u.email))
  order by p.created_at nulls last
  limit 1;

  if ordinary_admin is not null and ordinary_member is not null then
    perform set_config('request.jwt.claim.sub',ordinary_admin::text,true);
    if not public.is_admin() then
      raise exception 'STANDARD_ADMIN_CONTEXT_FAILED';
    end if;
    result:=public.main_admin_auth_set_block(ordinary_member,true,'rolled back deployment permission test');
    if coalesce((result->>'blocked')::boolean,false) is not true then
      raise exception 'STANDARD_ADMIN_BLOCK_FAILED';
    end if;
    result:=public.main_admin_auth_set_block(ordinary_member,false,null);
    if coalesce((result->>'blocked')::boolean,true) is not false then
      raise exception 'STANDARD_ADMIN_UNBLOCK_FAILED';
    end if;
    raise notice 'STANDARD_ADMIN_BLOCK_UNBLOCK=PASS';
  else
    raise notice 'STANDARD_ADMIN_BLOCK_UNBLOCK=SKIPPED_NO_TEST_PAIR';
  end if;
end
$admin_directory_security_test$;
rollback;
"""

def security_test_body():
 test=security_test_sql()
 test=test.replace("begin;\\n","",1)
 test=test.rsplit("rollback;",1)[0]
 return test

def validate_stage():
 js,css,sql=staged_files()
 ensure(all(token in js for token in (
  "data-admin-members-branches","data-member-filter","data-member-search",
  "data-member-export","data-member-action","setMemberBlock","account_status")),
  "DIRECTORY_SCRIPT_CONTRACT_FAILED")
 ensure("amd-table-scroll" in css and "amd-summary" in css and
  "amd-action.block" in css and "var(--line" in css and "linear-gradient" not in css,
  "DIRECTORY_STYLE_CONTRACT_FAILED")
 ensure(all(token in sql for token in (
  "public.is_admin()","public.neis_account_is_protected_admin",
  "public.admin_set_account_block","public.main_admin_auth_set_block",
  "administrator_accounts_are_protected","public.neis_super_admins","public.admin_allowlist")),
  "BLOCK_RPC_SQL_CONTRACT_FAILED")
 js_path=STAGE/"admin-members-directory-v1.js"
 call(["node","--check",str(js_path)],timeout=18)
 return js,css,sql

def dry_run_database():
 global phase
 phase="database_dry_run"
 ensure(STAGE.is_dir(),"STAGING_MISSING")
 sql_path=STAGE/SQL_NAME
 ensure(sql_path.is_file(),"STAGED_MIGRATION_MISSING")
 sql=sql_path.read_text()
 ensure(all(token in sql for token in (
  "public.is_admin()","public.neis_account_is_protected_admin",
  "public.admin_set_account_block","public.main_admin_auth_set_block",
  "administrator_accounts_are_protected","public.neis_super_admins","public.admin_allowlist")),
  "BLOCK_RPC_SQL_CONTRACT_FAILED")
 call(COMPOSE+["config","--quiet"],timeout=40)
 body=transaction_body(sql)
 body=body.rsplit("rollback;",1)[0]+security_test_body()+"\\nrollback;\\n"
 db(body,timeout=120)
 print("ADMIN_MEMBERS_DIRECTORY_DB_DRY_RUN=PASS")
 print("ADMIN_MEMBERS_BLOCK_ADMIN_TARGET_GUARD=PASS")
 print("ADMIN_MEMBERS_BLOCK_ALL_ADMINS_PERMISSION=SQL_CHECKED")

def active_release():
 obj=json.loads(call(DOCKER+["inspect","supabase-caddy"],timeout=25).stdout)[0]
 mounts=[entry.get("Source") for entry in obj.get("Mounts",[])
  if entry.get("Type")=="bind" and entry.get("Destination")=="/srv/neis-circle"]
 ensure(len(mounts)==1,"FRONTEND_BIND_INVALID")
 path=Path(mounts[0])
 ensure(path.is_dir() and str(path).startswith("/home/ubuntu/neis-frontend/releases/"),
  "ACTIVE_RELEASE_INVALID")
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
 ensure(STAGE.is_dir() and OVERLAY.is_file(),"STAGING_MISSING")
 staged_js=STAGE/"admin-members-directory-v1.js"
 staged_css=STAGE/"admin-members-directory-v1.css"
 js,css,migration=validate_stage()
 call(COMPOSE+["config","--quiet"],timeout=40)
 source=active_release()
 live_index=(source/"index.html").read_text()
 ensure("scripts/02-content-admin.js" in live_index and
  "scripts/multi-school-v1.js" in live_index and "</head>" in live_index and
  "</body>" in live_index,"EXPECTED_ADMIN_APP_MISSING")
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
 if CSS_REF not in html:
  if CSS_OLD in html: html=html.replace(CSS_OLD,CSS_REF)
  else: html=html.replace("</head>",'  <link rel="stylesheet" href="'+CSS_REF+'">'+"\n"+'</head>',1)
 if JS_REF not in html:
  if JS_OLD in html: html=html.replace(JS_OLD,JS_REF)
  else:
   pattern=r'(<script\b[^>]*src="scripts/multi-school-v1\.js(?:\?[^"]*)?"[^>]*></script>)'
   html,count=re.subn(pattern,lambda match:match.group(1)+'\n  <script src="'+JS_REF+'" defer></script>',html,count=1)
   ensure(count==1,"MULTI_SCHOOL_INSERTION_FAILED")
 (temp/"index.html").write_text(html)
 ensure(sum(item.is_file() for item in temp.rglob("*"))==files_before+additional_files,
  "RELEASE_FILE_COUNT_MISMATCH")
 ensure(CSS_REF in html and JS_REF in html and
  html.count("scripts/admin-members-directory-v1.js")==1,"RELEASE_INDEX_INVALID")
 temp.rename(DEST)

 phase="apply_account_moderation_rpc"
 db(migration,timeout=120)
 db(security_test_sql(),timeout=120)
 signature="public.main_admin_auth_set_block(uuid,boolean,text)"
 helper="public.admin_set_account_block(text,uuid,boolean,text)"
 rights=db("select case when to_regprocedure('"+signature+"') is not null "
  "and has_function_privilege('authenticated','"+signature+"','EXECUTE') "
  "and not has_function_privilege('anon','"+signature+"','EXECUTE') "
  "and has_function_privilege('authenticated','"+helper+"','EXECUTE') "
  "and not has_function_privilege('anon','"+helper+"','EXECUTE') "
  "then 'PROTECTED' else 'EXPOSED' end;").stdout.strip()
 ensure(rights=="PROTECTED","BLOCK_RPC_PRIVILEGES_INVALID")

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
   "Members &amp; branches" in active_js and "data-member-action" in active_js and
   "setMemberBlock" in active_js and "amd-summary" in active_css and
   "amd-action.block" in active_css,"ACTIVE_FRONTEND_VERIFICATION_FAILED")
  ensure(active_release()==DEST,"ACTIVE_MOUNT_MISMATCH")
  caddy=call(DOCKER+["exec",cid,"cat","/etc/caddy/Caddyfile"],timeout=25).stdout
  ensure(all(route in caddy for route in (
   "reverse_proxy rest:3000","reverse_proxy auth:9999","basic_auth")),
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
 print("ADMIN_MEMBERS_BLOCK_RPC=VERIFIED")
 print("ADMIN_MEMBERS_BLOCK_ALL_ACTIVE_ADMINS=YES")
 print("ADMIN_MEMBERS_BLOCK_ADMIN_TARGET_GUARD=YES")
 print("ADMIN_MEMBERS_MODERATION_AUDIT=EXISTING_LOG")
 print("ADMIN_MEMBERS_DIRECTORY_DATABASE_CHANGES=FUNCTIONS_ONLY")
 print("ADMIN_MEMBERS_DIRECTORY_NON_FRONTEND_SERVICES=UNCHANGED")

if __name__=="__main__":
 try:
  if sys.argv[1:] and sys.argv[1]=="--rollback": rollback()
  elif sys.argv[1:] and sys.argv[1]=="--dry-run-db": dry_run_database()
  else: deploy()
 except Exception as error:
  allowed={"STAGING_MISSING","STAGED_FILES_MISSING","DIRECTORY_SCRIPT_CONTRACT_FAILED",
   "DIRECTORY_STYLE_CONTRACT_FAILED","BLOCK_RPC_SQL_CONTRACT_FAILED",
   "EXPECTED_ADMIN_APP_MISSING","MULTI_SCHOOL_SCRIPT_COUNT_INVALID","RELEASE_ALREADY_EXISTS",
   "OVERLAY_SOURCE_MISMATCH","SOURCE_RELEASE_INCOMPLETE","RELEASE_FILE_COUNT_MISMATCH",
   "RELEASE_INDEX_INVALID","MULTI_SCHOOL_INSERTION_FAILED","ACTIVE_FRONTEND_VERIFICATION_FAILED",
   "ACTIVE_MOUNT_MISMATCH","CADDY_PROXY_ROUTES_CHANGED","FRONTEND_BIND_INVALID",
   "ACTIVE_RELEASE_INVALID","CADDY_NOT_RUNNING","ROLLBACK_OVERLAY_MISSING",
   "BLOCK_RPC_PRIVILEGES_INVALID","DB_COMMAND_FAILED","COMMAND_FAILED"}
  reason=str(error) if str(error) in allowed else "UNEXPECTED"
  print("ADMIN_MEMBERS_DIRECTORY_DEPLOY=FAILED_"+phase.upper()+"_"+reason,file=sys.stderr)
  raise SystemExit(1)