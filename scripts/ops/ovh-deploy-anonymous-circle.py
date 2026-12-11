#!/usr/bin/env python3
"""Release Anonymous Circle safely to the self-hosted OVH stack.

The database is the existing supabase-db Docker service on the OVH VPS.
This script never connects to Supabase Cloud and never restarts the DB,
Auth, Realtime, Storage, Edge or Caddy dependencies. Only Caddy is reloaded
after an immutable frontend release has been prepared and verified.
"""
# The Dec 11 membership/notification migration is part of the watched OVH push path.
import fcntl
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys

ROOT = pathlib.Path("/home/ubuntu/neis-supabase")
RUN_ID = re.sub(r"[^0-9A-Za-z_-]", "", os.environ.get("GITHUB_RUN_ID", "manual"))
ATTEMPT = re.sub(r"[^0-9A-Za-z_-]", "", os.environ.get("GITHUB_RUN_ATTEMPT", "1"))
REVISION = re.sub(r"[^0-9a-f]", "", os.environ.get("GITHUB_SHA", "manual"))[:12] or "manual"
STAGE = pathlib.Path("/home/ubuntu/neis-backups") / f"anonymous-circle-{RUN_ID}-{ATTEMPT}"
RELEASES = pathlib.Path("/home/ubuntu/neis-frontend/releases")
DEST = RELEASES / f"anonymous-circle-{REVISION}-{RUN_ID}-{ATTEMPT}"
TEMP_RELEASE = pathlib.Path(str(DEST) + ".building")
OVERLAY = ROOT / "docker-compose.frontend-public.yml"
OVERLAY_BACKUP = STAGE / "docker-compose.frontend-public.before-anonymous-circle.yml"
DB_BACKUP = STAGE / "postgres-before-anonymous-circle.dump"
LOCK_PATH = pathlib.Path("/home/ubuntu/neis-backups/locks/frontend-release.lock")
DOCKER = ["sudo", "-n", "/usr/bin/docker"]
COMPOSE = DOCKER + ["compose"] + [
    item for filename in (
        "docker-compose.yml",
        "docker-compose.security.yml",
        "docker-compose.caddy.yml",
        "docker-compose.frontend-public.yml",
        "docker-compose.auth-public-direct.yml",
    ) for item in ("-f", filename)
]
# Release only Anonymous/Circle-owned assets; do not re-add the removed Discover-only stylesheet.
ASSETS = {
    "scripts/05-social.js": "scripts/05-social.js",
    "scripts/anonymous-circle-members-search-v1.js": "scripts/anonymous-circle-members-search-v1.js",
    "scripts/anonymous-circle-membership-v1.js": "scripts/anonymous-circle-membership-v1.js",
    "scripts/anonymous-circle-info-v1.js": "scripts/anonymous-circle-info-v1.js",
    "scripts/anonymous-circle-identity-v1.js": "scripts/anonymous-circle-identity-v1.js",
    "scripts/anonymous-circle-directory-v1.js": "scripts/anonymous-circle-directory-v1.js",
    "scripts/circle-member-search-v1.js": "scripts/circle-member-search-v1.js",
    "scripts/professional-circle-ux-v1.js": "scripts/professional-circle-ux-v1.js",
    "styles/anonymous-circle-v1.css": "styles/anonymous-circle-v1.css",
    "styles/circle-member-search-v1.css": "styles/circle-member-search-v1.css",
}
MIGRATIONS = [
    "20261210105000_anonymous_circle_role_helper_repair.sql",
    "20261210110000_anonymous_circle_identity_foundation.sql",
    "20261210120000_anonymous_circle_main_admin_lookup.sql",
    "20261210130000_anonymous_circle_member_admin_rpcs.sql",
    "20261210140000_anonymous_circle_choice_tokens.sql",
    "20261210150000_anonymous_circle_raw_data_privacy_gate.sql",
    "20261210154000_repair_notification_broadcast_settings.sql",
    "20261210155000_repair_missing_post_broadcast_function.sql",
    "20261210160000_anonymous_circle_rpc_and_notification_guards.sql",
    "20261210170000_anonymous_circle_safe_chat_api.sql",
    "20261210180000_anonymous_circle_historical_alias_backfill.sql",
    "20261210190000_anonymous_circle_audio_privacy_gate.sql",
    "20261210191000_anonymous_circle_profile_and_report_privacy.sql",
    "20261210200000_anonymous_circle_poll_identity_privacy.sql",
    "20261210201000_anonymous_circle_safe_circle_rpc_guards.sql",
    "20261210202000_anonymous_circle_private_realtime.sql",
    "20261210203000_anonymous_circle_membership_notifications.sql",
    "20261211160000_anonymous_circle_membership_and_safe_notifications.sql",
]
SCRIPT_REF = "scripts/05-social.js"
CSS_REFS = (
    "styles/professional-circle-ux-v1.css",
    "styles/anonymous-circle-v1.css",
    "styles/circle-member-search-v1.css",
)
SCRIPT_REFS = (
    "scripts/05-social.js",
    "scripts/anonymous-circle-members-search-v1.js",
    "scripts/anonymous-circle-membership-v1.js",
    "scripts/anonymous-circle-info-v1.js",
    "scripts/anonymous-circle-identity-v1.js",
    "scripts/anonymous-circle-directory-v1.js",
    "scripts/circle-member-search-v1.js",
    "scripts/professional-circle-ux-v1.js",
)

