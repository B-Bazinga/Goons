/** A split-flap board: every letter turns through the ones before it until it is the right one. */
import { calm } from './kit'
const AB = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:'
export interface Board { put(row: number, col: number, text: string, tick?: () => void): void }
interface Cell { e: HTMLElement; now: string; to: string; busy: boolean }
export function flap(root: HTMLElement, widths: number[], rows: number): Board {
  root.style.setProperty('--cols', widths.map((w) => `${w}fr`).join(' '))
  root.innerHTML = Array.from({ length: rows }, () => `<div class="fr">${widths.map((w) => `<span class="fw">${'<i><b></b><b></b><u></u></i>'.repeat(w)}</span>`).join('')}</div>`).join('')
  const cells: Cell[][][] = [...root.children].map((r) => [...r.children].map((w) => [...w.children].map((e) => ({ e: e as HTMLElement, now: ' ', to: ' ', busy: false }))))
  const face = (c: Cell, up: string, low: string) => { (c.e.children[0] as HTMLElement).dataset.c = up; (c.e.children[1] as HTMLElement).dataset.c = low }
  /** the upper half falls down and shows the next letter on its back */
  function turn(c: Cell, next: string, ms: number, then: () => void) {
    const u = c.e.children[2] as HTMLElement
    u.dataset.c = c.now; u.className = 'a'; face(c, next, c.now)
    const a = u.animate([{ transform: 'rotateX(0)' }, { transform: 'rotateX(-90deg)' }], { duration: ms / 2, easing: 'ease-in' })
    a.onfinish = () => { u.dataset.c = next; u.className = 'z'; const b = u.animate([{ transform: 'rotateX(90deg)' }, { transform: 'rotateX(0)' }], { duration: ms / 2, easing: 'ease-out' }); b.onfinish = () => { u.className = ''; c.now = next; face(c, next, next); then() } }
  }
  function run(c: Cell, left: number, tick?: () => void) {
    if (c.now === c.to) { c.busy = false; return }
    c.busy = true
    const next = left <= 0 ? c.to : AB[1 + Math.floor(Math.random() * 36)]!
    tick?.(); turn(c, next, left <= 0 ? 150 : 74, () => run(c, left - 1, tick))
  }
  return {
    put(r, col, text, tick) {
      const l = cells[r]?.[col]; if (!l) return
      const t = text.toUpperCase().padEnd(l.length).slice(0, l.length)
      l.forEach((c, i) => { if (c.to === t[i]) return; c.to = t[i]!; if (calm) { c.now = c.to; face(c, c.to, c.to) } else if (!c.busy) { c.busy = true; setTimeout(() => run(c, 2 + Math.floor(Math.random() * 4), i ? undefined : tick), i * 26) } })
    },
  }
}
