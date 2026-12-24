import { diagram, esc, ic, rich, today, clock } from './dom'
import { size } from './chat'
import { call, job, redraw, S } from './state'

/** Files the goons made: which kind they are, how they look when small, and how a long list is put in order. */
export interface Made { job: string; path: string; size: number; at: number }
export type Kind = 'text' | 'table' | 'image' | 'page' | 'tree' | 'slides' | 'code' | 'file'
const KINDS: [RegExp, Kind][] = [[/\.(png|jpe?g|gif|webp|svg|bmp|ico)$/i, 'image'], [/\.(csv|xlsx?|tsv)$/i, 'table'], [/\.html?$/i, 'page'], [/\.(css|[jt]sx?|py|ps1|sh|json|xml|ya?ml|sql|toml|ini)$/i, 'code'], [/\.(mmd|mermaid)$/i, 'tree'], [/\.pptx?$/i, 'slides'], [/\.(md|txt|docx?|pdf|log|rtf)$/i, 'text']]
export const KIND: Record<Kind, string> = { text: 'Documents', table: 'Tables', image: 'Pictures', page: 'Web pages', tree: 'Diagrams', slides: 'Slides', code: 'Code and data', file: 'Other' }
export const kindOf = (p: string): Kind => KINDS.find(([r]) => r.test(p))?.[1] || 'file'
export const nameOf = (p: string) => p.split(/[\\/]/).pop() || p
export const ending = (p: string) => (/\.([a-z0-9]{1,5})$/i.exec(p)?.[1] || '').toUpperCase()

