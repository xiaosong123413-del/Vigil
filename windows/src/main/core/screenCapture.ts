import { desktopCapturer, screen } from 'electron'
import { computeDHash, bgraToGray, DHASH_W, DHASH_H } from './dhash'

export interface CaptureResult {
  jpeg: Buffer
  dhash: bigint
  width: number
  height: number
}

export interface Rect { x: number; y: number; width: number; height: number }

function pickDisplay(fg?: Rect): Electron.Display {
  if (fg) {
    const cx = Math.round(fg.x + fg.width / 2)
    const cy = Math.round(fg.y + fg.height / 2)
    return screen.getDisplayNearestPoint({ x: cx, y: cy })
  }
  return screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
}

/**
 * Capture the display containing the active window (or the cursor display as fallback).
 * Returns a downscaled JPEG for the vision model plus a 256-bit dHash for dedup.
 * Returns null when the screen could not be captured.
 */
export async function captureActiveDisplay(fg?: Rect): Promise<CaptureResult | null> {
  const disp = pickDisplay(fg)
  const sf = disp.scaleFactor || 1
  const fullW = Math.round(disp.size.width * sf)
  const fullH = Math.round(disp.size.height * sf)

  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: fullW, height: fullH }
  })
  let src = sources.find((s) => String(s.display_id) === String(disp.id))
  if (!src) src = sources[0]
  if (!src || src.thumbnail.isEmpty()) return null

  const img = src.thumbnail
  const { width, height } = img.getSize()
  const longEdge = Math.max(width, height)
  // max clarity for OCR of small on-screen text (file names, code, dense UI).
  // cap at 2560 (native when smaller) + near-lossless JPEG; beyond this risks 智谱's image-size limit.
  const MAX_EDGE = 2560
  const scale = longEdge > MAX_EDGE ? MAX_EDGE / longEdge : 1
  const resized =
    scale < 1
      ? img.resize({ width: Math.round(width * scale), height: Math.round(height * scale), quality: 'best' })
      : img
  const jpeg = resized.toJPEG(95)

  const small = img.resize({ width: DHASH_W, height: DHASH_H })
  const gray = bgraToGray(small.toBitmap(), DHASH_W, DHASH_H)
  const dhash = computeDHash(gray)

  const finalSize = resized.getSize()
  return { jpeg, dhash, width: finalSize.width, height: finalSize.height }
}
