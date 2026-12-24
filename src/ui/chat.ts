import type { Ask, Bot, Chat, Deed, Job, Message, Plan, PlanId, Point, Project, Tool } from '../shared/types'
import { card, madeIn, shelf } from './files'
import { bot, clock, esc, face, ic, rich, span, when } from './dom'
import { flowCard, flowOf } from './flows'
import { LOGO, TILE } from './logos'
import { wordmark } from './mark'
import { count, dots } from './menu'
import { boss, botBy, chatBy, chats, ENDED, fresh, isHome, job, jobMood, known, left, mood, open, plans, projects, roomBot, roomOf, S, settings, team, ZONE, zone } from './state'

/** the mark of a company on its tile, or the first letter of its name. z is the size of the mark; the tile is a little larger */
export const badge = (id: string, name: string, z = 16) => { const o = 2 * Math.round(z * 0.64), [back, ink, fill] = TILE[id] || ['#fff', '#111', 0.72]; return LOGO[id] ? `<span class="lg" style="--o:${o}px;--p:${Math.round((o * (1 - fill)) / 2)}px;background:${back};color:${ink}">${LOGO[id]}</span>` : `<span class="lg lt" style="--o:${o}px">${esc((name || '?').trim()[0]?.toUpperCase())}</span>` }
export const badgeOf = (p?: Plan) => (p?.engine === 'key' ? (p.maker === 'openai' ? 'chatgpt' : p.maker || '') : p?.id || '')
export const logo = (p: PlanId, z = 16) => { const x = plans().find((y) => y.id === p); return badge(badgeOf(x), x?.name || '', z) }
/** how much is used, as a ring round the mark: blue, yellow from 70 percent, red when it is used up */
/** the mark alone, as large as it can be, in the maker's own colour or the ink of the page */
const OWN: Record<string, string> = { claude: '#D97757', groq: '#F55036', openrouter: '#8283F7', deepseek: '#5C78FF', lmstudio: '#7C69F0' }
const bare = (p: Plan, z: number) => { const id = badgeOf(p); return LOGO[id] ? `<span class="lb" style="--o:${z}px;color:${OWN[id] || 'var(--color-ink)'}">${LOGO[id]}</span>` : badge(id, p.name, Math.round(z * 0.8)) }
export const ring = (p: Plan, z = 44) => { const r = z / 2 - 2, c = 2 * Math.PI * r; return `<span class="rg" style="--z:${z}px"><svg width="${z}" height="${z}" aria-hidden="true"><circle cx="${z / 2}" cy="${z / 2}" r="${r}"/>${known(p) ? `<circle class="on" data-z="${zone(1 - left(p))}" cx="${z / 2}" cy="${z / 2}" r="${r}" stroke-dasharray="${(Math.max(0.03, 1 - left(p)) * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${z / 2} ${z / 2})"/>` : ''}</svg>${bare(p, 2 * Math.round(z * 0.25))}</span>` }
const name = (p?: PlanId) => plans().find((x) => x.id === p)?.name || ''
/** short: a time today, a date before that */
const stamp = (t: number) => { const w = when(t); return w.includes(' ') ? w.split(' ').slice(0, 2).join(' ') : w }
const tag = (t: string) => `<i class="tg0">${esc(t)}</i>`
const STATE: Record<Job['state'], string> = { waiting: 'Waiting its turn', planning: 'Planning', working: 'Working', asking: 'Needs you', checking: 'Being checked', resting: 'Resting', paused: 'Paused', done: 'Done', notdone: 'Not done', stopped: 'Stopped' }
/** how it ended, in words that say exactly how much is certain */
export function verdict(j: Job): string {
  if (open(j.id).length) return 'Needs you'
  if (j.part && j.state === 'done') return 'Handed in'
  const ok = j.points.filter((p) => p.ok).length
  return j.state === 'notdone' && ok ? `${ok} of ${j.points.length} proven` : STATE[j.state]
}

