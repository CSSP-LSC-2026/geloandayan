// Optimize only large, static raster photos. Videos, GIFs, animated PNGs,
// WebP/AVIF animations and unsupported codecs keep their exact original bytes.
export const PHOTO_MAX_EDGE = 2560
const PHOTO_THRESHOLD = 512 * 1024

async function mayBeAnimatedPng(file: Blob): Promise<boolean> {
  const header = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer())
  const view = new DataView(header.buffer)
  for (let offset = 8; offset + 12 <= header.length;) {
    const kind = String.fromCharCode(...header.subarray(offset + 4, offset + 8))
    if (kind === 'acTL') return true
    if (kind === 'IDAT') return false
    const length = view.getUint32(offset)
    offset += length + 12
  }
  // Unknown/oversized metadata before the image: don't risk flattening animation.
  return true
}

export async function optimizePhoto(file: Blob): Promise<Blob> {
  if (
    file.size < PHOTO_THRESHOLD ||
    !['image/jpeg', 'image/png', 'image/bmp'].includes(file.type) ||
    typeof createImageBitmap !== 'function'
  )
    return file
  let bitmap: ImageBitmap | undefined
  let canvas: HTMLCanvasElement | undefined
  try {
    if (file.type === 'image/png' && (await mayBeAnimatedPng(file))) return file
    // The decoder honors EXIF orientation before we calculate the new dimensions.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, PHOTO_MAX_EDGE / Math.max(bitmap.width, bitmap.height))
    canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) return file
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const optimized = await new Promise<Blob | null>((resolve) =>
      canvas!.toBlob(resolve, 'image/webp', 0.84),
    )
    // Some browsers fall back to PNG. Never upload a larger re-encoded photo.
    return optimized && optimized.size < file.size * 0.95 ? optimized : file
  } catch {
    // A browser without a compatible decoder/encoder can still upload the original.
    return file
  } finally {
    bitmap?.close()
    if (canvas) canvas.width = canvas.height = 1
  }
}

export function fileSize(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