phase = "preflight"


def ensure(condition, code):
    if not condition:
        raise RuntimeError(code)


def run(command, *, input_text=None, timeout=90, check=True, cwd=ROOT):
    result = subprocess.run(
        command, cwd=cwd, input=input_text, capture_output=True,
        text=True, timeout=timeout
    )
    if check and result.returncode:
        tail = (result.stderr or "").splitlines()[-3:]
        safe_tail = " | ".join(line[:160] for line in tail)
        print("ANONYMOUS_OVH_COMMAND_DIAGNOSTIC=" + safe_tail[:420], file=sys.stderr)
        raise RuntimeError("OVH_COMMAND_FAILED")
    return result


def db(sql, timeout=180):
    return run(
        DOCKER + [
            "exec", "-i", "supabase-db", "psql", "-X", "-A", "-t", "-v",
            "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres", "-q"
        ],
        input_text=sql, timeout=timeout
    )


def read_stage(relative):
    path = STAGE / relative
    ensure(path.is_file() and path.stat().st_size > 0, "STAGED_FILE_MISSING")
    return path.read_text(encoding="utf-8")


def staged_migration_sql():
    chunks = []
    for filename in MIGRATIONS:
        raw = read_stage("migrations/" + filename)
        ensure("begin;" in raw.lower() and "commit;" in raw.lower(),
               "MIGRATION_TRANSACTION_BOUNDARY_MISSING")
        # Lift each checked-in migration into one outer transaction. Its own
        # BEGIN/COMMIT and PostgREST NOTIFY are removed; one NOTIFY is emitted
        # only after the combined transaction commits successfully.
        body = re.sub(
            r"(?im)^[ \t]*(?:begin|commit)[ \t]*;[ \t]*$",
            "",
            raw
        )
        body = re.sub(
            r"(?im)^[ \t]*notify[ \t]+pgrst[ \t]*,[^;]*;[ \t]*$",
            "",
            body
        )
        chunks.append("-- " + filename + "\n" + body)
    return "BEGIN;\n" + "\n".join(chunks) + "\nCOMMIT;\nNOTIFY pgrst, 'reload schema';\n"


def verify_compose_and_live_mount():
    run(COMPOSE + ["config", "--quiet"], timeout=55)
    inspect = json.loads(run(DOCKER + ["inspect", "supabase-caddy"], timeout=30).stdout)[0]
    ensure(inspect.get("State", {}).get("Running"), "CADDY_NOT_RUNNING")
    mounts = [
        pathlib.Path(item["Source"])
        for item in inspect.get("Mounts", [])
        if item.get("Type") == "bind" and item.get("Destination") == "/srv/neis-circle"
    ]
    ensure(len(mounts) == 1 and mounts[0].is_dir(), "CADDY_FRONTEND_MOUNT_MISSING")
    active = mounts[0]
    ensure(active.parent == RELEASES, "ACTIVE_RELEASE_OUTSIDE_IMMUTABLE_RELEASES")
    ensure((active / "index.html").is_file(), "ACTIVE_INDEX_MISSING")
    return active


