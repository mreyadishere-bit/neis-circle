#!/usr/bin/env python3
"""Publish the DELETE-only confirmation UI without touching Supabase or student data."""
import hashlib
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys

BASE = pathlib.Path('/home/ubuntu/neis-supabase')
STAGE = pathlib.Path('/home/ubuntu/neis-backups/delete-confirmation-20261130')
RELEASES = pathlib.Path('/home/ubuntu/neis-frontend/releases')
OVERLAY = BASE / 'docker-compose.frontend-public.yml'
ASSET = 'scripts/main-admin-auth-studio-v5.js'
DOCKER = ['sudo', '-n', '/usr/bin/docker']
COMPOSE = DOCKER + ['compose'] + [
    item for file in (
        'docker-compose.yml', 'docker-compose.security.yml',
        'docker-compose.caddy.yml', 'docker-compose.frontend-public.yml',
        'docker-compose.auth-public-direct.yml'
    ) for item in ('-f', file)
]
MARKER_BASE = '20261130-delete-confirmation-only'


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def run(command, timeout=90, check=True):
    result = subprocess.run(command, cwd=BASE, capture_output=True,
                            text=True, timeout=timeout)
    if check and result.returncode:
        raise RuntimeError('COMMAND_FAILED')
    return result.stdout


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def main():
    incoming = STAGE / pathlib.Path(ASSET).name
    require(incoming.is_file() and OVERLAY.is_file() and RELEASES.is_dir(),
            'STAGING_OR_FRONTEND_MISSING')
    source = incoming.read_text()
    require(all(value in source for value in (
        "const serverConfirmation='DELETE '+id;",
        "Type DELETE to confirm.",
        "if(typed!=='DELETE')return;",
        "{p_user_id:id,p_confirmation:serverConfirmation}",
        "if(!isOwner()||!id||id===MAIN_ADMIN||id===authUser?.id"
    )), 'DELETE_CONFIRMATION_UI_INVALID')
    subprocess.run(['node', '--check', str(incoming)], check=True, timeout=20)
    run(COMPOSE + ['config', '--quiet'], timeout=50)

    inspection = json.loads(run(DOCKER + ['inspect', 'supabase-caddy'], timeout=30))[0]
    mounts = [mount['Source'] for mount in inspection.get('Mounts', [])
              if mount.get('Type') == 'bind'
              and mount.get('Destination') == '/srv/neis-circle']
    require(len(mounts) == 1, 'ACTIVE_FRONTEND_MOUNT_NOT_FOUND')
    old = pathlib.Path(mounts[0])
    require(old.is_dir() and old.parent == RELEASES, 'UNEXPECTED_ACTIVE_RELEASE')
    original_overlay = OVERLAY.read_text()
    require(original_overlay.count(str(old)) == 1, 'FRONTEND_OVERLAY_MISMATCH')
    html = (old / 'index.html').read_text()
    require(html.count(ASSET) == 1 and (old / ASSET).is_file(),
            'AUTH_STUDIO_ASSET_NOT_FOUND')
    file_count = sum(file.is_file() for file in old.rglob('*'))
    require(file_count > 100, 'ACTIVE_RELEASE_INCOMPLETE')

    revision = os.environ.get('GITHUB_SHA', '')[:12]
    require(bool(re.fullmatch(r'[a-f0-9]{12}', revision)), 'INVALID_REVISION')
    marker = MARKER_BASE + '-' + revision
    release = RELEASES / ('delete-confirmation-' + revision)
    temp = pathlib.Path(str(release) + '.building')
    require(not release.exists() and not temp.exists(), 'RELEASE_ALREADY_EXISTS')

    # Prepare one immutable release; preserve every other app asset unchanged.
    shutil.copytree(old, temp)
    shutil.copy2(incoming, temp / ASSET)
    patched, count = re.subn(
        r'(scripts/main-admin-auth-studio-v5\.js)(?:\?[^"\\s]*)?',
        lambda match: match.group(1) + '?v=' + marker,
        html, count=1
    )
    require(count == 1, 'INDEX_REFERENCE_PATCH_FAILED')
    (temp / 'index.html').write_text(patched)
    require(sum(file.is_file() for file in temp.rglob('*')) == file_count,
            'RELEASE_FILE_COUNT_CHANGED')
    require(digest((temp / ASSET).read_text()) == digest(source),
            'STAGED_ASSET_HASH_MISMATCH')
    temp.rename(release)

    changed = False
    try:
        OVERLAY.write_text(original_overlay.replace(str(old), str(release), 1))
        changed = True
        run(COMPOSE + ['config', '--quiet'], timeout=50)
        run(COMPOSE + ['up', '-d', '--no-deps', 'caddy'], timeout=150)
        container_id = run(COMPOSE + ['ps', '-q', 'caddy'], timeout=30).strip()
        require(bool(container_id), 'CADDY_NOT_RUNNING')
        live_index = run(DOCKER + ['exec', container_id, 'cat',
                                   '/srv/neis-circle/index.html'], timeout=30)
        live_asset = run(DOCKER + ['exec', container_id, 'cat',
                                   '/srv/neis-circle/' + ASSET], timeout=30)
        require(ASSET + '?v=' + marker in live_index, 'LIVE_INDEX_VERSION_MISMATCH')
        require(digest(live_asset) == digest(source), 'LIVE_ASSET_HASH_MISMATCH')
        require(all(value in live_asset for value in (
            "Type DELETE to confirm.",
            "if(typed!=='DELETE')return;",
            "p_confirmation:serverConfirmation"
        )), 'LIVE_DELETE_CONFIRMATION_MISSING')
        caddyfile = run(DOCKER + ['exec', container_id, 'cat',
                                  '/etc/caddy/Caddyfile'], timeout=30)
        require(all(value in caddyfile for value in (
            'reverse_proxy rest:3000', 'reverse_proxy auth:9999', 'basic_auth'
        )), 'CADDY_ROUTES_CHANGED')
    except Exception:
        if changed:
            OVERLAY.write_text(original_overlay)
            run(COMPOSE + ['up', '-d', '--no-deps', 'caddy'],
                timeout=120, check=False)
            print('DELETE_CONFIRMATION_FRONTEND_ROLLBACK=ATTEMPTED')
        raise

    print('DELETE_CONFIRMATION_DEPLOY=SUCCESS')
    print('DELETE_CONFIRMATION_UI=DELETE_ONLY')
    print('SERVER_RPC_TARGET_BOUND_CONFIRMATION=UNCHANGED')
    print('OWNER_AND_SELF_DELETE_GUARDS=UNCHANGED')
    print('SUPABASE_AND_DATABASE=UNCHANGED')
    print('OTHER_FRONTEND_ASSETS=UNCHANGED')
    print('FRONTEND_REVISION=' + revision)


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        label = str(error) if str(error).isupper() else 'UNEXPECTED'
        print('DELETE_CONFIRMATION_DEPLOY=FAILED_' + label[:90], file=sys.stderr)
        sys.exit(1)
