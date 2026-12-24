import { afterAll, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inFolder, type Own, Programs, SOURCES } from '../src/core/programs'
import { Store } from '../src/core/store'
import type { Plan } from '../src/shared/types'

const win = process.platform === 'win32', real = readFileSync(win ? 'C:\\Windows\\System32\\cmd.exe' : '/bin/sh'), root = mkdtempSync(join(tmpdir(), 'goons-prog-'))
let slow = 0
const web = Bun.serve({ port: 0, hostname: '127.0.0.1', async fetch(r) {
  if (new URL(r.url).pathname === '/slow') return new Response(new ReadableStream({ async start(c) { for (let i = 0; i < 200; i++) { c.enqueue(new Uint8Array(1000)); slow++; await Bun.sleep(10) } c.close() } }).pipeThrough(new TransformStream()))
  return new Response(real)
} })
afterAll(() => { web.stop(true); rmSync(root, { recursive: true, force: true }) })
const sum = createHash('sha256').update(real).digest('hex'), url = `http://127.0.0.1:${web.port}`
function make(o: { sum?: string; url?: string; from?: RegExp; exit?: number } = {}) {
  const store = new Store(':memory:'), steps: string[] = []
  let signed = false
  store.put('plans', { id: 'claude', at: 0, name: 'Claude', program: '', found: false, signedIn: false, on: true, order: 1, meters: [], models: [], model: '', setup: { step: 'get' } } as Plan)
  store.onChange = (_, row) => { const s = (row as Plan)?.setup?.step; if (s && steps.at(-1) !== s) steps.push(s) }
  const look = async () => { const program = inFolder(join(root, 'claude'), 'claude.exe'); store.set('plans', 'claude', { program, found: !!program, signedIn: signed && !!program }); if (steps.includes('sign')) signed = !o.exit }
  const p = new Programs(store, root, look, { ...SOURCES, claude: { exe: 'claude.exe', from: o.from || /^http:\/\/127\.0\.0\.1:/, login: win ? ['/c', `exit ${o.exit || 0}`] : ['-c', `exit ${o.exit || 0}`], latest: async () => ({ url: o.url || url, sum: o.sum || sum, kind: 'sha256', size: real.length }) } })
  return { store, p, steps, plan: () => store.get('plans', 'claude')! }
}
test('one click fetches the program, checks it and opens the sign-in; a program that is there is not fetched again', async () => {
  const a = make()
  expect(a.plan().setup).toBeUndefined() // left over from before
  await a.p.start('claude')
  expect(a.steps).toEqual(['get', 'sign']); expect(a.plan().found).toBe(true); expect(a.plan().setup).toBeUndefined(); expect(readdirSync(root)).toEqual(['claude'])
  const at = a.plan().program; expect(at.startsWith(root)).toBe(true)
  rmSync(join(root, 'claude'), { recursive: true })
})
test('something that is not what the maker published, or comes from elsewhere, is thrown away', async () => {
  const a = make({ sum: 'f'.repeat(64) }); await a.p.start('claude')
  expect(a.plan().note).toContain('not what the maker published'); expect(existsSync(join(root, 'claude'))).toBe(false); expect(readdirSync(root)).toEqual([])
  const b = make({ from: /^https:\/\/example\.com/ }); await b.p.start('claude')
  expect(b.plan().note).toContain('does not come from the maker')
})
test('it can be stopped half way, and nothing is left behind', async () => {
  const a = make({ url: `${url}/slow` }), run = a.p.start('claude')
  while (slow < 5) await Bun.sleep(5)
  void a.p.start('claude') // a second click changes nothing
  a.p.stop('claude'); await run
  expect(a.plan().setup).toBeUndefined(); expect(a.plan().note).toBe(''); expect(readdirSync(root)).toEqual([])
})
test('a sign-in nobody finishes is said', async () => {
  const a = make({ exit: 1 }); await a.p.start('claude')
  expect(a.plan().note).toBe('The sign-in was not finished.'); expect(a.plan().found).toBe(true)
})
test('the makers’ own download lists are read the way they are written', async () => {
  const json = async (u: string): Promise<any> => u.includes('manifest.json') ? { platforms: { 'win32-x64': { binary: 'claude.exe', checksum: 'aa', size: 5 } } } : u.includes('windows_amd64') ? { version: '1', url: 'https://storage.googleapis.com/antigravity-public/x/cli.exe', sha512: 'bb' } : { assets: ['codex-package-x86_64-pc-windows-msvc.tar.gz', 'opencode-windows-x64.zip'].map((name) => ({ name, size: 9, digest: 'sha256:cc', browser_download_url: `https://github.com/${name.startsWith('codex') ? 'openai/codex' : 'anomalyco/opencode'}/releases/download/v1/${name}` })) }
  for (const id of ['claude', 'chatgpt', 'gemini', 'opencode'] as Own[]) { const p = await SOURCES[id].latest(json, async () => '2.1.0\n'); expect(p.url).toMatch(SOURCES[id].from); expect(p.sum).toMatch(/^(aa|bb|cc)$/) }
})
