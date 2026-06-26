export interface Rect { x: number; y: number; width: number; height: number }
export interface FrontApp {
  appName: string
  windowTitles: string
  bounds?: Rect
}

/**
 * Foreground application name + window title + bounds via get-windows.
 * get-windows is ESM-only; load it with dynamic import from the CJS main process.
 * Degrades to empty strings when the active window can't be read.
 */
export async function getFrontApp(): Promise<FrontApp> {
  try {
    const mod = await import('get-windows')
    const w = await mod.activeWindow()
    if (!w) return { appName: '', windowTitles: '' }
    let windowTitles = w.title ?? ''
    // also feed a few other on-screen windows (focus mode is often side-by-side) for richer context
    try {
      const all = await mod.openWindows()
      const seen = new Set<string>()
      const others: string[] = []
      for (const x of all) {
        if (!x || x.id === w.id) continue
        const name = x.owner?.name ?? ''
        const t = x.title ?? ''
        if (!t || !name) continue
        const b = x.bounds
        if (b && (b.width < 200 || b.height < 150)) continue // skip tiny / minimized
        if (/vigil|electron/i.test(name)) continue // skip Vigil itself
        const key = name + '|' + t
        if (seen.has(key)) continue
        seen.add(key)
        others.push(`${name}: ${t}`)
        if (others.length >= 3) break
      }
      if (others.length) windowTitles = `${windowTitles}  ‖ 同屏其他窗口: ${others.join(' ; ')}`
    } catch {
      /* openWindows unsupported / failed — keep active title only */
    }
    return { appName: w.owner?.name ?? '', windowTitles, bounds: w.bounds }
  } catch {
    return { appName: '', windowTitles: '' }
  }
}
