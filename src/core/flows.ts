import type { Flow, Step, When } from '../shared/types'

export const HOUR = 3600000
const clock = (s?: string): [number, number] => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return m && +m[1]! < 24 && +m[2]! < 60 ? [+m[1]!, +m[2]!] : [9, 0] }
/** the next moment after `from` when it should start, in the clock of this computer */
export function nextRun(w: When, from: number): number | undefined {
  const [h, m] = clock(w.at), day = (n: number) => { const d = new Date(from); d.setDate(d.getDate() + n); d.setHours(h, m, 0, 0); return d }
  if (w.every === 'hours') return from + Math.max(1, w.hours || 1) * HOUR
  if (w.every === 'once') { const x = /^(\d{4})-(\d{2})-(\d{2})$/.exec(w.on || ''); if (!x) return undefined; const t = new Date(+x[1]!, +x[2]! - 1, +x[3]!, h, m).getTime(); return t > from ? t : undefined }
  if (w.every === 'day' || w.every === 'week') {
    for (let n = 0; n < 9; n++) { const d = day(n); if (d.getTime() > from && (w.every === 'day' || w.days?.includes(d.getDay() || 7))) return d.getTime() }
    return undefined
  }
  if (w.every === 'month') for (let n = 0; n < 3; n++) {
    const d = new Date(from); d.setDate(1); d.setMonth(d.getMonth() + n)
    // the 31st is the last day in a shorter month
    d.setDate(Math.min(w.date || 1, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); d.setHours(h, m, 0, 0)
    if (d.getTime() > from) return d.getTime()
  }
  return undefined
}
/** a schedule as it came from an AI or a form, made sound; one that makes no sense becomes "only by hand" */
export function soundWhen(w: Partial<Record<keyof When, unknown>> | undefined): When {
  const n = (v: unknown, a: number, z: number) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.min(z, Math.max(a, x)) : a }, at = /^\d{1,2}:\d{2}$/.test(String(w?.at)) ? String(w!.at).padStart(5, '0') : '09:00'
  switch (w?.every) {
    case 'hours': return { every: 'hours', hours: n(w.hours, 1, 168) }
    case 'day': return { every: 'day', at }
    case 'week': { const days = [...new Set((Array.isArray(w.days) ? w.days : []).map(Number).filter((d) => d >= 1 && d <= 7))].sort(); return days.length ? { every: 'week', at, days } : { every: 'no' } }
    case 'month': return { every: 'month', at, date: n(w.date, 1, 31) }
    case 'once': return /^\d{4}-\d{2}-\d{2}$/.test(String(w.on)) ? { every: 'once', at, on: String(w.on) } : { every: 'no' }
    default: return { every: 'no' }
  }
}
export interface Piece { bot: string; /** the step the person has to allow before this piece starts */ hold?: string; steps: Step[]; /** the number of the first step */ from: number }
/** cuts a workflow where another goon takes over, and before each step the person has to allow */
export function pieces(f: Flow): Piece[] {
  const out: Piece[] = []
  for (const [i, s] of f.steps.entries()) {
    const bot = s.bot || f.bot, last = out.at(-1)
    if (!last || s.ask || last.bot !== bot) out.push({ bot, ...(s.ask ? { hold: s.text } : {}), steps: [s], from: i + 1 })
    else last.steps.push(s)
  }
  return out
}
