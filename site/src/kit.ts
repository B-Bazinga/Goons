/** small things every part of the page needs */
export const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
export const el = (html: string) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild as HTMLElement }
export const $ = <T extends Element = HTMLElement>(q: string, from: ParentNode = document) => from.querySelector<T>(q)
export const $$ = <T extends Element = HTMLElement>(q: string, from: ParentNode = document) => [...from.querySelectorAll<T>(q)]
/** calls once, when something comes into view */
export function when(e: Element, f: () => void, at = 0.35) { new IntersectionObserver((l, o) => { if (l.some((x) => x.isIntersecting)) { o.disconnect(); f() } }, { threshold: at }).observe(e) }
/** calls each time it comes or goes */
export const watch = (e: Element, f: (on: boolean) => void, margin = '0px') => new IntersectionObserver((l) => f(l.at(-1)!.isIntersecting), { rootMargin: margin }).observe(e)
