-- 0001_init: extensions, tables, helper functions

create extension if not exists pgcrypto;
create schema if not exists app;
grant usage on schema app to anon, authenticated;

-- ---------------------------------------------------------------- helpers
create or replace function app.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ------------------------------------------------------------ super admins
-- Only the service role touches this table; there are deliberately no RLS policies.
create table if not exists public.super_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- --------------------------------------------------------- owner accounts
-- username -> internal placeholder auth user, plus lockout counters.
-- The PIN is never stored: the auth password is an HMAC(permanent_id, pin).
create table if not exists public.owner_accounts (
  user_id         uuid primary key references auth.users(id) on delete cascade,
  auth_email      text not null unique,
  username        text not null unique check (username = lower(username)),
  permanent_id    uuid not null default gen_random_uuid(),
  failed_attempts integer not null default 0,
  locked_until    timestamptz,
  created_at      timestamptz not null default now()
);

-- ------------------------------------------------------------------- shops
create table if not exists public.shops (
  id               uuid primary key default gen_random_uuid(),
  owner_user_id    uuid not null unique references auth.users(id) on delete cascade,
  name             text not null check (length(trim(name)) between 1 and 80),
  slug             text not null unique check (slug ~ '^[a-z0-9-]{3,60}$'),
  whatsapp_number  text not null check (whatsapp_number ~ '^\+[1-9][0-9]{7,14}$'),
  address          text,
  logo_url         text,
  is_open          boolean not null default true,
  delivery_enabled boolean not null default false,
  delivery_fee     numeric(10,2) not null default 0 check (delivery_fee >= 0),
  min_order        numeric(10,2) not null default 0 check (min_order >= 0),
  is_suspended     boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

drop trigger if exists shops_touch on public.shops;
create trigger shops_touch before update on public.shops
  for each row execute function app.touch_updated_at();

-- ------------------------------------------------------------------- items
create table if not exists public.shop_items (
  id           uuid primary key default gen_random_uuid(),
  shop_id      uuid not null references public.shops(id) on delete cascade,
  name         text not null check (length(trim(name)) between 1 and 80),
  emoji        text check (emoji is null or length(emoji) <= 8),
  price        numeric(10,2) not null check (price >= 0),
  category     text not null default 'General' check (length(trim(category)) between 1 and 40),
  description  text check (description is null or length(description) <= 200),
  photo_url    text,
  is_available boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists shop_items_shop_idx on public.shop_items (shop_id, category);

drop trigger if exists shop_items_touch on public.shop_items;
create trigger shop_items_touch before update on public.shop_items
  for each row execute function app.touch_updated_at();

-- ------------------------------------------------------------------ orders
create table if not exists public.orders (
  id              uuid primary key default gen_random_uuid(),
  order_number    bigint generated always as identity (start with 1001) unique,
  shop_id         uuid not null references public.shops(id) on delete cascade,
  customer_name   text not null,
  customer_phone  text not null,
  fulfillment     text not null check (fulfillment in ('pickup', 'delivery')),
  address         text,
  note            text,
  payment_method  text not null check (payment_method in ('cash_on_delivery', 'cash_at_pickup')),
  subtotal        numeric(10,2) not null check (subtotal >= 0),
  delivery_fee    numeric(10,2) not null default 0 check (delivery_fee >= 0),
  total           numeric(10,2) not null check (total >= 0),
  status          text not null default 'new'
                  check (status in ('new', 'accepted', 'ready', 'completed', 'cancelled')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists orders_shop_created_idx on public.orders (shop_id, created_at desc);

drop trigger if exists orders_touch on public.orders;
create trigger orders_touch before update on public.orders
  for each row execute function app.touch_updated_at();

create table if not exists public.order_items (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.orders(id) on delete cascade,
  shop_id    uuid not null references public.shops(id) on delete cascade,
  item_id    uuid references public.shop_items(id) on delete set null,
  name       text not null,
  emoji      text,
  unit_price numeric(10,2) not null,
  quantity   integer not null check (quantity > 0),
  line_total numeric(10,2) not null
);

create index if not exists order_items_order_idx on public.order_items (order_id);

-- -------------------------------------------------------- order rate limits
create table if not exists public.order_rate_limits (
  id         bigint generated always as identity primary key,
  shop_id    uuid not null,
  ip         text not null,
  created_at timestamptz not null default now()
);

create index if not exists order_rate_limits_ip_idx on public.order_rate_limits (ip, created_at desc);
create index if not exists order_rate_limits_shop_idx on public.order_rate_limits (shop_id, created_at desc);

-- -------------------------------------------------- identity helpers (RLS)
create or replace function app.my_shop_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select id from public.shops where owner_user_id = auth.uid()
$$;

create or replace function app.is_shop_active(p_shop uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((select not is_suspended from public.shops where id = p_shop), false)
$$;

create or replace function app.can_manage()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.shops where owner_user_id = auth.uid() and not is_suspended
  )
$$;

create or replace function app.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.super_admins where user_id = auth.uid())
$$;

grant execute on function app.my_shop_id() to anon, authenticated;
grant execute on function app.is_shop_active(uuid) to anon, authenticated;
grant execute on function app.can_manage() to anon, authenticated;
grant execute on function app.is_super_admin() to anon, authenticated;
