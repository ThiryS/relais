/**
 * Couleur d'ambiance d'une image de jeu : la teinte qui domine parmi les pixels colorés
 * (les gris, les noirs et les blancs comptent peu), ramenée à une luminosité moyenne pour
 * qu'elle teinte un fond sombre sans criarder.
 *
 * `bitmap` est au format BGRA de `nativeImage.toBitmap()`.
 */
export function ambientColor(bitmap: Uint8Array): string | null {
  let r = 0
  let g = 0
  let b = 0
  let total = 0
  for (let i = 0; i + 3 < bitmap.length; i += 4) {
    const pb = bitmap[i] / 255
    const pg = bitmap[i + 1] / 255
    const pr = bitmap[i + 2] / 255
    const max = Math.max(pr, pg, pb)
    const min = Math.min(pr, pg, pb)
    const light = (max + min) / 2
    const sat = max === min ? 0 : (max - min) / (1 - Math.abs(2 * light - 1))
    // Les pixels saturés et ni trop sombres ni trop clairs décident de la couleur.
    const weight = sat * sat * (1 - Math.abs(light - 0.5) * 1.6) + 0.002
    if (weight <= 0) continue
    r += pr * weight
    g += pg * weight
    b += pb * weight
    total += weight
  }
  if (total === 0) return null
  const [h, s] = rgbToHsl(r / total, g / total, b / total)
  return hslToHex(h, Math.min(s, 0.7), 0.45)
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) / 6 : max === g ? ((b - r) / d + 2) / 6 : ((r - g) / d + 4) / 6
  return [h, s, l]
}

function hslToHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h * 6) % 2) - 1))
  const m = l - c / 2
  const [r, g, b] = [
    [c, x, 0],
    [x, c, 0],
    [0, c, x],
    [0, x, c],
    [x, 0, c],
    [c, 0, x]
  ][Math.floor(h * 6) % 6]
  const hex = (v: number): string =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${hex(r)}${hex(g)}${hex(b)}`
}