def validate_stage():
    ensure(STAGE.is_dir(), "STAGING_DIRECTORY_MISSING")
    html = read_stage("index.html")
    social = read_stage("release-files/scripts/05-social.js")
    member_search = read_stage("release-files/scripts/circle-member-search-v1.js")
    ux = read_stage("release-files/scripts/professional-circle-ux-v1.js")
    search_css = read_stage("release-files/styles/circle-member-search-v1.css")

    required_social = (
        "neis_anonymous_chat_read",
        "neis_anonymous_chat_send",
        "neis_anonymous_chat_toggle_reaction",
        "anonymous_chat_changed",
        "loadAnonymousCircleDirectory",
    )
    ensure(all(token in social for token in required_social), "ANONYMOUS_SOCIAL_CONTRACT_FAILED")

    module_contracts = {
        "scripts/anonymous-circle-members-search-v1.js": "NEISAnonymousCircleMembersSearch",
        "scripts/anonymous-circle-membership-v1.js": "NEISAnonymousCircleMembershipModule",
        "scripts/anonymous-circle-info-v1.js": "NEISAnonymousCircleInfoModule",
        "scripts/anonymous-circle-identity-v1.js": "NEISAnonymousCircleIdentityModule",
        "scripts/anonymous-circle-directory-v1.js": "NEISAnonymousCircleDirectoryModule",
    }
    staged_assets = {}
    for relative in ASSETS:
        source = read_stage("release-files/" + relative)
        ensure(source.strip(), "STAGED_FRONTEND_ASSET_EMPTY")
        staged_assets[relative] = source
        if relative.endswith(".js"):
            run(["node", "--check", str(STAGE / "release-files" / relative)], timeout=35)
    for relative, token in module_contracts.items():
        ensure(token in staged_assets[relative], "ANONYMOUS_FEATURE_MODULE_CONTRACT_FAILED")
    ensure("neis_anonymous_member_remove" in staged_assets["scripts/anonymous-circle-directory-v1.js"],
           "ANONYMOUS_MEMBER_DIRECTORY_CONTRACT_FAILED")
    ensure("neis_anonymous_my_membership" in staged_assets["scripts/anonymous-circle-membership-v1.js"],
           "ANONYMOUS_MEMBERSHIP_CONTRACT_FAILED")
    ensure("Circle member search" in member_search or member_search.strip(),
           "CIRCLE_MEMBER_SEARCH_SCRIPT_EMPTY")
    ensure("anonymousCircle" in ux, "ANONYMOUS_MEMBER_UX_MISSING")
    ensure(".circle-member-search" in search_css, "CIRCLE_MEMBER_SEARCH_STYLE_MISSING")
    ensure(".anonymous-circle-member-search-wrap" in staged_assets["styles/anonymous-circle-v1.css"],
           "ANONYMOUS_MEMBER_SEARCH_STYLE_MISSING")
    for reference in (*SCRIPT_REFS, *CSS_REFS):
        ensure(reference in html, "INDEX_ASSET_REFERENCE_MISSING")
    for filename in MIGRATIONS:
        read_stage("migrations/" + filename)
    return html, social, ux


