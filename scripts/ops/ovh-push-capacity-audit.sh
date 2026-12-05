#!/usr/bin/env bash
set -Eeuo pipefail
cd /home/ubuntu/neis-supabase
DC=(sudo -n /usr/bin/docker compose -f docker-compose.yml -f docker-compose.security.yml -f docker-compose.caddy.yml)
echo "SERVER_CPU_THREADS=$(nproc)"
awk '/MemTotal:/ {printf "SERVER_RAM_GIB=%.2f\n",$2/1048576} /MemAvailable:/ {printf "SERVER_RAM_AVAILABLE_GIB=%.2f\n",$2/1048576}' /proc/meminfo
awk '/SwapTotal:/ {printf "SERVER_SWAP_GIB=%.2f\n",$2/1048576}' /proc/meminfo
df -B1 / | awk 'NR==2 {printf "SERVER_DISK_TOTAL_GIB=%.2f\nSERVER_DISK_USED_GIB=%.2f\nSERVER_DISK_FREE_GIB=%.2f\n",$2/1073741824,$3/1073741824,$4/1073741824}'
echo "SERVER_LOAD_AVG=$(cut -d ' ' -f1-3 /proc/loadavg)"
echo "=== Docker resource summary without environment or secrets ==="
sudo -n /usr/bin/docker stats --no-stream --format '{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}' | grep -E '^supabase-|^neis-' | head -25
echo "=== Container lifecycle and Docker disk accounting (read-only) ==="
sudo -n /usr/bin/docker ps -a --format 'DOCKER_CONTAINER={{.Names}}|STATE={{.Status}}|AGE={{.RunningFor}}'
sudo -n /usr/bin/docker system df --format 'DOCKER_DISK={{.Type}}|TOTAL={{.TotalCount}}|SIZE={{.Size}}|RECLAIMABLE={{.Reclaimable}}'
echo "=== Private usage monitor and sampler ==="
echo "PRIVATE_MONITOR_SERVICE=$(systemctl is-active neis-private-monitor.service 2>/dev/null || true)"
echo "SERVER_USAGE_TIMER=$(systemctl is-active neis-server-usage-sample.timer 2>/dev/null || true)"
systemctl show neis-server-usage-sample.timer -p LastTriggerUSec -p NextElapseUSecMonotonic --no-pager 2>/dev/null | tr '\n' ';' | sed 's/^/SERVER_USAGE_TIMER_SCHEDULE=/'
echo
echo "=== Runtime file access metadata (no contents) ==="
for file in docker-compose.yml docker-compose.security.yml docker-compose.caddy.yml .env; do
  if test -r "$file"; then echo "RUNTIME_FILE_${file//[^A-Za-z0-9]/_}=READABLE_AS_UBUNTU"
  elif sudo -n test -r "$file"; then echo "RUNTIME_FILE_${file//[^A-Za-z0-9]/_}=ROOT_READABLE_ONLY"
  else echo "RUNTIME_FILE_${file//[^A-Za-z0-9]/_}=MISSING_OR_UNREADABLE"
  fi
