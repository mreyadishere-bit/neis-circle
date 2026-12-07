#!/usr/bin/env python3
"""Safely retain recent immutable frontend releases without touching live mounts or user data."""
from __future__ import annotations
import argparse
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time

RELEASE_ROOT = Path("/home/ubuntu/neis-frontend/releases")
COMPOSE_ROOT = Path("/home/ubuntu/neis-supabase")
LOCK_PATH = Path("/run/lock/neis-frontend-release-retention.lock")
BUILDING_GRACE_SECONDS = 48 * 60 * 60
RELEASE_PATH_RE = re.compile(r"/home/ubuntu/neis-frontend/releases/[^\s'\"<>]+")


def docker_command() -> list[str]:
    if os.geteuid() == 0:
        return ["/usr/bin/docker"]
    return ["sudo", "-n", "/usr/bin/docker"]


def protected_releases(root: Path) -> set[Path]:
    protected: set[Path] = set()
    base = docker_command()
    ids_result = subprocess.run(base + ["ps", "-aq"], capture_output=True, text=True, timeout=20)
    if ids_result.returncode != 0:
        raise RuntimeError("DOCKER_CONTAINER_LIST_FAILED")
    ids = ids_result.stdout.split()
    if ids:
        inspected = subprocess.run(base + ["inspect", *ids], capture_output=True, text=True, timeout=30)
        if inspected.returncode != 0:
            raise RuntimeError("DOCKER_MOUNT_INSPECTION_FAILED")
        containers = json.loads(inspected.stdout)
        for container in containers:
            for mount in container.get("Mounts", []):
                source = mount.get("Source")
                if not source:
                    continue
                candidate = Path(source)
                try:
                    resolved = candidate.resolve(strict=False)
                    if resolved == root or resolved.parent == root or root in resolved.parents:
                        protected.add(resolved)
                except (OSError, RuntimeError):
                    raise RuntimeError("DOCKER_MOUNT_PATH_RESOLUTION_FAILED")

    if COMPOSE_ROOT.is_dir():
        for pattern in ("docker-compose*.yml", "docker-compose*.yaml"):
            for compose_file in COMPOSE_ROOT.glob(pattern):
                try:
                    text = compose_file.read_text(encoding="utf-8", errors="replace")
                except OSError:
                    raise RuntimeError("COMPOSE_REFERENCE_SCAN_FAILED")
                for value in RELEASE_PATH_RE.findall(text):
                    path = Path(value.rstrip(","))
                    try:
                        resolved = path.resolve(strict=False)
                        if resolved == root or resolved.parent == root or root in resolved.parents:
                            protected.add(resolved)
                    except (OSError, RuntimeError):
                        raise RuntimeError("COMPOSE_REFERENCE_PATH_FAILED")
    return protected


def directory_size(path: Path) -> int:
    total = 0
    for current, dirs, files in os.walk(path, followlinks=False):
        current_path = Path(current)
        dirs[:] = [d for d in dirs if not (current_path / d).is_symlink()]
        for filename in files:
            item = current_path / filename
            try:
                if not item.is_symlink():
                    total += item.stat(follow_symlinks=False).st_size
            except FileNotFoundError:
                continue
    return total


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--keep", type=int, default=60)
    parser.add_argument("--dry-run", action="store_true", help="show candidates without deleting; this is the default")
    parser.add_argument("--apply", action="store_true", help="delete only after all safety checks pass")
    args = parser.parse_args()
    if args.keep < 20 or args.keep > 500:
        raise RuntimeError("KEEP_COUNT_OUT_OF_SAFE_RANGE")
    if os.geteuid() != 0:
        raise RuntimeError("MUST_RUN_AS_ROOT")
    if not RELEASE_ROOT.is_dir() or RELEASE_ROOT.is_symlink():
        raise RuntimeError("RELEASE_ROOT_NOT_SAFE")
    root = RELEASE_ROOT.resolve(strict=True)
    if root != Path("/home/ubuntu/neis-frontend/releases"):
        raise RuntimeError("RELEASE_ROOT_PATH_MISMATCH")

    LOCK_PATH.parent.mkdir(parents=True, exist_ok=True)
    with LOCK_PATH.open("w") as lock:
        try:
            fcntl.flock(lock.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print("RELEASE_RETENTION=SKIPPED_LOCKED")
            return 0

        entries = []
        now = time.time()
        for entry in os.scandir(root):
            if not entry.is_dir(follow_symlinks=False):
                continue
            path = Path(entry.path)
            try:
                stat = entry.stat(follow_symlinks=False)
            except FileNotFoundError:
                continue
            entries.append((path, stat.st_mtime, stat.st_size))

        regular = sorted(
            (item for item in entries if not item[0].name.endswith(".building")),
            key=lambda item: item[1],
            reverse=True,
        )
        newest = {item[0] for item in regular[:args.keep]}
        protected = protected_releases(root)
        candidates = []
        recent_building = 0

        for path, modified, _ in entries:
            resolved = path.resolve(strict=True)
            if resolved.parent != root:
                raise RuntimeError("CANDIDATE_ESCAPES_RELEASE_ROOT")
            if resolved in protected:
                continue
            if path.name.endswith(".building"):
                if now - modified < BUILDING_GRACE_SECONDS:
                    recent_building += 1
                    continue
                candidates.append(path)
                continue
            if path not in newest:
                candidates.append(path)

        candidates.sort(key=lambda item: item.name)
        sizes = {path: directory_size(path) for path in candidates}
        reclaimable = sum(sizes.values())
        print("RELEASE_ROOT=" + str(root))
        print("RELEASE_DIRECTORY_COUNT=" + str(len(entries)))
        print("ACTIVE_OR_REFERENCED_RELEASES_PROTECTED=" + str(len(protected)))
        print("NEWEST_RELEASES_RETAINED=" + str(len(newest)))
        print("RECENT_BUILDING_DIRECTORIES_PROTECTED=" + str(recent_building))
        print("DELETE_CANDIDATE_COUNT=" + str(len(candidates)))
        print("RECLAIMABLE_BYTES=" + str(reclaimable))
        print("RECLAIMABLE_GIB=" + format(reclaimable / 1073741824, ".2f"))
        for path in candidates[:15]:
            print("DELETE_CANDIDATE=" + path.name + "|" + str(sizes[path]))

        if not args.apply:
            print("RELEASE_RETENTION=DRY_RUN_ONLY")
            return 0

        # Refresh live references immediately before deletion.
        protected_now = protected_releases(root)
        removed = 0
        removed_bytes = 0
        for path in candidates:
            if not path.exists() or path.is_symlink():
                continue
            resolved = path.resolve(strict=True)
            if resolved.parent != root or resolved in protected_now:
                continue
            shutil.rmtree(resolved)
            removed += 1
            removed_bytes += sizes[path]
        print("RELEASE_DIRECTORIES_REMOVED=" + str(removed))
        print("RELEASE_BYTES_RECLAIMED=" + str(removed_bytes))
        print("RELEASE_RETENTION=APPLIED")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print("RELEASE_RETENTION=FAILED_" + str(exc), file=sys.stderr)
        raise SystemExit(1)