def database_verify():
    sql = r"""
    SELECT CASE WHEN
      to_regclass('public.circle_anonymous_identities') IS NOT NULL
      AND to_regclass('public.circle_anonymous_identity_options') IS NOT NULL
      AND to_regclass('public.notification_broadcast_settings') IS NOT NULL
      AND to_regprocedure('public.get_notification_broadcast_settings()') IS NOT NULL
      AND to_regprocedure('public.set_notification_broadcast_setting(text,boolean,boolean)') IS NOT NULL
      AND has_function_privilege('authenticated','public.get_notification_broadcast_settings()','EXECUTE')
      AND NOT has_function_privilege('anon','public.get_notification_broadcast_settings()','EXECUTE')
      AND has_function_privilege('authenticated','public.set_notification_broadcast_setting(text,boolean,boolean)','EXECUTE')
      AND NOT has_function_privilege('anon','public.set_notification_broadcast_setting(text,boolean,boolean)','EXECUTE')
      AND to_regprocedure('public.broadcast_new_post()') IS NOT NULL
      AND to_regprocedure('public.broadcast_new_circle()') IS NOT NULL
      AND to_regprocedure('public.broadcast_new_meeting()') IS NOT NULL
      AND to_regprocedure('public.neis_anonymous_circle_current_role(uuid)') IS NOT NULL
      AND has_function_privilege('authenticated','public.neis_anonymous_circle_current_role(uuid)','EXECUTE')
      AND NOT has_function_privilege('anon','public.neis_anonymous_circle_current_role(uuid)','EXECUTE')
      AND to_regprocedure('public.neis_anonymous_my_membership()') IS NOT NULL
      AND to_regprocedure('public.notify_anonymous_circle_chat_message()') IS NOT NULL
      AND to_regprocedure('public.neis_anonymous_chat_read(integer)') IS NOT NULL
      AND to_regprocedure('public.neis_anonymous_chat_send(text,bigint)') IS NOT NULL
      AND to_regprocedure('public.neis_anonymous_chat_realtime_allowed()') IS NOT NULL
      AND to_regprocedure('public.neis_main_admin_lookup_anonymous_id(text)') IS NOT NULL
      AND to_regprocedure('public.neis_anonymous_member_directory()') IS NOT NULL
      AND to_regprocedure('public.neis_anonymous_actor_is_active_manager()') IS NOT NULL
      AND has_function_privilege('authenticated','public.neis_anonymous_chat_read(integer)','EXECUTE')
      AND NOT has_function_privilege('anon','public.neis_anonymous_chat_read(integer)','EXECUTE')
      AND has_function_privilege('authenticated','public.neis_main_admin_lookup_anonymous_id(text)','EXECUTE')
      AND NOT has_function_privilege('anon','public.neis_main_admin_lookup_anonymous_id(text)','EXECUTE')
      AND NOT has_table_privilege('authenticated','public.circle_anonymous_identities','SELECT')
      AND NOT has_table_privilege('anon','public.circle_anonymous_identities','SELECT')
      AND NOT has_table_privilege('authenticated','public.circle_anonymous_identity_options','SELECT')
      AND NOT has_table_privilege('anon','public.circle_anonymous_identity_options','SELECT')
      AND EXISTS (
        SELECT 1 FROM pg_class
        WHERE oid='public.circle_anonymous_identities'::regclass AND relrowsecurity
      )
      AND EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname='realtime' AND tablename='messages'
          AND policyname='neis_anonymous_chat_topics_require_membership'
          AND permissive='RESTRICTIVE'
      )
      AND EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname='realtime' AND tablename='messages'
          AND policyname='neis_anonymous_chat_broadcast_read'
      )
      AND EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid='public.circle_messages'::regclass
          AND tgname='neis_anonymous_chat_realtime_messages' AND NOT tgisinternal
      )
      AND EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid='public.circle_messages'::regclass
          AND tgname='circle_messages_notify_anonymous_members' AND NOT tgisinternal
      )
      AND EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid='public.circle_members'::regclass
          AND tgname='circle_members_notify_email_activity_insert' AND NOT tgisinternal
      )
      AND EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname='public' AND tablename='reports'
          AND policyname='reports_hide_anonymous_identity_from_non_main_admins'
          AND permissive='RESTRICTIVE'
      )
      AND EXISTS (
        SELECT 1 FROM pg_indexes
        WHERE schemaname='public' AND indexname='circles_one_anonymous_circle_name'
      )
      AND EXISTS (
        SELECT 1 FROM pg_class
        WHERE oid='public.circle_anonymous_identity_options'::regclass AND relrowsecurity
      )
    THEN 'PASS' ELSE 'FAIL' END;
    """
    result = db(sql, timeout=50).stdout.strip()
    ensure(result == "PASS", "ANONYMOUS_DATABASE_POST_APPLY_VERIFY_FAILED")


def database_shape_preflight():
    required_tables = [
        "public.profiles", "public.circles", "public.circle_members",
        "public.posts", "public.comments", "public.circle_messages",
        "public.messages", "public.message_reactions", "public.reactions",
        "public.comment_likes", "public.comment_creator_hearts",
        "public.circle_meetings", "public.notifications",
        "public.email_notification_outbox", "public.private_user_identities",
        "public.reports", "public.circle_polls", "public.circle_poll_options",
        "public.circle_poll_votes", "public.neis_super_admins",
        "public.admin_allowlist", "storage.objects", "realtime.messages",
        "auth.users"
    ]
    required_functions = [
        # the Anonymous Circle role helper is installed by the first staged migration;
        # database_verify() checks its ACL after the atomic apply.
        "auth.uid()", "realtime.topic()",
        "realtime.send(jsonb,text,text,boolean)", "public.is_admin()",
        "public.neis_account_is_protected_admin(uuid,text)"
    ]
    table_values = ",".join("('" + name + "')" for name in required_tables)
    function_values = ",".join("('" + signature + "')" for signature in required_functions)
    sql = f"""
    SELECT COALESCE(string_agg(failure,';'),'PASS')
    FROM (
      SELECT 'table:' || required.name AS failure
      FROM (VALUES {table_values}) AS required(name)
      WHERE to_regclass(required.name) IS NULL
      UNION ALL
      SELECT 'role:' || required.name AS failure
      FROM (VALUES ('anon'),('authenticated')) AS required(name)
      WHERE NOT EXISTS (
        SELECT 1 FROM pg_roles WHERE rolname=required.name
      )
      UNION ALL
      SELECT 'function:' || required.signature AS failure
      FROM (VALUES {function_values}) AS required(signature)
      WHERE to_regprocedure(required.signature) IS NULL
    ) AS missing;
    """
    result = db(sql, timeout=45).stdout.strip()
    print("ANONYMOUS_OVH_PREFLIGHT_DIAGNOSTIC=" + result)
    ensure(result == "PASS", "OVH_SELFHOSTED_DATABASE_PREREQUISITES_FAILED")


