/**
 * Goons’ bots: a flavour of Bloub.
 * The engine in ./bloub (MIT, Jérémy Perret, github.com/jeremy-prt/bloub) does the morphing,
 * the gaze on a sphere, the blinking and the expressions, and is used unchanged.
 * This file adds what makes them ours: bodies shaped by a job, props, colours,
 * what each state means in Goons, and how each bot behaves while it works.
 */
import { BotEngine, type BotFrame } from './bloub/engine'
import type { BotExpression } from './bloub/expressions'
import { hullOfCircles, profileFromPolygon, superellipseProfile, regularPolygonProfile, type Point } from './bloub/shape'
import { SHAPE_BY_ID, mixHex } from './bloub/skins'

const INK = '#17211C', CREAM = '#F6F1E1', BRASS = '#E3B457', RED = '#F0643A', PINE = '#24594A'
export const COLORS: Record<string, string> = { blue: '#5B84F0', green: '#2FA76A', plum: '#CB62BC', sun: '#F0B93A', mint: '#6FD6C4', violet: '#8C6BF2', sky: '#5FBBEE', cream: '#EFE9D8' }
export type State = 'idle' | 'working' | 'asking' | 'done' | 'stopped' | 'asleep'
const f = (n: number) => Math.round(n * 10) / 10
const mix = mixHex

/* ---------------------------------------------------------------- bodies */
/** polygon with round corners, as points the engine can turn into a profile */
function soft(p: number[][], r: number): Point[] {
  const out: Point[] = [], n = p.length
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 1) % n]!, b = p[i]!, c = p[(i + 1) % n]!
    const cut = (q: number[]) => { const x = q[0]! - b[0]!, y = q[1]! - b[1]!, l = Math.hypot(x, y), k = Math.min(r, l / 2) / l; return [b[0]! + x * k, b[1]! + y * k] }
    const s = cut(a), e = cut(c)
    for (let j = 0; j <= 10; j++) { const t = j / 10, u = 1 - t; out.push({ x: u * u * s[0]! + 2 * u * t * b[0]! + t * t * e[0]!, y: u * u * s[1]! + 2 * u * t * b[1]! + t * t * e[1]! }) }
  }
  return out
}
const body = (p: number[][], r: number) => profileFromPolygon(soft(p, r), 0, 0)
const box = (w: number, h: number, r: number) => body([[-w, -h], [w, -h], [w, h], [-w, h]], r)

interface Ctx { c: string; dk: string; lt: string; s: State; t: number; fr: BotFrame; eye: (i: number) => [number, number] }
interface Kind { job: string; radii: number[]; /** where the face sits */ y: number; /** eye size on this body */ es?: number; dark?: boolean; top: number; w: number; back?: (k: Ctx) => string; front?: (k: Ctx) => string; glow?: boolean }
const wave = (t: number, p: number, a = 0) => Math.sin((t / p) * Math.PI * 2 + a)
const pulse = (t: number, p: number) => 0.5 - 0.5 * Math.cos((t / p) * Math.PI * 2)
const rect = (x: number, y: number, w: number, h: number, r: number, c: string, o = '') => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${r}" fill="${c}"${o}/>`

