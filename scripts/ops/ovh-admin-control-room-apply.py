#!/usr/bin/env python3
"""Apply Admin Control Room metrics and extend the existing OVH minute sampler."""
from pathlib import Path
import shutil
import subprocess
import sys

ROOT=Path("/home/ubuntu/neis-supabase")
STAGE=Path("/home/ubuntu/neis-backups/admin-control-room")
SCHEMA=STAGE/"migration.sql"
WORKER_SOURCE=STAGE/"worker.py"
WORKER=Path("/home/ubuntu/.local/share/neis-private-monitor/ingest.py")
WORKER_BACKUP=WORKER.with_name("ingest.py.before-admin-daily-metrics")
TIMER_FILE=Path("/etc/systemd/system/neis-server-usage-sample.timer")
OWNER="25b556a3-ec6f-49e7-ac6c-1b09720e3bfd"

def need(condition,label):
    if not condition:
        raise RuntimeError(label)

def run(args, *, stdin=None, timeout=120, check=True):
    result=subprocess.run(args,cwd=ROOT,input=stdin,capture_output=True,text=True,timeout=timeout)
    if check and result.returncode:
        raise RuntimeError("HOST_COMMAND_FAILED")
    return result

if not SCHEMA.is_file() or not WORKER_SOURCE.is_file():
    raise SystemExit("ADMIN_CONTROL_ROOM_DEPLOY=STAGING_FILES_MISSING")
source=SCHEMA.read_text()
if not source.strip().endswith("commit;\nnotify pgrst,'reload schema';"):
    raise SystemExit("ADMIN_CONTROL_ROOM_DEPLOY=UNEXPECTED_SCHEMA_TAIL")
need(WORKER.is_file() and WORKER.parent.is_dir(),"ADMIN_CONTROL_ROOM_DEPLOY=EXISTING_SAMPLER_NOT_INSTALLED")
need(TIMER_FILE.is_file(),"ADMIN_CONTROL_ROOM_DEPLOY=EXISTING_DAILY_HOST_SAMPLER_MISSING")
timer_state=run(["/usr/bin/systemctl","is-active","neis-server-usage-sample.timer"],timeout=15,check=False).stdout.strip()
need(timer_state=="active","ADMIN_CONTROL_ROOM_DEPLOY=EXISTING_DAILY_HOST_SAMPLER_INACTIVE")
run(["python3","-m","py_compile",str(WORKER_SOURCE)],timeout=20)
worker_text=WORKER_SOURCE.read_text()
need("neis_record_admin_daily_metrics(true)" in worker_text and
     "per_table_counts<>" in worker_text and
     "snapshot_missing" in worker_text and
     "database_bytes>0" in worker_text,
     "ADMIN_CONTROL_ROOM_DEPLOY=DAILY_SNAPSHOT_WORKER_CONTRACT_FAILED")

command=["sudo","-n","/usr/bin/docker","compose"]
for name in ("docker-compose.yml","docker-compose.security.yml","docker-compose.caddy.yml"):
    command += ["-f",name]
command += ["exec","-T","db","psql","-X","-v","ON_ERROR_STOP=1","-U","postgres","-d","postgres","-Atq"]

def pg(sql,timeout=240):
    result=subprocess.run(command,cwd=ROOT,input=sql,capture_output=True,text=True,timeout=timeout)
    if result.returncode:
        raise RuntimeError("POSTGRES_COMMAND_FAILED")
    return result.stdout.strip()

# Only preflight existing source tables. pg_cron is deliberately not required.
preflight=pg("""select case when
  to_regclass('auth.users') is not null
  and to_regclass('public.profiles') is not null
  and to_regclass('public.posts') is not null
  and to_regclass('public.circles') is not null
  and to_regclass('public.messages') is not null
  and to_regclass('public.circle_messages') is not null
  and to_regclass('public.articles') is not null
  and to_regclass('public.gallery_items') is not null
  and to_regclass('public.reports') is not null
  and to_regclass('storage.objects') is not null
  then 'SOURCE_TABLES_READY' else 'SOURCE_TABLES_MISSING' end;""")
need(preflight=="SOURCE_TABLES_READY","ADMIN_CONTROL_ROOM_DEPLOY=SOURCE_TABLES_MISSING")

