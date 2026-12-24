import { existsSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/** Goons starts with Windows through a link in the person's own Startup folder: easy to see, and easy to take away. */
const START = join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs')
export const START_LINK = join(START, 'Goons.lnk'), AUTO_LINK = join(START, 'Startup', 'Goons.lnk')
const q = (s: string) => `'${s.replaceAll("'", "''")}'`
export function link(at: string, exe: string, args = '') {
  Bun.spawnSync(['powershell', '-NoProfile', '-Command', `$s = (New-Object -ComObject WScript.Shell).CreateShortcut(${q(at)}); $s.TargetPath = ${q(exe)}; $s.Arguments = ${q(args)}; $s.WorkingDirectory = ${q(dirname(exe))}; $s.Description = 'A team of bots for the things you would rather not do'; $s.Save()`], { windowsHide: true })
  return existsSync(at)
}
export const startsAlone = () => existsSync(AUTO_LINK)
/** started that way it has no window, only the mark beside the clock */
export const setAlone = (on: boolean, exe: string) => { if (on) return link(AUTO_LINK, exe, '--quiet'); rmSync(AUTO_LINK, { force: true }); return true }
