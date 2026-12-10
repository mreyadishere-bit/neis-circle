import assert from 'node:assert/strict';
import fs from 'node:fs';

const gate=fs.readFileSync('supabase/migrations/20261210150000_anonymous_circle_raw_data_privacy_gate.sql','utf8');
const guards=fs.readFileSync('supabase/migrations/20261210160000_anonymous_circle_rpc_and_notification_guards.sql','utf8');

assert.ok(gate.includes('function public.neis_is_anonymous_circle(p_circle_id uuid)'));
assert.ok(gate.includes('function public.neis_is_anonymous_post(p_post_id uuid)'));
assert.ok(gate.includes('function public.neis_is_anonymous_comment(p_comment_id uuid)'));
assert.ok(gate.includes('function public.neis_is_anonymous_circle_message(p_message_id bigint)'));
assert.ok(gate.includes('circle_members_select_non_anonymous'));
assert.ok(gate.includes('circle_messages_select_non_anonymous'));
assert.ok(gate.includes('circle_messages_insert_non_anonymous'));
assert.ok(gate.includes('posts_select_non_anonymous'));
assert.ok(gate.includes('comments_select_non_anonymous'));
assert.ok(gate.includes('not public.neis_is_anonymous_post(post_id)'));
assert.ok(gate.includes('not public.neis_is_anonymous_comment(comment_id)'));
assert.ok(gate.includes('not public.neis_is_anonymous_circle_message(circle_message_id)'));
assert.ok(gate.includes('function public.neis_anonymous_my_membership()'));
assert.ok(gate.includes('function public.neis_anonymous_join()'));
assert.ok(gate.includes('function public.neis_anonymous_leave()'));
assert.ok(gate.includes('function public.neis_anonymous_member_count()'));
assert.ok(!gate.includes('returns table(circle_id uuid, user_id uuid'));
assert.ok(guards.includes("raise exception 'anonymous_safe_api_required'"));
assert.ok(guards.includes('when (not public.neis_is_anonymous_circle(new.circle_id))'));
assert.ok(guards.includes('not public.neis_is_anonymous_post(new.post_id)'));
assert.ok(guards.includes('not public.neis_is_anonymous_circle_message(new.circle_message_id)'));
console.log('Anonymous raw-data RLS and legacy RPC/notification guards passed.');
