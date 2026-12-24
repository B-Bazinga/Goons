import { type State, run } from '../../src/ui/bots/goons'
import { foot } from './foot'
import { PAGES, text } from './guide'
import { $, $$, esc } from './kit'
import { stars } from './stars'

document.documentElement.classList.add('js')
stars(); foot(); run({ gaze: '.dg,.fsc' })
document.body.classList.add('down')
interface Hit { url: string; title: string; page: string; body: string }
const ALL: Hit[] = PAGES.flatMap((p) => { const u = p.id === 'start' ? '/docs/' : `/docs/${p.id}/`; return [{ url: u, title: p.title, page: '', body: p.lead }, ...p.parts.map((s) => ({ url: `${u}#${s.id}`, title: s.title, page: p.title, body: text(s.body) }))] })
const START = ['/docs/ai/#order', '/docs/rules/#table', '/docs/workflows/#when', '/docs/phone/#set', '/docs/files/#undo'].map((u) => ALL.find((h) => h.url === u)!)
const box = $<HTMLDialogElement>('.fdg')!, inp = $<HTMLInputElement>('.fdg input')!, hits = $('.hits')!
let on = 0, rows: Hit[] = []
/** every word has to be there; titles count most, then the beginnings of words */
function find(q: string): Hit[] {
  const ws = q.toLowerCase().split(/\s+/).filter(Boolean)
  if (!ws.length) return START
  return ALL.map((h) => { const t = h.title.toLowerCase(), b = `${h.page} ${h.body}`.toLowerCase(); let s = 0; for (const w of ws) { const n = (t.includes(w) ? 12 : 0) + (b.includes(w) ? 3 : 0) + (b.includes(` ${w}`) ? 2 : 0); if (!n) return [0, h] as const; s += n } return [s, h] as const }).filter((x) => x[0]).sort((a, b) => b[0] - a[0]).slice(0, 7).map((x) => x[1])
}
function draw() {
  const q = inp.value.trim(), w = q.split(/\s+/)[0]!.toLowerCase(), mark = (t: string) => (w ? esc(t).replace(new RegExp(`(${w.replace(/[^\p{L}\p{N}]/gu, '\\$&')})`, 'giu'), '<mark>$1</mark>') : esc(t))
  rows = find(q); on = Math.min(on, Math.max(0, rows.length - 1))
  hits.innerHTML = `${q ? '' : '<p class="m">Often looked up</p>'}${rows.map((h, i) => { const hit = h.body.toLowerCase().indexOf(w), at = hit > 50 ? h.body.lastIndexOf(' ', hit - 34) + 1 : 0, cut = h.body.slice(at, at + 130), near = (at ? '… ' : '') + (at + 130 < h.body.length ? `${cut.slice(0, cut.lastIndexOf(' '))} …` : cut); return `<a href="${h.url}" class="${i === on ? 'on' : ''}" data-i="${i}"><b>${mark(h.title)}</b><span>${h.page || 'Page'}</span><small>${mark(near)}</small></a>` }).join('')}${rows.length ? '' : '<p class="m">Nothing found. Try a shorter word.</p>'}`
}
const open = () => { box.showModal(); inp.value = ''; on = 0; draw(); inp.focus() }
for (const b of $$('[data-find]')) b.addEventListener('click', open)
inp.addEventListener('input', () => { on = 0; draw() })
hits.addEventListener('pointermove', (e) => { const a = (e.target as Element).closest<HTMLElement>('[data-i]'); if (a && +a.dataset.i! !== on) { on = +a.dataset.i!; for (const x of $$('[data-i]', hits)) x.classList.toggle('on', x === a) } })
hits.addEventListener('click', () => box.close())
box.addEventListener('click', (e) => { if (e.target === box) box.close() })
document.addEventListener('keydown', (e) => {
  if (box.open) { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); on = (on + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % Math.max(1, rows.length); draw(); $('.hits .on')?.scrollIntoView({ block: 'nearest' }) } else if (e.key === 'Enter' && rows[on]) { e.preventDefault(); box.close(); location.href = rows[on]!.url } return }
  if ((e.key === '/' && !/INPUT|TEXTAREA/.test((e.target as Element).tagName)) || (e.key === 'k' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); open() }
})
document.addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('[data-copy]'); if (b) void navigator.clipboard.writeText(b.dataset.copy!).then(() => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy' }, 1500) }) })
const M: State[] = ['working', 'asking', 'done', 'asleep', 'idle'], g = $('.dg'); let n = -1
g?.addEventListener('click', () => { n = (n + 1) % M.length; g.querySelector<SVGElement>('.bot')!.dataset.state = M[n] })
const toc = $$<HTMLAnchorElement>('.toc a'), parts = $$('.dm section')
const spy = () => { let i = 0; parts.forEach((s, k) => { if (s.getBoundingClientRect().top < innerHeight * 0.28) i = k }); if (scrollY + innerHeight > document.documentElement.scrollHeight - 4) i = Math.max(i, 0); toc.forEach((a, k) => { a.toggleAttribute('data-on', k === i) }) }
addEventListener('scroll', spy, { passive: true }); spy()
