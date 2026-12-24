import { afterAll, expect, test } from 'bun:test'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Apps } from '../src/core/apps'
import { DRAW_CAGE, drawPage } from '../src/core/draw'
import { Engine } from '../src/core/engine'
import { Gate } from '../src/core/gate'
import { decide, stricter, type Where } from '../src/core/rules'
import { serve } from '../src/core/server'
import { Store, work } from '../src/core/store'
import { Vault } from '../src/core/vault'
import type { Run, Starters, Worker } from '../src/core/workers/types'
import type { Action, Settings } from '../src/shared/types'
import { team } from './crew'

// a pretend AI: what it answers to a message, and what it was told
let answer: (r: Run, what: 'plan' | 'work' | 'check') => void = () => {}
const told: string[] = []
const store = new Store(':memory:'); team(store)
store.put('settings', { id: 'settings', at: 0, reserve: 0, started: true })
store.put('plans', { id: 'claude', at: 0, name: 'Claude', engine: 'claude', program: 'x', found: true, signedIn: true, on: true, order: 0, meters: [], models: [], model: 'm' } as any)
const start = (_: unknown, run: Run): Worker => { const p = (run.schema as any)?.properties; told.push(run.brief + (run as any).system); setTimeout(() => answer(run, p?.kind ? 'plan' : p?.points ? 'check' : 'work'), 1); return { tell: () => {}, stop: () => {} } }
const gate = new Gate(store), vault = new Vault(store), apps = new Apps(store, vault), engine = new Engine(store, gate, { claude: start } as unknown as Starters, apps)
const s = serve({ store, gate, engine, apps, vault, openWindow: () => {}, quit: () => {} }), at = `http://127.0.0.1:${s.port}`
const call = async (name: string, body: unknown = {}) => (await fetch(`${at}/api/${name}`, { method: 'POST', headers: { 'x-goons': s.key }, body: JSON.stringify(body) })).json() as Promise<any>
afterAll(() => s.stop())
const give = (r: Run, data: object) => r.on({ t: 'result', text: '', data })
const until = async (f: () => unknown) => { for (let i = 0; i < 300; i++) { if (f()) return; await Bun.sleep(5) } throw new Error('it did not happen') }
const talk = (reply: string) => { answer = (r) => give(r, { kind: 'talk', reply, title: '', done: [] }) }
const ended = (id: string, more: object = {}) => { const folder = join(work, id); mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, 'a.md'), 'x'); store.put('jobs', { id, at: 1, ended: 2, request: '', title: id, bot: 'pip', state: 'done', folder, points: [], rounds: 0, sessions: {}, grants: [], trail: [], ...more } as any); return folder }

