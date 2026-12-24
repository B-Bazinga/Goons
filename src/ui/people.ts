import { COLORS } from './bots/goons'
import { bot, esc, ic } from './dom'
import { botBy, bots, S, team } from './state'

/** Whose activity is shown: everybody's, your own, or that of one goon. The timeline and the steps both listen to it. */
/** the colour of a goon; one that would vanish on this ground is mixed with ink until it can be seen */
export function hue(id: string): string {
  if (id === 'you') return 'var(--color-call)'
  const own = botBy(id)?.looks.color || '', c = own.startsWith('#') ? own : COLORS[own] || '#9BABA3', part = (i: number) => (Number.parseInt(c.slice(i, i + 2), 16) / 255) ** 2.2
  const bright = 0.21 * part(1) + 0.72 * part(3) + 0.07 * part(5), light = document.documentElement.dataset.theme === 'light'
  return light && bright > 0.45 ? `color-mix(in srgb, ${c}, var(--color-ink) 48%)` : !light && bright < 0.08 ? `color-mix(in srgb, ${c}, var(--color-ink) 45%)` : c
}
export const nameOfGoon = (id: string) => (id === 'you' ? 'You' : botBy(id)?.name || 'A goon that left')
export const youFace = (z: number) => `<span class="yo" style="--s:${z}px">${ic('person', Math.round(z * 0.58))}</span>`
export const faceOf = (id: string, z: number, state?: string) => (id === 'you' ? youFace(z) : bot(botBy(id), z, state))
/** everybody who can be chosen: the team, and those who left but have a past */
export function people(): string[] {
  const past = new Set([...S.data!.jobs.map((j) => j.bot), ...S.data!.deeds.map((d) => d.bot)]), now = team().map((b) => b.id)
  return ['you', ...now, ...bots().filter((b) => b.left && past.has(b.id)).map((b) => b.id)]
}
/** n: what stands beside each name; nothing for somebody without anything */
export function povs(n: Map<string, string>): string {
  return `<div class="pov" role="group" aria-label="Whose activity"><button data-do="pov" data-v="" aria-pressed="${!S.pov}"><span class="evy">${ic('people', 17)}</span>Everyone</button>${people().map((w) => `<button data-key="pov-${w}" data-do="pov" data-v="${w}" aria-pressed="${S.pov === w}"${n.get(w) ? '' : ' class="idle"'}>${faceOf(w, 28)}${esc(nameOfGoon(w))}${n.get(w) ? `<span class="n">${n.get(w)}</span>` : ''}</button>`).join('')}</div>`
}
