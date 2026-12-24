import { deedKind, type DeedKind, fold, quiet } from '../shared/spans'
import type { Deed } from '../shared/types'
import { dayName } from './archive'
import { verdict } from './chat'
import { bot, clock, esc, ic, today, when } from './dom'
import { graphView } from './graph'
import { faceOf, nameOfGoon, povs } from './people'
import { botBy, job, jobMood, open, plans, S } from './state'

const VERB: [RegExp, string][] = [[/^Ran /, 'run '], [/^Changed /, 'change '], [/^Deleted /, 'delete '], [/^Moved /, 'move '], [/^Read /, 'read '], [/^Measured /, 'measure '], [/^Searched /, 'search '], [/^Opened /, 'open '], [/^Looked in /, 'look in '], [/^Used /, 'use ']]
/** what did not happen is never told as if it had */
const says = (d: Deed) => { const v = ['waiting', 'refused'].includes(d.verdict) && VERB.find(([r]) => r.test(d.what)); return v ? `${d.verdict === 'waiting' ? 'Wants' : 'Wanted'} to ${d.what.replace(v[0], v[1])}` : d.what.replace(/^Put back: (.)/, (_, c: string) => `Took back: ${c}`) }
const byYou = (d: Deed) => d.what.startsWith('Put back: ')
const mine = (d: Deed) => d.by.startsWith('You')
const can = (d: Deed) => !!d.backup && !d.undone
const SIGN: Record<DeedKind, string> = { read: 'read', look: 'search', web: 'web', app: 'app-look', write: 'change', delete: 'delete', run: 'terminal', measure: 'measure', undo: 'undo', ask: 'ask', other: 'bolt' }
const FILTER: Record<string, [string, (d: Deed) => boolean]> = { all: ['Everything', () => true], changed: ['Changes', (d) => d.verdict !== 'refused' && !!d.backup], you: ['You decided', mine], refused: ['Refused', (d) => d.verdict === 'refused'], undo: ['Can be put back', can] }
/** the state of a step, in words and with a sign; an ordinary step has none */
function state(d: Deed): [tone: string, sign: string, text: string] | undefined {
  return d.undone ? ['back', 'undo', 'Put back'] : d.verdict === 'refused' ? ['no', 'refused', mine(d) ? 'You said no' : 'Refused'] : d.verdict === 'waiting' ? ['call', 'hand', 'Waiting for you'] : d.verdict === 'yes' && !byYou(d) ? ['yes', 'check', 'You allowed it'] : undefined
}
const COUNTS: Partial<Record<DeedKind, [string, string]>> = { read: ['read one file', 'read # files'], look: ['searched once', 'searched # times'], web: ['opened one page', 'opened # pages'], app: ['looked in an app', 'looked in apps # times'], run: ['ran a command that only reads', 'ran # commands that only read'], measure: ['measured a folder', 'measured # folders'] }
/** "Read 6 files, opened 2 pages" */
function together(l: Deed[]): string {
  const t = [...Map.groupBy(l, (d) => deedKind(d.what))].map(([k, x]) => { const c = COUNTS[k] || ['took one step', 'took # steps']; return x.length === 1 ? c[0] : c[1].replace('#', String(x.length)) }).join(', ')
  return t[0]!.toUpperCase() + t.slice(1)
}
/** the first half of the sentence is the same everywhere, so what differs stands out */
const sentence = (d: Deed) => { const s = says(d), m = /^((?:Wants to|Wanted to|Tried to) \w+|Took back: \w+|Searched the web for|Looked in|Asked you:|\w+) (.+)$/s.exec(s); return m ? `<span class="m">${esc(m[1])}</span> ${esc(m[2])}` : esc(s) }
function line(d: Deed, now?: Deed, sub = false): string {
  const s = state(d)
  return `<li data-key="d-${d.id}"><button class="dr${d === now ? ' on' : ''}${sub ? ' sub0' : ''}" data-do="deed" data-id="${d.id}"${d === now ? ' aria-current="true"' : ''}><span class="di"${s ? ` data-t="${s[0]}"` : ''}>${ic(SIGN[deedKind(d.what)], 17)}</span><span class="dw">${sentence(d)}</span>${s ? `<span class="ds" data-t="${s[0]}">${ic(s[1], 14)}${s[2]}</span>` : ''}${can(d) && !s ? `<span class="ds" title="A copy from before is kept">${ic('undo', 14)}</span>` : ''}<time class="n m">${clock(d.at)}</time></button></li>`
}
export function recordView(): string {
  const graph = S.log === 'graph', head = `<header class="ph"><div><h1>Activity</h1><p class="m">${graph ? 'Who was busy when, and whose hands each job went through.' : 'Every step is written down before it happens, and most changes can be put back.'}</p></div><div class="seg" role="group" aria-label="Show"><button data-do="log" data-v="graph" aria-pressed="${graph}">${ic('graph', 16)}Timeline</button><button data-do="log" data-v="steps" aria-pressed="${!graph}">${ic('scroll-text', 16)}Steps</button></div></header>`
  if (graph) return `<div class="page act">${head}${graphView()}</div>`
  const q = S.seek.trim().toLowerCase(), only = S.only ? job(S.only) : undefined, w = S.pov
  // a question that was answered has its own later row
  const every = [...S.data!.deeds].reverse().filter((d) => (d.verdict !== 'waiting' || open(d.job).some((a) => Math.abs(a.at - d.at) < 5000)) && (!S.only || d.job === S.only) && (!q || `${d.what} ${d.detail} ${botBy(d.bot)?.name} ${job(d.job)?.title}`.toLowerCase().includes(q)))
  const n = new Map([...Map.groupBy(every, (d) => d.bot)].map(([k, x]) => [k, String(x.length)])), yours = every.filter(mine).length
  if (yours) n.set('you', String(yours))
  const all = every.filter((d) => !w || (w === 'you' ? mine(d) : d.bot === w)), l = all.filter(FILTER[S.deeds]![1]), cards = [...Map.groupBy(l, (d) => d.job)], some = cards.slice(0, Math.ceil(S.more / 10))
  const sifted = !!q || S.deeds !== 'all' || !!S.only, now = l.find((d) => d.id === S.deed)
  const card = ([id, x]: [string, Deed[]], i: number) => {
    const j = job(id), key = `j:${id}`, on = S.folds.has(key) ? !!S.folds.get(key) : sifted || i === 0, crew = [...new Set(x.map((d) => d.bot))], rows = sifted && S.deeds !== 'all' ? x : fold(x), changed = x.filter((d) => d.backup && d.verdict !== 'refused').length, said = x.filter(mine).length, no = x.filter((d) => d.verdict === 'refused').length
    const about = [`${x.length} ${x.length === 1 ? 'step' : 'steps'}`, changed ? `${changed} ${changed === 1 ? 'change' : 'changes'}` : '', said ? `you decided ${said === 1 ? 'once' : `${said} times`}` : '', no ? `${no} refused` : ''].filter(Boolean).join(', ')
    const several = crew.length > 1
    let last = ''
    const body = !on ? '' : `<ul class="drs">${rows.slice(0, 120).map((r) => {
      const d = Array.isArray(r) ? r[0]! : r, turn = several && d.bot !== last ? `<li class="turn" data-key="t-${d.id}">${bot(botBy(d.bot), 22)}<b>${esc(nameOfGoon(d.bot))}</b></li>` : ''
      last = d.bot
      if (!Array.isArray(r)) return turn + line(r, now)
      const k = `f:${r.at(-1)!.id}`, wide = S.wide.has(k) || r.includes(now!)
      return `${turn}<li data-key="${k}"><button class="dr" data-do="wide" data-id="${k}" aria-expanded="${wide}"><span class="di">${ic('eye', 17)}</span><span class="dw m">${together(r)}</span><span class="ds">${ic(wide ? 'chevron-down' : 'chevron-right', 14)}</span><time class="n m">${clock(d.at)}</time></button></li>${wide ? r.map((y) => line(y, now, true)).join('') : ''}`
    }).join('')}</ul>${rows.length > 120 ? `<p class="m none">${rows.length - 120} earlier steps are not shown. Search finds them.</p>` : ''}`
    return `<section class="p dc${on ? ' on' : ''}" data-key="g-${id}"><header><button class="dh" data-do="job-fold" data-id="${key}" data-v="${on ? '' : 1}" aria-expanded="${on}">${bot(botBy(j?.bot || crew[0]!), 38, j ? jobMood(j) : 'idle')}<span class="jt"><b>${esc(j?.title || 'A job you removed')}</b><span class="m">${today(x[0]!.at) ? '' : `${esc(dayName(x[0]!.at))}<i></i>`}${about}</span></span>${j ? `<span class="pill" data-s="${open(id).length ? 'asking' : j.state}">${esc(verdict(j))}</span>` : ''}${ic(on ? 'chevron-down' : 'chevron-right', 17)}</button></header>${body}</section>`
  }
  const back = now?.backup?.map((b) => b.path.split(/[\\/]/).pop()).join(', ')
  const side = (d: Deed) => { const s = state(d) || (quiet(d) ? (['', 'eye', 'Only looked'] as const) : (['', 'check', 'Allowed by itself'] as const)); return `<div class="sc"><div class="bn" data-t="${s[0]}">${ic(s[1], 20)}<div><b>${s[2]}</b><p>${esc(d.by)}</p></div></div><h2>${esc(says(d))}</h2><ul class="fx"><li>${byYou(d) ? faceOf('you', 24) : bot(botBy(d.bot), 24)}<span>${byYou(d) ? 'You' : esc(nameOfGoon(d.bot))}</span></li><li>${ic('clock', 18)}<span>${when(d.at)}</span></li>${d.plan ? `<li>${ic('ai', 18)}<span>${esc(plans().find((p) => p.id === d.plan)?.name || 'An AI you removed')}</span></li>` : ''}</ul>
<h3>Exactly</h3><pre class="q">${esc(d.detail)}</pre>${d.gave ? `<h3>What the app answered</h3><pre class="q">${esc(d.gave.slice(0, 2000))}</pre>` : ''}${d.undone ? `<div class="bn">${ic('undo', 20)}<div><b>Put back</b><p>${when(d.undone)}</p></div></div>` : ''}</div>${S.error ? `<p class="er" role="alert">${esc(S.error)}</p>` : ''}<footer class="rw">${can(d) ? `<button class="b" data-tone="main" data-do="undo" data-id="${d.id}" title="A copy of ${esc(back)} from before this step is kept">${ic('undo', 16)}Put it back</button>` : ''}${job(d.job) ? `<button class="b" data-tone="quiet" data-do="room" data-id="${d.job}">Open the job</button>` : ''}</footer>` }
  const sum = () => `<div class="sc"><h2>${w ? esc(nameOfGoon(w)) : only ? esc(only.title) : 'All steps'}</h2><dl class="gu">${[[all.length, 'Steps'], [all.filter(FILTER.changed![1]).length, 'Changes'], [all.filter(mine).length, 'You decided'], [all.filter(FILTER.refused![1]).length, 'Refused']].map(([v, t]) => `<div><dt>${t}</dt><dd>${v}</dd></div>`).join('')}</dl><p class="m">Choose a step to see exactly what happened, why it was allowed, and to put it back.</p></div>`
  return `<div class="page act">${head}${povs(n)}
<div class="flt"><div class="chs" role="group" aria-label="Which steps">${Object.entries(FILTER).map(([k, [t, f]]) => { const c = all.filter(f).length; return `<button data-do="deeds" data-v="${k}" aria-pressed="${S.deeds === k}"${c || S.deeds === k ? '' : ' disabled'}>${t}<span class="n">${c}</span></button>` }).join('')}</div><span class="gap"></span>${S.only ? `<button class="b" data-tone="quiet" data-do="steps" data-id="">Only ${esc((only?.title || 'one job').slice(0, 34))}${ic('x', 14)}</button>` : ''}<label class="se">${ic('search', 16)}<input data-in="seek" placeholder="Search steps" value="${esc(S.seek)}" aria-label="Search steps" autocomplete="off"></label></div>
<div class="rc gc"><div class="sc gm" id="rc">${some.map(card).join('') || `<p class="p none0 m">${sifted || w ? 'No step matches that.' : 'Nothing here yet. The first job fills this page.'}</p>`}${cards.length > some.length ? '<button class="b old" data-tone="quiet" data-do="more">Show older jobs</button>' : ''}</div>
<aside class="p">${now ? side(now) : sum()}</aside></div></div>`
}
