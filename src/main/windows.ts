import { execFile } from 'node:child_process'

export interface UninstallEntry {
  displayName: string | null
  installLocation: string | null
  uninstallString: string | null
  displayIcon: string | null
  estimatedSizeKb: number | null
}

export interface WindowsInfo {
  steamPath: string | null
  uninstallEntries: UninstallEntry[]
}

/**
 * Lit le registre en une seule passe PowerShell, qui sort du JSON en UTF-8.
 * `reg.exe` écrit dans la page de code OEM et abîmerait les accents des noms de jeux.
 */
const SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$steam = (Get-ItemProperty 'HKCU:\\Software\\Valve\\Steam').SteamPath
$keys = 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
        'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
        'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
# Battle.net et ses jeux, Ubisoft Connect et ses jeux (désinstallés par uplay://uninstall/<id>).
$entries = @(Get-ItemProperty $keys | Where-Object {
  $_.UninstallString -like '*Blizzard Uninstaller*' -or $_.UninstallString -like '*uplay://uninstall/*' -or $_.UninstallString -like '*Ubisoft Game Launcher*Uninstall.exe*'
} | ForEach-Object {
  [pscustomobject]@{
    displayName = $_.DisplayName
    installLocation = $_.InstallLocation
    uninstallString = $_.UninstallString
    displayIcon = $_.DisplayIcon
    estimatedSizeKb = $_.EstimatedSize
  }
})
[pscustomobject]@{ steamPath = $steam; uninstallEntries = $entries } | ConvertTo-Json -Depth 4 -Compress
`

export function readWindowsInfo(): Promise<WindowsInfo> {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT],
      { windowsHide: true, timeout: 20_000, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8' },
      (err, stdout) => {
        if (err) return reject(err)
        try {
          const raw = JSON.parse(stdout.trim()) as { steamPath: string | null; uninstallEntries: unknown }
          const list = Array.isArray(raw.uninstallEntries) ? raw.uninstallEntries : raw.uninstallEntries ? [raw.uninstallEntries] : []
          resolve({
            steamPath: raw.steamPath ? raw.steamPath.replace(/\//g, '\\') : null,
            uninstallEntries: list.map(normalizeEntry)
          })
        } catch (parseErr) {
          reject(parseErr)
        }
      }
    )
  })
}

function normalizeEntry(e: Record<string, unknown>): UninstallEntry {
  const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
  const icon = str(e.displayIcon)
  return {
    displayName: str(e.displayName),
    installLocation: str(e.installLocation),
    uninstallString: str(e.uninstallString),
    // DisplayIcon peut valoir `"C:\\…\\jeu.exe",0` : on ne garde que le chemin.
    displayIcon: icon ? icon.replace(/,\s*-?\d+$/, '').replace(/^"|"$/g, '') : null,
    estimatedSizeKb: typeof e.estimatedSizeKb === 'number' && e.estimatedSizeKb > 0 ? e.estimatedSizeKb : null
  }
}
