/** The logo: a G that is a face. The mouth is one clean slot in a disc, and the tongue lies in it as the crossbar
 *  with the same gap above, below and behind. It comes further out when somebody needs you.
 *  Every edge is moved to a whole pixel of the size it is drawn at, so it is sharp from 16 pixels up. */
export type MarkState = 'quiet' | 'working' | 'call' | 'brand'
interface Shape { cx: number; cy: number; r: number; x: number; t: number; b: number; gap: number; end: number; eye: [w: number, h: number, x1: number, x2: number, y: number]; soft: number; /** how far the tongue comes out */ out: number }
const LARGE: Shape = { cx: 31, cy: 32, r: 29, x: 25.5, t: 26.6, b: 47.4, gap: 4.4, end: 61.5, eye: [6.6, 12.6, 22.4, 35.6, 9.2], soft: 1.8, out: 3 }
const SMALL: Shape = { cx: 31, cy: 32, r: 29, x: 22, t: 25.5, b: 49.5, gap: 5.6, end: 63, eye: [8, 13.4, 19.6, 35.4, 8], soft: 0, out: 3 }
const f = (v: number) => +v.toFixed(3)
/** the face for exactly so many pixels; the drawing itself stays 64 units wide */
export function fit(px: number): Shape {
  const s = px < 30 ? SMALL : LARGE, k = px / 64, q = (v: number, least = 0) => Math.max(least, Math.round(v * k)) / k
  const d = Math.min(q(2 * s.r), 64), left = q(s.cx - s.r), top = Math.floor(((64 - d) / 2) * k) / k, gap = q(s.gap, 1), h = Math.max(q(s.b - s.t), 2 * gap + 2 / k), t = q(s.t), [w, tall, a, c, y] = s.eye
  return { cx: left + d / 2, cy: top + d / 2, r: d / 2, x: q(s.x), t, b: t + h, gap, end: q(s.end), eye: [q(w, 1), q(tall, 2), q(a), q(c), q(y)], soft: s.soft, out: q(s.out, 1) }
}
/** the disc without its mouth, the two jaws ending in soft corners */
export function head({ cx: CX, cy: CY, r: R, x, t, b, soft: s }: Shape): string {
  const r = (b - t) / 2
  const corner = (y: number, up: 1 | -1) => { const cy = y - up * s, cx = CX + Math.sqrt((R - s) ** 2 - (cy - CY) ** 2), k = R / (R - s); return { line: `${f(cx)} ${f(y)}`, edge: `${f(CX + (cx - CX) * k)} ${f(CY + (cy - CY) * k)}` } }
  const top = corner(t, 1), low = corner(b, -1), arc = (to: string) => (s ? `A${s} ${s} 0 0 1 ${to}` : `L${to}`)
  return `M${top.edge}${arc(top.line)}H${f(x + r)}A${f(r)} ${f(r)} 0 0 0 ${f(x + r)} ${f(b)}H${low.line.split(' ')[0]}${arc(low.edge)}A${f(R)} ${f(R)} 0 1 1 ${top.edge}Z`
}
export function tongue({ x, t, b, gap, end }: Shape): string {
  const h = (b - t) / 2 - gap, l = x + gap + h
  return `M${f(l)} ${f(t + gap)}H${f(end - h)}a${f(h)} ${f(h)} 0 0 1 0 ${f(2 * h)}H${f(l)}a${f(h)} ${f(h)} 0 0 1 0 ${f(-2 * h)}Z`
}
export const eyes = ({ eye: [w, h, a, c, y] }: Shape) => [a, c].map((x) => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${f(w / 2)}"/>`).join('')
/** z is in the page's own pixels; the screen may have more */
export function mark(z: number, state: MarkState = 'brand'): string {
  const dpr = globalThis.devicePixelRatio || 1, px = Math.round(z * dpr), s = fit(px)
  return `<svg class="mark" data-state="${state}" width="${f(px / dpr)}" height="${f(px / dpr)}" style="--out:${f(s.out)}px" viewBox="0 0 64 64" role="img" aria-label="Goons"><path class="hd0" d="${head(s)}"/><g class="ey">${eyes(s)}</g><path class="tn" d="${tongue(s)}"/></svg>`
}
/** the name, with the face as its first letter */
export const wordmark = (px: number, state: MarkState = 'brand') => `<span class="wm" role="img" aria-label="Goons" style="font-size:${px}px">${mark(Math.round(px * 0.86), state)}<span aria-hidden="true">oons</span></span>`
