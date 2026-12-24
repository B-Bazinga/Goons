import { calm, cut, lastWork, midnight, minus, type Seg, segments, shift, type Slot, slotOf, slots, spread, top } from '../shared/spans'
import type { Job } from '../shared/types'
import { dayName } from './archive'
import { points, verdict } from './chat'
import { bot, clock, esc, ic, span } from './dom'
import { nextWords } from './flows'
import { faceOf, hue, nameOfGoon, povs } from './people'
import { botBy, ENDED, jobMood, mood, open, roomOf, S } from './state'

/** The timeline: a chart of who was busy when, and under it every job with the hands it went through. For everybody, for you, or for one goon. */
interface Run { j: Job; segs: Seg[]; end: number; /** when parts of it were done by others */ parts: Run[] }
const COUNT = new Intl.NumberFormat('en-GB', { notation: 'compact', maximumFractionDigits: 1 })
const NAMES = { time: 'Time worked', steps: 'Steps', tokens: 'Tokens' } as const
/** a day is the last one with something on it, until one is chosen */
export function dayNow(): number {
  if (S.day) return S.day
  const l = S.data!.jobs.map((j) => j.ended || Date.now()), t = midnight()
  return !l.length || l.some((e) => e >= t) ? t : midnight(Math.max(...l))
}
function all(): Run[] {
  const one = (j: Job): Run => { const end = lastWork(j, S.data!.deeds); return { j, end, segs: segments(j, end, open(j.id).length > 0), parts: [] } }
  const l = S.data!.jobs.map(one), by = new Map(l.map((r) => [r.j.id, r]))
  for (const r of l) if (r.j.part) by.get(r.j.part)?.parts.push(r)
  // while others do the parts, the one who shared the job out is not working on it
  for (const r of l) if (r.parts.length) r.segs = r.segs.flatMap((s) => (s.who === r.j.bot && !s.check ? minus([s], r.parts.map((p) => ({ a: p.j.at, b: p.end }))) : [s]))
  return l
}
const total = (l: Seg[], who: (w: string) => boolean) => l.reduce((n, s) => n + (who(s.who) ? s.b - s.a : 0), 0)
/** did this person have a hand in it? */
const had = (r: Run, w: string): boolean => (w === 'you' ? r.segs.some((s) => s.who === 'you') : r.j.bot === w || r.segs.some((s) => s.who === w)) || r.parts.some((p) => had(p, w))
const share = (w: string) => S.data!.usage.filter((u) => u.bot === w)
const spent = (u: { input: number; output: number }) => u.input + u.output
/** what was done in that time. A question that was answered has its own later row, so the asking is not counted twice */
const steps = (from: number, to: number) => S.data!.deeds.filter((d) => d.at >= from && d.at < to && d.verdict !== 'waiting')
const dayKey = (d: number) => new Date(d).toLocaleDateString('sv')

