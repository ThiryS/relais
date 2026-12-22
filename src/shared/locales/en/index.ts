// Dictionnaire anglais, réparti par lot de fichiers. Une clé ne doit figurer que dans un lot.
import { core } from './core'
import { shell } from './shell'
import { profileStats } from './profile-stats'
import { tvHome } from './tv-home'
import { mainRest } from './main-rest'
import { linux } from './linux'

export const EN: Record<string, string> = { ...core, ...shell, ...profileStats, ...tvHome, ...mainRest, ...linux }