function row(key: string, pic: string, title: string, time: string, line: string, red = false, small = false) {
  const on = S.room === key, dot = fresh(key)
  return `<button class="ro${on ? ' on' : ''}${small ? ' sm' : ''}" data-key="r-${key}" data-do="room" data-id="${key}"${on ? ' aria-current="true"' : ''}>${pic}<span class="tx"><span class="l1"><b>${esc(title)}</b>${dot ? '<i class="un" role="img" aria-label="New"></i>' : ''}${time ? `<time class="n">${time}</time>` : ''}</span><span class="l2${red ? ' cl' : ''}">${line}</span></span></button>`
}
/** what a bot is doing, in a few words */
export function doing(b: Bot): [string, boolean] {
  if (open().some((a) => (b.looks.boss ? false : a.bot === b.id))) return ['Needs you', true]
  if (S.thinking.has(roomOf(b))) return ['Thinking', false]
  const j = S.data!.jobs.find((x) => (x.bot === b.id && ['working', 'asking'].includes(x.state)) || (x.checker === b.id && x.state === 'checking'))
  return j ? [`${j.state === 'checking' && j.checker === b.id ? 'Checking' : 'On'} ${j.title}`, false] : [b.looks.boss ? 'At your service' : b.temp ? `${b.role}, for one job` : b.role, false]
}
/** one chat in the list */
function chatRow(c: Chat): string {
  const on = S.view === 'chat' && S.room === c.id, busy = S.thinking.has(c.id) || S.data!.jobs.some((j) => j.home === c.id && ['working', 'checking', 'planning'].includes(j.state)), need = S.data!.jobs.some((j) => j.home === c.id && open(j.id).length)
  return `<div class="cr${on ? ' on' : ''}" data-key="r-${c.id}" data-menu="chat" data-id="${c.id}"><button data-do="room" data-id="${c.id}"${on ? ' aria-current="true"' : ''} title="${esc(c.title)}"><span>${esc(c.title)}</span>${need ? '<i class="un call" role="img" aria-label="Needs you"></i>' : busy ? '<span class="dt" role="img" aria-label="Working"><i></i><i></i><i></i></span>' : fresh(c.id) ? '<i class="un" role="img" aria-label="New"></i>' : ''}</button>${dots('chat', c.id, c.title)}</div>`
}
function list(): string {
  const jobs = S.data!.jobs.filter((j) => !j.part).reverse(), need = jobs.filter((j) => open(j.id).length), rest = jobs.filter((j) => !need.includes(j) && j.state === 'paused'), busy = jobs.filter((j) => !need.includes(j) && !rest.includes(j) && !ENDED.includes(j.state))
  const group = (title: string, l: Job[]) => (l.length ? `<h3>${title}</h3>${l.map((j) => { const b = botBy(j.bot), w = open(j.id).length > 0; return row(j.id, bot(b, 34, jobMood(j)), j.title, stamp(j.ended || j.at), `${esc(b?.name || '')}<i></i>${esc(verdict(j))}`, w) }).join('')}` : '')
  const all = chats().filter((c) => !c.archived), free = all.filter((c) => !projects().some((p) => p.id === c.project)), away = S.data!.jobs.filter((j) => !j.part && ENDED.includes(j.state)).length + count()
  const folder = (p: Project) => { const l = all.filter((c) => c.project === p.id), shut = S.shut.has(p.id); return `<div class="pj" data-key="pj-${p.id}"><div class="cr" data-menu="project" data-id="${p.id}"><button data-do="fold" data-id="${p.id}" aria-expanded="${!shut}" title="${esc(p.name)}">${ic('chevron-right', 13)}${ic('folder', 17)}<span>${esc(p.name)}</span>${shut && l.some((c) => fresh(c.id)) ? '<i class="un" role="img" aria-label="New"></i>' : ''}</button><button class="ib dts0" data-do="chat-new" data-id="${p.id}" aria-label="New chat in ${esc(p.name)}" title="New chat in ${esc(p.name)}">${ic('plus', 16)}</button>${dots('project', p.id, p.name)}</div>${shut ? '' : `<div class="pc">${l.map(chatRow).join('') || '<p class="m none">Nothing in it yet.</p>'}</div>`}</div>` }
  return `<nav class="tl" aria-label="Goons and chats"><div class="tn0"><button class="b" data-tone="main" data-do="chat-new" title="New chat (Ctrl N)">${ic('compose', 18)}New chat</button><button class="b" data-tone="quiet" data-do="find" aria-label="Find or do anything" title="Find or do anything (Ctrl K)">${ic('search', 18)}</button></div>
<div class="sc">${group('Needs you', need)}${group('Working', busy)}${group('Paused', rest)}<div class="gh"><h3>Team</h3><button class="ib" data-do="new-bot" aria-label="Make a new goon" title="Make a new goon">${ic('plus', 16)}</button></div>${team().map((b) => { const [t, red] = doing(b); return row(roomOf(b), bot(b, 34, mood(b)), b.name, '', esc(t), red, true) }).join('')}
<div class="gh"><h3>Projects</h3><button class="ib" data-do="project-new" aria-label="New project" title="New project">${ic('plus', 16)}</button></div>${projects().map(folder).join('') || '<p class="m none">Put chats that belong together in one place.</p>'}
<div class="gh"><h3>Chats</h3><button class="ib" data-do="chat-new" aria-label="New chat" title="New chat">${ic('plus', 16)}</button></div>${free.slice(0, S.chats).map(chatRow).join('') || '<p class="m none">A new chat starts fresh. It has its own talk, jobs and files.</p>'}${free.length > S.chats ? '<button class="b old" data-tone="text" data-do="chats-more">Show more</button>' : ''}</div>
<button class="arb" data-do="view" data-v="archive">${ic('archive', 18)}<span>Archive</span>${away ? `<span class="n m">${away}</span>` : ''}</button></nav>`
}

const tick = (ok?: boolean, wait = false) => `<svg width="22" height="22" viewBox="0 0 22 22" role="img" aria-label="${ok ? 'Proven' : ok === false && !wait ? 'Not proven' : 'Not checked yet'}">${ok ? '<circle cx="11" cy="11" r="9" style="fill:var(--color-ink)"/><path d="M7 11.400l2.800 2.800 5.400-6" fill="none" style="stroke:var(--color-surface)" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>' : ok === false && !wait ? '<rect x="3" y="3" width="16" height="16" rx="3.500" style="fill:none;stroke:var(--color-ink)" stroke-width="2.500"/>' : '<circle cx="11" cy="11" r="9" style="fill:none;stroke:var(--color-muted)" stroke-width="2"/>'}</svg>`
export const points = (l: Point[], live = false) => `<ul class="pf">${l.map((p) => `<li>${tick(p.ok, live)}<div><b>${esc(p.text)}</b>${p.proof ? `<p class="m">${esc(p.proof)}</p>` : ''}</div></li>`).join('')}</ul>`