test('a chat begins with the first message, gets a name, and stands apart from the other talks', async () => {
  talk('Hello there.')
  expect((await call('say', { room: 'chat:nope', text: 'x' })).ok).toBe(false)
  expect((await call('say', { room: 'chat:first01', text: 'What is a good name for a boat?' })).ok).toBe(true)
  await until(() => store.all('messages').some((m) => m.room === 'chat:first01' && m.text === 'Hello there.'))
  expect(store.get('chats', 'chat:first01')).toMatchObject({ title: 'What is a good name for a boat?' })
  expect(store.all('messages').some((m) => m.room === 'boss')).toBe(false)
  expect((await call('chat', { id: 'chat:first01', title: ' ' })).ok).toBe(false)
  await call('chat', { id: 'chat:first01', title: 'Boats' })
  expect(store.get('chats', 'chat:first01')).toMatchObject({ title: 'Boats', named: true })
})
test('a job given in a chat reports there, and only there', async () => {
  answer = (r, w) => (w === 'plan' ? give(r, { kind: 'job', reply: 'Pip does it.', title: 'Boat names', done: ['Three names'], parts: [{ who: 'Pip', name: '', role: '', job: 'names', needs: [] }] }) : w === 'work' ? r.on({ t: 'result', text: 'Ada, Bo, Cy.' }) : give(r, { points: [{ number: 1, ok: true, given: true, proof: 'Seen.' }], more: false, why: '' }))
  await call('say', { room: 'chat:second2', text: 'Three boat names' })
  await until(() => store.all('jobs').some((j) => j.home === 'chat:second2' && j.state === 'done'))
  const j = store.all('jobs').find((x) => x.home === 'chat:second2')!
  expect(store.all('messages').filter((m) => m.kind === 'result').map((m) => m.room).sort()).toEqual([j.id, 'chat:second2'].sort())
  expect(store.get('chats', 'chat:second2')!.title).toBe('Boat names')
})
test('a project groups chats, and what it says goes along', async () => {
  expect((await call('project', { name: '' })).ok).toBe(false)
  const { id } = (await call('project', { name: 'Goa', about: 'No flights before eight.' })).data
  talk('Fine.'); told.length = 0
  await call('say', { room: 'chat:third03', text: 'Hi', project: id })
  await until(() => told.length)
  expect(store.get('chats', 'chat:third03')!.project).toBe(id); expect(told.join()).toContain('No flights before eight.')
  expect((await call('chat', { id: 'chat:third03', project: 'nope' })).ok).toBe(false)
  await call('project-drop', { id })
  expect(store.get('projects', id)).toBeUndefined(); expect(store.get('chats', 'chat:third03')!.project).toBeUndefined()
})
test('a chat in the archive comes back when something is said there', async () => {
  await call('chat', { id: 'chat:first01', archived: true }); expect(store.get('chats', 'chat:first01')!.archived).toBeGreaterThan(0)
  talk('Yes?'); await call('say', { room: 'chat:first01', text: 'One more thing' })
  expect(store.get('chats', 'chat:first01')!.archived).toBeUndefined()
})
test('deleting a chat keeps the files unless they are chosen too, and never touches the record', async () => {
  const a = ended('keep-it', { home: 'chat:first01' }), n = store.all('deeds').length
  await call('chat-drop', { ids: ['chat:first01'] })
  expect(store.get('chats', 'chat:first01')).toBeUndefined(); expect(store.get('jobs', 'keep-it')).toBeUndefined(); expect(store.all('messages').some((m) => m.room === 'chat:first01')).toBe(false)
  expect(existsSync(join(a, 'a.md'))).toBe(true); expect(store.all('deeds').length).toBe(n)
  const b = ended('take-it', { home: 'chat:second2' })
  await call('chat-drop', { ids: ['chat:second2'], files: true }); expect(existsSync(b)).toBe(false)
  expect((await call('chat-drop', { ids: ['chat:second2'] })).ok).toBe(false)
})
test('the main room is emptied but stays, and a folder outside the place for work is never thrown away', async () => {
  const far = join(work, '..', 'mine'); mkdirSync(far, { recursive: true }); writeFileSync(join(far, 'dear.txt'), 'x')
  ended('far', { folder: far, home: 'boss' }); store.put('messages', { id: 'm1', at: 1, room: 'boss', from: 'you', kind: 'text', text: 'x' })
  await call('chat-drop', { ids: ['boss'], files: true })
  expect(existsSync(join(far, 'dear.txt'))).toBe(true); expect(store.all('messages').some((m) => m.room === 'boss')).toBe(false); expect(store.get('bots', 'boss')).toBeDefined()
  ended('root', { folder: work }); await call('forget', { jobs: ['root'], files: true }); expect(existsSync(work)).toBe(true)
})
test('files are listed over all jobs and can be deleted one by one, but nothing outside the job', async () => {
  const folder = ended('art'); writeFileSync(join(folder, 'pic.png'), Buffer.from('89504e47', 'hex')); writeFileSync(join(folder, 'flow.mmd'), 'flowchart LR\n A-->B')
  const l = (await call('artifacts')).data as { job: string; path: string }[]
  expect(l.filter((f) => f.job === 'art').map((f) => f.path).sort()).toEqual(['a.md', 'flow.mmd', 'pic.png'])
  expect((await call('peek', { job: 'art', path: 'pic.png' })).data.picture).toStartWith('data:image/png;base64,')
  expect((await call('peek', { job: 'art', path: 'flow.mmd' })).data.text).toContain('flowchart')
  for (const path of ['../far/x', '..', '.', '']) expect((await call('file-drop', { files: [{ job: 'art', path }] })).ok).toBe(false)
  expect((await call('file-drop', { files: [{ job: 'art', path: 'pic.png' }] })).ok).toBe(true)
  expect(existsSync(join(folder, 'pic.png'))).toBe(false); expect(existsSync(join(folder, 'a.md'))).toBe(true)
})
test('several files can be looked at small, and nothing outside their job', async () => {
  const folder = ended('looks'), other = ended('looks2'), far = join(work, '..', 'mine2'); mkdirSync(far, { recursive: true }); writeFileSync(join(far, 'p.png'), 'x')
  writeFileSync(join(folder, 'pic.png'), Buffer.from('89504e47', 'hex')); writeFileSync(join(folder, 'page.html'), '<h1>Hi</h1><script>1</script>'); writeFileSync(join(folder, 'old.txt'), Buffer.from([0x32, 0x33, 0xb0, 0x43])); writeFileSync(join(folder, 'x.bin'), 'x'); writeFileSync(join(folder, 'long.csv'), 'a,b\n'.repeat(5000))
  const l = (await call('previews', { files: ['pic.png', 'page.html', 'old.txt', 'x.bin', 'long.csv', 'gone.md', '../looks2/a.md', join(other, 'a.md'), join(far, 'p.png'), '../../mine2/p.png'].map((path) => ({ job: 'looks', path })) })).data as any[]
  expect(l.slice(3).map((x) => !!x)).toEqual([false, true, false, false, false, false, false])
  expect(l[2].text).toBe('23°C'); expect(l[4].text.length).toBe(1500)
  expect((await call('previews', { files: [{ job: 'nope', path: 'a.md' }, null] })).data).toEqual([null, null])
  const pic = await fetch(at + l[0].picture), page = await fetch(at + l[1].page)
  expect(pic.headers.get('content-type')).toBe('image/png'); expect(await page.text()).toContain('Hi')
  // a small page is a picture of itself: no scripts, nothing loaded, nothing sent
  const rule = page.headers.get('content-security-policy')!; expect(rule).toStartWith("sandbox; default-src 'none'"); expect(rule).not.toContain('script'); expect(rule).not.toContain('http')
  expect((await fetch(`${at}/thumb/nope`)).status).toBe(404)
  await call('file-drop', { files: [{ job: 'looks', path: 'pic.png' }] }); expect((await fetch(at + l[0].picture)).status).toBe(404)
})
test('the Concierge makes a goon, retires it and brings it back when asked', async () => {
  answer = (r) => give(r, { kind: 'goon', reply: 'Meet Ledger.', title: '', done: [], parts: [{ who: 'new', name: 'Ledger', role: 'Bills', job: 'Add up the bills', needs: [] }] })
  await call('say', { room: 'boss', text: 'Make me a goon for bills' })
  await until(() => store.all('messages').some((m) => m.kind === 'goon'))
  const b = store.all('bots').find((x) => x.name === 'Ledger')!
  expect(b.temp).toBeFalsy(); expect(store.all('messages').findLast((m) => m.kind === 'goon')).toMatchObject({ bot: b.id, text: 'Meet Ledger.' })
  answer = (r) => give(r, { kind: 'retire', reply: 'Ledger rests now.', title: '', done: [], whom: 'ledger' })
  await call('say', { room: 'boss', text: 'Retire Ledger' }); await until(() => store.get('bots', b.id)!.left)
  answer = (r) => give(r, { kind: 'goon', reply: 'Back again.', title: '', done: [], parts: [{ who: 'Ledger', name: '', role: '', job: '', needs: [] }] })
  await call('say', { room: 'boss', text: 'Bring Ledger back' }); await until(() => !store.get('bots', b.id)!.left)
  expect(store.all('bots').filter((x) => x.name === 'Ledger').length).toBe(1)
})
test('only a retired goon can be deleted for good, and its jobs stay', async () => {
  const b = store.all('bots').find((x) => x.name === 'Ledger')!; ended('old-job', { bot: b.id })
  expect((await call('bot-drop', { id: b.id })).ok).toBe(false)
  await call('dismiss', { id: b.id }); expect((await call('bot-drop', { id: b.id })).ok).toBe(true)
  expect(store.get('bots', b.id)).toBeUndefined(); expect(store.get('jobs', 'old-job')).toBeDefined()
  for (const id of ['boss', 'wren']) expect((await call('bot-drop', { id })).ok).toBe(false)
})
test('the switches under Rules only ever make things stricter', async () => {
  const folder = ended('ruled'), w: Where = { folder, grants: [], tools: ['read', 'write', 'run', 'web'], role: 'work', ports: [] }
  const is = (a: Action, rules: Settings['rules']) => stricter(a, decide(a, w), rules, folder).verdict
  const web: Action = { kind: 'web', url: 'https://example.com/' }, own: Action = { kind: 'write', path: 'b.md' }, far: Action = { kind: 'write', path: join(work, '..', 'x.md') }, run: Action = { kind: 'run', shell: 'bash', cwd: folder, command: 'node x.js' }
  expect(is(web, {})).toBe('free'); expect(is(web, { web: 'ask' })).toBe('ask'); expect(is(web, { web: 'never' })).toBe('never')
  expect(is(own, { folder: 'ask' })).toBe('ask'); expect(is(far, { outside: 'never' })).toBe('never'); expect(is(run, { run: 'never' })).toBe('never'); expect(is(run, { run: 'ask' })).toBe('ask')
  // a job can always read its own folder, and what is never allowed stays that way
  expect(is({ kind: 'read', path: 'a.md' }, { read: 'never' })).toBe('free'); expect(is({ kind: 'read', path: '~/.ssh/id_rsa' }, { read: 'ask' })).toBe('never')
  await call('settings', { rules: { web: 'free', nonsense: 'ask', run: 'ask', delete: 'free' } }); expect(store.get('settings', 'settings')!.rules).toEqual({})
  expect((await call('settings', { rules: { web: 'ask' } })).ok).toBe(true); expect(store.get('settings', 'settings')!.rules).toEqual({ web: 'ask' })
})
test('the drawing room is locked in and has nothing to load', async () => {
  const r = await fetch(`${at}/draw`), t = await r.text()
  expect(r.headers.get('content-security-policy')).toBe(DRAW_CAGE)
  for (const x of ['allow-same-origin', 'connect-src', 'http']) expect(DRAW_CAGE).not.toContain(x)
  expect(t).toBe(await drawPage()); expect(t).not.toContain(s.key); expect(t).not.toContain('LIBRARY')
  // two scripts, and no end of one hidden inside the library
  expect(t.match(/<\/script/gi)!.length).toBe(2); expect(t.length).toBeGreaterThan(1e6)
})
test('an answer that comes after its chat was deleted leaves nothing behind', async () => {
  let late: Run | undefined
  answer = (r) => { late = r }
  await call('say', { room: 'chat:late01', text: 'Are you there?' }); await until(() => late)
  await call('chat-drop', { ids: ['chat:late01'] }); give(late!, { kind: 'talk', reply: 'Here I am.', title: '', done: [] }); await Bun.sleep(30)
  expect(store.all('messages').some((m) => m.room === 'chat:late01')).toBe(false)
})
