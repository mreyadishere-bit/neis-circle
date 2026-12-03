#!/usr/bin/env python3
"""Backup, then atomically suppress notifications for the explicitly deactivated target."""
from pathlib import Path
import hashlib, os, shutil, subprocess, sys

ROOT=Path("/home/ubuntu/neis-supabase")
BACKUPS=Path("/home/ubuntu/neis-backups")
STAGE=BACKUPS/"target-notification-suppression"
DOCKER=["sudo","-n","/usr/bin/docker"]
COMPOSE=DOCKER+["compose"]+[x for f in (
 "docker-compose.yml","docker-compose.security.yml","docker-compose.caddy.yml",
 "docker-compose.frontend-public.yml","docker-compose.auth-public-direct.yml"
) for x in ("-f",f)]
MIGRATION=STAGE/"migration.sql"
TARGET_SQL=STAGE/"target.sql"
TARGET_EMAIL="jb5368248@gmail.com"
phase="preflight"

def fail(code):
 raise RuntimeError(code)

def run(args, timeout=120, **kwargs):
 p=subprocess.run(args,cwd=ROOT,capture_output=True,text=True,timeout=timeout,**kwargs)
 if p.returncode:
  fail("COMMAND_FAILED_"+str(p.returncode))
 return p.stdout

def db(sql, timeout=90):
 return run(COMPOSE+["exec","-T","-u","postgres","db","psql","-X","-v","ON_ERROR_STOP=1","-U","postgres","-d","postgres","-Atq"],
            timeout=timeout,input=sql)

