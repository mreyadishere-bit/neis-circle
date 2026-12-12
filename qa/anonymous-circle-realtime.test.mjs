import assert from 'node:assert/strict';
import fs from 'node:fs';
import pathModule from 'node:path';

const root=process.cwd();
const migrationPath=pathModule.join(root,'supabase','migrations','20261210202000_anonymous_circle_private_realtime.sql');
const privacyPath=pathModule.join(root,'supabase','migrations','20261210150000_anonymous_circle_raw_data_privacy_gate.sql');
const socialPath=pathModule.join(root,'scripts','05-social.js');
const migration=fs.readFileSync(migrationPath,'utf8');
const privacy=fs.readFileSync(privacyPath,'utf8');
const social=fs.readFileSync(socialPath,'utf8');
const safeChatPath=pathModule.join(root,'supabase','migrations','20261210170000_anonymous_circle_safe_chat_api.sql');
const safeChat=fs.readFileSync(safeChatPath,'utf8');
const membershipGuardPath=pathModule.join(root,'supabase','migrations','20261210203000_anonymous_circle_membership_notifications.sql');
const membershipGuard=fs.readFileSync(membershipGuardPath,'utf8');
const notificationGuardPath=pathModule.join(root,'supabase','migrations','20261210160000_anonymous_circle_rpc_and_notification_guards.sql');
const notificationGuard=fs.readFileSync(notificationGuardPath,'utf8');
const backfillPath=pathModule.join(root,'supabase','migrations','20261210180000_anonymous_circle_historical_alias_backfill.sql');
const backfill=fs.readFileSync(backfillPath,'utf8');
const deletionMigrationPath=pathModule.join(root,'supabase','migrations','20261212130000_anonymous_circle_deleted_messages_hidden.sql');
const deletionMigration=fs.readFileSync(deletionMigrationPath,'utf8');

assert.match(migration,/to_regclass\('realtime\.messages'\)/,'Migration must verify the managed Realtime table before creating policies.');
assert.match(migration,/to_regprocedure\('realtime\.send\(jsonb,text,text,boolean\)'\)/,'Migration must verify the expected private Broadcast function signature.');
assert.match(migration,/create policy neis_anonymous_chat_topics_require_membership[\s\S]*?as restrictive[\s\S]*?for select to authenticated/i,'A restrictive topic guard must prevent other permissive Realtime policies from opening Anonymous topics.');
assert.match(migration,/realtime\.topic\(\) not like 'neis:anonymous-circle:%'/,'The restrictive guard must be limited to the reserved Anonymous topic namespace.');
assert.match(migration,/create policy neis_anonymous_chat_broadcast_read[\s\S]*?extension='broadcast'[\s\S]*?neis_anonymous_chat_realtime_allowed\(\)/i,'Only eligible members may receive Anonymous Broadcast events.');
assert.match(migration,/cm\.status in \('active','muted'\)/,'Realtime authorization must require an active or muted member row.');
assert.match(migration,/i\.circle_id=c\.id and i\.user_id=auth\.uid\(\)/,'Realtime authorization must require the caller’s assigned alias.');
assert.match(migration,/realtime\.send\([\s\S]*?jsonb_build_object\('kind','refresh'\)[\s\S]*?'anonymous_chat_changed'[\s\S]*?'neis:anonymous-circle:'[\s\S]*?true[\s\S]*?\)/,'Database triggers must send a private, generic refresh signal.');
const payload=migration.match(/perform\s+realtime\.send\(([\s\S]*?)\);/i)?.[1]||'';
assert.ok(payload,'Private Broadcast payload must be present.');
assert.doesNotMatch(payload,/sender_id|user_id|profile|anonymous_id/i,'Realtime payload must never contain identity fields or alias mappings.');
assert.match(migration,/after insert or update or delete on public\.circle_messages/i,'Message changes must trigger the generic Broadcast.');
assert.match(migration,/after insert or delete on public\.message_reactions/i,'Reaction changes must trigger the generic Broadcast.');
assert.match(migration,/after insert or update or delete on public\.circle_members/i,'Membership changes must trigger the generic Broadcast.');
assert.match(migration,/after insert or delete on public\.circle_anonymous_identities/i,'Identity assignment/removal must refresh subscribed members.');
assert.doesNotMatch(migration,/alter table\s+realtime\.messages\s+enable row level security/i,'Supabase manages RLS on realtime.messages; do not alter it.');

