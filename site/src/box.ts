/**
 * The signal box. A small railway runs in it: three goons carry jobs over the AI plans, a plan runs dry,
 * the points switch, and the next one takes over. Everything in it can be touched.
 */
import { crew, type State } from '../../src/ui/bots/goons'
import { calm, el } from './kit'
import { flap, type Board } from './flap'

interface Plan { name: string; col: string; used: number; on: boolean; /** it rests here, and what is left stays yours */ cap: number; /** 0 small, 1 middle, 2 large */ model: number; /** full again at this minute */ again: number; /** the needle: where it is and how fast it moves */ at: number; v: number; every: number }
interface Train { who: string; lane: number; y: number; p: number; job: string; asks: boolean; left: number; state: 'run' | 'ask' | 'check' | 'done' | 'no' | 'kept'; passed: boolean; wait: number; el: HTMLElement; trail: [number, number][] }
type Way = 'free' | 'ask' | 'never'
const JOBS: Record<string, [string, boolean][]> = { Rivet: [['PAY BUTTON', false], ['SLOW PAGE', false], ['BROKEN LINK', false]], Wren: [['LAMP PRICES', false], ['TRAIN TO GOA', false], ['WHICH PRINTER', false]], Pip: [['MAIL TO KAVYA', true], ['INVITATIONS', true], ['PRICE REQUEST', true]] }
const SPEED = [0, 5, 12, 30], SAYS = ['Stopped', 'Walking', 'Running', 'Flying'], OUT = '#C2243B', DONE = 0.86, GATE = 0.55
const MODELS = ['Small', 'Middle', 'Large'], THIRST = [0.45, 1, 2.3], TOLD = ['quick, and light on the plan', 'a bit of both', 'thinks harder, and the needle climbs faster']
const two = (n: number) => String(Math.floor(n)).padStart(2, '0'), hm = (m: number) => `${two((m / 60) % 24)}:${two(m % 60)}`

