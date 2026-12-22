/**
 * Petits sons du mode télé, synthétisés à la volée (aucun fichier) : brefs et discrets, pour
 * sentir la manette répondre sans couvrir la musique ou une discussion vocale.
 */
export type TvSound = 'move' | 'select' | 'back' | 'open' | 'error' | 'intro'

let context: AudioContext | null = null

interface Note {
  freq: number
  /** Fréquence d'arrivée (glissando), sinon la note est tenue. */
  to?: number
  at: number
  length: number
  gain: number
  type?: OscillatorType
}

const SOUNDS: Record<TvSound, Note[]> = {
  move: [{ freq: 1320, at: 0, length: 0.035, gain: 0.025 }],
  select: [
    { freq: 660, at: 0, length: 0.07, gain: 0.045 },
    { freq: 990, at: 0.06, length: 0.11, gain: 0.045 }
  ],
  back: [{ freq: 740, to: 440, at: 0, length: 0.1, gain: 0.04 }],
  open: [{ freq: 520, to: 880, at: 0, length: 0.12, gain: 0.04 }],
  error: [{ freq: 196, at: 0, length: 0.12, gain: 0.03, type: 'triangle' }],
  // Le robot se réveille : un arpège qui monte, puis une note claire tenue.
  intro: [
    { freq: 392, at: 0, length: 0.22, gain: 0.035, type: 'triangle' },
    { freq: 587, at: 0.12, length: 0.24, gain: 0.035, type: 'triangle' },
    { freq: 784, at: 0.24, length: 0.3, gain: 0.035 },
    { freq: 1175, at: 0.38, length: 0.7, gain: 0.03 }
  ]
}

export function playTvSound(name: TvSound, enabled: boolean): void {
  if (!enabled || typeof AudioContext === 'undefined') return
  try {
    context ??= new AudioContext()
    if (context.state === 'suspended') void context.resume()
    const now = context.currentTime
    for (const note of SOUNDS[name]) {
      const osc = context.createOscillator()
      const gain = context.createGain()
      osc.type = note.type ?? 'sine'
      osc.frequency.setValueAtTime(note.freq, now + note.at)
      if (note.to) osc.frequency.exponentialRampToValueAtTime(note.to, now + note.at + note.length)
      // Attaque et extinction douces : pas de clic au début ni à la fin de la note.
      gain.gain.setValueAtTime(0.0001, now + note.at)
      gain.gain.exponentialRampToValueAtTime(note.gain, now + note.at + 0.008)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.at + note.length)
      osc.connect(gain).connect(context.destination)
      osc.start(now + note.at)
      osc.stop(now + note.at + note.length + 0.02)
    }
  } catch {
    // Pas de sortie audio : le mode télé reste muet.
  }
}