export function askCard(a: Ask, inBoss = false): string {
  const [head, ...rest] = a.detail.split('\n\n'), more = rest.join('\n\n'), b = botBy(a.bot), no = S.no === a.id, own = job(a.job), j = own?.part ? job(own.part) || own : own
  const danger = !a.canUndo && /delete/i.test(a.title)
  const inner = `<div class="kd ask"><h4>${esc(a.title)}</h4>${a.words ? (a.detail ? `<div class="md0">${rich(a.detail)}</div>` : '') : a.hold ? `<p><b>${esc(head)}</b></p>${more ? `<div class="sofar"><h3>What is there so far</h3><div class="md0">${rich(more)}</div></div>` : ''}` : `<pre class="q">${esc(head)}</pre>${more ? `<details data-key="d-${a.id}"><summary>See what changes</summary><pre class="q">${esc(more)}</pre></details>` : ''}`}<p class="m">${esc(a.words ? '' : a.undo)}${j?.state === 'paused' ? ' The job is paused and carries on when you answer.' : ''}</p>
${a.words ? `<form data-form="words" data-id="${a.id}" class="rw"><input data-key="wo-${a.id}" name="reason" placeholder="Your answer" autocomplete="off" aria-label="${esc(a.title)}"><button class="b" data-tone="call">Answer</button><button type="button" class="b" data-tone="quiet" data-do="skip-ask" data-id="${a.id}">Decide yourself</button></form>` : no ? `<form data-form="no" data-id="${a.id}" class="rw"><input data-key="no-${a.id}" name="reason" placeholder="Why not? You can leave this empty" autocomplete="off" aria-label="Why not?"><button class="b" data-tone="main">Say no</button><button type="button" class="b" data-tone="text" data-do="no" data-id="">Back</button></form>` : `<div class="rw"><button class="b" data-tone="call" data-do="yes" data-id="${a.id}">${danger ? 'Delete it' : a.hold ? 'Yes, go on' : 'Yes, just this'}</button>${a.folder ? `<button class="b" data-tone="quiet" data-do="folder" data-id="${a.id}" title="${esc(a.folder)}">Allow changes in “${esc(a.folder.split(/[\\/]/).pop())}” for this job</button>` : ''}<button class="b" data-tone="quiet" data-do="no" data-id="${a.id}">${a.hold ? 'No, stop here' : 'No'}</button>${inBoss ? `<button class="b" data-tone="text" data-do="room" data-id="${j?.id || a.job}">See the job</button>` : ''}</div>`}</div>`
  return `<div class="bo" data-key="a-${a.id}">${bot(b, 40, 'asking')}<div><div class="wh"><b>${esc(b?.name)}</b><span class="m">${inBoss && j ? `for ${esc(j.title)}` : esc(b?.role)}</span><span class="n m">${when(a.at)}</span></div>${inner}</div></div>`
}
/** who does which part, each with its own face */
const crewOf = (j: Job) => `<ul class="tm">${j.team!.map((x) => job(x)).filter((k): k is Job => !!k).map((k) => `<li><button data-do="room" data-id="${k.id}">${bot(botBy(k.bot), 30, jobMood(k))}<span><b>${esc(k.title)}</b><span class="m">${esc(botBy(k.bot)?.name)}${k.now && k.state === 'working' ? `: ${esc(k.now)}` : ''}</span></span><span class="${open(k.id).length ? 'cl' : 'm'}">${esc(verdict(k))}</span></button></li>`).join('')}</ul>`
function jobCard(j: Job): string {
  if (ENDED.includes(j.state)) return `<button class="jl" data-do="room" data-id="${j.id}">${bot(botBy(j.bot), 26, jobMood(j))}<b>${esc(j.title)}</b><span class="m">${esc(verdict(j))}${j.ended ? `, took ${span(j.ended - j.at)}` : ''}</span>${ic('chevron-right', 16)}</button>`
  return `<div class="kd jc"><button class="jo" data-do="room" data-id="${j.id}"><span class="rw"><b>${esc(j.title)}</b><span class="pill" data-s="${open(j.id).length ? 'asking' : j.state}">${esc(verdict(j))}</span></span>${j.team ? '' : points(j.points, true)}</button>${j.team ? crewOf(j) : ''}<div class="rw jf"><span class="m">${esc(j.now || '')}</span><span class="m n">${span(Date.now() - j.at)}</span>${j.state === 'paused' ? `<button class="b" data-tone="quiet" data-do="carry" data-id="${j.id}">Carry on</button>` : `<button class="b" data-tone="quiet" data-do="stop" data-id="${j.id}">Stop</button>`}</div></div>`
}
const yours = (j: Job) => new Set(S.data!.messages.filter((m) => m.room === j.id && m.files).flatMap((m) => m.files!.map((f) => f.name)))
/** the answer first, then how much of it is certain */
function result(m: Message, j: Job, inBoss: boolean): string {
  const done = m.answer === undefined && !(j.state === 'notdone' && j.why === m.text), last = S.data!.messages.findLast((x) => x.room === m.room && x.kind === 'result' && x.job === j.id) === m
  const text = done ? m.text : m.answer, c = botBy(j.checker), bad = j.points.filter((p) => !p.ok), ok = j.points.length - bad.length, files = last ? madeIn(j.id) : []
  if (m.job !== S.room && j.part) return `<details class="pt" data-key="pt-${m.id}"><summary>${tick(j.state === 'done')}<b>${esc(j.title)}</b><span class="m">${esc(verdict(j))}</span></summary><div class="md0">${rich(m.text)}</div><button class="ln1 m" data-do="room" data-id="${j.id}">See how</button></details>`
  const seal = j.part && done ? `${tick(true)}<b>Handed in.</b><span class="m">It goes to ${esc(botBy(job(j.part)?.bot)?.name)}, and the whole job is checked at the end.</span>` : done ? `${tick(true)}<b>Done.</b><span class="m">${esc(c?.name || 'Somebody else')} checked ${j.points.length === 1 ? 'it' : `all ${last ? `${j.points.length} ` : ''}points`}.</span>` : `${tick(false)}<b>${last && ok ? `${ok} of ${j.points.length} points proven.` : text ? 'Not proven.' : 'Not done.'}</b><span class="m">${esc(m.text)}</span>`
  return `<div class="kd rs0">${inBoss ? `<h4>${esc(j.title)}</h4>` : ''}${text ? `<div class="md0">${rich(text)}</div>` : ''}<div class="seal">${seal}</div>${files.length ? `<div class="fgr res">${files.slice(0, 6).map((f) => card(f)).join('')}</div>${files.length > 6 ? `<button class="ln1 m" data-do="room" data-id="${j.id}">${files.length - 6} more ${files.length === 7 ? 'file' : 'files'}</button>` : ''}` : ''}<div class="rw">${inBoss ? `<button class="b" data-tone="quiet" data-do="room" data-id="${j.id}">${done ? 'See the proof' : 'See what is missing'}</button>` : ''}${text ? `<button class="b" data-tone="${inBoss ? 'text' : 'quiet'}" data-do="copy" data-id="${m.id}">${S.copied === m.id ? 'Copied' : 'Copy the answer'}</button>` : ''}</div></div>`
}
/** a goon that just came or went, inside a talk */
function goonCard(id: string): string {
  const b = botBy(id)
  if (!b) return '<p class="m">This goon was deleted.</p>'
  return `<div class="kd gc0">${bot(b, 72, b.left ? 'asleep' : 'idle')}<div><h4>${esc(b.name)}</h4><p class="m">${esc(b.left ? 'Retired. Comes back when you need it.' : b.job)}</p><div class="rw">${b.left ? `<button class="b" data-tone="main" data-do="keep" data-id="${b.id}">Bring it back</button>` : `<button class="b" data-tone="main" data-do="call" data-id="${b.id}">Give it a job</button><button class="b" data-tone="quiet" data-do="edit-bot" data-id="${b.id}">Change it</button>`}</div></div></div>`
}
const given = (m: Message) => (m.files ? `<span class="gv">${m.files.map((f) => `<i>${ic('file', 14)}${esc(f.name)}</i>`).join('')}</span>` : '')
function bubble(m: Message, prev?: Message): string {
  if (m.from === 'you') return `<div class="me" data-key="m-${m.id}">${esc(m.text)}${given(m)}</div>`
  if (m.kind === 'moved') return `<div class="ev" data-key="m-${m.id}">${m.plans ? `${logo(m.plans[0])}${ic('chevron-right', 14)}${logo(m.plans[1])}` : ''}<span>${clock(m.at)}. ${esc(m.text)}</span></div>`
  if (m.kind === 'note') return `<div class="ev" data-key="m-${m.id}"><span>${clock(m.at)}. ${esc(m.text)}</span></div>`
  const j = m.job ? job(m.job) : undefined, res = m.kind === 'result' && !!j
  const b = res && (!isHome(m.room) || m.job !== m.room) && !isHome(m.room) ? botBy(j!.bot) : botBy(m.from)
  const body = m.kind === 'goon' ? `<div class="md0">${rich(m.text)}</div>${goonCard(m.bot!)}` : m.kind === 'flow' ? `<div class="md0">${rich(m.text)}</div>${flowCard(m.flow!)}` : res ? result(m, j!, isHome(m.room)) : `<div class="md0">${rich(m.text)}</div>${m.kind === 'job' && j ? jobCard(j) : ''}`
  const follow = prev && prev.from === m.from && prev.kind === 'text' && m.kind === 'text' && m.at - prev.at < 10 * 60000
  return follow ? `<div class="bo fo" data-key="m-${m.id}"><span></span><div>${body}</div></div>` : `<div class="bo" data-key="m-${m.id}">${bot(b, 40, res ? (j!.state === 'done' ? 'done' : 'idle') : 'idle')}<div><div class="wh"><b>${esc(b?.name || 'A goon that left')}</b><span class="n m">${when(m.at)}</span></div>${body}</div></div>`
}
/** a finished stretch of work is folded away: the answer is what counts */
function stream(l: Message[], inBoss: boolean): string {
  if (inBoss) return l.map((m, i) => bubble(m, l[i - 1])).join('')
  let out = '', run: Message[] = []
  const flush = () => { out += run.map((m, i) => bubble(m, run[i - 1])).join(''); run = [] }
  for (const m of l) {
    if (m.from === 'you') { flush(); out += bubble(m); continue }
    if (m.kind !== 'result' || m.job !== m.room) { run.push(m); continue }
    const j = job(m.job || ''), back = run.filter((x) => x.kind === 'text' && x.from === j?.checker && x.from !== j?.bot).length
    if (run.length) out += `<details class="how" data-key="how-${m.id}"><summary>How it got there${back ? `. Sent back ${back === 1 ? 'once' : `${back} times`}` : ''}</summary><div>${run.map((x, i) => bubble(x, run[i - 1])).join('')}</div></details>`
    run = []; out += bubble(m)
  }
  flush()
  return out
}
const icon = (d: Deed) => (/^(Read|Tried to read)/.test(d.what) ? 'file' : /web|^Opened|^Searched|^Measured/.test(d.what) ? 'search' : 'chevron-right')
function busyLine(who: string, text: string, j?: Job): string {
  const steps = j ? S.data!.deeds.filter((d) => d.job === j.id && d.verdict !== 'waiting').slice(-3) : []
  return `<div class="bo" data-key="busy">${bot(botBy(who), 40, 'working')}<div><div class="wh"><b>${esc(botBy(who)?.name)}</b></div><p class="m">${esc(text)}<span class="dt"><i></i><i></i><i></i></span></p>${steps.length ? `<ul class="stp">${steps.map((d) => `<li data-key="st-${d.id}">${ic(icon(d), 14)}<span>${esc(d.what)}</span></li>`).join('')}</ul>` : ''}</div></div>`
}