export const KINDS: Record<string, Kind> = {
  lens: { job: 'Research', radii: SHAPE_BY_ID.get('cercle')!.radii.map((r) => r * 0.96), y: 2, top: -96, w: 96,
    // the lens is held over whichever way it looks: it follows the eye
    front: (k) => { const [x, y] = k.eye(1); return `<g transform="translate(${f(x)} ${f(y)})"><path d="M24 25 58 62" stroke="${mix(BRASS, '#000000', 0.28)}" stroke-width="13"/><circle r="35" fill="#DDF3FF" fill-opacity=".22" stroke="${BRASS}" stroke-width="10"/></g>` } },
  letter: { job: 'Inbox', radii: box(1.08, 0.8, 0.3), y: -9, top: -78, w: 110,
    back: (k) => { const up = k.s === 'working' ? 62 * pulse(k.t, 2.1) ** 0.6 : 0; return `<g transform="translate(0 ${f(-up)})">${rect(-62, -70, 124, 100, 10, CREAM)}<path d="M-42-46H8M-42-26h74" stroke="#CFC7AE" stroke-width="8"/><circle cx="38" cy="-47" r="9" fill="${COLORS.blue}"/></g>` },
    front: (k) => `<path d="M-96-62C-60-44-30-36 0-36S60-44 96-62" stroke="${k.dk}" stroke-width="9"/>` },
  nut: { job: 'Code', radii: regularPolygonProfile(6, 1.06, 0.26, 0), y: 0, top: -88, w: 104,
    back: (k) => { const on = k.s === 'working' ? (k.t % 0.7 < 0.35 ? 1 : 0.35) : 1; return `<path d="M0-80V-112" stroke="${k.dk}" stroke-width="10"/><circle cy="-117" r="14" fill="${BRASS}" opacity="${on}"/>` },
    front: (k) => `<circle cx="-84" r="7" fill="${k.dk}"/><circle cx="84" r="7" fill="${k.dk}"/>` + [0, 1, 2].map((i) => rect(-33 + i * 24, 58 + (k.s === 'working' && Math.floor(k.t * 7) % 3 === i ? 5 : 0), 18, 9, 4.5, k.lt)).join('') },
  bars: { job: 'Reports', radii: box(0.62, 0.72, 0.26), y: 0, es: 0.8, top: -72, w: 100,
    back: (k) => { const w = k.s === 'working' ? 1 : 0, l = 88 + w * 46 * pulse(k.t, 1.3), r = 176 - w * 66 * pulse(k.t, 1.3); return rect(-112, 74 - l, 42, l, 14, mix(k.c, '#000000', 0.2)) + rect(70, 74 - r, 42, r, 14, mix(k.c, '#000000', 0.34)) } },
  lantern: { job: 'Servers', radii: body([[-0.68, -0.66], [0.68, -0.66], [0.86, 0.86], [-0.86, 0.86]], 0.26), y: -4, es: 0.88, dark: true, top: -104, w: 86, glow: true,
    back: () => `<path d="M-30-88C-30-134 30-134 30-88" stroke="#B9BFB6" stroke-width="10"/>`,
    front: () => `<path d="M-38-100H38Q48-100 54-92L82-60Q88-50 76-50H-76Q-88-50-82-60L-54-92Q-48-100-38-100Z" fill="${PINE}"/><path d="M-34-86H26" stroke="#fff" stroke-opacity=".3" stroke-width="7"/>${rect(-90, 70, 180, 27, 13, PINE)}<path d="M-72 79H30" stroke="#fff" stroke-opacity=".25" stroke-width="5"/>` },
  lead: { job: 'Lead', radii: SHAPE_BY_ID.get('galet')!.radii.map((r) => r * 0.98), y: -4, dark: true, top: -92, w: 96 },
  ticket: { job: 'Travel', radii: box(1.12, 0.74, 0.22), y: 0, top: -74, w: 112, front: (k) => `<path d="M74-60V62" stroke="${k.dk}" stroke-width="8" stroke-dasharray="1 17"/>` },
  bell: { job: 'Reminders', radii: body([[-0.36, -0.98], [0.36, -0.98], [0.7, -0.5], [0.76, 0.3], [1.06, 0.8], [-1.06, 0.8], [-0.76, 0.3], [-0.7, -0.5]], 0.3), y: -3, top: -96, w: 90,
    back: (k) => `<circle cx="${f(k.s === 'working' ? 16 * wave(k.t, 0.8) : 0)}" cy="84" r="19" fill="${BRASS}"/><circle cy="-100" r="13" stroke="${BRASS}" stroke-width="9"/>` },
  purse: { job: 'Money', radii: body([[-0.62, -0.62], [0.62, -0.62], [1.08, 0.3], [0.86, 0.88], [-0.86, 0.88], [-1.08, 0.3]], 0.42), y: -12, top: -84, w: 104, front: () => `<path d="M-66-58Q0-82 66-58" stroke="${BRASS}" stroke-width="16"/><circle cx="-12" cy="-84" r="12" fill="${BRASS}"/><circle cx="13" cy="-84" r="12" fill="${mix(BRASS, '#FFFFFF', 0.3)}"/>` },
  book: { job: 'Notes', radii: box(0.88, 0.94, 0.22), y: 0, top: -94, w: 88, back: () => rect(-68, -80, 170, 170, 18, CREAM), front: (k) => `<path d="M-62-88V88" stroke="${k.dk}" stroke-width="9"/><path d="M58-92v40l-13-11-13 11V-92" fill="${CREAM}"/>` },
  drop: { job: 'Anything', radii: SHAPE_BY_ID.get('goutte')!.radii, y: -13, top: -90, w: 80 },
  cloud: { job: 'Anything', radii: SHAPE_BY_ID.get('nuage')!.radii, y: -3, top: -76, w: 100 }
}

