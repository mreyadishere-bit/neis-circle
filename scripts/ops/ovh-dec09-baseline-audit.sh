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
LIVE="$(sudo -n /usr/bin/docker inspect --format '{{range .Mounts}}{{if eq .Destination "/srv/neis-circle"}}{{.Source}}{{end}}{{end}}' "$CID")"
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
find "$RELEASES" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' 2>/dev/null | sort
for candidate in "$RELEASES/admin-members-directory-47898014367-1" "$RELEASES/professional-circle-ux-47898731737-1" "$RELEASES/professional-circle-ux-47774267540-1"; do
  if test -d "$candidate"; then
    echo "PRESERVED_CANDIDATE_PRESENT=$candidate"
    echo "PRESERVED_CANDIDATE_INDEX_SHA256=$(sha256sum "$candidate/index.html" | awk '{print $1}')"
    echo "PRESERVED_CANDIDATE_FILE_COUNT=$(find "$candidate" -type f | wc -l)"
  else
    echo "PRESERVED_CANDIDATE_MISSING=$candidate"
  fi
done

echo "=== ANONYMOUS RELEASE BACKUP INVENTORY (FILENAMES/SIZES ONLY) ==="
find /home/ubuntu/neis-backups -mindepth 1 -maxdepth 1 -type d -name 'anonymous-circle-*' -printf '%f\n' 2>/dev/null | sort
for backup in /home/ubuntu/neis-backups/anonymous-circle-* /home/ubuntu/neis-backups/professional-circle-ux-47898731737-1 /home/ubuntu/neis-backups/admin-members-directory-47898014367-1; do
  if test -d "$backup"; then
    echo "BACKUP_DIR=$backup"
    find "$backup" -maxdepth 1 -type f -printf 'BACKUP_FILE %f %s bytes\n' | sort
  fi
done

echo "=== DATABASE MIGRATION METADATA (NO USER DATA) ==="
echo "=== DATABASE MIGRATION METADATA (NO USER DATA) ==="
if "${compose[@]}" exec -T db psql -X -U postgres -d postgres -Atq -c "SELECT to_regclass('supabase_migrations.schema_migrations');" 2>/dev/null | grep -q 'schema_migrations'; then
  "${compose[@]}" exec -T db psql -X -U postgres -d postgres -Atq -c \
    "SELECT version FROM supabase_migrations.schema_migrations WHERE version >= '20261210000000' ORDER BY version;" \
    | sed 's/^/APPLIED_MIGRATION /'
else
  echo "MIGRATION_HISTORY_QUERY=UNAVAILABLE"
fi

echo "AUDIT_COMPLETE=READ_ONLY_NO_PRODUCTION_CHANGES"
