import { expect, test } from 'bun:test'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { team } from './crew'
import { Engine } from '../src/core/engine'
import { Gate } from '../src/core/gate'
import { Store, work } from '../src/core/store'
import type { Run, Starters, Worker } from '../src/core/workers/types'
import type { Plan, PlanId } from '../src/shared/types'

type Script = (run: Run, plan: PlanId, what: 'plan' | 'work' | 'check', tell: (f: (t: string) => void) => void) => void
/** pretend AI programs: the script decides what they answer */
function set(script: Script, store = new Store(':memory:')) {
  if (!store.get('settings', 'settings')) store.put('settings', { id: 'settings', at: 1, reserve: 10, started: true })
  team(store)
  for (const [i, id] of (['claude', 'chatgpt'] as PlanId[]).entries()) if (!store.get('plans', id)) store.put('plans', { id, at: i, name: id === 'claude' ? 'Claude' : 'ChatGPT', program: 'x', found: true, signedIn: true, on: true, order: i, meters: [], models: [], model: 'm' } as Plan)
  const started: string[] = []
  const go = (plan: PlanId) => (_: unknown, run: Run): Worker => {
    const props = (run.schema as any)?.properties, what = props?.kind ? 'plan' : props?.points ? 'check' : 'work'
    let told = (_t: string) => {}
    started.push(`${what}:${plan}`)
    setTimeout(() => { run.on({ t: 'session', id: `s-${plan}` }); script(run, plan, what, (f) => { told = f }) }, 1)
    return { tell: (t) => told(t), stop: () => {} }
  }
  const gate = new Gate(store), engine = new Engine(store, gate, { claude: go('claude'), chatgpt: go('chatgpt') } as unknown as Starters)
  const until = async (state: string) => { for (let i = 0; i < 200; i++) { const j = store.all('jobs')[0]; if (j?.state === state) return j; await Bun.sleep(5) } throw new Error(`stayed ${store.all('jobs')[0]?.state}`) }
  return { store, gate, engine, started, until }
}
const plan = (run: Run) => run.on({ t: 'result', text: '', data: { kind: 'job', reply: 'Wren finds it.', title: 'Find lamp', bot: 'Wren', done: ['A price is named', 'A source is given'] } })
const check = (run: Run, ok: boolean[], more = true, given = true) => run.on({ t: 'result', text: '', data: { points: ok.map((o, i) => ({ number: i + 1, given, ok: o, proof: o ? 'Seen.' : 'Not there.' })), more, why: ok.every(Boolean) ? '' : 'The price is missing.' } })

