/** Système sur lequel tourne Relais : quelques textes et réglages diffèrent sous Linux. */
export const IS_LINUX = typeof window !== 'undefined' && window.api?.platform === 'linux'
