import { type State, run } from '../../src/ui/bots/goons'
import { box } from './box'
import { foot } from './foot'
import { $, $$, calm, watch, when } from './kit'
import { maker } from './maker'
import { stars } from './stars'

document.documentElement.classList.add('js')
stars(); foot()
box($('#bx')!)
when($('#maker')!, () => maker($('#maker')!), 0)
for (const e of $$('.rv')) when(e, () => e.classList.add('in'), 0.12)

// what nobody sees stands still
for (const e of $$('.top, .sec, .bn > .c, .perch, .end, .fsc')) watch(e, (on) => { e.classList.toggle('off', !on); for (const s of $$<SVGSVGElement>('.trs', e)) if (on) s.unpauseAnimations(); else s.pauseAnimations() })

// the real app wakes up when it comes near
const frame = $<HTMLIFrameElement>('#app')!
let awake = false
const wake = () => { if (awake) return; awake = true; frame.src = frame.dataset.src!; frame.addEventListener('load', () => setTimeout(() => $('#wait')!.classList.add('gone'), 500), { once: true }) }
if (document.readyState === 'complete') wake(); else addEventListener('load', wake)
for (const b of $$('[data-goons]')) b.addEventListener('click', () => { const f = $('.pw')!.getBoundingClientRect(); if (f.top < -40 || f.bottom > innerHeight + 260) $('.pw')!.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' }); frame.contentWindow?.postMessage({ goons: b.dataset.goons }, location.origin) })

// a poke shows the next thing a goon can feel
const MOODS: State[] = ['working', 'asking', 'done', 'asleep', 'idle']
for (const m of $$('.mb, .perch button')) {
  const b = m.querySelector<SVGElement>('.bot')!, rest = b.dataset.state!
  let i = -1
  m.addEventListener('pointerenter', (e) => { if ((e as PointerEvent).pointerType === 'mouse' && i < 0) b.dataset.state = 'working' })
  m.addEventListener('pointerleave', () => { i = -1; b.dataset.state = rest })
  m.addEventListener('click', () => { i = (i + 1) % MOODS.length; if (b.dataset.state === MOODS[i]) i = (i + 1) % MOODS.length; b.dataset.state = MOODS[i] })
}

// proof: the points are ticked one after the other, again and again while somebody looks
const proof = $('#proof')!, wren = proof.querySelector<SVGElement>('.chk0 .bot')!
let at = 0, going: ReturnType<typeof setInterval> | undefined
const prove = () => { at = (at + 1) % 9; proof.dataset.n = String(Math.min(4, at)); wren.dataset.state = at >= 4 ? 'done' : 'working' }
if (calm) proof.dataset.n = '4'
else watch(proof, (on) => { clearInterval(going); if (on) going = setInterval(prove, 1050) })

// the message on the phone, and the copy that comes back
const tg = $('#tg')!, first = tg.innerHTML
tg.addEventListener('click', (e) => { const b = (e.target as Element).closest('button'); if (!b) return; const yes = b.textContent !== 'No'; tg.innerHTML = `<p>${yes ? 'Sent. I will tell you when Kavya answers.' : 'Then I leave it. The draft is kept.'}</p>`; tg.dataset.said = yes ? 'yes' : 'no'; setTimeout(() => { tg.innerHTML = first; delete tg.dataset.said }, 3200) })
const undo = $('#undo')!, ub = undo.querySelector('button')!
ub.addEventListener('click', () => { const b = undo.classList.toggle('back'); ub.querySelector('span')!.textContent = b ? 'Change it again' : 'Put it back' })

// the night passes while the page is scrolled through it
const night = $('#night')!
let due = false
const pass = () => { due = false; const r = night.getBoundingClientRect(), q = Math.max(0, Math.min(1, (innerHeight * 0.82 - r.top) / (r.height * 0.9))); night.style.setProperty('--q', q.toFixed(4)); $$('.nt li', night).forEach((l, i, a) => { l.classList.toggle('on', q >= (i / (a.length - 1)) * 0.97) }) }
const soon = () => { if (!due) { due = true; requestAnimationFrame(pass) } }
addEventListener('scroll', soon, { passive: true }); addEventListener('resize', soon); pass()

// the bar on top gets a ground once the page moves
const bar = () => document.body.classList.toggle('down', scrollY > 24)
addEventListener('scroll', bar, { passive: true }); bar()
run({ gaze: '#team,.perch,.fsc,#wait' })
