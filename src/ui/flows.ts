import type { Flow, Step, When } from '../shared/types'
import { DAYS, whenWords } from '../shared/when'
import { verdict } from './chat'
import { bot, esc, face, ic, when } from './dom'
import { pick } from './pick'
import { botBy, call, ENDED, job, redraw, S, say, team } from './state'

type Row = Step & { k: number }
interface Draft { id?: string; name: string; goal: string; steps: Row[]; done: string; bot: string; when: When; state: Flow['state'] }
export const F = { d: null as Draft | null, was: '', sure: '' }
let n = 0
const row = (s: Partial<Step> = {}): Row => ({ text: '', ...s, k: ++n })
const strip = (d: Draft) => JSON.stringify({ ...d, steps: d.steps.map(({ k: _, ...s }) => s) })
export const flowDirty = () => !!F.d && strip(F.d) !== F.was
function edit(f?: Flow) {
  F.d = f ? { id: f.id, name: f.name, goal: f.goal, steps: f.steps.map((s) => row(s)), done: f.done.join('\n'), bot: f.bot, when: structuredClone(f.when), state: f.state } : { name: '', goal: '', steps: [row(), row()], done: '', bot: 'new', when: { every: 'no', at: '09:00', days: [1, 2, 3, 4, 5], date: 1, hours: 4 }, state: 'draft' }
  F.was = strip(F.d); F.sure = ''; S.view = 'flows'; S.error = ''
}
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1)
const soon = (t: number) => { const h = (t - Date.now()) / 3600000, d = new Date(t); return h < 24 && d.getDate() === new Date().getDate() ? `today at ${when(t)}` : `${d.toLocaleDateString('en-GB', { weekday: 'long', ...(h > 144 ? { day: 'numeric', month: 'short' } : {}) })} at ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` }
export const nextWords = (f: Flow) => (f.state === 'draft' ? 'Waits for your yes' : f.state === 'paused' ? 'Paused' : f.next ? `Next ${soon(f.next)}` : 'Runs when you start it')