export const HATS: Record<string, (k: Kind, boss?: boolean) => string> = {
  none: () => '',
  cap: (k, boss) => `<g transform="translate(0 ${k.top + 10})"><path d="M-56 12C-58-36-32-46 0-46S58-36 56 12Z" fill="${PINE}"/><path d="M-60 12Q0-8 60 12Q70 28 54 28Q0 12-54 28Q-70 28-60 12Z" fill="#10201A"/>${boss ? `<path d="M11-30A14.500 14.500 0 1 0 14-19H2" stroke="${CREAM}" stroke-width="7.500"/>` : `<path d="M0-46V-4" stroke="#fff" stroke-opacity=".18" stroke-width="5"/><circle cy="-46" r="6" fill="${BRASS}"/>`}</g>`,
  fedora: (k) => `<g transform="translate(0 ${k.top + 12}) rotate(-5)"><path d="M-50 10C-56-34-44-58-22-54Q0-44 22-54C44-58 56-34 50 10Z" fill="#46584F"/><path d="M-20-52Q0-34 20-52" stroke="#33423B" stroke-width="6"/><path d="M-52-8Q0 6 52-8L51 12Q0 26-51 12Z" fill="${CREAM}"/><path d="M-86 8Q-70 12-50 9Q0 22 50 9Q70 12 86 8Q80 30 0 32Q-80 30-86 8Z" fill="#5A6F64"/></g>`,
  sprout: (k) => `<g transform="translate(0 ${k.top + 4})"><path d="M0 4V-20" stroke="#1E7A4C" stroke-width="9"/><path d="M0-18C-6-44-36-44-42-38C-38-18-18-10 0-18Z" fill="#58D391"/><path d="M0-18C6-48 38-48 44-42C40-20 20-12 0-18Z" fill="#2FA76A"/></g>`,
  headset: (k) => { const w = k.w * 0.94; return `<path d="M${-w}-6C${-w} ${k.top * 1.32} ${w} ${k.top * 1.32} ${w}-6" stroke="#A9B5AD" stroke-width="13"/>${rect(-w - 15, -26, 30, 54, 14, CREAM)}${rect(w - 15, -26, 30, 54, 14, CREAM)}` },
  bow: (k) => `<g transform="translate(40 ${k.top + 14}) rotate(16)"><path d="M0 0C-14-25-38-25-38-13V13C-38 25-14 25 0 0ZM0 0C14-25 38-25 38-13V13C38 25 14 25 0 0Z" fill="${BRASS}"/><circle r="10" fill="${mix(BRASS, '#000000', 0.25)}"/></g>`,
  party: (k) => `<g transform="translate(10 ${k.top + 8}) rotate(8)"><path d="M-34 12 0-54 34 12Q0 24-34 12Z" fill="${COLORS.violet}"/><path d="M-22-8 9-32M-31 11 23-14" stroke="${BRASS}" stroke-width="8"/><circle cy="-56" r="11" fill="${CREAM}"/></g>`,
  beanie: (k) => `<g transform="translate(0 ${k.top + 14})"><path d="M-54 6C-54-42-30-52 0-52S54-42 54 6Z" fill="#3D6E9E"/><path d="M-24-44V0M0-50V0M24-44V0" stroke="#fff" stroke-opacity=".16" stroke-width="6"/>${rect(-61, -7, 122, 25, 12, '#5C93C6')}<circle cy="-56" r="15" fill="${CREAM}"/></g>`,
  crown: (k) => `<g transform="translate(0 ${k.top + 6})"><path d="M-42 12V-32L-20-10 0-40 20-10 42-32V12Q0 22-42 12Z" fill="${BRASS}" stroke="${BRASS}" stroke-width="6"/><path d="M-40 6Q0 15 40 6" stroke="${mix(BRASS, '#000000', 0.25)}" stroke-width="7"/><circle cx="-42" cy="-36" r="8" fill="${CREAM}"/><circle cy="-45" r="8" fill="${CREAM}"/><circle cx="42" cy="-36" r="8" fill="${CREAM}"/></g>`,
  flower: (k) => `<g transform="translate(38 ${k.top + 14})">${[0, 72, 144, 216, 288].map((a) => `<ellipse cy="-17" rx="12" ry="15" fill="${CREAM}" transform="rotate(${a})"/>`).join('')}<circle r="11" fill="${BRASS}"/></g>`
}

/** worn on the face, so it goes wherever the eyes go */
export const WEAR: Record<string, (x: Ctx) => string> = {
  none: () => '',
  glasses: (x) => specs(x, `fill="#fff" fill-opacity=".16" stroke="${INK}" stroke-width="8"`),
  shades: (x) => specs(x, `fill="${INK}" stroke="${INK}" stroke-width="6"`),
  monocle: (x) => { const [a, b] = x.eye(1); return `<g transform="translate(${f(a)} ${f(b)})"><path d="M22 20Q34 46 20 74" stroke="${BRASS}" stroke-width="5"/><circle r="31" fill="#fff" fill-opacity=".16" stroke="${BRASS}" stroke-width="8"/></g>` },
  blush: (x) => [0, 1].map((i) => { const [a, b] = x.eye(i); return `<ellipse cx="${f(a + (i ? 15 : -15))}" cy="${f(b + 37)}" rx="15" ry="9" fill="#FFC2B0" fill-opacity=".62"/>` }).join(''),
  freckles: (x) => [0, 1].map((i) => { const [a, b] = x.eye(i), q = a + (i ? 12 : -12); return [[-10, 34], [0, 41], [10, 34]].map(([c, d]) => `<circle cx="${f(q + c!)}" cy="${f(b + d!)}" r="4" fill="${x.dk}"/>`).join('') }).join(''),
  bowtie: () => `<g transform="translate(0 72)"><path d="M0 0C-14-24-36-24-36-12V12C-36 24-14 24 0 0ZM0 0C14-24 36-24 36-12V12C36 24 14 24 0 0Z" fill="${CREAM}"/><circle r="9" fill="${BRASS}"/></g>`
}
function specs(x: Ctx, look: string) {
  const [a, b] = x.eye(0), [c, d] = x.eye(1), l = Math.hypot(c - a, d - b) || 1, r = Math.max(17, Math.min(33, l / 2 - 5)), ux = (c - a) / l, uy = (d - b) / l
  return `<path d="M${f(a + ux * r)} ${f(b + uy * r)}L${f(c - ux * r)} ${f(d - uy * r)}" stroke="${INK}" stroke-width="8"/><circle cx="${f(a)}" cy="${f(b)}" r="${f(r)}" ${look}/><circle cx="${f(c)}" cy="${f(d)}" r="${f(r)}" ${look}/>`
}

