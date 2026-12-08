-- 0006_storage_accept_browser_image_formats
-- Browsers silently fall back to PNG when they cannot encode WebP from a canvas, so
-- limiting the bucket to image/webp rejected real photos from owners. Accept the three
-- formats a canvas can produce; the client still resizes to 800px and prefers WebP.
update storage.buckets
   set allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png'],
       file_size_limit = 5242880
 where id = 'shop-photos';
