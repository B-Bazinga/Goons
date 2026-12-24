import type { Bot } from '../shared/types'
import * as B from './bots/goons'
import { botsView, change, dirty, E, edit, fresh } from './bots'
import { archiveView, shown } from './archive'
import { chat, first, ring } from './chat'
import { looks } from './files'
import { copyPicture, resketch, TEXTS } from './draw'
import { F, FLOW_DO, FLOW_IN, flowDirty, flowsView } from './flows'
import { mark, wordmark } from './mark'
import { menuLayer, openMenu } from './menu'
import { paletteLayer, palKey } from './palette'
import { esc, ic, patch } from './dom'
import { appsView, dialog } from './apps'
import { settingsView } from './settings'
import { PICK_DO, pickKey, pickLayer, shutPick } from './pick'
import { MAKERS } from '../shared/makers'
import { recordView } from './record'
import { botBy, bots, call, chatBy, connect, drawNow, ENDED, front, give, isHome, job, known, left, onDraw, open, plans, redraw, roomBot, roomOf, S, say, SLIM, type Section, settings, team, type View, ZONE, zone } from './state'

const app = document.getElementById('app')!
const NAV: [View, string, string][] = [['chat', 'Chat', 'chat'], ['bots', 'Goons', 'goons'], ['flows', 'Workflows', 'flows'], ['apps', 'Apps', 'apps'], ['record', 'Activity', 'activity'], ['archive', 'Archive', 'archive'], ['settings', 'Settings', 'settings']]
const VIEWS: Record<View, () => string> = { chat, bots: botsView, flows: flowsView, apps: appsView, record: recordView, archive: archiveView, settings: settingsView }

