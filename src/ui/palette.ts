import { MAKERS } from '../shared/makers'
import { kindOf, made, nameOf } from './files'
import { verdict } from './chat'
import { bot, esc, ic, when } from './dom'
import { botBy, bots, chats, job, plans, projects, roomOf, S, settings, team } from './state'

/** Everything Goons can do, in one list: type a word, press Enter. */
interface Act { group: string; pic: string; name: string; more?: string; act: string; /** other words for it */ also?: string }
function acts(): Act[] {
  const s = settings(), a = (group: string, icon: string, name: string, act: string, more = '', also = ''): Act => ({ group, pic: `<span class="ico">${ic(icon, 18)}</span>`, name, more, act, also }), dark = (s.theme || 'dark') === 'dark'
  return [
    a('Make something', 'compose', 'New chat', 'data-do="chat-new"', 'Ctrl N', 'talk job task start'),
    a('Make something', 'folders', 'New project', 'data-do="project-new"', 'Chats that belong together', 'group folder'),
    a('Make something', 'robot', 'New goon', 'data-do="new-bot"', 'For a kind of work you have often', 'bot create agent'),
    a('Make something', 'workflow', 'New workflow', 'data-do="flow-new-now"', 'Steps that run on time', 'schedule repeat automation'),
    a('Make something', 'plugs', 'Connect an app', 'data-do="view" data-v="apps"', 'Mail, calendar, drive and more', 'gmail google slack github notion connector'),
    a('Make something', 'bolt', 'Add an AI provider', 'data-do="settings" data-v="ai"', 'A plan you have, or a key', `model key ${MAKERS.map((m) => m.name).join(' ')}`),
    a('Look at', 'pulse', 'What happened today', 'data-do="log" data-v="graph"', 'The day as lines', 'activity history timeline graph'),
    a('Look at', 'scroll-text', 'Every step the goons took', 'data-do="log" data-v="steps"', 'And put a change back', 'record undo log audit'),
    a('Look at', 'text', 'Files the goons made', 'data-do="arch" data-v="files"', '', 'artifacts documents'),
    a('Look at', 'archive', 'Finished jobs', 'data-do="arch" data-v="jobs"', '', 'archive done'),
    a('Look at', 'chart', 'What was used', 'data-do="settings" data-v="usage"', '', 'usage tokens cost limit'),
    a('Look at', 'sleep', 'Retired goons', 'data-do="crew" data-v="retired"', '', 'left revive'),
    a('Change', 'moon', dark ? 'Switch to light' : 'Switch to dark', `data-do="theme" data-v="${dark ? 'light' : 'dark'}"`, '', 'theme look colour'),
    a('Change', 'shield', 'What needs your yes', 'data-do="settings" data-v="rules"', 'Free, ask or never', 'rules permission allow safety'),
    a('Change', 'folder', 'Folders they may always change', 'data-do="settings" data-v="rules"', '', 'permission files'),
    a('Change', 'person', 'What they know about you', 'data-do="settings" data-v="general"', '', 'about me instructions'),
    a('Change', 'bell', s.quiet ? 'Tell me when something happens' : 'Stop telling me when something happens', 'data-do="quiet"', '', 'notification notice quiet'),
    a('Change', 'power', S.info?.alone ? 'Do not start with Windows' : 'Start with Windows', 'data-do="alone"', '', 'autostart boot'),
    a('Change', 'phone', 'Goons on your phone', 'data-do="settings" data-v="general"', s.phoneName ? `With ${s.phoneName}` : 'Through Telegram', 'telegram mobile'),
    a('Change', 'data', 'Your data', 'data-do="settings" data-v="data"', '', 'storage delete copies'),
  ]
}
function found(): Act[] {
  const q = S.pal!.q.trim().toLowerCase().split(/\s+/).filter(Boolean), ok = (x: Act) => { const t = `${x.name} ${x.more || ''} ${x.also || ''}`.toLowerCase(); return q.every((w) => t.includes(w)) }
  const base = acts()
  if (!q.length) return base
  const rest: Act[] = [
    ...chats().map((c): Act => ({ group: 'Chats', pic: `<span class="ico">${ic(c.archived ? 'archive' : 'message-square', 18)}</span>`, name: c.title, more: projects().find((p) => p.id === c.project)?.name || when(c.last), act: `data-do="room" data-id="${c.id}"` })),
    ...bots().filter((b) => b.id !== 'wren').map((b): Act => ({ group: 'Goons', pic: bot(b, 30), name: b.name, more: b.left ? 'Retired' : b.role, act: `data-do="room" data-id="${roomOf(b)}"`, also: b.job })),
    ...[...S.data!.jobs].reverse().filter((j) => !j.part).map((j): Act => ({ group: 'Jobs', pic: bot(botBy(j.bot), 30), name: j.title, more: verdict(j), act: `data-do="room" data-id="${j.id}"`, also: j.request.slice(0, 300) })),
    ...made().map((f): Act => ({ group: 'Files', pic: `<span class="ico">${ic(kindOf(f.path), 20)}</span>`, name: nameOf(f.path), more: job(f.job)?.title, act: `data-do="file" data-id="${f.job}" data-path="${esc(f.path)}"` })),
    ...S.data!.flows.map((f): Act => ({ group: 'Workflows', pic: `<span class="ico">${ic('workflow', 18)}</span>`, name: f.name, more: f.state === 'on' ? 'On' : 'Paused', act: `data-do="flow-edit" data-id="${f.id}"` })),
    ...S.data!.connections.map((c): Act => ({ group: 'Apps', pic: `<span class="ico">${ic('plugs', 18)}</span>`, name: c.name, more: c.state === 'ready' ? 'Connected' : 'Not connected', act: `data-do="app-open" data-id="${c.id}"` })),
    ...plans().map((p): Act => ({ group: 'AI providers', pic: `<span class="ico">${ic('bolt', 18)}</span>`, name: p.name, more: p.signedIn && p.on ? 'In use' : 'Not in use', act: 'data-do="settings" data-v="ai"' })),
    ...team().filter((b) => !b.looks.boss).map((b): Act => ({ group: 'Goons', pic: bot(b, 30), name: `Change ${b.name}`, more: b.role, act: `data-do="edit-bot" data-id="${b.id}"` })),
  ]
  const hit = [...base, ...rest].filter(ok), per = new Map<string, number>()
  return hit.filter((x) => { const n = (per.get(x.group) || 0) + 1; per.set(x.group, n); return n <= 6 })
}
export function paletteLayer(): string {
  if (!S.pal) return ''
  const l = found(), at = Math.min(S.pal.at, l.length - 1)
  let last = ''
  return `<div class="ov top" data-do="pal-shut"><div class="dlg pal" role="dialog" aria-modal="true" aria-label="Find or do anything" data-key="pal"><label class="pks">${ic('search', 18)}<input id="pal" data-in="pal" placeholder="Find or do anything" autocomplete="off" spellcheck="false" aria-label="Find or do anything" value=""><kbd>Esc</kbd></label><div class="pki pll" role="listbox" aria-label="What you can do">${l.map((x, i) => { const h = x.group === last ? '' : `<h3>${x.group}</h3>`; last = x.group; return `${h}<button type="button" role="option" tabindex="-1" data-pal ${x.act}${i === at ? ' class="cur" aria-selected="true"' : ' aria-selected="false"'}>${x.pic}<span>${esc(x.name)}</span>${x.more ? `<small>${esc(x.more)}</small>` : ''}</button>` }).join('') || '<p class="m">Nothing like that. Press Enter to ask the Concierge.</p>'}</div></div></div>`
}
/** true when the key belonged to the list */
export function palKey(e: KeyboardEvent, draw: () => void, ask: (q: string) => void): boolean {
  if (!S.pal) return false
  const n = document.querySelectorAll('[data-pal]').length, go = (i: number) => { e.preventDefault(); S.pal!.at = Math.max(0, Math.min(n - 1, i)); draw(); document.querySelector('.pll .cur')?.scrollIntoView({ block: 'nearest' }) }, at = Math.min(S.pal.at, n - 1)
  if (e.key === 'ArrowDown') go(at + 1); else if (e.key === 'ArrowUp') go(at - 1); else if (e.key === 'Escape') { e.preventDefault(); S.pal = null; draw() }
  else if (e.key === 'Enter') { e.preventDefault(); const b = document.querySelector<HTMLElement>('.pll .cur'); if (b) b.click(); else { const { q } = S.pal; S.pal = null; ask(q) } } else if (e.key === 'Tab') e.preventDefault(); else return false
  return true
}