type Look = { text: string } | { picture: string } | { page: string } | null
const got = new Map<string, Look>(), want = new Map<string, Made>()
let busy = false
const key = (f: Made) => `${f.job}|${f.path}|${f.at}`
/** asks for the looks that the last drawing wanted and did not have */
export function looks() {
  if (busy || !want.size) return
  const l = [...want.values()].slice(0, 24)
  busy = true
  void call<Look[]>('previews', { files: l.map(({ job, path }) => ({ job, path })) }).then((r) => {
    l.forEach((f, i) => { got.set(key(f), r?.[i] || null); want.delete(key(f)) })
    if (got.size > 900) for (const k of [...got.keys()].slice(0, 300)) got.delete(k)
    busy = false; redraw()
  })
}
/** the first rows of a table, for a small look */
export function rows(t: string, most = 500): string[][] {
  const l: string[][] = [[]]; let w = '', q = false
  // the first line says what stands between the columns: "1,5;2" is two of them, not three
  const head = t.split('\n', 1)[0]!, cut = ['\t', ';', ','].map((c) => [c, head.split(c).length] as const).sort((a, b) => b[1] - a[1])[0]![0]
  for (let i = 0; i < t.length && l.length < most; i++) { const c = t[i]!; if (q) { if (c === '"') { if (t[i + 1] === '"') { w += '"'; i++ } else q = false } else w += c } else if (c === '"') q = true; else if (c === cut) { l.at(-1)!.push(w); w = '' } else if (c === '\n') { l.at(-1)!.push(w.replace(/\r$/, '')); w = ''; l.push([]) } else w += c }
  if (w || l.at(-1)!.length) l.at(-1)!.push(w); else l.pop()
  return l
}
export const sheet = (t: string, most = 500) => `<div class="tw"><table>${rows(t, most).map((r, i) => `<tr>${r.map((c) => (i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`)).join('')}</tr>`).join('')}</table></div>`
/** the file itself, small */
export function thumb(f: Made): string {
  const k = key(f), l = got.get(k), kind = kindOf(f.path)
  if (l === undefined) want.set(k, f)
  const plain = `<span class="tn1">${ic(kind, 30)}<b>${ending(f.path)}</b></span>`
  if (!l) return `<span class="th1" data-key="t-${esc(k)}-0">${plain}</span>`
  // a document with a diagram is known by its diagram
  const graph = 'text' in l ? (kind === 'tree' ? l.text : /```mermaid\s*\n([\s\S]*?)```/.exec(l.text)?.[1]) : undefined
  const body = 'picture' in l ? `<img src="${l.picture}" alt="" loading="lazy" decoding="async">` : 'page' in l ? `<iframe src="${l.page}" sandbox="" loading="lazy" tabindex="-1" aria-hidden="true" title=""></iframe>` : graph ? diagram(graph) : !l.text.trim() ? plain : `<span class="pg0${/\.md$/i.test(f.path) ? ' md0' : ''}">${/\.md$/i.test(f.path) ? rich(l.text.slice(0, 1500)) : kind === 'table' ? sheet(l.text, 14) : `<pre>${esc(l.text.slice(0, 1200))}</pre>`}</span>`
  return `<span class="th1" data-kind="${'picture' in l ? 'pic' : 'page' in l ? 'page' : graph ? 'tree' : 'text'}" data-key="t-${esc(k)}-1" aria-hidden="true">${body}</span>`
}
/** one file as a card with its look on top */
export const card = (f: Made, about = `${ending(f.path)}${f.size ? ` ${size(f.size)}` : ''}`, more = '') => `<div class="ft" data-key="f-${esc(`${f.job}|${f.path}`)}"><button data-do="file" data-id="${f.job}" data-path="${esc(f.path)}" title="Open ${esc(f.path)}">${thumb(f)}<span class="fn"><b>${esc(nameOf(f.path))}</b><small>${about}</small></span></button>${more}</div>`

/** what the goons made; what the person gave themselves is left out */
export function made(room?: string): Made[] {
  const gave = new Set(S.data!.messages.filter((m) => m.files && m.from === 'you').flatMap((m) => m.files!.map((f) => `${m.room}|${f.name}`)))
  return (S.made || []).filter((f) => { const j = job(f.job); return j && !gave.has(`${f.job}|${f.path}`) && (!room || (j.home || 'boss') === room) })
}
/** the files of one job, without what the person gave */
export const madeIn = (id: string) => made().filter((f) => f.job === id)
export const kindsIn = (l: Made[]) => (Object.keys(KIND) as Kind[]).map((k) => [k, l.filter((f) => kindOf(f.path) === k).length] as const).filter((x) => x[1])

/** beside a chat: what came out of it, one job after the other, only the newest one open */
export function shelf(room: string): string {
  const all = room === 'boss', every = made(all ? undefined : room), kinds = kindsIn(every), kind = kinds.some(([k]) => k === S.shelf) ? S.shelf : '', l = kind ? every.filter((f) => kindOf(f.path) === kind) : every
  const groups = [...Map.groupBy(l, (f) => f.job)], top = groups.slice(0, S.shelves)
  const one = ([id, x]: [string, Made[]], i: number) => {
    const k = `${room}|${id}`, open = S.folds.has(k) ? !!S.folds.get(k) : i === 0, seen = [...new Set(x.map((f) => kindOf(f.path)))].slice(0, 3), t = x[0]!.at
    return `<section class="fg${open ? ' on' : ''}" data-key="fg-${id}"><button class="fh" data-do="shelf-fold" data-id="${esc(k)}" data-v="${open ? '' : 1}" aria-expanded="${open}">${ic('chevron-right', 14)}<span><b>${esc(job(id)?.title)}</b><small>${x.length} ${x.length === 1 ? 'file' : 'files'}, ${today(t) ? clock(t) : new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</small></span>${open ? '' : `<i>${seen.map((s) => ic(s, 16)).join('')}</i>`}</button>${open ? `<div class="fgr">${x.slice(0, 8).map((f) => card(f)).join('')}</div>${x.length > 8 ? `<button class="ln1 m" data-do="room" data-id="${id}">${x.length - 8} more in the job</button>` : ''}` : ''}</section>`
  }
  return `<div class="gh"><h2>${all ? 'Files' : 'Files from this chat'}${every.length ? ` <span class="n m">${every.length}</span>` : ''}</h2>${every.length ? '<button class="ln1 m" data-do="arch" data-v="files">See all</button>' : ''}</div>${kinds.length > 1 ? `<div class="chs" role="group" aria-label="Kind of file"><button data-do="shelf-kind" data-v="" aria-pressed="${!kind}">All</button>${kinds.map(([k, n]) => `<button data-do="shelf-kind" data-v="${k}" aria-pressed="${kind === k}" title="${KIND[k]}" aria-label="${KIND[k]}, ${n}">${ic(k, 16)}<span class="n">${n}</span></button>`).join('')}</div>` : ''}${top.length ? `<div class="sc">${top.map(one).join('')}${groups.length > top.length ? '<button class="b old" data-tone="text" data-do="shelf-more">Show older jobs</button>' : ''}</div>` : `<p class="m sub">${S.made ? 'What the goons make for you lies here, ready to open.' : 'Looking…'}</p>`}`
}
