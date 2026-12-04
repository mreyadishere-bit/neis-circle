import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read=async path=>(await readFile(new URL('../'+path,import.meta.url),'utf8'));
const [sql,deploy]=await Promise.all([
  read('supabase/migrations/20261204130000_admin_content_edit_audit.sql'),
  read('scripts/ops/ovh-deploy-admin-content-edit-v1.py')
]);
assert.match(sql,/public\.is_admin\(\)/);
assert.match(sql,/public\.admin_moderate_content_edit/);
assert.match(sql,/public\.admin_content_edit_history/);
assert.match(sql,/admin_content_edit_audit/);
assert.match(sql,/prevent_admin_content_edit_audit_mutation/);
assert.match(sql,/current_setting\('app\.neis_admin_content_moderation_edit',true\)/);
assert.match(sql,/comments_notify_edit[\s\S]*?current_setting/);
assert.match(sql,/article_comments_notify_edit[\s\S]*?current_setting/);
assert.match(sql,/old\.updated_at/);
assert.match(sql,/grant execute on function public\.admin_moderate_content_edit/);
assert.doesNotMatch(sql,/content_type_input text[\s\S]{0,1200}when 'message'|when 'circle message'/i);
assert.doesNotMatch(sql,/update public\.(posts|comments|articles|article_comments|gallery_items|opportunities|study_resources)[\s\S]{0,900}(author_id|created_at)\s*=/i);
assert.ok(deploy.includes('--dry-run-db'));
assert.ok(deploy.includes('rollback;'));
assert.ok(deploy.includes('NON_ADMIN_EXECUTED_ADMIN_EDIT_RPC'));
assert.ok(deploy.includes('DATABASE_SERVICES_RESTARTED=NO'));
console.log('NEIS_ADMIN_CONTENT_EDIT_DB_STATIC=PASS');