/** the steps as a line: a stop for each, and a gate where it waits for the person */
const track = (f: Flow) => `<ol class="trk" aria-label="${f.steps.length} steps">${f.steps.map((s) => `<li${s.ask ? ' class="gate"' : ''} title="${esc(s.text)}${s.ask ? ' (asks you first)' : ''}"><i></i></li>`).join('')}</ol>`
export const steps = (l: Step[]) => `<ol class="fs0">${l.map((s, i) => `<li><b class="n">${i + 1}</b><span>${esc(s.text)}${s.bot ? `<span class="m">${esc(botBy(s.bot)?.name || 'A goon that left')} does this</span>` : ''}${s.ask ? '<span class="cl">Asks you first</span>' : ''}</span></li>`).join('')}</ol>`
/** a workflow inside a talk */
export function flowCard(id: string): string {
  const f = S.data!.flows.find((x) => x.id === id)
  if (!f) return '<p class="m">This workflow was removed.</p>'
  const b = botBy(f.bot), hand = f.when.every === 'no'
  return `<div class="kd wfc"><div class="rw">${bot(b, 34)}<div class="ti"><h4>${esc(f.name)}</h4><p class="m">${esc(b?.name || 'Nobody')}, ${esc(whenWords(f.when))}</p></div><span class="pill" data-s="${f.state === 'on' ? 'done' : ''}">${f.state === 'on' ? 'On' : f.state === 'draft' ? 'Draft' : 'Paused'}</span></div>${steps(f.steps)}
<div class="rw">${f.state === 'on' ? `<button class="b" data-tone="quiet" data-do="flow-run" data-id="${f.id}">${ic('play', 16)}Run it now</button>` : `<button class="b" data-tone="main" data-do="flow-on" data-id="${f.id}">${f.state === 'paused' ? 'Switch it on again' : hand ? 'Keep it' : 'Switch it on'}</button>`}<button class="b" data-tone="quiet" data-do="flow-edit" data-id="${f.id}">Change</button>${f.state === 'draft' ? `<button class="b" data-tone="text" data-do="flow-remove" data-id="${f.id}" data-now="1">No, thanks</button>` : f.next ? `<span class="m">${nextWords(f)}</span>` : ''}</div></div>`
}
function card(f: Flow): string {
  const b = botBy(f.bot), runs = S.data!.jobs.filter((j) => j.flow === f.id && !j.part), last = runs.at(-1), busy = last && !ENDED.includes(last.state)
  return `<article class="card wf" data-key="f-${f.id}"><header>${bot(b, 46, busy ? 'working' : 'idle')}<button class="ti" data-do="flow-edit" data-id="${f.id}"><h2>${esc(f.name)}</h2><p class="m">${esc(b?.name || 'Nobody')}. ${esc(cap(whenWords(f.when)))}</p></button>${track(f)}${f.state === 'draft' ? `<button class="b" data-tone="main" data-do="flow-on" data-id="${f.id}">${f.when.every === 'no' ? 'Keep it' : 'Switch it on'}</button>` : `<button role="switch" aria-checked="${f.state === 'on'}" aria-label="${esc(f.name)} is on" data-do="flow-on" data-id="${f.id}"><i></i></button>`}</header>
<footer><span class="${f.note && f.state !== 'on' ? 'cl' : 'm'}">${esc(busy ? last.now || 'Running' : nextWords(f))}</span>${last ? `<button class="ln1 m" data-do="room" data-id="${last.id}">Last run ${when(last.at)}: ${esc(verdict(last).toLowerCase())}</button>` : ''}<span class="gap"></span>${f.state === 'on' && !busy ? `<button class="b" data-tone="quiet" data-do="flow-run" data-id="${f.id}">${ic('play', 16)}Run now</button>` : ''}<button class="b" data-tone="text" data-do="flow-edit" data-id="${f.id}">Change</button></footer>${f.note ? `<p class="m nt">${esc(f.note)}</p>` : ''}</article>`
}
const TRY: [string, string, string][] = [['today', 'A morning note', 'Every weekday at 8, look up the weather in my city and the three biggest headlines, and write me a short note'], ['chart', 'A weekly look at the disk', 'Every Sunday at 18:00, check how full my disk is and tell me only if it is over 80 percent'], ['check', 'Something with your yes in it', 'Make a workflow that drafts a weekly update from my notes folder, shows it to me, and saves it as a file only after I say yes']]
function list(): string {
  const l = [...S.data!.flows].sort((a, b) => Number(b.state === 'draft') - Number(a.state === 'draft') || (a.next || Number.POSITIVE_INFINITY) - (b.next || Number.POSITIVE_INFINITY) || b.at - a.at)
  return `<div class="page"><div class="col0 wide"><header class="ph"><div><h1>Workflows</h1><p class="m">Work that goes the same way every time. A goon owns it, the clock or you start it, and it stops where you want to be asked.</p></div><button class="b" data-tone="main" data-do="flow-new">${ic('plus', 16)}New workflow</button></header>${S.error ? `<p class="er" role="alert">${esc(S.error)}</p>` : ''}
${l.length ? `<div class="stack">${l.map(card).join('')}</div>` : ''}<h2 class="sh0">${l.length ? 'Or just say it' : 'Say it, and the Concierge writes it down'}</h2><p class="m">Nothing runs until you have seen the steps and switched it on. A finished job can become one too.</p><div class="id">${TRY.map(([i, t, x]) => `<button data-do="flow-try" data-t="${esc(x)}"><span class="ico">${ic(i, 22)}</span><span><b>${t}</b><span class="m">${x}</span></span></button>`).join('')}</div></div></div>`
}
const EVERY: [When['every'], string][] = [['no', 'Only when I start it'], ['day', 'Every day'], ['week', 'On some weekdays'], ['month', 'Once a month'], ['hours', 'Every few hours'], ['once', 'One time, later']]
function editor(d: Draft): string {
  const t = d.when, crew = team(), b = botBy(d.bot), at = `<label>at<input type="time" data-in="f-at" value="${t.at || '09:00'}" aria-label="Time"></label>`, ch = flowDirty()
  const who = (now: string | undefined, act: string, i: string, first: string) => pick({ act, i, label: 'Who does it', now: now || '', list: [{ v: '', name: first }, ...crew.map((x) => ({ v: x.id, name: x.name, pic: bot(x, 22) }))] })
  const extra = t.every === 'week' ? `<div class="g tx0" role="group" aria-label="Days">${DAYS.slice(1).map((n, i) => `<button data-do="f-day" data-v="${i + 1}" aria-pressed="${!!t.days?.includes(i + 1)}" aria-label="${n}">${n.slice(0, 2)}</button>`).join('')}</div>${at}` : t.every === 'day' ? at : t.every === 'month' ? `<label>on day<input type="number" min="1" max="31" data-in="f-date" value="${t.date || 1}"></label>${at}` : t.every === 'hours' ? `<label>every<input type="number" min="1" max="168" data-in="f-hours" value="${t.hours || 1}">hours</label>` : t.every === 'once' ? `<label>on<input type="date" data-in="f-on" value="${t.on || ''}"></label>${at}` : ''
  return `<div class="cu fe" data-key="fe-${d.id || 'new'}"><section class="p"><header><button class="tb0" data-do="flow-close">${ic('back', 18)}Workflows</button></header><div class="sc"><div class="fw"><input class="nm" data-key="fn" data-in="f-name" maxlength="60" placeholder="Name it" aria-label="Name" value="${esc(d.name)}">
<div class="pk"><h3><label for="f-goal">What should come out of it?</label></h3><textarea id="f-goal" data-key="fg" data-in="f-goal" rows="2" placeholder="A short note on my desk with the news that matters to me">${esc(d.goal)}</textarea></div>
<div class="pk"><h3>The steps</h3><ol class="se0">${d.steps.map((s, i) => `<li data-key="st-${s.k}"${s.ask ? ' class="gate"' : ''}>${i || s.ask ? `<button class="gt" data-do="step-ask" data-i="${i}" aria-pressed="${!!s.ask}">${s.ask ? `${ic('check', 14)}Asks you before this step` : `${ic('plus', 12)}Ask me here`}</button>` : ''}<div class="sb"><b class="n">${i + 1}</b><textarea data-in="step" data-i="${i}" rows="2" placeholder="${i ? 'Then…' : 'First…'}" aria-label="Step ${i + 1}">${esc(s.text)}</textarea>${who(s.bot, 'step-who', String(i), b ? b.name : 'The same')}<span class="mv"><button class="ib" data-do="step-up" data-i="${i}" aria-label="Move up" title="Move up"${i ? '' : ' disabled'}>${ic('arrow-up', 16)}</button><button class="ib" data-do="step-del" data-i="${i}" aria-label="Take this step out" title="Take this step out"${d.steps.length > 1 ? '' : ' disabled'}>${ic('x', 16)}</button></span></div></li>`).join('')}</ol>${d.steps.length < 12 ? `<button class="b" data-tone="quiet" data-do="step-add">${ic('plus', 16)}Add a step</button>` : ''}</div></div></div></section>
<aside class="p ed"><div class="pane"><div class="own0">${b ? bot(b, 96) : face({ kind: 'cloud', color: 'sky', hat: 'none', face: 'Curious', seed: 7, tempo: 1 }, 96)}</div><div class="pk"><h3>Who does it?</h3>${pick({ act: 'f-bot', label: 'Who does it', now: d.bot, list: [...crew.map((x) => ({ v: x.id, name: x.name, more: x.role, pic: bot(x, 26) })), { v: 'new', name: 'Somebody new', more: 'Made for this work' }] })}</div>
<div class="pk"><h3>When?</h3><div class="wh0">${pick({ act: 'f-every', label: 'When it runs', now: t.every, list: EVERY.map(([v, name]) => ({ v, name })) })}${extra}</div>${t.every === 'no' ? '' : '<p class="m">Goons must be running then. If the computer was off, it catches up within half a day, or tells you.</p>'}</div>
<div class="pk"><h3><label for="f-done">What must be true at the end?</label></h3><textarea id="f-done" data-key="fd" data-in="f-done" rows="4" placeholder="One point on each line. The Concierge checks them.">${esc(d.done)}</textarea></div></div>
<footer><p class="${S.error ? 'er' : 'm'}" aria-live="polite">${esc(S.error || (ch && d.id ? 'Not saved yet.' : ''))}</p><div class="rw">${d.state === 'on' ? `<button class="b" data-tone="${ch ? 'main' : 'quiet'}" data-do="flow-save"${ch ? '' : ' disabled'}>${ch ? 'Save' : 'Saved'}</button>` : `<button class="b" data-tone="main" data-do="flow-save" data-on="1">${t.every === 'no' ? 'Save and keep it' : 'Save and switch on'}</button>`}${d.id ? (F.sure ? `<button class="b" data-tone="quiet" data-do="flow-remove" data-id="${d.id}" data-now="1">Remove it for good</button>` : `<button class="b" data-tone="text" data-do="flow-sure">Remove</button>`) : ''}</div></footer></aside></div>`
}
export const flowsView = () => (F.d ? editor(F.d) : list())

