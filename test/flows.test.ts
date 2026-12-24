import { expect, test } from 'bun:test'
import { Engine, type Notice } from '../src/core/engine'
import { HOUR, nextRun, pieces, soundWhen } from '../src/core/flows'
import { Gate } from '../src/core/gate'
import { firstCrew } from '../src/core/crew'
import { Store } from '../src/core/store'
import type { Run, Starters, Worker } from '../src/core/workers/types'
import type { Flow, Plan } from '../src/shared/types'

type What = 'plan' | 'work' | 'check' | 'lesson' | 'write'
function set(script: (run: Run, what: What) => void, store = new Store(':memory:')) {
  if (!store.get('settings', 'settings')) store.put('settings', { id: 'settings', at: 1, reserve: 0, started: true })
  firstCrew(store)
  if (!store.get('plans', 'claude')) store.put('plans', { id: 'claude', at: 1, name: 'Claude', program: 'x', found: true, signedIn: true, on: true, order: 1, meters: [], models: [], model: 'm' } as Plan)
  const go = (_: unknown, run: Run): Worker => {
    const p = (run.schema as any)?.properties, what: What = p?.kind ? 'plan' : p?.points ? 'check' : p?.goal ? 'write' : p?.remember ? 'lesson' : 'work'
    setTimeout(() => { run.on({ t: 'session', id: 's' }); script(run, what) }, 1)
    return { tell() {}, stop() {} }
  }
  const gate = new Gate(store), engine = new Engine(store, gate, { claude: go } as unknown as Starters), notes: Notice[] = []
  engine.onNotice = (n) => notes.push(n)
  const until = async (f: () => unknown) => { for (let i = 0; i < 400; i++) { if (f()) return; await Bun.sleep(5) } throw new Error(`never happened: ${JSON.stringify(store.all('jobs').map((j) => [j.title, j.state, j.why]))}`) }
  return { store, gate, engine, notes, until, main: () => store.all('jobs').find((j) => !j.part)! }
}
const NO = { every: 'no', at: '', days: [], hours: 0, date: 0, on: '' }
const plan = (run: Run, o: object) => run.on({ t: 'result', text: '', data: { kind: 'job', reply: 'On it.', title: 'Trip', done: ['It is there'], parts: [], steps: [], when: NO, remember: '', whom: '', often: false, ...o } })
const part = (title: string, o: object = {}) => ({ who: 'new', name: '', role: title, job: `Does ${title}.`, tools: ['read', 'web'], title, task: `Do ${title}`, done: [`${title} is done`], after: [], ...o })
const good = (run: Run) => { const n = (run.brief.match(/^\d+\. /gm) || []).length || 1; run.on({ t: 'result', text: '', data: { points: Array.from({ length: Math.max(n, 12) }, (_, i) => ({ number: i + 1, given: true, ok: true, proof: 'Seen.' })), more: false, why: '' } }) }
const answer = (run: Run, text: string) => run.on({ t: 'result', text })

