import type { Job } from '../shared/types'
import { size, verdict } from './chat'
import { bot, clock, esc, ic, span, today } from './dom'
import { card, ending, KIND, kindOf, kindsIn, type Made, made, nameOf, thumb } from './files'
import { dots } from './menu'
import { pick } from './pick'
import { botBy, chatBy, chats, ENDED, job, jobMood, projects, S } from './state'

export const dayName = (t: number) => { const d = new Date(t), y = new Date(); y.setDate(y.getDate() - 1); return today(t) ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() === y.getFullYear() ? {} : { year: 'numeric' }) }) }
export const TABS = ['jobs', 'chats', 'files'] as const
const projectOf = (j?: Job) => (j?.home?.startsWith('chat:') ? chatBy(j.home)?.project : undefined)
const where = (j: Job) => { const c = j.home?.startsWith('chat:') ? chatBy(j.home) : undefined, p = projects().find((x) => x.id === c?.project); return p ? p.name : c ? c.title : j.flow ? 'workflow' : '' }
/** everybody who had a hand in a job */
const crew = (j?: Job) => (j ? [...new Set([j.bot, ...(j.team || []).map((x) => job(x)?.bot || '')])].filter(Boolean) : [])
const ended = () => S.data!.jobs.filter((j) => !j.part && ENDED.includes(j.state))