test('done only after a second bot confirmed every point', async () => {
  const s = set((r, _p, w) => (w === 'plan' ? plan(r) : w === 'work' ? r.on({ t: 'result', text: 'The lamp costs 5.' }) : check(r, [true, true])))
  await s.engine.say('boss', 'find a lamp')
  const j = await s.until('done')
  expect(j.points.every((p) => p.ok && p.proof)).toBe(true)
  expect(j.checker).not.toBe(j.bot)
  expect(s.store.all('messages').filter((m) => m.kind === 'result').map((m) => m.room).sort()).toEqual([j.id, 'boss'].sort())
})
test('a no stands: whoever works on and whoever checks is told, until the person says yes to the same step', async () => {
  const briefs: string[] = [], out = join(work, '..', 'said-no.txt')
  const s = set((r, _p, w) => { if (w === 'plan') return plan(r); if (w === 'check') { briefs.push(r.brief); return check(r, [false, true], false) } void r.ask({ kind: 'write', path: out }).then((a) => r.on({ t: 'result', text: a.allow ? 'Saved.' : 'You said no, so it is not there.' })) })
  await s.engine.say('boss', 'find a lamp'); await s.until('asking')
  const a = s.gate.answer(s.store.all('asks')[0]!.id, 'no', ''); s.engine.answered(a, false, '')
  await s.until('notdone'); expect(briefs.length).toBe(1); expect(briefs[0]).toContain('Make said-no.txt?'); expect(briefs[0]).toContain('They said no. That stands')
})
test('a false done is sent back twice, then reported as not done with the reason', async () => {
  let checks = 0, fixes = 0
  const s = set((r, _p, w, tell) => { if (w === 'plan') plan(r); else if (w === 'check') { checks++; check(r, [false, true]) } else { tell((t) => { fixes++; expect(t).toContain('A price is named'); r.on({ t: 'result', text: 'done!' }) }); r.on({ t: 'result', text: 'done!' }) } })
  await s.engine.say('boss', 'find a lamp')
  const j = await s.until('notdone')
  expect([checks, fixes]).toEqual([3, 2]); expect(j.why).toBe('The price is missing.')
})
test('an impossible job stops after one check, and a point the check forgot is not proven', async () => {
  let s = set((r, _p, w) => (w === 'plan' ? plan(r) : w === 'work' ? r.on({ t: 'result', text: 'x' }) : check(r, [false, false], false)))
  await s.engine.say('boss', 'x'); expect((await s.until('notdone')).rounds).toBe(0)
  // skipped at first and again when asked
  const briefs: string[] = []
  s = set((r, _p, w) => { if (w === 'plan') return plan(r); if (w === 'work') return r.on({ t: 'result', text: 'x' }); briefs.push(r.brief); check(r, briefs.length === 1 ? [true] : [], false) })
  await s.engine.say('boss', 'x'); expect((await s.until('notdone')).points.map((p) => [p.ok, p.proof])).toEqual([[true, 'Seen.'], [false, 'It was not checked.']])
  expect(briefs.length).toBe(2); expect(briefs[1]).toContain('1. A source is given'); expect(briefs[1]).not.toContain('A price is named')
})
test('a point the check skipped is asked for once more, and that answer counts, good or bad', async () => {
  for (const good of [true, false]) {
    let checks = 0
    const s = set((r, _p, w) => (w === 'plan' ? plan(r) : w === 'work' ? r.on({ t: 'result', text: 'x' }) : check(r, [checks++ === 0 || good], false)))
    await s.engine.say('boss', 'x'); const j = await s.until(good ? 'done' : 'notdone')
    expect(checks).toBe(2); expect(j.points.map((p) => p.ok)).toEqual([true, good])
  }
})
test('when a plan runs out the next one carries on, knowing what was done', async () => {
  let brief = ''
  const s = set((r, p, w) => { if (w === 'plan') plan(r); else if (w === 'check') check(r, [true, true]); else if (p === 'claude') r.ask({ kind: 'write', path: 'half.txt' }).then(() => r.on({ t: 'limit', until: Date.now() + 1e6 })); else { brief = r.brief; r.on({ t: 'result', text: 'finished' }) } })
  await s.engine.say('boss', 'x')
  const j = await s.until('done')
  expect(j.plan).toBe('chatgpt'); expect(brief).toContain('Claude worked on this'); expect(brief).toContain('Changed half.txt')
  expect(s.store.all('messages').find((m) => m.kind === 'moved')!.plans).toEqual(['claude', 'chatgpt'])
  expect(s.engine.ready().map((p) => p.id)).toEqual(['chatgpt'])
})
test('a job at work moves on when its plan is switched off or down to the reserve, and finishes where it is when nobody else is there', async () => {
  const set2 = (go: (r: any) => void) => set((r, p, w) => { if (w === 'plan') plan(r); else if (w === 'check') check(r, [true, true]); else if (p === 'claude') go(r); else r.on({ t: 'result', text: 'finished' }) })
  const off = set2(() => {})
  await off.engine.say('boss', 'x'); await Bun.sleep(30)
  off.store.set('plans', 'claude', { on: false }); off.engine.moveOff('claude')
  expect((await off.until('done')).plan).toBe('chatgpt')
  expect(off.store.all('messages').find((m) => m.kind === 'moved')!.text).toContain('Claude was switched off')
  const low = set2((r) => r.on({ t: 'usage', meters: [{ name: 'Week', used: 0.97, resets: Date.now() + 1e6 }] }))
  await low.engine.say('boss', 'x')
  expect((await low.until('done')).plan).toBe('chatgpt')
  expect(low.store.all('messages').find((m) => m.kind === 'moved')!.text).toContain('the part you keep')
  const alone = set2((r) => { r.on({ t: 'usage', meters: [{ name: 'Week', used: 0.97, resets: Date.now() + 1e6 }] }); setTimeout(() => r.on({ t: 'result', text: 'done alone' }), 10) })
  alone.store.set('plans', 'chatgpt', { on: false })
  await alone.engine.say('boss', 'x')
  expect((await alone.until('done')).plan).toBe('claude')
})
test('when every plan is out the job rests and later carries on', async () => {
  let out = true
  const s = set((r, _p, w) => { if (w === 'plan') plan(r); else if (w === 'check') check(r, [true, true]); else if (out) r.on({ t: 'limit', until: Date.now() + 60 }); else r.on({ t: 'result', text: 'ok' }) })
  await s.engine.say('boss', 'x')
  const j = await s.until('resting'); expect(j.resumeAt).toBeGreaterThan(Date.now() - 100)
  out = false; await Bun.sleep(80); (s.engine as any).wake()
  await s.until('done')
})
test('the reserve is kept back', () => {
  const s = set(() => {}); s.store.set('plans', 'claude', { meters: [{ name: '5 hours', used: 0.91, resets: Date.now() + 1e6 }] })
  expect(s.engine.ready().map((p) => p.id)).toEqual(['chatgpt'])
  s.store.set('settings', 'settings', { reserve: 0 }); expect(s.engine.ready().length).toBe(2)
})
test('a broken program moves the job on; two broken ones end it honestly', async () => {
  let s = set((r, p, w) => (w === 'plan' ? plan(r) : w === 'check' ? check(r, [true, true]) : p === 'claude' ? r.on({ t: 'error', text: 'crash' }) : r.on({ t: 'result', text: 'ok' })))
  await s.engine.say('boss', 'x'); expect((await s.until('done')).plan).toBe('chatgpt')
  s = set((r, _p, w) => (w === 'plan' ? plan(r) : r.on({ t: 'error', text: 'crash' })))
  await s.engine.say('boss', 'x'); expect((await s.until('notdone')).why).toContain('crash')
})
test('a question holds the job, stop ends it, carry on takes it up', async () => {
  let go = false
  const s = set((r, _p, w) => { if (w === 'plan') plan(r); else if (w === 'check') check(r, [true, true]); else if (go) r.on({ t: 'result', text: 'ok' }); else r.ask({ kind: 'write', path: join('..', '..', 'elsewhere', 'x.txt') }) })
  await s.engine.say('boss', 'x')
  const j = await s.until('asking')
  s.engine.stop(j.id); await s.until('stopped')
  expect(s.store.all('asks')[0]!.answer).toBe('no')
  await Bun.sleep(20); expect(s.store.get('jobs', j.id)!.state).toBe('stopped')
  go = true; s.engine.carry(j.id); await s.until('done')
})
test('after a restart a running job is paused, and an answer given then still counts', async () => {
  const s = set((r, _p, w) => { if (w === 'plan') plan(r); else if (w === 'work') r.ask({ kind: 'run', command: 'npm test', shell: 'bash', cwd: '.' }) })
  await s.engine.say('boss', 'x fix'); s.store.set('bots', 'wren', { tools: ['read', 'write', 'run'] })
  // wren had no "run" tool in the first try, so ask again on the new engine
  const id = s.store.all('jobs')[0]!.id
  s.engine.close()
  const two = set((r, _p, w) => { if (w === 'check') check(r, [true, true]); else r.ask({ kind: 'run', command: 'npm test', shell: 'bash', cwd: '.' }).then((a) => { if (a.allow) r.on({ t: 'result', text: 'ok' }) }) }, s.store)
  expect(two.store.get('jobs', id)!.state).toBe('paused')
  two.engine.carry(id); await two.until('asking')
  two.engine.close()
  const three = set((r, _p, w) => { if (w === 'check') check(r, [true, true]); else r.ask({ kind: 'run', command: 'npm test', shell: 'bash', cwd: '.' }).then((a) => { if (a.allow) r.on({ t: 'result', text: 'ok' }) }) }, s.store)
  three.gate.answer(three.store.all('asks').find((a) => !a.answer)!.id, 'yes')
  three.engine.carry(id); await three.until('done')
})
test('small talk makes no job; with no plan it says what to do', async () => {
  const s = set((r) => r.on({ t: 'result', text: '', data: { kind: 'talk', reply: 'Morning.', title: '', bot: 'Wren', done: [] } }))
  await s.engine.say('boss', 'hi'); expect(s.store.all('jobs').length).toBe(0); expect(s.store.all('messages').at(-1)!.text).toBe('Morning.')
  for (const p of s.store.all('plans')) s.store.set('plans', p.id, { signedIn: false })
  await s.engine.say('boss', 'hi'); expect(s.store.all('messages').at(-1)!.text).toContain('under Settings')
})

