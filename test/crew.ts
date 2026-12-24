import { firstCrew } from '../src/core/crew'
import type { Store } from '../src/core/store'
import { CREW } from '../src/ui/bots/goons'
import type { Bot, Tool } from '../src/shared/types'

/** the Concierge with two goons that stay, for tests that need somebody by name */
export function team(store: Store) {
  firstCrew(store)
  const add = (id: string, name: string, tools: Tool[]) => { if (store.get('bots', id)) return; const { role, line, mood: _, ...looks } = CREW[name]!; store.put('bots', { id, at: Date.now(), name, role, job: `${role}.`, line, tools, talk: { length: 1, humour: 0 }, looks: { hat: 'none', ...looks } as Bot['looks'] }) }
  add('wren', 'Wren', ['read', 'write', 'web']); add('pip', 'Pip', ['read', 'write'])
}
