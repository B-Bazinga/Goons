import { bot, fromJob, MOODS, type State } from '../../src/ui/bots/goons'
import { $, $$ } from './kit'

/** Describe a job, get a goon, change anything about it. The same thing the app does on its Goons page. */
export function maker(root: HTMLElement) {
  const box = $('#mk-bot', root)!, inp = $<HTMLInputElement>('#mk-in', root)!
  let turn = 0, b: ReturnType<typeof fromJob> & { wear?: string }, st: State = 'idle', late: ReturnType<typeof setTimeout>, back: ReturnType<typeof setTimeout>
  const size = () => (innerWidth < 760 ? 220 : 300)
  function show(move = false) {
    box.innerHTML = bot({ kind: b.kind, color: b.color, hat: b.hat, wear: b.wear, face: b.face, seed: b.seed, tempo: b.tempo, name: b.name, size: size(), state: st })
    $('#mk-name', root)!.textContent = b.name; $('#mk-role', root)!.textContent = b.job; $('#mk-line', root)!.textContent = `“${b.line}”`
    if (move) { const s = box.firstElementChild as SVGElement; s.dataset.state = 'working'; clearTimeout(back); back = setTimeout(() => { s.dataset.state = st }, 1700) }
    for (const g of $$('[data-mk]', root)) for (const c of g.children) { const k = g.dataset.mk as 'kind', v = (c as HTMLElement).dataset.v!; c.setAttribute('aria-pressed', String((b[k] || 'none') === v)) }
    for (const c of $$('[data-st]', root)) c.setAttribute('aria-pressed', String(c.dataset.st === st))
  }
  /** each choice shows what it would look like on this goon */
  function small() { for (const g of $$('[data-mk]', root)) for (const c of g.children as HTMLCollectionOf<HTMLElement>) c.innerHTML = g.dataset.mk === 'color' ? `<i class="dot" data-c="${c.dataset.v}"></i>` : bot({ kind: b.kind, color: b.color, face: b.face, hat: g.dataset.mk === 'kind' ? 'none' : b.hat, seed: 3, size: 46, [g.dataset.mk!]: c.dataset.v }) }
  const fresh = () => { b = fromJob(inp.value || 'Anything', turn); small(); show(true) }
  inp.addEventListener('input', () => { turn = 0; clearTimeout(late); late = setTimeout(fresh, 260) })
  root.addEventListener('click', (e) => {
    const c = (e.target as Element).closest<HTMLElement>('button'); if (!c) return
    if (c.id === 'mk-dice') { turn++; fresh() }
    else if (c.dataset.job) { inp.value = c.dataset.job; turn = 0; fresh() }
    else if (c.dataset.st) { st = c.dataset.st as State; clearTimeout(back); (box.firstElementChild as SVGElement).dataset.state = st; for (const x of $$('[data-st]', root)) x.setAttribute('aria-pressed', String(x === c)) }
    else if (c.dataset.v) { const k = c.parentElement!.dataset.mk as 'kind'; b[k] = c.dataset.v; const m = MOODS.find((x) => x[0] === b.face); if (m) b.line = m[1]; small(); show() }
  })
  fresh()
}
