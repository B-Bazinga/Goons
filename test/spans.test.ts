import { expect, test } from 'bun:test'
import { calm, cut, deedKind, fold, lastWork, MIN, minus, type Seg, segments, shift, slots, spread, top } from '../src/shared/spans'
import type { Deed, Job } from '../src/shared/types'

const T = +new Date(2026, 11, 23, 18, 0), s = (n: number) => T + n * 1000
const job = (trail: [string, number][], more: Partial<Job> = {}) => ({ id: 'j', at: T, bot: 'ember', state: 'done', trail: trail.map(([who, n]) => ({ who, at: s(n) })), ...more }) as Job
const deed = (what: string, more: Partial<Deed> = {}) => ({ id: what, at: T, job: 'j', bot: 'ember', what, detail: '', verdict: 'free', by: 'It only reads, and that needs no permission.', ...more }) as Deed

test('a job becomes the stretches it spent in each hand', () => {
  const l = segments(job([['ember', 0], ['you', 60], ['ember', 90], ['wren', 200]]), s(260))
  expect(l.map((x) => [x.who, (x.b - x.a) / 1000, !!x.check])).toEqual([['ember', 60, false], ['you', 30, false], ['ember', 110, false], ['ember', 60, true]])
  // a wait of a moment was no wait
  expect(segments(job([['ember', 0], ['you', 60], ['ember', 62]]), s(100)).length).toBe(1)
  // what is asked right now is a wait, whoever had it last
  expect(segments(job([['ember', 0]], { state: 'asking' }), s(100), true)[0]!.who).toBe('you')
})
test('a job that rests does not count as work for the hours it lies there', () => {
  const j = job([['ember', 0]], { state: 'paused' })
  expect(lastWork(j, [deed('Read a.md', { at: s(120) })], s(90000))).toBe(s(120))
  expect(lastWork({ ...j, state: 'working' }, [], s(500))).toBe(s(500)); expect(lastWork({ ...j, ended: s(9) }, [], s(500))).toBe(s(9))
})
test('the one who shared a job out is not counted while the others work', () => {
  expect(minus([{ who: 'boss', a: 0, b: 100 }], [{ a: 20, b: 50 }, { a: 40, b: 90 }]).map((x) => [x.a, x.b])).toEqual([[0, 20], [90, 100]])
})
test('a long back and forth is put together until it can be read, and loses no time', () => {
  const l: Seg[] = Array.from({ length: 21 }, (_, i) => ({ who: i % 2 ? 'you' : 'ember', a: i * 10, b: i * 10 + 10 })), c = calm(l, 9)
  expect(c.length).toBeLessThanOrEqual(9); expect(c[0]!.a).toBe(0); expect(c.at(-1)!.b).toBe(210); c.slice(1).forEach((x, i) => { expect(x.a).toBe(c[i]!.b) })
})
test('the pieces of a chart add up to what was worked', () => {
  const from = +new Date(2026, 11, 23), day = slots(from, shift(from), [T, s(1500)]), seg: Seg = { who: 'ember', a: T, b: s(1500) }
  expect(day.length).toBeLessThanOrEqual(48); expect(day.at(-1)!.b - day[0]!.a).toBeGreaterThanOrEqual(4 * 60 * MIN); expect(day[0]!.a).toBeGreaterThanOrEqual(from)
  spread(day, seg); spread(day, { who: 'you', a: T, b: s(30) })
  expect(day.reduce((n, x) => n + (x.by.get('ember') || 0), 0)).toBe(1500e3); expect(day.reduce((n, x) => n + x.wait, 0)).toBe(30e3)
  expect(slots(shift(from, -29), shift(from), []).length).toBe(30)
  expect(cut([seg], T, s(100))).toEqual([{ ...seg, b: s(100) }])
  // the last minute of a day has a place too
  expect(slots(from, shift(from), [shift(from) - 1]).at(-1)!.b).toBe(shift(from))
  expect([top(0, true), top(6.5 * MIN, true), top(0, false), top(37, false), top(6.1e6, false)]).toEqual([MIN, 10 * MIN, 2, 50, 1e7])
})
test('steps that only looked become one line, everything else stands alone', () => {
  const l = [deed('Read a.md'), deed('Read b.md'), deed('Opened x.org'), deed('Changed c.md', { backup: [] }), deed('Read d.md'), deed('Tried to read .env', { verdict: 'refused', by: 'Secret' }), deed('Read e.md'), deed('Read f.md'), deed('Read g.md', { bot: 'wren' })]
  expect(fold(l).map((x) => (Array.isArray(x) ? x.length : x.what))).toEqual([3, 'Changed c.md', 'Read d.md', 'Tried to read .env', 'Read e.md', 'Read f.md', 'Read g.md'])
  expect(['Ran node x.js', 'Tried to read .env', 'Searched the web for “x”', 'Searched src', 'Opened a.org', 'Put back: changed a.md', 'Used Slack: List', 'Asked you: What?', 'Deleted a.md', 'Moved a.md'].map(deedKind)).toEqual(['run', 'read', 'web', 'look', 'web', 'undo', 'app', 'ask', 'delete', 'write'])
})