assert.match(privacy,/create policy posts_select_non_anonymous\s+on public\.posts for select to authenticated/i,'Posts must preserve authenticated-only reading.');
assert.match(privacy,/create policy comments_select_non_anonymous\s+on public\.comments for select to authenticated/i,'Comments must preserve authenticated-only reading.');
assert.match(privacy,/create policy "comment likes read"\s+on public\.comment_likes for select to authenticated/i,'Comment-like reads must not be expanded to anon.');
assert.match(privacy,/comments_update_non_anonymous[\s\S]*?using \(\(author_id=auth\.uid\(\) or public\.is_admin\(\)\)/i,'Ordinary-circle admin comment editing must remain available.');
assert.match(privacy,/circle_messages_select_non_anonymous[\s\S]*?cm\.status in \('active','muted'\)/i,'Ordinary Circle message reads must remain scoped to active or muted members.');
assert.doesNotMatch(privacy,/create policy circle_messages_update_non_anonymous/i,'Raw Circle message updates must go through the existing permission-checking RPCs.');
assert.doesNotMatch(privacy,/create policy circle_messages_delete_non_anonymous/i,'Raw Circle message deletes must go through the existing soft-delete RPC.');
assert.match(privacy,/create policy "circle members read message reactions"[\s\S]*?cm\.status in \('active','muted'\)/i,'Reaction reads must preserve the original active/muted membership rule.');
assert.match(privacy,/create policy "circle members react to messages"[\s\S]*?cm\.status='active'/i,'Reaction writes must preserve the original active-member rule.');

assert.match(social,/sb\.channel\(topic,\{config:\{private:true\}\}\)/,'Anonymous chat must subscribe to a private channel.');
assert.match(social,/\.on\('broadcast',\{event:'anonymous_chat_changed'\}/,'Anonymous chat must listen only for the generic refresh event.');
assert.match(social,/loadAnonymousChatHistory\(true\)/,'Realtime notifications must refresh through the alias-projected RPC.');
assert.match(social,/anonymousChatPollTimer=setInterval\([\s\S]*?15000\)/,'Polling must remain a low-frequency fallback while private Realtime is unavailable.');
assert.match(social,/function stopAnonymousChatRealtime\(\)/,'Anonymous Realtime must have an explicit lifecycle cleanup.');
assert.doesNotMatch(social,/startAnonymousChatPolling|anonymousChatPollTimer=setInterval\([\s\S]*?8000\)/,'Anonymous chat must not retain the old 8-second always-on polling loop.');

const migrations=fs.readdirSync(pathModule.join(root,'supabase','migrations')).filter(name=>/^\d+_.+\.sql$/.test(name));
const versions=new Map();
for(const name of migrations){
 const version=name.split('_',1)[0];
 versions.set(version,[...(versions.get(version)||[]),name]);
}
const duplicates=[...versions.entries()].filter(([,files])=>files.length>1);
assert.deepEqual(duplicates,[],'Every Supabase migration must have a unique numeric version.');


assert.match(safeChat,/neis_anonymous_chat_delete[\s\S]*?if not public\.is_admin\(\) and not exists\([\s\S]*?join public\.circle_anonymous_identities i[\s\S]*?cm\.status in \('active','muted'\)/i,'Removed non-admin members must not retain Anonymous message delete privileges.');
assert.match(safeChat,/neis_anonymous_chat_toggle_reaction[\s\S]*?join public\.circle_anonymous_identities i[\s\S]*?cm\.status='active'/i,'Reactions require an active member with an assigned alias.');
assert.match(safeChat,/neis_anonymous_chat_pin[\s\S]*?join public\.circle_anonymous_identities i[\s\S]*?cm\.status='active'/i,'Pin privileges require an active aliased Circle admin.');
assert.match(safeChat,/neis_anonymous_chat_unpin[\s\S]*?join public\.circle_anonymous_identities i[\s\S]*?cm\.status='active'/i,'Unpin privileges require an active aliased Circle admin.');

assert.match(deletionMigration,/where cm\.circle_id=target_circle[\s\S]*?and cm\.deleted_at is null/i,'Anonymous history must exclude retained deleted-message tombstones before applying its limit.');
assert.match(deletionMigration,/return jsonb_build_object\('id',p_message_id,'deleted',true\)/i,'Anonymous delete must return only a minimal acknowledgement, not a deleted-message bubble payload.');
assert.match(deletionMigration,/set body='\[deleted\]',deleted_at=now\(\)/i,'The database may retain the standard internal tombstone while the chat API hides it.');
assert.doesNotMatch(deletionMigration,/delete from public\.circle_messages/i,'Message deletion must keep the existing retained-row behavior and avoid destructive row removal.');
assert.match(social,/function removeAnonymousChatActionMessage\(id\)[\s\S]*?state\.anonymousChatMessages=\(state\.anonymousChatMessages\|\|\[\]\)\.filter\(message=>String\(message\.id\)!==key\)/i,'Deleting a message must remove it from local Anonymous chat state.');



assert.match(membershipGuard,/after insert on public\.circle_members[\s\S]*?when \(not public\.neis_is_anonymous_circle\(new\.circle_id\)\)[\s\S]*?execute function public\.notify_circle_membership_change\(\)/i,'Anonymous membership insert must not generate identity-bearing membership requests.');
assert.match(membershipGuard,/after update of status on public\.circle_members[\s\S]*?when \(not public\.neis_is_anonymous_circle\(new\.circle_id\)\)[\s\S]*?execute function public\.notify_circle_membership_change\(\)/i,'Anonymous membership status changes must not generate legacy notifications.');
assert.match(membershipGuard,/after delete on public\.circle_members[\s\S]*?when \(not public\.neis_is_anonymous_circle\(old\.circle_id\)\)[\s\S]*?execute function public\.notify_circle_membership_change\(\)/i,'Anonymous membership removal must not generate legacy notifications.');
assert.match(privacy,/delete from public\.email_notification_outbox e[\s\S]*?e\.event_key='notification:'[\s\S]*?n\.entity_id=public\.neis_anonymous_circle_id\(\)::text[\s\S]*?e\.status in \('pending','failed','sending'\)/i,'Queued membership emails for Anonymous must be removed without deleting delivered email history.');
assert.match(privacy,/n\.entity_type='circle'[\s\S]*?n\.entity_id=public\.neis_anonymous_circle_id\(\)::text[\s\S]*?n\.type in \('membership_request','membership_accepted','membership_updated','membership_rejected','new_circle'\)/i,'Legacy in-app membership and new-Circle notifications for Anonymous must be purged.');
assert.match(privacy,/n\.entity_type='meeting'[\s\S]*?from public\.circle_meetings m[\s\S]*?public\.neis_is_anonymous_circle\(m\.circle_id\)/i,'Legacy meeting notifications for Anonymous must be purged.');
assert.match(backfill,/o\.status in \('pending','failed','sending'\)/i,'Anonymous cleanup must preserve delivered email history.');


assert.match(notificationGuard,/message_reactions_notify_owner_delete[\s\S]*?after delete on public\.message_reactions[\s\S]*?old\.dm_message_id is not null or not public\.neis_is_anonymous_circle_message\(old\.circle_message_id\)[\s\S]*?execute function public\.notify_message_reaction\(\)/i,'Reaction removal notifications must keep working in DMs and ordinary Circles while skipping Anonymous.');
assert.match(notificationGuard,/reactions_notify_post_owner[\s\S]*?when \(not public\.neis_is_anonymous_post\(new\.post_id\)\)[\s\S]*?execute function public\.notify_post_reaction\(\)/i,'Post-reaction notifications must be suppressed for Anonymous posts.');
assert.match(notificationGuard,/reactions_enqueue_author_like_email[\s\S]*?when \(not public\.neis_is_anonymous_post\(new\.post_id\)\)[\s\S]*?execute function public\.enqueue_public_post_like_email\(\)/i,'Post-reaction email notifications must be suppressed for Anonymous posts.');
assert.match(notificationGuard,/comment_likes_notify[\s\S]*?when \(not public\.neis_is_anonymous_comment\(new\.comment_id\)\)[\s\S]*?execute function public\.notify_comment_like_interaction\(\)/i,'Comment-like notifications must be suppressed for Anonymous comments.');
assert.match(notificationGuard,/comment_creator_hearts_notify[\s\S]*?when \(not public\.neis_is_anonymous_comment\(new\.comment_id\)\)[\s\S]*?execute function public\.notify_comment_creator_heart_interaction\(\)/i,'Creator-heart notifications must be suppressed for Anonymous comments.');


assert.match(notificationGuard,/circles_broadcast_new_content[\s\S]*?when \(coalesce\(lower\(btrim\(new\.name\)\),''\) <> 'anonymous'\)[\s\S]*?execute function public\.broadcast_new_circle\(\)/i,'Creating the reserved Anonymous Circle must not broadcast its owner identity.');
assert.match(notificationGuard,/circle_meetings_broadcast_new_content[\s\S]*?when \(not public\.neis_is_anonymous_circle\(new\.circle_id\)\)[\s\S]*?execute function public\.broadcast_new_meeting\(\)/i,'Meeting broadcasts must not run for Anonymous.');

const membershipFix=fs.readFileSync(pathModule.join(root,'supabase','migrations','20261211160000_anonymous_circle_membership_and_safe_notifications.sql'),'utf8');
assert.ok(membershipFix.includes('drop function if exists public.neis_anonymous_my_membership()'),'The migration must explicitly drop the legacy return contract before replacing it.');
assert.match(membershipFix,/left join public\.circle_anonymous_identities[\s\S]*?cm\.status in \('active','muted'\)/i,'A self-membership check must not require an alias row to recognize a joined user.');
assert.match(membershipFix,/if member_status is null then[\s\S]*?'is_member',false[\s\S]*?end if;[\s\S]*?'is_member',true[\s\S]*?'role',member_role[\s\S]*?'anonymous_id',own_alias/i,'Only a missing membership row may return is_member=false; the alias may be null.');
assert.doesNotMatch(membershipFix,/member_status is null or own_alias is null/i,'A missing alias must not be mistaken for missing membership.');
assert.match(membershipFix,/create trigger circle_messages_notify_anonymous_members[\s\S]*?when \(public\.neis_is_anonymous_circle\(new\.circle_id\)\)[\s\S]*?execute function public\.notify_anonymous_circle_chat_message\(\)/i,'Anonymous messages must use their own safe notification trigger.');
const safeNotification=membershipFix.slice(membershipFix.indexOf('create or replace function public.notify_anonymous_circle_chat_message'),membershipFix.indexOf('$function$;',membershipFix.indexOf('create or replace function public.notify_anonymous_circle_chat_message')));
assert.match(safeNotification,/user_id,type,title,body,entity_type,entity_id,route/i,'Safe notifications must retain standard Circle message routing.');
assert.match(safeNotification,/'New message in Anonymous'[\s\S]*?'A new anonymous message is waiting\.'/i,'The notification copy must be generic and identity-free.');
assert.doesNotMatch(safeNotification,/actor_id|new\.body|profiles|anonymous_id|sender_name/i,'The notification must not disclose sender identity or message contents.');

assert.match(safeChat,/revoke all on function public\.neis_anonymous_my_membership\(\) from public,anon[\s\S]*?grant execute on function public\.neis_anonymous_my_membership\(\) to authenticated/i,'Self-membership check must be authenticated-only.');
assert.match(social,/function refreshAnonymousOwnMembership\(\)[\s\S]*?sb\.rpc\('neis_anonymous_my_membership'\)[\s\S]*?own\?\.is_member!==true[\s\S]*?clearAnonymousChatAccess\(circleId\)/i,'Open Anonymous chat must revalidate membership through the self-only RPC and clear itself when removed.');
assert.match(social,/function startAnonymousChatMembershipHeartbeat\(\)[\s\S]*?setInterval\([\s\S]*?25000/i,'Open Anonymous chat must revalidate its own membership periodically.');
assert.match(social,/function clearAnonymousChatAccess\([\s\S]*?state\.anonymousChatMessages=\[\][\s\S]*?state\.anonymousIdentityId='[\s\S]*?stopAnonymousChatRealtime\(\)/i,'Revoked access must clear cached messages, the local alias and the private Realtime channel.');
assert.match(social,/if\(state\.anonymousChatAccessDenied\)return blank/i,'A removed member must not see a stale message list in the still-open Circle view.');
assert.match(social,/if\(!\(state\.view==='circle-detail'&&state.circleTab==='chat'&&activeAnonymousCircle\(\)\)\)window\.NEISAnonymousChatLifecycle\?\.stop\?\.\(\)/i,'The private channel and membership heartbeat must stop when navigating away from Anonymous chat.');
assert.match(social,/window\.NEISAnonymousChatLifecycle\.stop=stopAnonymousChatRealtime/i,'The route cleanup hook must be bound to the actual Anonymous channel lifecycle.');
assert.match(social,/render=function\(\)[\s\S]*?window\.NEISAnonymousChatLifecycle\?\.stop\?\.\(\)/i,'The full render wrapper must use the optional lifecycle hook for isolated browser tests.');

console.log('ANONYMOUS_PRIVATE_REALTIME_AUTHORIZATION=PASS');
console.log('ANONYMOUS_REALTIME_PAYLOAD_CONTAINS_NO_IDENTITY=PASS');
console.log('ANONYMOUS_RAW_READ_SCOPE_AND_MIGRATION_VERSIONS=PASS');
