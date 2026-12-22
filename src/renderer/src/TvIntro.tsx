import { useEffect } from 'react'
import robotUrl from './assets/relais-robot.png'
import type { AccessoryId } from './wardrobe'
import { RobotWearBack, RobotWearLayer, useRobotWear } from './RobotWear'
import { playTvSound } from './tvSound'

/** Durée de l'animation d'entrée, en ms (les étapes sont réglées dans styles.css, section « tvi »). */
export const TV_INTRO_MS = 3950

/**
 * Entrée du mode télé, environ 4 secondes :
 *  1. de dos : le robot, dans son canapé, joue devant la télé (qui montre le mode télé en miniature) ;
 *  2. un panoramique rapide passe devant lui ;
 *  3. de face : manette en mains, il cligne de l'œil, qui s'allume ;
 *  4. le décor s'efface et le robot s'envole devenir le logo du coin.
 * Tout est dessiné (SVG et CSS) sur une scène en 16:9 mesurée en vh, alignée avec le robot.
 */
export function TvIntro({ sounds, onDone }: { sounds: boolean; onDone: () => void }): React.JSX.Element {
  const wear = useRobotWear()
  useEffect(() => {
    const timers = [
      window.setTimeout(() => playTvSound('move', sounds), 640),
      window.setTimeout(() => playTvSound('move', sounds), 940),
      window.setTimeout(() => playTvSound('intro', sounds), 2380),
      window.setTimeout(onDone, TV_INTRO_MS)
    ]
    return () => timers.forEach((t) => window.clearTimeout(t))
  }, [sounds, onDone])

  return (
    <div className="tvi" onClick={onDone} aria-hidden>
      <BackScene wear={wear} />
      <FrontScene />
      <div className="tvi__robot">
        <img src={robotUrl} alt="" draggable={false} />
        {/* La lumière bleutée de la télé, limitée à la silhouette du robot. */}
        <span className="tvi__tint" style={{ maskImage: `url(${robotUrl})`, WebkitMaskImage: `url(${robotUrl})` }} />
        <span className="tvi__eye">
          <span className="tvi__iris" />
          <span className="tvi__reflect" />
          <span className="tvi__lid" />
        </span>
        <span className="tvi__ring" />
        <RobotWearLayer wear={wear} className="robot-wear tvi__wear" />
        <Gamepad gold={wear.includes('manette-or')} />
      </div>
    </div>
  )
}

