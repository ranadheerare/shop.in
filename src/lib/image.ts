import { supabase } from './supabase'

const MAX_PX = 800
const QUALITY = 0.82

type Encoded = { blob: Blob; mime: string; ext: string }

/**
 * Browsers silently ignore unsupported `toBlob` types: asking for WebP on a browser
 * that cannot encode it returns a PNG. So we check the type we actually got and fall
 * back (WebP → JPEG → PNG) instead of trusting the request.
 */
async function encode(canvas: HTMLCanvasElement, mime: string): Promise<Blob | null> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, mime, QUALITY),
  )
  return blob && blob.type === mime ? blob : null
}

/** Phone photos are HEIC on iOS; createImageBitmap may refuse them, so fall back to <img>. */
async function loadDrawable(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; release: () => void }> {
  try {
    const bitmap = await createImageBitmap(file)
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      release: () => bitmap.close?.(),
    }
  } catch {
    const url = URL.createObjectURL(file)
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new Image()
        element.onload = () => resolve(element)
        element.onerror = () => reject(new Error('Could not read this photo.'))
        element.src = url
      })
      return {
        source: image,
        width: image.naturalWidth,
        height: image.naturalHeight,
        release: () => URL.revokeObjectURL(url),
      }
    } catch (error) {
      URL.revokeObjectURL(url)
      throw error
    }
  }
}

/** Camera/gallery photo -> compressed image (WebP where possible), longest side 800px. */
export async function compressPhoto(file: File): Promise<Encoded> {
  const drawable = await loadDrawable(file)
  try {
    const scale = Math.min(1, MAX_PX / Math.max(drawable.width, drawable.height))
    const width = Math.max(1, Math.round(drawable.width * scale))
    const height = Math.max(1, Math.round(drawable.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not process this photo.')
    ctx.drawImage(drawable.source, 0, 0, width, height)

    for (const [mime, ext] of [
      ['image/webp', 'webp'],
      ['image/jpeg', 'jpg'],
      ['image/png', 'png'],
    ] as const) {
      const blob = await encode(canvas, mime)
      if (blob) return { blob, mime, ext }
    }

    throw new Error('Could not process this photo.')
  } finally {
    drawable.release()
  }
}

/** Uploads into the shop's own Storage folder and returns the public URL. */
export async function uploadShopPhoto(shopId: string, file: File): Promise<string> {
  const { blob, mime, ext } = await compressPhoto(file)

  // Re-wrap so the multipart part carries the type we actually encoded, not the input's.
  const body = new Blob([blob], { type: mime })
  const path = `${shopId}/${crypto.randomUUID()}.${ext}`

  const { error } = await supabase.storage
    .from('shop-photos')
    .upload(path, body, { contentType: mime, cacheControl: '31536000' })
  if (error) throw new Error(error.message)

  return supabase.storage.from('shop-photos').getPublicUrl(path).data.publicUrl
}
