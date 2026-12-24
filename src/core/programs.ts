import { createHash } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, renameSync, rmSync, statfsSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import type { Plan } from '../shared/types'
import type { Store } from './store'
import { cleanEnv } from './workers/types'

/** Setting up an AI plan with one click: Goons fetches the maker's own program, checks it against the maker's checksum, keeps it in a folder of its own and opens the sign-in page. */
export type Own = 'claude' | 'chatgpt' | 'gemini' | 'opencode'
export const OWN: Own[] = ['claude', 'chatgpt', 'gemini', 'opencode']
interface Parcel { url: string; sum: string; kind: 'sha256' | 'sha512'; size?: number; /** the name of the program inside, when it comes packed */ packed?: boolean }
interface Source { exe: string; /** where the files may come from */ from: RegExp; latest: (json: (u: string) => Promise<any>, text: (u: string) => Promise<string>) => Promise<Parcel>; login?: string[] }
const asset = (repo: string, name: string): Source['latest'] => async (json) => {
  const a = (await json(`https://api.github.com/repos/${repo}/releases/latest`)).assets?.find((x: any) => x.name === name), sum = String(a?.digest || '')
  if (!a || !sum.startsWith('sha256:')) throw new Error('The maker’s download page has changed. Try again later.')
  return { url: a.browser_download_url, sum: sum.slice(7), kind: 'sha256', size: a.size, packed: true }
}
const GITHUB = /^https:\/\/github\.com\/(openai|anomalyco|sst)\//
export const SOURCES: Record<Own, Source> = {
  claude: { exe: 'claude.exe', from: /^https:\/\/downloads\.claude\.ai\//, login: ['auth', 'login'], latest: async (json, text) => {
    const at = 'https://downloads.claude.ai/claude-code-releases', v = (await text(`${at}/latest`)).trim()
    if (!/^\d+\.\d+\.\d+[\w.-]*$/.test(v)) throw new Error('The maker’s download page has changed. Try again later.')
    const p = (await json(`${at}/${v}/manifest.json`)).platforms['win32-x64']
    return { url: `${at}/${v}/win32-x64/${p.binary}`, sum: p.checksum, kind: 'sha256', size: p.size }
  } },
  chatgpt: { exe: 'codex.exe', from: GITHUB, login: ['login'], latest: asset('openai/codex', 'codex-package-x86_64-pc-windows-msvc.tar.gz') },
  gemini: { exe: 'agy.exe', from: /^https:\/\/storage\.googleapis\.com\/antigravity-public\//, login: ['login'], latest: async (json) => {
    const m = await json('https://antigravity-cli-auto-updater-974169037036.us-central1.run.app/manifests/windows_amd64.json')
    return { url: m.url, sum: m.sha512, kind: 'sha512' }
  } },
  opencode: { exe: 'opencode.exe', from: GITHUB, latest: asset('sst/opencode', 'opencode-windows-x64.zip') },
}
/** the program inside a folder, wherever its maker put it */
export function inFolder(dir: string, exe: string, depth = 4): string {
  let l: import('node:fs').Dirent[] = []
  try { l = readdirSync(dir, { withFileTypes: true }) } catch { return '' }
  if (l.some((e) => e.isFile() && e.name.toLowerCase() === exe)) return join(dir, exe)
  for (const e of l) if (e.isDirectory() && depth > 0) { const p = inFolder(join(dir, e.name), exe, depth - 1); if (p) return p }
  return ''
}

