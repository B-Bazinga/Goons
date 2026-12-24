import { esc, ic } from './dom'
import { drawNow, redraw, S } from './state'

/** A menu for choosing one of several things. The browser's own cannot be dressed, and it cuts long names. */
export interface Choice { v: string; name: string; /** said small beside it */ more?: string; /** a picture in front */ pic?: string }
interface Menu { act: string; label: string; now: string; list: Choice[]; id?: string; i?: string }
const menus = new Map<string, Menu>(), low = (s: string) => s.toLowerCase()
const keyFor = (m: Pick<Menu, 'act' | 'id' | 'i'>) => [m.act, m.id, m.i].filter((x) => x !== undefined).join('-')
export function pick(m: Menu): string {
  const k = keyFor(m), now = m.list.find((c) => c.v === m.now)
  menus.set(k, m)
  return `<button type="button" class="pk0" data-key="pk-${k}" data-do="pick" data-v="${k}" aria-haspopup="listbox" aria-expanded="${S.pick?.k === k}" aria-label="${esc(m.label)}: ${esc(now?.name || 'nothing')}">${now?.pic || ''}<span>${esc(now?.name || 'Choose')}</span>${ic('chevron-down', 14)}</button>`
}
const shown = (m: Menu) => { const q = low(S.pick!.q).split(/\s+/).filter(Boolean); return m.list.filter((c) => { const t = low(`${c.name} ${c.more || ''} ${c.v}`); return q.every((w) => t.includes(w)) }).slice(0, 200) }
/** the open menu, on top of everything */
export function pickLayer(): string {
  const p = S.pick, m = p && menus.get(p.k)
  if (!p || !m) return ''
  const l = shown(m), at = Math.min(p.at, l.length - 1)
  return `<div class="pko" data-key="pko-${p.k}" data-do="pick-shut"><div class="pkl" style="left:${p.x}px;${p.up ? `bottom:${p.y}px` : `top:${p.y}px`};min-width:${p.w}px;max-height:${p.h}px">${m.list.length > 9 ? `<label class="pks">${ic('search', 16)}<input data-in="pick-q" placeholder="Search" aria-label="Search" autocomplete="off" spellcheck="false" value=""></label>` : ''}<div class="pki" role="listbox" aria-label="${esc(m.label)}" tabindex="-1">${l.map((c, i) => `<button type="button" role="option" id="pk-${i}" tabindex="-1" data-do="pick-set" data-v="${esc(c.v)}" aria-selected="${c.v === m.now}"${i === at ? ' class="cur"' : ''} title="${esc(c.v)}">${c.pic || ''}<span>${esc(c.name)}</span>${c.more ? `<small>${esc(c.more)}</small>` : ''}${c.v === m.now ? ic('check', 16) : ''}</button>`).join('') || '<p class="m">Nothing like that.</p>'}</div></div></div>`
}
const see = () => document.querySelector('.pki .cur')?.scrollIntoView({ block: 'nearest' })
function openPick(k: string) {
  const b = document.querySelector<HTMLElement>(`[data-key="pk-${CSS.escape(k)}"]`), m = menus.get(k)
  if (!b || !m) return
  const r = b.getBoundingClientRect(), below = innerHeight - r.bottom - 16, above = r.top - 16, want = Math.min(360, m.list.length * 40 + (m.list.length > 9 ? 60 : 12)), up = below < want && above > below, w = Math.max(r.width, 220)
  S.pick = { k, q: '', at: Math.max(0, m.list.findIndex((c) => c.v === m.now)), x: Math.max(8, Math.min(r.left, innerWidth - Math.max(w, 300) - 8)), y: up ? innerHeight - r.top + 6 : r.bottom + 6, w, h: Math.min(360, up ? above : below), up }
  drawNow()
  ;(document.querySelector<HTMLElement>('.pks input') || document.querySelector<HTMLElement>('.pki'))?.focus()
  see()
}
export function shutPick(back = true) {
  const k = S.pick?.k
  S.pick = null
  if (!k) return
  drawNow()
  if (back) document.querySelector<HTMLElement>(`[data-key="pk-${CSS.escape(k)}"]`)?.focus()
}
/** what happens when something is chosen; the same handlers that text fields use */
type Take = Record<string, (v: string, el: HTMLInputElement) => void>
export function takePick(v: string, take: Take) {
  const m = S.pick && menus.get(S.pick.k)
  shutPick()
  if (m && v !== m.now) { take[m.act]?.(v, { dataset: { id: m.id, i: m.i } } as unknown as HTMLInputElement); redraw() }
}
export const PICK_DO = (take: Take): Record<string, (d: DOMStringMap) => void> => ({ pick: (d) => { if (S.pick?.k === d.v) shutPick(); else openPick(d.v!) }, 'pick-shut': () => shutPick(), 'pick-set': (d) => takePick(d.v!, take) })
/** true when the key belonged to the open menu */
export function pickKey(e: KeyboardEvent, take: Take): boolean {
  const p = S.pick, m = p && menus.get(p.k)
  if (!p || !m) {
    const b = (e.target as HTMLElement).closest?.<HTMLElement>('.pk0')
    if (b && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); openPick(b.dataset.v!); return true }
    return false
  }
  const l = shown(m), go = (n: number) => { e.preventDefault(); p.at = Math.max(0, Math.min(l.length - 1, n)); drawNow(); see() }, at = Math.min(p.at, l.length - 1)
  if (e.key === 'ArrowDown') go(at + 1); else if (e.key === 'ArrowUp') go(at - 1); else if (e.key === 'PageDown') go(at + 8); else if (e.key === 'PageUp') go(at - 8)
  else if (e.key === 'Home') go(0); else if (e.key === 'End') go(l.length - 1)
  else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); shutPick() }
  else if (e.key === 'Enter' || (e.key === ' ' && !(e.target instanceof HTMLInputElement))) { e.preventDefault(); if (l[at]) takePick(l[at]!.v, take) }
  else if (e.key.length === 1 && !(e.target instanceof HTMLInputElement)) { const n = l.findIndex((c, i) => i > at && low(c.name).startsWith(low(e.key))), k = n < 0 ? l.findIndex((c) => low(c.name).startsWith(low(e.key))) : n; if (k >= 0) go(k) }
  return true
}