/** Plan 1 : le salon vu de derrière le canapé. */
function BackScene({ wear }: { wear: readonly AccessoryId[] }): React.JSX.Element {
  const tiles = [
    '#3b6fd8',
    '#c8553d',
    '#6aa84f',
    '#d9a441',
    '#8e5bd6',
    '#2fa3a3',
    '#d65b8e',
    '#5c6f86',
    '#c47a35',
    '#4f8fd6'
  ]
  return (
    <div className="tvi__stage tvi__stage--back">
      <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="tvi-wall" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0b0d13" />
            <stop offset="1" stopColor="#050608" />
          </linearGradient>
          <radialGradient id="tvi-glow" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#5b7cff" stopOpacity="0.42" />
            <stop offset="0.55" stopColor="#3b4fb8" stopOpacity="0.14" />
            <stop offset="1" stopColor="#1a2050" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="tvi-head" cx="0.42" cy="0.3" r="0.75">
            <stop offset="0" stopColor="#f6f6f8" />
            <stop offset="0.6" stopColor="#d4d5db" />
            <stop offset="1" stopColor="#8f929c" />
          </radialGradient>
          <linearGradient id="tvi-couch" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2a2e3b" />
            <stop offset="0.12" stopColor="#1b1e27" />
            <stop offset="1" stopColor="#0d0e13" />
          </linearGradient>
          <clipPath id="tvi-screen">
            <rect x="512" y="212" width="576" height="321" rx="4" />
          </clipPath>
        </defs>
        <rect width="1600" height="900" fill="url(#tvi-wall)" />
        <rect y="660" width="1600" height="240" fill="#07080b" />
        <ellipse className="tvi__flicker" cx="800" cy="360" rx="640" ry="360" fill="url(#tvi-glow)" />
        <ellipse className="tvi__flicker" cx="800" cy="700" rx="520" ry="60" fill="#4a64e0" opacity="0.08" />

        {/* Le meuble et la télé. */}
        <rect x="470" y="566" width="660" height="46" rx="6" fill="#121318" />
        <rect x="470" y="566" width="660" height="3" fill="#2b3350" opacity="0.8" />
        <rect x="776" y="545" width="48" height="22" fill="#0c0d10" />
        <rect x="500" y="200" width="600" height="345" rx="10" fill="#08090b" />
        <g clipPath="url(#tvi-screen)">
          {/* L'image du jeu choisi change à chaque pression. */}
          <rect className="tvi__shot tvi__shot--1" x="512" y="212" width="576" height="321" fill="#1d3a6e" />
          <rect className="tvi__shot tvi__shot--2" x="512" y="212" width="576" height="321" fill="#5a2a3c" />
          <rect className="tvi__shot tvi__shot--3" x="512" y="212" width="576" height="321" fill="#2f4a2a" />
          <rect x="512" y="212" width="576" height="321" fill="url(#tvi-wall)" opacity="0.55" />
          <rect x="540" y="262" width="150" height="20" rx="3" fill="#f2f2f4" />
          <rect x="540" y="292" width="110" height="7" rx="3" fill="#f2f2f4" opacity="0.55" />
          <rect x="540" y="372" width="70" height="6" rx="3" fill="#f2f2f4" opacity="0.8" />
          <g className="tvi__row">
            {tiles.map((color, i) => (
              <rect key={i} x={540 + i * 62} y="388" width="52" height="78" rx="5" fill={color} opacity="0.9" />
            ))}
          </g>
          <rect x="537" y="385" width="58" height="84" rx="7" fill="none" stroke="#fff" strokeWidth="3" />
          <rect x="912" y="500" width="150" height="8" rx="3" fill="#f2f2f4" opacity="0.4" />
        </g>
        <rect x="500" y="200" width="600" height="345" rx="10" fill="none" stroke="#1c1f27" strokeWidth="2" />

        {/* Le robot, de dos : la tête dépasse du dossier. */}
        <g className="tvi__head">
          <ellipse cx="800" cy="700" rx="130" ry="20" fill="#000" opacity="0.4" />
          <ellipse cx="678" cy="610" rx="26" ry="54" fill="#dcdde2" stroke="#c9a253" strokeWidth="5" />
          <ellipse cx="922" cy="610" rx="26" ry="54" fill="#dcdde2" stroke="#c9a253" strokeWidth="5" />
          <circle cx="800" cy="620" r="124" fill="url(#tvi-head)" />
          <path d="M800 497v246" stroke="#a9acb5" strokeWidth="3" opacity="0.6" />
          <path d="M700 548a124 124 0 0 1 200 0" fill="none" stroke="#8fa7ff" strokeWidth="5" opacity="0.55" strokeLinecap="round" />
          <RobotWearBack wear={wear} cx={800} cy={620} r={124} />
        </g>

        {/* Le canapé, au premier plan. */}
        <rect x="250" y="612" width="150" height="330" rx="56" fill="url(#tvi-couch)" />
        <rect x="1200" y="612" width="150" height="330" rx="56" fill="url(#tvi-couch)" />
        <rect x="330" y="652" width="940" height="320" rx="64" fill="url(#tvi-couch)" />
        <path d="M394 654h812" stroke="#5a6fd6" strokeWidth="3" opacity="0.35" strokeLinecap="round" />
      </svg>
    </div>
  )
}

