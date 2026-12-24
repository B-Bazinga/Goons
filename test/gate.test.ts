import { expect, test } from 'bun:test'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Gate } from '../src/core/gate'
import { Store, work } from '../src/core/store'
import type { Bot, Job } from '../src/shared/types'

function set() {
  const store = new Store(':memory:'), gate = new Gate(store), base = join(work, `g${Math.random()}`)
  mkdirSync(join(base, 'job'), { recursive: true }); mkdirSync(join(base, 'out'))
  const folder = realpathSync.native(join(base, 'job')), out = realpathSync.native(join(base, 'out'))
  store.put('bots', { id: 'b', at: 1, name: 'Rivet', role: 'Code', job: '', line: '', looks: {}, tools: ['read', 'write', 'run'] } as unknown as Bot)
  store.put('jobs', { id: 'j', at: 1, bot: 'b', state: 'working', folder, grants: [], points: [], rounds: 0, sessions: {}, request: '', title: '', trail: [] } as Job)
  return { store, gate, folder, out }
}
const tick = () => Bun.sleep(30)

test('a step waits for the person, and the answer covers exactly that step', async () => {
  const { store, gate, out } = set()
  let settled = false
  const p = gate.pass('j', 'b', 'claude', 'work', { kind: 'write', path: join(out, 'x.txt') }).then((a) => { settled = true; return a })
  await tick()
  expect(settled).toBe(false)
  const ask = store.all('asks')[0]!
  expect(ask.title).toBe('Make x.txt?')
  gate.answer(ask.id, 'yes')
  expect((await p).allow).toBe(true)
  expect(() => gate.answer(ask.id, 'no')).toThrow()
  expect((await gate.pass('j', 'b', 'claude', 'work', { kind: 'write', path: join(out, 'x.txt') })).allow).toBe(true)
  gate.pass('j', 'b', 'claude', 'work', { kind: 'write', path: join(out, 'y.txt') })
  await tick()
  expect(store.all('asks').filter((a) => !a.answer).length).toBe(1)
})
test('no is passed on with the reason', async () => {
  const { store, gate } = set()
  const p = gate.pass('j', 'b', 'claude', 'work', { kind: 'run', command: 'npm publish', shell: 'bash', cwd: '.' })
  await tick()
  gate.answer(store.all('asks')[0]!.id, 'no', 'not yet')
  const a = await p
  expect(a.allow).toBe(false); expect(a.reason).toContain('not yet')
  expect(store.all('deeds').at(-1)).toMatchObject({ verdict: 'refused', by: 'You said no.' })
})
test('opening a folder covers later changes in it, not deletes', async () => {
  const { store, gate, out } = set()
  const p = gate.pass('j', 'b', 'claude', 'work', { kind: 'write', path: join(out, 'x.txt') })
  await tick(); gate.answer(store.all('asks')[0]!.id, 'folder'); await p
  expect((await gate.pass('j', 'b', 'claude', 'work', { kind: 'write', path: join(out, 'z.txt') })).allow).toBe(true)
  writeFileSync(join(out, 'z.txt'), 'z')
  gate.pass('j', 'b', 'claude', 'work', { kind: 'write', path: join(out, 'z.txt'), remove: true })
  await tick(); expect(store.all('asks').filter((a) => !a.answer).length).toBe(1)
})
test('a changed file and a new file can both be put back', async () => {
  const { store, gate, folder } = set(), f = join(folder, 'n.txt'), g = join(folder, 'new.txt')
  writeFileSync(f, 'first')
  await gate.pass('j', 'b', 'claude', 'work', { kind: 'write', path: f }); writeFileSync(f, 'second')
  await gate.pass('j', 'b', 'claude', 'work', { kind: 'write', path: g }); writeFileSync(g, 'made')
  const [one, two] = store.all('deeds')
  gate.undo(one!.id); expect(readFileSync(f, 'utf8')).toBe('first')
  gate.undo(two!.id); expect(existsSync(g)).toBe(false)
  expect(() => gate.undo(one!.id)).toThrow()
  gate.undo(store.all('deeds').find((d) => d.what.startsWith('Put back') && d.detail === f)!.id)
  expect(readFileSync(f, 'utf8')).toBe('second')
})
test('nothing passes once a job was stopped, and the record cannot be deleted', async () => {
  const { store, gate, folder } = set()
  await gate.pass('j', 'b', 'claude', 'work', { kind: 'read', path: folder })
  const p = gate.pass('j', 'b', 'claude', 'work', { kind: 'run', command: 'npm i', shell: 'bash', cwd: folder })
  await tick(); store.set('jobs', 'j', { state: 'stopped' }); gate.drop('j')
  expect((await p).allow).toBe(false)
  expect((await gate.pass('j', 'b', 'claude', 'work', { kind: 'read', path: folder })).allow).toBe(false)
  expect(() => store.db.exec('delete from deeds')).toThrow('cannot be deleted')
})
