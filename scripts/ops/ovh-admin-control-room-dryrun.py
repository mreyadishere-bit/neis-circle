#!/usr/bin/env python3
"""Run the Admin Control Room migration and authorization contracts, then roll back."""
from pathlib import Path
import subprocess,re
ROOT=Path("/home/ubuntu/neis-supabase")
SCHEMA=Path("/home/ubuntu/neis-backups/admin-control-room/migration.sql")
OWNER="25b556a3-ec6f-49e7-ac6c-1b09720e3bfd"
if not SCHEMA.is_file():
    raise SystemExit("ADMIN_CONTROL_ROOM_DRYRUN=NO_SQL_STAGED")
source=SCHEMA.read_text()
if not source.strip().endswith("commit;\nnotify pgrst,'reload schema';"):
    raise SystemExit("ADMIN_CONTROL_ROOM_DRYRUN=UNEXPECTED_SQL_TAIL")
body=source[:source.rfind("commit;")]
body += f"""
select 'ACR_MIGRATION_APPLIED';
-- The owner access and exact-count snapshot are tested inside this rolled-back transaction.
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','{OWNER}',true);
do $owner_contract$
declare metrics jsonb; storage jsonb; overview jsonb; users jsonb;
begin
  if not public.neis_admin_is_owner() or not public.is_admin() then
    raise exception 'OWNER_TEST_IDENTITY_NOT_ACTIVE';
  end if;
  raise notice 'ACR_STEP_OWNER_METRICS_START';
  metrics:=public.main_admin_control_room_metrics();
  if coalesce((metrics->'today'->>'total_users')::bigint,-1)<0
     or coalesce((metrics->'today'->>'total_profiles')::bigint,-1)<0
     or jsonb_typeof(metrics->'history')<>'array' then
    raise exception 'LIVE_METRICS_CONTRACT_FAILED';
  end if;
  raise notice 'ACR_STEP_OWNER_METRICS_OK';
  storage:=public.main_admin_database_storage();
  if coalesce((storage->>'database_bytes')::bigint,0)<=0
     or jsonb_typeof(storage->'per_table_counts')<>'object' then
    raise exception 'DATABASE_SNAPSHOT_CONTRACT_FAILED';
  end if;
  raise notice 'ACR_STEP_OWNER_DATABASE_OK';
  overview:=public.main_admin_auth_overview();
  if coalesce((overview->>'total')::bigint,-1)<0 then
    raise exception 'AUTH_OVERVIEW_CONTRACT_FAILED';
  end if;
  raise notice 'ACR_STEP_OWNER_OVERVIEW_OK';
  users:=public.main_admin_auth_users('','all','created_desc',1,0,'all','all');
  if coalesce((users->>'total')::bigint,-1)<0 then
    raise exception 'AUTH_USERS_TOTAL_CONTRACT_FAILED';
  end if;
  if (metrics->'today'->>'total_users')::bigint<>(overview->>'total')::bigint
     or (metrics->'today'->>'total_users')::bigint<>(users->>'total')::bigint then
    raise exception 'KPI_AUTH_USERS_TOTAL_MISMATCH';
  end if;
  raise notice 'ACR_STEP_OWNER_USERS_OK';
  perform public.neis_admin_users('');
  raise notice 'OWNER_RPC_CONTRACT=PASS';
end
$owner_contract$;
-- Every admin can see ordinary Control Room counts, but only the primary owner
-- may call auth-management and technical-diagnostics RPCs.
do $role_contract$
declare regular_admin uuid; elevated_admin uuid; regular_metrics jsonb;
begin
  select p.id into regular_admin
  from public.profiles p
  where p.role='admin' and p.id<>'{OWNER}'::uuid
    and coalesce(p.account_status,'active')='active'
    and not exists(select 1 from public.neis_super_admins s where s.user_id=p.id)
  order by p.id limit 1;
  if regular_admin is not null then
    perform set_config('request.jwt.claim.sub',regular_admin::text,true);
    raise notice 'ACR_STEP_REGULAR_METRICS_START';
    regular_metrics:=public.main_admin_control_room_metrics();
    if (regular_metrics->'today') ? 'database_bytes'
       or (regular_metrics->'today') ? 'storage_bytes'
       or (regular_metrics->'today') ? 'per_table_counts' then
      raise exception 'REGULAR_ADMIN_TECHNICAL_METRICS_LEAK';
    end if;
    raise notice 'ACR_STEP_REGULAR_METRICS_OK';
    begin
      raise notice 'ACR_STEP_REGULAR_DATABASE_START';
      perform public.main_admin_database_storage();
      raise exception 'REGULAR_ADMIN_READ_DATABASE_DIAGNOSTICS';
    exception when insufficient_privilege then null;
    end;
    begin
      raise notice 'ACR_STEP_REGULAR_AUTH_START';
      perform public.main_admin_auth_overview();
      raise exception 'REGULAR_ADMIN_READ_AUTH_STUDIO';
    exception when insufficient_privilege then null;
    end;
    begin
      raise notice 'ACR_STEP_REGULAR_ROLES_START';
      perform public.neis_admin_users('');
      raise exception 'REGULAR_ADMIN_READ_MANAGE_ADMINS';
    exception when insufficient_privilege then null;
    end;
    raise notice 'REGULAR_ADMIN_ROLE_CONTRACT=PASS';
  else
    raise notice 'REGULAR_ADMIN_ROLE_CONTRACT=SKIPPED_NO_TEST_ACCOUNT';
  end if;

  select s.user_id into elevated_admin
  from public.neis_super_admins s
  where s.user_id<>'{OWNER}'::uuid
  order by s.user_id limit 1;
  if elevated_admin is not null then
    perform set_config('request.jwt.claim.sub',elevated_admin::text,true);
    begin
      raise notice 'ACR_STEP_SUPER_SERVER_START';
      perform public.main_admin_server_usage();
      raise exception 'SUPER_ADMIN_READ_SERVER_DIAGNOSTICS';
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.main_admin_database_storage();
      raise exception 'SUPER_ADMIN_READ_DATABASE_DIAGNOSTICS';
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.main_admin_auth_overview();
      raise exception 'SUPER_ADMIN_READ_AUTH_STUDIO';
    exception when insufficient_privilege then null;
    end;
    begin
      perform public.neis_admin_users('');
      raise exception 'SUPER_ADMIN_READ_MANAGE_ADMINS';
    exception when insufficient_privilege then null;
    end;
    begin
      raise notice 'ACR_STEP_SUPER_DELETE_START';
      perform public.neis_admin_delete_account('{OWNER}'::uuid,'invalid');
      raise exception 'SUPER_ADMIN_CALL_DELETE_ACCOUNT';
    exception when insufficient_privilege then null;
    end;
    raise notice 'SUPER_ADMIN_ROLE_CONTRACT=PASS';
  else
    raise notice 'SUPER_ADMIN_ROLE_CONTRACT=SKIPPED_NO_TEST_ACCOUNT';
  end if;
end
$role_contract$;
reset role;
select 'ACR_ROLE_TESTS_PASSED';
select case when
  not has_function_privilege('anon','public.main_admin_control_room_metrics()','EXECUTE')
  and not has_function_privilege('anon','public.main_admin_database_storage()','EXECUTE')
  and not has_function_privilege('authenticated','public.neis_record_admin_daily_metrics(boolean)','EXECUTE')
  and not has_table_privilege('authenticated','public.neis_admin_daily_metrics','SELECT')
  and not has_function_privilege('anon','public.neis_record_admin_daily_metrics(boolean)','EXECUTE')
  then 'ADMIN_CONTROL_ROOM_SECURITY_AND_RLS=PASS'
  else 'ADMIN_CONTROL_ROOM_SECURITY_AND_RLS=FAIL' end;
rollback;
"""
command=["sudo","-n","/usr/bin/docker","compose"]
for name in ("docker-compose.yml","docker-compose.security.yml","docker-compose.caddy.yml"):
    command += ["-f",name]
