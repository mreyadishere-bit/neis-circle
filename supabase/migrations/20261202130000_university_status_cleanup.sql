-- Normalize university standing: year-based selections are now Undergraduate.
-- School grade values (Grade 10–12) and explicit Graduate profiles remain unchanged.
update public.profiles
set grade='Undergraduate'
where lower(btrim(coalesce(grade,''))) ~ '^year\s*[0-9]+$';
