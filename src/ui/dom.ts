import { sketch } from './draw'
import * as Bots from './bots/goons'
import { ICONS } from './icons'
import type { Bot, Looks } from '../shared/types'

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
/** a sign in the ink around it. The line is equally strong at every size, so a small one does not fade */
export const ic = (n: string, z = 20) => `<svg class="ic" width="${z}" height="${z}" viewBox="0 0 24 24" stroke-width="${Math.min(2.4, 38 / z).toFixed(2)}" aria-hidden="true">${ICONS[n] || ''}</svg>`
export const clock = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
export const today = (t: number) => new Date(t).toDateString() === new Date().toDateString()
export const when = (t: number) => (today(t) ? clock(t) : `${new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${clock(t)}`)
export const span = (ms: number) => { const m = Math.round(ms / 60000); return ms < 90000 ? `${Math.max(1, Math.round(ms / 1000))} s` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min` }

/** a living bot; the drawing is made once and then animated */
export const face = (looks: Looks, z: number, state = 'idle', name = '') => `<i class="sg" style="--s:${z}px" data-looks="${esc(JSON.stringify({ ...looks, name }))}" data-state="${state}" data-z="${z}"></i>`
export const bot = (b: Bot | undefined, z: number, state = 'idle') => (b ? face(b.looks, z, state, b.name) : `<i class="sg" style="--s:${z}px"></i>`)
function dress(el: HTMLElement) {
  const { looks, state, z } = el.dataset
  if (!looks) return
  const size = Math.round(+z! * 1.2)
  if (el.dataset.on !== looks) { el.innerHTML = Bots.bot({ ...JSON.parse(looks), state: state as Bots.State, size }, 0.7); el.dataset.on = looks } else { const s = el.firstElementChild as SVGElement | null; if (s && s.dataset.state !== state) s.dataset.state = state }
}
/** Changes the page to match new HTML while keeping what is already there: focus, typing, scrolling and moving bots. */
export function patch(root: Element, html: string) {
  const t = document.createElement('template')
  t.innerHTML = html
  sync(root, t.content)
}
const keyOf = (n: Node) => (n instanceof HTMLElement ? n.dataset.key : undefined)
function sync(a: Node, b: Node) {
  const old = [...a.childNodes], keyed = new Map(old.flatMap((n) => (keyOf(n) ? [[keyOf(n)!, n] as const] : [])))
  const used = new Set<Node>()
  let i = 0
  let at: Node | null = a.firstChild
  for (const n of [...b.childNodes]) {
    const k = keyOf(n)
    let m: Node | undefined
    if (k) m = keyed.get(k)
    else { while (i < old.length && (used.has(old[i]!) || keyOf(old[i]!))) i++; if (old[i]?.nodeName === n.nodeName) m = old[i++] }
    if (m && m.nodeName === n.nodeName && !used.has(m)) {
      used.add(m)
      if (m !== at) a.insertBefore(m, at)
      else at = at.nextSibling
      same(m, n)
    } else { const c = document.importNode(n, true); used.add(c); a.insertBefore(c, at); if (c instanceof HTMLElement) { if (c.dataset.looks) dress(c); c.querySelectorAll<HTMLElement>('[data-looks]').forEach(dress); if (c.dataset.mm !== undefined) sketch(c); c.querySelectorAll<HTMLElement>('[data-mm]').forEach(sketch) } }
  }
  for (const o of old) if (!used.has(o)) (o as ChildNode).remove()
}
function same(m: Node, n: Node) {
  if (m instanceof Text) { if (m.data !== (n as Text).data) m.data = (n as Text).data; return }
  if (!(m instanceof Element) || !(n instanceof Element)) return
  const had = m.getAttribute('value')
  for (const x of [...m.attributes]) if (!n.hasAttribute(x.name) && !['data-on', 'data-done', 'open'].includes(x.name)) m.removeAttribute(x.name)
  for (const x of n.attributes) if (m.getAttribute(x.name) !== x.value) m.setAttribute(x.name, x.value)
  if (m instanceof HTMLElement && m.dataset.looks) return dress(m)
  if (m instanceof HTMLElement && m.dataset.mm !== undefined) return sketch(m)
  if (m instanceof HTMLTextAreaElement || (m instanceof HTMLInputElement && document.activeElement === m)) return
  if (m instanceof HTMLInputElement) { const v = n.getAttribute('value'); if (v !== null && v !== had && m.value !== v) m.value = v; return } // what somebody typed stays, unless the page itself has something new
  if (m instanceof HTMLSelectElement) { sync(m, n); const o = n.querySelector('option[selected]'); if (o && document.activeElement !== m) m.value = (o as HTMLOptionElement).value; return }
  sync(m, n)
}

/** a place where a diagram is drawn; see draw.ts */
export const diagram = (text: string) => `<figure class="mm" data-mm="${esc(text.trim())}"></figure>`
/** a small, safe reader for the text bots write */
export function rich(src: string): string {
  const inline = (s: string) => {
    const keep: string[] = []
    const hold = (h: string) => `\u0001${keep.push(h) - 1}\u0001`
    const out = s.replace(/`([^`]+)`/g, (_, c) => hold(`<code>${esc(c)}</code>`)).replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, t, u) => hold(`<a href="${esc(u)}">${esc(t)}</a>`)).replace(/https?:\/\/[^\s<>)\]]+[^\s<>)\].,;:!?]/g, (u) => hold(`<a href="${esc(u)}">${esc(u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60))}</a>`))
    return esc(out).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\u0001(\d+)\u0001/g, (_, i) => keep[+i]!)
  }
  const out: string[] = [], l = src.replace(/\r/g, '').split('\n')
  for (let i = 0; i < l.length; i++) {
    const s = l[i]!
    if (/^\s*```/.test(s)) { const kind = s.replace(/^\s*`+/, '').trim().toLowerCase(), c: string[] = []; for (i++; i < l.length && !/^\s*```/.test(l[i]!); i++) c.push(l[i]!); out.push(kind.startsWith('mermaid') && i < l.length ? diagram(c.join('\n')) : `<pre>${esc(c.join('\n'))}</pre>`) }
    else if (/^\s*\|.*\|\s*$/.test(s) && /^\s*\|[\s:|-]+\|\s*$/.test(l[i + 1] || '')) {
      const row = (x: string, t: string) => `<tr>${x.trim().replace(/^\||\|$/g, '').split('|').map((c) => `<${t}>${inline(c.trim())}</${t}>`).join('')}</tr>`
      let h = row(s, 'th')
      for (i += 2; i < l.length && /^\s*\|/.test(l[i]!); i++) h += row(l[i]!, 'td')
      i--; out.push(`<div class="tw"><table>${h}</table></div>`)
    } else if (/^\s*([-*•]|\d+[.)])\s+/.test(s)) {
      const num = /^\s*\d/.test(s), it: string[] = []
      for (; i < l.length && /^\s*([-*•]|\d+[.)])\s+/.test(l[i]!); i++) it.push(`<li>${inline(l[i]!.replace(/^\s*([-*•]|\d+[.)])\s+/, ''))}</li>`)
      i--; out.push(num ? `<ol>${it.join('')}</ol>` : `<ul>${it.join('')}</ul>`)
    } else if (/^\s*#{1,6}\s/.test(s)) out.push(`<p><b>${inline(s.replace(/^\s*#+\s/, ''))}</b></p>`)
    else if (s.trim() && !/^\s*([-*_]\s*){3,}$/.test(s)) out.push(`<p>${inline(s)}</p>`)
  }
  return out.join('')
}
