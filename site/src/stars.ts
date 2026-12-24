import { REPO } from './config'
import { $$, calm, el } from './kit'

/** One number for the whole page. It is asked for when the page opens and every two minutes while somebody looks. GitHub allows 60 questions an hour, so the answer is shared between tabs. */
const KEY = 'goons stars', FRESH = 2 * 60000, BACK = 15000, AGAIN = [0, 3, 8, 20, 45, 75]
interface Seen { n: number | null; at: number }
let seen: Seen = { n: null, at: 0 }, asking = false, rest = 0, went = false, later: ReturnType<typeof setTimeout>[] = []
const recall = () => { try { const s = JSON.parse(localStorage.getItem(KEY) || 'null') as Seen | null; if (s && s.at > seen.at) { seen = s; show() } } catch { /* storage is off */ } }
async function ask(age: number) {
  recall()
  if (asking || document.hidden || Date.now() < rest || Date.now() - seen.at < age) return
  asking = true
  let n: number | null = null
  try { const r = await fetch(`https://api.github.com/repos/${REPO}`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' }); if (r.ok) n = ((await r.json()) as { stargazers_count: number }).stargazers_count; else if (r.status === 404) n = 0; else rest = Number(r.headers.get('x-ratelimit-remaining')) === 0 ? Number(r.headers.get('x-ratelimit-reset')) * 1000 : Date.now() + 60000 } catch { /* no connection: keep the last number */ }
  asking = false
  if (n === null) return
  seen = { n, at: Date.now() }; show()
  try { localStorage.setItem(KEY, JSON.stringify(seen)) } catch { /* storage is off */ }
}
const shown = new WeakMap<Element, number>()
/** counts up from where it was; the star fills along with it and sparks fly at the end */
function show() {
  const to = seen.n
  if (to === null) return
  for (const a of $$('.gst')) {
    const from = shown.get(a) ?? 0, num = a.querySelector<HTMLElement>('.gn')!, fill = a.querySelector<HTMLElement>('.s1')!
    a.setAttribute('aria-label', `Goons on GitHub, ${to} ${to === 1 ? 'star' : 'stars'}`); num.hidden = false
    if (shown.get(a) === to) continue
    shown.set(a, to)
    const ms = calm || !to ? 0 : 1100, t0 = performance.now(), end = () => { num.textContent = to.toLocaleString('en-GB'); fill.style.setProperty('--f', to ? '100%' : '0%'); if (to && to > from) spark(a) }
    if (!ms) { end(); continue }
    const go = (t: number) => { const q = Math.min(1, (t - t0) / ms), k = 1 - (1 - q) ** 3; num.textContent = Math.round(from + (to - from) * k).toLocaleString('en-GB'); fill.style.setProperty('--f', `${k * 100}%`); if (q < 1) requestAnimationFrame(go); else end() }
    requestAnimationFrame(go)
  }
}
function spark(a: Element) { if (calm) return; const s = a.querySelector('.sw0')!, l = Array.from({ length: 7 }, (_, i) => el(`<i class="spk" style="--a:${i * 51}deg"></i>`)); s.append(...l); s.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'cubic-bezier(.3,1.6,.5,1)' }); setTimeout(() => l.forEach((x) => { x.remove() }), 800) }
function back() { if (document.hidden) return; if (!went) { void ask(BACK); return } went = false; later.forEach(clearTimeout); later = AGAIN.map((s) => setTimeout(() => void ask(0), s * 1000)) }
export function stars() {
  for (const a of $$('.gst')) { a.addEventListener('click', () => { went = true }); a.addEventListener('auxclick', () => { went = true }) }
  void ask(FRESH); setInterval(() => void ask(FRESH), 30000)
  document.addEventListener('visibilitychange', back); addEventListener('focus', back); window.addEventListener('storage', (e) => { if (e.key === KEY) recall() })
}