def preflight():
    global phase
    phase = "preflight"
    validate_stage()
    verify_compose_and_live_mount()
    # Read-only checks only. The disposable PostgreSQL CI job already applies
    # all staged migrations; never take DDL locks on the live DB for a dry-run.
    database_shape_preflight()
    print("ANONYMOUS_OVH_DATABASE_SHAPE_PREFLIGHT=PASS")
    print("ANONYMOUS_OVH_FRONTEND_STAGING=PASS")
    print("ANONYMOUS_OVH_PRODUCTION_DDL_BEFORE_BACKUP=NONE")
    print("ANONYMOUS_OVH_NON_CADDY_SERVICES=UNCHANGED")


def custom_backup_listing_is_valid(return_code, listing_text):
    # A parseable custom archive is valid even when a database has no table
    # data entries. Verify the archive header and format, not its contents.
    return (
        return_code == 0
        and "Archive created at " in listing_text
        and re.search(r"(?im)^;\s*Format:\s*CUSTOM\s*$", listing_text) is not None
    )


def backup_database():
    ensure(STAGE.is_dir(), "STAGING_DIRECTORY_MISSING")
    database_size = int(db("SELECT pg_database_size('postgres');", timeout=45).stdout.strip())
    free_bytes = shutil.disk_usage(STAGE).free
    # Keep a 1 GiB safety margin plus 25% of the DB size before creating
    # another full custom-format backup on the OVH volume.
    ensure(free_bytes > int(database_size * 1.25) + (1024 ** 3),
           "OVH_BACKUP_SPACE_INSUFFICIENT")
    with DB_BACKUP.open("wb") as output:
        result = subprocess.run(
            DOCKER + ["exec", "supabase-db", "pg_dump", "-Fc", "-U", "postgres", "-d", "postgres"],
            cwd=ROOT, stdout=output, stderr=subprocess.PIPE, timeout=420
        )
    os.chmod(DB_BACKUP, 0o600)
    ensure(result.returncode == 0, "OVH_DATABASE_BACKUP_FAILED")
    ensure(DB_BACKUP.is_file() and DB_BACKUP.stat().st_size > 1024,
           "OVH_DATABASE_BACKUP_INVALID")
    with DB_BACKUP.open("rb") as source:
        listing = subprocess.run(
            DOCKER + ["exec", "-i", "supabase-db", "pg_restore", "--list"],
            cwd=ROOT, stdin=source, capture_output=True, text=True, timeout=120
        )
    print("ANONYMOUS_OVH_DATABASE_BACKUP_LIST_EXIT_CODE=" + str(listing.returncode))
    ensure(custom_backup_listing_is_valid(listing.returncode, listing.stdout),
           "OVH_DATABASE_BACKUP_VALIDATION_FAILED")
    print("ANONYMOUS_OVH_DATABASE_BACKUP=VERIFIED")
    print("ANONYMOUS_OVH_DATABASE_BACKUP_BYTES=" + str(DB_BACKUP.stat().st_size))


def reference_pattern(tag_name, attribute, path):
    return re.compile(
        r"<" + tag_name + r"\b[^>]*\b" + re.escape(attribute)
        + r"=[\"']" + re.escape(path) + r"(?:\?[^\"']*)?[\"'][^>]*>",
        re.IGNORECASE
    )


def cache_bust_tag(tag, attribute, path, version):
    value_pattern = re.compile(
        r"(\b" + re.escape(attribute) + r"=[\"'])"
        + re.escape(path) + r"(?:\?[^\"']*)?([\"'])",
        re.IGNORECASE
    )
    updated, count = value_pattern.subn(
        lambda match: match.group(1) + path + "?v=" + version + match.group(2),
        tag,
        count=1
    )
    ensure(count == 1, "STAGED_INDEX_REFERENCE_CACHE_BUST_FAILED")
    return updated


