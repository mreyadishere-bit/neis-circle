#!/usr/bin/env bash
# Read-only production inventory. This script MUST NOT change OVH state.
set -Eeuo pipefail

ROOT=/home/ubuntu/neis-supabase
RELEASES=/home/ubuntu/neis-frontend/releases
OVERLAY="$ROOT/docker-compose.frontend-public.yml"
TARGET="$RELEASES/professional-circle-ux-47898731737-1"
cd "$ROOT"

compose=(sudo -n /usr/bin/docker compose -f docker-compose.yml -f docker-compose.security.yml -f docker-compose.caddy.yml -f docker-compose.frontend-public.yml)
CID="$(${compose[@]} ps -q caddy)"
test -n "$CID" || { echo "AUDIT_BLOCKED_CADDY_CONTAINER_MISSING"; exit 1; }
LIVE="$(sudo -n /usr/bin/docker inspect --format '{{range .Mounts}}{{if eq .Destination \"/srv/neis-circle\"}}{{.Source}}{{end}}{{end}}' "$CID")"
test -n "$LIVE" && test -d "$LIVE" || { echo "AUDIT_BLOCKED_ACTIVE_FRONTEND_MOUNT_UNRESOLVED"; exit 1; }

echo "=== CURRENT PRODUCTION FRONTEND (READ ONLY) ==="
echo "ACTIVE_RELEASE_PATH=$LIVE"
echo "ACTIVE_INDEX_SHA256=$(sha256sum "$LIVE/index.html" | awk '{print $1}')"
echo "ACTIVE_INDEX_MTIME=$(stat -c %y "$LIVE/index.html")"
echo "ACTIVE_RELEASE_FILE_COUNT=$(find "$LIVE" -type f | wc -l)"
echo "OVERLAY_REFERENCES_ACTIVE_RELEASE=$(grep -Fq "$LIVE" "$OVERLAY" && echo YES || echo NO)"

echo "=== DECEMBER 9 CANDIDATE RELEASE FROM VERIFIED SUCCESSFUL DEPLOYMENT ==="
echo "DEC9_CANDIDATE_PATH=$TARGET"
if test -d "$TARGET" && test -s "$TARGET/index.html"; then
  echo "DEC9_CANDIDATE_PRESENT=YES"
  echo "DEC9_CANDIDATE_INDEX_SHA256=$(sha256sum "$TARGET/index.html" | awk '{print $1}')"
  echo "DEC9_CANDIDATE_INDEX_MTIME=$(stat -c %y "$TARGET/index.html")"
  echo "DEC9_CANDIDATE_FILE_COUNT=$(find "$TARGET" -type f | wc -l)"
  for rel in index.html scripts/01-core.js scripts/05-social.js scripts/professional-circle-ux-v1.js styles/app.css styles/professional-circle-ux-v1.css scripts/neis-pwa-sw.js; do
    if test -s "$TARGET/$rel"; then
      echo "DEC9_ASSET $rel $(stat -c %s "$TARGET/$rel") $(sha256sum "$TARGET/$rel" | awk '{print $1}')"
    else
      echo "DEC9_ASSET_MISSING $rel"
    fi
  done
else
  echo "DEC9_CANDIDATE_PRESENT=NO"
fi

echo "=== PRESERVED RELEASE INVENTORY (METADATA ONLY) ==="
find "$RELEASES" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %f\n' 2>/dev/null | sort -nr | head -25

echo "=== ANONYMOUS RELEASE BACKUP INVENTORY (FILENAMES/SIZES ONLY) ==="
find /home/ubuntu/neis-backups -mindepth 1 -maxdepth 1 -type d -name 'anonymous-circle-*' -printf '%f\n' 2>/dev/null | sort
BACKUP=/home/ubuntu/neis-backups/anonymous-circle-48823401165-1
if test -d "$BACKUP"; then
  find "$BACKUP" -maxdepth 1 -type f -printf 'BACKUP_FILE %f %s bytes\n' | sort
fi

echo "=== DATABASE MIGRATION METADATA (NO USER DATA) ==="
DB_CID=""
for candidate in $(sudo -n /usr/bin/docker ps -q); do
  service="$(sudo -n /usr/bin/docker inspect --format '{{ index .Config.Labels \"com.docker.compose.service\" }}' "$candidate" 2>/dev/null || true)"
  case "$service" in
    db|postgres|database)
      DB_CID="$candidate"
      break
      ;;
  esac
done
if test -n "$DB_CID"; then
  echo "DATABASE_CONTAINER_SERVICE_FOUND=YES"
  sudo -n /usr/bin/docker exec "$DB_CID" psql -U postgres -d postgres -X -A -t -c \
    "SELECT version FROM supabase_migrations.schema_migrations WHERE version >= '20261210000000' ORDER BY version;" 2>/dev/null \
    | sed 's/^/APPLIED_MIGRATION /' || echo "MIGRATION_HISTORY_QUERY=UNAVAILABLE"
else
  echo "DATABASE_CONTAINER_SERVICE_FOUND=NO"
fi

echo "AUDIT_COMPLETE=READ_ONLY_NO_PRODUCTION_CHANGES"
