import { execFile } from 'node:child_process'

/**
 * Ramène au premier plan la fenêtre d'un programme lancé depuis le dossier du jeu.
 * Le dossier passe par une variable d'environnement : aucun texte venu du jeu n'entre dans la commande.
 * Windows n'autorise ce changement de premier plan que parce que l'application l'a déjà (clic de l'utilisateur).
 */
const SCRIPT = `
$dossier = $env:CENTRALISATION_DOSSIER_JEU.TrimEnd('\\') + '\\'
$p = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.Path -and $_.Path.StartsWith($dossier, [StringComparison]::OrdinalIgnoreCase) } | Select-Object -First 1
if (-not $p) { exit 3 }
Add-Type -Namespace Centralisation -Name Fenetre -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int n); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);'
if ([Centralisation.Fenetre]::IsIconic($p.MainWindowHandle)) { [void][Centralisation.Fenetre]::ShowWindowAsync($p.MainWindowHandle, 9) }
if (-not [Centralisation.Fenetre]::SetForegroundWindow($p.MainWindowHandle)) { exit 4 }
`

/** `unsupported` : système sans moyen commun de passer à la fenêtre d'un autre programme (Linux). */
export type FocusResult = 'ok' | 'not-found' | 'failed' | 'unsupported'

export function focusGameWindow(folder: string): Promise<FocusResult> {
  if (process.platform !== 'win32') return Promise.resolve('unsupported')
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT],
      { windowsHide: true, timeout: 10_000, env: { ...process.env, CENTRALISATION_DOSSIER_JEU: folder } },
      (error) => {
        if (!error) return resolve('ok')
        resolve((error as { code?: unknown }).code === 3 ? 'not-found' : 'failed')
      }
    )
  })
}