def staged_reference_tag(template_html, tag_name, attribute, path, version):
    matches = list(reference_pattern(tag_name, attribute, path).finditer(template_html))
    ensure(len(matches) == 1, "STAGED_INDEX_REFERENCE_TAG_INVALID")
    tag = matches[0].group(0)
    if tag_name.lower() == "script":
        closing = re.search(
            r"</script\s*>",
            template_html[matches[0].end():],
            re.IGNORECASE
        )
        ensure(closing is not None, "STAGED_INDEX_SCRIPT_CLOSING_TAG_MISSING")
        tag += closing.group(0)
    return cache_bust_tag(tag, attribute, path, version)


def insert_script_reference(index_html, tag, path):
    reference_index = SCRIPT_REFS.index(path)

    # Prefer inserting before the next existing script in the canonical
    # order. This keeps the base social script ahead of its Circle helpers.
    for candidate in SCRIPT_REFS[reference_index + 1:]:
        match = reference_pattern("script", "src", candidate).search(index_html)
        if match:
            return index_html[:match.start()] + "  " + tag + "\n" + index_html[match.start():]

    # If there is no later reference, insert after the nearest earlier script.
    for candidate in reversed(SCRIPT_REFS[:reference_index]):
        match = reference_pattern("script", "src", candidate).search(index_html)
        if not match:
            continue
        closing = re.search(r"</script\s*>", index_html[match.end():], re.IGNORECASE)
        if closing:
            insert_at = match.end() + closing.end()
            return index_html[:insert_at] + "\n  " + tag + index_html[insert_at:]

    closing_body = re.search(r"</body\s*>", index_html, re.IGNORECASE)
    ensure(closing_body is not None, "ACTIVE_INDEX_BODY_END_MISSING")
    return index_html[:closing_body.start()] + "  " + tag + "\n" + index_html[closing_body.start():]


def patch_index(index_html, staged_index_html):
    version = "anonymous-" + REVISION
    updated = index_html
    missing_scripts = []
    missing_styles = []

    for path in SCRIPT_REFS:
        pattern = reference_pattern("script", "src", path)
        matches = list(pattern.finditer(updated))
        ensure(len(matches) <= 1, "INDEX_SCRIPT_REFERENCE_DUPLICATED")
        if matches:
            updated = pattern.sub(
                lambda match: cache_bust_tag(match.group(0), "src", path, version),
                updated,
                count=1
            )
            continue

        # 05-social.js is the existing Circle runtime, not a new feature
        # asset. If it is absent, the active page is not a safe overlay base.
        ensure(path != SCRIPT_REF, "ACTIVE_INDEX_BASE_SOCIAL_SCRIPT_MISSING")
        missing_scripts.append(
            (path, staged_reference_tag(staged_index_html, "script", "src", path, version))
        )

    for path, tag in missing_scripts:
        updated = insert_script_reference(updated, tag, path)

    for path in CSS_REFS:
        pattern = reference_pattern("link", "href", path)
        matches = list(pattern.finditer(updated))
        ensure(len(matches) <= 1, "INDEX_STYLE_REFERENCE_DUPLICATED")
        if matches:
            updated = pattern.sub(
                lambda match: cache_bust_tag(match.group(0), "href", path, version),
                updated,
                count=1
            )
            continue
        missing_styles.append(
            staged_reference_tag(staged_index_html, "link", "href", path, version)
        )

    if missing_styles:
        closing_head = re.search(r"</head\s*>", updated, re.IGNORECASE)
        ensure(closing_head is not None, "ACTIVE_INDEX_HEAD_END_MISSING")
        style_block = "".join("  " + tag + "\n" for tag in missing_styles)
        updated = updated[:closing_head.start()] + style_block + updated[closing_head.start():]

    # Every required reference must now exist exactly once and in dependency
    # order. The active page itself remains the source; only missing asset tags
    # are borrowed from the reviewed release template.
    script_positions = []
    for path in SCRIPT_REFS:
        matches = list(reference_pattern("script", "src", path).finditer(updated))
        ensure(len(matches) == 1, "INDEX_SCRIPT_CACHE_BUST_FAILED")
        script_positions.append(matches[0].start())
    ensure(script_positions == sorted(script_positions), "ANONYMOUS_SCRIPT_ORDER_INVALID_" + "_".join(str(position) for position in script_positions))

    for path in CSS_REFS:
        ensure(
            len(list(reference_pattern("link", "href", path).finditer(updated))) == 1,
            "INDEX_STYLE_CACHE_BUST_FAILED"
        )
    ensure("anonymous-" + REVISION in updated, "INDEX_CACHE_VERSION_MISSING")
    return updated

