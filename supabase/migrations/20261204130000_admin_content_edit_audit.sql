begin;
create table if not exists public.admin_content_edit_audit (
  id bigint generated always as identity primary key,
  content_type text not null,
  content_id text not null,
  content_owner_id uuid,
  editor_id uuid not null,
  reason text not null check (char_length(btrim(reason)) between 5 and 500),
  old_values jsonb not null,
  new_values jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists admin_content_edit_audit_target_idx on public.admin_content_edit_audit(content_type,content_id,created_at desc);
create index if not exists admin_content_edit_audit_editor_idx on public.admin_content_edit_audit(editor_id,created_at desc);
alter table public.admin_content_edit_audit enable row level security;
revoke all on public.admin_content_edit_audit from public,anon,authenticated;

create or replace function public.prevent_admin_content_edit_audit_mutation()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin raise exception 'admin_content_edit_audit_is_immutable' using errcode='42501'; end;
$$;
revoke all on function public.prevent_admin_content_edit_audit_mutation() from public,anon,authenticated;
drop trigger if exists admin_content_edit_audit_immutable on public.admin_content_edit_audit;
create trigger admin_content_edit_audit_immutable before update or delete on public.admin_content_edit_audit
for each row execute function public.prevent_admin_content_edit_audit_mutation();

-- Suppress only the member-facing comment-edit notifications during this admin RPC.
drop trigger if exists comments_notify_edit on public.comments;
create trigger comments_notify_edit after update of body on public.comments
for each row when (
  old.body is distinct from new.body
  and current_setting('app.neis_admin_content_moderation_edit',true) is distinct from 'on'
) execute function public.notify_post_comment_edit();

drop trigger if exists article_comments_notify_edit on public.article_comments;
create trigger article_comments_notify_edit after update of body on public.article_comments
for each row when (
  old.body is distinct from new.body
  and current_setting('app.neis_admin_content_moderation_edit',true) is distinct from 'on'
) execute function public.notify_article_comment_edit();

-- Preserve public updated_at / "edited" markers during administrator moderation edits.
create or replace function public.touch_article_comment()
returns trigger language plpgsql set search_path=public as $$
begin
  if new.article_id<>old.article_id or new.author_id<>old.author_id
     or new.parent_id is distinct from old.parent_id then
    raise exception 'article_comment_relationships_are_immutable';
  end if;
  if current_setting('app.neis_admin_content_moderation_edit',true)='on' then new.updated_at:=old.updated_at;
  else new.updated_at:=now(); end if;
  return new;
end;
$$;
revoke all on function public.touch_article_comment() from public,anon,authenticated;

create or replace function public.set_opportunity_updated_at()
returns trigger language plpgsql set search_path=public as $$
begin
  if current_setting('app.neis_admin_content_moderation_edit',true)='on' then new.updated_at:=old.updated_at;
  else new.updated_at:=now(); end if;
  return new;
end;
$$;
revoke all on function public.set_opportunity_updated_at() from public,anon,authenticated;

create or replace function public.touch_study_updated_at()
returns trigger language plpgsql set search_path=public as $$
begin
  if current_setting('app.neis_admin_content_moderation_edit',true)='on' then new.updated_at:=old.updated_at;
  else new.updated_at:=now(); end if;
  return new;
end;
$$;
revoke all on function public.touch_study_updated_at() from public,anon,authenticated;

create or replace function public.admin_moderate_content_edit(
  content_type_input text, content_id_input text, changes_input jsonb, reason_input text
)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth
as $$
declare
  v_type text:=lower(btrim(coalesce(content_type_input,'')));
  v_id text:=btrim(coalesce(content_id_input,''));
  v_reason text:=btrim(coalesce(reason_input,''));
  v_allowed text[];
  v_old jsonb;
  v_new jsonb;
  v_owner uuid;
  v_old_values jsonb;
  v_new_values jsonb;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'administrator_required' using errcode='42501';
  end if;
  if v_id='' or length(v_id)>100 then raise exception 'invalid_content_id' using errcode='22023'; end if;
  if length(v_reason)<5 or length(v_reason)>500 then raise exception 'admin_edit_reason_required' using errcode='22023'; end if;
  if changes_input is null or jsonb_typeof(changes_input)<>'object' or changes_input='{}'::jsonb then
    raise exception 'admin_edit_changes_required' using errcode='22023';
  end if;

  case v_type
    when 'post' then v_allowed:=array['title','body','tags','link_button_label','link_button_url','youtube_url'];
    when 'reply' then v_allowed:=array['body'];
    when 'article' then v_allowed:=array['title_en','title_ar','excerpt_en','excerpt_ar','category','tags'];
    when 'article comment' then v_allowed:=array['body'];
    when 'gallery' then v_allowed:=array['caption_en','caption_ar','tags','category'];
    when 'opportunity' then v_allowed:=array['title','description','opportunity_type','organization','location','external_url','deadline','start_date','end_date','status'];
    when 'study resource' then v_allowed:=array['title','description','subject','unit','lesson','external_url','resource_type','language'];
    else raise exception 'unsupported_admin_edit_type' using errcode='22023';
  end case;
  if exists(select 1 from jsonb_object_keys(changes_input) as item(key) where not (item.key=any(v_allowed))) then
    raise exception 'admin_edit_field_not_allowed' using errcode='22023';
  end if;
  if changes_input ? 'tags' and jsonb_typeof(changes_input->'tags')<>'array' then
    raise exception 'admin_edit_tags_must_be_array' using errcode='22023';
  end if;

  if v_type='post' then
    select to_jsonb(p),p.author_id into v_old,v_owner from public.posts p where p.id=v_id::uuid for update;
    if not found then raise exception 'admin_edit_content_not_found' using errcode='P0002'; end if;
    if changes_input ? 'title' and length(btrim(changes_input->>'title')) not between 3 and 140 then raise exception 'invalid_post_title' using errcode='22023'; end if;
    if changes_input ? 'body' and length(btrim(changes_input->>'body')) not between 1 and 6000 then raise exception 'invalid_post_body' using errcode='22023'; end if;
    if changes_input ? 'link_button_label' and length(coalesce(changes_input->>'link_button_label',''))>36 then raise exception 'invalid_post_link_label' using errcode='22023'; end if;
    if changes_input ? 'link_button_url' and coalesce(changes_input->>'link_button_url','')<>'' and changes_input->>'link_button_url' !~* '^https://[^[:space:]]+$' then raise exception 'invalid_post_link_url' using errcode='22023'; end if;
    if changes_input ? 'youtube_url' and coalesce(changes_input->>'youtube_url','')<>'' and changes_input->>'youtube_url' !~* '^https://[^[:space:]]+$' then raise exception 'invalid_post_video_url' using errcode='22023'; end if;
    if (changes_input ? 'link_button_label' or changes_input ? 'link_button_url')
       and coalesce(case when changes_input ? 'link_button_label' then btrim(changes_input->>'link_button_label') else v_old->>'link_button_label' end,'')<>''
       and coalesce(case when changes_input ? 'link_button_url' then btrim(changes_input->>'link_button_url') else v_old->>'link_button_url' end,'')='' then
      raise exception 'post_link_label_requires_url' using errcode='22023';
    end if;
    if (changes_input ? 'link_button_label' or changes_input ? 'link_button_url')
       and coalesce(case when changes_input ? 'link_button_label' then btrim(changes_input->>'link_button_label') else v_old->>'link_button_label' end,'')=''
       and coalesce(case when changes_input ? 'link_button_url' then btrim(changes_input->>'link_button_url') else v_old->>'link_button_url' end,'')<>'' then
      raise exception 'post_link_url_requires_label' using errcode='22023';
    end if;
    perform set_config('app.neis_admin_content_moderation_edit','on',true);
    update public.posts p set
      title=case when changes_input ? 'title' then btrim(changes_input->>'title') else p.title end,
      body=case when changes_input ? 'body' then btrim(changes_input->>'body') else p.body end,
      tags=case when changes_input ? 'tags' then coalesce(array(select btrim(value) from jsonb_array_elements_text(changes_input->'tags') with ordinality e(value,position) where btrim(value)<>'' order by position limit 8),'{}'::text[]) else p.tags end,
      link_button_label=case when changes_input ? 'link_button_label' then btrim(coalesce(changes_input->>'link_button_label','')) else p.link_button_label end,
      link_button_url=case when changes_input ? 'link_button_url' then btrim(coalesce(changes_input->>'link_button_url','')) else p.link_button_url end,
      youtube_url=case when changes_input ? 'youtube_url' then btrim(coalesce(changes_input->>'youtube_url','')) else p.youtube_url end
    where p.id=v_id::uuid returning to_jsonb(p) into v_new;

  elsif v_type='reply' then
    select to_jsonb(c),c.author_id into v_old,v_owner from public.comments c where c.id=v_id::uuid for update;
    if not found then raise exception 'admin_edit_content_not_found' using errcode='P0002'; end if;
    if length(btrim(coalesce(changes_input->>'body','')))<1 or length(changes_input->>'body')>4000 then raise exception 'invalid_comment_body' using errcode='22023'; end if;
    perform set_config('app.neis_admin_content_moderation_edit','on',true);
    update public.comments c set body=btrim(changes_input->>'body') where c.id=v_id::uuid returning to_jsonb(c) into v_new;

  elsif v_type='article' then
    select to_jsonb(a),a.author_id into v_old,v_owner from public.articles a where a.id=v_id::bigint for update;
    if not found then raise exception 'admin_edit_content_not_found' using errcode='P0002'; end if;
    if changes_input ? 'title_en' and length(coalesce(changes_input->>'title_en',''))>180 then raise exception 'invalid_article_title' using errcode='22023'; end if;
    if changes_input ? 'title_ar' and length(coalesce(changes_input->>'title_ar',''))>180 then raise exception 'invalid_article_title' using errcode='22023'; end if;
    if changes_input ? 'excerpt_en' and length(coalesce(changes_input->>'excerpt_en',''))>1200 then raise exception 'invalid_article_excerpt' using errcode='22023'; end if;
    if changes_input ? 'excerpt_ar' and length(coalesce(changes_input->>'excerpt_ar',''))>1200 then raise exception 'invalid_article_excerpt' using errcode='22023'; end if;
    if changes_input ? 'category' and length(coalesce(changes_input->>'category',''))>80 then raise exception 'invalid_article_category' using errcode='22023'; end if;
    perform set_config('app.neis_admin_content_moderation_edit','on',true);
    update public.articles a set
      title_en=case when changes_input ? 'title_en' then btrim(coalesce(changes_input->>'title_en','')) else a.title_en end,
      title_ar=case when changes_input ? 'title_ar' then btrim(coalesce(changes_input->>'title_ar','')) else a.title_ar end,
      excerpt_en=case when changes_input ? 'excerpt_en' then btrim(coalesce(changes_input->>'excerpt_en','')) else a.excerpt_en end,
      excerpt_ar=case when changes_input ? 'excerpt_ar' then btrim(coalesce(changes_input->>'excerpt_ar','')) else a.excerpt_ar end,
      category=case when changes_input ? 'category' then btrim(coalesce(changes_input->>'category','')) else a.category end,
      tags=case when changes_input ? 'tags' then coalesce(array(select btrim(value) from jsonb_array_elements_text(changes_input->'tags') with ordinality e(value,position) where btrim(value)<>'' order by position limit 12),'{}'::text[]) else a.tags end
    where a.id=v_id::bigint returning to_jsonb(a) into v_new;

  elsif v_type='article comment' then
    select to_jsonb(c),c.author_id into v_old,v_owner from public.article_comments c where c.id=v_id::uuid for update;
    if not found then raise exception 'admin_edit_content_not_found' using errcode='P0002'; end if;
    if length(btrim(coalesce(changes_input->>'body','')))<1 or length(changes_input->>'body')>4000 then raise exception 'invalid_comment_body' using errcode='22023'; end if;
    perform set_config('app.neis_admin_content_moderation_edit','on',true);
    update public.article_comments c set body=btrim(changes_input->>'body') where c.id=v_id::uuid returning to_jsonb(c) into v_new;

  elsif v_type='gallery' then
    select to_jsonb(g),g.author_id into v_old,v_owner from public.gallery_items g where g.id=v_id::bigint for update;
    if not found then raise exception 'admin_edit_content_not_found' using errcode='P0002'; end if;
    if changes_input ? 'caption_en' and length(coalesce(changes_input->>'caption_en',''))>2000 then raise exception 'invalid_gallery_caption' using errcode='22023'; end if;
    if changes_input ? 'caption_ar' and length(coalesce(changes_input->>'caption_ar',''))>2000 then raise exception 'invalid_gallery_caption' using errcode='22023'; end if;
    if changes_input ? 'category' and changes_input->>'category' not in ('photograph','art') then raise exception 'invalid_gallery_category' using errcode='22023'; end if;
    perform set_config('app.neis_admin_content_moderation_edit','on',true);
    update public.gallery_items g set
      caption_en=case when changes_input ? 'caption_en' then btrim(coalesce(changes_input->>'caption_en','')) else g.caption_en end,
      caption_ar=case when changes_input ? 'caption_ar' then btrim(coalesce(changes_input->>'caption_ar','')) else g.caption_ar end,
      category=case when changes_input ? 'category' then changes_input->>'category' else g.category end,
      tags=case when changes_input ? 'tags' then coalesce(array(select btrim(value) from jsonb_array_elements_text(changes_input->'tags') with ordinality e(value,position) where btrim(value)<>'' order by position limit 8),'{}'::text[]) else g.tags end
    where g.id=v_id::bigint returning to_jsonb(g) into v_new;

  elsif v_type='opportunity' then
    select to_jsonb(o),o.author_id into v_old,v_owner from public.opportunities o where o.id=v_id::uuid for update;
    if not found then raise exception 'admin_edit_content_not_found' using errcode='P0002'; end if;
    if changes_input ? 'title' and length(btrim(changes_input->>'title')) not between 3 and 180 then raise exception 'invalid_opportunity_title' using errcode='22023'; end if;
    if changes_input ? 'description' and length(btrim(changes_input->>'description')) not between 10 and 10000 then raise exception 'invalid_opportunity_description' using errcode='22023'; end if;
    if changes_input ? 'organization' and length(btrim(changes_input->>'organization')) not between 2 and 180 then raise exception 'invalid_opportunity_organization' using errcode='22023'; end if;
    if changes_input ? 'location' and length(btrim(changes_input->>'location')) not between 2 and 180 then raise exception 'invalid_opportunity_location' using errcode='22023'; end if;
    if changes_input ? 'status' and changes_input->>'status' not in ('open','closed') then raise exception 'invalid_opportunity_status' using errcode='22023'; end if;
    if changes_input ? 'opportunity_type' and changes_input->>'opportunity_type' not in ('Volunteering','Internship','Scholarship','Event','Competition','Course','Other') then raise exception 'invalid_opportunity_type' using errcode='22023'; end if;
    if changes_input ? 'external_url' and coalesce(changes_input->>'external_url','')<>'' and changes_input->>'external_url' !~* '^https?://[^[:space:]]+$' then raise exception 'invalid_opportunity_url' using errcode='22023'; end if;
    perform set_config('app.neis_admin_content_moderation_edit','on',true);
    update public.opportunities o set
      title=case when changes_input ? 'title' then btrim(changes_input->>'title') else o.title end,
      description=case when changes_input ? 'description' then btrim(changes_input->>'description') else o.description end,
      opportunity_type=case when changes_input ? 'opportunity_type' then changes_input->>'opportunity_type' else o.opportunity_type end,
      organization=case when changes_input ? 'organization' then btrim(changes_input->>'organization') else o.organization end,
      location=case when changes_input ? 'location' then btrim(changes_input->>'location') else o.location end,
      external_url=case when changes_input ? 'external_url' then nullif(btrim(changes_input->>'external_url'),'') else o.external_url end,
      deadline=case when changes_input ? 'deadline' then nullif(changes_input->>'deadline','')::date else o.deadline end,
      start_date=case when changes_input ? 'start_date' then nullif(changes_input->>'start_date','')::date else o.start_date end,
      end_date=case when changes_input ? 'end_date' then nullif(changes_input->>'end_date','')::date else o.end_date end,
      status=case when changes_input ? 'status' then changes_input->>'status' else o.status end
    where o.id=v_id::uuid returning to_jsonb(o) into v_new;

  elsif v_type='study resource' then
    select to_jsonb(s),s.author_id into v_old,v_owner from public.study_resources s where s.id=v_id::uuid for update;
    if not found then raise exception 'admin_edit_content_not_found' using errcode='P0002'; end if;
    if changes_input ? 'title' and length(btrim(changes_input->>'title')) not between 3 and 180 then raise exception 'invalid_study_title' using errcode='22023'; end if;
    if changes_input ? 'description' and length(coalesce(changes_input->>'description',''))>3000 then raise exception 'invalid_study_description' using errcode='22023'; end if;
    if changes_input ? 'subject' and length(btrim(changes_input->>'subject')) not between 2 and 100 then raise exception 'invalid_study_subject' using errcode='22023'; end if;
    if changes_input ? 'unit' and length(btrim(changes_input->>'unit')) not between 1 and 120 then raise exception 'invalid_study_unit' using errcode='22023'; end if;
    if changes_input ? 'lesson' and length(btrim(changes_input->>'lesson')) not between 1 and 160 then raise exception 'invalid_study_lesson' using errcode='22023'; end if;
    if changes_input ? 'resource_type' and changes_input->>'resource_type' not in ('document','pdf','video','website','presentation','other') then raise exception 'invalid_study_resource_type' using errcode='22023'; end if;
    if changes_input ? 'language' and changes_input->>'language' not in ('en','ar','both','other') then raise exception 'invalid_study_language' using errcode='22023'; end if;
    if changes_input ? 'external_url' and changes_input->>'external_url' !~* '^https?://[^[:space:]]+$' then raise exception 'invalid_study_resource_url' using errcode='22023'; end if;
    perform set_config('app.neis_admin_content_moderation_edit','on',true);
    update public.study_resources s set
      title=case when changes_input ? 'title' then btrim(changes_input->>'title') else s.title end,
      description=case when changes_input ? 'description' then coalesce(changes_input->>'description','') else s.description end,
      subject=case when changes_input ? 'subject' then btrim(changes_input->>'subject') else s.subject end,
      unit=case when changes_input ? 'unit' then btrim(changes_input->>'unit') else s.unit end,
      lesson=case when changes_input ? 'lesson' then btrim(changes_input->>'lesson') else s.lesson end,
      external_url=case when changes_input ? 'external_url' then btrim(changes_input->>'external_url') else s.external_url end,
      resource_type=case when changes_input ? 'resource_type' then changes_input->>'resource_type' else s.resource_type end,
      language=case when changes_input ? 'language' then changes_input->>'language' else s.language end
    where s.id=v_id::uuid returning to_jsonb(s) into v_new;
  end if;

  select coalesce(jsonb_object_agg(k.key,v_old->k.key),'{}'::jsonb) into v_old_values
    from jsonb_object_keys(changes_input) as k(key);
  select coalesce(jsonb_object_agg(k.key,v_new->k.key),'{}'::jsonb) into v_new_values
    from jsonb_object_keys(changes_input) as k(key);
  if v_old_values is not distinct from v_new_values then
    return jsonb_build_object('updated',false,'content_type',v_type,'content_id',v_id,'updated_row',v_new);
  end if;
  insert into public.admin_content_edit_audit(content_type,content_id,content_owner_id,editor_id,reason,old_values,new_values)
  values(v_type,v_id,v_owner,auth.uid(),v_reason,v_old_values,v_new_values);
  return jsonb_build_object('updated',true,'content_type',v_type,'content_id',v_id,'updated_row',v_new);
end;
$$;

create or replace function public.admin_content_edit_history(
  content_type_input text, content_id_input text, limit_input integer default 20
)
returns table(edit_id bigint,content_type text,content_id text,content_owner_id uuid,editor_id uuid,editor_name text,reason text,old_values jsonb,new_values jsonb,created_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public,auth
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'administrator_required' using errcode='42501';
  end if;
  return query
  select a.id,a.content_type,a.content_id,a.content_owner_id,a.editor_id,
         coalesce(nullif(p.full_name,''),nullif(p.username,''),'Administrator'),
         a.reason,a.old_values,a.new_values,a.created_at
  from public.admin_content_edit_audit a
  left join public.profiles p on p.id=a.editor_id
  where a.content_type=lower(btrim(content_type_input)) and a.content_id=btrim(content_id_input)
  order by a.created_at desc,a.id desc
  limit greatest(1,least(coalesce(limit_input,20),50));
end;
$$;
revoke all on function public.admin_moderate_content_edit(text,text,jsonb,text) from public,anon;
revoke all on function public.admin_content_edit_history(text,text,integer) from public,anon;
grant execute on function public.admin_moderate_content_edit(text,text,jsonb,text) to authenticated;
grant execute on function public.admin_content_edit_history(text,text,integer) to authenticated;
commit;
