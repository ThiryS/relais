import { contextBridge, ipcRenderer } from 'electron'
import type { Api, AppView, EpicFreeGame, GameUpdate, NowPlayingEntry, UpdateStatus } from '@shared/types'

const api: Api = {
  platform: process.platform as Api['platform'],
  getPreferences: () => ipcRenderer.invoke('preferences:get'),
  setPreferences: (changes) => ipcRenderer.invoke('preferences:set', changes),
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  getLibrary: () => ipcRenderer.invoke('library:get'),
  launchGame: (gameId) => ipcRenderer.invoke('game:launch', gameId),
  openBattlenetFriends: () => ipcRenderer.invoke('battlenet:friends'),
  openUbisoftConnect: () => ipcRenderer.invoke('ubisoft:open'),
  openGameFolder: (gameId) => ipcRenderer.invoke('game:open-folder', gameId),
  uninstallGame: (gameId) => ipcRenderer.invoke('game:uninstall', gameId),
  onGameUpdate: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, update: GameUpdate): void => callback(update)
    ipcRenderer.on('library:update', listener)
    return () => ipcRenderer.removeListener('library:update', listener)
  },
  getSteamAccount: () => ipcRenderer.invoke('steam:account'),
  getSteamProfile: (force?: boolean) => ipcRenderer.invoke('steam:profile', force),
  pickProfileMedia: (slot: string) => ipcRenderer.invoke('profile:pick-media', slot),
  saveSteamAccount: (input) => ipcRenderer.invoke('steam:save', input),
  removeSteamAccount: () => ipcRenderer.invoke('steam:remove'),
  getEpicAccount: () => ipcRenderer.invoke('epic:account'),
  loginEpic: () => ipcRenderer.invoke('epic:login'),
  loginEpicWithCode: (code) => ipcRenderer.invoke('epic:login-code', code),
  removeEpicAccount: () => ipcRenderer.invoke('epic:remove'),
  getFriends: (force) => ipcRenderer.invoke('friends:get', force === true),
  onFriendsChanged: (callback) => {
    const listener = (): void => callback()
    ipcRenderer.on('friends:changed', listener)
    return () => ipcRenderer.removeListener('friends:changed', listener)
  },
  openFriendChat: (friendId) => ipcRenderer.invoke('friends:chat', friendId),
  openExternalPage: (page) => ipcRenderer.invoke('external:open', page),
  getLauncherGames: () => ipcRenderer.invoke('launcher:games'),
  launchFromLauncher: (gameId) => ipcRenderer.invoke('launcher:launch', gameId),
  hideLauncher: () => ipcRenderer.send('launcher:hide'),
  resizeLauncher: (height) => ipcRenderer.send('launcher:resize', height),
  onLauncherShown: (callback) => {
    const listener = (): void => callback()
    ipcRenderer.on('launcher:shown', listener)
    return () => ipcRenderer.removeListener('launcher:shown', listener)
  },
  onShowView: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, view: AppView | 'friends'): void => callback(view)
    ipcRenderer.on('show-view', listener)
    return () => ipcRenderer.removeListener('show-view', listener)
  },
  getCaptures: (force) => ipcRenderer.invoke('captures:get', force),
  showCapture: (id) => ipcRenderer.invoke('captures:show', id),
  copyCapture: (id) => ipcRenderer.invoke('captures:copy', id),
  saveRecapImage: (rect, year) => ipcRenderer.invoke('recap:save-image', rect, year),
  getLogInfo: () => ipcRenderer.invoke('log:info'),
  openLog: () => ipcRenderer.invoke('log:open'),
  logError: (message) => ipcRenderer.send('log:renderer-error', message),
  reloadWindow: () => ipcRenderer.send('window:reload'),
  getEpicFreeGames: () => ipcRenderer.invoke('epic-free:get'),
  onEpicFreeChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, games: EpicFreeGame[]): void => callback(games)
    ipcRenderer.on('epic-free:changed', listener)
    return () => ipcRenderer.removeListener('epic-free:changed', listener)
  },
  openEpicFreeGame: (id) => ipcRenderer.invoke('epic-free:open', id),
  getPlayHistory: () => ipcRenderer.invoke('history:get'),
  getDrives: () => ipcRenderer.invoke('disk:drives'),
  getNowPlaying: () => ipcRenderer.invoke('now-playing:get'),
  onNowPlayingChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, entries: NowPlayingEntry[]): void => callback(entries)
    ipcRenderer.on('now-playing:changed', listener)
    return () => ipcRenderer.removeListener('now-playing:changed', listener)
  },
  getUpdate: (force) => ipcRenderer.invoke('update:get', force === true),
  onUpdateChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, status: UpdateStatus): void => callback(status)
    ipcRenderer.on('update:changed', listener)
    return () => ipcRenderer.removeListener('update:changed', listener)
  },
  installUpdate: () => ipcRenderer.invoke('update:install'),
  getGameDetails: (gameId) => ipcRenderer.invoke('game:details', gameId),
  getTrailer: (appId) => ipcRenderer.invoke('game:trailer', appId),
  openGameNews: (gameId, index) => ipcRenderer.invoke('game:news', gameId, index),
  getGamePage: (gameId) => ipcRenderer.invoke('game:page', gameId),
  getWishlist: (force) => ipcRenderer.invoke('wishlist:get', force),
  openStorePage: (appId) => ipcRenderer.invoke('wishlist:open', appId),
  getCommonGames: (friendId) => ipcRenderer.invoke('friends:common', friendId),
  listBackups: () => ipcRenderer.invoke('backup:list'),
  restoreBackup: (id) => ipcRenderer.invoke('backup:restore', id),
  getArtColor: (url) => ipcRenderer.invoke('art:color', url),
  focusGame: (gameId) => ipcRenderer.invoke('game:focus', gameId),
  setFullScreen: (on) => ipcRenderer.invoke('window:fullscreen', on === true),
  isFullScreen: () => ipcRenderer.invoke('window:is-fullscreen'),
  quitApp: () => ipcRenderer.send('app:quit'),
  onFullScreenChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, on: boolean): void => callback(on)
    ipcRenderer.on('fullscreen:changed', listener)
    return () => ipcRenderer.removeListener('fullscreen:changed', listener)
  }
}

contextBridge.exposeInMainWorld('api', api)
