-- 0004_storage: public photo bucket, owners may only write inside their own shop folder

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shop-photos', 'shop-photos', true, 2097152, array['image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = 2097152,
      allowed_mime_types = array['image/webp'];

drop policy if exists shop_photos_owner_insert on storage.objects;
create policy shop_photos_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'shop-photos'
    and (storage.foldername(name))[1] = app.my_shop_id()::text
    and app.can_manage()
  );

drop policy if exists shop_photos_owner_update on storage.objects;
create policy shop_photos_owner_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'shop-photos'
    and (storage.foldername(name))[1] = app.my_shop_id()::text
    and app.can_manage()
  )
  with check (
    bucket_id = 'shop-photos'
    and (storage.foldername(name))[1] = app.my_shop_id()::text
    and app.can_manage()
  );

drop policy if exists shop_photos_owner_delete on storage.objects;
create policy shop_photos_owner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'shop-photos'
    and (storage.foldername(name))[1] = app.my_shop_id()::text
    and app.can_manage()
  );
