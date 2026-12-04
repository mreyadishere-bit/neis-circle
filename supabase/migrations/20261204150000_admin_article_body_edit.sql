begin;

create or replace function public.admin_moderate_article_edit(
  article_id_input bigint,
  changes_input jsonb,
  reason_input text
)
returns jsonb
language plpgsql
security definer
set search_path=pg_catalog,public,auth
as $$
declare
  v_id bigint:=article_id_input;
  v_reason text:=btrim(coalesce(reason_input,''));
  v_allowed text[]:=array[
    'title_en','title_ar','excerpt_en','excerpt_ar',
    'content_en','content_ar','category','tags'
  ];
  v_old jsonb;
  v_new jsonb;
  v_owner uuid;
  v_old_values jsonb;
  v_new_values jsonb;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'administrator_required' using errcode='42501';
  end if;
  if v_id is null or v_id<=0 then
    raise exception 'invalid_article_id' using errcode='22023';
  end if;
  if length(v_reason)<5 or length(v_reason)>500 then
    raise exception 'admin_edit_reason_required' using errcode='22023';
  end if;
  if changes_input is null or jsonb_typeof(changes_input)<>'object' or changes_input='{}'::jsonb then
    raise exception 'admin_edit_changes_required' using errcode='22023';
  end if;
  if exists(
    select 1 from jsonb_object_keys(changes_input) as item(key)
    where not (item.key=any(v_allowed))
  ) then
    raise exception 'admin_edit_field_not_allowed' using errcode='22023';
  end if;
  if changes_input ? 'tags' and jsonb_typeof(changes_input->'tags')<>'array' then
    raise exception 'admin_edit_tags_must_be_array' using errcode='22023';
  end if;
  if changes_input ? 'title_en' and length(coalesce(changes_input->>'title_en',''))>180 then
    raise exception 'invalid_article_title' using errcode='22023';
  end if;
  if changes_input ? 'title_ar' and length(coalesce(changes_input->>'title_ar',''))>180 then
    raise exception 'invalid_article_title' using errcode='22023';
  end if;
  if changes_input ? 'excerpt_en' and length(coalesce(changes_input->>'excerpt_en',''))>1200 then
    raise exception 'invalid_article_excerpt' using errcode='22023';
  end if;
  if changes_input ? 'excerpt_ar' and length(coalesce(changes_input->>'excerpt_ar',''))>1200 then
    raise exception 'invalid_article_excerpt' using errcode='22023';
  end if;
  if changes_input ? 'content_en' and length(coalesce(changes_input->>'content_en',''))>50000 then
    raise exception 'invalid_article_content' using errcode='22023';
  end if;
  if changes_input ? 'content_ar' and length(coalesce(changes_input->>'content_ar',''))>50000 then
    raise exception 'invalid_article_content' using errcode='22023';
  end if;
  if changes_input ? 'category' and length(coalesce(changes_input->>'category',''))>80 then
    raise exception 'invalid_article_category' using errcode='22023';
  end if;

  select to_jsonb(a),a.author_id
    into v_old,v_owner
    from public.articles a
   where a.id=v_id
   for update;
  if not found then
    raise exception 'admin_edit_content_not_found' using errcode='P0002';
  end if;

  perform set_config('app.neis_admin_content_moderation_edit','on',true);
  update public.articles a set
    title_en=case when changes_input ? 'title_en' then btrim(coalesce(changes_input->>'title_en','')) else a.title_en end,
    title_ar=case when changes_input ? 'title_ar' then btrim(coalesce(changes_input->>'title_ar','')) else a.title_ar end,
    excerpt_en=case when changes_input ? 'excerpt_en' then btrim(coalesce(changes_input->>'excerpt_en','')) else a.excerpt_en end,
    excerpt_ar=case when changes_input ? 'excerpt_ar' then btrim(coalesce(changes_input->>'excerpt_ar','')) else a.excerpt_ar end,
    content_en=case when changes_input ? 'content_en' then coalesce(changes_input->>'content_en','') else a.content_en end,
    content_ar=case when changes_input ? 'content_ar' then coalesce(changes_input->>'content_ar','') else a.content_ar end,
    category=case when changes_input ? 'category' then btrim(coalesce(changes_input->>'category','')) else a.category end,
    tags=case when changes_input ? 'tags' then coalesce(
      array(
        select btrim(value)
          from jsonb_array_elements_text(changes_input->'tags') with ordinality e(value,position)
         where btrim(value)<>''
         order by position
         limit 12
      ),'{}'::text[]
    ) else a.tags end,
    updated_at=a.updated_at
  where a.id=v_id
  returning to_jsonb(a) into v_new;

  select coalesce(jsonb_object_agg(k.key,v_old->k.key),'{}'::jsonb)
    into v_old_values
    from jsonb_object_keys(changes_input) as k(key);
  select coalesce(jsonb_object_agg(k.key,v_new->k.key),'{}'::jsonb)
    into v_new_values
    from jsonb_object_keys(changes_input) as k(key);

  if v_old_values is not distinct from v_new_values then
    return jsonb_build_object(
      'updated',false,'content_type','article',
      'content_id',v_id::text,'updated_row',v_new
    );
  end if;

  insert into public.admin_content_edit_audit(
    content_type,content_id,content_owner_id,editor_id,reason,old_values,new_values
  )
  values(
    'article',v_id::text,v_owner,auth.uid(),v_reason,v_old_values,v_new_values
  );

  return jsonb_build_object(
    'updated',true,'content_type','article',
    'content_id',v_id::text,'updated_row',v_new
  );
end;
$$;

revoke all on function public.admin_moderate_article_edit(bigint,jsonb,text) from public,anon;
grant execute on function public.admin_moderate_article_edit(bigint,jsonb,text) to authenticated;

commit;