/* ------------------------------------------------------------- faces */
type E2 = [number, number, number?]
const ex = (id: string, yaw: number, pitch: number, roll: number, split: number, a: E2, b: E2 = [a[0], a[1], -(a[2] || 0)]): BotExpression =>
  ({ id: id as never, gaze: { yaw, pitch, roll }, split, eyes: [{ w: a[0], h: a[1], tilt: a[2] || 0, open: 1 }, { w: b[0], h: b[1], tilt: b[2] || 0, open: 1 }] })
/** Our own expressions. They look at you, and the eyes are large enough to read at 40 px. */
export const FACES: Record<string, BotExpression> = {
  Calm: ex('h-calm', 3, 2, 0, 15, [0.25, 0.5]),
  Curious: ex('h-curious', 7, 4, -9, 17, [0.25, 0.5], [0.29, 0.56]),
  Cheerful: ex('h-cheerful', 2, 3, 0, 17, [0.33, 0.5]),
  Stubborn: ex('h-stubborn', 4, 2, 0, 18, [0.27, 0.5], [0.34, 0.2]),
  Precise: ex('h-precise', 2, 2, 0, 17, [0.3, 0.34]),
  Unhurried: ex('h-unhurried', -6, 0, 0, 18, [0.4, 0.21]),
  Shy: ex('h-shy', -14, -7, -6, 14, [0.21, 0.38]),
  Cheeky: ex('h-cheeky', 5, 3, 6, 17, [0.27, 0.5], [0.4, 0.12])
}
/** eyes of their own, in place of the ones the personality brings */
export const EYES: Record<string, [E2, E2?]> = { own: [[0.25, 0.5]], round: [[0.36, 0.38]], tall: [[0.23, 0.62]], wide: [[0.44, 0.26]], dots: [[0.18, 0.19]], sleepy: [[0.4, 0.13]], wink: [[0.3, 0.5], [0.4, 0.11]] }
function look(name: string, eyes?: string): BotExpression {
  const e = FACES[name] || FACES.Calm!, v = eyes && eyes !== 'own' ? EYES[eyes] : null; if (!v) return e
  return ex(e.id + '-' + eyes, e.gaze.yaw, e.gaze.pitch, e.gaze.roll, Math.max(17, e.split), v[0], v[1])
}
export const CHEERS = ['hop', 'spin', 'wiggle', 'nod']
const HAPPY = ex('h-happy', 2, 6, 0, 18, [0.36, 0.2]), SORRY = ex('h-sorry', -4, -8, 0, 16, [0.21, 0.42, 26]), SHUT = ex('h-shut', 0, -3, 0, 18, [0.4, 0.1])
const face = (e: BotExpression, k: Kind): BotExpression => ({ ...e, gaze: { ...e.gaze, pitch: e.gaze.pitch + k.y } })