test('it starts with the Concierge alone, who does a plain job himself', async () => {
  const s = set((r, w) => (w === 'plan' ? plan(r, { parts: [part('x', { who: 'Concierge' })] }) : w === 'work' ? answer(r, 'Here.') : good(r)))
  expect(s.store.all('bots').map((b) => b.name)).toEqual(['Concierge'])
  await s.engine.say('boss', 'say hi'); await s.until(() => s.main()?.state === 'done')
  expect(s.main().bot).toBe('boss'); expect(s.main().checker).toBe('wren'); expect(s.store.get('bots', 'wren')!.left).toBeGreaterThan(0)
  expect(s.notes.at(-1)).toMatchObject({ title: 'Done: Trip', room: s.main().id })
})
test('three parts run at the same time, each by its own goon, and one result comes back', async () => {
  let at = 0, most = 0, together = ''
  const s = set(async (r, w) => {
    if (w === 'plan') return plan(r, { parts: [part('Flights'), part('Hotels'), part('Food')] })
    if (w === 'check') return good(r)
    if (r.brief.includes('What they handed in')) { together = r.brief; return answer(r, 'The whole trip.') }
    most = Math.max(most, ++at); await Bun.sleep(30); at--
    answer(r, `Found ${/Do (\w+)/.exec(r.brief)![1]}`)
  })
  await s.engine.say('boss', 'plan my trip')
  expect(s.main().team!.length).toBe(3)
  await s.until(() => s.main().state === 'done')
  expect(most).toBe(3)
  for (const x of ['Found Flights', 'Found Hotels', 'Found Food']) expect(together).toContain(x)
  expect(s.store.all('messages').filter((m) => m.room === 'boss' && m.kind === 'result').map((m) => m.text)).toEqual(['The whole trip.'])
  // they came for this job and are gone again
  expect(new Set(s.store.all('jobs').filter((j) => j.part).map((j) => j.bot)).size).toBe(3)
  expect(s.store.all('bots').filter((b) => !b.left).map((b) => b.id)).toEqual(['boss'])
  s.engine.forget(s.main().id); expect(s.store.all('jobs').length).toBe(0)
})
test('a part that needs another waits for it and gets what it found; one that fails does not sink the rest', async () => {
  const order: string[] = []
  let second = '', whole = ''
  const s = set((r, w) => {
    if (w === 'plan') return plan(r, { parts: [part('First'), part('Second', { after: [1] }), part('Broken')] })
    if (w === 'check') return good(r)
    if (r.brief.includes('Do Broken')) return r.on({ t: 'error', text: 'crash' })
    if (r.brief.includes('Do Second')) { second = r.brief; order.push('second'); return answer(r, 'two') }
    if (r.brief.includes('Do First')) { order.push('first'); return answer(r, 'the number is 41') }
    whole = r.brief; answer(r, 'all')
  })
  await s.engine.say('boss', 'x'); await s.until(() => s.main().state === 'done')
  expect(order).toEqual(['first', 'second']); expect(second).toContain('the number is 41'); expect(whole).toContain('"not finished"')
})
test('stopping a job stops its parts', async () => {
  const s = set((r, w) => { if (w === 'plan') plan(r, { parts: [part('A'), part('B')] }) })
  await s.engine.say('boss', 'x'); await s.until(() => s.store.all('jobs').filter((j) => j.state === 'working').length === 3)
  s.engine.stop(s.main().id)
  expect(s.store.all('jobs').map((j) => j.state)).toEqual(['stopped', 'stopped', 'stopped'])
})

