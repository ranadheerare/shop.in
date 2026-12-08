# Data safety rules

This file exists because of a real incident: during a one-off cleanup, a statement

```sql
delete from auth.users where email <> 'tryhackme99@gmail.com';
```

deleted a shop owner. The owner's row was referenced by `shops.owner_user_id`
with `ON DELETE CASCADE`, so the shop, its items and its orders were destroyed
silently. There were no backups, so the data could not be recovered.

Those rules are now enforced by the database (migration
`0007_data_safety.sql`), not by good intentions.

---

## The one rule

**Never delete with a predicate that matches rows you have not listed.**

Do not use `<>`, `not in`, `like '%'`, `where true`, or "everything except my own
account". Delete by explicit ID:

```sql
-- correct
select id, username from public.owner_accounts where username = 'probe123';
delete from public.owner_accounts where user_id = '3f6a...';
```

Always run the `select` first, read how many rows it returns, and repeat the same
predicate in the `delete`.

## What the database now refuses

Any `DELETE` statement is checked before it commits. It is rejected, and the whole
statement rolled back, when it would:

| Situation | Result |
| --- | --- |
| Delete a row from `public.shops` | `SAFETY GUARD: refusing to delete N shop row(s)` |
| Delete more than one row from `shop_items`, `orders`, `order_items`, `owner_accounts` | `SAFETY GUARD: refusing to delete N rows from <table>` |
| Delete an `auth.users` row whose user still owns a shop | foreign key error on `shops_owner_user_id_fkey` |

Rows removed by a cascade count too, so deleting a shop with `set local
app.allow_destructive` off, or mass-deleting orders, cannot happen by accident.

Single-row deletes still work normally — the app deletes one item at a time and
that is unaffected. Suspending a shop (`is_suspended = true`) is the supported way
to shut a shop down; shops are never deleted by the product.

### Deliberate deletion

When a deletion really is intended, say so out loud in the same transaction:

```sql
begin;
  set local app.allow_destructive = 'on';
  delete from public.shops where id = '30a59788-4aef-471b-a434-1fdaf394eb94';
commit;
```

The setting is transaction-local, so it cannot leak into later statements.

### Removing a shop owner

Because of the foreign key, the owner's login cannot be removed while their shop
exists. The order is:

1. suspend the shop (admin portal) — or delete the shop deliberately as above;
2. then delete the `owner_accounts` row and the `auth.users` row by explicit ID.

---

## Snapshots

Every night at **01:00 IST** (19:30 UTC) a job named `nightly-data-snapshot`
copies all shop data into `public.data_snapshots`. Snapshots are kept for 30 days.

Each row holds a JSON copy of `shops`, `shop_items`, `owner_accounts`, `orders`
and `order_items`.

- Only the service role and the SQL editor can read the table; `anon` and
  `authenticated` are revoked and get `permission denied`.
- Owner login passwords live in `auth.users` and are not in the snapshot, so a
  restored owner signs in with a PIN reset from the admin portal.

Take a snapshot before anything risky:

```sql
select public.snapshot_data('before cleanup');   -- returns the snapshot id
```

Look at what a snapshot contains:

```sql
select id, created_at, row_counts
  from public.data_snapshots
 order by created_at desc
 limit 10;

select payload -> 'shops'
  from public.data_snapshots
 order by created_at desc
 limit 1;
```

### Restoring

Snapshots restore rows, not auth users. To bring a shop back:

1. re-create the owner account for the shop — simplest is to invite the shop again
   from `/#/admin` (or restore the `owner_accounts` row and reset the PIN);
2. insert the shop, items and orders from the snapshot payload, keeping the
   original `slug` so printed QR codes keep working:

```sql
with snap as (
  select payload from public.data_snapshots order by created_at desc limit 1
)
insert into public.shops
select * from jsonb_populate_record(null::public.shops, (select payload -> 'shops' -> 0 from snap));
```

Repeat the same shape for `shop_items`, `orders` and `order_items`, restoring
parents before children. Wrap the whole restore in a transaction and check counts
before committing:

```sql
begin;
  -- inserts here
  select (select count(*) from public.shops) as shops,
         (select count(*) from public.shop_items) as items,
         (select count(*) from public.orders) as orders;
-- commit;  -- only when the counts are what you expect
rollback;
```

---

## Checklist before running any cleanup SQL

1. `select` the exact rows first and count them.
2. Delete by explicit IDs, one small statement at a time.
3. Take a snapshot first: `select public.snapshot_data('before <what>')`.
4. Compare counts before and after on `shops`, `shop_items`, `orders`,
   `owner_accounts`, `auth.users`.
5. If a statement is blocked by the safety guard, stop and ask — do not reach for
   `app.allow_destructive` to make the error go away.