function model(now: Plan | undefined, live: boolean): string {
  if (!now) return `<button class="md" data-do="settings" data-v="ai">Add an AI provider</button>`
  return `<button class="md" data-do="settings" data-v="ai" title="${live ? 'This job uses' : 'The next job uses'} ${esc(now.name)}, ${esc(now.model)}. Change it in Settings.">${logo(now.id)}<span>${esc(now.name)}</span>${known(now) ? `<span class="us" data-z="${zone(1 - left(now))}" title="${ZONE[zone(1 - left(now))]}"><i></i>${left(now) <= 0.005 ? 'Used up' : `${Math.round((1 - left(now)) * 100)}% used`}</span>` : ''}</button>`
}
function room(): string {
  const who = roomBot(), j = who ? undefined : job(S.room), ch = chatBy(S.room), talk = S.room.startsWith('chat:'), pj = projects().find((p) => p.id === (ch ? ch.project : talk ? S.into : '')), every = S.data!.messages.filter((m) => m.room === S.room), msgs = every.slice(-S.earlier)
  const b = who || botBy(j?.bot), c = j?.checker ? botBy(j.checker) : undefined, asks = j ? open(j.id) : talk ? S.data!.jobs.filter((x) => x.home === S.room && !x.part).flatMap((x) => open(x.id)) : who!.looks.boss ? open() : open().filter((a) => a.bot === who!.id)
  const ready = plans().filter((p) => p.on && p.signedIn), going = !!j && !ENDED.includes(j.state), now = plans().find((p) => p.id === (going && j!.plan ? j!.plan : ready[0]?.id))
  const live = j ? ['working', 'checking'].includes(j.state) && !asks.length : false
  const hint = who ? (who.looks.boss ? 'Tell the Concierge what you need' : `Give ${who.name} a job, or just ask`) : !going ? 'Ask for a change, or something more' : `Tell ${b?.name || 'the goon'} something about this job`
  const said = msgs.at(-1)?.text.split('\n')[0]?.slice(0, 120)
  const body = (every.length > msgs.length ? '<button class="b old" data-tone="text" data-do="earlier">Show earlier messages</button>' : '') + stream(msgs, !!who) + asks.map((a) => askCard(a, !!who)).join('') + (S.thinking.has(S.room) ? busyLine(who?.id || boss().id, who && !who.looks.boss ? 'Thinking about it' : 'Working out how to do it') : live && j ? busyLine(j.state === 'checking' ? j.checker! : j.bot, j.state === 'checking' ? 'Checking every point' : j.now && j.now !== said ? j.now : 'Working on it', j) : '')
  const main = j?.part ? job(j.part) : undefined, fl = j ? flowOf(j.id) : undefined
  const sub = talk ? `With the Concierge${pj ? `, in ${pj.name}` : ''}${ch?.archived ? ', in the archive' : ''}` : who ? doing(who)[0] : `${b?.name || 'A goon that left'}${c ? `, checked by ${c.name}` : ''}`
  return `<section class="p ch" data-drop><header class="chh"><button class="fs" ${b ? `data-do="room" data-id="${roomOf(b)}" title="Talk to ${esc(b.name)}"` : 'disabled'}>${bot(b, 38, j ? jobMood(j) : mood(b!))}</button>${main ? `<button class="ib" data-do="room" data-id="${main.id}" aria-label="Back to ${esc(main.title)}" title="Back to ${esc(main.title)}">${ic('back', 18)}</button>` : ''}<div class="ti"><h2>${esc(j ? j.title : talk ? ch?.title || 'New chat' : who!.name)}</h2><p class="m">${esc(sub)}${main ? `, for ${esc(main.title)}` : fl ? `, in a workflow` : ''}</p></div>${j ? `<span class="pill" data-s="${asks.length ? 'asking' : j.state}">${esc(verdict(j))}</span>` : ''}${model(now, going)}<button class="ib" data-do="side" aria-pressed="${S.side}" aria-label="${S.side ? 'Hide' : 'Show'} the side" title="${S.side ? 'Hide' : 'Show'} the side">${ic('panel', 20)}</button>${j ? dots('job', j.id, j.title) : ch ? dots('chat', ch.id, ch.title) : talk ? '' : dots('home', S.room, who!.name)}</header>
<div class="ms" id="ms" data-key="ms-${S.room}">${body || hello(who || b!)}</div>
${S.error && !S.dialog ? `<p class="er" role="alert">${esc(S.error)}</p>` : ''}
<form class="co" data-form="say">${S.give.length || S.giving ? `<div class="gv">${S.give.map((f) => `<i>${ic('file', 14)}${esc(f.name)}<button type="button" data-do="ungive" data-id="${esc(f.path)}" aria-label="Leave out ${esc(f.name)}">${ic('x', 12)}</button></i>`).join('')}${S.giving ? '<i>Adding…</i>' : ''}</div>` : ''}<button type="button" class="at" data-do="attach" aria-label="Add files" title="Add files. You can also drop or paste them.">${ic('plus', 20)}</button><textarea data-key="say-${S.room}" data-in="say" rows="1" placeholder="${esc(hint)}" aria-label="${esc(hint)}">${esc(S.drafts.get(S.room) || '')}</textarea><button class="go" aria-label="Send" title="Send (Enter)">${ic('arrow-up', 20)}</button></form></section>`
}
/** the start of a talk: who this is, and things to try */
function hello(b: Bot): string {
  const l = b.looks.boss ? IDEAS : []
  return `<div class="hey">${bot(b, 116, 'idle')}<h1>${b.looks.boss ? 'What should be off your plate?' : `Hi, I’m ${esc(b.name)}.`}</h1><p class="m">${esc(b.looks.boss ? 'Say it the way you would to a colleague. The Concierge does it himself or brings in goons for it, and somebody else checks the result.' : b.job)}</p>${ideas(l)}</div>`
}
const ideas = (l: Idea[]) => (l.length ? `<div class="id">${l.map(([who, title, t]) => `<button type="button" data-do="idea" data-t="${esc(t)}"><span class="ico">${ic(who, 22)}</span><span><b>${esc(title)}</b><span class="m">${esc(t)}</span></span></button>`).join('')}</div>` : '')
export const size = (n: number) => (n < 1000 ? `${n} B` : n < 1e6 ? `${Math.round(n / 1000)} kB` : `${(n / 1e6).toFixed(1)} MB`)
function side(): string {
  const j = isHome(S.room) ? undefined : job(S.room)
  const who = roomBot()
  if (who && !who.looks.boss) return profile(who)
  if (!j) return `<aside class="sd">${setup()}${shelf(S.room)}</aside>`
  const files = S.files.get(j.id) || [], live = !ENDED.includes(j.state), steps = S.data!.deeds.filter((d) => (d.job === j.id || j.team?.includes(d.job)) && d.verdict !== 'waiting').length, c = esc(botBy(j.checker)?.name || 'Somebody else')
  const act = ['paused', 'stopped', 'notdone', 'resting'].includes(j.state) ? `<button class="b" data-tone="main" data-do="carry" data-id="${j.id}">${j.state === 'notdone' ? 'Try again' : 'Carry on'}</button>` : ''
  const line = j.part ? 'This is one part. The whole job is checked at the end.' : j.state === 'done' ? `${c} checked every point.` : j.state === 'notdone' ? `${c} could not confirm every point.` : j.state === 'stopped' ? 'You stopped this job.' : j.state === 'checking' ? `${c} is checking each point.` : j.resumeAt ? `Carries on at ${clock(j.resumeAt)}.` : 'Somebody else checks this at the end.'
  return `<aside class="sd"><div class="sc"><h2>What done means</h2><p class="m sub">${line}</p>${points(j.points, live && !j.rounds)}${j.team ? `<h2>Who does what</h2>${crewOf(j)}` : ''}
<h2>Files</h2>${files.length ? `<div class="fgr">${files.slice(0, 24).map((f) => card({ job: j.id, ...f }, yours(j).has(f.path) ? 'from you' : undefined)).join('')}</div>` : `<p class="m sub">${live ? 'Nothing made yet.' : 'This job made no files.'}</p>`}</div>
<footer><p class="m"><button class="ln1" data-do="steps" data-id="${j.id}">${steps} ${steps === 1 ? 'step' : 'steps'}</button> in ${span((j.ended || Date.now()) - j.at)}${j.plan ? `, on ${esc(name(j.plan))}` : ''}</p><div class="rw">${act}${live && j.state !== 'paused' ? `<button class="b" data-tone="quiet" data-do="stop" data-id="${j.id}">Stop</button>` : ''}<button class="b" data-tone="quiet" data-do="folder-open" data-id="${j.id}">Open the folder</button></div>${j.state === 'done' && !j.part && !j.flow ? `<button class="b" data-tone="quiet" data-do="flow-from" data-id="${j.id}"${S.busy === `flow-${j.id}` ? ' disabled' : ''}>${ic('workflow', 18)}${S.busy === `flow-${j.id}` ? 'Writing it down…' : 'Make it a workflow'}</button>` : ''}</footer></aside>`
}
export const USES: Record<Tool, string> = { read: 'Reads files', write: 'Makes files', run: 'Runs commands', web: 'Uses the web' }
/** beside a bot's own room: who it is and what it did */
function profile(b: Bot): string {
  const mine = S.data!.jobs.filter((j) => j.bot === b.id), ok = mine.filter((j) => j.state === 'done').length, apps = S.data!.connections.filter((c) => c.state === 'ready' && (!c.bots || c.bots.includes(b.id)))
  const used = S.data!.usage.filter((u) => u.bot === b.id).reduce((n, u) => n + u.input + u.output, 0)
  const flows = S.data!.flows.filter((f) => f.bot === b.id || f.steps.some((s) => s.bot === b.id)), told = S.data!.lessons.filter((l) => l.bot === b.id)
  return `<aside class="sd"><div class="sc"><div class="pr0">${bot(b, 96, mood(b))}<h2>${esc(b.name)}</h2>${tag(b.role)}<p class="m">“${esc(b.line)}”</p></div>
<dl class="st0"><div><dt>Jobs</dt><dd>${mine.length}</dd></div><div><dt>Proven</dt><dd>${ok}</dd></div><div><dt>Tokens</dt><dd>${short(used)}</dd></div></dl>
<h3>What it does</h3><p>${esc(b.job)}</p>
<h3>What it may use</h3><div class="cp0">${b.tools.map((t) => `<span>${ic({ read: 'eye', write: 'file', run: 'terminal', web: 'globe' }[t], 16)}${USES[t]}</span>`).join('')}${apps.map((c) => `<button data-do="app-open" data-id="${c.id}">${badge(c.slug.replace(/-\d+$/, ''), c.name, 14)}${esc(c.name)}</button>`).join('')}<button data-do="view" data-v="apps">${ic('plus', 14)}Connect an app</button></div>
${flows.length ? `<h3>Its workflows</h3><div class="lj">${flows.map((f) => `<button data-do="flow-edit" data-id="${f.id}"><b>${esc(f.name)}</b><span class="m">${f.state === 'on' ? 'On' : f.state === 'draft' ? 'Draft' : 'Paused'}</span></button>`).join('')}</div>` : ''}${told.length ? `<h3>What you told ${esc(b.name)}</h3><ul class="ls">${told.map((l) => `<li>${esc(l.text)}</li>`).join('')}</ul>` : ''}
${mine.length ? `<h3>Its last jobs</h3><div class="lj">${mine.slice(-6).reverse().map((j) => `<button data-do="room" data-id="${j.id}"><b>${esc(j.title)}</b><span class="m">${esc(verdict(j))}</span></button>`).join('')}</div>` : ''}</div>
<footer>${b.temp || b.left ? `<p class="m">${b.left ? `${esc(b.name)} is retired. A new job brings it back.` : `Came for one job and retires when it is done.`}</p><button class="b" data-tone="main" data-do="keep" data-id="${b.id}">${b.left ? 'Bring it back' : `Keep ${esc(b.name)} on the team`}</button>` : ''}<button class="b" data-tone="quiet" data-do="edit-bot" data-id="${b.id}">Change ${esc(b.name)}</button></footer></aside>`
}
export const short = (n: number) => (n < 1000 ? String(n) : n < 1e6 ? `${(n / 1000).toFixed(n < 1e4 ? 1 : 0)}k` : `${(n / 1e6).toFixed(1)}M`)
/** the first steps, until they are done or put away */
function setup(): string {
  const s = settings()
  const l: [boolean, string, string, string][] = [
    [plans().some((p) => p.on && p.signedIn), 'Connect an AI', 'A plan you have, or a key', 'data-do="settings" data-v="ai"'],
    [S.data!.jobs.some((j) => j.state === 'done'), 'Finish a first job', 'Anything small will do', 'data-do="room" data-id="boss"'],
    [S.data!.connections.some((c) => c.state === 'ready'), 'Connect an app', 'Web search, Notion, mail and more', 'data-do="view" data-v="apps"'],
    [!!s.about?.trim(), 'Say who you are', 'So you need not repeat yourself', 'data-do="settings" data-v="general"'],
  ], n = l.filter((x) => x[0]).length
  // once everything is done, this place belongs to the files
  if (s.settled || n === l.length) return ''
  return `<section class="su"><div class="gh"><h2>Get set up</h2><span class="m n">${n} of ${l.length}</span><span class="gap"></span><button class="ib" data-do="settled" aria-label="Put away" title="Put away">${ic('x', 16)}</button></div><ul>${l.map(([ok, t, about, act]) => `<li><button ${act}${ok ? ' data-ok' : ''}>${tick(ok, true)}<span><b>${t}</b>${ok ? '' : `<span class="m">${about}</span>`}</span></button></li>`).join('')}</ul></section>`
}
export const chat = () => list() + room() + (S.side ? side() : '')