test('a no given after a restart reaches the bot, and it is not asked again', async () => {
  const store = new Store(':memory:'), step = { kind: 'run', shell: 'bash', cwd: '.', command: 'node x.js' } as const
  const first = set((r, _p, w) => (w === 'plan' ? plan(r) : void r.ask(step)), store)
  store.set('bots', 'wren', { tools: ['read', 'run'] })
  await first.engine.say('boss', 'run it')
  await first.until('asking')
  first.engine.close()
  let brief = '', reason = ''
  const s = set(async (r, _p, w) => {
    if (w === 'check') return check(r, [true, true])
    brief = r.brief; reason = (await r.ask(step)).reason
    r.on({ t: 'result', text: 'Done without it.' })
  }, store)
  expect(store.all('jobs')[0]!.state).toBe('paused')
  const open = store.all('asks').filter((a) => !a.answer)
  expect(open.length).toBe(1)
  const a = s.gate.answer(open[0]!.id, 'no', 'Use your head')
  s.engine.answered(a, false, a.reason!)
  await s.until('done')
  expect(brief).toContain('Use your head'); expect(brief).toContain('node x.js'); expect(reason).toContain('Use your head')
  expect(store.all('asks').length).toBe(1)
  expect(store.all('deeds').some((d) => d.verdict === 'refused' && d.by.includes('Use your head'))).toBe(true)
  // what the person writes later opens the question again
  await Bun.sleep(2); s.engine.message(a.job, 'you', 'Fine, run it')
  s.store.set('jobs', a.job, { state: 'working' })
  void s.gate.pass(a.job, a.bot, 'claude', 'work', step); await Bun.sleep(5)
  expect(store.all('asks').length).toBe(2)
})

