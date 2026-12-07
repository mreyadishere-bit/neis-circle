#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="/home/ubuntu/neis-supabase"
cd "$ROOT"
test -x /usr/sbin/logrotate || { echo "STORAGE_RETENTION=FAILED_LOGROTATE_MISSING"; exit 1; }
sudo -n test -d /var/lib/docker/containers || { echo "STORAGE_RETENTION=FAILED_DOCKER_LOG_PATH_MISSING"; exit 1; }
sudo -n test -d /home/ubuntu/neis-frontend/releases || { echo "STORAGE_RETENTION=FAILED_RELEASE_ROOT_MISSING"; exit 1; }

docker_before=$(sudo -n /usr/bin/docker ps -q | sort)
caddy_before=$(sudo -n /usr/bin/docker inspect supabase-caddy --format '{{range .Mounts}}{{if eq .Destination "/srv/neis-circle"}}{{.Source}}{{end}}{{end}}')
test -n "$caddy_before" || { echo "STORAGE_RETENTION=FAILED_CADDY_MOUNT_MISSING"; exit 1; }

sudo -n install -d -m 755 /etc/systemd/journald.conf.d
sudo -n install -m 644 /home/ubuntu/neis-supabase/scripts/ops/neis-docker-logrotate.conf /etc/logrotate.d/neis-docker-json
sudo -n install -m 644 /home/ubuntu/neis-supabase/scripts/ops/neis-docker-logrotate.service /etc/systemd/system/neis-docker-logrotate.service
sudo -n install -m 644 /home/ubuntu/neis-supabase/scripts/ops/neis-docker-logrotate.timer /etc/systemd/system/neis-docker-logrotate.timer
sudo -n install -m 755 /home/ubuntu/neis-supabase/scripts/ops/neis-frontend-release-retention.py /usr/local/sbin/neis-frontend-release-retention.py
sudo -n install -m 644 /home/ubuntu/neis-supabase/scripts/ops/neis-frontend-release-retention.service /etc/systemd/system/neis-frontend-release-retention.service
sudo -n install -m 644 /home/ubuntu/neis-supabase/scripts/ops/neis-frontend-release-retention.timer /etc/systemd/system/neis-frontend-release-retention.timer
sudo -n install -m 644 /home/ubuntu/neis-supabase/scripts/ops/neis-journald-storage.conf /etc/systemd/journald.conf.d/60-neis-storage.conf

sudo -n /usr/local/sbin/neis-frontend-release-retention.py --dry-run --keep 60
sudo -n /usr/sbin/logrotate -d /etc/logrotate.d/neis-docker-json >/dev/null 2>&1
sudo -n systemctl daemon-reload
sudo -n systemctl restart systemd-journald
sudo -n journalctl --vacuum-size=750M --vacuum-time=14d
sudo -n /usr/sbin/logrotate /etc/logrotate.d/neis-docker-json
sudo -n /usr/local/sbin/neis-frontend-release-retention.py --apply --keep 60
sudo -n systemctl enable --now neis-docker-logrotate.timer neis-frontend-release-retention.timer

docker_after=$(sudo -n /usr/bin/docker ps -q | sort)
caddy_after=$(sudo -n /usr/bin/docker inspect supabase-caddy --format '{{range .Mounts}}{{if eq .Destination "/srv/neis-circle"}}{{.Source}}{{end}}{{end}}')
test "$docker_before" = "$docker_after" || { echo "STORAGE_RETENTION=FAILED_CONTAINER_SET_CHANGED"; exit 1; }
test "$caddy_before" = "$caddy_after" || { echo "STORAGE_RETENTION=FAILED_ACTIVE_CADDY_RELEASE_CHANGED"; exit 1; }

echo "DOCKER_RUNNING_CONTAINER_SET=UNCHANGED"
echo "CADDY_ACTIVE_RELEASE=UNCHANGED"
echo "DOCKER_LOGROTATE_TIMER=$(sudo -n systemctl is-active neis-docker-logrotate.timer)"
echo "RELEASE_RETENTION_TIMER=$(sudo -n systemctl is-active neis-frontend-release-retention.timer)"
echo "DOCKER_LOGROTATE_STATE=APPLIED"
echo "JOURNAL_VACUUM=APPLIED"
echo "=== Post-maintenance storage ==="
df -B1 / | awk 'NR==2 {printf "DISK_USED_GIB=%.2f\nDISK_FREE_GIB=%.2f\n",$3/1073741824,$4/1073741824}'
sudo -n journalctl --disk-usage 2>/dev/null || true
sudo -n du -sh /home/ubuntu/neis-frontend/releases /var/lib/docker/containers 2>/dev/null || true
sudo -n find /home/ubuntu/neis-frontend/releases -mindepth 1 -maxdepth 1 -type d | wc -l | sed 's/^/RELEASE_DIRECTORY_COUNT_AFTER=/'
echo "STORAGE_RETENTION=APPLIED_AND_VERIFIED"