function chart(l: Slot[], day: number, what: 'time' | 'steps' | 'tokens'): string {
  const one = S.reach === 1, sum = (s: Slot) => [...s.by.values()].reduce((a, b) => a + b, 0), mine = S.pov === 'you' && what === 'time', size = (s: Slot) => (mine ? s.wait : sum(s)), high = top(Math.max(0, ...l.map(size)), what === 'time')
  const say = (n: number) => (what === 'time' ? (n ? span(n) : '0') : COUNT.format(n)), order = [...new Set(l.flatMap((s) => [...s.by.keys()]))].sort()
  const name = (s: Slot) => (one ? clock(s.a) : new Date(s.a).toLocaleDateString('en-GB', S.reach === 7 ? { weekday: 'short', day: 'numeric' } : { day: 'numeric', month: 'short' }))
  // the hours stand under full hours, however small the pieces are
  const mark = (s: Slot, i: number) => { if (!one) return S.reach === 7 || i % 4 === 1; const h = new Date(s.a), hours = (l.at(-1)!.b - l[0]!.a) / 36e5; return h.getMinutes() === 0 && (hours <= 12 || h.getHours() % 2 === 0) }
  const tip = (s: Slot) => `<span class="tp1" role="presentation"><b>${one ? `${clock(s.a)} to ${clock(s.b)}` : dayName(s.a)}</b>${mine ? '' : order.filter((w) => s.by.get(w)).map((w) => `<span><i style="background:${hue(w)}"></i>${esc(nameOfGoon(w))}<em>${say(s.by.get(w)!)}</em></span>`).join('')}${s.wait && what === 'time' ? `<span><i style="background:var(--color-call)"></i>Waited for you<em>${span(s.wait)}</em></span>` : ''}${!sum(s) && !s.wait ? '<span class="m">Nothing</span>' : ''}</span>`
  const bars = (s: Slot) => `<span class="bs" style="height:${((size(s) / high) * 100).toFixed(2)}%">${mine ? (s.wait ? '<i style="background:var(--color-call);flex:1"></i>' : '') : [...order].reverse().filter((w) => s.by.get(w)).map((w) => `<i style="background:${hue(w)};flex:${s.by.get(w)}"></i>`).join('')}</span>`
  const col = (s: Slot, i: number) => { const side = i < 3 ? ' lft' : i > l.length - 4 ? ' rgt' : '', body = `${bars(s)}${s.wait && !mine && what === 'time' ? '<u></u>' : ''}${mark(s, i) ? `<small>${name(s)}</small>` : ''}${tip(s)}`; return one || !size(s) ? `<span class="bc${side}">${body}</span>` : `<button class="bc${side}" data-do="day-in" data-v="${s.a}" aria-label="${dayName(s.a)}: ${say(size(s))}">${body}</button>` }
  const now = one && day === midnight() && Date.now() < l.at(-1)!.b ? `<span class="nowl" style="left:${(((Date.now() - l[0]!.a) / (l.at(-1)!.b - l[0]!.a)) * 100).toFixed(2)}%"></span>` : ''
  return `<div class="bch" role="group" aria-label="${mine ? 'How long something waited for you' : NAMES[what]}, ${one ? 'through the day' : 'day by day'}"><div class="ax" aria-hidden="true"><span>${say(high)}</span><span>${say(high / 2)}</span><span>0</span></div><div class="pl1"><div class="bcs">${l.map(col).join('')}</div>${now}</div></div>`
}
/** a job as a line: whose hands it was in, one after the other, as long as it took */
function track(r: Run): string {
  const l = calm(r.segs), wide = l.reduce((n, s) => n + Math.sqrt(s.b - s.a + 1000), 0), live = !ENDED.includes(r.j.state)
  const end = live ? '' : `<span class="te" data-s="${r.j.state}">${ic(r.j.state === 'done' ? 'check' : r.j.state === 'stopped' ? 'stop' : 'question', 14)}</span>`
  return `<span class="tk">${l.map((s, i) => `<span class="ts${s.who === 'you' ? ' me0' : ''}${s.check ? ' chk' : ''}${live && i === l.length - 1 && !['paused', 'resting', 'waiting'].includes(r.j.state) ? ' now' : ''}${S.pov && S.pov !== s.who ? ' dim' : ''}" style="flex-grow:${((Math.sqrt(s.b - s.a + 1000) / wide) * 100).toFixed(1)};--h:${hue(s.who)}" title="${s.who === 'you' ? 'Waited for you' : s.check ? 'Checked by another goon' : esc(nameOfGoon(s.who))}, ${clock(s.a)}, ${span(s.b - s.a)}">${s.check ? `<span class="ck0">${ic('shield', 15)}</span>` : faceOf(s.who, 26)}<span class="tb"><small>${span(s.b - s.a)}</small></span></span>`).join('')}${end}</span>`
}
function row(r: Run, day?: boolean): string {
  const { j } = r, asks = open(j.id).length > 0, on = S.line === j.id || r.parts.some((p) => p.j.id === S.line), who = [...new Set([j.bot, ...r.parts.map((p) => p.j.bot)])]
  return `<li class="jr${on ? ' on' : ''}" data-key="jr-${j.id}"><button data-do="line" data-id="${j.id}" aria-expanded="${on}"><span class="jh">${bot(botBy(j.bot), 38, jobMood(j))}<span class="jt"><b>${esc(j.title)}</b><span class="m">${who.map((w) => esc(nameOfGoon(w))).join(', ')}<i></i>${day ? `${new Date(j.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ` : ''}${clock(j.at)}<i></i>${span(Math.max(1000, r.end - j.at))}</span></span><span class="pill" data-s="${asks ? 'asking' : j.state}">${esc(verdict(j))}</span></span>${track(r)}</button>${r.parts.length ? `<ul class="pts">${r.parts.map((p) => `<li><button data-do="line" data-id="${p.j.id}" class="${S.line === p.j.id ? 'on' : ''}${S.pov && !had(p, S.pov) ? ' dim' : ''}"><svg width="18" height="34" viewBox="0 0 18 34" aria-hidden="true"><path d="M2 0V9Q2 17 10 17H18" style="stroke:${hue(p.j.bot)}"/></svg>${bot(botBy(p.j.bot), 26, jobMood(p.j))}<b>${esc(p.j.title)}</b><span class="m">${esc(nameOfGoon(p.j.bot))}, ${span(Math.max(1000, p.end - p.j.at))}</span></button></li>`).join('')}</ul>` : ''}</li>`
}
/** the last two weeks as small columns: which day was busy, and a way to get there */
function strip(day: number, l: Run[]): string {
  const days = Array.from({ length: 14 }, (_, i) => shift(midnight(), i - 13)), n = days.map((d) => l.filter((r) => !r.j.part && r.j.at >= d && r.j.at < shift(d)).length), high = Math.max(4, ...n)
  return `<div class="gd" role="group" aria-label="Choose a day">${days.map((d, i) => `<button data-do="day" data-v="${d}" aria-pressed="${d === day}" title="${dayName(d)}: ${n[i]} ${n[i] === 1 ? 'job' : 'jobs'}"><i style="height:${n[i] ? Math.max(4, (n[i]! / high) * 26).toFixed(0) : 2}px"${n[i] ? '' : ' class="no"'}></i><span class="n">${new Date(d).getDate()}</span></button>`).join('')}</div>`
}
function detail(r: Run): string {
  const { j } = r, w = open(j.id).length > 0, n = S.data!.deeds.filter((d) => d.job === j.id && d.verdict !== 'waiting').length
  return `<div class="gh"><button class="ln2" data-do="line" data-id="">${ic('back', 16)}Back</button></div><div class="who0">${bot(botBy(j.bot), 52, jobMood(j))}<div><h2>${esc(j.title)}</h2><p class="m">${esc(nameOfGoon(j.bot))}, ${dayName(j.at) === 'Today' ? '' : `${dayName(j.at)}, `}${clock(j.at)}</p></div></div><p><span class="pill" data-s="${w ? 'asking' : j.state}">${esc(verdict(j))}</span></p>
<h3>Who had it</h3><ol class="gq">${r.segs.map((s) => `<li${s.who === 'you' ? ' class="me0"' : ''}>${s.check ? `<span class="ck0">${ic('shield', 14)}</span>` : faceOf(s.who, 24)}<b>${s.who === 'you' ? 'Waited for you' : s.check ? 'Checked' : esc(nameOfGoon(s.who))}</b><time class="n m">${clock(s.a)}</time><span class="n">${span(s.b - s.a)}</span></li>`).join('')}</ol>${j.points.length && !j.part ? `<h3>What done means</h3>${points(j.points, !ENDED.includes(j.state))}` : ''}
<div class="rw"><button class="b" data-tone="main" data-do="room" data-id="${j.id}">Open the job</button>${n ? `<button class="b" data-tone="quiet" data-do="steps" data-id="${j.id}">${n} ${n === 1 ? 'step' : 'steps'}</button>` : ''}</div>`
}
const fact = (n: string, t: string) => `<div><dt>${t}</dt><dd>${n}</dd></div>`
/** one goon, or you, over the chosen time */
function person(w: string, main: Run[], segs: Seg[], from: number, to: number): string {
  const b = botBy(w), deeds = steps(from, to).filter((d) => (w === 'you' ? d.by.startsWith('You') : d.bot === w)), use = share(w).filter((u) => u.day >= dayKey(from) && u.day < dayKey(to)), models = [...Map.groupBy(use, (u) => u.model)].map(([m, l]) => [m, l.reduce((n, u) => n + spent(u), 0)] as const).sort((x, y) => y[1] - x[1]).slice(0, 3)
  const busy = S.data!.jobs.find((j) => j.bot === w && !ENDED.includes(j.state) && !j.part), done = main.filter((r) => r.j.state === 'done').length
  if (w === 'you') { const asked = S.data!.asks.filter((a) => a.at >= from && a.at < to), yes = asked.filter((a) => a.answer === 'yes' || a.answer === 'folder').length; return `<div class="who0">${faceOf('you', 52)}<div><h2>You</h2><p class="m">Where the goons needed your word</p></div></div><dl class="gu">${fact(String(asked.length), 'Questions')}${fact(String(yes), 'You said yes')}${fact(span(total(segs, (x) => x === 'you') || 0).replace(/^1 s$/, '0'), 'They waited')}${fact(String(main.length), 'Jobs that asked')}</dl>` }
  return `<div class="who0">${bot(b, 60, b ? mood(b) : 'idle')}<div><h2>${esc(nameOfGoon(w))}</h2><p class="m">${esc(b?.role || '')}${b?.left ? ', retired' : ''}</p></div></div>${busy ? `<button class="nowj" data-do="room" data-id="${busy.id}"><span class="m">${open(busy.id).length ? 'Waits for you' : 'Working on'}</span><b>${esc(busy.title)}</b></button>` : ''}
<dl class="gu">${fact(total(segs, (x) => x === w) ? span(total(segs, (x) => x === w)) : '0', 'Worked')}${fact(String(main.length), main.length === 1 ? 'Job' : 'Jobs')}${fact(String(done), 'Done and checked')}${fact(String(deeds.length), deeds.length === 1 ? 'Step' : 'Steps')}</dl>${models.length ? `<h3>Tokens used</h3><ul class="mdl">${models.map(([m, n]) => `<li><span>${esc(m)}</span><b class="n">${COUNT.format(n)}</b></li>`).join('')}</ul>` : ''}
<div class="rw">${b && !b.left ? `<button class="b" data-tone="main" data-do="room" data-id="${roomOf(b)}">Talk to ${esc(b.name)}</button>` : ''}${deeds.length ? `<button class="b" data-tone="quiet" data-do="log" data-v="steps">See the steps</button>` : ''}</div>`
}
export function graphView(): string {
  const day = dayNow(), to = shift(day), from = shift(day, 1 - S.reach), one = S.reach === 1, l = all(), here = l.filter((r) => r.segs.some((s) => s.b > from && s.a < to) || (r.j.at >= from && r.j.at < to)), w = S.pov
  const what = one && S.what === 'tokens' ? 'time' : S.what, inside = here.filter((r) => !r.j.part), main = inside.filter((r) => !w || had(r, w)).sort((a, b) => b.j.at - a.j.at), segs = here.flatMap((r) => cut(r.segs.map((s) => ({ ...s })), from, to))
  // checking is time the checker spent, so it is not counted for the one whose job it is
  const work = segs.filter((s) => !s.check), mine = w ? work.filter((s) => s.who === w) : work
  const deeds = steps(from, to).filter((d) => (!w || (w === 'you' ? d.by.startsWith('You') : d.bot === w))), box = slots(from, to, [...segs.flatMap((s) => [s.a, s.b]), ...steps(from, to).map((d) => d.at)])
  if (what === 'time') for (const s of mine) spread(box, s)
  else if (what === 'steps') for (const d of deeds) { const s = slotOf(box, d.at), k = w === 'you' ? 'you' : d.bot; if (s) s.by.set(k, (s.by.get(k) || 0) + 1) }
  else for (const u of S.data!.usage) { const s = box.find((x) => dayKey(x.a) === u.day); if (s && (!w || u.bot === w)) s.by.set(u.bot, (s.by.get(u.bot) || 0) + spent(u)) }
  const some = box.some((s) => s.by.size || s.wait), n = new Map<string, string>()
  for (const p of new Set(['you', ...S.data!.bots.map((b) => b.id)])) { const k = inside.filter((r) => had(r, p)).length; if (k) n.set(p, String(k)) }
  const range = one ? dayName(day) : `${new Date(from).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} to ${day === midnight() ? 'today' : new Date(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
  const picked = S.line ? l.find((r) => r.j.id === S.line) : undefined, last = w ? l.filter((r) => !r.j.part && had(r, w) && r.j.at < from).sort((a, b) => b.j.at - a.j.at)[0] : undefined, name = w === 'you' ? 'you' : nameOfGoon(w)
  const crew = [...new Set(work.filter((s) => s.who !== 'you').map((s) => s.who))].map((x) => [x, total(work, (y) => y === x)] as const).sort((a, b) => b[1] - a[1]), most = crew[0]?.[1] || 1, waited = total(work, (x) => x === 'you')
  const soon = !w && day === midnight() ? S.data!.flows.filter((f) => f.state === 'on' && f.next && f.next < shift(midnight(), 2)).sort((a, b) => a.next! - b.next!).slice(0, 3) : []
  const none = w ? (w === 'you' ? 'Nothing waited for you' : `${name} had nothing to do`) : 'Nothing happened'
  return `${povs(n)}<div class="gb"><button class="ib" data-do="day" data-v="${shift(day, -S.reach)}" aria-label="Earlier" title="Earlier">${ic('chevron-left', 18)}</button><h2>${range}</h2><button class="ib" data-do="day" data-v="${Math.min(midnight(), shift(day, S.reach))}" aria-label="Later" title="Later"${day >= midnight() ? ' disabled' : ''}>${ic('chevron-right', 18)}</button><div class="seg sm" role="group" aria-label="How much time">${([[1, 'Day'], [7, 'Week'], [30, 'Month']] as const).map(([k, t]) => `<button data-do="reach" data-v="${k}" aria-pressed="${S.reach === k}">${t}</button>`).join('')}</div><span class="gap"></span>${one ? strip(day, w ? l.filter((r) => had(r, w)) : l) : ''}</div>
<div class="rc gc"><div class="sc gm" id="gm"><section class="p cht"><header><h2>${w === 'you' && what === 'time' ? 'How long something waited for you' : `${NAMES[what]}${w ? ` by ${esc(name)}` : ''}`}</h2><div class="seg sm" role="group" aria-label="What to show">${(one ? (['time', 'steps'] as const) : (['time', 'steps', 'tokens'] as const)).map((k) => `<button data-do="what" data-v="${k}" aria-pressed="${what === k}">${{ time: 'Time', steps: 'Steps', tokens: 'Tokens' }[k]}</button>`).join('')}</div></header>${some ? chart(box, day, what) : `<div class="gz"><p><b>${esc(none)}${one ? (day === midnight() ? ' today' : ' that day') : ' in this time'}.</b></p>${last ? `<button class="b" data-tone="quiet" data-do="day" data-v="${midnight(last.j.at)}">Go to ${esc(dayName(last.j.at).replace(/^(Today|Yesterday)/, (x) => x.toLowerCase()))}</button>` : ''}</div>`}</section>
${main.length ? `<section class="jbs"><h3>${w ? (w === 'you' ? 'Jobs that waited for you' : `Jobs ${esc(name)} worked on`) : 'Jobs'}<span class="n m">${main.length}</span></h3><ul>${main.slice(0, S.more).map((r) => row(r, !one)).join('')}</ul></section>` : ''}</div>
<aside class="p"><div class="sc">${picked ? detail(picked) : w ? person(w, main, work, from, to) : `<h2>${one ? 'The day' : S.reach === 7 ? 'The week' : 'The month'} in short</h2><dl class="gu">${fact(String(main.length), main.length === 1 ? 'Job' : 'Jobs')}${fact(String(main.filter((r) => r.j.state === 'done').length), 'Done and checked')}${fact(crew.length ? span(crew.reduce((x, y) => x + y[1], 0)) : '0', 'Goons worked')}${fact(waited ? span(waited) : '0', 'Waited for you')}</dl>${crew.length ? `<h3>Who worked</h3><ul class="ld">${crew.map(([x, t]) => `<li><button data-do="pov" data-v="${x}">${bot(botBy(x), 32)}<span><span><b>${esc(nameOfGoon(x))}</b><span class="n m">${span(t)}</span></span><i style="width:${Math.max(3, (t / most) * 100).toFixed(1)}%;background:${hue(x)}"></i></span></button></li>`).join('')}</ul>` : ''}${soon.length ? `<h3>Coming up</h3><div class="lj">${soon.map((f) => `<button data-do="flow-edit" data-id="${f.id}"><b>${esc(f.name)}</b><span class="m">${esc(nextWords(f).replace(/^Next /, ''))}</span></button>`).join('')}</div>` : ''}`}</div></aside></div>`
}
