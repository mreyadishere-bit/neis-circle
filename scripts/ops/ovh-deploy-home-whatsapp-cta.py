#!/usr/bin/env python3
"""Deploy only the Home WhatsApp CTA into the preserved OVH frontend release."""
import hashlib
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys

ROOT = pathlib.Path('/home/ubuntu/neis-supabase')
STAGE = pathlib.Path('/home/ubuntu/neis-backups/home-whatsapp-cta-v1')
REL = pathlib.Path('/home/ubuntu/neis-frontend/releases')
OVERLAY = ROOT / 'docker-compose.frontend-public.yml'
SOCIAL = 'scripts/05-social.js'
ASSET = 'assets/whatsapp-mark.png'
DOCKER = ['sudo', '-n', '/usr/bin/docker']
COMPOSE = DOCKER + ['compose'] + [
    part for name in (
        'docker-compose.yml',
        'docker-compose.security.yml',
        'docker-compose.caddy.yml',
        'docker-compose.frontend-public.yml',
        'docker-compose.auth-public-direct.yml',
    ) for part in ('-f', name)
]

HOME_CTA_OLD = """<div style="display:flex;gap:8px;margin-top:20px"><button class="primary" data-nav="circles">${t('Explore Circles','استكشف المجتمعات')}</button><button class="secondary" data-nav="connections">${t('Your connections','علاقاتك')}</button></div>"""
HOME_CTA_PREVIOUS = """<div class="hero-actions" style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:20px"><button class="primary" data-nav="circles">${t('Explore Circles','استكشف المجتمعات')}</button><a class="secondary hero-whatsapp-cta" href="https://chat.whatsapp.com/D1ElFXDnNebKCjVu640DTb" target="_blank" rel="noopener noreferrer" aria-label="Join our WhatsApp Community" style="display:inline-flex;align-items:center;justify-content:center;gap:9px;text-decoration:none;white-space:nowrap;font-weight:600"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" focusable="false" style="display:block;flex:0 0 20px"><path fill="#25D366" d="M20.52 3.48A11.82 11.82 0 0 0 3.48 20.52L2 22l4.03-1.07a11.82 11.82 0 1 0 14.49-17.45Z"/><path fill="#ffffff" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.198-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51l-.57-.01c-.198 0-.52.074-.792.372-.273.297-1.04 1.016-1.04 2.479s1.065 2.875 1.213 3.074c.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.693.626.711.226 1.358.194 1.87.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.999-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.002-5.45 4.437-9.884 9.893-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.438 9.884-9.891 9.884"/></svg><span>Join our WhatsApp Community</span></a></div>"""
HOME_CTA_BROKEN = """<div class="hero-actions" style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:20px"><button class="primary" data-nav="circles">\${t('Explore Circles','استكشف المجتمعات')}</button><a class="secondary hero-whatsapp-cta" href="https://chat.whatsapp.com/D1ElFXDnNebKCjVu640DTb" target="_blank" rel="noopener noreferrer" aria-label="Join our WhatsApp Community" style="display:inline-flex;align-items:center;justify-content:center;gap:9px;text-decoration:none;white-space:nowrap;font-weight:600"><img src="/assets/whatsapp-mark.png" alt="" aria-hidden="true" width="22" height="22" decoding="async" style="display:block;flex:0 0 22px;width:22px;height:22px;object-fit:contain"><span>Join our WhatsApp Community</span></a><a class="primary neis-home-appy-link" href="https://appy.neiscircle.site/" target="_blank" rel="noopener noreferrer" aria-label="Open APPY in a new tab" style="display:inline-flex;align-items:center;justify-content:center;min-height:43px;box-sizing:border-box;text-decoration:none;white-space:nowrap;padding:0 16px;border:0;border-radius:13px;background:var(--accent,#2678b3);color:var(--accent-contrast,#fff);font-family:inherit;font-size:13px;font-weight:700;line-height:1.35">APPY</a></div>"""
HOME_CTA_NEW = """<style id="neis-home-actions-mobile">.hero-actions.home-hero-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:20px}.hero-actions.home-hero-actions>*{box-sizing:border-box}@media(max-width:600px){.hero-actions.home-hero-actions{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px;width:100%}.hero-actions.home-hero-actions .hero-explore-cta{grid-column:1;grid-row:1;width:100%;min-width:0;min-height:48px;padding-inline:8px;white-space:normal}.hero-actions.home-hero-actions .neis-home-appy-link{grid-column:2;grid-row:1;width:100%;min-width:0;min-height:48px;padding-inline:8px}.hero-actions.home-hero-actions .hero-whatsapp-cta{grid-column:1 / -1;grid-row:2;width:100%;min-width:0;min-height:50px;padding-inline:14px;white-space:normal;gap:9px}.hero-actions.home-hero-actions .hero-whatsapp-cta span{text-align:center;line-height:1.25}}</style><div class="hero-actions home-hero-actions"><button class="primary hero-explore-cta" data-nav="circles">${t('Explore Circles','استكشف المجتمعات')}</button><a class="secondary hero-whatsapp-cta" href="https://chat.whatsapp.com/D1ElFXDnNebKCjVu640DTb" target="_blank" rel="noopener noreferrer" aria-label="Join our WhatsApp Community" style="display:inline-flex;align-items:center;justify-content:center;gap:9px;text-decoration:none;white-space:nowrap;font-weight:600"><img src="/assets/whatsapp-mark.png" alt="" aria-hidden="true" width="22" height="22" decoding="async" style="display:block;flex:0 0 22px;width:22px;height:22px;object-fit:contain"><span>Join our WhatsApp Community</span></a><a class="primary neis-home-appy-link" href="https://appy.neiscircle.site/" target="_blank" rel="noopener noreferrer" aria-label="Open APPY in a new tab" style="display:inline-flex;align-items:center;justify-content:center;min-height:43px;box-sizing:border-box;text-decoration:none;white-space:nowrap;padding:0 16px;border:0;border-radius:13px;background:var(--accent,#2678b3);color:var(--accent-contrast,#fff);font-family:inherit;font-size:13px;font-weight:700;line-height:1.35">APPY</a></div>"""