def expected_release_file_set(source_files):
    # The live frontend remains the source of truth. The release may add only
    # the explicitly staged Anonymous assets; every existing live file remains.
    return set(source_files) | set(ASSETS)


def verify_release_file_set(source_files, release_files):
    expected = expected_release_file_set(source_files)
    ensure(set(release_files) == expected, "IMMUTABLE_RELEASE_FILE_SET_CHANGED")


def build_release(active):
    global phase
    phase = "build_frontend_release"
    ensure(not DEST.exists() and not TEMP_RELEASE.exists(), "IMMUTABLE_RELEASE_ALREADY_EXISTS")
    original_index = (active / "index.html").read_text(encoding="utf-8")
    # The production index is the source of truth. Never replace it with the
    # repository index, which may be under a maintenance or CI-only shell.
    staged_index = read_stage("index.html")
    updated_index = patch_index(original_index, staged_index)
    source_files = {
        item.relative_to(active).as_posix()
        for item in active.rglob("*")
        if item.is_file()
    }
    ensure(len(source_files) > 100, "ACTIVE_RELEASE_INCOMPLETE")

    shutil.copytree(active, TEMP_RELEASE)
    for relative, staged in ASSETS.items():
        source = STAGE / "release-files" / relative
        ensure(source.is_file() and source.stat().st_size > 0, "STAGED_FRONTEND_ASSET_MISSING")
        target = TEMP_RELEASE / relative
        ensure(target.parent.is_dir(), "FRONTEND_TARGET_DIRECTORY_MISSING")
        shutil.copy2(source, target)

    (TEMP_RELEASE / "index.html").write_text(updated_index, encoding="utf-8")
    release_files = {
        item.relative_to(TEMP_RELEASE).as_posix()
        for item in TEMP_RELEASE.rglob("*")
        if item.is_file()
    }
    verify_release_file_set(source_files, release_files)
    ensure(all((TEMP_RELEASE / path).is_file() for path in ASSETS),
           "IMMUTABLE_RELEASE_ASSET_MISSING")
    ensure("anonymous-" + REVISION in (TEMP_RELEASE / "index.html").read_text(),
           "IMMUTABLE_RELEASE_INDEX_INVALID")
    for relative in ASSETS:
        if relative.endswith(".js"):
            run(["node", "--check", str(TEMP_RELEASE / relative)], timeout=35)
    TEMP_RELEASE.rename(DEST)
    print("ANONYMOUS_OVH_FRONTEND_RELEASE=BUILT")