const flow = (s: ReturnType<typeof set>, o: Partial<Flow> = {}) => s.store.put('flows', { id: 'f', at: 1, name: 'News', goal: 'A note with the news', steps: [{ text: 'Collect the news' }, { text: 'Post it', ask: true }, { text: 'Write down that it was posted' }], done: ['The note is there'], bot: 'boss', when: { every: 'no' }, state: 'on', ...o })
test('a workflow comes as a draft, brings its goon, and does nothing before a yes', async () => {
  const s = set((r, w) => { if (w === 'plan') plan(r, { kind: 'flow', title: 'Morning news', steps: [{ text: 'Collect', ask: false, who: '' }, { text: 'Send', ask: true, who: '' }], when: { ...NO, every: 'week', at: '8:00', days: [1, 2] }, parts: [part('News')] }) })
  await s.engine.say('boss', 'every monday and tuesday send me the news')
  const f = s.store.all('flows')[0]!, m = s.store.all('messages').at(-1)!
  expect(f).toMatchObject({ name: 'Morning news', state: 'draft', when: { every: 'week', at: '08:00', days: [1, 2] }, steps: [{ text: 'Collect' }, { text: 'Send', ask: true }] })
  expect(m).toMatchObject({ kind: 'flow', flow: f.id }); expect(s.store.get('bots', f.bot)!.temp).toBe(true)
  s.engine.tick(Date.now() + 30 * 24 * HOUR); expect(s.store.all('jobs').length).toBe(0)
  expect(() => s.engine.run(f.id)).toThrow('on first')
  s.engine.flow(f.id, true)
  expect(s.store.get('flows', f.id)!.next).toBeGreaterThan(Date.now()); expect(s.store.get('bots', f.bot)!.temp).toBeUndefined()
})
test('a draft that is turned down takes its goon along', async () => {
  const s = set((r, w) => { if (w === 'plan') plan(r, { kind: 'flow', steps: [{ text: 'Collect' }], parts: [part('News')] }) })
  await s.engine.say('boss', 'x'); expect(s.store.all('bots').length).toBe(2)
  s.engine.dropFlow(s.store.all('flows')[0]!.id); expect(s.store.all('bots').map((b) => b.id)).toEqual(['boss'])
})
test('nothing after an approval step runs until the person says yes, and it knows what came before', async () => {
  const did: string[] = [], checked: string[] = []
  const s = set((r, w) => { if (w === 'check') { checked.push(r.brief); return good(r) } const n = /Do only (steps? [\d to]+) now/.exec(r.brief)?.[1]; did.push(n || 'whole'); if (n === 'steps 2 to 3') expect(r.brief).toContain('three headlines'); answer(r, n === 'step 1' ? 'three headlines' : 'ok') })
  flow(s); s.engine.run('f')
  await s.until(() => s.store.all('asks').length)
  await Bun.sleep(40)
  expect(did).toEqual(['step 1'])
  const a = s.store.all('asks')[0]!
  expect(a).toMatchObject({ hold: true }); expect(a.detail).toContain('Post it'); expect(a.detail).toContain('three headlines')
  s.engine.answered(s.gate.answer(a.id, 'yes'), true, '')
  await s.until(() => s.main().state === 'done')
  expect(did).toEqual(['step 1', 'steps 2 to 3', 'whole'])
  // what they were shown had been checked before, and nobody may change it afterwards
  expect(checked.length).toBe(2); expect(checked[0]).toContain('1. Collect the news'); expect(checked[1]).toContain('<approved>\nthree headlines\n</approved>')
  // whoever checks it knows that the person agreed, and all steps worked in one folder
  expect(checked.at(-1)).toContain('They said yes')
  expect(new Set(s.store.all('jobs').map((j) => j.folder)).size).toBe(1)
})
test('a no ends the run there, and the question survives a restart', async () => {
  const did: string[] = [], script = (r: Run, w: What) => { if (w === 'check') return good(r); did.push(/Do only (steps? [\d to]+) now/.exec(r.brief)?.[1] || 'whole'); answer(r, 'ok') }
  const one = set(script); flow(one); one.engine.run('f'); await one.until(() => one.store.all('asks').length); one.engine.close()
  const two = set(script, one.store); two.engine.resume(); await Bun.sleep(40)
  const open = two.store.all('asks').filter((a) => !a.answer); expect(open.length).toBe(1)
  two.engine.answered(two.gate.answer(open[0]!.id, 'no', 'not today'), false, 'not today')
  await Bun.sleep(30)
  expect(did).toEqual(['step 1']); expect(two.main().state).toBe('stopped'); expect(two.store.all('messages').at(-1)!.text).toContain('Nothing after that happened')
})
test('a yes given after a restart starts the step', async () => {
  const did: string[] = [], script = (r: Run, w: What) => { if (w === 'check') return good(r); did.push(/Do only (steps? [\d to]+) now/.exec(r.brief)?.[1] || 'whole'); answer(r, 'ok') }
  const one = set(script); flow(one); one.engine.run('f'); await one.until(() => one.store.all('asks').length); one.engine.close()
  const two = set(script, one.store); two.engine.resume(); await Bun.sleep(20)
  two.engine.answered(two.gate.answer(two.store.all('asks').find((a) => !a.answer)!.id, 'yes'), true, '')
  await two.until(() => two.main().state === 'done'); expect(did).toEqual(['step 1', 'steps 2 to 3', 'whole'])
})
test('it starts when it is due, not twice, and not when it is far too late', async () => {
  const s = set((r, w) => (w === 'check' ? good(r) : answer(r, 'ok'))), now = Date.now()
  flow(s, { steps: [{ text: 'Collect' }], when: { every: 'hours', hours: 24 }, next: now - 1000 })
  s.engine.tick(now); s.engine.tick(now)
  expect(s.store.all('jobs').length).toBe(1); expect(s.store.get('flows', 'f')!.next).toBe(now + 24 * HOUR)
  await s.until(() => s.main().state === 'done')
  s.store.set('flows', 'f', { next: now - 20 * HOUR }); s.engine.tick(now)
  expect(s.store.all('jobs').length).toBe(1); expect(s.store.get('flows', 'f')!.note).toContain('not running'); expect(s.notes.at(-1)!.title).toContain('did not run')
})
test('a workflow that fails three times in a row pauses and says so', async () => {
  const s = set((r) => r.on({ t: 'error', text: 'crash' }))
  flow(s, { steps: [{ text: 'Collect' }], when: { every: 'day', at: '09:00' }, next: Date.now() + HOUR })
  for (let i = 1; i <= 3; i++) { s.engine.run('f'); await s.until(() => s.store.get('flows', 'f')!.failed === i) }
  expect(s.store.get('flows', 'f')).toMatchObject({ state: 'paused' }); expect(s.notes.some((n) => n.title === 'News is paused')).toBe(true)
})
test('a finished job becomes a draft that can be done again; work asked for often is offered by itself', async () => {
  const s = set((r, w) => (w === 'plan' ? plan(r, { often: true, parts: [part('Prices')] }) : w === 'write' ? r.on({ t: 'result', text: '', data: { name: 'Prices', goal: 'A list', steps: [{ text: 'Look', ask: false }], done: ['List'] } }) : w === 'check' ? good(r) : answer(r, 'ok')))
  await s.engine.say('boss', 'prices again'); await s.until(() => s.store.all('flows').length)
  expect(s.store.all('flows')[0]).toMatchObject({ state: 'draft', from: s.main().id, bot: s.main().bot }); expect(s.store.all('messages').at(-1)).toMatchObject({ room: 'boss', kind: 'flow' })
})