# Additive database migration. It creates a private snapshot table and strict owner RPC wrappers.
pg(source)
checks=pg("""select case when
  to_regclass('public.neis_admin_daily_metrics') is not null
  and to_regprocedure('public.main_admin_control_room_metrics()') is not null
  and to_regprocedure('public.neis_record_admin_daily_metrics(boolean)') is not null
  and not has_table_privilege('anon','public.neis_admin_daily_metrics','SELECT')
  and not has_table_privilege('authenticated','public.neis_admin_daily_metrics','SELECT')
  and not has_function_privilege('anon','public.main_admin_control_room_metrics()','EXECUTE')
  and has_function_privilege('authenticated','public.main_admin_control_room_metrics()','EXECUTE')
  and not has_function_privilege('authenticated','public.neis_record_admin_daily_metrics(boolean)','EXECUTE')
  and not has_function_privilege('anon','public.neis_record_admin_daily_metrics(boolean)','EXECUTE')
  and not has_function_privilege('authenticated','public.main_admin_database_storage_superadmin_legacy()','EXECUTE')
  then 'SCHEMA_SECURITY=PASS' else 'SCHEMA_SECURITY=FAIL' end;""")
need(checks=="SCHEMA_SECURITY=PASS","ADMIN_CONTROL_ROOM_DEPLOY=SECURITY_VERIFICATION_FAILED")

# Check owner RPCs and ensure the KPI's Users count matches both exact Auth totals.
security_test=f"""begin;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','{OWNER}',true);
do $verify_owner$
declare m jsonb; d jsonb; o jsonb; u jsonb;
begin
  m:=public.main_admin_control_room_metrics();
  o:=public.main_admin_auth_overview();
  u:=public.main_admin_auth_users('','all','created_desc',1,0,'all','all');
  if (m->'today'->>'total_users')::bigint<>(o->>'total')::bigint
     or (m->'today'->>'total_users')::bigint<>(u->>'total')::bigint then
    raise exception 'USERS_KPI_AUTH_TOTAL_MISMATCH';
  end if;
  if jsonb_typeof(m->'history')<>'array' then
    raise exception 'OWNER_LIVE_METRICS_FAILED';
  end if;
  d:=public.main_admin_database_storage();
  if (d->>'database_bytes')::bigint<=0
     or (d->>'storage_bytes')::bigint<0
     or jsonb_typeof(d->'per_table_counts')<>'object' then
    raise exception 'OWNER_DATABASE_STORAGE_FAILED';
  end if;
end
$verify_owner$;
reset role;
rollback;"""
pg(security_test)

# Persist today's real technical baseline (outside the rolled-back access test).
baseline=pg("select public.neis_record_admin_daily_metrics(true);",timeout=240)
need(baseline.startswith("{"),"ADMIN_CONTROL_ROOM_DEPLOY=INITIAL_SNAPSHOT_FAILED")
verified=pg("""select case when
  count(*)=1 and max(database_bytes)>0
  and jsonb_typeof(max(per_table_counts::text)::jsonb)='object'
  then 'TODAY_SNAPSHOT_READY' else 'TODAY_SNAPSHOT_MISSING' end
  from public.neis_admin_daily_metrics
  where snapshot_date=(now() at time zone 'UTC')::date;""")
need(verified=="TODAY_SNAPSHOT_READY","ADMIN_CONTROL_ROOM_DEPLOY=TODAY_SNAPSHOT_MISSING")

# Atomically replace the worker used by the already-active 60-second timer.
# No service, timer, Caddy route, port, database container, or other unit is restarted.
temporary=WORKER.with_name("ingest.py.admin-metrics-new")
shutil.copy2(WORKER_SOURCE,temporary)
temporary.chmod(0o600)
if not WORKER_BACKUP.exists():
    shutil.copy2(WORKER,WORKER_BACKUP)
    WORKER_BACKUP.chmod(0o600)
temporary.replace(WORKER)
need(WORKER.read_text()==worker_text,"ADMIN_CONTROL_ROOM_DEPLOY=WORKER_INSTALL_VERIFY_FAILED")
active_after=run(["/usr/bin/systemctl","is-active","neis-server-usage-sample.timer"],timeout=15,check=False).stdout.strip()
need(active_after=="active","ADMIN_CONTROL_ROOM_DEPLOY=SAMPLER_TIMER_STATE_CHANGED")

print("ADMIN_CONTROL_ROOM_DEPLOY=SUCCESS")
print("ADMIN_CONTROL_ROOM_SNAPSHOT_TABLE=RLS_PRIVATE")
print("ADMIN_CONTROL_ROOM_DAILY_SNAPSHOT=EXISTING_ACTIVE_MINUTE_SAMPLER")
print("ADMIN_CONTROL_ROOM_SNAPSHOT_DATE=UTC")
print("ADMIN_CONTROL_ROOM_TODAY_SNAPSHOT=VERIFIED")
print("ADMIN_CONTROL_ROOM_OWNER_DIAGNOSTICS=VERIFIED")
print("ADMIN_CONTROL_ROOM_USERS_KPI_AUTH_TOTAL=EXACT_MATCH")
print("ADMIN_CONTROL_ROOM_LIVE_COUNTS=VERIFIED")
print("ADMIN_CONTROL_ROOM_CADDY_AND_OTHER_SERVICES=UNCHANGED")
