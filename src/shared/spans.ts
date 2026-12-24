import type { Deed, Job } from './types'

/** Who worked on what, and when. Only arithmetic: the window draws it. */
export const MIN = 60000
/** one stretch of a job. check: somebody else looked it over, which does not make it their job */
export interface Seg { who: string; a: number; b: number; check?: boolean }
export const midnight = (t = Date.now()) => new Date(t).setHours(0, 0, 0, 0)
export const shift = (d: number, n = 1) => { const x = new Date(d); x.setDate(x.getDate() + n); return +x }
const OVER = ['done', 'notdone', 'stopped'], STILL = ['paused', 'resting', 'waiting']

/** when work on a job stopped: a job that rests is not being worked on, however long ago it began */
export function lastWork(j: Job, deeds: Deed[], now = Date.now()): number {
  if (j.ended) return j.ended
  if (!STILL.includes(j.state) && !OVER.includes(j.state)) return now
  return Math.max(j.trail.at(-1)?.at ?? j.at, ...deeds.filter((d) => d.job === j.id).map((d) => d.at))
}
/** the stretches of a job. asks: it waits for the person right now */
export function segments(j: Job, end: number, asks = false): Seg[] {
  const aside = new Set(['wren', 'boss', j.checker]), l: Seg[] = []
  j.trail.forEach((s, i) => {
    const last = i === j.trail.length - 1, who = last && !j.ended && asks ? 'you' : s.who, b = Math.max(s.at, j.trail[i + 1]?.at ?? end), over = who !== 'you' && who !== j.bot && aside.has(who)
    const n: Seg = { who: over ? j.bot : who, a: s.at, b, ...(over && i ? { check: true } : {}) }, p = l.at(-1)
    if (n.b <= n.a && j.trail.length > 1) return
    // a wait of a moment was no wait, and the same one twice in a row is one stretch
    if (p && ((n.who === 'you' && n.b - n.a < 5000) || (p.who === n.who && !p.check === !n.check))) p.b = n.b
    else l.push(n)
  })
  return l
}
/** a without everything that lies in b */
export function minus(a: Seg[], b: { a: number; b: number }[]): Seg[] {
  return b.reduce((l, x) => l.flatMap((s) => (x.b <= s.a || x.a >= s.b ? [s] : [...(x.a > s.a ? [{ ...s, b: x.a }] : []), ...(x.b < s.b ? [{ ...s, a: x.b }] : [])])), a)
}
export const cut = (l: Seg[], from: number, to: number) => l.map((s) => ({ ...s, a: Math.max(s.a, from), b: Math.min(s.b, to) })).filter((s) => s.b > s.a)
/** short stretches next to each other are put together until the line can be read */
export function calm(l: Seg[], most = 9): Seg[] {
  const x = l.map((s) => ({ ...s }))
  while (x.length > most) {
    let i = 1
    for (let k = 1; k < x.length - 1; k++) if (x[k]!.b - x[k]!.a < x[i]!.b - x[i]!.a) i = k
    const p = x[i - 1]!, n = x[i + 1]
    p.b = x[i]!.b
    if (n && n.who === p.who && !n.check === !p.check) { p.b = n.b; x.splice(i, 2) } else x.splice(i, 1)
  }
  return x
}
export interface Slot { a: number; b: number; /** how much of it belongs to whom */ by: Map<string, number>; /** how long something waited for the person */ wait: number }
/** the slots of a chart: a day in even pieces around the hours that had something, or one slot for each day */
export function slots(from: number, to: number, marks: number[], now = Date.now()): Slot[] {
  const make = (a: number, b: number): Slot => ({ a, b, by: new Map(), wait: 0 })
  if (to - from > 30 * 60 * MIN) { const l: Slot[] = []; for (let d = from; d < to; d = shift(d)) l.push(make(d, shift(d))); return l }
  const H = 60 * MIN, inside = marks.filter((m) => m >= from && m <= to), lo = inside.length ? Math.min(...inside) : from + 8 * H, hi = inside.length ? Math.max(...inside) : Math.min(to, Math.max(now, from + 18 * H))
  let a = from + Math.floor((lo - from) / H) * H, b = Math.min(to, from + Math.ceil((hi - from + 1) / H) * H)
  // a day with one short job still gets some air around it
  while (b - a < 4 * H && (a > from || b < to)) { if (a > from) a -= H; if (b - a < 4 * H && b < to) b += H }
  const step = ([5, 10, 15, 30].find((m) => (b - a) / (m * MIN) <= 48) || 60) * MIN, l: Slot[] = []
  for (let t = a; t < b; t += step) l.push(make(t, Math.min(b, t + step)))
  return l
}
export const slotOf = (l: Slot[], t: number) => l.find((s) => t >= s.a && t < s.b)
/** puts a stretch into the slots it lies in */
export function spread(l: Slot[], s: Seg) {
  for (const x of l) { const n = Math.min(s.b, x.b) - Math.max(s.a, x.a); if (n > 0) { if (s.who === 'you') x.wait += n; else x.by.set(s.who, (x.by.get(s.who) || 0) + n) } }
}
/** a round number for the top of a scale, and what stands halfway */
export function top(n: number, time: boolean): number {
  if (time) return ([1, 2, 5, 10, 20, 30, 60, 120, 240, 480, 960, 1440, 2880].find((m) => m * MIN >= n) || Math.ceil(n / (1440 * MIN)) * 1440) * MIN
  let p = 1
  for (;;) { for (const m of [1, 2, 5]) if (m * p >= n) return Math.max(2, m * p); p *= 10 }
}

/** what sort of thing a step was, read from its sentence */
export type DeedKind = 'read' | 'look' | 'web' | 'app' | 'write' | 'delete' | 'run' | 'measure' | 'undo' | 'ask' | 'other'
const DEEDS: [RegExp, DeedKind][] = [[/^put back/i, 'undo'], [/^deleted? /i, 'delete'], [/^(changed?|made|moved?) /i, 'write'], [/^(ran|run) /i, 'run'], [/^measured? /i, 'measure'], [/^(searched the web|search the web|opened? )/i, 'web'], [/^(looked in|look in|searched|search) /i, 'look'], [/^read /i, 'read'], [/^used? /i, 'app'], [/^(asked|ask) /i, 'ask']]
export function deedKind(what: string): DeedKind { const w = what.replace(/^tried to /i, ''); return DEEDS.find(([r]) => r.test(w))?.[1] || 'other' }
/** a step that changed nothing and needed nobody's word */
export const quiet = (d: Deed) => ['free', 'note'].includes(d.verdict) && !d.backup && (['read', 'look', 'measure'].includes(deedKind(d.what)) || /^It only (reads|looks)/.test(d.by))
/** several steps in a row that only looked, by the same goon, become one line. What needed a decision always stands alone */
export function fold(l: Deed[]): (Deed | Deed[])[] {
  const out: (Deed | Deed[])[] = []; let run: Deed[] = []
  const end = () => { if (run.length > 2) out.push(run); else out.push(...run); run = [] }
  for (const d of l) {
    if (!quiet(d)) { end(); out.push(d); continue }
    if (run.length && run[0]!.bot !== d.bot) end()
    run.push(d)
  }
  end()
  return out
}