interface Row { id: string; at: number; name: string; size: number; job?: Job; file?: Made }
/** the rows behind each tab, the way they are shown now */
export function shown(): Row[] {
  const a = S.arch, q = a.q.trim().toLowerCase(), has = (...x: (string | undefined)[]) => !q || q.split(/\s+/).every((w) => x.join(' ').toLowerCase().includes(w))
  const fits = (j?: Job) => (!a.goon || crew(j).includes(a.goon)) && (!a.group || projectOf(j) === a.group)
  const l: Row[] = a.tab === 'jobs' ? ended().filter((j) => fits(j) && (!a.end || j.state === a.end) && has(j.title, j.request, botBy(j.bot)?.name, where(j), verdict(j))).map((j) => ({ id: j.id, at: j.ended || j.at, name: j.title, size: 0, job: j }))
    : a.tab === 'chats' ? chats().filter((c) => c.archived && (!a.group || c.project === a.group) && has(c.title, projects().find((p) => p.id === c.project)?.name)).map((c) => ({ id: c.id, at: c.last, name: c.title, size: 0 }))
      : made().filter((f) => fits(job(f.job)) && (!a.kind || kindOf(f.path) === a.kind) && has(f.path, job(f.job)?.title, botBy(job(f.job)?.bot)?.name)).map((f) => ({ id: `${f.job}|${f.path}`, at: f.at, name: nameOf(f.path), size: f.size, job: job(f.job), file: f }))
  return l.sort((x, y) => (a.sort === 'old' ? x.at - y.at : a.sort === 'name' ? x.name.localeCompare(y.name, undefined, { numeric: true }) : a.sort === 'size' && a.tab === 'files' ? y.size - x.size : y.at - x.at))
}
/** is anything left out right now? */
export const sifted = () => { const a = S.arch; return !!(a.q.trim() || (a.tab !== 'chats' && a.goon) || a.group || (a.tab === 'files' && a.kind) || (a.tab === 'jobs' && a.end)) }
const box = (id: string, name: string) => `<button class="ck" role="checkbox" aria-checked="${S.arch.on.has(id)}" aria-label="Choose ${esc(name)}" data-do="arch-pick" data-id="${esc(id)}">${ic('check', 13)}</button>`
const short = (t: number) => (today(t) || S.arch.by === 'day' ? clock(t) : new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))
function row(r: Row): string {
  const { id } = r, on = S.arch.on.has(id) ? ' on' : '', j = r.job
  if (S.arch.tab === 'chats') return `<li class="ar${on}" data-key="ar-${id}">${box(id, r.name)}<button class="am" data-do="room" data-id="${id}"><span class="ico">${ic('chat', 18)}</span><span><b>${esc(r.name)}</b><span class="m">${S.data!.messages.filter((m) => m.room === id).length} messages${chatBy(id)?.project ? `, in ${esc(projects().find((p) => p.id === chatBy(id)?.project)?.name || '')}` : ''}</span></span></button><button class="b" data-tone="text" data-do="chat-archive" data-id="${id}">Bring it back</button><time class="n m">${short(r.at)}</time>${dots('chat', id, r.name)}</li>`
  if (S.arch.tab === 'jobs') { const w = where(j!), n = S.count.get(id); return `<li class="ar${on}" data-key="ar-${id}">${box(id, r.name)}<button class="am" data-do="room" data-id="${id}">${bot(botBy(j!.bot), 32, jobMood(j!))}<span><b>${esc(r.name)}</b><span class="m">${esc(botBy(j!.bot)?.name || 'A goon that left')}${j!.ended ? `, took ${span(j!.ended - j!.at)}` : ''}${n ? `, ${n} ${n === 1 ? 'file' : 'files'}` : ''}${j!.flow ? ', by a workflow' : w && w !== r.name ? `, in ${esc(w)}` : ''}</span></span></button><span class="vd" data-s="${j!.state}">${esc(verdict(j!))}</span><time class="n m">${short(r.at)}</time>${dots('job', id, r.name)}</li>` }
  const f = r.file!
  return `<li class="ar${on}" data-key="ar-${esc(id)}">${box(id, r.name)}<button class="am" data-do="file" data-id="${f.job}" data-path="${esc(f.path)}"><span class="mini">${thumb(f)}</span><span><b>${esc(r.name)}</b><span class="m">${esc(j?.title)}, by ${esc(botBy(j?.bot)?.name || 'a goon that left')}</span></span></button><span class="n m">${ending(f.path)} ${size(f.size)}</span><time class="n m">${short(f.at)}</time><button class="ib" data-do="ask-drop" data-v="files" data-id="${esc(id)}" aria-label="Delete ${esc(r.name)}" title="Delete">${ic('trash', 17)}</button></li>`
}
const tile = (r: Row) => `<li class="ac${S.arch.on.has(r.id) ? ' on' : ''}" data-key="ac-${esc(r.id)}">${card(r.file!, S.arch.by === 'job' ? `${ending(r.file!.path)} ${size(r.size)}` : esc(r.job?.title), box(r.id, r.name))}</li>`
/** the headings between the rows */
function groups(l: Row[]): [key: string, head: string, rows: Row[]][] {
  const by = S.arch.tab === 'files' ? S.arch.by : 'day'
  if (S.arch.tab !== 'files' && (S.arch.sort === 'name')) return l.length ? [['all', '', l]] : []
  if (S.arch.tab === 'files' && by === 'day' && ['name', 'size'].includes(S.arch.sort)) return l.length ? [['all', '', l]] : []
  const of = (r: Row) => (by === 'day' ? dayName(r.at) : by === 'job' ? r.file!.job : by === 'goon' ? r.job?.bot || '' : kindOf(r.file!.path))
  const n = (x: Row[]) => `<span class="m n">${x.length}</span>`
  return [...Map.groupBy(l, of)].map(([k, x]) => [k, by === 'day' ? k : by === 'job' ? `<button class="gl0" data-do="room" data-id="${k}">${bot(botBy(x[0]!.job?.bot), 24)}${esc(x[0]!.job?.title)}</button>${n(x)}` : by === 'goon' ? `${bot(botBy(k), 24)}${esc(botBy(k)?.name || 'A goon that left')}${n(x)}` : `${ic(k, 18)}${KIND[k as keyof typeof KIND]}${n(x)}`, x])
}
/** what can be chosen above the list; only what would find something is offered */
function filters(): string {
  const a = S.arch, jobs = a.tab === 'files' ? [...new Set(made().map((f) => f.job))].map((x) => job(x)) : ended(), who = [...new Set(jobs.flatMap(crew))].map((x) => botBy(x)).filter((b) => !!b), l: string[] = []
  const groupsIn = projects().filter((p) => (a.tab === 'chats' ? chats().some((c) => c.archived && c.project === p.id) : jobs.some((j) => projectOf(j) === p.id)))
  if (a.tab !== 'chats' && (who.length > 1 || a.goon)) l.push(pick({ act: 'arch-goon', label: 'Goon', now: a.goon, list: [{ v: '', name: 'Every goon' }, ...who.map((b) => ({ v: b.id, name: b.name, pic: bot(b, 22), more: b.role }))] }))
  if (a.tab === 'files') l.push(pick({ act: 'arch-kind', label: 'Kind of file', now: a.kind, list: [{ v: '', name: 'Every kind' }, ...kindsIn(made()).map(([k, n]) => ({ v: k, name: KIND[k], pic: ic(k, 18), more: String(n) }))] }))
  if (a.tab === 'jobs') l.push(pick({ act: 'arch-end', label: 'How it ended', now: a.end, list: [{ v: '', name: 'Every result' }, { v: 'done', name: 'Done', pic: ic('done', 18) }, { v: 'notdone', name: 'Not proven', pic: ic('not-done', 18) }, { v: 'stopped', name: 'Stopped', pic: ic('stop', 18) }] }))
  if (groupsIn.length || a.group) l.push(pick({ act: 'arch-group', label: 'Project', now: a.group, list: [{ v: '', name: 'Every project' }, ...groupsIn.map((p) => ({ v: p.id, name: p.name, pic: ic('folder', 18) }))] }))
  if (sifted()) l.push(`<button class="b" data-tone="text" data-do="arch-clear">${ic('x', 15)}Clear</button>`)
  l.push('<span class="gap"></span>')
  if (a.tab === 'files') l.push(pick({ act: 'arch-by', label: 'Put together by', now: a.by, list: [{ v: 'day', name: 'By day' }, { v: 'job', name: 'By job' }, { v: 'goon', name: 'By goon' }, { v: 'kind', name: 'By kind' }] }))
  l.push(pick({ act: 'arch-sort', label: 'Order', now: a.tab !== 'files' && a.sort === 'size' ? 'new' : a.sort, list: [{ v: 'new', name: 'Newest first' }, { v: 'old', name: 'Oldest first' }, { v: 'name', name: 'By name' }, ...(a.tab === 'files' ? [{ v: 'size', name: 'Largest first' }] : [])] }))
  if (a.tab === 'files') l.push(`<div class="seg ics" role="group" aria-label="Look"><button data-do="arch-grid" data-v="1" aria-pressed="${a.grid}" aria-label="Previews" title="Previews">${ic('grid', 17)}</button><button data-do="arch-grid" data-v="" aria-pressed="${!a.grid}" aria-label="List" title="List">${ic('list', 17)}</button></div>`)
  return `<div class="flt">${l.join('')}</div>`
}
export function archiveView(): string {
  const a = S.arch, l = shown(), all = l.slice(0, a.more), on = l.filter((x) => a.on.has(x.id)), t = a.tab, grid = t === 'files' && a.grid
  S.count = new Map([...Map.groupBy(made(), (f) => f.job)].map(([k, v]) => [k, v.length]))
  const n = { jobs: ended().length, chats: chats().filter((c) => c.archived).length, files: made().length }
  const none = sifted() ? 'Nothing matches that.' : { jobs: 'No finished jobs yet. A job moves here by itself when it is over.', chats: 'No chats here. Choose Archive in the menu of a chat to put it away.', files: S.made ? 'No files yet. What the goons make for you shows up here.' : 'Looking…' }[t]
  return `<div class="page"><div class="col0 wide"><header class="ph"><div><h1>Archive</h1><p class="m">Finished jobs, chats you put away, and every file the goons made.</p></div><label class="se">${ic('search', 16)}<input data-in="arch-q" placeholder="Search the archive" value="${esc(a.q)}" aria-label="Search the archive" autocomplete="off"></label></header>
<div class="abar"><div class="seg" role="group" aria-label="Show">${TABS.map((k) => `<button data-do="arch" data-v="${k}" aria-pressed="${t === k}">${{ jobs: 'Jobs', chats: 'Chats', files: 'Files' }[k]}<span class="n">${n[k]}</span></button>`).join('')}</div><span class="gap"></span>${on.length ? `<span class="m">${on.length} chosen</span><button class="b" data-tone="text" data-do="arch-none">None</button><button class="b" data-tone="quiet" data-do="arch-drop">${ic('trash', 16)}Delete…</button>` : l.length ? `<button class="b" data-tone="text" data-do="arch-all">Choose ${sifted() ? `these ${l.length}` : 'all'}</button>` : ''}</div>${n[t] ? filters() : ''}
${S.error && !S.dialog ? `<p class="er" role="alert">${esc(S.error)}</p>` : ''}${groups(all).map(([k, head, x]) => `<section data-key="ag-${esc(k)}">${head ? `<h3>${head}</h3>` : ''}${grid ? `<ul class="gal">${x.map(tile).join('')}</ul>` : `<ul class="card als">${x.map(row).join('')}</ul>`}</section>`).join('') || `<p class="card emp m">${none}</p>`}${l.length > all.length ? '<button class="b old" data-tone="quiet" data-do="arch-more">Show more</button>' : ''}</div></div>`
}
