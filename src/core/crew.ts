import type { Bot, Tool } from '../shared/types'
import { COLORS, CREW, fromJob } from '../ui/bots/goons'
import { newId, type Store } from './store'

export const ALL: Tool[] = ['read', 'write', 'run', 'web']
/** what the person calls the one they talk to. Its id and its room stay 'boss' */
export const HEAD = 'Concierge'
const JOB = 'Your right hand. Talks with you, does plain jobs himself, brings in goons for the rest, and answers for the result.'
const OLD = 'Talks with you, picks the right bot for a job, says what done means, and reports back.'
const EYE = 'Looks over finished work with fresh eyes. Does not take anybody’s word for it.'

const head = (at: number): Bot => { const { role: _, line, mood: __, ...looks } = CREW[HEAD]!; return { id: 'boss', at, name: HEAD, role: 'Your right hand', job: JOB, line, tools: ALL, talk: { length: 1, humour: 1 }, looks: { hat: 'none', ...looks } as Bot['looks'] } }

/** at the start there is only the Concierge */
export function firstCrew(store: Store) {
  const s = store.get('settings', 'settings'), old = store.get('bots', 'boss')
  if (!old) store.put('bots', head(Date.now()))
  else if (!s?.step) {
    // the team of six from before: Boss becomes the Concierge, and those nobody changed step back. Their old jobs keep their names.
    const h = head(old.at)
    store.put('bots', { ...h, ...(old.name === 'Boss' ? {} : { name: old.name }), talk: old.talk, job: old.job === OLD ? h.job : old.job, line: /^I run the goons/.test(old.line) ? h.line : old.line, looks: old.looks.hat === 'cap' ? h.looks : old.looks })
    for (const id of ['wren', 'pip', 'rivet', 'tally', 'ember']) if (store.get('bots', id)) store.set('bots', id, { left: Date.now() })
  }
  if (s && !s.step) store.set('settings', 'settings', { step: 1 })
}
/** those on the team now */
export const crew = (store: Store) => store.all('bots').filter((b) => !b.left)

const SPARE = ['Vito', 'Knuckles', 'Smudge', 'Tuna', 'Fingers', 'Biscuit', 'Lefty', 'Pickles', 'Marlow', 'Sprocket', 'Dot', 'Two Tone', 'Mumbles', 'Olive', 'Slim', 'Beans', 'Quill', 'Nickel', 'Shoes', 'Finch', 'Gnocchi', 'Bolt', 'Ziti', 'Penny', 'Hush', 'Copper', 'Clams', 'Waffles', 'Domino', 'Meatball', 'Ledger', 'Whisper', 'Nudge', 'Peppers', 'Tango', 'Moth', 'Cannoli', 'Rook', 'Posty', 'Bruiser']
/** names nobody has yet, in a different order each time */
export function spare(store: Store, n = 8): string[] {
  const has = new Set(store.all('bots').map((b) => b.name.toLowerCase())), l = SPARE.filter((x) => !has.has(x.toLowerCase()))
  for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j]!, l[i]!] }
  return l.slice(0, n)
}
export interface Wanted { name?: string; role?: string; job?: string; tools?: string[] }
/** makes a goon for a piece of work. It looks like what it does. */
export function recruit(store: Store, w: Wanted, temp: boolean): Bot {
  const all = store.all('bots'), taken = (n: string) => all.some((b) => b.name.toLowerCase() === n.toLowerCase()) || n.toLowerCase() === 'you'
  let name = (w.name || '').replace(/[^\p{L}\p{N} '’-]/gu, '').trim().slice(0, 14)
  if (!name || taken(name)) name = spare(store, 1)[0] || `Goon ${all.length}`
  const job = (w.job || w.role || 'Helps with whatever is needed.').trim().slice(0, 2000), m = fromJob(`${w.role || ''} ${job}`, all.length)
  // no two on the team in the same shape and colour, as long as there are enough
  const same = (color: string) => all.some((b) => !b.left && b.looks.kind === m.kind && b.looks.color === color), color = same(m.color) ? Object.keys(COLORS).find((c) => c !== 'cream' && !same(c)) || m.color : m.color
  const tools = ALL.filter((t) => w.tools?.includes(t))
  return store.put('bots', { id: newId(), at: Date.now(), name, role: (w.role || m.job).trim().slice(0, 24) || 'Helper', job, line: m.line, tools: tools.length ? [...new Set<Tool>(['read', ...tools])] : ['read', 'write', 'web'], talk: { length: 1, humour: 1 }, looks: { kind: m.kind, color, hat: m.hat, face: m.face, seed: m.seed, tempo: m.tempo }, ...(temp ? { temp: true } : {}) })
}
/** who looks over what the Concierge did himself. It drops in for the check and is not on the team. */
export function eye(store: Store): Bot {
  const old = store.get('bots', 'wren')
  if (old) return old
  const { role: _, line, mood: __, ...looks } = CREW.Wren!
  return store.put('bots', { id: 'wren', at: Date.now(), name: 'Wren', role: 'Second look', job: EYE, line, tools: ['read', 'run', 'web'], talk: { length: 1, humour: 0 }, looks: { hat: 'none', ...looks } as Bot['looks'], left: Date.now() })
}
