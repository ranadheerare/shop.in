-- 0005_grant_orders_status_update
-- Owners must be able to move an order through its statuses (New → Accepted → Ready →
-- Completed / Cancelled). Migration 0002 granted `update (status, updated_at)` and then
-- revoked UPDATE on the table further down the same file, which wiped the column grant.
-- Symptom: "permission denied for table orders" when an owner accepted an order.
begin;

grant update (status, updated_at) on public.orders to authenticated;

commit;