def activate_release():
    global phase
    phase = "activate_frontend_release"
    active = verify_compose_and_live_mount()
    original_overlay = OVERLAY.read_text(encoding="utf-8")
    ensure(original_overlay.count(str(active)) == 1, "ACTIVE_FRONTEND_OVERLAY_MISMATCH")
    ensure(DEST.is_dir() and (DEST / "index.html").is_file(), "NEW_FRONTEND_RELEASE_MISSING")
    OVERLAY_BACKUP.write_text(original_overlay, encoding="utf-8")
    os.chmod(OVERLAY_BACKUP, 0o600)

    try:
        OVERLAY.write_text(original_overlay.replace(str(active), str(DEST), 1), encoding="utf-8")
        run(COMPOSE + ["config", "--quiet"], timeout=55)
        run(COMPOSE + ["up", "-d", "--no-deps", "caddy"], timeout=140)
        new_active = verify_compose_and_live_mount()
        ensure(new_active == DEST, "NEW_FRONTEND_RELEASE_NOT_ACTIVE")

        container = run(COMPOSE + ["ps", "-q", "caddy"], timeout=30).stdout.strip()
        ensure(container, "CADDY_CONTAINER_ID_MISSING")
        live_index = run(DOCKER + ["exec", container, "cat", "/srv/neis-circle/index.html"], timeout=35).stdout
        live_assets = {}
        for relative in ASSETS:
            live_assets[relative] = run(
                DOCKER + ["exec", container, "cat", "/srv/neis-circle/" + relative],
                timeout=45
            ).stdout
        ensure("anonymous-" + REVISION in live_index, "LIVE_INDEX_CACHE_VERSION_MISMATCH")
        for path in (*SCRIPT_REFS, *CSS_REFS):
            ensure(path + "?v=anonymous-" + REVISION in live_index,
                   "LIVE_ANONYMOUS_ASSET_REFERENCE_MISSING")
        ensure("neis_anonymous_chat_read" in live_assets["scripts/05-social.js"]
               and "anonymous_chat_changed" in live_assets["scripts/05-social.js"],
               "LIVE_ANONYMOUS_CHAT_ASSET_MISMATCH")
        live_contracts = {
            "scripts/anonymous-circle-members-search-v1.js": "NEISAnonymousCircleMembersSearch",
            "scripts/anonymous-circle-membership-v1.js": "NEISAnonymousCircleMembershipModule",
            "scripts/anonymous-circle-info-v1.js": "NEISAnonymousCircleInfoModule",
            "scripts/anonymous-circle-identity-v1.js": "NEISAnonymousCircleIdentityModule",
            "scripts/anonymous-circle-directory-v1.js": "NEISAnonymousCircleDirectoryModule",
        }
        for relative, token in live_contracts.items():
            ensure(token in live_assets[relative], "LIVE_ANONYMOUS_FEATURE_MODULE_MISMATCH")
        ensure(".anonymous-circle-member-search-wrap" in live_assets["styles/anonymous-circle-v1.css"]
               and ".circle-member-search" in live_assets["styles/circle-member-search-v1.css"],
               "LIVE_ANONYMOUS_MEMBER_UI_MISMATCH")
    except Exception:
        OVERLAY.write_text(original_overlay, encoding="utf-8")
        run(COMPOSE + ["up", "-d", "--no-deps", "caddy"], timeout=140, check=False)
        print("ANONYMOUS_OVH_FRONTEND_ROLLBACK=RESTORED")
        raise

    print("ANONYMOUS_OVH_FRONTEND=DEPLOYED_AND_VERIFIED")
    print("ANONYMOUS_OVH_CADDY=RELOADED")
    print("ANONYMOUS_OVH_AUTH_DB_REALTIME_STORAGE_EDGE=NOT_RESTARTED")


def deploy():
    global phase
    phase = "deploy_preflight"
    validate_stage()
    active = verify_compose_and_live_mount()
    # Prepare an immutable release before touching the production database.
    build_release(active)
    phase = "database_backup"
    backup_database()
    phase = "database_atomic_migration"
    # Apply every migration inside one PostgreSQL transaction. Any SQL error
    # aborts the whole batch, leaving the live schema at its previous state.
    db(staged_migration_sql(), timeout=420)
    database_verify()
    print("ANONYMOUS_OVH_DATABASE_MIGRATIONS=APPLIED_ATOMICALLY")
    activate_release()
    print("ANONYMOUS_OVH_RELEASE=SUCCESS")
    print("ANONYMOUS_OVH_BACKUP_PATH=" + str(DB_BACKUP))
    print("ANONYMOUS_OVH_DATABASE_RESTORE_REQUIRED=NO")


def rollback_frontend():
    global phase
    phase = "frontend_rollback"
    ensure(OVERLAY_BACKUP.is_file(), "FRONTEND_ROLLBACK_BACKUP_MISSING")
    original = OVERLAY_BACKUP.read_text(encoding="utf-8")
    OVERLAY.write_text(original, encoding="utf-8")
    run(COMPOSE + ["config", "--quiet"], timeout=55)
    run(COMPOSE + ["up", "-d", "--no-deps", "caddy"], timeout=140)
    verify_compose_and_live_mount()
    print("ANONYMOUS_OVH_FRONTEND_ROLLBACK=RESTORED")
    print("ANONYMOUS_OVH_DATABASE_SCHEMA=RETAINED_ADDITIVE")


def with_lock(action):
    LOCK_PATH.parent.mkdir(parents=True, exist_ok=True)
    with LOCK_PATH.open("a+") as lock:
        fcntl.flock(lock.fileno(), fcntl.LOCK_EX)
        action()


if __name__ == "__main__":
    try:
        if sys.argv[1:] == ["--preflight"]:
            with_lock(preflight)
        elif sys.argv[1:] == ["--deploy"]:
            with_lock(deploy)
        elif sys.argv[1:] == ["--rollback-frontend"]:
            with_lock(rollback_frontend)
        else:
            raise RuntimeError("INVALID_DEPLOY_ACTION")
    except Exception as error:
        message = str(error) if re.fullmatch(r"[A-Z0-9_:-]+", str(error)) else "UNEXPECTED"
        print("ANONYMOUS_OVH_DEPLOY=FAILED_" + phase.upper() + "_" + message, file=sys.stderr)
        raise SystemExit(1)
