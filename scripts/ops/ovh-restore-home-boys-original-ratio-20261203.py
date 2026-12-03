#!/usr/bin/env python3
"""Restore only the homepage boys' original social-preview image and 1491x1055 ratio.

The previous release contains the exact social metadata removed by the 2026-12-03
root-preview task. Reuse only those metadata lines; preserve the current app HTML
and every other deployed file.
"""
from pathlib import Path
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
STAGE = Path("/home/ubuntu/neis-backups/home-boys-original-ratio-20261203")
REMOVAL_BACKUP = Path(
    "/home/ubuntu/neis-backups/main-image-aspect-20261130/"
    "previous-release-49ee74eb6f77.txt"
)
IMAGE_NAME = "home-boys-original.jpg"
IMAGE_URL = (
    "https://neiscircle.site/assets/share-link/"
    "home-boys-original.jpg?v=20261119-authentic-proportions"
)
DOCKER = ["sudo", "-n", "/usr/bin/docker"]
COMPOSE = DOCKER + ["compose"] + [
    part for name in (
        "docker-compose.yml",
        "docker-compose.security.yml",
        "docker-compose.caddy.yml",
        "docker-compose.frontend-public.yml",
        "docker-compose.auth-public-direct.yml",
    ) for part in ("-f", name)
]


def ensure(condition, message):
    if not condition:
        raise RuntimeError(message)


def command(args, timeout=100):
    result = subprocess.run(
        args, cwd=ROOT, capture_output=True, text=True, timeout=timeout
    )
    if result.returncode:
        raise RuntimeError("COMMAND_FAILED_" + (result.stderr or "")[-300:])
    return result.stdout


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def check_jpeg(path):
    data = path.read_bytes()
    ensure(
        len(data) > 30000 and data[:3] == b"\xff\xd8\xff",
        "MISSING_OR_INVALID_JPEG_" + path.name,
    )
    ensure(len(data) < 2_000_000, "IMAGE_SIZE_UNEXPECTED_" + path.name)


def is_social_meta_line(line):
    lower = line.lower()
    return 'property="og:' in lower or 'name="twitter:' in lower


def without_social_meta(content):
    return "".join(
        line for line in content.splitlines(keepends=True)
        if not is_social_meta_line(line)
    )


def restore_previous_social_meta(current_html, previous_html):
    tags = [
        line for line in previous_html.splitlines(keepends=True)
        if is_social_meta_line(line)
    ]
    block = "".join(tags)
    for marker in (
        'property="og:title"',
        'property="og:description"',
        'property="og:url"',
        'property="og:image"',
        'property="og:image:width"',
        'property="og:image:height"',
        'name="twitter:card"',
        'name="twitter:image"',
    ):
        ensure(marker in block, "PREVIOUS_SOCIAL_META_MISSING_" + marker)
    ensure("home-boys-original.jpg" in block, "PREVIOUS_BOYS_IMAGE_NOT_FOUND")
    ensure("1491" in block and "1055" in block, "PREVIOUS_IMAGE_DIMENSIONS_MISSING")
    ensure(not any(is_social_meta_line(line) for line in current_html.splitlines()),
           "ROOT_SOCIAL_META_NOT_REMOVED_AS_EXPECTED")
    head_end = re.search(r"</head\s*>", current_html, re.I)
    ensure(head_end is not None, "ROOT_HEAD_END_MISSING")
    return current_html[:head_end.start()] + block + current_html[head_end.start():]


def update_meta(content, key, value, kind="property", required=True):
    pattern = re.compile(
        r'(<meta\s+' + kind + r'="' + re.escape(key) + r'"\s+content=")[^"]*(")',
        re.I,
    )
    updated, count = pattern.subn(
        lambda match: match.group(1) + value + match.group(2),
        content,
        count=1,
    )
    ensure(count == 1 if required else count <= 1, "EXPECTED_META_MISSING_" + key)
    return updated


