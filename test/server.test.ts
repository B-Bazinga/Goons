import { afterAll, expect, test } from 'bun:test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Apps } from '../src/core/apps'
import { team } from './crew'
import { Engine } from '../src/core/engine'
import { Gate } from '../src/core/gate'
import { serve } from '../src/core/server'
import { Store, work } from '../src/core/store'
import { Vault } from '../src/core/vault'

const store = new Store(':memory:')
store.put('settings', { id: 'settings', at: 0, reserve: 0, started: false })
team(store)
const gate = new Gate(store), never = () => { throw new Error('no worker here') }
const vault = new Vault(store), apps = new Apps(store, vault), engine = new Engine(store, gate, { claude: never, chatgpt: never, gemini: never, opencode: never, key: never }, apps)
let windows = 0
const s = serve({ store, gate, engine, apps, vault, openWindow: () => { windows++ }, quit: () => {} })
const at = `http://127.0.0.1:${s.port}`
const call = async (name: string, body: unknown = {}, key = s.key) => { const r = await fetch(`${at}/api/${name}`, { method: 'POST', headers: { 'x-goons': key }, body: JSON.stringify(body) }); return { status: r.status, ...(r.status === 403 || r.status === 404 ? {} : await r.json()) } as { status: number; ok?: boolean; data?: any; error?: string } }
afterAll(() => s.stop())

test('nothing works without the key', async () => {
  for (const k of ['', 'x', 'a'.repeat(s.key.length)]) expect((await call('settings', { reserve: 50 }, k)).status).toBe(403)
  expect((await fetch(`${at}/live?k=wrong`)).status).toBe(403)
  expect((await fetch(`${at}/api/settings?k=${s.key}`)).status).toBe(404)
  expect(store.get('settings', 'settings')!.reserve).toBe(0)
})
test('another name for this computer is refused, so a web page cannot reach in', async () => {
  expect((await fetch(`${at}/api/window`, { method: 'POST', headers: { 'x-goons': s.key, host: 'evil.example' }, body: '{}' })).status).toBe(403)
  expect(windows).toBe(0)
})
test('the page itself holds no key', async () => {
  const t = await (await fetch(at)).text()
  expect(t).toContain('<div id="app">'); expect(t).not.toContain(s.key)
})
test('a bot can be made, changed and removed, and nonsense is refused', async () => {
  const looks = { kind: 'purse', color: '#12ab34', hat: 'cap', face: 'Calm', seed: 3, tempo: 99 }
  const b = { name: 'Penny', role: 'Money', job: 'Add up bills', line: 'Hi', tools: ['read', 'fly'], talk: { length: 9, humour: 0 }, looks }
  const r = await call('bot', b), saved = store.get('bots', r.data.id)!
  expect(saved.tools).toEqual(['read']); expect(saved.talk.length).toBe(2); expect(saved.looks.tempo).toBe(2)
  expect((await call('bot', { ...b, name: 'penny' })).error).toContain('already')
  expect((await call('bot', { ...b, name: 'You' })).ok).toBe(false)
  expect((await call('bot', { ...b, name: 'Bad', looks: { ...looks, color: '"><script>' } })).ok).toBe(false)
  expect((await call('bot', { ...b, name: 'x'.repeat(40) })).ok).toBe(false)
  expect((await call('dismiss', { id: r.data.id })).ok).toBe(true); expect(store.get('bots', r.data.id)!.left).toBeGreaterThan(0)
  const boss = store.all('bots').find((x) => x.looks.boss)!
  expect((await call('dismiss', { id: boss.id })).ok).toBe(false)
  await call('bot', { ...b, id: boss.id, name: 'Chief', tools: ['run'] })
  expect(store.get('bots', boss.id)).toMatchObject({ name: 'Chief', tools: ['run'], looks: { boss: true } })
})
test('only files of the job can be opened, and only web pages', async () => {
  const folder = join(work, 'one'); mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, 'a.md'), 'x')
  store.put('jobs', { id: 'j1', at: 1, title: 'One', request: '', bot: store.all('bots')[1]!.id, state: 'done', points: [], rounds: 0, folder, trail: [], opened: [] } as any)
  expect((await call('files', { job: 'j1' })).data).toMatchObject([{ path: 'a.md', size: 1 }])
  for (const path of ['..', '../../x', 'C:/Windows/System32/calc.exe', 'missing.md/../../../']) expect((await call('open', { job: 'j1', path })).ok).toBe(false)
  for (const url of ['file:///C:/Windows', 'javascript:alert(1)', 'ms-settings:']) expect((await call('open', { url })).ok).toBe(false)
  expect((await call('files', { job: 'nope' })).ok).toBe(false)
})
test('files can be handed over, but nothing outside that place can', async () => {
  const give = async (name: string, k = s.key) => { const r = await fetch(`${at}/api/give?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'x-goons': k }, body: 'a,b' }); return { status: r.status, ...(r.status === 404 ? {} : await r.json()) } as any }
  expect((await give('x.csv', 'wrong')).ok).toBeUndefined()
  const a = await give('../../evil.csv')
  expect(a.data).toMatchObject({ name: 'evil.csv', size: 3 })
  expect((await give('CON<>:?.txt')).data.name).toBe('CON____.txt')
  expect((await give('...')).ok).toBe(false)
  expect((await call('say', { room: 'boss', text: 'x', files: ['../../../goons.db'] })).ok).toBe(false)
  expect((await call('say', { room: 'boss', text: 'x', files: ['C:/Windows/win.ini'] })).ok).toBe(false)
  expect((await call('say', { room: 'boss', text: 'read it', files: [a.data.path] })).ok).toBe(true)
  expect(store.all('messages').findLast((m) => m.from === 'you')!.files).toEqual([{ name: 'evil.csv', size: 3 }])
})
test('a window sees changes as they happen', async () => {
  const seen: any[] = [], w = new WebSocket(`ws://127.0.0.1:${s.port}/live?k=${s.key}`)
  w.onmessage = (e) => seen.push(JSON.parse(e.data as string))
  await new Promise((r) => { w.onopen = r }); await Bun.sleep(30)
  expect(seen[0].t).toBe('all')
  await call('settings', { reserve: 900 }); await Bun.sleep(30)
  expect(seen.at(-1)).toMatchObject({ t: 'row', table: 'settings', row: { reserve: 50 } })
  w.close()
})
test('a page that a bot made can be looked at, but it is locked in', async () => {
  const folder = join(work, 'pages'); mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, 'a.html'), '<h1>Hi</h1><script>1</script>'); writeFileSync(join(folder, 'b.txt'), 'plain')
  store.put('jobs', { id: 'pg', at: 1, request: '', title: 'P', bot: 'pip', state: 'done', folder, points: [], rounds: 0, sessions: {}, grants: [], trail: [] })
  const a = (await call('peek', { job: 'pg', path: 'a.html' })).data, b = (await call('peek', { job: 'pg', path: 'b.txt' })).data
  expect(b).toEqual({ text: 'plain' })
  const r = await fetch(`${at}/page/${a.page}`), rules = r.headers.get('content-security-policy')!
  expect(await r.text()).toContain('<h1>Hi</h1>')
  expect(rules).toContain("default-src 'none'"); expect(rules).toContain('sandbox allow-scripts'); expect(rules).not.toContain('allow-same-origin'); expect(rules).not.toContain('connect-src')
  expect((await fetch(`${at}/page/x`)).status).toBe(404); expect(a.page).not.toContain(s.key)
  expect((await call('peek', { job: 'pg', path: '../other.html' })).status).toBe(400)
})
