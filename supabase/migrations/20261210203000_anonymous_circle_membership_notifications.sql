begin;

-- The legacy membership notification SECURITY DEFINER trigger includes the
-- actor UUID and real profile name in membership_request notifications. Keep
-- the legacy function for ordinary Circles, but never invoke it for Anonymous.
drop trigger if exists circle_members_notify_email_activity on public.circle_members;
drop trigger if exists circle_members_notify_email_activity_insert on public.circle_members;
drop trigger if exists circle_members_notify_email_activity_update on public.circle_members;
drop trigger if exists circle_members_notify_email_activity_delete on public.circle_members;

create trigger circle_members_notify_email_activity_insert
after insert on public.circle_members
for each row
when (not public.neis_is_anonymous_circle(new.circle_id))
execute function public.notify_circle_membership_change();

create trigger circle_members_notify_email_activity_update
after update of status on public.circle_members
for each row
when (not public.neis_is_anonymous_circle(new.circle_id))
execute function public.notify_circle_membership_change();

create trigger circle_members_notify_email_activity_delete
after delete on public.circle_members
for each row
when (not public.neis_is_anonymous_circle(old.circle_id))
execute function public.notify_circle_membership_change();

commit;
