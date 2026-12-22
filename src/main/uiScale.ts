/**
 * Agrandissement de l'interface selon la place disponible. Les dimensions de Relais sont pensées pour une
 * fenêtre d'environ 1500 × 860 : au-delà, tout grandit dans la même proportion (jaquettes, textes, marges),
 * au lieu de laisser des jaquettes minuscules perdues dans un grand écran.
 */
export const UI_BASE = { width: 1500, height: 860 }
export const UI_ZOOM_MAX = 1.75

/** Facteur d'agrandissement pour une zone d'affichage (en pixels de Windows), arrondi au vingtième. */
export function uiZoom(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 1
  const fit = Math.min(width / UI_BASE.width, height / UI_BASE.height)
  // Arrondi vers le bas : le contenu garde au moins la place prévue, et un léger redimensionnement ne fait pas sauter la taille.
  const stepped = Math.floor(fit * 20) / 20
  return Math.min(UI_ZOOM_MAX, Math.max(1, stepped))
}
