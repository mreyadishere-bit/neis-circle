#!/usr/bin/env python3
"""Apply the private, audited admin content-edit RPC without restarting services."""
from pathlib import Path
import os, re, subprocess, sys

ROOT=Path("/home/ubuntu/neis-supabase")
RUN=re.sub(r"[^0-9A-Za-z_-]","",os.environ.get("GITHUB_RUN_ID","manual"))
ATTEMPT=re.sub(r"[^0-9A-Za-z_-]","",os.environ.get("GITHUB_RUN_ATTEMPT","1"))
STAGE=Path("/home/ubuntu/neis-backups")/f"admin-content-edit-{RUN}-{ATTEMPT}"
SQL_NAMES=("20261204130000_admin_content_edit_audit.sql","20261204150000_admin_article_body_edit.sql")
DOCKER=["sudo","-n","/usr/bin/docker"]
COMPOSE=DOCKER+["compose"]+[v for name in (
 "docker-compose.yml","docker-compose.security.yml","docker-compose.caddy.yml",
 "docker-compose.frontend-public.yml","docker-compose.auth-public-direct.yml"
) for v in ("-f",name)]

def run(argv,stdin=None,timeout=120,check=True):
 p=subprocess.run(argv,cwd=ROOT,input=stdin,text=True,capture_output=True,timeout=timeout)
 if check and p.returncode:
  print("ADMIN_CONTENT_EDIT_COMMAND_FAILED="+(p.stderr or p.stdout)[-1800:],file=sys.stderr)
  raise RuntimeError("ADMIN_CONTENT_EDIT_COMMAND_FAILED")
 return p.stdout

def db(sql):
 return run(COMPOSE+["exec","-T","db","psql","-X","-v","ON_ERROR_STOP=1","-U","postgres","-d","postgres","-Atq"],stdin=sql,timeout=150)

def transaction_body(sql):
 lines=[]
 for line in sql.splitlines():
  if line.strip().lower() in ("begin;","commit;"):
   continue
  lines.append(line)
 return "begin;\n"+"\n".join(lines)

def smoke_sql():
 return r"""
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $admin_content_edit_smoke$
begin
  if to_regclass('public.admin_content_edit_audit') is null then
    raise exception 'ADMIN_CONTENT_AUDIT_TABLE_MISSING';
  end if;
  if to_regprocedure('public.admin_moderate_content_edit(text,text,jsonb,text)') is null then
    raise exception 'ADMIN_CONTENT_EDIT_RPC_MISSING';
  end if;
  if to_regprocedure('public.admin_content_edit_history(text,text,integer)') is null then
    raise exception 'ADMIN_CONTENT_EDIT_HISTORY_RPC_MISSING';
  end if;
  if to_regprocedure('public.admin_moderate_article_edit(bigint,jsonb,text)') is null then
    raise exception 'ADMIN_ARTICLE_EDIT_RPC_MISSING';
  end if;
  if has_function_privilege('anon','public.admin_moderate_article_edit(bigint,jsonb,text)','EXECUTE') then
    raise exception 'ANON_CAN_EXECUTE_ADMIN_ARTICLE_EDIT_RPC';
  end if;
  if has_function_privilege('anon','public.admin_moderate_content_edit(text,text,jsonb,text)','EXECUTE') then
    raise exception 'ANON_CAN_EXECUTE_ADMIN_EDIT_RPC';
  end if;
  if has_table_privilege('authenticated','public.admin_content_edit_audit','SELECT') then
    raise exception 'MEMBER_CAN_READ_ADMIN_AUDIT_TABLE';
  end if;
  if exists(select 1 from pg_policies where schemaname='public' and tablename='admin_content_edit_audit') then
    raise exception 'ADMIN_AUDIT_TABLE_HAS_PUBLIC_RLS_POLICY';
  end if;
  begin
    perform public.admin_moderate_content_edit('post','not-a-uuid','{"body":"test"}'::jsonb,'dry-run permission test');
    raise exception 'NON_ADMIN_EXECUTED_ADMIN_EDIT_RPC';
  exception when insufficient_privilege then
    null;
  end;
end
$admin_content_edit_smoke$;
"""

def main():
 if not ROOT.is_dir() or not STAGE.is_dir():
  raise RuntimeError("ADMIN_CONTENT_EDIT_PATHS_MISSING")
 sql_path=STAGE/SQL_NAME
 sql_paths=[STAGE/name for name in SQL_NAMES]
 for sql_path in sql_paths:
  if not sql_path.is_file() or sql_path.is_symlink() or sql_path.stat().st_size<10000:
   raise RuntimeError("ADMIN_CONTENT_EDIT_MIGRATION_MISSING:"+sql_path.name)
 sql="\n".join(path.read_text() for path in sql_paths)
 if "--dry-run-db" in sys.argv:
  body=transaction_body(sql)
  db(body+"\n"+smoke_sql()+"\nrollback;\n")
  print("ADMIN_CONTENT_EDIT_DB_DRY_RUN=PASS")
  print("ADMIN_CONTENT_EDIT_AUDIT_SECURITY=PASS")
  return
 run(COMPOSE+["config","--quiet"],timeout=60)
 # Record existing function and trigger definitions in a private stage file before applying.
 backup_sql=r"""
select pg_get_functiondef('public.touch_article_comment()'::regprocedure);
select pg_get_functiondef('public.set_opportunity_updated_at()'::regprocedure);
select pg_get_functiondef('public.touch_study_updated_at()'::regprocedure);
select pg_get_triggerdef(oid,true) from pg_trigger
where not tgisinternal and tgname in ('comments_notify_edit','article_comments_notify_edit','article_comments_touch');
"""
 backup=db(backup_sql)
 backup_path=STAGE/"admin-content-edit-before.sql"
 backup_path.write_text(backup)
 backup_path.chmod(0o600)
 db(sql)
 result=db(smoke_sql()+"\n")
 print("ADMIN_CONTENT_EDIT_MIGRATION=APPLIED")
 print("ADMIN_CONTENT_EDIT_RPC=VERIFIED")
 print("ADMIN_CONTENT_EDIT_PRIVATE_AUDIT=VERIFIED")
 print("DATABASE_SERVICES_RESTARTED=NO")

if __name__=="__main__":
 try:
  main()
 except Exception as error:
  print("ADMIN_CONTENT_EDIT_DEPLOY=FAILED_"+type(error).__name__+":"+str(error)[:260],file=sys.stderr)
  sys.exit(1)
