import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read=async path=>(await readFile(new URL('../'+path,import.meta.url),'utf8'));
const [sql,articleSql,deploy,social,articles,gallery,study,opportunities,home,frontendDeploy]=await Promise.all([
  read('supabase/migrations/20261204130000_admin_content_edit_audit.sql'),
  read('supabase/migrations/20261204150000_admin_article_body_edit.sql'),
  read('scripts/ops/ovh-deploy-admin-content-edit-v1.py'),
  read('scripts/05-social.js'),
  read('scripts/articles-v27.js'),
  read('scripts/gallery-pinterest-v1.js'),
  read('scripts/study-v42.js'),
  read('scripts/opportunities-v22.js'),
  read('index.html'),
  read('scripts/ops/ovh-deploy-public-pages-i18n-20261204.py')
]);
assert.match(sql,/public\.is_admin\(\)/);
assert.match(sql,/public\.admin_moderate_content_edit/);
assert.match(sql,/public\.admin_content_edit_history/);
assert.match(articleSql,/public\.admin_moderate_article_edit/);
assert.match(articleSql,/content_en/);
assert.match(articleSql,/content_ar/);
assert.match(articleSql,/admin_content_edit_audit/);
assert.match(articleSql,/public\.is_admin\(\)/);
assert.match(articleSql,/updated_at=a\.updated_at/);
assert.match(articleSql,/grant execute on function public\.admin_moderate_article_edit/);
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
assert.ok(deploy.includes('SQL_NAMES'));
assert.ok(deploy.includes('20261204150000_admin_article_body_edit.sql'));
assert.ok(deploy.includes('ADMIN_ARTICLE_EDIT_RPC_MISSING'));
assert.ok(deploy.includes('rollback;'));
assert.ok(deploy.includes('NON_ADMIN_EXECUTED_ADMIN_EDIT_RPC'));
assert.ok(deploy.includes('DATABASE_SERVICES_RESTARTED=NO'));
assert.ok(social.includes('admin_moderate_content_edit'));
assert.ok(social.includes('The author will not receive an edit notification or public edited marker.'));
assert.ok(social.includes('data-admin-edit-post'));
assert.ok(social.includes('data-admin-edit-reply'));
assert.ok(social.includes('data-admin-edit-feed'));
assert.ok(social.includes('admin_content_edit_history'));
assert.ok(social.includes('data-admin-rich-command'));
assert.ok(social.includes("sb.rpc('admin_moderate_article_edit'"));
assert.ok(social.includes("key:'content_en'"));
assert.ok(social.includes("key:'content_ar'"));
assert.ok(social.includes('safeRich(raw)'));
assert.ok(social.includes('data-admin-edit-post'));
assert.ok(articles.includes('data-article-admin-edit'));
assert.ok(articles.includes("open('article comment',adminEditButton.dataset.articleAdminEdit)"));
assert.ok(articles.includes("open('article',button.dataset.adminEditArticle)"));
assert.ok(gallery.includes('data-admin-edit-gallery'));
assert.ok(gallery.includes("open('gallery',button.dataset.adminEditGallery)"));
assert.ok(study.includes("open('study resource',resource.id)"));
assert.ok(opportunities.includes("open('opportunity',o.id)"));
assert.ok(home.includes('scripts/05-social.js?v=20261204-admin-edit-v2'));
assert.match(social,/post:\[\{key:'title'[^}]*max:140\}/);
assert.ok(home.includes('scripts/articles-v27.js?v=20261204-admin-edit-v1'));
assert.ok(home.includes('scripts/gallery-pinterest-v1.js?v=20261204-admin-edit-v1'));
assert.ok(home.includes('scripts/study-v42.js?v=20261204-admin-edit-v1'));
assert.ok(home.includes('scripts/opportunities-v22.js?v=20261204-admin-edit-v1'));
for(const asset of ['scripts/gallery-pinterest-v1.js','scripts/study-v42.js','scripts/opportunities-v22.js'])assert.ok(frontendDeploy.includes(asset),'Frontend release must stage '+asset);
assert.ok(frontendDeploy.includes('ADMIN_CONTENT_EDIT_DATABASE_RPC_NOT_DEPLOYED'));
assert.doesNotMatch(social,/ADMIN_EDITABLE_CONTENT_TABLES[^;]*['"](?:message|circle message)['"]/s);
console.log('NEIS_ADMIN_CONTENT_EDIT_DB_AND_UI_STATIC=PASS');