const of = (d: DOMStringMap) => S.data!.flows.find((f) => f.id === d.id)
export const FLOW_DO = (go: (room: string) => void, talk: (t: string) => void): Record<string, (d: DOMStringMap) => void> => ({
  'flow-new': () => edit(), 'flow-close': () => { F.d = null; S.error = '' }, 'flow-try': (d) => talk(d.t!),
  'flow-edit': (d) => { const f = of(d); if (f) edit(f) },
  'flow-on': (d) => { const f = of(d)!, on = f.state !== 'on'; void call('flow-on', { id: f.id, on }).then((r) => { if (r !== undefined && on) say(f.when.every === 'no' ? 'Kept under Workflows.' : 'It is on.') }) },
  'flow-run': (d) => void call<{ job: string }>('flow-run', { id: d.id }).then((r) => { if (r) go(r.job) }),
  'flow-sure': () => { F.sure = '1' },
  'flow-remove': (d) => void call('flow-remove', { id: d.id }).then((r) => { if (r !== undefined) { F.d = null; F.sure = ''; redraw() } }),
  'flow-save': async (d) => { const { steps: s, done, ...x } = F.d!, r = await call<{ id: string }>('flow', { ...x, steps: s, done: done.split('\n').filter((l) => l.trim()), on: !!d.on }); if (r) { F.d = null; say(d.on ? 'Saved. It is on.' : 'Saved.') } redraw() },
  'flow-from': (d) => { S.busy = `flow-${d.id}`; redraw(); void call<{ id: string }>('flow-draft', { job: d.id }).then((r) => { S.busy = ''; const f = r && S.data!.flows.find((y) => y.id === r.id); if (f) edit(f); redraw() }) },
  'step-add': () => { F.d!.steps.push(row()) }, 'step-del': (d) => { F.d!.steps.splice(+d.i!, 1) }, 'step-ask': (d) => { const s = F.d!.steps[+d.i!]!; s.ask = s.ask ? undefined : true },
  'step-up': (d) => { const l = F.d!.steps, i = +d.i!; [l[i - 1], l[i]] = [l[i]!, l[i - 1]!] },
  'f-day': (d) => { const w = F.d!.when, v = +d.v!, l = w.days || []; w.days = l.includes(v) ? l.filter((x) => x !== v) : [...l, v].sort() },
})
export const FLOW_IN: Record<string, (v: string, el: HTMLInputElement) => void> = {
  'f-name': (v) => { F.d!.name = v }, 'f-goal': (v) => { F.d!.goal = v }, 'f-done': (v) => { F.d!.done = v }, 'f-bot': (v) => { F.d!.bot = v },
  step: (v, el) => { F.d!.steps[+el.dataset.i!]!.text = v }, 'step-who': (v, el) => { F.d!.steps[+el.dataset.i!]!.bot = v || undefined },
  'f-every': (v) => { F.d!.when = { ...F.d!.when, every: v as When['every'], at: F.d!.when.at || '09:00', days: F.d!.when.days?.length ? F.d!.when.days : [1, 2, 3, 4, 5] } },
  'f-at': (v) => { F.d!.when.at = v }, 'f-date': (v) => { F.d!.when.date = +v }, 'f-hours': (v) => { F.d!.when.hours = +v }, 'f-on': (v) => { F.d!.when.on = v },
}
/** the run a job belongs to */
export const flowOf = (id: string) => { const f = job(id)?.flow; return S.data!.flows.find((x) => x.id === f) }
