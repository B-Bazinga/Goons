import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** where Windows keeps the person's desktop, documents and downloads; they are often moved into OneDrive */
const NAMES: [string, string][] = [['Desktop', 'Desktop'], ['Documents', 'Personal'], ['Downloads', '{374DE290-123F-4565-9164-39C4925E467B}'], ['Pictures', 'My Pictures']]
export function readPlaces(out: string, env: Record<string, string | undefined> = process.env, there = existsSync): string {
  const known = new Map(out.split(/\r?\n/).map((l) => /^\s+(.+?)\s+REG_(?:EXPAND_)?SZ\s+(.+)$/.exec(l)).filter((m) => !!m).map((m) => [m[1]!, m[2]!.trim().replace(/%(\w+)%/g, (all, n) => env[n] || env[n.toUpperCase()] || all)]))
  return NAMES.map(([n, k]) => [n, known.get(k) || join(homedir(), n)] as const).filter(([, p]) => there(p)).map(([n, p]) => `${n} is ${p}`).join(', ')
}
let found: string | undefined
export function places(): string {
  if (found !== undefined) return found
  let out = ''
  if (process.platform === 'win32') try { out = Bun.spawnSync(['reg', 'query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders'], { windowsHide: true, timeout: 3000 }).stdout.toString() } catch { /* then the usual places */ }
  return (found = readPlaces(out))
}