def check(condition, message):
    if not condition:
        raise RuntimeError(message)

def call(args, timeout=100, require=True):
    result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=timeout)
    if result.returncode and require:
        raise RuntimeError('COMMAND_FAILED_' + str(result.returncode) + ':' + result.stderr[-240:])
    return result.stdout

def digest(value):
    return hashlib.sha256(value.encode('utf-8')).hexdigest()

def verify_transparent_png(path):
    raw = path.read_bytes()
    check(raw.startswith(b'\x89PNG\r\n\x1a\n') and len(raw) >= 29 and raw[12:16] == b'IHDR',
          'WHATSAPP_ASSET_NOT_PNG')
    color_type = raw[25]
    has_transparency = color_type in (4, 6) or b'tRNS' in raw
    check(has_transparency, 'WHATSAPP_PNG_NOT_TRANSPARENT')
    return hashlib.sha256(raw).hexdigest()

def active_release():
    raw = call(DOCKER + ['inspect', 'supabase-caddy'], timeout=30)
    containers = json.loads(raw)
    check(len(containers) == 1 and containers[0].get('State', {}).get('Running'), 'CADDY_DOWN')
    mounts = [
        pathlib.Path(item['Source'])
        for item in containers[0].get('Mounts', [])
        if item.get('Destination') == '/srv/neis-circle' and item.get('Type') == 'bind'
    ]
    check(len(mounts) == 1 and mounts[0].is_dir(), 'CADDY_FRONTEND_MOUNT_MISSING')
    return mounts[0]