export function box(root: HTMLElement) {
  const $ = <T extends Element = HTMLElement>(q: string) => root.querySelector<T>(q)!, $$ = <T extends Element = HTMLElement>(q: string) => [...root.querySelectorAll<T>(q)]
  const plans: Plan[] = [
    { name: 'Claude', col: '#5B84F0', used: 0.86, on: true, cap: 1, model: 1, again: 19 * 60, at: 0, v: 0, every: 300 },
    { name: 'ChatGPT', col: '#2FA76A', used: 0.22, on: true, cap: 0.9, model: 1, again: 20 * 60 + 30, at: 0, v: 0, every: 300 },
    { name: 'Gemini', col: '#CB62BC', used: 0.58, on: true, cap: 0.8, model: 0, again: 24 * 60, at: 0, v: 0, every: 1440 },
  ]
  const rules: Record<string, Way> = { read: 'free', send: 'ask', secret: 'never' }
  let now = 14 * 60 + 2, speed = 1, last = 0, seen = false, active = 0, done = 0, held = false, hush = 0
  const say = (t: string, ms = 5200) => { $('#bsay').textContent = t; hush = performance.now() + ms }

  // ------------------------------------------------------------ sound, only if somebody wants it
  let ear: AudioContext | undefined
  const click = (f = 900, long = 0.03, loud = 0.05) => { if (!ear) return; const o = ear.createOscillator(), g = ear.createGain(), t = ear.currentTime; o.type = 'square'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f / 4, t + long); g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.0001, t + long); o.connect(g).connect(ear.destination); o.start(t); o.stop(t + long) }
  const bell = () => { if (!ear) return; for (const [f, d] of [[1320, 0], [1760, 0.09]] as const) { const o = ear.createOscillator(), g = ear.createGain(), t = ear.currentTime + d; o.frequency.value = f; g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7); o.connect(g).connect(ear.destination); o.start(t); o.stop(t + 0.7) } }
  $('#bear').addEventListener('click', (e) => { const b = e.currentTarget as HTMLElement; if (ear) { void ear.close(); ear = undefined } else { ear = new AudioContext(); bell() } b.setAttribute('aria-pressed', String(!!ear)); b.querySelector('span')!.textContent = ear ? 'Sound on' : 'Sound off' })

  // ------------------------------------------------------------ the track
  const field = $('#track'), svg = $<SVGSVGElement>('#rails'), LANES = 4
  let W = 0, H = 0, x0 = 0, x1 = 0, slim = false
  const y = (l: number) => (H / LANES) * (l + 0.5), x = (p: number) => x0 + (x1 - x0) * p
  function lay() {
    W = field.clientWidth; H = field.clientHeight; slim = innerWidth <= 640; x0 = slim ? 26 : 128; x1 = W - (slim ? 26 : 64)
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`)
    const rail = (l: number) => `<g class="rl" data-l="${l}" style="--c:${plans[l - 1]!.col}"><path class="sl0" d="M${x0 - 14} ${y(l)}H${x1 + 14}"/><path class="on" d="M${x0 - 14} ${y(l)}H${x1 + 14}"/></g>`
    // the points: where a train can cross to the next track
    const cross = [0.2, 0.42, 0.68].flatMap((p) => [1, 2].map((l) => `<path class="px" d="M${x(p) - 34} ${y(l)}L${x(p) + 34} ${y(l + 1)}"/>`)).join('')
    svg.innerHTML = `<rect class="yu" x="${slim ? 6 : 10}" y="${y(0) - H / LANES / 2 + 8}" width="${W - (slim ? 12 : 20)}" height="${H / LANES - 14}" rx="9"/><path class="gate" d="M${x(GATE) - 40} ${y(1)}L${x(GATE)} ${y(0)}H${x(GATE) + 30}L${x(GATE) + 70} ${y(1)}"/>${cross}${[1, 2, 3].map(rail).join('')}<g id="trails"></g><path class="chk" d="M${x(DONE)} ${y(1) - 24}V${y(3) + 12}"/>`
    for (const [i, e] of $$('.ln0').entries()) e.style.top = `${y(i)}px`
    $('.lc').style.left = `${x(DONE)}px`
  }
  const trains: Train[] = Object.keys(JOBS).map((who, i) => { const e = el(`<div class="tr0" data-who="${who}"><span class="tq" hidden>!</span>${crew(who, { size: 74, state: 'working' })}</div>`); field.append(e); return { who, lane: 1, y: 1, p: [0.34, 0.02, 0.17][i]!, job: JOBS[who]![0]![0], asks: JOBS[who]![0]![1], left: 0, state: 'run', passed: false, wait: 0, el: e, trail: [] } as Train })
  const mood = (t: Train, s: State) => { const b = t.el.querySelector<SVGElement>('.bot')!; if (b.dataset.state !== s) b.dataset.state = s }
  function depart(t: Train) { const l = JOBS[t.who]!; t.left = (t.left + 1) % l.length; t.job = l[t.left]![0]; t.asks = l[t.left]![1]; t.p = -0.02; t.passed = false; t.state = 'run'; t.lane = active + 1 || t.lane; t.y = t.lane; t.trail = []; t.el.style.opacity = '1'; write() }

  // ------------------------------------------------------------ the board
  const slimBoard = innerWidth <= 640, board: Board = flap($('#board'), slimBoard ? [5, 13, 7] : [5, 15, 7, 8], 4)
  let shown = ''
  /** when the first plan that is still in will be full again */
  const until = () => { const l = plans.filter((p) => p.on).map((p) => p.again); return l.length ? hm(Math.min(...l)) : '' }
  function write() { plans.forEach((p, i) => { $(`[data-plan="${i}"] .lvt`).textContent = p.on ? 'Take out' : 'Put in' }); turns();
    const rows = trains.map((t) => [hm(now), t.job, t.state === 'ask' ? 'YOU' : t.state === 'check' ? 'WREN' : t.state === 'kept' ? 'KEPT' : t.state === 'no' ? '' : plans[t.lane - 1]?.name || '', { run: 'RUNNING', ask: 'ASKS YOU', check: 'CHECKING', done: 'DONE', no: 'NOT DONE', kept: until() ? `TO ${until()}` : 'WAITING' }[t.state]])
    rows.push(['TODAY', `${done} DONE`, '', rows.some((r) => r[3] === 'ASKS YOU') ? 'WAITING' : 'ALL GOOD'])
    const k = JSON.stringify(rows.map((r) => r.slice(1)))
    if (k === shown) { board.put(3, 0, 'TODAY'); return }
    shown = k; rows.forEach((r, i) => { r.forEach((c, n) => { board.put(i, n, c, () => click(1500, 0.012, 0.012)) }) })
  }

  // ------------------------------------------------------------ what happens as time goes by
  const usable = (p: Plan) => p.on && p.used < p.cap - 0.001
  /** which plan goes first, second and third */
  const order = [0, 1, 2]
  function plan() {
    const was = active; active = order.find((i) => usable(plans[i]!)) ?? -1
    if (was === active) return
    const a = plans[active], b = plans[was]
    click(420, 0.09, 0.09)
    if (!a) say(until() ? `Every plan rests. The jobs keep their places until ${until()}.` : 'You took every plan out. The jobs keep their places until you put one back.')
    else if (b && !usable(b)) say(`${b.name} ${!b.on ? 'steps out' : b.used >= 1 ? 'is used up' : 'stops at its marker, the rest stays yours'}. ${a.name} steps in and carries on from the same place.`)
    else say(`${a.name} is back and takes over again.`)
    for (const t of trains) if (t.state === 'run' || t.state === 'kept') { if (a) { t.lane = active + 1; t.state = 'run' } else t.state = 'kept' }
  }
  function step(min: number) {
    now += min
    for (const p of plans) if (now >= p.again) { p.again += p.every; if (p.used > 0.3) { p.used = 0; if (p.on) say(`${hm(now)}. ${p.name} is full again.`) } }
    const go = trains.filter((t) => t.state === 'run' && t.p > 0)
    if (active >= 0) plans[active]!.used = Math.min(1, plans[active]!.used + min * 0.0015 * go.length * THIRST[plans[active]!.model]!)
    for (const p of plans) if (p.used > 0.998) p.used = 1
    plan()
    for (const t of trains) {
      if (t.state === 'run') {
        t.p += min * 0.0145 * (t.who === 'Rivet' ? 0.9 : t.who === 'Pip' ? 1.06 : 1)
        if (t.asks && !t.passed && t.p >= GATE) {
          t.p = GATE
          const need = rules.read === 'never' || rules.send === 'never' ? 'never' : rules.read === 'ask' || rules.send === 'ask' ? 'ask' : 'free'
          if (need === 'free') t.passed = true
          else if (need === 'ask') { t.state = 'ask'; t.lane = 0; say(`Pip wants to send a mail. Only you have the key.`, 9000); bell() }
          else { t.state = 'no'; t.wait = 14; say('That lever says never. So Pip stops, and tells you why.') }
        }
        if (t.p >= DONE) { t.p = DONE; t.state = 'check'; t.wait = 9 }
      } else if (t.state === 'check') { t.wait -= min; if (t.wait <= 0) { t.state = 'done'; t.wait = 8; done++; bell() } }
      else if (t.state === 'done') { t.wait -= min; t.p += min * 0.012; if (t.wait <= 0) depart(t) }
      else if (t.state === 'no') { t.wait -= min; if (t.wait <= 0) depart(t) }
    }
  }

  // ------------------------------------------------------------ drawing one moment
  const lock = { rot: 0, ins: 0, up: 0, v: 0, drag: -1, turning: false, till: 0, tick: 0 }, KEY = $<SVGElement>('#lkey'), BARREL = $<SVGElement>('#lbar'), SHACKLE = $<SVGElement>('#lsh'), HOW = $<SVGElement>('#lhow'), padlock = $('#padlock')
  const hands = { h: $<SVGElement>('#hh'), m: $<SVGElement>('#hm'), s: $<SVGElement>('#hs') }, lamp = $('#lamp'), word = $('#lampw')
  const needles = $$<SVGElement>('.ndl'), reads = $$('.dread'), dials = $$('.dial')
  let light = ''
  function draw(t: number, dt: number) {
    hands.h.setAttribute('transform', `rotate(${(now / 2) % 360})`); hands.m.setAttribute('transform', `rotate(${(now * 6) % 360})`)
    // the station clock's second hand waits a moment at the top of every turn
    const s = ((t / 1000) % 6) / 5.6; hands.s.setAttribute('transform', `rotate(${speed ? Math.min(1, s) * 360 : 0})`)
    plans.forEach((p, i) => {
      const to = p.on ? p.used : 0; p.v += ((to - p.at) * 60 - p.v * 7) * dt; p.at += p.v * dt
      if (calm) p.at = to
      needles[i]!.setAttribute('transform', `rotate(${-120 + Math.max(-0.03, Math.min(1.04, p.at)) * 240})`)
      const w = !p.on ? 'Resting' : p.used >= 1 ? `Full at ${hm(p.again)}` : p.used >= p.cap - 0.001 ? 'The rest is yours' : `${Math.round(p.used * 100)}% used`
      if (reads[i]!.textContent !== w) { reads[i]!.textContent = w; dials[i]!.setAttribute('aria-valuenow', String(Math.round(p.used * 100))); dials[i]!.setAttribute('aria-valuetext', w) }
      dials[i]!.dataset.z = p.used >= 1 ? 'out' : p.used >= 0.7 ? 'near' : 'ok'
    })
    for (const r of $$<SVGElement>('.rl')) { const i = +r.dataset.l! - 1; r.dataset.on = i === active ? '1' : usable(plans[i]!) ? '' : 'x' }
    const paths: string[] = []
    for (const q of trains) {
      const back = q.state === 'ask' ? 0 : q.lane; q.y += (back - q.y) * Math.min(1, dt * (calm ? 60 : 4.2))
      const X = x(q.p), Y = y(q.y), tilt = calm ? 0 : Math.max(-14, Math.min(14, (back - q.y) * 16))
      q.el.style.transform = `translate(${X.toFixed(1)}px, ${(Y - (slim ? 27 : 37)).toFixed(1)}px) translateX(-50%) rotate(${tilt.toFixed(1)}deg)`
      if (q.state === 'done') q.el.style.opacity = String(Math.max(0, Math.min(1, q.wait / 3)))
      if (q.state === 'no') q.el.style.opacity = String(Math.max(0.0, Math.min(1, q.wait / 4)))
      const l = q.trail.at(-1); if (!l || Math.abs(l[0] - X) > 5 || Math.abs(l[1] - Y) > 3) { q.trail.push([X, Y]); if (q.trail.length > 46) q.trail.shift() }
      if (q.trail.length > 1) paths.push(`<path d="M${q.trail.map((p) => `${p[0].toFixed(0)} ${p[1].toFixed(0)}`).join('L')}" style="stroke:${q.state === 'ask' ? '#F0643A' : plans[Math.max(0, q.lane - 1)]!.col};opacity:${q.state === 'done' || q.state === 'no' ? 0.25 : 0.9}"/>`)
      mood(q, q.state === 'ask' ? 'asking' : q.state === 'check' ? 'idle' : q.state === 'done' ? 'done' : q.state === 'no' ? 'stopped' : q.state === 'kept' || !speed ? 'asleep' : 'working')
    }
    $('#trails').innerHTML = paths.join('')
    const ask = trains.some((q) => q.state === 'ask'), l = ask ? 'call' : active >= 0 && speed ? 'working' : 'quiet', w = ask ? 'You are needed' : active < 0 ? 'Everybody rests' : speed ? 'Line clear' : 'Time stands still'
    const isOpen = t < lock.till, says = isOpen ? 'Open, once' : w
    if (light + word.textContent !== l + says) { light = l; lamp.dataset.state = l; word.textContent = says; padlock.toggleAttribute('data-on', ask); $<HTMLButtonElement>('#yes').disabled = $<HTMLButtonElement>('#nope').disabled = !ask }
    // the key hangs on its hook, goes in when somebody asks, turns, and the shackle jumps up
    const near = (a: number, b: number, k: number) => (calm ? b : a + (b - a) * Math.min(1, dt * k))
    lock.ins = near(lock.ins, ask || isOpen || lock.rot > 4 ? 1 : 0, 7); if (lock.ins > 0.995) lock.ins = 1; else if (lock.ins < 0.005) lock.ins = 0
    lock.rot = near(lock.rot, lock.drag >= 0 ? lock.drag : isOpen || (lock.turning && lock.ins > 0.94) ? 90 : 0, lock.drag >= 0 ? 26 : lock.turning ? 8 : 11)
    if (Math.floor(lock.rot / 15) !== lock.tick) { lock.tick = Math.floor(lock.rot / 15); click(1900, 0.014, 0.05) }
    if (lock.turning && lock.rot > 84) unlock()
    lock.v += ((isOpen ? 1 : 0) - lock.up) * 420 * dt - lock.v * 17 * dt; lock.up = calm ? (isOpen ? 1 : 0) : Math.max(0, lock.up + lock.v * dt)
    const e = lock.ins * lock.ins * (3 - 2 * lock.ins), wob = ask && !calm && lock.drag < 0 && !lock.turning && lock.ins === 1 ? Math.max(0, Math.sin(t / 260)) * Math.sin(t / 55) * 5 : 0, r = lock.rot + wob
    KEY.setAttribute('transform', `translate(${(98 * (1 - e)).toFixed(1)} ${(-46 + 98 * e - Math.sin(e * Math.PI) * 26).toFixed(1)}) rotate(${(90 * (1 - e) + r).toFixed(1)})`)
    KEY.style.setProperty('--b', String(Math.max(0, 1 - Math.max(0, e - 0.45) / 0.55)))
    BARREL.setAttribute('transform', `translate(0 52) rotate(${r.toFixed(1)})`)
    SHACKLE.setAttribute('transform', `translate(0 ${(-13 * lock.up).toFixed(1)}) rotate(${(-17 * lock.up).toFixed(1)} -42 6)`)
    HOW.style.stroke = isOpen ? '#FFF3CF' : ''; HOW.style.strokeDasharray = `${((lock.rot / 90) * 100).toFixed(1)} 200`
    if (t > hush && $('#bsay').dataset.idle !== '1') { $('#bsay').dataset.idle = '1'; $('#bsay').textContent = ask ? 'Pip waits for you. The others go on.' : 'Pull a lever, drag a needle or a brass marker, or turn the clock.' } else if (t < hush) $('#bsay').dataset.idle = ''
  }

  // ------------------------------------------------------------ the lock opens for one step, and shuts again
  function unlock() {
    const t = trains.find((q) => q.state === 'ask'); lock.turning = false; lock.drag = -1; if (!t) return
    t.state = active >= 0 ? 'run' : 'kept'; t.passed = true; t.lane = Math.max(1, active + 1); lock.till = performance.now() + 1900
    padlock.classList.remove('sent'); void padlock.offsetWidth; padlock.classList.add('sent'); click(300, 0.12, 0.16); setTimeout(() => click(180, 0.1, 0.12), 1950)
    say('Click. One mail goes out, and only that one. Then it locks again.'); write()
  }
  const rattle = (words: string) => { padlock.classList.remove('no'); void padlock.offsetWidth; padlock.classList.add('no'); click(140, 0.09, 0.1); say(words) }

  // ------------------------------------------------------------ hands on
  root.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button'); if (!b) return
    const d = b.dataset
    if (d.plan) { const p = plans[+d.plan]!; p.on = !p.on; if (p.on && p.used >= 1) p.used = 0.08; b.setAttribute('aria-pressed', String(!p.on)); click(260, 0.12, 0.12); const was = active; plan(); if (was === active) say(p.on ? `${p.name} is ready again, behind ${plans[active]?.name || 'the others'}.` : `${p.name} steps out. It had nothing to do right now.`); write() }
    if (d.rule === 'secret') { b.classList.remove('sh0'); void b.offsetWidth; b.classList.add('sh0'); click(120, 0.16, 0.14); say('Bolted. No goon and no message can pull this one. You cannot either.') }
    else if (d.rule) { const l: Way[] = ['free', 'ask', 'never'], w = l[(l.indexOf(rules[d.rule]!) + 1) % 3]!; rules[d.rule] = w; b.dataset.w = w; b.querySelector('em')!.textContent = { free: 'Free', ask: 'Ask me', never: 'Never' }[w]; b.setAttribute('aria-label', `${b.dataset.name}: ${b.querySelector('em')!.textContent}`); click(260, 0.12, 0.12); say({ free: `${d.name}: they just do it.`, ask: `${d.name}: they come to you first.`, never: `${d.name}: not at all, whoever asks.` }[w]) }
    if (b.id === 'yes' || b.id === 'nope') { const t = trains.find((q) => q.state === 'ask'); if (!t) return; if (b.id === 'yes') lock.turning = true; else { lock.turning = false; t.state = 'no'; t.lane = 1; t.wait = 12; rattle('You said no. The lock stays shut, nothing was sent, and the draft is kept.'); write() } }
    if (d.first) { const n = +d.first, p = plans[n]!; order.splice(order.indexOf(n), 1); order.unshift(n); click(500, 0.08, 0.1); plan(); say(usable(p) ? `${p.name} goes first now. The jobs move over without starting again.` : `${p.name} goes first, as soon as it has something left.`); write() }
    if (d.model) big(+d.model, (plans[+d.model]!.model + 1) % 3)
    if (b.id === 'hour') { const until = now + 60; const run = () => { step(4); write(); if (now < until) setTimeout(run, 28) }; run(); say('An hour goes by.', 1600) }
    if (d.speed) { speed = +d.speed; knob() }
    if (b.id === 'knob') { speed = (speed + 1) % 4; knob() }
  })
  function knob() { $('#knob').style.setProperty('--a', `${-60 + speed * 40}deg`); $('#knob').setAttribute('aria-label', `Speed: ${SAYS[speed]}. Press for the next one`); for (const x of $$('[data-speed]')) x.setAttribute('aria-pressed', String(+x.dataset.speed! === speed)); click(800, 0.03, 0.07); write() }
  /** follows the pointer around the middle of something */
  const turn = (e: Element, on: (deg: number, first: boolean) => void, end = () => {}) => e.addEventListener('pointerdown', (ev) => {
    const p = ev as PointerEvent, r = e.getBoundingClientRect(), a = (q: PointerEvent) => (Math.atan2(q.clientX - r.left - r.width / 2, -(q.clientY - r.top - r.height / 2)) * 180) / Math.PI
    p.preventDefault(); e.setPointerCapture(p.pointerId); (e as HTMLElement).focus?.({ preventScroll: true }); held = true; on(a(p), true)
    const move = (q: Event) => on(a(q as PointerEvent), false), stop = () => { held = false; e.removeEventListener('pointermove', move); end() }
    e.addEventListener('pointermove', move); e.addEventListener('pointerup', stop, { once: true }); e.addEventListener('pointercancel', stop, { once: true })
  })
  let from = 0
  /** the number wheels: who goes first, second and third */
  function turns() { order.forEach((n, k) => { const b = $(`[data-first="${n}"]`); if (b.dataset.k === String(k)) return; b.dataset.k = String(k); b.style.setProperty('--k', String(k)); b.querySelector('em')!.textContent = k ? 'Put it first' : 'Goes first'; b.setAttribute('aria-label', k ? `${plans[n]!.name} is number ${k + 1}. Put it first` : `${plans[n]!.name} goes first`) }) }
  function big(i: number, m: number, told = true) { const p = plans[i]!, b = $(`[data-model="${i}"]`); p.model = m; b.style.setProperty('--a', `${-52 + m * 52}deg`); b.querySelector('em')!.textContent = MODELS[m]!; b.setAttribute('aria-label', `Model of ${p.name}: ${MODELS[m]}. Press for the next one`); if (told) { click(800, 0.03, 0.08); say(`${MODELS[m]} model for ${p.name}: ${TOLD[m]}.`) } }
  /** the brass marker: here the plan stops, so something stays for you */
  const cap = (i: number, v: number, told = true) => {
    const p = plans[i]!, c = $(`[data-cap="${i}"]`), was = p.cap; p.cap = Math.max(0.1, Math.min(1, Math.round(v * 20) / 20)); if (told && was === p.cap) return
    const a = -120 + p.cap * 240, q = (d: number) => { const r = (d * Math.PI) / 180; return `${(Math.sin(r) * 63).toFixed(1)} ${(-Math.cos(r) * 63).toFixed(1)}` }, n = Math.round(p.cap * 100)
    c.setAttribute('transform', `rotate(${a})`); c.setAttribute('aria-valuenow', String(n)); c.setAttribute('aria-valuetext', p.cap === 1 ? 'Uses all of it' : `Stops at ${n}%`)
    c.parentElement!.querySelector('.kept')!.setAttribute('d', p.cap === 1 ? '' : `M${q(a + 1)}A63 63 0 ${120 - a > 180 ? 1 : 0} 1 ${q(120)}`); $$('.dcap')[i]!.textContent = p.cap === 1 ? 'Uses all of it' : `${100 - n}% kept for you`
    if (!told) return
    click(1200, 0.02, 0.06); say(p.cap === 1 ? `${p.name} may use all of the plan.` : `${p.name} stops at ${n}%. The other ${100 - n}% stay yours.`); plan(); write()
  }
  turn($('#lhit'), (a, first) => {
    if (!trains.some((q) => q.state === 'ask')) { if (first) rattle(performance.now() < lock.till ? 'It is open already.' : 'Locked. The key goes in when a goon needs your yes.'); return }
    if (first) { from = a; lock.drag = Math.max(0, lock.rot); return }
    if (lock.drag < 0) return
    lock.drag = Math.max(0, Math.min(90, ((a - from + 540) % 360) - 180)); if (lock.drag > 82) unlock()
  }, () => { if (lock.drag > 4) say('Further. Turn it to the right until it clicks.'); lock.drag = -1 })
  turn($('#clock'), (a, first) => { if (first) { from = a; return } const d = ((a - from + 540) % 360) - 180; if (d > 0) { from = a; step(d / 6); write() } else if (d < -25) { from = a; say('Time only goes forward. Even for goons.') } })
  $('#clock').addEventListener('keydown', (e) => { if (['ArrowRight', 'ArrowUp'].includes((e as KeyboardEvent).key)) { e.preventDefault(); step(5); write() } })
  dials.forEach((d, i) => {
    const to = (v: number) => { const p = plans[i]!; p.used = Math.max(0, Math.min(1, v)); if (p.used > 0.985) p.used = 1; if (!p.on) { p.on = true; $(`[data-plan="${i}"]`).setAttribute('aria-pressed', 'false') } plan(); write() }
    turn(d, (a) => to((a + 120) / 240))
    const c = $(`[data-cap="${i}"]`), whole = d.querySelector('svg')!
    c.addEventListener('pointerdown', (ev) => {
      const e0 = ev as PointerEvent; e0.stopPropagation(); e0.preventDefault(); c.setPointerCapture(e0.pointerId); held = true; const r = whole.getBoundingClientRect()
      const move = (q: Event) => { const o = q as PointerEvent, a = (Math.atan2(o.clientX - r.left - r.width / 2, -(o.clientY - r.top - r.height / 2)) * 180) / Math.PI; cap(i, (a + 120) / 240) }, stop = () => { held = false; c.removeEventListener('pointermove', move) }
      c.addEventListener('pointermove', move); c.addEventListener('pointerup', stop, { once: true }); c.addEventListener('pointercancel', stop, { once: true })
    })
    c.addEventListener('keydown', (e) => { const k = (e as KeyboardEvent).key, by = k === 'ArrowUp' || k === 'ArrowRight' ? 0.05 : k === 'ArrowDown' || k === 'ArrowLeft' ? -0.05 : 0; e.stopPropagation(); if (by) { e.preventDefault(); cap(i, plans[i]!.cap + by) } })
    cap(i, plans[i]!.cap, false); big(i, plans[i]!.model, false)
    d.addEventListener('keydown', (e) => { const k = (e as KeyboardEvent).key, by = k === 'ArrowUp' || k === 'ArrowRight' ? 0.05 : k === 'ArrowDown' || k === 'ArrowLeft' ? -0.05 : 0; if (by) { e.preventDefault(); to(plans[i]!.used + by) } })
  })

  lay(); addEventListener('resize', lay); knob(); write()
  let wrote = 0
  const frame = (t: number) => {
    const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t
    if (seen && !document.hidden) { if (!held && speed) step(dt * SPEED[speed]!); draw(t, dt); if (t - wrote > 500) { wrote = t; write() } }
    if (seen) requestAnimationFrame(frame)
  }
  if (calm) speed = 0
  new IntersectionObserver((l) => { const on = l[0]!.isIntersecting; if (on && !seen) { seen = true; last = performance.now(); requestAnimationFrame(frame) } else if (!on) seen = false }).observe(root)
  Object.assign(root, { goons: { plans, trains, step: (m: number) => { step(m); write() } } })
}

// ---------------------------------------------------------------- how it is built
const dial = (i: number, name: string, logo: string) => {
  const tick = (k: number) => { const a = ((-120 + k * 24) * Math.PI) / 180, r = k % 5 ? 52 : 48, [s, c] = [Math.sin(a), -Math.cos(a)]; return `<path d="M${(s * r).toFixed(1)} ${(c * r).toFixed(1)}L${(s * 58).toFixed(1)} ${(c * 58).toFixed(1)}" stroke-width="${k % 5 ? 1.6 : 3}"/>` }
  const arc = (a: number, b: number) => { const p = (d: number) => { const r = (d * Math.PI) / 180; return `${(Math.sin(r) * 63).toFixed(1)} ${(-Math.cos(r) * 63).toFixed(1)}` }; return `M${p(a)}A63 63 0 ${b - a > 180 ? 1 : 0} 1 ${p(b)}` }
  return `<div class="un"><div class="dial" role="slider" tabindex="0" aria-label="${name}, how much is used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><svg viewBox="-84 -84 168 168"><circle r="82" class="bz"/><circle r="74" class="fc"/><path d="${arc(-120, 48)}" class="zn" stroke="#2F5BD0"/><path d="${arc(50, 104)}" class="zn" stroke="#E2A400"/><path d="${arc(106, 120)}" class="zn" stroke="${OUT}"/><g class="tk">${Array.from({ length: 11 }, (_, k) => tick(k)).join('')}</g><text y="40" class="dl0">USED</text><g class="ndl"><path d="M-3.500 14L0-55L3.500 14Z"/><circle r="8"/><circle r="3" class="pin"/></g><path class="kept"/><g class="cap" data-cap="${i}" tabindex="0" role="slider" aria-label="${name}, where it stops" aria-valuemin="10" aria-valuemax="100" aria-valuenow="100"><circle cy="-73" r="17" class="cph"/><path class="cpt" d="M0-54L-9-68V-82A3 3 0 0 1-6-85H6A3 3 0 0 1 9-82V-68Z"/><path class="cpl" d="M-3.500-80V-72M0-80V-72M3.500-80V-72"/></g><path d="M-52-46A70 70 0 0 1 40-57A90 90 0 0 0-52-46Z" class="gls0"/></svg></div><div class="nmr"><b class="dn">${logo}${name}</b><span class="dread"></span><span class="dcap"></span></div>
<button class="lv" data-plan="${i}" aria-pressed="false" aria-label="Take ${name} out"><span class="sl"><span class="gr"></span></span><span class="lvt">Take out</span></button>
<div class="ctl"><button class="mdl" data-model="${i}"><i></i><span><b>Model</b><em></em></span></button><button class="fst" data-first="${i}"><i><u>1<br>2<br>3</u></i><span><b>Order</b><em></em></span></button></div></div>`
}
const arm = (id: string, name: string, w: Way, words: string) => `<button class="sm" data-rule="${id}" data-name="${name}" data-w="${w}" aria-label="${name}: ${words}"><svg viewBox="-17 0 110 150" aria-hidden="true"><path class="pst" d="M34 146V16"/><circle class="knb" cx="34" cy="12" r="7"/><g class="arm"><path d="M22 28H96L88 40L96 52H22Z"/><path class="arb" d="M76 28V52"/><circle cx="22" cy="40" r="12"/></g><path class="bas" d="M14 146H56"/></svg><b>${name}</b><em>${words}</em></button>`
export const boxHtml = (logos: string[]) => {
  const ticks = Array.from({ length: 60 }, (_, i) => `<path d="M0-${i % 5 ? 85 : 78}V-90" stroke-width="${i % 5 ? 2.4 : 6}" transform="rotate(${i * 6})"/>`).join('')
  return `<div class="bx" id="bx">
<div class="m1"><div class="fh"><span>Time</span><span>Job</span><span>With</span><span class="wd">State</span></div><div id="board" role="img" aria-label="Departure board: every job, who works on it and how it stands"></div></div>
<div class="m2"><div class="clk" id="clock" tabindex="0" role="slider" aria-label="The clock. Turn it to let time pass" aria-valuetext="A station clock"><svg viewBox="-110 -110 220 220"><defs><radialGradient id="cf" cy=".4"><stop stop-color="#FFFEF8"/><stop offset="1" stop-color="#E4DFCD"/></radialGradient></defs><circle r="106" class="rim"/><circle r="97" fill="url(#cf)"/><g stroke="#16211B">${ticks}</g><g id="hh"><path d="M0 18V-52" stroke="#16211B" stroke-width="10"/></g><g id="hm"><path d="M0 20V-76" stroke="#16211B" stroke-width="7"/></g><g id="hs"><path d="M0 26V-58" stroke="#B98518" stroke-width="3"/><circle cy="-62" r="8" fill="#B98518"/></g><circle r="7" fill="#16211B"/></svg></div>
<div class="spd"><button id="knob"><i></i></button><div>${SAYS.map((s, i) => `<button data-speed="${i}">${s}</button>`).join('')}</div><button id="hour">Skip an hour</button></div></div>
<div class="m5"><div class="lw"><div class="lamp0"><div id="lamp" data-state="working"><i></i></div></div><b id="lampw">Line clear</b></div>
<div id="padlock"><svg viewBox="-90 -118 224 246" role="img" aria-label="A padlock. It opens for one step when you turn the key"><defs><linearGradient id="lb" x2="1" y2="1"><stop stop-color="#F6DA92"/><stop offset=".42" stop-color="#D2A03F"/><stop offset="1" stop-color="#8A6420"/></linearGradient><linearGradient id="lst"><stop stop-color="#8E9A94"/><stop offset=".3" stop-color="#F1F5F2"/><stop offset=".62" stop-color="#A9B4AE"/><stop offset="1" stop-color="#5F6B65"/></linearGradient><radialGradient id="lcy" cy=".3"><stop stop-color="#FFF3CF"/><stop offset="1" stop-color="#B98A2E"/></radialGradient></defs>
<g class="hook"><circle cx="98" cy="-84" r="8"/><path d="M98-84V-50"/></g>
<g id="lmail"><rect x="-27" y="-18" width="54" height="37" rx="5"/><path d="M-25-14L0 5L25-14"/></g>
<g id="lsh"><path class="s1" d="M-42 22V-44A42 42 0 0 1 42-44V6"/><path class="s2" d="M-42 22V-44A42 42 0 0 1 42-44V6"/><path class="s3" d="M-46-6V-44A46 46 0 0 1-12-86"/></g>
<g class="lbd"><rect x="-74" y="-10" width="148" height="126" rx="24" fill="#5E4313"/><rect x="-74" y="-14" width="148" height="124" rx="24" fill="url(#lb)"/><rect x="-66" y="-6" width="132" height="108" rx="18" class="rm1"/><path class="shn" d="M-50 1H28"/>${[[-55, 5], [55, 5], [-55, 91], [55, 91]].map(([a, b]) => `<circle cx="${a}" cy="${b}" r="4" class="rvt"/>`).join('')}<circle cy="52" r="41" class="slt"/><path id="lhow" pathLength="100" d="M0 11A41 41 0 0 1 41 52"/></g>
<g id="lbar" transform="translate(0 52)"><circle r="33" fill="#4A3510"/><circle r="31" fill="url(#lcy)"/><path class="khl" d="M-7.500-4A8.500 8.500 0 1 1 7.500-4L5 17H-5Z"/></g>
<g id="lkey" transform="translate(98 -46) rotate(90)"><g class="bld"><path d="M12-5H74L80 0L74 6H66V14H58V6H52V11H45V6H12Z"/><path class="grv" d="M18 0H70"/></g><path class="bow" fill-rule="evenodd" d="M0-34C16-34 22-24 22-14C22-7 17-6 17 0C17 6 22 7 22 14C22 24 16 34 0 34C-16 34-22 24-22 14C-22 7-17 6-17 0C-17-6-22-7-22-14C-22-24-16-34 0-34ZM0-22A7 7 0 0 0-7-15V15A7 7 0 0 0 7 15V-15A7 7 0 0 0 0-22Z"/><circle class="hub" r="10"/></g>
<circle id="lhit" cy="52" r="46"/></svg></div>
<div class="lbt"><button id="yes" disabled>Turn the key</button><button id="nope" disabled>No</button></div></div>
<div class="m6"><div id="track"><svg id="rails" aria-hidden="true"></svg><span class="ln0 you">You</span>${['Claude', 'ChatGPT', 'Gemini'].map((n) => `<span class="ln0">${n}</span>`).join('')}<span class="lc">Checked by Wren</span></div></div>
<div class="m3"><h3>Your AI plans</h3><div class="uns">${['Claude', 'ChatGPT', 'Gemini'].map((n, i) => dial(i, n, logos[i]!)).join('')}</div></div>
<div class="m4"><h3>Your rules</h3><div class="sms">${arm('read', 'Read mail', 'free', 'Free')}${arm('send', 'Send mail', 'ask', 'Ask me')}${arm('secret', 'Open passwords', 'never', 'Never')}</div></div>
<div class="m7"><p id="bsay" aria-live="polite">Pull a lever, drag a needle, or turn the clock.</p><button id="bear" aria-pressed="false"><i></i><span>Sound off</span></button></div></div>`
}
