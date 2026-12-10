-- iDerra merchandise storefront: a public showcase of products iDerra sells.
-- Display only, with no checkout or orders. Platform admins manage the
-- catalogue; anyone, signed in or not, can read published products.

begin;

create table if not exists public.merchandise_products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 120),
  name text not null check (char_length(btrim(name)) between 2 and 160),
  description text not null default '' check (char_length(description) <= 5000),
  category text not null default '' check (char_length(category) <= 80),
  price numeric(12,2) check (price is null or price >= 0),
  currency_code text not null default 'SLE' check (currency_code ~ '^[A-Z]{3}$'),
  image_urls text[] not null default '{}' check (cardinality(image_urls) <= 6),
  in_stock boolean not null default true,
  featured boolean not null default false,
  sort_order integer not null default 0,
  contact_whatsapp text check (contact_whatsapp is null or contact_whatsapp ~ '^\+?[0-9]{8,15}$'),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  published_at timestamptz,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function private.merchandise_image_urls_are_https(p_urls text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(bool_and(url ~ '^https://[^[:space:]]+$'), true) from unnest(p_urls) as url;
$$;

alter table public.merchandise_products drop constraint if exists merchandise_products_image_urls_https;
alter table public.merchandise_products add constraint merchandise_products_image_urls_https
  check (private.merchandise_image_urls_are_https(image_urls));

create index if not exists merchandise_products_public_idx
  on public.merchandise_products(featured desc, sort_order, published_at desc)
  where status = 'published';

alter table public.merchandise_products enable row level security;
revoke all on public.merchandise_products from public, anon, authenticated;
grant select on public.merchandise_products to anon, authenticated;
grant insert, update, delete on public.merchandise_products to authenticated;
grant all on public.merchandise_products to service_role;

drop policy if exists merchandise_products_public_read on public.merchandise_products;
create policy merchandise_products_public_read on public.merchandise_products
for select to anon, authenticated
using (status = 'published' or (select public.is_platform_admin()));

drop policy if exists merchandise_products_admin_insert on public.merchandise_products;
create policy merchandise_products_admin_insert on public.merchandise_products
for insert to authenticated
with check ((select public.is_platform_admin()));

drop policy if exists merchandise_products_admin_update on public.merchandise_products;
create policy merchandise_products_admin_update on public.merchandise_products
for update to authenticated
using ((select public.is_platform_admin()))
with check ((select public.is_platform_admin()));

drop policy if exists merchandise_products_admin_delete on public.merchandise_products;
create policy merchandise_products_admin_delete on public.merchandise_products
for delete to authenticated
using ((select public.is_platform_admin()));

create or replace function private.stamp_merchandise_product()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists stamp_merchandise_product on public.merchandise_products;
create trigger stamp_merchandise_product before insert or update on public.merchandise_products
for each row execute function private.stamp_merchandise_product();

commit;
