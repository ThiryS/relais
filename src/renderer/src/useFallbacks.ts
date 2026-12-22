import { useState } from 'react'

/**
 * Essaie chaque adresse d'image à tour de rôle, jusqu'à en trouver une qui charge. Quand la liste change
 * (une jaquette trouvée après coup), on repart de la première : une image ratée ne bloque plus la suivante.
 */
export function useFallbacks(sources: string[]): { src: string | null; next: () => void } {
  const key = sources.join('|')
  const [state, setState] = useState({ key, index: 0 })
  const index = state.key === key ? state.index : 0
  return { src: sources[index] ?? null, next: () => setState({ key, index: index + 1 }) }
}