/** Plan 2 : face au robot, assis dans le canapé ; la télé (derrière nous) l'éclaire. */
function FrontScene(): React.JSX.Element {
  return (
    <div className="tvi__stage tvi__stage--front">
      <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id="tvi-front-light" cx="0.5" cy="0.62" r="0.6">
            <stop offset="0" stopColor="#3a4ea8" stopOpacity="0.45" />
            <stop offset="1" stopColor="#0a0c14" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="tvi-cushion" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#323748" />
            <stop offset="1" stopColor="#1a1d27" />
          </linearGradient>
          <linearGradient id="tvi-seat" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3a4054" />
            <stop offset="0.3" stopColor="#252937" />
            <stop offset="1" stopColor="#11131a" />
          </linearGradient>
        </defs>
        <rect width="1600" height="900" fill="#06070a" />
        <rect className="tvi__flicker" width="1600" height="900" fill="url(#tvi-front-light)" />
        {/* Un cadre au mur et une lampe, pour situer le salon. */}
        <rect x="190" y="150" width="190" height="130" rx="4" fill="none" stroke="#1b1e28" strokeWidth="8" />
        <rect x="1270" y="210" width="16" height="420" rx="8" fill="#14161d" />
        <path d="M1230 210h96l-20-70h-56z" fill="#1a1d26" />
        {/* Dossier, coussins, assise et accoudoirs. */}
        <rect x="360" y="360" width="880" height="380" rx="80" fill="#1a1d27" />
        <rect x="420" y="400" width="370" height="290" rx="54" fill="url(#tvi-cushion)" />
        <rect x="810" y="400" width="370" height="290" rx="54" fill="url(#tvi-cushion)" />
        <rect x="380" y="640" width="840" height="150" rx="40" fill="url(#tvi-seat)" />
        <rect x="290" y="520" width="170" height="300" rx="60" fill="url(#tvi-seat)" />
        <rect x="1140" y="520" width="170" height="300" rx="60" fill="url(#tvi-seat)" />
        <rect x="330" y="790" width="940" height="40" rx="12" fill="#0b0c11" />
        <ellipse cx="800" cy="660" rx="120" ry="13" fill="#000" opacity="0.5" />
      </svg>
    </div>
  )
}

/** Deux petits bras et une manette, tenus devant le corps du robot (repère de l'image : 360 × 358). */
function Gamepad({ gold }: { gold: boolean }): React.JSX.Element {
  return (
    <svg className="tvi__pad" viewBox="0 0 360 358" aria-hidden>
      {/* Un contour sombre détache les bras blancs du corps blanc. */}
      <g fill="none" strokeLinecap="round">
        <path d="M30 196c-8 40 6 78 62 94" stroke="#6f727c" strokeWidth="22" />
        <path d="M330 196c8 40-6 78-62 94" stroke="#6f727c" strokeWidth="22" />
        <path d="M30 196c-8 40 6 78 62 94" stroke="#eceef2" strokeWidth="15" />
        <path d="M330 196c8 40-6 78-62 94" stroke="#eceef2" strokeWidth="15" />
      </g>
      <circle cx="30" cy="196" r="9" fill="#c9a253" />
      <circle cx="330" cy="196" r="9" fill="#c9a253" />
      <defs>
        <linearGradient id="tvi-gold-pad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fbe39a" />
          <stop offset="0.5" stopColor="#e2b04a" />
          <stop offset="1" stopColor="#9c6a1c" />
        </linearGradient>
      </defs>
      <g className="tvi__pad-body">
        <path
          d="M118 268c14-10 34-12 62-12s48 2 62 12c12 9 22 34 26 52 3 14-6 22-16 22-9 0-15-6-22-15l-8-10h-84l-8 10c-7 9-13 15-22 15-10 0-19-8-16-22 4-18 14-43 26-52z"
          fill={gold ? 'url(#tvi-gold-pad)' : '#20232b'}
          stroke={gold ? '#8a5a17' : '#3a3f4c'}
          strokeWidth="2"
        />
        <circle cx="146" cy="288" r="8" fill="#2f333d" />
        <path d="M205 299h8M209 295v8" stroke="#555b69" strokeWidth="3" strokeLinecap="round" />
        <circle className="tvi__btn-a" cx="228" cy="296" r="4.5" fill="#6fd36a" />
        <circle cx="237" cy="287" r="4.5" fill="#ff6b6b" />
        <circle cx="219" cy="287" r="4.5" fill="#5b9dff" />
        <circle cx="228" cy="278" r="4.5" fill="#f6c344" />
        <circle cx="180" cy="276" r="5" fill="#e7e8ec" opacity="0.85" />
      </g>
      <circle cx="92" cy="290" r="13" fill="#eceef2" stroke="#6f727c" strokeWidth="3" />
      <circle cx="268" cy="290" r="13" fill="#eceef2" stroke="#6f727c" strokeWidth="3" />
    </svg>
  )
}
