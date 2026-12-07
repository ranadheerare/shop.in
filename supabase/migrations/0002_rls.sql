-- 0002_rls: grants + row level security
-- Rule of thumb: anon can read public shop data and available items, nothing else.
-- An owner can only touch rows that belong to their own, non-suspended shop.

alter table public.super_admins      enable row level security;
alter table public.owner_accounts    enable row level security;
alter table public.shops             enable row level security;
alter table public.shop_items        enable row level security;
alter table public.orders            enable row level security;
alter table public.order_items       enable row level security;
alter table public.order_rate_limits enable row level security;

-- service-role-only tables: no policies at all
revoke all on public.super_admins, public.owner_accounts, public.order_rate_limits
  from anon, authenticated;

-- -------------------------------------------------------------------- shops
revoke all on public.shops from anon, authenticated;

-- visitors may read the storefront fields only (no owner id)
grant select (id, name, slug, logo_url, whatsapp_number, address, is_open,
              is_suspended, delivery_enabled, delivery_fee, min_order, created_at)
  on public.shops to anon;

-- owners read their shop and may change the fields they are allowed to change
grant select on public.shops to authenticated;
grant update (name, logo_url, whatsapp_number, address, is_open, delivery_enabled,
              delivery_fee, min_order, updated_at)
  on public.shops to authenticated;

drop policy if exists shops_public_read on public.shops;
create policy shops_public_read on public.shops
  for select to anon, authenticated
  using (true);

drop policy if exists shops_owner_update on public.shops;
create policy shops_owner_update on public.shops
  for update to authenticated
  using (owner_user_id = auth.uid() and not is_suspended)
  with check (owner_user_id = auth.uid() and not is_suspended);

-- --------------------------------------------------------------- shop_items
revoke all on public.shop_items from anon, authenticated;

grant select (id, shop_id, name, emoji, price, category, description,
              photo_url, is_available, created_at)
  on public.shop_items to anon;
grant select, insert, update, delete on public.shop_items to authenticated;

drop policy if exists items_public_read on public.shop_items;
create policy items_public_read on public.shop_items
  for select to anon, authenticated
  using (
    (is_available and app.is_shop_active(shop_id))
    or shop_id = app.my_shop_id()
  );

drop policy if exists items_owner_insert on public.shop_items;
create policy items_owner_insert on public.shop_items
  for insert to authenticated
  with check (shop_id = app.my_shop_id() and app.can_manage());

drop policy if exists items_owner_update on public.shop_items;
create policy items_owner_update on public.shop_items
  for update to authenticated
  using (shop_id = app.my_shop_id() and app.can_manage())
  with check (shop_id = app.my_shop_id() and app.can_manage());

drop policy if exists items_owner_delete on public.shop_items;
create policy items_owner_delete on public.shop_items
  for delete to authenticated
  using (shop_id = app.my_shop_id() and app.can_manage());

-- ------------------------------------------------------------------- orders
revoke all on public.orders from anon, authenticated;

-- owners may only move the status; prices/totals/customer data are not writable
grant select on public.orders to authenticated;
grant update (status, updated_at) on public.orders to authenticated;

drop policy if exists orders_owner_read on public.orders;
create policy orders_owner_read on public.orders
  for select to authenticated
  using (shop_id = app.my_shop_id() and app.can_manage());

drop policy if exists orders_owner_update on public.orders;
create policy orders_owner_update on public.orders
  for update to authenticated
  using (shop_id = app.my_shop_id() and app.can_manage())
  with check (shop_id = app.my_shop_id() and app.can_manage());

-- -------------------------------------------------------------- order_items
revoke all on public.order_items from anon, authenticated;
grant select on public.order_items to authenticated;

drop policy if exists order_items_owner_read on public.order_items;
create policy order_items_owner_read on public.order_items
  for select to authenticated
  using (shop_id = app.my_shop_id() and app.can_manage());

-- Orders are only written by the create_order() RPC, which runs as definer.
-- Careful: do NOT revoke UPDATE on public.orders here. Owners need the column-level
-- UPDATE (status, updated_at) granted above; revoking the table privilege wipes it.
revoke insert, delete on public.orders, public.order_items from anon, authenticated;
revoke update on public.order_items from anon, authenticated;