const esc = (s: string) => s.replace(/[&'"<>]/g, (c) => (c === '"' ? '&quot;' : `&#${c.charCodeAt(0)};`))
export interface Opts { kind?: string; color?: string; hat?: string; face?: string; state?: State; size?: number; seed?: number; tempo?: number; name?: string; uid?: string; eyes?: string; wear?: string; /** how much the body moves */ energy?: number; /** its move when a job is done */ cheer?: string; boss?: boolean }
const lum = (h: string) => [1, 3, 5].reduce((a, i, n) => a + [0.2126, 0.7152, 0.0722][n]! * (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2, 0)
let N = 0

/** goons drawn ahead of time and those drawn in a page never share a name for their parts */
const HERE = typeof document === 'undefined' ? 'b' : 'h'
export class Bot {
  k: Kind; c: string; e: BotEngine; o: Opts; s: State; u: string; at = -9; drawn = -9; seen = false; home: BotExpression; mouse: { yaw: number; pitch: number } | null = null
  constructor(o: Opts) {
    this.o = o; this.k = KINDS[o.kind || 'drop'] || KINDS.drop!; this.c = COLORS[o.color || 'blue'] || o.color!
    this.s = o.state || 'idle'; this.u = (o.uid || HERE) + ++N
    this.home = face(look(o.face || 'Calm', o.eyes), this.k)
    this.e = new BotEngine(100, 'idle', this.k.radii, this.home); this.set(this.s, 0, true)
  }
  /** t is this bot's own time: slower bots live slower, and no two blink together */
  time(now: number) { return now / (this.o.tempo || 1) + (this.o.seed || 0) * 7.3 + 1 }
  set(s: State, now: number, first = false) {
    const t = first ? 0 : this.time(now); this.s = s; if (!first) this.at = now
    this.e.setExpression(s === 'done' ? face(HAPPY, this.k) : s === 'stopped' ? face(SORRY, this.k) : s === 'asleep' ? face(SHUT, this.k) : this.home, t)
    this.e.setState(s === 'asking' ? 'notify' : !first && s === 'working' ? 'swirl' : 'idle', t)
    if (first) this.e.reset(s === 'asking' ? 'notify' : 'idle', 0)
  }
  /** everything inside the svg, for one moment */
  draw(now: number) {
    const t = this.time(now), s = this.s, k = this.k, c = this.c
    if (this.e.state === 'swirl' && now - this.at > 1.3 * (this.o.tempo || 1)) this.e.setState('idle', t)
    // where it looks: at you when it asks, at the pointer when there is one, otherwise at its work
    const scan = { lens: [26, 6, 3.4], letter: [10, 12, 2.1], nut: [12, 4, 1.4], bars: [22, 9, 1.3], lantern: [30, 5, 5], lead: [24, 6, 4] }[this.o.kind || ''] || [16, 7, 2.2]
    const L = s === 'asking' ? { yaw: wave(t, 5) * 4, pitch: k.y, mix: 1, spin: 0, wander: 0 }
      : this.mouse ? { yaw: this.mouse.yaw, pitch: this.mouse.pitch + k.y, mix: 1, spin: 0, wander: 0.2 }
        : s === 'working' ? { yaw: wave(t, scan[2]!) * scan[0]!, pitch: k.y - 4 + wave(t, scan[2]! / 2, 1) * scan[1]!, mix: 1, spin: 0, wander: 0 } : null
    if (!this.seen) { this.seen = true; this.e.setLook(L, t - 2) }
    this.e.setLook(L, t)
    const fr = this.e.sample(t)
    // moves of the whole body
    let y = 0, r = 0, sx = 1, sy = 1, spin = 0; const E = this.o.energy ?? 1
    if (s === 'asking') { const p = (now % 1.9) / 1.9; if (p < 0.34) { const q = p / 0.34; y = -20 * Math.sin(q * Math.PI); sy = 1 + 0.05 * Math.sin(q * Math.PI); sx = 2 - sy } else if (p < 0.5) { sy = 1 - 0.07 * Math.sin(((p - 0.34) / 0.16) * Math.PI); sx = 2 - sy } }
    if (s === 'working') { y = -5 * E * Math.abs(wave(t, 1.8)); r = E * (this.o.kind === 'bell' ? 7 * wave(t, 0.8) : this.o.kind === 'nut' ? 1.4 * wave(t, 0.35) : 2.5 * wave(t, 2.6)) }
    if (s === 'done' && now - this.at < 0.9) { const q = (now - this.at) / 0.9; const h = Math.sin(q * Math.PI), m = this.o.cheer
      if (m === 'spin') { y = -26 * h; spin = 360 * q * q * (3 - 2 * q) } else if (m === 'wiggle') r = 15 * Math.sin(q * Math.PI * 5) * (1 - q); else if (m === 'nod') { sy = 1 - 0.13 * Math.abs(Math.sin(q * Math.PI * 2)); sx = 2 - sy } else y = -34 * h }
    if (s === 'stopped') r = now - this.at < 0.7 ? 6 * Math.sin((now - this.at) * 18) : -3
    if (s === 'asleep') { sy = 1 + 0.022 * wave(now, 4); y = 2 }
    const eye = (i: number): [number, number] => { const m = fr.eyes[i] || fr.eyes[0]; if (!m) return [30, 0]; const v = m.matrix.slice(7, -1).split(',').map(Number); return [v[4]!, v[5]!] }
    const x: Ctx = { c, dk: mix(c, '#000000', 0.36), lt: mix(c, '#FFFFFF', 0.55), s, t, fr, eye }
    const foot = 92 - Math.max(...k.radii.map((q, i) => q * 100 * Math.sin((i / k.radii.length) * Math.PI * 2)), k.glow ? 97 : 0)
    const u = this.u, d = fr.bodyPath.replace(/\d+\.\d+/g, (n) => String(f(+n))), eyeC = lum(c) > (k.dark ? 0.3 : 0.6) ? INK : '#FFFDF5'
    const badge = s === 'asking' ? (fr.notif ? { ...fr.notif, r: 27 } : null) : s === 'done' || s === 'stopped' ? { x: 74, y: 70, r: 31 } : null
    const by = badge ? { x: s === 'asking' ? Math.min(badge.x + 8, 84) : badge.x, y: s === 'asking' ? Math.min(badge.y - 4, k.top + 34) : badge.y, r: badge.r } : null
    const lit = k.glow ? (s === 'working' ? 0.75 + 0.25 * wave(t, 1.3) * wave(t, 0.47) : s === 'asleep' ? 0 : 0.4) : 0
    const glow = this.o.color === 'sun' ? '#FFC94B' : mix(c, '#FFFFFF', 0.25)
    // a hat throws a little shade, and dark eyes catch the light
    const brim = { cap: 62, fedora: 88, beanie: 60, party: 40, crown: 48 }[this.o.hat || ''] || 0, wide = Math.min(1, (this.home.eyes[0]!.h || 0.5) / 0.4)
    const glint = (m: string) => (eyeC === INK && s !== 'asleep' && wide > 0.45 ? `<circle cx="-4" cy="${f(-11 * wide)}" r="${f(4.6 * wide)}" fill="#fff" opacity=".92" transform="${m}${k.es ? ` scale(${k.es})` : ''}"/>` : '')
    const arcs = (w: 'back' | 'front') => fr.arcs.map((a) => `<path d="${a[w]}" stroke="${a.id.endsWith('1') ? CREAM : x.lt}" stroke-width="${f(a.width * 1.2)}" opacity="${f(a.opacity * 0.9)}"/>`).join('')
    return `<defs><path id="${u}p" d="${d}"/><clipPath id="${u}c"><use href="#${u}p"/></clipPath><linearGradient id="${u}g" x1="0" y1="0" x2=".25" y2="1"><stop stop-color="${mix(c, '#FFFFFF', k.glow ? 0.6 * lit + 0.15 : 0.3)}"/><stop offset=".5" stop-color="${k.glow ? mix(mix(c, '#000000', 0.22), c, 0.3 + lit * 0.7) : c}"/><stop offset="1" stop-color="${mix(c, '#000000', 0.24)}"/></linearGradient><radialGradient id="${u}h" cx=".3" cy=".16" r=".62"><stop stop-color="#fff" stop-opacity="${k.glow ? 0.28 : 0.42}"/><stop offset=".55" stop-color="#fff" stop-opacity=".07"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><linearGradient id="${u}e" x1=".35" y1="0" x2=".65" y2="1"><stop stop-color="#fff" stop-opacity=".62"/><stop offset=".32" stop-color="#fff" stop-opacity="0"/><stop offset=".62" stop-color="${x.dk}" stop-opacity="0"/><stop offset="1" stop-color="${mix(c, '#000000', 0.55)}" stop-opacity=".7"/></linearGradient><radialGradient id="${u}s"><stop stop-color="#000" stop-opacity=".5"/><stop offset=".55" stop-color="#000" stop-opacity=".26"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>${k.glow ? `<radialGradient id="${u}l"><stop offset=".35" stop-color="${glow}" stop-opacity=".75"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient>` : ''}${by ? `<mask id="${u}m" maskUnits="userSpaceOnUse" x="-170" y="-190" width="340" height="340"><path d="M-170-190h340v340h-340z" fill="#fff"/><circle cx="${f(by.x)}" cy="${f(by.y)}" r="${by.r + 9}" fill="#000"/></mask>` : ''}</defs>`
      + `<ellipse cy="102" rx="${f(84 + y * 0.8)}" ry="${f(13 + y * 0.1)}" fill="url(#${u}s)" opacity="${f(Math.max(0.3, 0.9 + y * 0.012))}"/>`
      + `<g transform="translate(0 ${f(y + foot)}) rotate(${f(r)} 0 90) translate(0 90) scale(${sx.toFixed(3)} ${sy.toFixed(3)}) translate(0 -90)${spin ? ` rotate(${f(spin)})` : ''}">${arcs('back')}<g${by ? ` mask="url(#${u}m)"` : ''}>${lit > 0.3 ? `<ellipse cy="8" rx="150" ry="140" fill="url(#${u}l)" opacity="${(lit * 0.75).toFixed(2)}"/>` : ''}${k.back ? k.back(x) : ''}<use href="#${u}p" fill="url(#${u}g)"/><g clip-path="url(#${u}c)"><use href="#${u}p" fill="url(#${u}h)"/>${brim ? `<ellipse cy="${k.top + 20}" rx="${brim}" ry="19" fill="${mix(c, '#000000', 0.6)}" opacity=".2"/>` : ''}<use href="#${u}p" stroke="url(#${u}e)" stroke-width="9"/>${fr.eyes.map((e) => s === 'done' ? `<path d="M-19 9Q0-23 19 9" transform="${e.matrix}${k.es ? ` scale(${k.es})` : ''}" stroke="${eyeC}" stroke-width="13" opacity="${f(e.alpha)}"/>` : `<path d="${e.d}" transform="${e.matrix}${k.es ? ` scale(${k.es})` : ''}" fill="${eyeC}" opacity="${f(e.alpha)}"/>${glint(e.matrix)}`).join('')}</g>${k.front ? k.front(x) : ''}${(WEAR[this.o.wear || 'none'] || WEAR.none!)(x)}${(HATS[this.o.hat || 'none'] || HATS.none!)(k, this.o.boss)}</g>`
      + (by ? `<g transform="translate(${f(by.x)} ${f(by.y)})">` + (s === 'asking' ? `<circle r="${f(by.r * (1 + 0.09 * wave(now, 0.95)))}" fill="${RED}"/>` : `<circle r="${by.r}" fill="${CREAM}"/>` + (s === 'done' ? `<path d="m-13 1 9 10L14-10" stroke="${INK}" stroke-width="8.500"/>` : `<rect x="-12" y="-12" width="24" height="24" rx="5" stroke="${INK}" stroke-width="7.500"/>`)) + '</g>' : '')
      + (s === 'asleep' ? [0, 1].map((i) => { const p = (now / 3 + i * 0.5) % 1; return `<path d="M0 0h20L0 25h20" transform="translate(${f(62 + p * 34)} ${f(-74 - p * 44)}) scale(${f(0.7 + p * 0.6)})" stroke="${CREAM}" stroke-width="7" opacity="${f(Math.sin(p * Math.PI))}"/>` }).join('') : '')
      + arcs('front') + '</g>'
  }
  svg(now = 0) {
    const o = this.o, z = o.size || 96, keep = { kind: o.kind, color: o.color, hat: o.hat, face: o.face, seed: o.seed, tempo: o.tempo, name: o.name, eyes: o.eyes, wear: o.wear, energy: o.energy, cheer: o.cheer, boss: o.boss }
    return `<svg class="bot" data-bot='${esc(JSON.stringify(keep))}' data-state="${this.s}" width="${z}" height="${z}" viewBox="-118 -122 236 236" fill="none" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${esc(o.name || this.k.job)}">${this.draw(now)}</svg>`
  }
}

/* --------------------------------------------------------------- the crew */
export const CREW: Record<string, Opts & { role: string; mood: string; line: string }> = {
  Concierge: { boss: true, kind: 'lead', color: 'cream', hat: 'fedora', wear: 'bowtie', face: 'Unhurried', seed: 1, tempo: 1.2, role: 'Your right hand', mood: 'Calm', line: 'Say the word. I know a guy.' },
  Wren: { kind: 'lens', color: 'green', face: 'Curious', seed: 2, tempo: 0.95, role: 'Research', mood: 'Curious', line: 'I never trust the first answer. Two sources, or I say so.' },
  Pip: { kind: 'letter', color: 'plum', face: 'Cheerful', seed: 3, tempo: 0.8, role: 'Writing', mood: 'Cheerful', line: 'I read it all, so you read three.' },
  Rivet: { kind: 'nut', color: 'blue', face: 'Stubborn', seed: 4, tempo: 1, role: 'Code', mood: 'Stubborn', line: 'I break it on purpose first. Then I know why.' },
  Tally: { kind: 'bars', color: 'mint', face: 'Precise', seed: 5, tempo: 0.9, role: 'Reports', mood: 'Precise', line: 'If it is off by four rupees, I find them.' },
  Ember: { kind: 'lantern', color: 'sun', face: 'Unhurried', seed: 6, tempo: 1.5, role: 'Servers', mood: 'Unhurried', line: 'You sleep. I like the night shift.' }
}
export const bot = (o: Opts, now = 0) => new Bot(o).svg(now)
export const crew = (n: string, o: Opts = {}, now = 0) => { const c = CREW[n]!; return bot({ name: n, kind: c.kind, color: c.color, hat: c.hat, face: c.face, seed: c.seed, tempo: c.tempo, boss: c.boss, wear: c.wear, ...o }, now) }

/* ------------------------------------- describe a job, get a bot */
const WORDS: [string, RegExp][] = [['ticket', /travel|trip|flight|hotel|train|visa|holiday|ticket|booking/], ['purse', /money|invoice|bill|budget|expense|tax|pay|bank|receipt|price/], ['bell', /remind|deadline|birthday|follow.?up|chase|alert|renew/], ['letter', /mail|inbox|reply|message|customer|support|slack|calendar|meeting/], ['nut', /code|bug|github|test|deploy|app|website|script|fix/], ['lantern', /server|uptime|disk|backup|watch|monitor|night|log/], ['bars', /report|number|chart|sales|table|spreadsheet|dashboard|weekly/], ['book', /note|write|blog|learn|read|study|book|document|draft/], ['lens', /research|find|compare|search|look|source|news|supplier/]]
const NAMES: Record<string, string[]> = { ticket: ['Milo', 'Miles', 'Tram'], purse: ['Penny', 'Mint', 'Copper'], bell: ['Ding', 'Chime', 'Nudge'], letter: ['Posty', 'Stamp', 'Dot'], nut: ['Cog', 'Bolt', 'Sprocket'], lantern: ['Glow', 'Wick', 'Beacon'], bars: ['Sum', 'Stack', 'Abacus'], book: ['Quill', 'Page', 'Inka'], lens: ['Finch', 'Robin', 'Marlow'], drop: ['Bean', 'Dew', 'Pebble'], cloud: ['Puff', 'Nim', 'Drift'] }
export const MOODS: [string, string, number][] = [['Cheerful', 'Good news first, then the rest.', 0.8], ['Curious', 'One more question before I start.', 0.95], ['Calm', 'No rush. It will be right.', 1.3], ['Cheeky', 'Done. You may applaud.', 0.75], ['Precise', 'I count everything. Twice.', 0.95], ['Shy', 'It is finished. I hope that is all right.', 1.1], ['Stubborn', 'It will work. I am not leaving until it does.', 1], ['Unhurried', 'I get there. I always get there.', 1.5]]
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ (h >>> 15)) >>> 0 }
/** the same words always give the same bot */
export function fromJob(words: string, turn = 0) {
  const w = words.trim().toLowerCase(), h = hash(w + '#' + turn), pick = <T,>(a: T[], s: number) => a[(h >>> s) % a.length]!
  const kind = WORDS.find((x) => x[1].test(w))?.[0] || pick(['drop', 'cloud'], 22), m = pick(MOODS, 7), lamp = kind === 'lantern'
  return { kind, color: lamp ? 'sun' : pick(['violet', 'green', 'plum', 'blue', 'mint', 'sky'], 3), hat: lamp ? 'none' : pick(['nut', 'purse', 'bell'].includes(kind) ? ['none', 'headset', 'bow'] : ['none', 'sprout', 'cap', 'headset', 'bow', 'party'], 11), face: m[0], name: pick(NAMES[kind]!, 19), mood: m[0], line: m[1], tempo: m[2], seed: h % 97, job: KINDS[kind]!.job }
}

/* ------------------------------------------------------ bring a page to life */
const live = new Map<SVGElement, Bot>()
let mouse: [number, number] | null = null
/** animates every bot on the page, also the ones added later; a changed data-state plays its move */
export function run(o: { gaze?: string } = {}) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; if (calm) return
  addEventListener('pointermove', (e: PointerEvent) => { mouse = [e.clientX, e.clientY] }, { passive: true }); document.addEventListener('pointerleave', () => { mouse = null })
  const seen = new WeakSet<Element>(), eye = new IntersectionObserver((l) => { for (const x of l) if (x.isIntersecting) seen.add(x.target); else seen.delete(x.target) }, { rootMargin: '40px' })
  const all = document.getElementsByClassName('bot') as HTMLCollectionOf<SVGElement>
  /** how often a face is drawn: what moves is smooth, what rests is calm, and a finished one stands still */
  const pace = (b: Bot, big: boolean, now: number) => (now - b.at < 2 || big ? 0 : b.s === 'working' || b.s === 'asking' ? 0 : b.s === 'idle' ? 0.06 : b.s === 'asleep' ? 0.12 : Number.POSITIVE_INFINITY)
  let last = 0
  const tick = (ms: number) => {
    requestAnimationFrame(tick); if (ms - last < (document.hasFocus() ? 32 : 80)) return; last = ms; const now = ms / 1000
    for (const el of live.keys()) if (!el.isConnected) { live.delete(el); eye.unobserve(el) }
    const due: [SVGElement, Bot][] = []
    for (const el of all) {
      const s = el.dataset.state as State; let b = live.get(el)
      if (!b) { b = new Bot({ ...JSON.parse(el.dataset.bot!), state: el.dataset.from as State || s }); live.set(el, b); eye.observe(el); continue }
      if (!seen.has(el)) continue
      if (b.s !== s) b.set(s, now)
      if (now - b.drawn >= pace(b, +el.getAttribute('width')! > 60, now)) due.push([el, b])
    }
    // measure everything first and draw afterwards, so the page is laid out once and not once for each face
    for (const [el, b] of due) {
      b.mouse = null
      if (mouse && o.gaze && el.closest(o.gaze)) { const q = el.getBoundingClientRect(), dx = mouse[0] - q.left - q.width / 2, dy = mouse[1] - q.top - q.height / 2, l = Math.hypot(dx, dy) || 1, g = Math.min(1, l / 260); b.mouse = { yaw: (dx / l) * 34 * g, pitch: (-dy / l) * 24 * g } }
    }
    for (const [el, b] of due) { b.drawn = now; el.innerHTML = b.draw(now) }
  }
  requestAnimationFrame(tick)
}
