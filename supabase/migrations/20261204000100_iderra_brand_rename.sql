-- iDerra customer-facing rename (from Hyderra). Technical identifiers such as
-- table, function, container and environment names stay unchanged. Rewrites
-- stored display text, the CMS author default and any function bodies that
-- still say Hyderra. Idempotent: a second run matches nothing.
begin;

-- This is a platform-owned data rewrite, not an editorial action. Suppress row
-- workflow triggers only for this transaction; normal trigger behavior resumes
-- automatically at commit.
set local session_replication_role = replica;

update public.landing_content_blocks
set eyebrow = replace(replace(eyebrow, 'HYDERRA', 'iDerra'), 'Hyderra', 'iDerra'),
    title = replace(replace(title, 'HYDERRA', 'iDerra'), 'Hyderra', 'iDerra'),
    body = replace(replace(body, 'HYDERRA', 'iDerra'), 'Hyderra', 'iDerra'),
    cta_label = replace(replace(cta_label, 'HYDERRA', 'iDerra'), 'Hyderra', 'iDerra')
where concat_ws(' ', eyebrow, title, body, cta_label) ~ 'HYDERRA|Hyderra';

update public.advert_packages
set description = replace(replace(description, 'HYDERRA', 'iDerra'), 'Hyderra', 'iDerra'),
    updated_at = now()
where description ~ 'HYDERRA|Hyderra';

update public.cms_content
set title = replace(replace(title, 'HYDERRA', 'iDerra'), 'Hyderra', 'iDerra'),
    excerpt = replace(replace(excerpt, 'HYDERRA', 'iDerra'), 'Hyderra', 'iDerra'),
    body = replace(replace(body, 'HYDERRA', 'iDerra'), 'Hyderra', 'iDerra'),
    author_name = replace(replace(author_name, 'HYDERRA', 'iDerra'), 'Hyderra', 'iDerra'),
    seo_title = replace(replace(seo_title, 'HYDERRA', 'iDerra'), 'Hyderra', 'iDerra'),
    seo_description = replace(replace(seo_description, 'HYDERRA', 'iDerra'), 'Hyderra', 'iDerra'),
    updated_at = now()
where concat_ws(' ', title, excerpt, body, author_name, seo_title, seo_description) ~ 'HYDERRA|Hyderra';

alter table public.cms_content alter column author_name set default 'iDerra Editorial';

update public.notifications
set title = replace(replace(title, 'HYDERRA', 'iDerra'), 'Hyderra', 'iDerra'),
    body = replace(replace(body, 'HYDERRA', 'iDerra'), 'Hyderra', 'iDerra')
where concat_ws(' ', title, body) ~ 'HYDERRA|Hyderra';

do $brand$
declare
  routine record;
  definition text;
begin
  for routine in
    select p.oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and p.prokind = 'f'
      and pg_get_functiondef(p.oid) ~ 'HYDERRA|Hyderra'
  loop
    definition := pg_get_functiondef(routine.oid);
    definition := replace(replace(definition, 'HYDERRA', 'iDerra'), 'Hyderra', 'iDerra');
    execute definition;
  end loop;
end;
$brand$;

commit;
