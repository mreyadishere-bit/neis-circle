-- Normalize university standing: year-based selections become Undergraduate.
-- The removed Postgraduate choice is consolidated into Graduate; school grades remain unchanged.
update public.profiles
set grade=case
  when lower(btrim(coalesce(grade,''))) ~ '^year\s*[0-9]+$' then 'Undergraduate'
  when lower(btrim(coalesce(grade,'')))='postgraduate' then 'Graduate'
  else grade
end
where lower(btrim(coalesce(grade,''))) ~ '^year\s*[0-9]+$'
   or lower(btrim(coalesce(grade,'')))='postgraduate';