def set_original_image_metadata(content):
    result = content
    for key, value in (
        ("og:image", IMAGE_URL),
        ("og:image:secure_url", IMAGE_URL),
        ("og:image:type", "image/jpeg"),
        ("og:image:width", "1491"),
        ("og:image:height", "1055"),
        ("og:image:alt", "NEIS Circle — three student friends, original undistorted illustration"),
    ):
        result = update_meta(result, key, value)
    result = update_meta(result, "twitter:image", IMAGE_URL, kind="name")
    ensure(IMAGE_URL in result, "ORIGINAL_BOYS_IMAGE_URL_MISSING")
    ensure('content="1491"' in result and 'content="1055"' in result,
           "ORIGINAL_IMAGE_DIMENSIONS_MISSING")
    return result


def main():
    revision = os.environ.get("GITHUB_SHA", "")[:12]
    ensure(bool(re.fullmatch(r"[0-9a-f]{12}", revision)), "INVALID_RELEASE_SHA")
    ensure(OVERLAY.is_file() and RELEASES.is_dir(), "FRONTEND_PATHS_MISSING")
    ensure(STAGE.is_dir(), "IMAGE_STAGE_MISSING")
    staged_image = STAGE / IMAGE_NAME
    check_jpeg(staged_image)

    ensure(REMOVAL_BACKUP.is_file(), "PREVIOUS_ROOT_RELEASE_POINTER_MISSING")
    previous_release = Path(REMOVAL_BACKUP.read_text().strip())
    ensure(
        previous_release.parent == RELEASES and previous_release.is_dir(),
        "PREVIOUS_ROOT_RELEASE_NOT_AVAILABLE",
    )
    previous_index_path = previous_release / "index.html"
    previous_image_path = previous_release / "assets/share-link" / IMAGE_NAME
    ensure(previous_index_path.is_file() and previous_image_path.is_file(),
           "PREVIOUS_ROOT_ASSETS_MISSING")
    ensure(digest(staged_image) == digest(previous_image_path),
           "STAGED_IMAGE_DIFFERS_FROM_APPROVED_ORIGINAL")

    command(COMPOSE + ["config", "--quiet"], timeout=60)
    info = json.loads(command(DOCKER + ["inspect", "supabase-caddy"], timeout=30))[0]
    roots = [
        Path(mount["Source"]) for mount in info.get("Mounts", [])
        if mount.get("Destination") == "/srv/neis-circle"
        and mount.get("Type") == "bind"
    ]
    ensure(len(roots) == 1, "LIVE_FRONTEND_MOUNT_AMBIGUOUS")
    existing = roots[0]
    original_overlay = OVERLAY.read_text()
    ensure(
        existing.parent == RELEASES and existing.is_dir()
        and original_overlay.count(str(existing)) == 1,
        "LIVE_RELEASE_UNKNOWN",
    )

    old_index = (existing / "index.html").read_text()
    for marker in (
        "scripts/hash-route-open-v1.js",
        "scripts/03-auth-i18n.js",
        "scripts/user-activity-v1.js",
        "original-tab-20261119",
    ):
        ensure(marker in old_index, "CURRENT_APP_MARKER_MISSING_" + marker)
    ensure(not any(is_social_meta_line(line) for line in old_index.splitlines()),
           "CURRENT_ROOT_SOCIAL_META_UNEXPECTEDLY_PRESENT")

    # The original boys' JPEG is already part of the approved current release.
    current_image = existing / "assets/share-link" / IMAGE_NAME
    ensure(current_image.is_file() and digest(current_image) == digest(staged_image),
           "CURRENT_BOYS_IMAGE_NOT_THE_APPROVED_ORIGINAL")

    configs = [
        Path(mount["Source"]) for mount in info.get("Mounts", [])
        if mount.get("Destination") == "/etc/caddy/Caddyfile"
        and mount.get("Type") == "bind"
    ]
    ensure(len(configs) == 1 and configs[0].is_file(), "ACTIVE_CADDY_CONFIG_NOT_FOUND")
    caddy_source = configs[0].read_text()

    previous_index = previous_index_path.read_text()
    restored = restore_previous_social_meta(old_index, previous_index)
    updated_index = set_original_image_metadata(restored)
    ensure(
        without_social_meta(updated_index) == without_social_meta(old_index),
        "NON_SOCIAL_HOMEPAGE_CONTENT_WOULD_CHANGE",
    )

    file_count = sum(path.is_file() for path in existing.rglob("*"))
    ensure(file_count > 120, "SOURCE_RELEASE_INCOMPLETE")
    destination = RELEASES / ("home-boys-original-ratio-" + revision)
    temporary = Path(str(destination) + ".building")
    ensure(not destination.exists() and not temporary.exists(), "RELEASE_ALREADY_EXISTS")
    shutil.copytree(existing, temporary)
    (temporary / "index.html").write_text(updated_index)

    for file in existing.rglob("*"):
        if not file.is_file():
            continue
        relative = file.relative_to(existing)
        if str(relative) == "index.html":
            continue
        ensure(
            digest(file) == digest(temporary / relative),
            "UNRELATED_FILE_CHANGED_" + str(relative),
        )
    ensure(sum(path.is_file() for path in temporary.rglob("*")) == file_count,
           "RELEASE_FILE_COUNT_CHANGED")
    ensure(
        digest(temporary / "assets/share-link" / IMAGE_NAME) == digest(staged_image),
        "RELEASE_BOYS_IMAGE_HASH_MISMATCH",
    )
    temporary.rename(destination)

    backup = STAGE / ("previous-release-" + revision + ".txt")
    backup.write_text(str(existing))
    backup.chmod(0o600)
    switched = False
    try:
        OVERLAY.write_text(original_overlay.replace(str(existing), str(destination), 1))
        switched = True
        command(COMPOSE + ["config", "--quiet"], timeout=55)
        command(COMPOSE + ["up", "-d", "--no-deps", "caddy"], timeout=175)
        container_id = command(COMPOSE + ["ps", "-q", "caddy"], timeout=25).strip()
        ensure(bool(container_id), "CADDY_CONTAINER_DOWN")
        live_index = command(
            DOCKER + ["exec", container_id, "cat", "/srv/neis-circle/index.html"],
            timeout=28,
        )
        ensure(IMAGE_URL in live_index, "ORIGINAL_BOYS_IMAGE_NOT_LIVE")
        ensure('content="1491"' in live_index and 'content="1055"' in live_index,
               "LIVE_ORIGINAL_DIMENSIONS_MISSING")
        live_hash = command(
            DOCKER + ["exec", container_id, "sha256sum",
                      "/srv/neis-circle/assets/share-link/" + IMAGE_NAME],
            timeout=25,
        ).split()[0]
        ensure(live_hash == digest(staged_image), "LIVE_BOYS_IMAGE_HASH_MISMATCH")
        live_caddy = command(
            DOCKER + ["exec", container_id, "cat", "/etc/caddy/Caddyfile"],
            timeout=25,
        )
        ensure(live_caddy == caddy_source, "CADDY_CONFIG_CHANGED")
    except Exception:
        if switched:
            OVERLAY.write_text(original_overlay)
            try:
                command(COMPOSE + ["up", "-d", "--no-deps", "caddy"], timeout=175)
            except Exception:
                print("HOME_BOYS_ROLLBACK=UNVERIFIED")
            else:
                print("HOME_BOYS_ROLLBACK=COMPLETE")
        raise

    print("HOME_BOYS_ORIGINAL_IMAGE=RESTORED")
    print("HOME_BOYS_DIMENSIONS=1491x1055")
    print("ONLY_ROOT_SOCIAL_IMAGE_METADATA=UPDATED")
    print("CURRENT_HOMEPAGE_CONTENT=UNCHANGED")
    print("CIRCLES_AND_OTHER_IMAGES=UNCHANGED")
    print("CADDY_CONFIG_AND_STUDENT_DATA=UNCHANGED")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("HOME_BOYS_RESTORE=FAILED_" + str(error)[:240], file=sys.stderr)
        sys.exit(1)
