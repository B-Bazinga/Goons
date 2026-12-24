import { existsSync, readdirSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path'
import { home } from './store'

const win = process.platform === 'win32'
const fold = (p: string) => (win ? p.toLowerCase() : p)

/** The real place a path points to: links and short names followed, also when the last part does not exist yet. */
export function real(path: string, cwd: string): string | null {
  let p = path.trim()
  if (!p || p.includes('\0')) return null
  if (p === '~' || p.startsWith('~/') || p.startsWith('~\\')) p = join(homedir(), p.slice(1))
  if (win) {
    const m = /^\/(?:cygdrive\/)?([a-z])(\/.*)?$/i.exec(p)
    if (m) p = `${m[1]}:${m[2] || '/'}`
    if (/^(\\\\|\/\/)/.test(p)) return null // another computer, or a device
    if (/:/.test(p.replace(/^[a-z]:/i, ''))) return null // hidden streams, env:, HKCU:
    if (/^[a-z]:($|[^\\/])/i.test(p)) return null // "D:file" depends on a hidden folder
  }
  p = isAbsolute(p) ? resolve(p) : resolve(cwd, p)
  let head = p
  const tail: string[] = []
  while (!existsSync(head)) {
    const up = dirname(head)
    if (up === head) break
    tail.unshift(basename(head).replace(/[. ]+$/, '') || basename(head))
    head = up
  }
  try { head = realpathSync.native(head) } catch { return null }
  return tail.length ? join(head, ...tail) : head
}
export function inside(path: string, folder: string): boolean {
  const a = fold(path), b = fold(folder).replace(/[\\/]+$/, '')
  return a === b || a.startsWith(b + sep)
}

const H = homedir()
const L = process.env.LOCALAPPDATA || join(H, 'AppData', 'Local')
const R = process.env.APPDATA || join(H, 'AppData', 'Roaming')
const realOr = (p: string) => { try { return realpathSync.native(p) } catch { return p } }
/** Places no bot may open, whatever a job says. */
export const secretPlaces = () => [
  home, ...['.ssh', '.gnupg', '.aws', '.azure', '.kube', '.claude', '.claude.json', '.codex', '.gemini', '.password-store', '.docker', '.config/gh', '.config/gcloud', '.local/share/opencode'].map((x) => join(H, x)),
  ...['Google/Chrome/User Data', 'Microsoft/Edge/User Data', 'BraveSoftware', 'Microsoft/Credentials', 'Microsoft/Vault', '1Password', 'Programs/Bitwarden'].map((x) => join(L, x)),
  ...['Mozilla/Firefox', 'Microsoft/Credentials', 'Microsoft/Protect', 'Microsoft/Crypto', 'Bitwarden', '1Password', 'gcloud', 'GitHub CLI', 'Claude', 'Opera Software'].map((x) => join(R, x)),
].map(realOr)
const SECRET_NAME = /^(\.env(\..+)?|\.netrc|_netrc|\.npmrc|\.pypirc|\.git-credentials|\.credentials\.json|credentials(\.json)?|id_(rsa|dsa|ecdsa|ed25519)(\..+)?|.+\.(pem|pfx|p12|key|kdbx|ppk|jks)|login data|cookies|ntds\.dit|sam)$/i
const HARMLESS = /^\.env\.(example|sample|template)$/i
export const secretName = (n: string) => SECRET_NAME.test(n) && !HARMLESS.test(n)
export function secret(path: string): boolean {
  if (secretPlaces().some((s) => inside(path, s))) return true
  return path.split(/[\\/]/).some(secretName)
}
/** copies Goons made before a change: bots may read them, never write them */
export const kept = (path: string) => inside(path, join(realOr(home), 'kept')) && !path.split(/[\\/]/).slice(-1).some(secretName)
/** true when a folder contains a secret place, or secret files near its top */
export function holdsSecrets(folder: string, depth = 3): boolean {
  if (secretPlaces().some((s) => inside(s, folder) && existsSync(s))) return true
  const look = (d: string, n: number): boolean => {
    try {
      return readdirSync(d, { withFileTypes: true }).some((e) => secretName(e.name) || (n > 0 && e.isDirectory() && !['node_modules', '.git', 'dist', 'target', '.venv'].includes(e.name) && look(join(d, e.name), n - 1)))
    } catch { return false }
  }
  return look(folder, depth)
}
/** words in a command that point at a secret place even when the path cannot be read */
export const secretWords = /(\.ssh|\.gnupg|\.goons|\.aws|\.codex|\.credentials|git-credentials|login data|user data|id_rsa|id_ed25519|\.kdbx|\.npmrc|\.netrc|cmdkey|mimikatz|dpapi|protecteddata|(^|[\s"'\\/=])\.env($|[\s"';|&)]|\.(?!example|sample|template)))/i
