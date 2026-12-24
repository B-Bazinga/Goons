/** bun scripts/icons.ts <folder>: writes src/ui/icons.ts from Hugeicons. The folder holds icons.json of the npm package @iconify-json/hugeicons. One set, one line, one ink. */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const set: { icons: Record<string, { body: string }>; aliases?: Record<string, { parent: string }> } = JSON.parse(readFileSync(join(process.argv[2]!, 'icons.json'), 'utf8'))
const NAMES: Record<string, string> = {
  // signs on buttons
  play: 'play', x: 'cancel-01', search: 'search-01', plus: 'add-01', minus: 'minus-sign', check: 'tick-02', dots: 'more-horizontal', 'chevron-down': 'arrow-down-01', 'chevron-right': 'arrow-right-01', 'chevron-left': 'arrow-left-01', 'arrow-up': 'arrow-up-02', back: 'arrow-left-02',
  again: 'refresh', undo: 'undo-03', out: 'link-square-02', enter: 'arrow-turn-backward', wide: 'arrow-expand-01', shuffle: 'shuffle', trash: 'delete-02', copy: 'copy-01', pen: 'pencil-edit-01', compose: 'pencil-edit-02', send: 'sent', panel: 'sidebar-right', power: 'power', key: 'key-01', lock: 'square-lock-02', filter: 'filter-horizontal', grid: 'grid-view', list: 'menu-01', stop: 'stop', sort: 'arrow-up-down', stack: 'layers-01', pause: 'pause',
  // places
  chat: 'bubble-chat', goons: 'robot-01', flows: 'workflow-square-10', apps: 'puzzle', activity: 'activity-01', archive: 'archive', settings: 'settings-01', home: 'dashboard-square-01', ai: 'ai-brain-01', usage: 'chart-histogram', rules: 'shield-01', general: 'user', data: 'database', about: 'information-circle', phone: 'smart-phone-01', bell: 'notification-02', moon: 'moon-02',
  // things
  'message-square': 'message-01', robot: 'robot-01', workflow: 'workflow-square-10', plugs: 'plug-01', person: 'user', people: 'user-group', bolt: 'flash', chart: 'chart-histogram', shield: 'shield-01', info: 'information-circle', globe: 'globe-02', terminal: 'computer-terminal-01', eye: 'view', folder: 'folder-01', folders: 'folder-add', spark: 'sparkles', clock: 'clock-01', hand: 'waving-hand-01', pulse: 'activity-01', graph: 'chart-line-data-01', 'scroll-text': 'task-01', sleep: 'moon-02', box: 'package', mail: 'mail-01', calendar: 'calendar-03', question: 'help-circle', trophy: 'award-01', timer: 'timer-02', today: 'calendar-03',
  // kinds of files
  image: 'image-01', table: 'table', code: 'source-code', tree: 'hierarchy-square-01', text: 'file-02', file: 'file-01', page: 'browser', note: 'note-01', slides: 'presentation-01',
  // rules and kinds of steps
  read: 'file-view', web: 'globe-02', look: 'computer-terminal-01', 'app-look': 'puzzle', address: 'link-01', outside: 'file-edit', delete: 'delete-02', run: 'wrench-01', 'app-change': 'sent', secret: 'key-01', self: 'shield-key', only: 'square-lock-02', measure: 'hard-drive', change: 'file-edit', move: 'folder-transfer', refused: 'unavailable', ask: 'help-circle', done: 'checkmark-circle-02', 'not-done': 'alert-circle',
}
const bad: string[] = [], out = Object.entries(NAMES).map(([k, n]) => { const i = set.icons[n] || set.icons[set.aliases?.[n]?.parent || '']; if (!i) bad.push(`${k}=${n}`); return `  ${JSON.stringify(k)}: ${JSON.stringify(i?.body.replace(/<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5">/g, '<g>').replace(/ (fill="none"|stroke="currentColor"|stroke-linecap="round"|stroke-linejoin="round"|stroke-width="1.5")/g, ''))},` })
if (bad.length) { console.error('Not in the set:', bad.join(', ')); process.exit(1) }
const text = `// Made by scripts/icons.ts. Hugeicons (MIT), hugeicons.com\nexport const ICONS: Record<string, string> = {\n${out.join('\n')}\n}\n`
writeFileSync(join(import.meta.dir, '../src/ui/icons.ts'), text); console.log(`${out.length} icons, ${(text.length / 1000).toFixed(0)} kB`)
