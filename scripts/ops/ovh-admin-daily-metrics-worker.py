#!/usr/bin/env python3
"""Daily, idempotent UTC snapshot job for NEIS Circle on OVH."""
import json
import re
import subprocess
import sys
from datetime import datetime, timezone

ROOT="/home/ubuntu/neis-supabase"
COMPOSE=["sudo","-n","/usr/bin/docker","compose"]
for name in ("docker-compose.yml","docker-compose.security.yml","docker-compose.caddy.yml"):
    COMPOSE.extend(["-f",name])
CMD=COMPOSE+[
    "exec","-T","db","psql","-X","-v","ON_ERROR_STOP=1",
    "-U","postgres","-d","postgres","-Atqc",
    "select public.neis_record_admin_daily_metrics(true);"
]

def main():
    result=subprocess.run(CMD,cwd=ROOT,capture_output=True,text=True,timeout=180)
    if result.returncode:
        raise RuntimeError("SNAPSHOT_RPC_FAILED")
    raw=result.stdout.strip()
    if not raw.startswith("{") or len(raw)>2_000_000:
        raise RuntimeError("SNAPSHOT_RESPONSE_INVALID")
    data=json.loads(raw)
    if data.get("snapshot_date")!=datetime.now(timezone.utc).date().isoformat():
        raise RuntimeError("SNAPSHOT_DATE_MISMATCH")
    for key in (
        "total_users","total_profiles","new_users","total_posts","total_circles",
        "total_messages","total_articles","pending_gallery","pending_reports",
        "database_bytes","storage_bytes","storage_unmeasured_objects"
    ):
        if not isinstance(data.get(key),int) or data[key]<0:
            raise RuntimeError("SNAPSHOT_COUNT_INVALID")
    if not isinstance(data.get("per_table_counts"),dict):
        raise RuntimeError("SNAPSHOT_TABLE_COUNTS_INVALID")
    if any(not isinstance(value,int) or value<0 for value in data["per_table_counts"].values()):
        raise RuntimeError("SNAPSHOT_TABLE_COUNTS_INVALID")
    print("ADMIN_DAILY_METRICS=SUCCESS")
    print("ADMIN_DAILY_METRICS_DATE="+data["snapshot_date"])
    print("ADMIN_DAILY_METRICS_TABLES="+str(len(data["per_table_counts"])))
    print("ADMIN_DAILY_METRICS_TOTAL_USERS="+str(data["total_users"]))

if __name__=="__main__":
    try:
        main()
    except Exception as error:
        label=str(error)
        allowed={
            "SNAPSHOT_RPC_FAILED","SNAPSHOT_RESPONSE_INVALID","SNAPSHOT_DATE_MISMATCH",
            "SNAPSHOT_COUNT_INVALID","SNAPSHOT_TABLE_COUNTS_INVALID"
        }
        if label not in allowed:
            label="UNEXPECTED"
        print("ADMIN_DAILY_METRICS=FAILED_"+label,file=sys.stderr)
        raise SystemExit(1)