test('a wish for always is kept, shown, and reaches the next job; one for this job is not', async () => {
  let brief = '', go = () => {}
  const s = set((r, w) => { if (w === 'plan') plan(r, { remember: brief ? '' : 'Write prices in rupees.' }); else if (w === 'lesson') r.on({ t: 'result', text: '', data: { remember: r.brief.includes('never use tables') ? 'Never use tables.' : '' } }); else if (w === 'check') good(r); else { brief = r.brief; go = () => answer(r, 'ok') } })
  await s.engine.say('boss', 'prices in rupees from now on'); await s.until(() => brief)
  expect(brief).toContain('Write prices in rupees.'); expect(s.store.all('messages').some((m) => m.kind === 'note' && m.text.includes('Remembered for everyone'))).toBe(true)
  await s.engine.say(s.main().id, 'never use tables'); await s.until(() => s.store.all('lessons').length === 2)
  go(); await s.until(() => s.main().state === 'done')
  const old = brief; await s.engine.say('boss', 'more prices'); await s.until(() => brief !== old)
  expect(brief).toContain('Never use tables.'); expect(brief).toContain('Write prices in rupees.')
})
test('after a restart the work goes on by itself, but not for ever', async () => {
  const one = set((r, w) => { if (w === 'plan') plan(r, {}) }); await one.engine.say('boss', 'x'); await one.until(() => one.main().state === 'working'); one.engine.close()
  let s = set(() => {}, one.store); s.engine.resume(); expect(s.main().state).toBe('working'); s.engine.close()
  s = set(() => {}, one.store); s.engine.resume(); s.engine.close()
  s = set(() => {}, one.store); s.engine.resume(); expect(s.main().state).toBe('paused')
})
test('a team job goes on after a restart without doing the finished part again', async () => {
  const did: string[] = [], script = (slow: boolean) => (r: Run, w: What) => { if (w === 'plan') return plan(r, { parts: [part('Fast'), part('Slow')] }); if (w === 'check') return good(r); const n = r.brief.includes('What they handed in') ? 'whole' : /Do (\w+)/.exec(r.brief)![1]!; if (n === 'Slow' && slow) return; did.push(n); answer(r, n) }
  const one = set(script(true)); await one.engine.say('boss', 'x'); await one.until(() => did.length); await Bun.sleep(20); one.engine.close()
  const two = set(script(false), one.store); two.engine.resume(); await two.until(() => two.main().state === 'done')
  expect(did).toEqual(['Fast', 'Slow', 'whole'])
})
test('a goon can ask in words, and gets the answer', async () => {
  let got = ''
  const s = set((r, w) => { if (w === 'plan') plan(r, {}); else if (w === 'check') good(r); else r.ask({ kind: 'question', text: 'Which city?' }).then((a) => { got = a.reason; answer(r, 'ok') }) })
  await s.engine.say('boss', 'x'); await s.until(() => s.store.all('asks').length)
  const a = s.store.all('asks')[0]!; expect(a).toMatchObject({ title: 'Which city?', words: true }); expect(s.notes[0]!.title).toContain('needs you')
  s.gate.answer(a.id, 'yes', 'Pune'); await s.until(() => s.main().state === 'done'); expect(got).toContain('Pune')
})