type Idea = [icon: string, title: string, text: string]
const IDEAS: Idea[] = [['search', 'Compare before you buy', 'Compare three desk lamps under ₹3,000 for me, with sources'], ['person', 'Send a few goons at once', 'Plan a weekend in Goa for two: one of you finds trains, one finds places to stay, one finds where to eat'], ['data', 'Find out what fills the disk', 'Look at how full my disk is and tell me what takes the space'], ['workflow', 'Set up something regular', 'Every weekday at 8, look up the weather in my city and the three biggest headlines, and write me a short note']]
const HOW: [object[], string, string][] = [
  [[{ kind: 'lead', color: 'cream', hat: 'fedora', wear: 'bowtie', face: 'Unhurried', seed: 1, tempo: 1.2, boss: true }], 'One to talk to', 'He does plain things himself.'],
  [[{ kind: 'lens', color: 'green', hat: 'none', face: 'Curious', seed: 2, tempo: 0.95 }], 'Goons when they are needed', 'Made for the job, several at once if it helps, and gone afterwards. Keep the ones you like.'],
  [[{ kind: 'nut', color: 'blue', hat: 'none', face: 'Stubborn', seed: 4, tempo: 1 }], 'Workflows for the regular things', 'Written down once, run on time, and stopped where you want to be asked.'],
]
export function first(): string {
  const found = plans(), ok = found.some((p) => p.signedIn && p.on)
  return `<div class="fi"><section><header>${wordmark(30)}</header><div class="fm"><h1>What should be off your plate first?</h1><form data-form="first"><textarea data-key="first" data-in="first" rows="3" placeholder="Say it the way you would to a colleague" aria-label="Your first job"></textarea>${ideas(IDEAS.slice(0, 2))}
<h2>What they think with</h2><p class="m">Plans you already pay for, used with your own sign-in. One click sets each of them up.</p><ul class="pl0">${found.length ? found.map((p) => `<li>${logo(p.id, 20)}<b>${esc(p.name)}</b>${p.signedIn ? '<span class="m">Ready</span>' : p.setup ? `<span class="m n">${p.setup.step === 'sign' ? 'Sign in on the page that opened' : p.setup.got && p.setup.of ? `Fetching, ${Math.round((p.setup.got / p.setup.of) * 100)}%` : 'Getting ready…'}</span><button type="button" class="b" data-tone="text" data-do="setup-stop" data-id="${p.id}">Cancel</button>` : `<span class="m">${esc(p.note || '')}</span><button type="button" class="b" data-tone="quiet" data-do="setup" data-id="${p.id}">${p.found ? 'Sign in' : 'Connect'}</button>`}</li>`).join('') : '<li class="m">Looking…</li>'}</ul>
<button type="button" class="b" data-tone="quiet" data-do="first-key">${ic('key', 18)}Other providers</button>${S.error ? `<p class="er" role="alert">${esc(S.error)}</p>` : ''}<div class="rw"><button class="b big" data-tone="main"${ok ? '' : ' disabled'}>Send the goons</button>${ok ? '<button type="button" class="b" data-tone="text" data-do="skip">Look around first</button>' : `<button type="button" class="b" data-tone="quiet" data-do="look">${S.looking ? 'Looking…' : 'Look again'}</button>`}</div></form></div></section>
<aside class="p hi">${face(boss().looks, 210, 'idle', boss().name)}<h2>${esc(boss().name)}</h2><p class="q0">“${esc(boss().line)}”</p><ul>${HOW.map(([l, h, m]) => `<li>${l.map((x) => face(x as Bot['looks'], 40, 'idle')).join('')}<div><b>${h}</b><p>${m}</p></div></li>`).join('')}</ul><p class="m">They ask before they run a program, delete something or change files outside their own folder. Close the window and they keep going. What a job needs is sent to the AI you use.</p></aside></div>`
}
const GET: Record<string, [what: string, size: string]> = { claude: ['Claude Code from Anthropic', '330 MB'], chatgpt: ['Codex from OpenAI', '210 MB'], gemini: ['Antigravity from Google', '330 MB'], opencode: ['OpenCode', '130 MB'] }
const mb = (n: number) => Math.round(n / 1e6)
/** what one click does for a plan that is not ready, and how far it is */
export function setUp(p: Plan): string {
  const g = GET[p.id], s = p.setup
  if (!g) return ''
  if (s) { const part = s.got && s.of ? Math.min(100, Math.round((s.got / s.of) * 100)) : 0; return `<div class="sup"><div><b>${s.step === 'get' ? `Fetching ${g[0]}` : s.step === 'unpack' ? 'Unpacking' : 'Sign in on the page that opened in your browser'}</b><span class="m n">${s.step === 'get' ? (s.got ? `${mb(s.got)}${s.of ? ` of ${mb(s.of)}` : ''} MB` : 'Asking for the newest one…') : s.step === 'sign' ? 'Come back here afterwards; nothing else to do.' : ''}</span></div>${s.step === 'get' && s.of ? `<div class="bar" role="progressbar" aria-valuenow="${part}" aria-valuemin="0" aria-valuemax="100" aria-label="Fetched"><i style="width:${part}%"></i></div>` : '<div class="bar run"><i></i></div>'}<button type="button" class="b" data-tone="text" data-do="setup-stop" data-id="${p.id}">Cancel</button></div>` }
  return `<div class="sup"><p class="m">${p.found ? 'Your browser opens for the sign-in. Then it is ready.' : p.id === 'opencode' ? `Fetches ${g[0]} (${g[1]}). Its free models need no account.` : `Fetches ${g[0]} (${g[1]}), then opens the sign-in in your browser.`}</p><button type="button" class="b" data-tone="${p.id === 'opencode' ? 'quiet' : 'main'}" data-do="setup" data-id="${p.id}">${p.found && p.id !== 'opencode' ? 'Sign in' : p.id === 'opencode' ? 'Add OpenCode' : `Connect ${esc(p.name)}`}</button></div>`
}