const dark = matchMedia('(prefers-color-scheme: dark)')
let dressed = ''
/** light or dark, also for the bar on top that Windows draws */
function theme() {
  const t = S.data?.settings[0]?.theme || 'dark', now = t === 'auto' ? (dark.matches ? 'dark' : 'light') : t
  if (now === dressed) return
  dressed = now; document.documentElement.dataset.theme = now
  ;(globalThis as { goonsTheme?: (light: boolean) => void }).goonsTheme?.(now === 'light')
  resketch()
}
dark.addEventListener('change', () => theme())
SLIM.addEventListener('change', () => { S.side = !SLIM.matches; redraw() })
const tab = ([v, n, i]: [View, string, string], x: number, asks: number) => `<button data-do="view" data-v="${v}" title="${n} (Ctrl ${x + 1})"${S.view === v ? ' aria-current="page"' : ''}>${ic(i, 26)}<span>${n}</span>${v === 'chat' && asks && S.view !== 'chat' ? `<em aria-label="${asks} waiting for you"></em>` : ''}</button>`
onDraw(() => {
  theme()
  if (S.busy === 'router' && S.data && routerKey() !== routed) { S.busy = ''; S.dialog = null; setTimeout(() => say('OpenRouter is ready.'), 0) }
  if (!S.data) { patch(app, `<div class="off">${wordmark(44, 'quiet')}<p class="m">Waking the goons…</p></div>`); return }
  const over = `${dialog()}<p class="toast${S.toast ? ' on' : ''}" role="status">${esc(S.toast)}</p>${pickLayer()}${menuLayer()}${paletteLayer()}`
  if (!S.data.settings[0]?.started) { patch(app, `<div data-key="first">${first()}</div>${over}`); return }
  if (!isHome(S.room) ? !job(S.room) : !roomBot()) S.room = 'boss'
  if (S.view === 'chat') { S.seen.set(S.room, Date.now()); if (isHome(S.room)) for (const j of S.data.jobs) if ((j.home || 'boss') === S.room) S.seen.set(j.id, Date.now()) } // a result that was read in one place is not new in the other
  const ms = document.getElementById('ms'), low = !ms || ms.scrollHeight - ms.scrollTop - ms.clientHeight < 90, was = ms?.dataset.key
  const asks = open().length, busy = S.data.jobs.some((j) => !ENDED.includes(j.state) && !['paused', 'resting'].includes(j.state)) || S.thinking.size
  const rail = `<nav class="rail" aria-label="Goons"><button class="mk" data-do="room" data-id="boss" title="${asks ? 'A goon needs you' : busy ? 'The goons are working' : 'All quiet'}">${MARKS[asks ? 'call' : busy ? 'working' : 'quiet']}</button>${NAV.slice(0, -1).map((x, i) => tab(x, i, asks)).join('')}<div class="gs">${plans().filter((p) => p.signedIn && p.on).slice(0, 4).map((p) => `<button class="gau" data-do="settings" data-v="ai" title="${esc(p.name)}: ${known(p) ? `${left(p) <= 0.005 ? 'used up' : `${Math.round((1 - left(p)) * 100)}% used`}. ${ZONE[zone(1 - left(p))]}` : p.engine === 'key' ? 'paid by use' : 'not measured yet'}">${ring(p)}</button>`).join('')}</div>${tab(NAV.at(-1)!, NAV.length - 1, 0)}</nav>`
  patch(app, `<div class="app" data-key="app"${S.dialog || S.pal ? ' inert' : ''}>${rail}<main class="body" data-key="v-${S.view}">${VIEWS[S.view]()}</main></div>${S.online ? '' : '<p class="lost" role="alert">Goons is not answering. Trying again…</p>'}${over}`)
  const now = document.getElementById('ms')
  if (now && (low || was !== now.dataset.key)) now.scrollTop = now.scrollHeight
  if (asks > called && !settings().quiet) (globalThis as { goonsCall?: () => void }).goonsCall?.()
  called = asks
  document.title = asks ? `(${asks}) Goons` : 'Goons'
  files(); artifacts(); looks(); follow()
})
let chosen = ''
/** in a narrow window, what was just chosen comes into sight */
function follow() {
  const now = `${S.view}|${S.section}|${S.line}|${S.deed}`
  if (now === chosen) return
  chosen = now
  const row = document.querySelector<HTMLElement>('.sn'), at = row?.querySelector<HTMLElement>('[aria-current]')
  if (row && at && row.scrollWidth > row.clientWidth) row.scrollLeft = at.offsetLeft - (row.clientWidth - at.offsetWidth) / 2
  if (S.view === 'record' && (S.line || S.deed)) document.querySelector('.rc > aside')?.scrollIntoView({ block: 'nearest' })
}
let looked = ''
/** every file the goons made, looked up again when a job ended or was taken away */
function artifacts(fresh = false) {
  const k = S.data!.jobs.filter((j) => ENDED.includes(j.state)).map((j) => `${j.id}${j.ended}`).join()
  if (k === looked && !fresh) return
  looked = k
  void call<NonNullable<typeof S.made>>('artifacts').then((l) => { if (l) { S.made = l; redraw() } })
}
let called = 0
/** OpenRouter came back with a yes: the window that waited for it closes */
let routed = ''
const routerKey = () => JSON.stringify(plans().filter((p) => p.maker === 'openrouter').map((p) => [p.id, p.key]))
// made once for this screen, and again when the window moves to one with other pixels
const faces = () => ({ quiet: mark(46), working: mark(46, 'working'), call: mark(46, 'call') })
let MARKS = faces(), sharp = devicePixelRatio
let asked = ''
/** the files of the open job, looked up again whenever something happened in it */
function files() {
  const j = S.view === 'chat' && !isHome(S.room) ? job(S.room) : undefined
  if (!j) return
  const k = `${j.id}${j.state}${S.data!.deeds.filter((d) => d.job === j.id).length}`
  if (k === asked) return
  asked = k
  void call<{ path: string; size: number; at: number }[]>('files', { job: j.id }).then((l) => { if (l) { S.files.set(j.id, l); redraw() } })
}
/** draws at once, so what was just asked for is there to be used */
const soon = (f: () => void) => { drawNow(); f() }
const go = (room: string) => { S.view = 'chat'; if (!room.startsWith('chat:') || chatBy(room)) S.into = ''; if (room !== S.room) S.earlier = 60; S.room = room; S.no = ''; S.error = ''; redraw(); soon(() => document.querySelector<HTMLTextAreaElement>('.co textarea')?.focus()) }
const box = (q: string) => document.querySelector<HTMLTextAreaElement>(q)
const grow = (t: HTMLTextAreaElement) => { t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, 180)}px` }
const any = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)]!

const show = (d: typeof S.dialog) => { S.dialog = d; S.error = ''; S.sure = ''; S.busy = ''; soon(() => (document.querySelector<HTMLElement>('.dlg input, .dlg .b[data-tone=main]') || document.querySelector<HTMLElement>('.dlg button'))?.focus()) }
const shut = () => { S.dialog = null; S.error = ''; S.sure = ''; S.busy = ''; redraw() }
function section(v: Section) {
  S.view = 'settings'; S.section = v; S.error = ''; S.sure = ''
  if (v !== 'ai' && v !== 'usage' && v !== 'rules') void call<NonNullable<typeof S.info>>('data').then((i) => { if (i) { S.info = i; redraw() } })
}
/** what the forms on top send, and what is said when it worked */
const FORMS: Record<string, (v: Record<string, string>) => Promise<string | undefined>> = {
  provider: async (v) => { const d = S.dialog as { maker: string; id?: string }; return (await call('provider', { ...v, maker: d.maker, id: d.id })) ? (d.id ? 'Saved.' : `${v.name?.trim() || (d.maker === 'custom' ? 'The provider' : MAKERS.find((m) => m.id === d.maker)!.name)} is ready.`) : undefined },
  'chat-name': async (v) => ((await call('chat', { id: (S.dialog as { id: string }).id, title: v.title })) === undefined ? undefined : 'Renamed.'),
  project: async (v) => { const d = S.dialog as { id?: string; chat?: string }, r = await call<{ id: string }>('project', { id: d.id, name: v.name, about: v.about }); if (r && d.chat) await call('chat', { id: d.chat, project: r.id }); return r ? (d.id ? 'Saved.' : 'The project is there.') : undefined },
  phone: async (v) => { const r = await call<NonNullable<typeof S.pair>>('phone-key', { key: v.key }); if (!r) return undefined; S.pair = r; return 'One step is left.' },
  'own-app': async (v) => { const r = await call<{ id: string }>('app-add', v); if (r) setTimeout(() => show({ t: 'app', id: r.id }), 0); return r ? 'Connecting.' : undefined },
}

const start = (project = '') => { S.into = project; if (project) S.shut.delete(project); go(`chat:${crypto.randomUUID().slice(0, 13)}`) }
const wordsFor = (r: unknown, t: string) => { if (r !== undefined) say(t) }
/** the deed behind the window that asks before something goes */
async function dropNow() {
  const d = S.dialog
  if (d?.t !== 'drop') return
  S.busy = 'drop'; redraw()
  const r = d.what === 'chats' ? await call('chat-drop', { ids: d.ids, files: d.files }) : d.what === 'jobs' ? await call('forget', { jobs: d.ids, files: d.files }) : d.what === 'project' ? await call('project-drop', { id: d.ids[0], chats: !!d.chats, files: d.files }) : d.what === 'bot' ? await call('bot-drop', { id: d.ids[0] }) : await call('file-drop', { files: d.ids.map((x) => ({ job: x.slice(0, x.indexOf('|')), path: x.slice(x.indexOf('|') + 1) })) })
  S.busy = ''
  if (r !== undefined) {
    S.dialog = null; S.arch.on.clear()
    if (!isHome(S.room) ? !job(S.room) : S.room.startsWith('chat:') && !chatBy(S.room)) S.room = 'boss'
    if (d.what === 'bot') edit(team()[0]!)
    for (const x of d.ids) S.files.delete(x.split('|')[0]!)
    asked = ''; artifacts(true)
    say(d.what === 'files' ? 'It is in the Recycle Bin.' : d.what === 'chats' && !d.ids[0]!.startsWith('chat:') ? 'Emptied.' : 'Deleted.')
  }
  redraw()
}
const DO: Record<string, (d: DOMStringMap) => void> = {
  // chats, projects and the archive
  'chat-new': (d) => start(d.id), find: () => { S.pal = { q: '', at: 0 }; if (!S.info) void call<NonNullable<typeof S.info>>('data').then((i) => { if (i) S.info = i }); soon(() => document.querySelector<HTMLInputElement>('#pal')?.focus()) }, 'pal-shut': () => { S.pal = null },
  menu: () => {}, 'menu-shut': () => {}, 'menu-to': () => {},
  'chat-rename': (d) => show({ t: 'chat-name', id: d.id! }), 'chat-to': (d) => void call('chat', { id: d.id, project: d.v || null }).then((r) => wordsFor(r, d.v ? 'Moved.' : 'Taken out.')),
  'chat-archive': (d) => { const c = chatBy(d.id!); if (!c) return; const on = !c.archived; void call('chat', { id: c.id, archived: on }).then((r) => { if (r !== undefined && on && S.room === c.id && S.view === 'chat') S.room = 'boss'; wordsFor(r, on ? 'It is in the archive.' : 'It is back in the list.') }) },
  'project-new': (d) => show({ t: 'project', chat: d.id }), 'project-edit': (d) => show({ t: 'project', id: d.id }),
  fold: (d) => { if (!S.shut.delete(d.id!)) S.shut.add(d.id!); localStorage.setItem('shut', JSON.stringify([...S.shut])) }, 'chats-more': () => { S.chats += 30 },
  'ask-drop': (d) => { if (!S.info) void call<NonNullable<typeof S.info>>('data').then((i) => { if (i) { S.info = i; redraw() } }); show({ t: 'drop', what: d.v as 'jobs', ids: [d.id!], files: true }) }, drop: () => void dropNow(),
  'drop-files': () => { if (S.dialog?.t === 'drop') S.dialog.files = !S.dialog.files }, 'drop-chats': () => { if (S.dialog?.t === 'drop') { S.dialog.chats = !S.dialog.chats; S.dialog.files = S.dialog.chats } },
  arch: (d) => { S.view = 'archive'; S.error = ''; if (S.arch.tab !== d.v) { S.arch.on.clear(); S.arch.more = 60 } S.arch.tab = d.v as 'jobs' }, 'arch-more': () => { S.arch.more += 60 }, 'arch-grid': (d) => { S.arch.grid = !!d.v }, 'arch-clear': () => { Object.assign(S.arch, { q: '', goon: '', kind: '', end: '', group: '' }); S.arch.on.clear(); const q = document.querySelector<HTMLInputElement>('[data-in=arch-q]'); if (q) q.value = '' },
  'shelf-kind': (d) => { S.shelf = d.v || '' }, 'shelf-fold': (d) => { S.folds.set(d.id!, !!d.v) }, 'shelf-more': () => { S.shelves += 12 }, 'arch-none': () => S.arch.on.clear(), 'arch-all': () => { for (const x of shown()) S.arch.on.add(x.id) },
  'arch-pick': (d) => { if (!S.arch.on.delete(d.id!)) S.arch.on.add(d.id!) }, 'arch-drop': () => { const l = shown().map((x) => x.id).filter((x) => S.arch.on.has(x)); if (l.length) show({ t: 'drop', what: S.arch.tab, ids: l, files: true }) },
  // the day
  log: (d) => { S.view = 'record'; S.log = d.v as 'graph'; S.error = '' }, day: (d) => { S.day = +d.v!; S.line = '' }, 'day-in': (d) => { S.day = +d.v!; S.reach = 1; S.line = '' }, reach: (d) => { S.reach = +d.v! as 1; S.line = '' }, what: (d) => { S.what = d.v as 'time' }, line: (d) => { S.line = S.line === d.id ? '' : d.id || '' },
  pov: (d) => { S.pov = S.pov === d.v ? '' : d.v || ''; S.line = ''; S.deed = '' }, wide: (d) => { if (!S.wide.delete(d.id!)) S.wide.add(d.id!) }, 'job-fold': (d) => { S.folds.set(d.id!, !!d.v) },
  // diagrams
  diagram: (d) => { const t = TEXTS[+d.i!]; if (t) show({ t: 'diagram', text: t, zoom: 1 }) }, zoom: (d) => { if (S.dialog?.t === 'diagram') S.dialog.zoom = Math.min(4, Math.max(0.25, S.dialog.zoom * (d.v === '1' ? 1.25 : 0.8))) },
  'diagram-copy': (d) => { const t = d.i === '-1' ? S.dialog?.t === 'diagram' && S.dialog.text : TEXTS[+d.i!]; if (t) void copyPicture(t).then((ok) => say(ok ? 'Copied as a picture.' : 'Copying did not work here.')) }, 'diagram-text': () => { if (S.dialog?.t === 'diagram') void navigator.clipboard.writeText(S.dialog.text).then(() => say('Copied.')) },
  'diagram-fix': () => void call('say', { room: S.room, text: 'The diagram in your last answer could not be drawn, because its Mermaid code has a mistake. Please correct it and give the answer again.' }),
  // goons and rules
  crew: (d) => { S.view = 'bots'; S.crew = d.v as 'team'; S.error = ''; const l = d.v === 'retired' ? bots().filter((b) => b.left && b.id !== 'wren').sort((a, b) => b.left! - a.left!) : team(); if (l[0]) edit(l[0]) }, 'flow-new-now': () => { S.view = 'flows'; DO['flow-new']!({}) },
  rule: (d) => { const { [d.id as 'web']: _, ...r } = settings().rules || {}; void call('settings', { rules: d.v ? { ...r, [d.id!]: d.v } : r }) }, 'rules-back': () => void call('settings', { rules: {} }).then((r) => wordsFor(r, 'Everything is back to normal.')),
  'app-ask-all': (d) => void call('app', { id: d.id, free: [] }),
  view: (d) => { if (d.v === 'settings') return section(S.view === 'settings' ? 'home' : S.section); if (d.v === 'bots' && S.crew === 'retired') { S.crew = 'team'; if (!dirty()) edit(team()[0]!) } S.view = d.v as View; S.error = ''; S.sure = '' },
  room: (d) => go(d.id!),
  call: (d) => { go(roomOf(bots().find((x) => x.id === d.id)!)) },
  side: () => { S.side = !S.side }, settled: () => void call('settings', { settled: true }),
  settings: (d) => section(d.v as Section), days: (d) => { S.days = +d.v! }, sure: (d) => { S.sure = d.id! },
  theme: (d) => void call('settings', { theme: d.v }), quiet: () => void call('settings', { quiet: !settings().quiet }),
  'folder-add': async () => { S.busy = 'folder'; redraw(); const p = await call<string>('pick-folder'); S.busy = ''; if (p && (await call('settings', { folders: [...(settings().folders || []), p] })) !== undefined) say('The goons may change files there now.'); redraw() },
  'folder-drop': (d) => void call('settings', { folders: (settings().folders || []).filter((f) => f !== d.v) }), place: (d) => void call('open-place', { what: d.v }),
  'clear-kept': async () => { S.busy = 'clear-kept'; redraw(); const r = await call('clear-kept'); S.busy = ''; if (r !== undefined) { S.dialog = null; say('The kept copies are gone.'); section('data') } redraw() },
  // the window on top
  close: () => shut(), 'close-bg': () => shut(), dialog: (d) => show({ t: d.v } as typeof S.dialog),
  provider: (d) => show({ t: 'provider', maker: d.v!, id: d.id }), 'first-key': () => { void call('settings', { started: true }); section('ai') },
  'provider-remove': (d) => { S.sure = ''; void call('provider-remove', { id: d.id }).then((r) => { if (r !== undefined) say('Removed, and its key is deleted.') }) },
  'own-app': (d) => show({ t: 'own-app', way: d.v as 'url' }), 'app-open': (d) => { S.acts = ''; show({ t: 'app', id: d.id! }) },
  'app-add': (d) => void call<{ id: string }>('app-add', { slug: d.v }).then((r) => { if (r) show({ t: 'app', id: r.id }) }),
  'app-on': (d) => { const c = S.data!.connections.find((x) => x.id === d.id)!; void call('app', { id: c.id, on: c.state !== 'ready' }) },
  'app-strict': (d) => { const c = S.data!.connections.find((x) => x.id === d.id)!; void call('app', { id: c.id, strict: !c.strict }) },
  'app-free': (d) => { const c = S.data!.connections.find((x) => x.id === d.id)!, f = (c.free || []).filter((x) => x !== d.v); void call('app', { id: c.id, free: d.to ? [...f, d.v] : f }) },
  'app-bot': (d) => { const c = S.data!.connections.find((x) => x.id === d.id)!, all = team().map((b) => b.id), now = c.bots || all, next = now.includes(d.v!) ? now.filter((x) => x !== d.v) : [...now, d.v!]; void call('app', { id: c.id, bots: next.length === all.length ? null : next }) },
  'app-retry': (d) => void call('app-retry', { id: d.id }), 'app-remove': (d) => { S.sure = ''; void call('app-remove', { id: d.id }).then((r) => { if (r !== undefined) { S.dialog = null; say('Removed, with its sign-in.') } }) },
  'app-again': (d) => void call('app-again', { id: d.id }),
  'app-join': (d) => void call<{ id: string }>('app-join', { slug: d.v }).then((r) => { if (r) show({ t: 'app', id: r.id }) }),
  'hub-out': () => { S.sure = ''; void call('hub-out').then((r) => { if (r !== undefined) say('Signed out.') }) },
  setup: (d) => void call('setup', { id: d.id }), 'setup-stop': (d) => void call('setup', { id: d.id, stop: true }), 'router-in': () => { routed = routerKey(); S.busy = 'router'; void call('router-in').then((r) => { if (r === undefined) { S.busy = ''; redraw() } }) },
  'phone-drop': () => void call('phone-key', { key: null }).then((r) => { if (r !== undefined) { S.pair = null; S.sure = ''; say('Your phone is cut off from Goons.') } }), 'phone-code': () => void call<NonNullable<typeof S.pair>>('phone-code').then((r) => { if (r) { S.pair = r; redraw() } }),
  'file-copy': () => { if (S.dialog?.t === 'file') void navigator.clipboard.writeText(S.dialog.text || '').then(() => say('Copied.')) }, 'file-out': () => { if (S.dialog?.t === 'file') void call('open', { job: S.dialog.job, path: S.dialog.path }) },
  'edit-bot': (d) => { S.view = 'bots'; S.error = ''; S.crew = botBy(d.id)?.left ? 'retired' : 'team'; edit(bots().find((b) => b.id === d.id)!) },
  yes: (d) => void call('answer', { ask: d.id, answer: 'yes' }), folder: (d) => void call('answer', { ask: d.id, answer: 'folder' }),
  no: (d) => { S.no = d.id!; soon(() => document.querySelector<HTMLInputElement>('form[data-form=no] input')?.focus()) },
  copy: (d) => { const m = S.data!.messages.find((x) => x.id === d.id); if (m) void navigator.clipboard.writeText(m.answer || m.text).then(() => { S.copied = m.id; redraw(); setTimeout(() => { S.copied = ''; redraw() }, 1800) }, () => { S.error = 'Copying did not work here.'; redraw() }) },
  attach: () => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.onchange = () => void give(i.files || []); i.click() }, ungive: (d) => { S.give = S.give.filter((f) => f.path !== d.id) },
  steps: (d) => { S.view = 'record'; S.log = 'steps'; S.only = d.id!; S.pov = ''; S.deeds = 'all'; S.deed = ''; S.seek = '' }, more: () => { S.more += 150 }, earlier: () => { S.earlier += 60 },
  stop: (d) => void call('stop', { job: d.id }), carry: (d) => void call('carry', { job: d.id }),
  file: async (d) => { const f = await call<{ text: string | null; picture?: string; page?: string } | null>('peek', { job: d.id, path: d.path }); if (f === null) void call('open', { job: d.id, path: d.path }); else if (f) show({ t: 'file', job: d.id!, path: d.path!, ...f }) }, 'file-view': (d) => { if (S.dialog?.t === 'file') S.dialog.code = d.v === 'code' }, 'folder-open': (d) => void call('open', { job: d.id }),
  deed: (d) => { S.deed = d.id!; S.error = '' }, deeds: (d) => { S.deeds = d.v!; S.deed = '' }, undo: (d) => void call('undo', { deed: d.id }),
  look: () => { S.looking = true; void call('look').then(() => { S.looking = false; redraw() }) },
  credits: () => { if (!S.credits) void call<string>('credits').then((t) => { S.credits = t || ''; redraw() }) },
  'plan-on': (d) => void call('plan', { id: d.id, on: !plans().find((p) => p.id === d.id)!.on }), 'plan-first': (d) => void call('plan', { id: d.id, first: true }),
  idea: (d) => { const t = box('.fi textarea, .co textarea')!; t.value = d.t!; S.drafts.set(S.room, d.t!); t.focus(); grow(t) }, skip: () => void call('settings', { started: true }),
  // bots
  edit: (d) => { S.error = ''; edit(bots().find((b) => b.id === (d.id === '@' ? E.d!.id : d.id)) || team()[0]!) },
  ...FLOW_DO((r) => go(r), (t) => { go('boss'); const b = box('.co textarea')!; b.value = t; S.drafts.set('boss', t); b.focus(); grow(b) }),
  keep: (d) => void call('keep', { id: d.id }).then((r) => { if (r !== undefined) say(`${botBy(d.id)?.name} is on the team.`); S.crew = 'team'; if (E.d?.id === d.id) { edit(botBy(d.id)!); redraw() } }),
  'skip-ask': (d) => void call('answer', { ask: d.id, answer: 'no' }),
  'lesson-drop': (d) => void call('lesson-remove', { id: d.id }), alone: () => void call<boolean>('autostart', { on: !S.info?.alone }).then((r) => { if (r !== undefined && S.info) { S.info.alone = r; redraw() } }),
  'new-bot': () => { S.view = 'bots'; S.crew = 'team'; S.error = ''; E.tab = 'work'; E.turn = 0; fresh(); soon(() => box('#b-job')?.focus()) },
  tab: (d) => { E.tab = d.v! }, st: (d) => { E.st = d.v! },
  'look-set': (d) => { E.own = true; change((x) => Object.assign(x.looks, { [d.k!]: d.v })) },
  set: (d) => change((x) => { if (d.k === 'length' || d.k === 'humour') x.talk[d.k] = +d.v!; else if (d.k === 'cheer') { x.looks.cheer = d.v; E.st = 'working'; setTimeout(() => { E.st = 'done'; redraw() }, 500) } else { x.looks.face = d.v!; x.looks.tempo = B.MOODS.find((m) => m[0] === d.v)![2] } }),
  tool: (d) => change((x) => { const t = d.v as Bot['tools'][number]; x.tools = x.tools.includes(t) ? x.tools.filter((y) => y !== t) : [...x.tools, t] }),
  'undo-look': () => { const p = E.past.pop(); if (p) { E.d = JSON.parse(p); E.saved = '' } },
  dice: () => { E.own = true; change((x) => { const m = any(B.MOODS); Object.assign(x.looks, { kind: any(Object.keys(B.KINDS)), color: any(Object.keys(B.COLORS)), hat: any(Object.keys(B.HATS)), eyes: any(Object.keys(B.EYES)), wear: any(Object.keys(B.WEAR)), face: m[0], tempo: m[2], seed: Math.floor(Math.random() * 97) }) }) },
  'save-bot': async () => { const was = !!E.d!.id, n = E.d!.name, r = await call<{ id: string }>('bot', E.d); if (r) { const b = bots().find((x) => x.id === r.id); if (b) edit(b); E.saved = was ? 'Saved.' : `${n} is on the team.`; E.st = 'done'; setTimeout(() => { E.st = 'idle'; redraw() }, 2500) } redraw() },
  dismiss: async () => { const { id, name } = E.d!; if ((await call('dismiss', { id })) !== undefined) { S.crew = 'retired'; edit(botBy(id)!); say(`${name} is retired. One click brings it back.`) } },
}
document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest('a')
  if (a) { e.preventDefault(); if (/^https?:/.test(a.href)) void call('open', { url: a.href }); return }
  const b = (e.target as Element).closest<HTMLElement>('[data-do]')
  if (!b || b.getAttribute('aria-disabled') === 'true' || (b.classList.contains('ov') && e.target !== b)) return
  const m = S.menu
  S.menu = null
  if (b.dataset.do === 'menu') { const r = b.getBoundingClientRect(); if (m?.id !== b.dataset.id) openMenu(b.dataset.v!, b.dataset.id!, r.right - 230, r.bottom + 4); drawNow(); document.querySelector<HTMLElement>('.mnu button')?.focus(); return }
  if (b.dataset.do === 'menu-to' && m) { openMenu(b.dataset.v!, m.id, m.x, m.y); drawNow(); return }
  if (b.hasAttribute('data-pal')) S.pal = null
  DO[b.dataset.do!]?.(b.dataset); drawNow()
})
document.addEventListener('contextmenu', (e) => { const r = (e.target as Element).closest<HTMLElement>('[data-menu]'); if (!r) return; e.preventDefault(); openMenu(r.dataset.menu!, r.dataset.id!, e.clientX, e.clientY); drawNow() })
let late: Timer | undefined
Object.assign(DO, PICK_DO(new Proxy({}, { get: (_, k: string) => IN[k] }) as typeof IN))
const IN: Record<string, (v: string, el: HTMLInputElement) => void> = {
  ...FLOW_IN,
  pal: (v) => { if (S.pal) { S.pal.q = v; S.pal.at = 0 } }, 'arch-q': (v) => { S.arch.q = v; S.arch.on.clear() },
  ...Object.fromEntries((['goon', 'kind', 'end', 'group', 'by', 'sort'] as const).map((k) => [`arch-${k}`, (v: string) => { Object.assign(S.arch, { [k]: v }); S.arch.on.clear() }])), acts: (v) => { S.acts = v }, apps: (v) => { S.apps = v }, say: (v) => { S.drafts.set(S.room, v) }, about: (v) => { settings().about = v; clearTimeout(late); late = setTimeout(() => void call('settings', { about: v }).then((r) => { if (r !== undefined) say('Saved.') }), 900) },
  cap: (v, el) => void call('plan', { id: el.dataset.id, cap: +v }),
  'pick-q': (v) => { if (S.pick) { S.pick.q = v; S.pick.at = 0 } },
  seek: (v) => { S.seek = v; S.deed = '' }, reserve: (v) => { settings().reserve = +v; clearTimeout(late); late = setTimeout(() => void call('settings', { reserve: +v }), 250) }, model: (v, el) => void call('plan', { id: el.dataset.id, model: v }),
  'b-name': (v) => change((x) => { x.name = v }, false), 'b-role': (v) => change((x) => { x.role = v }, false), 'b-line': (v) => change((x) => { x.line = v }, false),
  'b-job': (v) => { change((x) => { x.job = v }, false); if (!E.d!.id && !E.own) { const { name } = E.d!; clearTimeout(late); late = setTimeout(() => { const t = E.d!.tools; fresh(v); E.d!.tools = t; if (!v.trim()) E.d!.name = name; const n = document.querySelector<HTMLInputElement>('.nm'), r = document.querySelector<HTMLInputElement>('#b-role'); if (n) n.value = E.d!.name; if (r) r.value = E.d!.role; redraw() }, 260) } },
  color: (v) => { E.own = true; change((x) => { x.looks.color = v }, false) }, pace: (v) => change((x) => { x.looks.tempo = +(2.3 - +v).toFixed(2) }, false), energy: (v) => change((x) => { x.looks.energy = +v }, false),
}
document.addEventListener('input', (e) => { const el = e.target as HTMLInputElement; if (el instanceof HTMLTextAreaElement && el.dataset.in === 'say') grow(el); const f = IN[el.dataset.in || '']; if (f) { f(el.value, el); redraw() } })
document.addEventListener('submit', (e) => {
  e.preventDefault()
  const f = e.target as HTMLFormElement
  if (f.dataset.form === 'no') { void call('answer', { ask: f.dataset.id, answer: 'no', reason: f.querySelector('input')!.value }); S.no = ''; redraw(); return }
  if (FORMS[f.dataset.form!]) {
    if (S.busy && S.busy !== 'router') return
    const v = Object.fromEntries([...new FormData(f)].map(([k, x]) => [k, String(x)]))
    S.busy = S.dialog!.t; S.error = ''; redraw()
    void FORMS[f.dataset.form!]!(v).then((r) => { S.busy = ''; if (r) { S.dialog = null; say(r) } redraw() })
    return
  }
  if (f.dataset.form === 'words') { const i = f.querySelector('input')!; if (!i.value.trim()) { i.focus(); return } void call('answer', { ask: f.dataset.id, answer: 'yes', reason: i.value.trim() }); return }
  if (f.dataset.form === 'lesson') { const i = f.querySelector('input')!, w = i.value.trim(); if (w) void call('lesson', { text: w }).then((r) => { if (r) { i.value = ''; redraw() } }); else i.focus(); return }
  const t = f.querySelector('textarea')!, v = t.value.trim(), room = S.room
  if (S.giving) { S.error = 'One moment, the file is still being added.'; redraw(); return }
  if (!v && !S.give.length) { t.focus(); return }
  if (f.dataset.form === 'first') void call('settings', { started: true })
  void call('say', { room: f.dataset.form === 'first' ? 'boss' : S.room, text: v, files: S.give.map((x) => x.path), ...(S.into && S.room.startsWith('chat:') ? { project: S.into } : {}) }).then((r) => { if (r !== undefined) { t.value = ''; S.drafts.delete(room); S.give = []; grow(t); redraw() } })
  const ms = document.getElementById('ms'); if (ms) ms.scrollTop = ms.scrollHeight
})
document.addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement
  if (pickKey(e, IN)) return
  if (palKey(e, drawNow, (q) => { go('boss'); const b = box('.co textarea')!; b.value = q; S.drafts.set('boss', q); b.focus(); grow(b) })) return
  if (S.menu) { const l = [...document.querySelectorAll<HTMLElement>('.mnu button')], i = l.indexOf(document.activeElement as HTMLElement); if (e.key === 'Escape') { e.preventDefault(); S.menu = null; drawNow() } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length]?.focus() } return }
  if ((e.key === 'Enter' || e.key === ' ') && t instanceof SVGElement && t.dataset.do) { e.preventDefault(); DO[t.dataset.do]?.(t.dataset); drawNow(); return }
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && t instanceof HTMLTextAreaElement && t.form) { e.preventDefault(); t.form.requestSubmit() }
  const c = e.ctrlKey || e.metaKey
  if (S.dialog) { if (e.key === 'Escape') shut(); return }
  if (c && e.key === 'k' && S.data?.settings[0]?.started) { e.preventDefault(); DO.find!({}) }
  if (c && !e.shiftKey && e.key === 'n' && S.data?.settings[0]?.started) { e.preventDefault(); start(); drawNow() }
  if (c && NAV[+e.key - 1] && S.data?.settings[0]?.started) { e.preventDefault(); DO.view!({ v: NAV[+e.key - 1]![0] }); drawNow() }
  if (e.key === 'Escape' && S.no) { S.no = ''; redraw() }
})
document.addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); document.querySelector('[data-drop]')?.classList.add('over') } })
document.addEventListener('dragleave', (e) => { if (!(e as DragEvent).relatedTarget) document.querySelector('[data-drop]')?.classList.remove('over') })
document.addEventListener('drop', (e) => { e.preventDefault(); document.querySelector('[data-drop]')?.classList.remove('over'); if (e.dataTransfer?.files.length && S.view === 'chat' && !S.dialog) void give(e.dataTransfer.files) })
// a key that was just pasted is tried without another click
document.addEventListener('paste', (e) => { const el = e.target as HTMLInputElement; if (el.dataset?.paste) setTimeout(() => { if (el.value.trim().length > 15) el.form?.requestSubmit() }, 0) })
document.addEventListener('paste', (e) => { if (e.clipboardData?.files.length && S.view === 'chat' && S.data?.settings[0]?.started) { e.preventDefault(); void give(e.clipboardData.files) } })
addEventListener('beforeunload', (e) => { if ((S.view === 'bots' && dirty() && E.d?.id) || (S.view === 'flows' && F.d?.id && flowDirty())) e.preventDefault() })
addEventListener('resize', () => { if (devicePixelRatio !== sharp) { sharp = devicePixelRatio; MARKS = faces() } shutPick(false); redraw() })
document.addEventListener('wheel', (e) => { if (S.pick && !(e.target as Element).closest('.pkl')) shutPick(false) }, { passive: true })
setInterval(redraw, 20000)
front.go = go
connect()
redraw()
B.run({ gaze: '.big,.fi,.hey' })
// the window comes back where it was left
let place = ''
setInterval(() => {
  const now = `${screenX} ${screenY} ${outerWidth} ${outerHeight}`
  if (now !== place && !document.hidden) { place = now; (globalThis as { goonsPlace?: () => void }).goonsPlace?.() }
}, 1000)