test('the next moment is right for every kind of schedule', () => {
  const at = (y: number, m: number, d: number, h: number, n = 0) => new Date(y, m - 1, d, h, n).getTime(), wed = at(2026, 12, 23, 10)
  expect(nextRun({ every: 'day', at: '09:00' }, wed)).toBe(at(2026, 12, 24, 9)); expect(nextRun({ every: 'day', at: '10:30' }, wed)).toBe(at(2026, 12, 23, 10, 30))
  expect(nextRun({ every: 'week', at: '08:00', days: [1] }, wed)).toBe(at(2026, 12, 28, 8)); expect(nextRun({ every: 'week', at: '08:00', days: [3] }, wed)).toBe(at(2026, 12, 30, 8))
  expect(nextRun({ every: 'week', at: '08:00', days: [7] }, wed)).toBe(at(2026, 12, 27, 8))
  expect(nextRun({ every: 'month', at: '08:00', date: 31 }, at(2027, 2, 3, 0))).toBe(at(2027, 2, 28, 8)); expect(nextRun({ every: 'month', at: '08:00', date: 1 }, wed)).toBe(at(2027, 1, 1, 8))
  expect(nextRun({ every: 'once', at: '08:00', on: '2026-12-23' }, wed)).toBeUndefined(); expect(nextRun({ every: 'no' }, wed)).toBeUndefined()
  expect(soundWhen({ every: 'week', days: [9] })).toEqual({ every: 'no' }); expect(soundWhen({ every: 'hours', hours: 0 })).toEqual({ every: 'hours', hours: 1 })
  expect(pieces({ bot: 'a', steps: [{ text: '1' }, { text: '2', bot: 'b' }, { text: '3', bot: 'b', ask: true }, { text: '4', bot: 'b' }] } as Flow).map((p) => [p.bot, p.steps.length, p.from, p.hold])).toEqual([['a', 1, 1, undefined], ['b', 1, 2, undefined], ['b', 2, 3, '3']])
})