const WORDS: Record<string, string> = { gpt: 'GPT', glm: 'GLM', oss: 'OSS', vl: 'VL', ai: 'AI', hy4: 'HY4', it: 'IT', llm: 'LLM', deepseek: 'DeepSeek', mimo: 'MiMo', qwq: 'QwQ', xai: 'xAI', minimax: 'MiniMax' }
/** the way its maker would write a model's name: "claude-opus-5-6" is Claude Opus 5.6 */
export function modelName(id: string): Choice {
  const parts = id.split('/'), last = parts.pop()!, [base = '', kind] = last.split(':'), day = base.match(/-(20\d{2})-?(\d{2})-?(\d{2})$/), free = kind === 'free' || /-free$/.test(base)
  const words = base.replace(/-free$/, '').replace(/-20\d{2}-?\d{2}-?\d{2}$/, '').replace(/(^|-)(\d{1,2})-(\d{1,2})(?=-|$)/g, '$1$2.$3').split(/[-_\s]+/).filter(Boolean)
  const name = words.map((w) => WORDS[low(w)] || (/^\d+(\.\d+)?[bkm]$/i.test(w) ? w.toUpperCase() : /^o\d/.test(w) ? w : w[0]!.toUpperCase() + w.slice(1))).join(' ').replace(/^GPT (?=[\d])/, 'GPT-')
  const from = parts.at(-1), more = [from && from !== 'opencode' ? from : '', free ? 'free' : '', kind && kind !== 'free' ? kind : '', day ? `from ${day[3]}.${day[2]}.${day[1]}` : ''].filter(Boolean).join(', ')
  return { v: id, name: name || id, more: more || undefined }
}
