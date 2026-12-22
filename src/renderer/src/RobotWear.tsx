import { createContext, useContext } from 'react'
import type { AccessoryId } from './wardrobe'

/** Accessoires que porte le robot, partout où il apparaît (accueil, mode télé, réglages). */
export const RobotWearContext = createContext<readonly AccessoryId[]>([])

export function useRobotWear(): readonly AccessoryId[] {
  return useContext(RobotWearContext)
}

/**
 * Accessoires dessinés dans le repère de l'image du robot (360 × 358 : sphère de centre 180,162 et de
 * rayon 162 environ, oreillettes de chaque côté, objectif au centre). De dos, seuls ceux de la tête
 * se voient, sans la visière.
 */
export function RobotWearLayer({ wear, view = 'front', className }: { wear: readonly AccessoryId[]; view?: 'front' | 'back'; className?: string }): React.JSX.Element | null {
  if (wear.length === 0) return null
  return (
    <svg className={className} viewBox="0 0 360 358" overflow="visible" aria-hidden>
      {wear.includes('echarpe') && view === 'front' && <Scarf />}
      {wear.includes('casque') && <Headphones />}
      {wear.includes('casquette') && <Cap back={view === 'back'} />}
      {wear.includes('couronne') && <Crown />}
    </svg>
  )
}

/** Les mêmes accessoires, placés sur la tête vue de dos du mode télé (cercle de centre cx, cy et de rayon r). */
export function RobotWearBack({ wear, cx, cy, r }: { wear: readonly AccessoryId[]; cx: number; cy: number; r: number }): React.JSX.Element | null {
  if (!wear.some((w) => w === 'casque' || w === 'casquette' || w === 'couronne')) return null
  const s = r / 162
  return (
    <g transform={`translate(${cx} ${cy}) scale(${s}) translate(-180 -162)`}>
      {wear.includes('casque') && <Headphones />}
      {wear.includes('casquette') && <Cap back />}
      {wear.includes('couronne') && <Crown />}
    </g>
  )
}

function Cap({ back = false }: { back?: boolean }): React.JSX.Element {
  return (
    <g>
      <defs>
        <linearGradient id="rw-cap" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4f8ff0" />
          <stop offset="1" stopColor="#2457b8" />
        </linearGradient>
      </defs>
      <path d="M68 46C68-44 292-44 292 46Q180 66 68 46Z" fill="url(#rw-cap)" stroke="#1b3f87" strokeWidth="3" />
      <path d="M180-21V54M120-8Q132 22 128 55M240-8Q228 22 232 55" fill="none" stroke="#1b3f87" strokeWidth="2.5" opacity="0.55" />
      <circle cx="180" cy="-22" r="8" fill="#e9eef8" stroke="#1b3f87" strokeWidth="2" />
      {!back && <path d="M88 50Q180 98 272 50Q180 70 88 50Z" fill="#1f4aa0" stroke="#173a80" strokeWidth="2.5" strokeLinejoin="round" />}
      {back && <path d="M150 46a30 16 0 0 0 60 0" fill="#173a80" />}
    </g>
  )
}

function Crown(): React.JSX.Element {
  return (
    <g transform="rotate(-9 180 4)">
      <defs>
        <linearGradient id="rw-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fbe39a" />
          <stop offset="0.55" stopColor="#e2b04a" />
          <stop offset="1" stopColor="#a8741f" />
        </linearGradient>
      </defs>
      <path d="M112 24V-16L141 6L165-30L180-2L195-30L219 6L248-16V24Z" fill="url(#rw-gold)" stroke="#7d5414" strokeWidth="3" strokeLinejoin="round" />
      <rect x="110" y="12" width="140" height="16" rx="4" fill="url(#rw-gold)" stroke="#7d5414" strokeWidth="3" />
      <circle cx="145" cy="20" r="4.5" fill="#d84a5a" />
      <circle cx="180" cy="20" r="5" fill="#4f8ff0" />
      <circle cx="215" cy="20" r="4.5" fill="#d84a5a" />
      <circle cx="165" cy="-30" r="4" fill="#fff4cf" />
      <circle cx="195" cy="-30" r="4" fill="#fff4cf" />
    </g>
  )
}

function Headphones(): React.JSX.Element {
  return (
    <g>
      <path d="M22 122C6-46 354-46 338 122" fill="none" stroke="#24272f" strokeWidth="17" strokeLinecap="round" />
      <path d="M30 110C20-30 340-30 330 110" fill="none" stroke="#4a4f5c" strokeWidth="4" strokeLinecap="round" opacity="0.8" />
      <rect x="-10" y="96" width="46" height="122" rx="20" fill="#24272f" stroke="#3b404d" strokeWidth="3" />
      <rect x="324" y="96" width="46" height="122" rx="20" fill="#24272f" stroke="#3b404d" strokeWidth="3" />
      <rect x="-2" y="128" width="8" height="58" rx="4" fill="#5b9dff" />
      <rect x="354" y="128" width="8" height="58" rx="4" fill="#5b9dff" />
    </g>
  )
}

function Scarf(): React.JSX.Element {
  return (
    <g>
      <path d="M72 280Q180 344 288 280L284 304Q180 364 76 304Z" fill="#d64545" stroke="#9e2b2b" strokeWidth="3" strokeLinejoin="round" />
      <path d="M100 300Q180 342 260 300M96 289Q180 330 264 289" fill="none" stroke="#f08a8a" strokeWidth="3" opacity="0.7" strokeDasharray="10 8" />
      <path d="M222 318L252 372L226 378L204 324Z" fill="#c63c3c" stroke="#9e2b2b" strokeWidth="3" strokeLinejoin="round" />
      <path d="M230 378l-2 12M240 376l1 12M250 373l3 11" stroke="#c63c3c" strokeWidth="4" strokeLinecap="round" />
    </g>
  )
}