def main():
 global phase
 if not MIGRATION.is_file() or not TARGET_SQL.is_file() or not (ROOT/"docker-compose.yml").is_file():
  fail("STAGED_INPUT_MISSING")
 run(COMPOSE+["config","--quiet"],timeout=60)
 status=db("select count(*)||'|'||coalesce(max(p.account_status),'missing') from auth.users u join public.profiles p on p.id=u.id where lower(u.email)=lower('"+TARGET_EMAIL+"') and u.deleted_at is null;").strip()
 if status!="1|deactivated":
  fail("TARGET_NOT_UNIQUELY_DEACTIVATED")
 # Ensure queue tables and endpoint tables exist before the write transaction.
 tables=db("""select count(*) from information_schema.tables where table_schema='public' and table_name=any(array[
 'notifications','email_notification_outbox','push_notification_outbox','web_push_outbox',
 'push_devices','web_push_subscriptions','push_preferences']);""").strip()
 if tables!="7": fail("NOTIFICATION_SCHEMA_INCOMPLETE")

 phase="backup"
 backup_dir=BACKUPS/"account-notification-suppression-20261203"
 backup_dir.mkdir(mode=0o700,exist_ok=True)
 os.chmod(backup_dir,0o700)
 dump=backup_dir/"pre-change.dump"
 if dump.exists(): fail("BACKUP_ALREADY_EXISTS")
 database_bytes=int(db("select pg_database_size('postgres');").strip())
 free=shutil.disk_usage(BACKUPS).free
 if free < int(database_bytes*1.25)+536870912: fail("INSUFFICIENT_BACKUP_SPACE")
 with dump.open("xb") as stream:
  p=subprocess.run(COMPOSE+["exec","-T","-u","postgres","db","pg_dump","-U","postgres","-d","postgres","--format=custom","--no-owner","--no-acl"],
   cwd=ROOT,stdin=subprocess.DEVNULL,stdout=stream,stderr=subprocess.PIPE,timeout=420)
 if p.returncode or not dump.is_file() or dump.stat().st_size==0:
  fail("DATABASE_BACKUP_FAILED")
 os.chmod(dump,0o600)
 with dump.open("rb") as source:
  check=subprocess.run(COMPOSE+["exec","-T","-u","postgres","db","pg_restore","--list"],
   cwd=ROOT,stdin=source,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,timeout=120)
 if check.returncode: fail("DATABASE_BACKUP_VERIFY_FAILED")
 backup_hash=hashlib.sha256(dump.read_bytes()).hexdigest()
 (backup_dir/"pre-change.sha256").write_text(backup_hash+"  pre-change.dump\n")
 os.chmod(backup_dir/"pre-change.sha256",0o600)

 phase="apply"
 migration=MIGRATION.read_text()
 target=TARGET_SQL.read_text()
 combined="begin;\n"+migration+"\n"+target+"\ncommit;\n"
 output=db(combined,timeout=180)
 if "ACCOUNT_NOTIFICATION_SUPPRESSION=APPLIED" not in output:
  fail("SUPPRESSION_COMMIT_MARKER_MISSING")

 phase="verify"
 result=db("""with t as (
 select u.id from auth.users u join public.profiles p on p.id=u.id
 where lower(u.email)=lower('"""+TARGET_EMAIL+"""') and u.deleted_at is null
)
select 'STATUS|'||coalesce((select account_status from public.profiles p join t on t.id=p.id),'missing')
union all
select 'PREFS|'||coalesce((select messages::text||'|'||replies::text||'|'||circles::text||'|'||social::text||'|'||announcements::text||'|'||reactions::text from public.push_preferences p join t on t.id=p.user_id),'missing')
union all
select 'ACTIVE_MOBILE|'||(select count(*)::text from public.push_devices d join t on t.id=d.user_id where d.enabled)
union all
select 'ACTIVE_WEB|'||(select count(*)::text from public.web_push_subscriptions d join t on t.id=d.user_id where d.enabled)
union all
select 'OPEN_EMAIL|'||(select count(*)::text from public.email_notification_outbox o join t on t.id=o.user_id where o.status in ('pending','sending') or (o.status='failed' and o.attempts<5))
union all
select 'OPEN_MOBILE|'||(select count(*)::text from public.push_notification_outbox o join t on t.id=o.user_id where o.status in ('pending','sending') or (o.status='failed' and o.attempts<5))
union all
select 'OPEN_WEB|'||(select count(*)::text from public.web_push_outbox o join t on t.id=o.user_id where o.status in ('pending','sending') or (o.status='failed' and o.attempts<5))
union all
select 'IN_APP_HISTORY|'||(select count(*)::text from public.notifications n join t on t.id=n.user_id)
union all
select 'GUARD_TRIGGERS|'||count(*)::text from pg_trigger where not tgisinternal and tgname=any(array[
 'notifications_suppress_inactive_recipient','email_outbox_suppress_inactive_recipient',
 'mobile_push_outbox_suppress_inactive_recipient','web_push_outbox_suppress_inactive_recipient',
 'push_devices_keep_inactive_disabled','web_push_keep_inactive_disabled']);""")
 lines=[x for x in result.splitlines() if x.startswith(("STATUS|","PREFS|","ACTIVE_MOBILE|","ACTIVE_WEB|","OPEN_EMAIL|","OPEN_MOBILE|","OPEN_WEB|","IN_APP_HISTORY|","GUARD_TRIGGERS|"))]
 expected={
  "STATUS|deactivated","PREFS|false|false|false|false|false|false",
  "ACTIVE_MOBILE|0","ACTIVE_WEB|0","OPEN_EMAIL|0","OPEN_MOBILE|0","OPEN_WEB|0","GUARD_TRIGGERS|6"
 }
 if not expected.issubset(set(lines)): fail("POST_DEPLOY_VERIFICATION_FAILED")
 print("ACCOUNT_NOTIFICATION_SUPPRESSION=DEPLOYED_VERIFIED")
 print("TARGET_STATUS=DEACTIVATED_UNCHANGED")
 print("EMAIL_DELIVERY=SUPPRESSED")
 print("MOBILE_PUSH=SUPPRESSED")
 print("WEB_PUSH=SUPPRESSED")
 print("IN_APP_NEW_NOTIFICATIONS=SUPPRESSED")
 print("EXISTING_IN_APP_HISTORY="+next(x.split("|",1)[1] for x in lines if x.startswith("IN_APP_HISTORY|")))
 print("OPEN_DELIVERY_JOBS=0")
 print("PUSH_ENDPOINTS=DISABLED")
 print("DATABASE_BACKUP=VERIFIED")
 print("DATABASE_BACKUP_SHA256="+backup_hash)
 print("DATABASE_BACKUP_PATH="+str(dump))
 print("CADDY_AND_EDGE_RUNTIME=UNCHANGED")

if __name__=="__main__":
 try: main()
 except Exception as e:
  text=str(e)
  allowed={"STAGED_INPUT_MISSING","TARGET_NOT_UNIQUELY_DEACTIVATED","NOTIFICATION_SCHEMA_INCOMPLETE",
   "BACKUP_ALREADY_EXISTS","INSUFFICIENT_BACKUP_SPACE","DATABASE_BACKUP_FAILED",
   "DATABASE_BACKUP_VERIFY_FAILED","SUPPRESSION_COMMIT_MARKER_MISSING",
   "POST_DEPLOY_VERIFICATION_FAILED"}
  if text not in allowed and not text.startswith("COMMAND_FAILED_"): text="UNEXPECTED_FAILURE"
  print("ACCOUNT_NOTIFICATION_SUPPRESSION=FAILED_"+phase.upper()+"_"+text,file=sys.stderr)
  raise SystemExit(1)
