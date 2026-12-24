import { esc, ic } from './dom'
import { botBy, chatBy, chats, job, projects, S } from './state'

/** The small menu behind the three dots, and behind a right click. */
const item = (icon: string, label: string, act: string, red = false) => `<button type="button" role="menuitem" ${act}${red ? ' class="red"' : ''}>${ic(icon, 17)}<span>${label}</span></button>`
const line = '<hr>'
export const dots = (kind: string, id: string, label: string) => `<button class="ib dts0" data-do="menu" data-v="${kind}" data-id="${esc(id)}" aria-haspopup="menu" aria-label="More for ${esc(label)}" title="More">${ic('dots', 18)}</button>`
function items(kind: string, id: string): string {
  if (kind === 'move') {
    const c = chatBy(id)
    return `<p class="m">Move to a project</p>${projects().map((p) => `<button type="button" role="menuitemradio" aria-checked="${c?.project === p.id}" data-do="chat-to" data-id="${id}" data-v="${p.id}">${ic('folder', 17)}<span>${esc(p.name)}</span>${c?.project === p.id ? ic('check', 15) : ''}</button>`).join('')}${c?.project ? item('x', 'Take it out of the project', `data-do="chat-to" data-id="${id}" data-v=""`) : ''}${item('folders', 'New project…', `data-do="project-new" data-id="${id}"`)}`
  }
  if (kind === 'chat') {
    const c = chatBy(id)
    if (!c) return ''
    return item('pen', 'Rename', `data-do="chat-rename" data-id="${id}"`) + item('folder', 'Move to a project…', `data-do="menu-to" data-v="move"`) + item('archive', c.archived ? 'Bring it back' : 'Archive', `data-do="chat-archive" data-id="${id}"`) + line + item('trash', 'Delete…', `data-do="ask-drop" data-v="chats" data-id="${id}"`, true)
  }
  if (kind === 'project') return item('compose', 'New chat in it', `data-do="chat-new" data-id="${id}"`) + item('pen', 'Name and notes…', `data-do="project-edit" data-id="${id}"`) + line + item('trash', 'Delete…', `data-do="ask-drop" data-v="project" data-id="${id}"`, true)
  if (kind === 'home') return item('compose', 'New chat', 'data-do="chat-new"') + line + item('trash', 'Empty this chat…', `data-do="ask-drop" data-v="chats" data-id="${id}"`, true)
  if (kind === 'job') { const j = job(id); return item('folder', 'Open the folder', `data-do="folder-open" data-id="${id}"`) + item('scroll-text', 'Every step of it', `data-do="steps" data-id="${id}"`) + (j?.state === 'done' && !j.part && !j.flow ? item('workflow', 'Make it a workflow', `data-do="flow-from" data-id="${id}"`) : '') + (j && ['done', 'notdone', 'stopped'].includes(j.state) && !j.part ? line + item('trash', 'Delete…', `data-do="ask-drop" data-v="jobs" data-id="${id}"`, true) : '') }
  if (kind === 'bot') { const b = botBy(id); return b?.left ? item('undo', 'Bring it back', `data-do="keep" data-id="${id}"`) + line + item('trash', 'Delete for good…', `data-do="ask-drop" data-v="bot" data-id="${id}"`, true) : '' }
  return ''
}
export function menuLayer(): string {
  const m = S.menu
  if (!m) return ''
  return `<div class="pko" data-do="menu-shut" data-key="menu"><div class="mnu" role="menu" style="left:${m.x}px;top:${m.y}px">${items(m.kind, m.id)}</div></div>`
}
export function openMenu(kind: string, id: string, x: number, y: number) {
  const rows = kind === 'move' ? projects().length + 2 : 5
  S.menu = { kind, id, x: Math.max(8, Math.min(x, innerWidth - 250)), y: Math.max(8, Math.min(y, innerHeight - rows * 40 - 20)) }
}
export const count = () => chats().filter((c) => c.archived).length
