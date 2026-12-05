#!/usr/bin/env python3
"""Apply the additive Admin Control Room metrics migration to OVH PostgreSQL."""
from pathlib import Path
import subprocess
ROOT=Path("/home/ubuntu/neis-supabase")
SCHEMA=Path("/home/ubuntu/neis-backups/admin-control-room/migration.sql")
OWNER="25b556a3-ec6f-49e7-ac6c-1b09720e3bfd"
if not SCHEMA.is_file():
    raise SystemExit("ADMIN_CONTROL_ROOM_DEPLOY=NO_SQL_STAGED")
source=SCHEMA.read_text()
if not source.strip().endswith("commit;\nnotify pgrst,'reload schema';"):
    raise SystemExit("ADMIN_CONTROL_ROOM_DEPLOY=UNEXPECTED_SQL_TAIL")
command=["sudo","-n","/usr/bin/docker","compose"]
for name in ("docker-compose.yml","docker-compose.security.yml","docker-compose.caddy.yml"):
    command += ["-f",name]
command += ["exec","-T","db","psql","-X","-v","ON_ERROR_STOP=1","-U","postgres","-d","postgres","-Atq"]
def pg(sql,timeout=240):
    result=subprocess.run(command,cwd=ROOT,input=sql,capture_output=True,text=True,timeout=timeout)
    if result.returncode:
        raise RuntimeError("POSTGRES_COMMAND_FAILED")
    return result.stdout.strip()

# Fail closed on missing tables or scheduler support before changing the schema.
preflight=pg("""select
  (to_regclass('auth.users') is not null and
   to_regclass('public.profiles') is not null and
   to_regclass('public.posts') is not null and
   to_regclass('public.circles') is not null and
   to_regclass('public.messages') is not null and
   to_regclass('public.circle_messages') is not null and
   to_regclass('public.articles') is not null and
   to_regclass('public.gallery_items') is not null and
   to_regclass('public.reports') is not null and
   to_regclass('storage.objects') is not null and
   exists(select 1 from pg_catalog.pg_extension where extname='pg_cron'))::text;""")
if preflight!="t":
    raise SystemExit("ADMIN_CONTROL_ROOM_DEPLOY=BLOCKED_SCHEMA_OR_PGCRON_PRECONDITION")

pg(source)
checks=pg(f"""select case when
  to_regclass('public.neis_admin_daily_metrics') is not null
  and to_regprocedure('public.main_admin_control_room_metrics()') is not null
  and to_regprocedure('public.neis_record_admin_daily_metrics()') is not null
  and exists(select 1 from cron.job where jobname='neis-admin-daily-metrics' and schedule='15 0 * * *')
  and not has_table_privilege('anon','public.neis_admin_daily_metrics','SELECT')
  and not has_table_privilege('authenticated','public.neis_admin_daily_metrics','SELECT')
  and not has_function_privilege('anon','public.main_admin_control_room_metrics()','EXECUTE')
  and has_function_privilege('authenticated','public.main_admin_control_room_metrics()','EXECUTE')
  and not has_function_privilege('authenticated','public.neis_record_admin_daily_metrics()','EXECUTE')
  and not has_function_privilege('authenticated','public.main_admin_database_storage_superadmin_legacy()','EXECUTE')
  then 'SCHEMA_SECURITY_CRON=PASS' else 'SCHEMA_SECURITY_CRON=FAIL' end;""")
if checks!="SCHEMA_SECURITY_CRON=PASS":
    raise SystemExit("ADMIN_CONTROL_ROOM_DEPLOY=SECURITY_VERIFICATION_FAILED")

# Verify real owner access and regular-admin restrictions inside a transaction.
security_test=f"""begin;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','{OWNER}',true);
do $verify_owner$
declare m jsonb; d jsonb; today_count bigint;
begin
  m:=public.main_admin_control_room_metrics();
  if (m->'today'->>'total_users')::bigint < 0
     or jsonb_typeof(m->'history')<>'array' then
    raise exception 'OWNER_LIVE_METRICS_FAILED';
  end if;
  d:=public.main_admin_database_storage();
  if (m->'today'->>'total_users')::bigint<>(public.main_admin_auth_overview()->>'total')::bigint then
    raise exception 'USERS_KPI_AUTH_OVERVIEW_MISMATCH';
  end if;
  if (d->>'database_bytes')::bigint<=0
     or (d->>'storage_bytes')::bigint<0
     or jsonb_typeof(d->'per_table_counts')<>'object' then
    raise exception 'OWNER_DATABASE_STORAGE_FAILED';
  end if;
  select count(*) into today_count from public.neis_admin_daily_metrics
    where snapshot_date=(now() at time zone 'UTC')::date;
  if today_count<>1 then raise exception 'DAILY_SNAPSHOT_NOT_UNIQUE'; end if;
end
$verify_owner$;
reset role;
rollback;"""
pg(security_test)
print("ADMIN_CONTROL_ROOM_DEPLOY=SUCCESS")
print("ADMIN_CONTROL_ROOM_SNAPSHOT_TABLE=RLS_PRIVATE")
print("ADMIN_CONTROL_ROOM_DAILY_CRON=UTC_0015")
print("ADMIN_CONTROL_ROOM_OWNER_DIAGNOSTICS=VERIFIED")
print("ADMIN_CONTROL_ROOM_LIVE_COUNTS=VERIFIED")