test('what the bot answered is kept when it could not be proven', async () => {
  const s = set((r, _p, w) => (w === 'plan' ? plan(r) : w === 'work' ? r.on({ t: 'result', text: 'Between 5 and 6.' }) : check(r, [true, false], false)))
  await s.engine.say('boss', 'find a lamp')
  await s.until('notdone')
  const m = s.store.all('messages').filter((x) => x.kind === 'result')
  expect(m.map((x) => x.answer)).toEqual(['Between 5 and 6.', 'Between 5 and 6.'])
  expect(m[0]!.text).toBe('The price is missing.')
})
test('files go into the job, two of the same name side by side, and an ended job can be taken off the list', async () => {
  const file = join(work, 'in', 'a.txt')
  mkdirSync(join(work, 'in'), { recursive: true }); writeFileSync(file, 'x')
  let brief = ''
  const s = set((r, _p, w) => { if (w === 'plan') plan(r); else if (w === 'work') { brief = r.brief; r.on({ t: 'result', text: 'Read.' }) } else check(r, [true, true]) })
  await s.engine.say('boss', 'read this', [file, file])
  expect(() => s.engine.forget(s.store.all('jobs')[0]!.id)).toThrow('Stop')
  const j = await s.until('done')
  expect(readdirSync(j.folder).sort()).toEqual(['a 2.txt', 'a.txt']); expect(brief).toContain('a.txt, a 2.txt')
  s.engine.forget(j.id)
  expect(s.store.all('jobs').length).toBe(0); expect(s.store.all('messages').every((m) => m.from === 'you' && m.room === 'boss')).toBe(true)
  expect(existsSync(join(j.folder, 'a.txt'))).toBe(true)
})
test('what is added in the middle reaches the check too', async () => {
  let go = () => {}, seen = ''
  const s = set((r, _p, w) => { if (w === 'plan') plan(r); else if (w === 'work') go = () => r.on({ t: 'result', text: 'A cat.' }); else { seen = r.brief; check(r, [true, true]) } })
  await s.engine.say('boss', 'a story'); await Bun.sleep(5)
  await s.engine.say(s.store.all('jobs')[0]!.id, 'about a cat')
  go(); await s.until('done')
  expect(seen).toContain('about a cat')
})

test('a point that is true but that the person was never told does not count as done', async () => {
  const s = set((r, _p, w) => (w === 'plan' ? plan(r) : w === 'work' ? r.on({ t: 'result', text: 'I could not find it.' }) : check(r, [true, true], false, false)))
  await s.engine.say('boss', 'find a lamp')
  const j = await s.until('notdone')
  expect(j.points.some((p) => p.ok)).toBe(false)
})
test('when a job goes on after a restart, its old question is closed, and the same step may be asked again', async () => {
  const store = new Store(':memory:'), step = { kind: 'run', shell: 'bash', cwd: '.', command: 'node x.js' } as const
  const first = set((r, _p, w) => (w === 'plan' ? plan(r) : void r.ask(step)), store)
  store.set('bots', 'wren', { tools: ['read', 'run'] })
  await first.engine.say('boss', 'run it'); await first.until('asking'); first.engine.close()
  const old = store.all('asks').find((a) => !a.answer)!.id, id = store.all('jobs')[0]!.id
  let again = false
  const s = set((r, _p, w) => { if (w === 'check') return check(r, [true, true]); void r.ask(step).then((a) => { again = a.allow; r.on({ t: 'result', text: 'Done.' }) }) }, store)
  s.engine.carry(id)
  expect(store.get('asks', old)!.answer).toBe('no')
  await s.until('asking')
  const now = store.all('asks').filter((a) => !a.answer); expect(now.length).toBe(1); expect(now[0]!.id).not.toBe(old)
  s.gate.answer(now[0]!.id, 'yes'); await s.until('done'); expect(again).toBe(true)
})
