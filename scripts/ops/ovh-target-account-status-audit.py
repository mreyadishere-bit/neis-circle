#!/usr/bin/env python3
"""Read-only audit for one NEIS Circle account on the self-hosted OVH DB."""
import os, re, subprocess, sys

ROOT="/home/ubuntu/neis-supabase"
DOCKER=["sudo","-n","/usr/bin/docker"]
COMPOSE=DOCKER+["compose"]+[x for f in (
    "docker-compose.yml",
    "docker-compose.security.yml",
    "docker-compose.caddy.yml",
    "docker-compose.frontend-public.yml",
    "docker-compose.auth-public-direct.yml",
) for x in ("-f",f)]
EMAIL=os.environ.get("TARGET_EMAIL","").strip().lower()

def safe_email_sql(value):
    if not re.fullmatch(r"[A-Za-z0-9.!#$%&'*+/=?^_{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}",value):
        raise RuntimeError("TARGET_EMAIL_INVALID")
    return value.replace("'","''")

def run_sql(sql):
    result=subprocess.run(
        COMPOSE+["exec","-T","db","psql","-X","-v","ON_ERROR_STOP=1",
                 "-U","postgres","-d","postgres","-Atq"],
        cwd=ROOT,input=sql,text=True,capture_output=True,timeout=55
    )
    if result.returncode:
        raise RuntimeError("READ_ONLY_DB_QUERY_FAILED")
    return result.stdout.splitlines()

def main():
    if not EMAIL: raise RuntimeError("TARGET_EMAIL_MISSING")
    email=safe_email_sql(EMAIL)
    sql=f"""
begin transaction read only;
with target as (
  select u.id,u.email,u.banned_until,u.created_at,u.last_sign_in_at,
         p.account_status,p.deactivated_at,p.updated_at,p.role,
         i.phone_e164
  from auth.users u
  left join public.profiles p on p.id=u.id
  left join public.private_user_identities i on i.user_id=u.id
  where lower(u.email)=lower('{email}') and u.deleted_at is null
)
select 'TARGET_COUNT|'||count(*)::text from target;

with target as (
  select u.id,u.email,u.banned_until,u.created_at,u.last_sign_in_at,
         p.account_status,p.deactivated_at,p.updated_at,p.role
  from auth.users u left join public.profiles p on p.id=u.id
  where lower(u.email)=lower('{email}') and u.deleted_at is null
)
select 'ACCOUNT|'||
  coalesce(account_status,'<no-profile>')||'|'||
  coalesce(to_char(deactivated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),'NULL')||'|'||
  coalesce(to_char(updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),'NULL')||'|'||
  coalesce(to_char(banned_until at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),'NULL')||'|'||
  coalesce(to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),'NULL')||'|'||
  coalesce(to_char(last_sign_in_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),'NULL')||'|'||
  coalesce(role,'<none>')
from target;

with target as (
  select u.id,u.email,i.phone_e164
  from auth.users u left join public.private_user_identities i on i.user_id=u.id
  where lower(u.email)=lower('{email}') and u.deleted_at is null
)
select 'BLOCK_RECORD|'||
  case when b.id is null then 'NO' else 'YES' end||'|'||
  coalesce(to_char(b.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),'NULL')||'|'||
  coalesce(ap.role,'<unknown-actor-role>')||'|'||
  case when b.blocked_by is null then 'UNKNOWN' else 'ADMIN_ACTOR' end||'|'||
  coalesce(replace(replace(b.reason,E'\\n',' '),'|','/'),'')
from target t
left join lateral (
  select x.* from public.blocked_accounts x
  where x.user_id=t.id
     or lower(coalesce(x.email,''))=lower(t.email)
     or (x.phone_e164 is not null and x.phone_e164=t.phone_e164)
  order by x.created_at desc limit 1
) b on true
left join public.profiles ap on ap.id=b.blocked_by;

with target as (
  select u.id,u.email
  from auth.users u where lower(u.email)=lower('{email}') and u.deleted_at is null
)
select 'MODERATION|'||m.action||'|'||
  to_char(m.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')||'|'||
  coalesce(actor.role,'<unknown-actor-role>')||'|'||
  coalesce(replace(replace(m.reason,E'\\n',' '),'|','/'),'')
from target t
join public.moderation_actions m
  on m.target_user_id=t.id
  or m.target_id=t.id::text
  or lower(coalesce(m.metadata->>'email',''))=lower(t.email)
left join public.profiles actor on actor.id=m.admin_id
order by m.created_at desc limit 12;

select 'DEACTIVATE_RPC|'||
  case when to_regprocedure('public.deactivate_my_account()') is null
    then 'MISSING'
    else 'PRESENT'
  end;

select 'REACTIVATE_RPC|'||
  case when to_regprocedure('public.reactivate_my_account()') is null
    then 'MISSING'
    else 'PRESENT'
  end;

select 'LIVE_DEACTIVATE_RPC_DEF|'||
  replace(pg_get_functiondef('public.deactivate_my_account()'::regprocedure),E'\\n',' ')
where to_regprocedure('public.deactivate_my_account()') is not null;

select 'LIVE_REACTIVATE_RPC_DEF|'||
  replace(pg_get_functiondef('public.reactivate_my_account()'::regprocedure),E'\\n',' ')
where to_regprocedure('public.reactivate_my_account()') is not null;
rollback;
"""
    print("OVH_SELF_HOSTED_ACCOUNT_AUDIT=READ_ONLY")
    for line in run_sql(sql):
        if line.startswith(("TARGET_COUNT|","ACCOUNT|","BLOCK_RECORD|","MODERATION|","DEACTIVATE_RPC|","REACTIVATE_RPC|","LIVE_DEACTIVATE_RPC_DEF|","LIVE_REACTIVATE_RPC_DEF")):
            print(line)
    print("OVH_SELF_HOSTED_ACCOUNT_AUDIT=COMPLETE")

if __name__=="__main__":
    try: main()
    except Exception as error:
        label=str(error)
        if label not in {"TARGET_EMAIL_INVALID","TARGET_EMAIL_MISSING","READ_ONLY_DB_QUERY_FAILED"}:
            label="UNEXPECTED_FAILURE"
        print("OVH_SELF_HOSTED_ACCOUNT_AUDIT=FAILED_"+label,file=sys.stderr)
        raise SystemExit(1)