export class Programs {
  private busy = new Map<Own, AbortController>()
  constructor(private store: Store, private root: string, /** looks again which plans are ready */ private look: () => Promise<unknown>, private sources = SOURCES) {
    // a setup does not outlive Goons
    for (const p of store.all('plans')) if (p.setup) store.set('plans', p.id, { setup: undefined })
    if (existsSync(root)) for (const n of readdirSync(root)) if (n.endsWith('.new')) rmSync(join(root, n), { recursive: true, force: true })
  }
  private set(id: Own, setup: Plan['setup'], note?: string) { if (this.store.get('plans', id)) this.store.set('plans', id, { setup, ...(note !== undefined ? { note } : {}) }) }
  stop(id: Own) { this.busy.get(id)?.abort() }
  close() { for (const c of this.busy.values()) c.abort() }
  /** everything a plan needs until it is ready; what is already there is left out */
  async start(id: Own): Promise<void> {
    if (this.busy.has(id)) return
    const stop = new AbortController(), s = this.sources[id]
    this.busy.set(id, stop)
    this.set(id, { step: 'get' }, '')
    let bad = ''
    try {
      if (!this.store.get('plans', id)?.found) { await this.fetch(id, s, stop.signal); await this.look() }
      const p = this.store.get('plans', id)!
      if (!p.found) throw new Error(p.note || 'The program did not start.')
      if (!p.signedIn && s.login) { this.set(id, { step: 'sign' }); await this.login(p.program, s.login, stop.signal) }
    } catch (e) { bad = stop.signal.aborted ? '' : e instanceof Error ? e.message : 'It did not work.' }
    this.busy.delete(id)
    this.set(id, undefined)
    await this.look()
    if (bad && !this.store.get('plans', id)?.signedIn) this.set(id, undefined, bad)
  }
  private async fetch(id: Own, s: Source, signal: AbortSignal) {
    const web = async (u: string) => {
      const r = await fetch(u, { headers: { 'user-agent': 'goons' }, signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]) }).catch(() => null)
      if (!r?.ok) throw new Error(r?.status === 403 || r?.status === 429 ? 'The maker’s download page is busy. Try again in a few minutes.' : 'The maker’s download page could not be reached. Is this computer online?')
      return r
    }
    const p = await s.latest(async (u) => (await web(u)).json(), async (u) => (await web(u)).text())
    if (!s.from.test(p.url)) throw new Error('The download does not come from the maker. Nothing was fetched.')
    const dir = join(this.root, id), fresh = `${dir}.new`, file = join(fresh, p.packed ? 'parcel' : s.exe)
    rmSync(fresh, { recursive: true, force: true }); mkdirSync(fresh, { recursive: true })
    try {
      const r = await fetch(p.url, { headers: { 'user-agent': 'goons' }, signal })
      if (!r.ok || !r.body) throw new Error('The download did not start. Try again.')
      const of = p.size || Number(r.headers.get('content-length')) || undefined, d = statfsSync(fresh)
      if (of && d.bavail * d.bsize < of * (p.packed ? 4 : 1.2)) throw new Error('There is not enough room on this computer.')
      const h = openSync(file, 'w'), sum = createHash(p.kind)
      let got = 0, told = 0
      this.set(id, { step: 'get', got, of })
      try {
        const from = r.body.getReader()
        for (;;) {
          let quiet: Timer | undefined
          const { done, value } = await Promise.race([from.read(), new Promise<never>((_, no) => { quiet = setTimeout(() => no(new Error('The download stopped. Try again.')), 60000) })]).finally(() => clearTimeout(quiet))
          if (done) break
          writeSync(h, value); sum.update(value); got += value.length
          if (Date.now() - told > 400) { told = Date.now(); this.set(id, { step: 'get', got, of }) }
        }
      } finally { closeSync(h) }
      signal.throwIfAborted()
      if (sum.digest('hex') !== p.sum.toLowerCase()) throw new Error('What arrived is not what the maker published. It was thrown away.')
      if (p.packed) {
        this.set(id, { step: 'unpack' })
        const t = Bun.spawn([process.platform === 'win32' ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar', '-xf', file, '-C', fresh], { stdout: 'ignore', stderr: 'ignore', stdin: 'ignore', windowsHide: true, signal })
        if ((await t.exited) !== 0) throw new Error('The download could not be unpacked.')
        rmSync(file, { force: true })
      }
      if (!inFolder(fresh, s.exe)) throw new Error('The program was not in the download.')
      signal.throwIfAborted()
      try { rmSync(dir, { recursive: true, force: true }); renameSync(fresh, dir) } catch { throw new Error('The old program is still in use. Let its jobs finish, then try again.') }
    } finally { rmSync(fresh, { recursive: true, force: true }) }
  }
  /** the maker's program opens its own page in the browser and waits there for the person */
  private async login(program: string, args: string[], signal: AbortSignal) {
    const p = Bun.spawn([program, ...args], { env: cleanEnv(), stdout: 'ignore', stderr: 'ignore', stdin: 'pipe', windowsHide: true, signal: AbortSignal.any([signal, AbortSignal.timeout(10 * 60000)]) })
    if ((await p.exited) !== 0) throw new Error('The sign-in was not finished.')
  }
}
