import { esc, ic } from './dom'

/** Diagrams. A hidden, locked room draws them; what comes back is shown as a picture, in which nothing can run. */
export type Drawn = { svg: string; w: number; h: number } | { error: string }
const done = new Map<string, Drawn>(), asked = new Map<string, (d: Drawn) => void>()
/** what each picture on the page was drawn from, so that a click on it can say which one is meant */
export const TEXTS: string[] = []
let room: HTMLIFrameElement | undefined, ready: Promise<void> | undefined, n = 0
const look = () => document.documentElement.dataset.theme === 'light'
const color = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim()
/** the colours of the window, in the words Mermaid has for them */
function vars() {
  const ground = color('--color-sunk'), card = color('--color-surface'), raised = color('--color-raised'), ink = color('--color-ink'), muted = color('--color-muted'), rule = color('--color-rule'), l = [1, 2, 3, 4, 5, 6].map((i) => color(`--c${i}`))
  return { background: ground, primaryColor: raised, primaryTextColor: ink, primaryBorderColor: muted, secondaryColor: card, secondaryTextColor: ink, secondaryBorderColor: muted, tertiaryColor: card, tertiaryTextColor: ink, tertiaryBorderColor: rule, lineColor: muted, textColor: ink, mainBkg: raised, nodeBorder: muted, clusterBkg: card, clusterBorder: rule, titleColor: ink, edgeLabelBackground: ground, noteBkgColor: card, noteTextColor: ink, noteBorderColor: muted, actorBkg: raised, actorBorder: muted, actorTextColor: ink, actorLineColor: rule, signalColor: muted, signalTextColor: ink, labelBoxBkgColor: raised, labelBoxBorderColor: muted, labelTextColor: ink, loopTextColor: ink, activationBkgColor: rule, activationBorderColor: muted, sectionBkgColor: card, altSectionBkgColor: ground, sectionBkgColor2: card, gridColor: rule, taskBkgColor: l[0], taskTextColor: '#fff', taskTextOutsideColor: ink, taskBorderColor: l[0], activeTaskBkgColor: raised, activeTaskBorderColor: l[3], taskTextDarkColor: ink, taskTextLightColor: '#fff', doneTaskBkgColor: rule, doneTaskBorderColor: muted, todayLineColor: color('--color-call'), pieTitleTextColor: ink, pieSectionTextColor: '#fff', pieLegendTextColor: ink, pieStrokeColor: ground, pieOuterStrokeColor: ground, ...Object.fromEntries(l.map((c, i) => [`pie${i + 1}`, c])), ...Object.fromEntries(l.map((c, i) => [`cScale${i}`, c])), ...Object.fromEntries(l.map((_, i) => [`cScaleLabel${i}`, '#fff'])), pieOpacity: '1', fontSize: '15px' }
}
function open(): Promise<void> {
  ready ||= new Promise((r) => {
    room = document.createElement('iframe')
    room.setAttribute('sandbox', 'allow-scripts'); room.setAttribute('aria-hidden', 'true'); room.tabIndex = -1; room.src = '/draw'
    room.style.cssText = 'position:fixed;left:-3000px;top:0;width:1400px;height:1000px;border:0;visibility:hidden'
    addEventListener('message', (e) => { if (e.source !== room?.contentWindow || !e.data) return; if (e.data.ready) r(); const f = asked.get(e.data.id); if (f) { asked.delete(e.data.id); f(typeof e.data.svg === 'string' ? { svg: e.data.svg, w: +e.data.w || 600, h: +e.data.h || 400 } : { error: String(e.data.error || 'It could not be drawn.') }) } })
    document.body.append(room)
  })
  return ready
}
export async function drawing(text: string): Promise<Drawn> {
  const k = `${look()}|${text}`, old = done.get(k)
  if (old) return old
  await open()
  const id = `q${++n}`, d = await new Promise<Drawn>((r) => { asked.set(id, r); setTimeout(() => { if (asked.delete(id)) r({ error: 'It took too long to draw.' }) }, 15000); room!.contentWindow!.postMessage({ id, text, vars: vars(), dark: !look() }, '*') })
  if (done.size > 80) done.delete(done.keys().next().value!)
  done.set(k, d)
  return d
}
export const picture = (d: { svg: string }) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(d.svg)}`
/** fills one place on the page */
export function sketch(el: HTMLElement) {
  const text = el.dataset.mm!, k = `${look()}|${text}`
  if (el.dataset.done === k) return
  el.dataset.done = k
  const at = TEXTS.includes(text) ? TEXTS.indexOf(text) : TEXTS.push(text) - 1
  if (!el.firstChild) el.innerHTML = '<p class="m">Drawing…</p>'
  void drawing(text).then((d) => {
    if (el.dataset.done !== k) return
    const box = el.closest('#ms'), low = box && box.scrollHeight - box.scrollTop - box.clientHeight < 90
    // a tall one is made smaller, a wide one only as far as its words can still be read; then it scrolls
    const all = el.classList.contains('big3') ? el.parentElement! : undefined
    const k0 = 'error' in d ? 1 : all ? Math.min(1.6, (all.clientWidth - 64) / d.w, (all.clientHeight - 64) / d.h) : Math.min(1, 460 / d.h), dw = 'error' in d ? 0 : Math.round(d.w * k0), dh = 'error' in d ? 0 : Math.round(d.h * k0)
    el.innerHTML = 'error' in d ? `<p><b>This diagram has a mistake in it.</b></p><p class="m">${esc(d.error.split('\n')[0]!.slice(0, 200))}</p><pre>${esc(text)}</pre><div class="rw"><button class="b" data-tone="quiet" data-do="diagram-fix" data-i="${at}">${ic('again', 16)}Have it fixed</button></div>`
      : `<button class="mmb" data-do="diagram" data-i="${at}" aria-label="Diagram. Show it large" title="Show it large"><img src="${picture(d)}" width="${dw}" height="${dh}" style="min-width:${Math.round(dw * 0.62)}px" alt=""></button><div class="mmt"><button class="ib" data-do="diagram" data-i="${at}" aria-label="Show it large" title="Show it large">${ic('wide', 16)}</button><button class="ib" data-do="diagram-copy" data-i="${at}" aria-label="Copy as a picture" title="Copy as a picture">${ic('copy', 16)}</button></div>`
    if (box && low) box.scrollTop = box.scrollHeight
  })
}
/** after the change between light and dark */
export const resketch = () => { for (const el of document.querySelectorAll<HTMLElement>('[data-mm]')) sketch(el) }
/** the picture as pixels, twice as large, for pasting somewhere else */
export async function copyPicture(text: string): Promise<boolean> {
  const d = await drawing(text)
  if ('error' in d) return false
  const png = new Promise<Blob>((ok, no) => {
    const i = new Image()
    i.onload = () => { const c = document.createElement('canvas'), pad = 24; c.width = (d.w + pad * 2) * 2; c.height = (d.h + pad * 2) * 2; const x = c.getContext('2d')!; x.scale(2, 2); x.fillStyle = color('--color-sunk'); x.fillRect(0, 0, c.width, c.height); x.drawImage(i, pad, pad, d.w, d.h); try { c.toBlob((b) => (b ? ok(b) : no(new Error('empty'))), 'image/png') } catch (e) { no(e) } }
    i.onerror = () => no(new Error('picture'))
    i.src = picture(d)
  })
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]); return true } catch { return false }
}
