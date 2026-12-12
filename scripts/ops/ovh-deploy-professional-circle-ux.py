#!/usr/bin/env python3
"""Atomic frontend-only release for NEIS Circle's professional Circle UX layer.

No SQL, auth, storage, Edge Function, or other service is touched.
"""
from pathlib import Path
import fcntl
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys

ROOT = Path("/home/ubuntu/neis-supabase")
RELEASES = Path("/home/ubuntu/neis-frontend/releases")
OVERLAY = ROOT / "docker-compose.frontend-public.yml"
LOCK = Path("/home/ubuntu/neis-backups/locks/frontend-release.lock")
RUN_ID = re.sub(r"[^0-9A-Za-z_-]", "", os.environ.get("GITHUB_RUN_ID", "manual"))
ATTEMPT = re.sub(r"[^0-9A-Za-z_-]", "", os.environ.get("GITHUB_RUN_ATTEMPT", "1"))
SHA = os.environ.get("GITHUB_SHA", "")[:12]
STAGE = Path("/home/ubuntu/neis-backups") / f"professional-circle-ux-{RUN_ID}-{ATTEMPT}"
DEST = RELEASES / f"professional-circle-ux-{RUN_ID}-{ATTEMPT}"
CSS_PATH = "styles/professional-circle-ux-v1.css"
JS_PATH = "scripts/professional-circle-ux-v1.js"
SOCIAL_PATH = "scripts/05-social.js"
VIDEO_PATH = "scripts/social/video-embeds-v176.js"
VIDEO_TAG = '<script src="' + VIDEO_PATH + '?v=176.4-desktop-proximity-load-v1" defer></script>'
SOCIAL_TAG = '<script src="' + SOCIAL_PATH + '?v=20261212-anonymous-membership-refresh-v1" defer></script>'
HASH_ROUTE_PATH = "scripts/hash-route-open-v1.js"
HASH_ROUTE_TAG = '<script src="' + HASH_ROUTE_PATH + '?v=20261211-nested-deep-routes-v1" defer></script>'
IMAGE_EDITOR_PATH = "scripts/06-image-editor.js"
IMAGE_EDITOR_REF = "scripts/06-image-editor.js?v=20261205-circle-cover-16x9-v1"
CSS_TAG = '<link rel="stylesheet" href="' + CSS_PATH + '?v=20261212-anonymous-chat-fullscreen-v1">'
JS_TAG = '<script src="' + JS_PATH + '?v=20261212-anonymous-chat-fullscreen-v1" defer></script>'
CORE_PATH = "scripts/01-core.js"
CORE_TAG = '<script src="scripts/01-core.js?v=159.20-theme-primary-avatars-v1" defer></script>'
ARTICLE_CORE_PATH = "scripts/02-content-admin.js"
ARTICLE_CORE_TAG = '<script src="' + ARTICLE_CORE_PATH + '?v=20261207-articles-ar-ui-v1" defer></script>'
FEATURED_ARTICLES_PATH = "scripts/featured-articles-v160.js"
FEATURED_ARTICLES_TAG = '<script src="' + FEATURED_ARTICLES_PATH + '?v=20261207-articles-ar-ui-v1" defer></script>'
LANGUAGE_QUALITY_PATH = "scripts/language-quality-v1.js"
LANGUAGE_QUALITY_TAG = '<script src="' + LANGUAGE_QUALITY_PATH + '?v=20261207-static-ui-ar-v1" defer></script>'
APP_PATH = "styles/app.css"
APP_TAG = '<link rel="stylesheet" href="styles/app.css?v=20261211-anonymous-circle-ui-v1">'
UI_PATH = "styles/ui-v14.css"
UI_TAG = '<link rel="stylesheet" href="styles/ui-v14.css?v=20261204-theme-primary-avatars-v1">'
STABILITY_PATH = "scripts/background-view-stability-v1.js"
STABILITY_TAG = '<script src="' + STABILITY_PATH + '?v=1.2-sitewide-lightweight-state-preservation" defer></script>'
RUNTIME_CORE_PATH = "scripts/runtime-core-v166.js"
RUNTIME_CORE_TAG = '<script src="' + RUNTIME_CORE_PATH + '?v=166.2-youtube-fallback-preserve" defer></script>'
DOCKER = ["sudo", "-n", "/usr/bin/docker"]
COMPOSE = DOCKER + ["compose"] + [
    part
    for filename in (
        "docker-compose.yml",
        "docker-compose.security.yml",
        "docker-compose.caddy.yml",
        "docker-compose.frontend-public.yml",
        "docker-compose.auth-public-direct.yml",
    )
    for part in ("-f", filename)
]


