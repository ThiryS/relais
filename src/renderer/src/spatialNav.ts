export type Direction = 'up' | 'down' | 'left' | 'right'

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

/**
 * Navigation spatiale : l'élément le plus proche dans la direction demandée, en privilégiant
 * ceux qui sont alignés (l'écart de côté compte double).
 */
export function nextInDirection<T>(from: Box, candidates: { el: T; rect: Box }[], dir: Direction): T | null {
  const cx = from.left + from.width / 2
  const cy = from.top + from.height / 2
  let best: { el: T; score: number } | null = null
  for (const c of candidates) {
    const dx = c.rect.left + c.rect.width / 2 - cx
    const dy = c.rect.top + c.rect.height / 2 - cy
    const main = dir === 'left' ? -dx : dir === 'right' ? dx : dir === 'up' ? -dy : dy
    const side = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx)
    if (main <= 4) continue
    const score = main + side * 2
    if (!best || score < best.score) best = { el: c.el, score }
  }
  return best?.el ?? null
}
