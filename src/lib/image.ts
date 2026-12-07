import { supabase } from './supabase'

const MAX_PX = 800
const QUALITY = 0.82

/** Camera/gallery photo -> WebP blob, longest side capped at 800px. */
export async function fileToWebp(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_PX / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not process this photo.')
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close?.()

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/webp', QUALITY),
  )
  if (!blob) throw new Error('Could not process this photo.')
  return blob
}

/** Uploads into the shop's own Storage folder and returns the public URL. */
export async function uploadShopPhoto(shopId: string, file: File): Promise<string> {
  const blob = await fileToWebp(file)
  const path = `${shopId}/${crypto.randomUUID()}.webp`
  const { error } = await supabase.storage
    .from('shop-photos')
    .upload(path, blob, { contentType: 'image/webp', cacheControl: '31536000' })
  if (error) throw new Error(error.message)
  return supabase.storage.from('shop-photos').getPublicUrl(path).data.publicUrl
}