def need(condition, code):
    if not condition:
        raise RuntimeError(code)


def run(args, timeout=100, check=True):
    result = subprocess.run(
        args, cwd=ROOT, capture_output=True, text=True, timeout=timeout
    )
    if check and result.returncode:
        raise RuntimeError("COMMAND_FAILED_" + (result.stderr or "")[-260:])
    return result.stdout


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def frontend_mount():
    info = json.loads(run(DOCKER + ["inspect", "supabase-caddy"], timeout=30))[0]
    need(info.get("State", {}).get("Running"), "CADDY_NOT_RUNNING")
    mounts = [
        Path(item["Source"])
        for item in info.get("Mounts", [])
        if item.get("Type") == "bind" and item.get("Destination") == "/srv/neis-circle"
    ]
    need(len(mounts) == 1, "FRONTEND_MOUNT_NOT_UNIQUE")
    live = mounts[0]
    need(live.is_dir() and live.parent == RELEASES, "ACTIVE_RELEASE_NOT_IMMUTABLE")
    need((live / "index.html").is_file(), "ACTIVE_INDEX_MISSING")
    return live


def replace_or_insert(html, asset_path, new_tag, anchor_pattern, error_code):
    tag_pattern = re.compile(
        r"<(?:link|script)\b(?=[^>]*(?:href|src)=['\"]"
        + re.escape(asset_path)
        + r"(?:\?[^'\"]*)?['\"])[^>]*>(?:\s*</script>)?",
        re.I,
    )
    found = list(tag_pattern.finditer(html))
    if len(found) > 1:
        raise RuntimeError(error_code + "_DUPLICATE")
    if found:
        html = html[:found[0].start()] + new_tag + html[found[0].end():]
    else:
        anchor = re.compile(anchor_pattern, re.I)
        matches = list(anchor.finditer(html))
        need(len(matches) == 1, error_code + "_ANCHOR_MISSING_OR_AMBIGUOUS")
        match = matches[0]
        html = html[:match.end()] + "\n  " + new_tag + html[match.end():]
    need(html.count(new_tag) == 1, error_code + "_REFERENCE_INVALID")
    return html


