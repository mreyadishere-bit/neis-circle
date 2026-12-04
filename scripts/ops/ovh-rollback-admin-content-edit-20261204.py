#!/usr/bin/env python3
"""Safely remove the private admin content editor and restore pre-edit DB triggers."""
from pathlib import Path
import subprocess
import sys

ROOT = Path("/home/ubuntu/neis-supabase")
BACKUP_STAGE = Path("/home/ubuntu/neis-backups/admin-content-edit-47345497163-1")
DEFINITION_BACKUP = BACKUP_STAGE / "admin-content-edit-before.sql"
AUDIT_BACKUP = BACKUP_STAGE / "admin-content-edit-audit-rows.json"

DOCKER = ["sudo", "-n", "/usr/bin/docker"]
COMPOSE = DOCKER + ["compose"] + [
    part
    for name in (
        "docker-compose.yml",
        "docker-compose.security.yml",
        "docker-compose.caddy.yml",
        "docker-compose.frontend-public.yml",
        "docker-compose.auth-public-direct.yml",
    )
    for part in ("-f", name)
]


def run(argv, stdin=None, timeout=150):
    result = subprocess.run(
        argv, cwd=ROOT, input=stdin, text=True, capture_output=True,
        timeout=timeout, check=False
    )
    if result.returncode:
        detail = (result.stderr or result.stdout)[-2200:]
        print("ADMIN_EDIT_ROLLBACK_COMMAND_FAILED=" + detail, file=sys.stderr)
        raise RuntimeError("ADMIN_EDIT_ROLLBACK_COMMAND_FAILED")
    return result.stdout


def db(sql):
    return run(
        COMPOSE + [
            "exec", "-T", "db", "psql", "-X", "-v", "ON_ERROR_STOP=1",
            "-U", "postgres", "-d", "postgres", "-Atq"
        ],
        stdin=sql,
    )


def load_backup():
    if not ROOT.is_dir() or not DEFINITION_BACKUP.is_file() or DEFINITION_BACKUP.is_symlink():
        raise RuntimeError("PRE_EDIT_DATABASE_BACKUP_NOT_FOUND")
    definitions = DEFINITION_BACKUP.read_text()
    required = (
        "create or replace function public.touch_article_comment()",
        "create or replace function public.set_opportunity_updated_at()",
        "create or replace function public.touch_study_updated_at()",
        "create trigger comments_notify_edit",
        "create trigger article_comments_notify_edit",
        "create trigger article_comments_touch",
    )
    lowered = definitions.lower()
    missing = [marker for marker in required if marker not in lowered]
    if missing:
        raise RuntimeError("PRE_EDIT_DATABASE_BACKUP_INCOMPLETE:" + ",".join(missing))
    # The stored output is assembled from separate psql rows. Ensure each
    # captured CREATE FUNCTION statement and CREATE TRIGGER statement is
    # terminated before concatenating them into one SQL transaction.
    lines = definitions.splitlines()
    normalized = []
    for line in lines:
        stripped = line.strip()
        is_function_terminator = (
            stripped.startswith("$") and stripped.endswith("$")
            and stripped.count("$") == 2
        )
        is_trigger_statement = line.lstrip().lower().startswith("create trigger ")
        if (is_function_terminator or is_trigger_statement) and not line.rstrip().endswith(";"):
            line = line.rstrip() + ";"
        normalized.append(line)
    return "\n".join(normalized).rstrip() + "\n"