command += ["exec","-T","db","psql","-X","-v","VERBOSITY=verbose","-v","ON_ERROR_STOP=1","-U","postgres","-d","postgres","-Atq"]
result=subprocess.run(command,cwd=ROOT,input=body,capture_output=True,text=True,timeout=240)
required=("OWNER_RPC_CONTRACT=PASS","ADMIN_CONTROL_ROOM_SECURITY_AND_RLS=PASS")
if result.returncode or any(value not in result.stdout for value in required):
    if "ACR_MIGRATION_APPLIED" in result.stdout:
        print("ADMIN_CONTROL_ROOM_STAGE=MIGRATION_APPLIED_IN_ROLLBACK_ONLY_TRANSACTION")
    for marker in sorted(set(re.findall(r"ACR_STEP_[A-Z0-9_]+", result.stderr))):
        print("ADMIN_CONTROL_ROOM_STAGE="+marker)
    if "ACR_ROLE_TESTS_PASSED" in result.stdout:
        print("ADMIN_CONTROL_ROOM_STAGE=ROLE_TESTS_PASSED")
    codes=re.findall(r"ERROR:\s*([0-9A-Z]{5}):",result.stderr)
    if codes:
        print("ADMIN_CONTROL_ROOM_SQLSTATE="+codes[-1])
    error_match=re.search(r"ERROR:\s*([^\r\n]+)",result.stderr)
    if error_match:
        message=error_match.group(1)
        message=re.sub(r"[^a-z0-9 _-]","",message.lower()).strip()
        message=re.sub(r"\s+"," ",message)
        print("ADMIN_CONTROL_ROOM_DB_ERROR="+message[:180])
    print("ADMIN_CONTROL_ROOM_DRYRUN=FAILED_ALL_CHANGES_ROLLED_BACK")
    raise SystemExit(1)
print("ADMIN_CONTROL_ROOM_DRYRUN=PASS_ROLLBACK")
print("ADMIN_CONTROL_ROOM_DRYRUN=OWNER_RPC_CONTRACT_PASS")
if "REGULAR_ADMIN_ROLE_CONTRACT=PASS" in result.stdout:
    print("ADMIN_CONTROL_ROOM_DRYRUN=REGULAR_ADMIN_DENIED_OWNER_CONTROLS")
if "SUPER_ADMIN_ROLE_CONTRACT=PASS" in result.stdout:
    print("ADMIN_CONTROL_ROOM_DRYRUN=SUPER_ADMIN_DENIED_OWNER_CONTROLS")
print("ADMIN_CONTROL_ROOM_DRYRUN=RLS_AND_OWNER_GUARDS_PASS")
