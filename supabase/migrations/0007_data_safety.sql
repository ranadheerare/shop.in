-- 0007_data_safety.sql
--
-- Why this exists: during a one-off cleanup a statement like
--   delete from auth.users where email <> '<admin email>';
-- removed a shop owner, and the ON DELETE CASCADE on shops.owner_user_id
-- silently destroyed the shop, its items and its orders. There were no
-- backups to restore from.
--
-- This migration makes that class of accident impossible and recoverable:
--   1. deleting an auth user never cascades into a shop (hard FK error instead);
--   2. one statement can never delete a shop, or more than one item/order at a
--      time, unless the operator explicitly opts in in that session;
--   3. a nightly snapshot keeps a restorable copy of all shop data.
--
-- See docs/DATA-SAFETY.md.

-- ---------------------------------------------------------------------------
-- 1. A shop can no longer be destroyed by deleting its owner's auth user.
--    Deleting an owner account now fails with a foreign key error while the
--    shop still exists; the shop has to be deleted on purpose, first.
-- ---------------------------------------------------------------------------
alter table public.shops drop constraint if exists shops_owner_user_id_fkey;
alter table public.shops
  add constraint shops_owner_user_id_fkey
  foreign key (owner_user_id) references auth.users(id) on delete restrict;

-- ---------------------------------------------------------------------------
-- 2. Statement-level delete guard.
--    Fires once per DELETE statement and inspects the rows that statement
--    removed (including rows removed by cascades). Anything wider than a
--    single item/order/account row, and any delete of a shop at all, aborts.
--
--    Deliberate deletions are still possible, but only out loud:
--      set local app.allow_destructive = 'on';
--      delete from public.shops where id = '...';
-- ---------------------------------------------------------------------------
create or replace function public.guard_destructive_delete()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  deleted_count bigint;
begin
  if coalesce(current_setting('app.allow_destructive', true), '') = 'on' then
    return null;
  end if;

  select count(*) into deleted_count from deleted_rows;

  if deleted_count = 0 then
    return null;
  end if;

  if tg_table_name = 'shops' then
    raise exception
      'SAFETY GUARD: refusing to delete % shop row(s). Shops are never deleted by the app; suspend them instead. To delete on purpose, run "set local app.allow_destructive = ''on'';" in the same transaction. See docs/DATA-SAFETY.md.',
      deleted_count
      using errcode = 'check_violation';
  end if;

  if deleted_count > 1 then
    raise exception
      'SAFETY GUARD: refusing to delete % rows from %. A single statement may only remove one row. Narrow the WHERE clause, or run "set local app.allow_destructive = ''on'';" if this is intentional. See docs/DATA-SAFETY.md.',
      deleted_count, tg_table_name
      using errcode = 'check_violation';
  end if;

  return null;
end;
$$;

revoke all on function public.guard_destructive_delete() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['shops', 'shop_items', 'orders', 'order_items', 'owner_accounts'] loop
    execute format('drop trigger if exists guard_destructive_delete on public.%I', t);
    execute format(
      'create trigger guard_destructive_delete after delete on public.%I
         referencing old table as deleted_rows
         for each statement execute function public.guard_destructive_delete()',
      t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Snapshots: a nightly, restorable copy of every row that belongs to a shop.
--    Readable only by the service role / SQL editor, never by the app.
-- ---------------------------------------------------------------------------
create table if not exists public.data_snapshots (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  label text not null default 'nightly',
  row_counts jsonb not null,
  payload jsonb not null
);

alter table public.data_snapshots enable row level security;
revoke all on table public.data_snapshots from public, anon, authenticated;
grant select on table public.data_snapshots to service_role;

create index if not exists data_snapshots_created_at_idx
  on public.data_snapshots (created_at desc);

create or replace function public.snapshot_data(p_label text default 'manual')
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id bigint;
begin
  insert into public.data_snapshots (label, row_counts, payload)
  values (
    coalesce(nullif(btrim(p_label), ''), 'manual'),
    jsonb_build_object(
      'shops', (select count(*) from public.shops),
      'shop_items', (select count(*) from public.shop_items),
      'owner_accounts', (select count(*) from public.owner_accounts),
      'orders', (select count(*) from public.orders),
      'order_items', (select count(*) from public.order_items)
    ),
    jsonb_build_object(
      'shops', (
        select coalesce(jsonb_agg(to_jsonb(s) order by s.created_at), '[]'::jsonb)
        from public.shops s
      ),
      'shop_items', (
        select coalesce(jsonb_agg(to_jsonb(i) order by i.created_at), '[]'::jsonb)
        from public.shop_items i
      ),
      'owner_accounts', (
        select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at), '[]'::jsonb)
        from public.owner_accounts a
      ),
      'orders', (
        select coalesce(jsonb_agg(to_jsonb(o) order by o.created_at), '[]'::jsonb)
        from public.orders o
      ),
      'order_items', (
        select coalesce(jsonb_agg(to_jsonb(oi)), '[]'::jsonb)
        from public.order_items oi
      )
    )
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.snapshot_data(text) from public, anon, authenticated;

create or replace function public.nightly_snapshot()
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id bigint;
begin
  v_id := public.snapshot_data('nightly');
  -- Keep a month of history; snapshots are small.
  delete from public.data_snapshots
   where label = 'nightly'
     and created_at < now() - interval '30 days';
  return v_id;
end;
$$;

revoke all on function public.nightly_snapshot() from public, anon, authenticated;

create extension if not exists pg_cron;

select cron.schedule(
  'nightly-data-snapshot',
  '30 19 * * *', -- 01:00 IST
  $$select public.nightly_snapshot()$$
);
