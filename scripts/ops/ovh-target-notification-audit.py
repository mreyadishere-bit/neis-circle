#!/usr/bin/env python3
"""Read-only notification delivery audit for one deactivated NEIS account."""
import os, re, subprocess, sys
ROOT="/home/ubuntu/neis-supabase"
DOCKER=["sudo","-n","/usr/bin/docker"]
COMPOSE=DOCKER+["compose"]+[x for f in (
 "docker-compose.yml","docker-compose.security.yml","docker-compose.caddy.yml",
 "docker-compose.frontend-public.yml","docker-compose.auth-public-direct.yml"
) for x in ("-f",f)]
EMAIL=os.environ.get("TARGET_EMAIL","").strip().lower()
def run(sql):
 p=subprocess.run(COMPOSE+["exec","-T","db","psql","-X","-v","ON_ERROR_STOP=1","-U","postgres","-d","postgres","-Atq"],
  cwd=ROOT,input=sql,text=True,capture_output=True,timeout=60)
 if p.returncode: raise RuntimeError("READ_ONLY_NOTIFICATION_AUDIT_FAILED")
 return p.stdout.splitlines()
def main():
 if not re.fullmatch(r"[A-Za-z0-9.!#$%&'*+/=?^_{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}",EMAIL):
  raise RuntimeError("TARGET_EMAIL_INVALID")
 email=EMAIL.replace("'","''")
 sql=f"""
begin transaction read only;
with t as (select u.id,p.account_status from auth.users u join public.profiles p on p.id=u.id where lower(u.email)=lower('{email}') and u.deleted_at is null)
select 'TARGET|'||count(*)||'|'||coalesce(max(account_status),'missing') from t;
with t as (select u.id from auth.users u where lower(u.email)=lower('{email}') and u.deleted_at is null)
select 'IN_APP_COUNT|'||count(*) from public.notifications n join t on t.id=n.user_id;
with t as (select u.id from auth.users u where lower(u.email)=lower('{email}') and u.deleted_at is null)
select 'EMAIL_QUEUE|'||e.status||'|'||count(*) from public.email_notification_outbox e join t on t.id=e.user_id group by e.status order by e.status;
with t as (select u.id from auth.users u where lower(u.email)=lower('{email}') and u.deleted_at is null)
select 'MOBILE_PUSH_QUEUE|'||e.status||'|'||count(*) from public.push_notification_outbox e join t on t.id=e.user_id group by e.status order by e.status;
with t as (select u.id from auth.users u where lower(u.email)=lower('{email}') and u.deleted_at is null)
select 'WEB_PUSH_QUEUE|'||e.status||'|'||count(*) from public.web_push_outbox e join t on t.id=e.user_id group by e.status order by e.status;
with t as (select u.id from auth.users u where lower(u.email)=lower('{email}') and u.deleted_at is null)
select 'MOBILE_DEVICES|'||coalesce(bool_and(enabled)::text,'none')||'|'||count(*)::text||'|'||count(*) filter(where enabled)::text from public.push_devices d join t on t.id=d.user_id;
with t as (select u.id from auth.users u where lower(u.email)=lower('{email}') and u.deleted_at is null)
select 'WEB_SUBSCRIPTIONS|'||coalesce(bool_and(enabled)::text,'none')||'|'||count(*)::text||'|'||count(*) filter(where enabled)::text from public.web_push_subscriptions d join t on t.id=d.user_id;
with t as (select u.id from auth.users u where lower(u.email)=lower('{email}') and u.deleted_at is null)
select 'PUSH_PREFS|'||coalesce(p.messages::text,'missing')||'|'||coalesce(p.replies::text,'missing')||'|'||coalesce(p.circles::text,'missing')||'|'||coalesce(p.social::text,'missing')||'|'||coalesce(p.announcements::text,'missing')||'|'||coalesce(p.reactions::text,'missing') from t left join public.push_preferences p on p.user_id=t.id;
rollback;
"""
 print("OVH_TARGET_NOTIFICATION_AUDIT=READ_ONLY")
 for line in run(sql):
  if line.startswith(("TARGET|","IN_APP_COUNT|","EMAIL_QUEUE|","MOBILE_PUSH_QUEUE|","WEB_PUSH_QUEUE|","MOBILE_DEVICES|","WEB_SUBSCRIPTIONS|","PUSH_PREFS|")): print(line)
 print("OVH_TARGET_NOTIFICATION_AUDIT=COMPLETE")
if __name__=="__main__":
 try: main()
 except Exception as e:
  label=str(e) if str(e) in {"TARGET_EMAIL_INVALID","READ_ONLY_NOTIFICATION_AUDIT_FAILED"} else "UNEXPECTED_FAILURE"
  print("OVH_TARGET_NOTIFICATION_AUDIT=FAILED_"+label,file=sys.stderr); raise SystemExit(1)