def main():
    check(OVERLAY.is_file() and REL.is_dir() and STAGE.is_dir(), 'OVH_STAGE_MISSING')
    source_path = STAGE / '05-social.js'
    source_asset_path = STAGE / 'whatsapp-mark.png'
    check(source_path.is_file(), 'SOURCE_SOCIAL_MISSING')
    check(source_asset_path.is_file(), 'SOURCE_WHATSAPP_PNG_MISSING')
    asset_sha = verify_transparent_png(source_asset_path)
    source_social = source_path.read_text(encoding='utf-8')
    check(source_social.count(HOME_CTA_NEW) == 1 and HOME_CTA_OLD not in source_social and HOME_CTA_PREVIOUS not in source_social,
          'SOURCE_HOME_WHATSAPP_CTA_MISMATCH')
    call(['node', '--check', str(source_path)], timeout=30)

    old = active_release()
    check(old.parent == REL, 'UNEXPECTED_LIVE_RELEASE_LOCATION')
    overlay = OVERLAY.read_text(encoding='utf-8')
    check(overlay.count(str(old)) == 1, 'FRONTEND_OVERLAY_MISMATCH')

    active_js_path = old / SOCIAL
    active_index_path = old / 'index.html'
    check(active_js_path.is_file() and active_index_path.is_file(), 'ACTIVE_HOME_FILES_MISSING')
    live_social = active_js_path.read_text(encoding='utf-8')
    live_index = active_index_path.read_text(encoding='utf-8')
    check(live_index.count(SOCIAL) == 1, 'ACTIVE_HOME_SCRIPT_REFERENCE_NOT_UNIQUE')

    if live_social.count(HOME_CTA_NEW) == 1:
        updated_social = live_social
    else:
        legacy_anchors = [anchor for anchor in (HOME_CTA_BROKEN, HOME_CTA_PREVIOUS, HOME_CTA_OLD) if live_social.count(anchor) == 1]
        check(len(legacy_anchors) == 1, 'ACTIVE_HOME_CTA_ANCHOR_MISSING_OR_DUPLICATED')
        updated_social = live_social.replace(legacy_anchors[0], HOME_CTA_NEW, 1)

    revision = os.environ.get('GITHUB_SHA', '')[:12]
    check(bool(re.fullmatch(r'[a-f0-9]{12}', revision)), 'GITHUB_REVISION_INVALID')
    cache_token = 'home-wa-' + revision
    pattern = '(' + re.escape(SOCIAL) + r')(?:\?[^"\s]*)?'
    updated_index, matches = re.subn(
        pattern,
        lambda match: match.group(1) + '?v=' + cache_token,
        live_index,
        count=1,
    )
    check(matches == 1, 'HOME_SCRIPT_CACHE_BUST_FAILED')
    check(updated_index.count(SOCIAL + '?v=' + cache_token) == 1, 'HOME_SCRIPT_CACHE_TOKEN_INVALID')
    check('Join our WhatsApp Community' in updated_social and
          'https://chat.whatsapp.com/D1ElFXDnNebKCjVu640DTb' in updated_social,
          'HOME_WHATSAPP_CTA_NOT_IN_RELEASE')

    if '--dry-run' in sys.argv:
        check(not (REL / ('neis-home-whatsapp-' + revision)).exists(), 'TARGET_RELEASE_ALREADY_EXISTS')
        print('HOME_WHATSAPP_ACTIVE_RELEASE=' + str(old))
        print('HOME_WHATSAPP_CTA_PREFLIGHT=PASS')
        print('HOME_WHATSAPP_PNG_TRANSPARENT=PASS')
        print('HOME_WHATSAPP_DATABASE_EDGE=UNCHANGED')
        return

    destination = REL / ('neis-home-whatsapp-' + revision)
    temporary = pathlib.Path(str(destination) + '.building')
    check(not destination.exists() and not temporary.exists(), 'TARGET_RELEASE_ALREADY_EXISTS')
    old_count = sum(item.is_file() for item in old.rglob('*'))
    asset_already_exists = (old / ASSET).is_file()
    shutil.copytree(old, temporary)
    (temporary / SOCIAL).write_text(updated_social, encoding='utf-8')
    (temporary / 'index.html').write_text(updated_index, encoding='utf-8')
    asset_target = temporary / ASSET
    asset_target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source_asset_path, asset_target)
    check(sum(item.is_file() for item in temporary.rglob('*')) == old_count + (0 if asset_already_exists else 1), 'FRONTEND_FILE_COUNT_CHANGED')
    check(verify_transparent_png(asset_target) == asset_sha, 'STAGED_WHATSAPP_PNG_MISMATCH')
    check(digest((temporary / SOCIAL).read_text(encoding='utf-8')) == digest(updated_social), 'STAGED_SOCIAL_MISMATCH')
    check(digest((temporary / 'index.html').read_text(encoding='utf-8')) == digest(updated_index), 'STAGED_INDEX_MISMATCH')
    temporary.rename(destination)

    changed = False
    backup = OVERLAY.with_name(OVERLAY.name + '.before-home-whatsapp-' + revision)
    try:
        if not backup.exists():
            backup.write_text(overlay, encoding='utf-8')
        OVERLAY.write_text(overlay.replace(str(old), str(destination), 1), encoding='utf-8')
        changed = True
        call(COMPOSE + ['config', '--quiet'], timeout=60)
        call(COMPOSE + ['up', '-d', '--no-deps', 'caddy'], timeout=150)
        check(active_release() == destination, 'NEW_HOME_RELEASE_NOT_ACTIVE')
        container_id = call(COMPOSE + ['ps', '-q', 'caddy'], timeout=30).strip()
        check(bool(container_id), 'CADDY_CONTAINER_ID_MISSING')
        live_index_after = call(DOCKER + ['exec', container_id, 'cat', '/srv/neis-circle/index.html'], timeout=30)
        live_social_after = call(DOCKER + ['exec', container_id, 'cat', '/srv/neis-circle/' + SOCIAL], timeout=40)
        check(digest(live_index_after) == digest(updated_index), 'LIVE_HOME_INDEX_MISMATCH')
        check(digest(live_social_after) == digest(updated_social), 'LIVE_HOME_SOCIAL_MISMATCH')
        check(SOCIAL + '?v=' + cache_token in live_index_after, 'LIVE_HOME_CACHE_VERSION_MISSING')
        live_asset_hash = call(DOCKER + ['exec', container_id, 'sha256sum', '/srv/neis-circle/' + ASSET], timeout=30).split()[0]
        check(live_asset_hash == asset_sha, 'LIVE_WHATSAPP_PNG_MISMATCH')
        check('hero-whatsapp-cta' in live_social_after and
              'Join our WhatsApp Community' in live_social_after and
              'https://chat.whatsapp.com/D1ElFXDnNebKCjVu640DTb' in live_social_after and
              'src="/assets/whatsapp-mark.png"' in live_social_after and
              'https://appy.neiscircle.site/' in live_social_after and
              'class="primary neis-home-appy-link"' in live_social_after,
              'LIVE_HOME_WHATSAPP_OR_APPY_CTA_MISSING')
    except Exception:
        if changed:
            OVERLAY.write_text(overlay, encoding='utf-8')
            call(COMPOSE + ['up', '-d', '--no-deps', 'caddy'], timeout=150, require=False)
            print('HOME_WHATSAPP_DEPLOY=ROLLED_BACK')
        raise

    print('HOME_WHATSAPP_DEPLOY=SUCCESS')
    print('HOME_WHATSAPP_CADDY=RELOADED')
    print('HOME_WHATSAPP_PNG_TRANSPARENT=PASS')
    print('HOME_WHATSAPP_APPY=RESTORED')
    print('HOME_WHATSAPP_DATABASE_EDGE=UNCHANGED')
    print('HOME_WHATSAPP_RELEASE=' + revision)

if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print('HOME_WHATSAPP_DEPLOY=FAILED_' + str(error)[:120], file=sys.stderr)
        sys.exit(1)