def verify_sql():
    return r"""
do $admin_edit_rollback_verify$
begin
  if to_regclass('public.admin_content_edit_audit') is not null then
    raise exception 'ADMIN_EDIT_AUDIT_TABLE_STILL_EXISTS';
  end if;
  if to_regprocedure('public.admin_moderate_content_edit(text,text,jsonb,text)') is not null then
    raise exception 'ADMIN_EDIT_RPC_STILL_EXISTS';
  end if;
  if to_regprocedure('public.admin_content_edit_history(text,text,integer)') is not null then
    raise exception 'ADMIN_EDIT_HISTORY_RPC_STILL_EXISTS';
  end if;
  if to_regprocedure('public.admin_moderate_article_edit(bigint,jsonb,text)') is not null then
    raise exception 'ADMIN_ARTICLE_EDIT_RPC_STILL_EXISTS';
  end if;
  if to_regprocedure('public.touch_article_comment()') is null
     or to_regprocedure('public.set_opportunity_updated_at()') is null
     or to_regprocedure('public.touch_study_updated_at()') is null then
    raise exception 'ORIGINAL_TIMESTAMP_FUNCTION_MISSING';
  end if;
  if not exists(select 1 from pg_trigger where not tgisinternal and tgname='comments_notify_edit')
     or not exists(select 1 from pg_trigger where not tgisinternal and tgname='article_comments_notify_edit')
     or not exists(select 1 from pg_trigger where not tgisinternal and tgname='article_comments_touch') then
    raise exception 'ORIGINAL_COMMENT_TRIGGER_MISSING';
  end if;
  if exists(
    select 1 from pg_trigger
     where not tgisinternal
       and tgname in ('comments_notify_edit','article_comments_notify_edit')
       and pg_get_triggerdef(oid,true) ilike '%app.neis_admin_content_moderation_edit%'
  ) then
    raise exception 'ADMIN_EDIT_NOTIFICATION_SUPPRESSION_STILL_PRESENT';
  end if;
end
$admin_edit_rollback_verify$;
"""


def rollback_sql(definitions, dry_run):
    finish = "rollback;" if dry_run else "commit;"
    return f"""
begin;

drop trigger if exists comments_notify_edit on public.comments;
drop trigger if exists article_comments_notify_edit on public.article_comments;
drop trigger if exists article_comments_touch on public.article_comments;

do $admin_edit_drop_audit_trigger$
begin
  if to_regclass('public.admin_content_edit_audit') is not null then
    execute 'drop trigger if exists admin_content_edit_audit_immutable on public.admin_content_edit_audit';
  end if;
end
$admin_edit_drop_audit_trigger$;

drop function if exists public.admin_moderate_article_edit(bigint,jsonb,text);
drop function if exists public.admin_content_edit_history(text,text,integer);
drop function if exists public.admin_moderate_content_edit(text,text,jsonb,text);
drop function if exists public.prevent_admin_content_edit_audit_mutation();
drop table if exists public.admin_content_edit_audit;

-- Restore the saved timestamp functions and article comment timestamp trigger.
{definitions}

-- Recreate the two notification triggers using their pre-moderation conditions.
-- The migration added the app.neis_admin_content_moderation_edit predicate;
-- it must not survive the rollback, even if an earlier backup captured it.
drop trigger if exists comments_notify_edit on public.comments;
create trigger comments_notify_edit
after update of body on public.comments
for each row
when (old.body is distinct from new.body)
execute function public.notify_post_comment_edit();

drop trigger if exists article_comments_notify_edit on public.article_comments;
create trigger article_comments_notify_edit
after update of body on public.article_comments
for each row
when (old.body is distinct from new.body)
execute function public.notify_article_comment_edit();

{verify_sql()}

{finish}
"""


def main():
    definitions = load_backup()
    if "--dry-run-db" in sys.argv:
        db(rollback_sql(definitions, dry_run=True))
        print("ADMIN_EDIT_DATABASE_ROLLBACK_DRY_RUN=PASS")
        print("PRE_EDIT_TRIGGERS_RESTORATION=PASS")
        return

    # Preserve audit rows privately before removing the now-unused feature table.
    table_exists = db(
        "select (to_regclass('public.admin_content_edit_audit') is not null);"
    ).strip() == "t"
    audit_rows = (
        db(
            "select coalesce(jsonb_agg(to_jsonb(a)), '[]'::jsonb) "
            "from public.admin_content_edit_audit as a;"
        ).strip()
        if table_exists else "[]"
    )
    AUDIT_BACKUP.write_text(audit_rows + "\n")
    AUDIT_BACKUP.chmod(0o600)

    db(rollback_sql(definitions, dry_run=False))
    db(verify_sql())
    print("ADMIN_EDIT_DATABASE_ROLLBACK=APPLIED")
    print("PRE_EDIT_TRIGGERS_RESTORATION=VERIFIED")
    print("PRIVATE_AUDIT_ROWS_ARCHIVED=YES")
    print("DATABASE_SERVICES_RESTARTED=NO")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(
            "ADMIN_EDIT_DATABASE_ROLLBACK=FAILED_"
            + type(error).__name__ + ":" + str(error)[:300],
            file=sys.stderr,
        )
        sys.exit(1)
