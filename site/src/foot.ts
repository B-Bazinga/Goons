import type { State } from '../../src/ui/bots/goons'
import { $, $$, calm } from './kit'

/** the large G looks at the pointer and sticks out its tongue; whoever sits on the letters can be poked */
export function foot() {
  const g = $('.gw'), eyes = $<SVGGElement>('.gw .ey'), tongue = $<SVGPathElement>('.gw .tn')
  if (!g || !eyes || !tongue) return
  const out = (on: boolean) => { tongue.style.transform = on ? 'translateX(7px)' : '' }
  if (!calm) document.addEventListener('pointermove', (e) => { const r = eyes.getBoundingClientRect(); if (r.top > innerHeight || r.bottom < 0) return; const x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2, l = Math.hypot(x, y) || 1, k = Math.min(1, l / 260); eyes.style.transform = `translate(${((x / l) * 3.6 * k).toFixed(2)}px, ${((y / l) * 3 * k).toFixed(2)}px)` }, { passive: true })
  const face = $('.gw .mark')!
  face.addEventListener('pointerenter', () => out(true)); face.addEventListener('pointerleave', () => out(false)); face.addEventListener('click', () => { out(true); setTimeout(() => out(false), 900) })
  const M: State[] = ['done', 'working', 'asking', 'asleep']
  for (const b of $$('.fg0')) { let i = +b.dataset.i!; const s = b.querySelector<SVGElement>('.bot')!, rest = s.dataset.state!; let t: ReturnType<typeof setTimeout>; b.addEventListener('click', () => { s.dataset.state = rest === 'asleep' && s.dataset.state === 'asleep' ? 'asking' : M[i++ % 3]; clearTimeout(t); t = setTimeout(() => { s.dataset.state = rest }, 2600); b.classList.remove('hop1'); void b.offsetWidth; b.classList.add('hop1') }) }
}