def deploy():
    need(bool(re.fullmatch(r"[0-9a-f]{12}", SHA)), "INVALID_GITHUB_SHA")
    need(STAGE.is_dir() and RELEASES.is_dir() and OVERLAY.is_file(), "DEPLOY_PATHS_MISSING")
    staged_css = STAGE / "professional-circle-ux-v1.css"
    staged_js = STAGE / "professional-circle-ux-v1.js"
    staged_social = STAGE / "05-social.js"
    staged_hash_route = STAGE / "hash-route-open-v1.js"
    staged_video = STAGE / "video-embeds-v176.js"
    staged_editor = STAGE / "06-image-editor.js"
    staged_core = STAGE / "01-core.js"
    staged_article_core = STAGE / "02-content-admin.js"
    staged_featured_articles = STAGE / "featured-articles-v160.js"
    staged_language_quality = STAGE / "language-quality-v1.js"
    staged_app = STAGE / "app.css"
    staged_ui = STAGE / "ui-v14.css"
    staged_stability = STAGE / "background-view-stability-v1.js"
    staged_runtime_core = STAGE / "runtime-core-v166.js"
    for asset, code in ((staged_css,"STAGED_CSS_MISSING"),(staged_js,"STAGED_JS_MISSING"),(staged_social,"STAGED_SOCIAL_MISSING"),(staged_hash_route,"STAGED_HASH_ROUTE_MISSING"),(staged_video,"STAGED_VIDEO_EMBEDS_MISSING"),(staged_editor,"STAGED_IMAGE_EDITOR_MISSING"),(staged_core,"STAGED_CORE_MISSING"),(staged_article_core,"STAGED_ARTICLE_CORE_MISSING"),(staged_featured_articles,"STAGED_FEATURED_ARTICLES_MISSING"),(staged_language_quality,"STAGED_LANGUAGE_QUALITY_MISSING"),(staged_app,"STAGED_APP_CSS_MISSING"),(staged_ui,"STAGED_UI_CSS_MISSING"),(staged_stability,"STAGED_VIEW_STABILITY_MISSING"),(staged_runtime_core,"STAGED_RUNTIME_CORE_MISSING")):
        need(asset.is_file() and asset.stat().st_size > 0, code)
    need("general-circle-card" in staged_css.read_text(), "STAGED_CSS_CONTRACT_MISSING")
    need("#view .circle-card-banner" in staged_css.read_text() and "aspect-ratio:16 / 9!important" in staged_css.read_text() and "object-fit:cover" in staged_css.read_text(), "STAGED_CIRCLE_COVER_CSS_CONTRACT_MISSING")
    need("#view .luxury-profile-hero .profile-showcase-avatar" in staged_css.read_text() and "clip-path: circle(50% at 50% 50%) !important" in staged_css.read_text(), "STAGED_PROFILE_FALLBACK_AVATAR_CIRCLE_MISSING")
    need(".circle-chat-fullscreen-shell > .circle-chat-fullscreen-sidebar { display: none !important; }" in staged_css.read_text() and ".circle-chat-fullscreen-shell {" in staged_css.read_text(), "STAGED_MOBILE_CIRCLE_FULLSCREEN_LAYOUT_MISSING")
    need("#view .luxury-profile-hero .profile-showcase-main" in staged_css.read_text() and "display: contents !important;" in staged_css.read_text() and "grid-template-columns: 72px minmax(0, 1fr) !important;" in staged_css.read_text() and "grid-template-columns: repeat(6, minmax(0, 1fr)) !important;" in staged_css.read_text(), "STAGED_MOBILE_PROFILE_GRID_MISSING")
    need("protectStudyRoute" in staged_js.read_text(), "STAGED_JS_CONTRACT_MISSING")
    stability_source = staged_stability.read_text()
    need("window.__neisBackgroundViewStabilityV1=true" in stability_source and "selectionStart" in stability_source and "details" in stability_source and "const scrollSelector=" in stability_source, "STAGED_VIEW_STABILITY_CONTRACT_MISSING")
    need("profile-showcase-stats" in staged_social.read_text(), "STAGED_PROFILE_STATS_RENDERER_MISSING")
    article_core_source = staged_article_core.read_text()
    featured_articles_source = staged_featured_articles.read_text()
    language_quality_source = staged_language_quality.read_text()
    need("const uiText=" in article_core_source and "مجلة الطلاب" in article_core_source and "أفكار معمّقة" in article_core_source, "STAGED_ARTICLES_ARABIC_RENDERER_MISSING")
    need("كل المقالات" in featured_articles_source and "أفضل المقالات" in featured_articles_source, "STAGED_FEATURED_ARTICLES_ARABIC_MISSING")
    need("const STATIC_AR=" in language_quality_source and "function staticTranslation(" in language_quality_source and "ابحث في المقالات" in language_quality_source, "STAGED_STATIC_ARABIC_UI_FALLBACK_MISSING")
    social_source = staged_social.read_text()
    video_source = staged_video.read_text()
    need("function videoEmbedMarkup(post){" in social_source and "parsed.embedUrl" in social_source and 'loading="lazy"' in social_source and "data-neis-youtube-src" in social_source and "videoEmbeds.shouldDeferYoutube()" in social_source and "data-neis-youtube-load" not in social_source and "post-youtube-lazy" not in social_source, "STAGED_DESKTOP_PROXIMITY_YOUTUBE_IFRAME_MISSING")
    need("NEIS_YOUTUBE_IFRAME_STAYS_MOUNTED_OFFSCREEN_V1" in staged_social.read_text(), "STAGED_YOUTUBE_PLAYER_STABILITY_MISSING")
    need("function syncPostTextContent(node,post){" in staged_social.read_text() and "syncPostTextContent(node,post)" in staged_social.read_text(), "STAGED_FEED_EDITED_CARD_SYNC_MISSING")
    need("NEIS_HOME_FALLBACK_PRESERVES_EMBEDDED_MEDIA_V1" in staged_runtime_core.read_text(), "STAGED_YOUTUBE_FALLBACK_PROTECTION_MISSING")
    need("version:'176.4'" in video_source and "www.youtube.com/embed/" in video_source and "rootMargin:'520px 0px'" in video_source and "IntersectionObserver" in video_source and "MutationObserver" in video_source and "onPlayerClick" not in video_source, "STAGED_VIDEO_EMBED_PARSER_MISSING")

    need("post-youtube-lazy" in staged_css.read_text() and "Mobile profile counters: preserve the desktop inline text style" in staged_css.read_text(), "STAGED_MOBILE_INLINE_PROFILE_STATS_MISSING")
    editor_source = staged_editor.read_text()
    need("circleBanner:{preview:'circleBannerPreview',aspect:16/9,locked:true,outputFormat:'webp'}" in editor_source, "STAGED_CIRCLE_EDITOR_RATIO_CONTRACT_MISSING")
    need("image_decode_timeout" in editor_source and "encodeTimer" in editor_source and "if(circleBanner)dispatchCropEvent()" in editor_source, "STAGED_CIRCLE_EDITOR_LIFECYCLE_CONTRACT_MISSING")

    run(COMPOSE + ["config", "--quiet"], timeout=60)
    old = frontend_mount()
    overlay_original = OVERLAY.read_text()
    need(overlay_original.count(str(old)) == 1, "FRONTEND_OVERLAY_MISMATCH")
    need(not DEST.exists() and not Path(str(DEST) + ".building").exists(), "RELEASE_ALREADY_EXISTS")

    original_index = (old / "index.html").read_text()
    unrelated_discover_tag = '<link rel="stylesheet" href="styles/minimal-dark-discover-contrast-v1.css?v=1">'
    need(original_index.count(unrelated_discover_tag) <= 1, "UNRELATED_DISCOVER_TAG_DUPLICATED")
    original_index = original_index.replace(unrelated_discover_tag, "")
    need(IMAGE_EDITOR_REF in original_index, "CIRCLE_EDITOR_REFERENCE_MISSING_FROM_ACTIVE_INDEX")
    css_anchor = (
        r"<link\b(?=[^>]*href=['\"]styles/neis-circle-voice-recorder-20261201-v4"
        r"\.css(?:\?[^'\"]*)?['\"])[^>]*>"
    )
    js_anchor = (
        r"<script\b(?=[^>]*src=['\"]scripts/language-quality-v1\.js"
        r"(?:\?[^'\"]*)?['\"])[^>]*>\s*</script>"
    )
    updated_index = replace_or_insert(
        original_index, CSS_PATH, CSS_TAG, css_anchor, "PROFESSIONAL_CSS"
    )
    updated_index = replace_or_insert(
        updated_index, JS_PATH, JS_TAG, js_anchor, "PROFESSIONAL_JS"
    )
    updated_index = replace_or_insert(
        updated_index, VIDEO_PATH, VIDEO_TAG,
        r"<script\b(?=[^>]*src=['\"]scripts/social/messages-state-v177\.js(?:\?[^'\"]*)?['\"])[^>]*>\s*</script>",
        "VIDEO_SCRIPT",
    )
    updated_index = replace_or_insert(
        updated_index, SOCIAL_PATH, SOCIAL_TAG,
        r"<script\b(?=[^>]*src=['\"]scripts/social/messages-state-v177\.js(?:\?[^'\"]*)?['\"])[^>]*>\s*</script>",
        "SOCIAL_SCRIPT",
    )
    updated_index = replace_or_insert(
        updated_index, HASH_ROUTE_PATH, HASH_ROUTE_TAG,
        r"<script\b(?=[^>]*src=['\"]scripts/hash-route-open-v1\.js(?:\?[^'\"]*)?['\"])[^>]*>\s*</script>",
        "HASH_ROUTE_SCRIPT",
    )
    updated_index = replace_or_insert(
        updated_index, CORE_PATH, CORE_TAG,
        r"<script\b(?=[^>]*src=['\"]scripts/02-content-admin\.js(?:\?[^'\"]*)?['\"])[^>]*>\s*</script>",
        "CORE_SCRIPT",
    )
    updated_index = replace_or_insert(
        updated_index, ARTICLE_CORE_PATH, ARTICLE_CORE_TAG,
        r"""<script\b(?=[^>]*src=['"]scripts/03-auth-i18n\.js(?:\?[^'"]*)?['"])[^>]*>\s*</script>""",
        "ARTICLE_CORE_SCRIPT",
    )
    updated_index = replace_or_insert(
        updated_index, FEATURED_ARTICLES_PATH, FEATURED_ARTICLES_TAG,
        r"""<script\b(?=[^>]*src=['"]scripts/articles-v27\.js(?:\?[^'"]*)?['"])[^>]*>\s*</script>""",
        "FEATURED_ARTICLES_SCRIPT",
    )
    updated_index = replace_or_insert(
        updated_index, LANGUAGE_QUALITY_PATH, LANGUAGE_QUALITY_TAG,
        r"""<script\b(?=[^>]*src=['"]scripts/admin-members-directory-v1\.js(?:\?[^'"]*)?['"])[^>]*>\s*</script>""",
        "LANGUAGE_QUALITY_SCRIPT",
    )
    updated_index = replace_or_insert(
        updated_index, APP_PATH, APP_TAG,
        r"<link\b(?=[^>]*href=['\"]styles/magnus-neis-v1\.css(?:\?[^'\"]*)?['\"])[^>]*>",
        "APP_STYLESHEET",
    )
    updated_index = replace_or_insert(
        updated_index, UI_PATH, UI_TAG,
        r"<link\b(?=[^>]*href=['\"]styles/ui-v13\.css(?:\?[^'\"]*)?['\"])[^>]*>",
        "UI_STYLESHEET",
    )

    updated_index = replace_or_insert(
        updated_index, STABILITY_PATH, STABILITY_TAG,
        r"""<script\b(?=[^>]*src=['"]scripts/admin-control-room-v1\.js(?:\?[^'"]*)?['"])[^>]*>\s*</script>""",
        "VIEW_STABILITY_SCRIPT",
    )

    updated_index = replace_or_insert(
        updated_index, RUNTIME_CORE_PATH, RUNTIME_CORE_TAG,
        r"""<script\b(?=[^>]*src=['"]scripts/secondary-data-v173\.js(?:\?[^'"]*)?['"])[^>]*>\s*</script>""",
        "RUNTIME_CORE_SCRIPT",
    )

    temporary = Path(str(DEST) + ".building")
    shutil.copytree(old, temporary)
    shutil.copy2(staged_css, temporary / CSS_PATH)
    shutil.copy2(staged_js, temporary / JS_PATH)
    shutil.copy2(staged_social, temporary / SOCIAL_PATH)
    shutil.copy2(staged_hash_route, temporary / HASH_ROUTE_PATH)
    shutil.copy2(staged_video, temporary / VIDEO_PATH)
    shutil.copy2(staged_editor, temporary / IMAGE_EDITOR_PATH)
    shutil.copy2(staged_core, temporary / CORE_PATH)
    shutil.copy2(staged_article_core, temporary / ARTICLE_CORE_PATH)
    shutil.copy2(staged_featured_articles, temporary / FEATURED_ARTICLES_PATH)
    shutil.copy2(staged_language_quality, temporary / LANGUAGE_QUALITY_PATH)
    shutil.copy2(staged_app, temporary / APP_PATH)
    shutil.copy2(staged_ui, temporary / UI_PATH)
    shutil.copy2(staged_stability, temporary / STABILITY_PATH)
    shutil.copy2(staged_runtime_core, temporary / RUNTIME_CORE_PATH)
    (temporary / "index.html").write_text(updated_index)
    need((temporary / CSS_PATH).is_file() and (temporary / JS_PATH).is_file() and (temporary / SOCIAL_PATH).is_file() and (temporary / HASH_ROUTE_PATH).is_file() and (temporary / VIDEO_PATH).is_file() and (temporary / IMAGE_EDITOR_PATH).is_file() and (temporary / ARTICLE_CORE_PATH).is_file() and (temporary / FEATURED_ARTICLES_PATH).is_file() and (temporary / LANGUAGE_QUALITY_PATH).is_file() and (temporary / STABILITY_PATH).is_file() and (temporary / RUNTIME_CORE_PATH).is_file(),
         "RELEASE_ASSETS_MISSING")
    need((temporary / "index.html").read_text().count(CSS_TAG) == 1,
         "RELEASE_CSS_REFERENCE_INVALID")
    need((temporary / "index.html").read_text().count(JS_TAG) == 1,
         "RELEASE_JS_REFERENCE_INVALID")
    need((temporary / "index.html").read_text().count(SOCIAL_TAG) == 1,
         "RELEASE_SOCIAL_REFERENCE_INVALID")
    need((temporary / "index.html").read_text().count(VIDEO_TAG) == 1,
         "RELEASE_VIDEO_REFERENCE_INVALID")
    for tag, code in ((CORE_TAG,"RELEASE_CORE_REFERENCE_INVALID"),(ARTICLE_CORE_TAG,"RELEASE_ARTICLE_CORE_REFERENCE_INVALID"),(FEATURED_ARTICLES_TAG,"RELEASE_FEATURED_ARTICLES_REFERENCE_INVALID"),(LANGUAGE_QUALITY_TAG,"RELEASE_LANGUAGE_QUALITY_REFERENCE_INVALID"),(APP_TAG,"RELEASE_APP_REFERENCE_INVALID"),(UI_TAG,"RELEASE_UI_REFERENCE_INVALID"),(STABILITY_TAG,"RELEASE_VIEW_STABILITY_REFERENCE_INVALID"),(RUNTIME_CORE_TAG,"RELEASE_RUNTIME_CORE_REFERENCE_INVALID")):
        need((temporary / "index.html").read_text().count(tag) == 1, code)

    # Confirm every pre-existing asset remains byte-identical, apart from index.html.
    for old_file in old.rglob("*"):
        if not old_file.is_file():
            continue
        relative = old_file.relative_to(old)
        if str(relative) in ("index.html", CSS_PATH, JS_PATH, SOCIAL_PATH, HASH_ROUTE_PATH, VIDEO_PATH, IMAGE_EDITOR_PATH, CORE_PATH, ARTICLE_CORE_PATH, FEATURED_ARTICLES_PATH, LANGUAGE_QUALITY_PATH, APP_PATH, UI_PATH, STABILITY_PATH, RUNTIME_CORE_PATH):
            continue
        new_file = temporary / relative
        need(new_file.is_file() and digest(old_file) == digest(new_file),
             "UNRELATED_ASSET_CHANGED_" + str(relative))

    temporary.rename(DEST)
    rollback_overlay = overlay_original
    switched = False
    try:
        OVERLAY.write_text(overlay_original.replace(str(old), str(DEST), 1))
        switched = True
        run(COMPOSE + ["config", "--quiet"], timeout=60)
        run(COMPOSE + ["up", "-d", "--no-deps", "caddy"], timeout=150)
        active = frontend_mount()
        need(active == DEST, "NEW_RELEASE_NOT_ACTIVE")
        container_id = run(COMPOSE + ["ps", "-q", "caddy"], timeout=30).strip()
        need(bool(container_id), "CADDY_CONTAINER_ID_MISSING")

        live_index = run(
            DOCKER + ["exec", container_id, "cat", "/srv/neis-circle/index.html"],
            timeout=30,
        )
        need(all(tag in live_index for tag in (CSS_TAG,JS_TAG,SOCIAL_TAG,HASH_ROUTE_TAG,VIDEO_TAG,CORE_TAG,ARTICLE_CORE_TAG,FEATURED_ARTICLES_TAG,LANGUAGE_QUALITY_TAG,APP_TAG,UI_TAG,STABILITY_TAG,RUNTIME_CORE_TAG)) and IMAGE_EDITOR_REF in live_index, "LIVE_ASSET_REFERENCES_MISSING")

        live_css_hash = run(
            DOCKER + ["exec", container_id, "sha256sum", "/srv/neis-circle/" + CSS_PATH],
            timeout=30,
        ).split()[0]
        live_js_hash = run(
            DOCKER + ["exec", container_id, "sha256sum", "/srv/neis-circle/" + JS_PATH],
            timeout=30,
        ).split()[0]
        live_editor_hash = run(
            DOCKER + ["exec", container_id, "sha256sum", "/srv/neis-circle/" + IMAGE_EDITOR_PATH],
            timeout=30,
        ).split()[0]
        need(live_css_hash == digest(staged_css), "LIVE_CSS_HASH_MISMATCH")
        need(live_js_hash == digest(staged_js), "LIVE_JS_HASH_MISMATCH")
        live_social_hash = run(DOCKER + ["exec", container_id, "sha256sum", "/srv/neis-circle/" + SOCIAL_PATH], timeout=30).split()[0]
        need(live_social_hash == digest(staged_social), "LIVE_SOCIAL_HASH_MISMATCH")
        live_hash_route_hash = run(DOCKER + ["exec", container_id, "sha256sum", "/srv/neis-circle/" + HASH_ROUTE_PATH], timeout=30).split()[0]
        need(live_hash_route_hash == digest(staged_hash_route), "LIVE_HASH_ROUTE_HASH_MISMATCH")
        live_video_hash = run(DOCKER + ["exec", container_id, "sha256sum", "/srv/neis-circle/" + VIDEO_PATH], timeout=30).split()[0]
        need(live_video_hash == digest(staged_video), "LIVE_VIDEO_EMBEDS_HASH_MISMATCH")
        need(live_editor_hash == digest(staged_editor), "LIVE_IMAGE_EDITOR_HASH_MISMATCH")
        for rel, staged in ((CORE_PATH,staged_core),(ARTICLE_CORE_PATH,staged_article_core),(FEATURED_ARTICLES_PATH,staged_featured_articles),(LANGUAGE_QUALITY_PATH,staged_language_quality),(APP_PATH,staged_app),(UI_PATH,staged_ui)):
            live_hash = run(DOCKER + ["exec", container_id, "sha256sum", "/srv/neis-circle/" + rel],timeout=30).split()[0]
            need(live_hash == digest(staged), "LIVE_ASSET_HASH_MISMATCH_" + rel)
        live_stability_hash = run(DOCKER + ["exec", container_id, "sha256sum", "/srv/neis-circle/" + STABILITY_PATH], timeout=30).split()[0]
        need(live_stability_hash == digest(staged_stability), "LIVE_VIEW_STABILITY_HASH_MISMATCH")
        live_runtime_core_hash = run(DOCKER + ["exec", container_id, "sha256sum", "/srv/neis-circle/" + RUNTIME_CORE_PATH], timeout=30).split()[0]
        need(live_runtime_core_hash == digest(staged_runtime_core), "LIVE_RUNTIME_CORE_HASH_MISMATCH")

        caddyfile = run(
            DOCKER + ["exec", container_id, "cat", "/etc/caddy/Caddyfile"],
            timeout=30,
        )
        need("reverse_proxy rest:3000" in caddyfile and "reverse_proxy auth:9999" in caddyfile,
             "CADDY_AUTH_OR_REST_PROXY_CHANGED")
    except Exception:
        if switched:
            OVERLAY.write_text(rollback_overlay)
            run(COMPOSE + ["up", "-d", "--no-deps", "caddy"], timeout=150, check=False)
            print("PROFESSIONAL_CIRCLE_UX=ROLLED_BACK")
        raise

    print("PROFESSIONAL_CIRCLE_UX=DEPLOYED_AND_VERIFIED")
    print("PROFESSIONAL_CIRCLE_UX_RELEASE=" + str(DEST))
    print("DATABASE_AUTH_EDGE_FUNCTIONS_OTHER_SERVICES=UNCHANGED")


def main():
    LOCK.parent.mkdir(parents=True, exist_ok=True)
    with LOCK.open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        deploy()


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("PROFESSIONAL_CIRCLE_UX_DEPLOY=FAILED_" + str(error)[:220], file=sys.stderr)
        sys.exit(1)