done
echo "=== Database size and push health ==="
"${DC[@]}" exec -T db psql -X -U postgres -d postgres -Atqc "
SELECT 'DB_SIZE_BYTES='||pg_database_size(current_database())
UNION ALL SELECT 'PUSH_SUBSCRIPTION_COUNT='||count(*) FROM public.web_push_subscriptions
UNION ALL SELECT 'PUSH_ACTIVE_SUBSCRIPTIONS='||count(*) FROM public.web_push_subscriptions WHERE enabled=true
UNION ALL SELECT 'PUSH_SUBS_SEEN_LAST_DAY='||count(*) FROM public.web_push_subscriptions WHERE last_seen_at>=now()-interval '1 day'
UNION ALL SELECT 'PUSH_OUTBOX_TOTAL='||count(*) FROM public.web_push_outbox
UNION ALL SELECT 'PUSH_OUTBOX_PENDING_RETRY='||count(*) FROM public.web_push_outbox WHERE status IN ('pending','failed') AND next_attempt_at<=now() AND attempts<5
UNION ALL SELECT 'PUSH_OUTBOX_RECENT_DAY='||count(*) FROM public.web_push_outbox WHERE created_at>=now()-interval '1 day'
UNION ALL SELECT 'PUSH_PRIVATE_VAPID_READY='||exists(SELECT 1 FROM public.get_web_push_vapid_keys() WHERE length(public_key)>80 AND length(private_key)>30)::text
UNION ALL SELECT 'PUSH_PG_CRON_LOADED='||exists(SELECT 1 FROM pg_extension WHERE extname='pg_cron')::text
UNION ALL SELECT 'PUSH_PG_NET_LOADED='||exists(SELECT 1 FROM pg_extension WHERE extname='pg_net')::text
UNION ALL SELECT 'PUSH_DISPATCH_TRIGGER_ON='||exists(SELECT 1 FROM pg_trigger WHERE tgname='web_push_outbox_dispatch' AND tgenabled<>'D')::text
UNION ALL SELECT 'PUSH_ENQUEUE_TRIGGER_ON='||exists(SELECT 1 FROM pg_trigger WHERE tgname='notifications_enqueue_web_push' AND tgenabled<>'D')::text
UNION ALL SELECT 'PUSH_OUTBOX_SENT_TOTAL='||count(*) FROM public.web_push_outbox WHERE status='sent'
UNION ALL SELECT 'PUSH_SENT_LAST_20M='||count(*) FROM public.web_push_outbox WHERE status='sent' AND sent_at>=now()-interval '20 minutes'
UNION ALL SELECT 'PUSH_SENT_LAST_5M='||count(*) FROM public.web_push_outbox WHERE status='sent' AND sent_at>=now()-interval '5 minutes'
UNION ALL SELECT 'PUSH_FAILED_TOTAL='||count(*) FROM public.web_push_outbox WHERE status='failed'
UNION ALL SELECT 'PUSH_SENDING_STUCK_10M='||count(*) FROM public.web_push_outbox WHERE status='sending' AND created_at<now()-interval '10 minutes'
UNION ALL SELECT 'PUSH_ATTEMPTS_EXHAUSTED='||count(*) FROM public.web_push_outbox WHERE status IN ('pending','failed') AND attempts>=5
UNION ALL SELECT 'PUSH_SENT_OK_WITHOUT_ERRORS_20M='||count(*) FROM public.web_push_outbox WHERE status='sent' AND last_error IS NULL AND sent_at>=now()-interval '20 minutes'
UNION ALL SELECT 'PUSH_SENT_WITH_DELIVERY_FAILURES_20M='||count(*) FROM public.web_push_outbox WHERE status='sent' AND last_error LIKE 'webpush_%' AND sent_at>=now()-interval '20 minutes'
UNION ALL SELECT 'PUSH_LAST_ERROR_'||regexp_replace(coalesce(last_error,'none'),'[^a-zA-Z0-9_]+','_','g')||'='||count(*) FROM public.web_push_outbox WHERE status='failed' AND created_at>=now()-interval '1 day' GROUP BY regexp_replace(coalesce(last_error,'none'),'[^a-zA-Z0-9_]+','_','g')
UNION ALL SELECT 'PUSH_OUTBOX_PENDING='||count(*) FROM public.web_push_outbox WHERE status IN ('pending','failed')
UNION ALL SELECT 'PUSH_RPC_'||proname||'=EXISTS' FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND proname IN ('register_web_push_subscription','get_web_push_subscription_status','get_web_push_vapid_keys')
ORDER BY 1;" </dev/null
command -v crontab >/dev/null 2>&1 && echo 'SYSTEM_CRONTAB_AVAILABLE=YES' || echo 'SYSTEM_CRONTAB_AVAILABLE=NO'
echo "HOST_WEBPUSH_RETRY_CRON_INSTALLED=$( (crontab -l 2>/dev/null || true) | grep -Fc '# NEIS_WEBPUSH_RETRY_V1' || true)"
echo 'PRIVATE_VALUES_LOGGED=NO'
