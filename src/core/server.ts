import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, parse, relative } from 'node:path'
import type { ServerWebSocket } from 'bun'
import { version } from '../../package.json'
import { makerOf } from '../shared/makers'
import type { Bot, Flow, Plan, Project, Push, RuleId, Settings, Tool } from '../shared/types'
import credits from '../ui/assets/credits.txt' with { type: 'text' }
import page from '../ui/index.html'
import { type Apps, known } from './apps'
import { setAlone, startsAlone } from './autostart'
import { recruit } from './crew'
import { DRAW_CAGE, drawPage } from './draw'
import { CHAT, type Engine } from './engine'
import { soundWhen } from './flows'
import { findModels, findPlans } from './find'
import type { Gate } from './gate'
import { holdsSecrets, inside, real, secret } from './paths'
import type { Phone } from './phone'
import { OWN, type Own, type Programs } from './programs'
import { home, newId, type Store, work } from './store'
import { trash } from './trash'
import type { Vault } from './vault'

export interface Parts { store: Store; gate: Gate; engine: Engine; apps: Apps; vault: Vault; phone?: Phone; programs?: Programs; openWindow: (room?: string) => void; quit: () => void }
const TOOLS: Tool[] = ['read', 'write', 'run', 'web']
/** what may be made stricter, and whether it is free to begin with */
const RULES: Record<RuleId, boolean> = { read: true, web: true, look: true, folder: true, 'app-look': true, outside: false, delete: false, run: false, 'app-change': false, address: false }
/** the text of a file. Some programs on Windows still write the old way, where a degree sign is no valid UTF-8 */
const words = (p: string) => { const b = readFileSync(p), u = b[0] === 255 && b[1] === 254 ? b.toString('utf16le') : b.toString('utf8'); return (u.includes('\ufffd') ? new TextDecoder('windows-1252').decode(b) : u).replace(/^\ufeff/, '') }
/** kinds of files that can be read as text */
const READS = /\.(txt|md|mmd|mermaid|csv|tsv|json|log|ya?ml|xml|html?|css|[jt]sx?|py|ps1|sh|sql|toml|ini)$/i
const PICTURE: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' }
/** the files in a job's folder, without what programs keep for themselves */
function made(root: string, most = 60): { path: string; size: number; at: number }[] {
  const out: { path: string; size: number; at: number }[] = []
  const walk = (d: string, n: number) => {
    let l: import('node:fs').Dirent[] = []
    try { l = readdirSync(d, { withFileTypes: true }) } catch { return }
    for (const e of l) { if (out.length >= most) return; const p = join(d, e.name); if (e.isDirectory()) { if (n > 0 && !['node_modules', '.git'].includes(e.name)) walk(p, n - 1) } else if (e.isFile()) { const s = statSync(p, { throwIfNoEntry: false }); if (s) out.push({ path: relative(root, p), size: s.size, at: s.mtimeMs }) } }
  }
  walk(root, 3)
  return out
}
class Oops extends Error {}
const str = (v: unknown, name: string, max = 20000) => { if (typeof v !== 'string' || v.length > max) throw new Oops(`${name} is missing or too long.`); return v }
/** opens a page, a file or a folder in the program Windows has for it */
const show = (target: string) => Bun.spawn(process.platform === 'win32' ? ['rundll32', 'url.dll,FileProtocolHandler', target] : ['xdg-open', target], { stdout: 'ignore', stderr: 'ignore' })

const list = <T>(v: unknown, f: (x: unknown) => T, max = 100) => { if (!Array.isArray(v) || v.length > max) throw new Oops('That list is not usable.'); return v.map(f) }
/** Windows' own window for choosing a folder; empty when the person changed their mind */
async function pickFolder(): Promise<string> {
  if (process.platform !== 'win32') return ''
  const code = `Add-Type -AssemblyName System.Windows.Forms;[Console]::OutputEncoding=[Text.Encoding]::UTF8;$o=New-Object Windows.Forms.Form -Property @{TopMost=$true;ShowInTaskbar=$false;Opacity=0};$o.Show();$d=New-Object Windows.Forms.FolderBrowserDialog;$d.Description='Choose a folder for the goons';if($d.ShowDialog($o) -eq 'OK'){$d.SelectedPath};$o.Close()`
  const p = Bun.spawn(['powershell', '-NoProfile', '-STA', '-WindowStyle', 'Hidden', '-Command', code], { stdout: 'pipe', stderr: 'ignore', windowsHide: true })
  return (await new Response(p.stdout).text()).trim()
}
function weigh(dir: string): { files: number; size: number } {
  let files = 0, size = 0
  const go = (d: string) => { let l: import('node:fs').Dirent[] = []; try { l = readdirSync(d, { withFileTypes: true }) } catch { return } for (const e of l) { const p = join(d, e.name); if (e.isDirectory()) go(p); else { files++; size += statSync(p, { throwIfNoEntry: false })?.size || 0 } } }
  go(dir)
  return { files, size }
}

export function serve({ store, gate, engine, apps, vault, phone, programs, openWindow, quit }: Parts, port = 0) {
  const key = randomBytes(24).toString('hex')
  const mine = (k: string | null) => !!k && k.length === key.length && timingSafeEqual(Buffer.from(k), Buffer.from(key))
  const windows = new Set<ServerWebSocket<unknown>>(), looking = new Set<ServerWebSocket<unknown>>()
  const push = (m: Push | { t: 'thinking'; room: string; on: boolean } | { t: 'front'; room: string }) => { const s = JSON.stringify(m); for (const w of windows) w.send(s) }
  store.onChange = (table, row, id) => push(row ? { t: 'row', table, row } : { t: 'gone', table, id })
  engine.onThinking = (room, on) => push({ t: 'thinking', room, on })
  const jobOf = (id: unknown) => { const j = store.get('jobs', str(id, 'The job')); if (!j) throw new Oops('That job is not there.'); return j }

  /** files the person handed over wait here until a job takes them */
  const inbox = join(work, '.boss', 'given')
  const given = (l: unknown): string[] => (Array.isArray(l) ? l.slice(0, 20) : []).map((f) => { const p = real(str(f, 'The file', 1000), inbox); if (!p || !inside(p, real(inbox, inbox)!) || !statSync(p, { throwIfNoEntry: false })?.isFile()) throw new Oops('That file is not there any more. Add it again.'); return p })
  const keep = async (r: Request, name: string) => {
    const clean = name.split(/[\\/]/).pop()!.replace(/[<>:"|?*\p{Cc}]/gu, '_').replace(/^\.+|[. ]+$/g, '').slice(-120)
    if (!clean) throw new Oops('That file has no usable name.')
    const id = newId()
    await Bun.write(join(inbox, id, clean), await r.arrayBuffer())
    return { path: `${id}/${clean}`, name: clean, size: statSync(join(inbox, id, clean)).size }
  }

  /** a sign-in at OpenRouter that is on its way */
  let router: { path: string; secret: string } | undefined
  const calls: Record<string, (b: any) => unknown> = {
    say: async (b) => { if (/^chat:/.test(b.room) && !CHAT.test(b.room)) throw new Oops('That is not a chat.'); void engine.say(str(b.room, 'The room', 60), str(b.text, 'The message'), given(b.files), b.project ? str(b.project, 'The project', 60) : undefined).catch((e) => engine.message(/^chat:/.test(b.room) && store.get('chats', b.room) ? b.room : 'boss', 'boss', `Something went wrong: ${e.message}`)) },
    answer: (b) => {
      if (!['yes', 'folder', 'no'].includes(b.answer)) throw new Oops('Answer with yes or no.')
      const a = gate.answer(str(b.ask, 'The question'), b.answer, b.reason ? str(b.reason, 'The reason', 1000) : '')
      engine.answered(a, b.answer !== 'no', a.reason || '')
    },
    /** takes ended jobs away; their files go to the Recycle Bin if the person wants that too */
    forget: (b) => { for (const j of list(b.jobs ?? [b.job], jobOf, 1000)) if (store.get('jobs', j.id)) engine.forget(j.id, !!b.files) },
    // ---- chats and projects
    chat: (b) => {
      const c = store.get('chats', str(b.id, 'The chat', 60))
      if (!c) throw new Oops('That chat is not there.')
      const title = b.title === undefined ? undefined : str(b.title, 'The title', 80).trim()
      if (title === '') throw new Oops('A chat needs a name.')
      if (b.project && !store.get('projects', str(b.project, 'The project', 60))) throw new Oops('That project is not there.')
      store.put('chats', { ...c, ...(title ? { title, named: true } : {}), ...(b.project !== undefined ? { project: b.project || undefined } : {}), ...(b.archived !== undefined ? { archived: b.archived ? Date.now() : undefined } : {}) })
    },
    /** a chat goes with everything in it. The Concierge's own room and those of the goons are only emptied */
    'chat-drop': (b) => {
      for (const id of list(b.ids ?? [b.id], (x) => str(x, 'The chat', 60), 1000)) {
        if (id !== 'boss' && !store.get('chats', id) && !(id.startsWith('bot:') && store.get('bots', id.slice(4)))) throw new Oops('That chat is not there.')
        engine.clear(id, !!b.files)
      }
    },
    project: (b) => {
      const old = b.id ? store.get('projects', str(b.id, 'The project', 60)) : undefined, name = str(b.name ?? old?.name ?? '', 'The name', 60).trim()
      if (b.id && !old) throw new Oops('That project is not there.')
      if (!name) throw new Oops('Give the project a name.')
      const p: Project = { id: old?.id || newId(), at: old?.at || Date.now(), name, about: str(b.about ?? old?.about ?? '', 'The text', 4000).trim() || undefined }
      return { id: store.put('projects', p).id }
    },
    /** the project goes; its chats go too only if the person wants that */
    'project-drop': (b) => {
      const id = str(b.id, 'The project', 60)
      for (const c of store.all('chats')) if (c.project === id) { if (b.chats) engine.clear(c.id, !!b.files); else store.put('chats', { ...c, project: undefined }) }
      store.remove('projects', id)
    },
    stop: (b) => engine.stop(jobOf(b.job).id),
    carry: (b) => engine.carry(jobOf(b.job).id),
    undo: (b) => { gate.undo(str(b.deed, 'The step')) },
    bot: (b) => {
      const name = str(b.name, 'The name', 14).trim(), old = b.id ? store.get('bots', str(b.id, 'The bot')) : undefined
      if (b.id && !old) throw new Oops('That goon is not there.')
      if (!name) throw new Oops('A bot needs a name.')
      if (name.toLowerCase() === 'you' || store.all('bots').some((x) => x.id !== b.id && x.name.toLowerCase() === name.toLowerCase())) throw new Oops(`There is already a bot called ${name}.`)
      const l = b.looks || {}
      if (!/^(#[0-9a-f]{6}|[a-z]+)$/i.test(l.color)) throw new Oops('That is not a colour.')
      const n = (v: unknown, a: number, z: number, d: number) => (Number.isFinite(v) ? Math.min(z, Math.max(a, v as number)) : d), w = (v: unknown) => (typeof v === 'string' && /^\w{1,20}$/.test(v) ? v : undefined)
      const bot: Bot = {
        id: old?.id || newId(), at: old?.at || Date.now(), name, role: str(b.role, 'The kind of work', 24).trim() || 'Helper', job: str(b.job, 'The job', 2000).trim(), line: str(b.line ?? '', 'The line', 200),
        tools: TOOLS.filter((t) => b.tools?.includes(t)), talk: { length: n(b.talk?.length, 0, 2, 1), humour: n(b.talk?.humour, 0, 2, 1) },
        looks: { kind: w(l.kind) || 'drop', color: l.color, hat: w(l.hat) || 'none', face: w(l.face) || 'Calm', eyes: w(l.eyes), wear: w(l.wear), cheer: w(l.cheer), seed: n(l.seed, 0, 1e6, 1), tempo: n(l.tempo, 0.5, 2, 1), energy: n(l.energy, 0, 2, 1), ...(old?.looks.boss ? { boss: true } : {}) },
      }
      if (!bot.job) throw new Oops('Say what the bot should do.')
      // a goon the person shaped by hand stays
      store.put('bots', { ...bot, ...(old?.left ? { left: old.left } : {}) })
      return { id: bot.id }
    },
    dismiss: (b) => {
      try { engine.retire(str(b.id, 'The goon')) } catch (e) { throw new Oops(e instanceof Error ? e.message : 'That did not work.') }
    },
    /** a retired goon is deleted for good. Its old jobs stay, without its name */
    'bot-drop': (b) => {
      const bot = store.get('bots', str(b.id, 'The goon'))
      if (!bot?.left || bot.looks.boss || bot.id === 'wren') throw new Oops('Only a retired goon can be deleted.')
      for (const m of store.all('messages', 1e6)) if (m.room === `bot:${bot.id}`) store.remove('messages', m.id)
      for (const l of store.all('lessons')) if (l.bot === bot.id) store.remove('lessons', l.id)
      store.remove('bots', bot.id)
    },
    /** a goon that came for one job stays for good, or one that left comes back */
    keep: (b) => { const bot = store.get('bots', str(b.id, 'The goon')); if (!bot) throw new Oops('That goon is not there.'); store.set('bots', bot.id, { temp: undefined, left: undefined }) },
    // ---- workflows
    flow: (b) => {
      const old = b.id ? store.get('flows', str(b.id, 'The workflow')) : undefined, name = str(b.name, 'The name', 60).trim(), goal = str(b.goal, 'What comes out', 2000).trim()
      if (b.id && !old) throw new Oops('That workflow is not there.')
      if (!name) throw new Oops('Give the workflow a name.')
      if (!goal) throw new Oops('Say what should come out of it.')
      const steps = list(b.steps, (s: any) => ({ text: str(s?.text ?? '', 'The step', 1000).trim(), ...(s?.bot && store.get('bots', String(s.bot)) && s.bot !== b.bot ? { bot: String(s.bot) } : {}), ...(s?.ask ? { ask: true } : {}) }), 12).filter((s) => s.text)
      if (!steps.length) throw new Oops('Write at least one step.')
      const done = list(b.done ?? [], (x) => str(x, 'The point', 500).trim(), 8).filter(Boolean)
      const bot = b.bot === 'new' ? recruit(store, { role: name, job: goal, tools: ['read', 'write', 'web'] }, true) : store.get('bots', str(b.bot, 'The goon', 60))
      if (!bot) throw new Oops('Choose who does it.')
      const when = soundWhen(b.when)
      if (b.when?.every && b.when.every !== 'no' && when.every === 'no') throw new Oops(b.when.every === 'week' ? 'Choose at least one day.' : 'Choose a day for it.')
      const f: Flow = { id: old?.id || newId(), at: old?.at || Date.now(), name, goal, steps, done, bot: bot.id, when, state: old?.state || 'draft', last: old?.last, failed: old?.failed, note: old?.note, next: old?.next, from: old?.from }
      store.put('flows', f)
      if (f.state === 'on' || b.on) engine.flow(f.id, true)
      return { id: f.id }
    },
    'flow-on': (b) => { engine.flow(str(b.id, 'The workflow'), !!b.on) },
    'flow-run': (b) => ({ job: engine.run(str(b.id, 'The workflow'), b.text ? str(b.text, 'The words', 4000) : '') }),
    'flow-remove': (b) => engine.dropFlow(str(b.id, 'The workflow')),
    'flow-draft': async (b) => ({ id: await engine.draft(jobOf(b.job).id) }),
    lesson: (b) => { const old = b.id ? store.get('lessons', str(b.id, 'The wish')) : undefined, text = str(b.text, 'The wish', 500).trim(); if (!text) throw new Oops('Write what they should keep to.'); if (b.bot && !store.get('bots', String(b.bot))) throw new Oops('That goon is not there.'); return { id: store.put('lessons', { id: old?.id || newId(), at: old?.at || Date.now(), text, ...(b.bot ? { bot: String(b.bot) } : {}) }).id } },
    'lesson-remove': (b) => store.remove('lessons', str(b.id, 'The wish')),
    autostart: (b) => { if (b.on !== undefined) { if (!/goons\.exe$/i.test(process.execPath)) throw new Oops('This works once Goons is installed.'); if (!setAlone(!!b.on, process.execPath)) throw new Oops('Windows did not let Goons change that.') } return startsAlone() },
    plan: (b) => {
      const p = store.get('plans', str(b.id, 'The plan'))
      if (!p) throw new Oops('That plan is not there.')
      if (b.model !== undefined && !p.models.includes(b.model)) throw new Oops('That model is not offered.')
      store.set('plans', p.id, { ...(b.on !== undefined ? { on: !!b.on } : {}), ...(b.model !== undefined ? { model: b.model } : {}), ...(b.cap !== undefined && p.engine === 'key' ? { cap: Math.max(0, Math.min(1e12, Math.round(+b.cap) || 0)) || undefined } : {}) })
      if (b.cap !== undefined && p.engine === 'key') engine.cap(store.get('plans', p.id)!)
      if (b.first) for (const [i, x] of [p, ...store.all('plans').filter((x) => x.id !== p.id).sort((x, y) => x.order - y.order)].entries()) store.set('plans', x.id, { order: i + 1 })
      if (b.on === false) engine.moveOff(p.id)
    },
    /** a provider reached with a key: the key is tried before it is kept, and only its last letters come back */
    provider: async (b) => {
      const m = makerOf(str(b.maker, 'The provider', 20)), old = b.id ? store.get('plans', str(b.id, 'The provider')) : undefined
      if (!m || (b.id && old?.engine !== 'key')) throw new Oops('That provider is not known.')
      const key = str(b.key ?? '', 'The key', 1000).trim() || (old && vault.get(`plan:${old.id}`)) || ''
      let url = str(b.url || old?.url || m.url, 'The address', 500).trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '')
      if (!/^https?:\/\//.test(url)) url = `http${/^(localhost|127\.|192\.168\.|10\.)/.test(url) ? '' : 's'}://${url}`
      try { new URL(url) } catch { throw new Oops('That is not a web address.') }
      if (key && /^http:/.test(url) && !/^http:\/\/(localhost|127\.|\[::1\]|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url)) throw new Oops('A key is only sent to an address that starts with https.')
      if (!key && !m.local && m.id !== 'custom') throw new Oops('Paste the key first.')
      const name = str(b.name ?? '', 'The name', 40).trim() || old?.name || (m.id === 'custom' ? new URL(url).host : m.name)
      let models: string[]
      try { models = await findModels(m.id, url, key) } catch (e) { const s = (e as { status?: number }).status; throw new Oops(s === 401 || s === 403 || s === 400 ? `${name} did not accept this key.` : s ? `${name} answered with an error (${s}).` : m.local ? `${m.name} is not running on this computer. Start it, then try again.` : `${name} could not be reached.`) }
      if (!models.length) throw new Oops(m.local ? `${m.name} runs, but has no model yet. Download one there first.` : `${name} offers no model for this key.`)
      const id = old?.id || newId(), at = old?.at || Date.now()
      if (key) vault.set(`plan:${id}`, key)
      const model = old && models.includes(old.model) ? old.model : (m.first && models.findLast((x) => m.first!.test(x))) || models[0]!
      store.put('plans', { meters: [], on: true, order: 1 + Math.max(0, ...store.all('plans').map((p) => p.order)), ...old, id, at, engine: 'key', maker: m.id, name, url: m.id === 'anthropic' && !b.url && !old?.url ? undefined : url, program: '', found: true, signedIn: true, outUntil: undefined, note: undefined, models, model, key: key ? key.slice(-4) : undefined } as Plan)
      return { id }
    },
    'provider-remove': (b) => {
      const p = store.get('plans', str(b.id, 'The provider'))
      if (p?.engine !== 'key') throw new Oops('This one is a program on your computer. Switch it off instead.')
      vault.set(`plan:${p.id}`, null); store.remove('plans', p.id)
    },
    // ---- apps
    'app-add': (b) => {
      const k = b.slug ? known(str(b.slug, 'The app', 40)) : undefined
      if (b.slug && !k) throw new Oops('That app is not known.')
      if (k) return { id: apps.add(k).id }
      const url = str(b.url ?? '', 'The address', 1000).trim(), command = str(b.command ?? '', 'The command', 2000).trim(), token = str(b.token ?? '', 'The key', 4000).trim(), env = str(b.env ?? '', 'The settings', 8000)
      if (!url === !command) throw new Oops('Give an address or a command, one of the two.')
      if (url) { let u: URL; try { u = new URL(url) } catch { throw new Oops('That is not a web address. It starts with https.') } if (!/^https?:$/.test(u.protocol)) throw new Oops('The address starts with https.'); if (token && u.protocol === 'http:' && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname)) throw new Oops('A key is only sent to an address that starts with https.') }
      const name = str(b.name ?? '', 'The name', 40).trim() || (url ? new URL(url).hostname.replace(/^(mcp|www|api)\./, '') : command.split(/[\s\\/]+/).findLast((x) => /[a-z]/i.test(x) && !x.startsWith('-')) || 'My app')
      return { id: apps.add({ name, slug: name, url: url || undefined, command: command || undefined, token: token || undefined, env: env.trim() ? env : undefined }).id }
    },
    'app-retry': (b) => { void apps.load(str(b.id, 'The app')) },
    'app-remove': (b) => apps.remove(str(b.id, 'The app')),
    app: (b) => {
      const c = store.get('connections', str(b.id, 'The app'))
      if (!c) throw new Oops('That app is not there.')
      if (b.on !== undefined && !['ready', 'off'].includes(c.state)) throw new Oops('That app is not connected yet.')
      store.set('connections', c.id, { ...(b.on !== undefined ? { state: b.on ? 'ready' : 'off' } : {}), ...(b.strict !== undefined ? { strict: !!b.strict } : {}), ...(b.free !== undefined ? { free: list(b.free, (x) => str(x, 'The action', 200), 1000).filter((n) => c.tools.some((t) => t.name === n)) } : {}), ...(b.bots !== undefined ? { bots: b.bots === null ? undefined : list(b.bots, (x) => str(x, 'The bot', 60)) } : {}) })
    },
    /** an app that connects by signing in, no key involved */
    'app-again': (b) => { try { apps.again(str(b.id, 'The app', 80)) } catch (e) { throw new Oops(e instanceof Error ? e.message : 'It did not work.') } },
    'app-join': (b) => { try { return { id: apps.join(str(b.slug, 'The app', 80)).id } } catch (e) { throw new Oops(e instanceof Error ? e.message : 'It did not work.') } },
    'hub-out': () => apps.leave(),
    'phone-key': async (b) => { if (!phone) throw new Oops('That is not possible here.'); try { return await phone.key(b.key === null ? null : str(b.key, 'The key', 200).trim()) } catch (e) { throw new Oops(e instanceof Error ? e.message : 'That key did not work.') } },
    'phone-code': () => { if (!phone) throw new Oops('That is not possible here.'); return phone.pair() },
    look: () => findPlans(store),
    /** one click: fetch the maker's program if it is missing, then open its sign-in page */
    setup: (b) => { const id = OWN.find((x) => x === b.id); if (!id || !programs) throw new Oops('That is not possible here.'); if (b.stop) programs.stop(id as Own); else void programs.start(id as Own) },
    /** OpenRouter gives a key of its own to a program the person says yes to, so nothing has to be copied */
    'router-in': () => {
      const secret = randomBytes(32).toString('base64url')
      router = { path: `/back/${randomBytes(16).toString('hex')}`, secret }
      show(`https://openrouter.ai/auth?callback_url=${encodeURIComponent(`http://localhost:${server.port}${router.path}`)}&code_challenge=${createHash('sha256').update(secret).digest('base64url')}&code_challenge_method=S256`)
    },
    settings: (b) => {
      const c: Partial<Settings> = {}
      if (b.reserve !== undefined) c.reserve = Math.min(50, Math.max(0, Math.round(+b.reserve) || 0))
      if (b.started) c.started = true
      if (['dark', 'light', 'auto'].includes(b.theme)) c.theme = b.theme
      if (b.about !== undefined) c.about = str(b.about, 'The text', 4000)
      if (b.quiet !== undefined) c.quiet = !!b.quiet
      if (b.settled !== undefined) c.settled = !!b.settled
      if (b.rules !== undefined) c.rules = Object.fromEntries(Object.entries(RULES).filter(([k, free]) => b.rules?.[k] === 'never' || (free && b.rules?.[k] === 'ask')).map(([k]) => [k, b.rules[k]]))
      if (b.folders !== undefined) c.folders = [...new Set(list(b.folders, (x) => {
        const p = real(str(x, 'The folder', 1000), home)
        if (!p || !statSync(p, { throwIfNoEntry: false })?.isDirectory()) throw new Oops('That folder is not there.')
        if (p === parse(p).root || inside(homedir(), p)) throw new Oops('That is too much at once. Choose a folder inside it.')
        if (secret(p) || inside(p, home) || holdsSecrets(p)) throw new Oops('This folder holds passwords, keys or sign-ins, so it cannot be opened for the bots.')
        return p
      }, 30))]
      store.set('settings', 'settings', c)
    },
    'pick-folder': () => pickFolder(),
    /** where everything lies and how much room it takes */
    data: () => ({ alone: startsAlone(), version, work, home, kept: weigh(join(home, 'kept')), jobs: weigh(work), record: ['goons.db', 'goons.db-wal'].reduce((n, f) => n + (statSync(join(home, f), { throwIfNoEntry: false })?.size || 0), 0) }),
    /** the person throws the kept copies away: what was changed can then no longer be put back */
    'clear-kept': () => {
      if (store.all('jobs').some((j) => ['planning', 'working', 'asking', 'checking'].includes(j.state))) throw new Oops('A bot is still working. Wait until it is done, or stop it first.')
      rmSync(join(home, 'kept'), { recursive: true, force: true })
      for (const d of store.all('deeds', 1e6)) if (d.backup) store.put('deeds', { ...d, backup: undefined })
    },
    'open-place': (b) => show(b.what === 'home' ? home : work),
    /** a text file of a job, to read it right here. A web page can also be looked at, under an address that works for this one page only */
    peek: (b) => {
      const j = jobOf(b.job), p = real(str(b.path, 'The file', 1000), j.folder)
      if (!p || !inside(p, real(j.folder, j.folder)!) || !existsSync(p)) throw new Oops('That file is not there any more.')
      const s = statSync(p), kind = PICTURE[p.split('.').pop()!.toLowerCase()]
      if (kind && s.size <= 12e6) return { text: null, picture: `data:${kind};base64,${readFileSync(p).toString('base64')}` }
      if (s.size > 2e6 || !READS.test(p)) return null
      const text = words(p)
      let page: string | undefined
      if (/\.html?$/i.test(p)) { page = crypto.randomUUID(); pages.clear(); pages.set(page, text) }
      return { text: text.slice(0, 300000), page }
    },
    /** a small look at several files at once. Pictures and pages get an address of their own, everything else only its first lines. A file that is not in its job's folder is left out */
    previews: (b) => list(b.files, (x: any) => {
      const j = store.get('jobs', String(x?.job)), root = j && real(j.folder, j.folder), p = j && real(str(x?.path, 'The file', 1000), j.folder), s = p && root && inside(p, root) ? statSync(p, { throwIfNoEntry: false }) : undefined
      if (!p || !root || !s?.isFile()) return null
      const kind = PICTURE[p.split('.').pop()!.toLowerCase()], page = /\.html?$/i.test(p)
      if (kind || page) {
        if (s.size > (page ? 2e6 : 12e6)) return null
        const k = `${p}|${s.mtimeMs}`, old = [...thumbs].find(([, t]) => t.k === k)?.[0], id = old || crypto.randomUUID()
        if (!old) { thumbs.set(id, { k, p, root, type: kind || 'text/html; charset=utf-8' }); if (thumbs.size > 600) thumbs.delete(thumbs.keys().next().value!) }
        return { [page ? 'page' : 'picture']: `/thumb/${id}` }
      }
      if (!READS.test(p) || s.size > 2e6) return null
      return { text: words(p).slice(0, /\.(mmd|mermaid|md)$/i.test(p) ? 6000 : 1500) }
    }, 40),
    files: (b) => made(jobOf(b.job).folder),
    /** everything that came out of the jobs, the newest first */
    artifacts: () => store.all('jobs').filter((j) => !j.part).flatMap((j) => made(j.folder).map((f) => ({ ...f, job: j.id }))).sort((a, b) => b.at - a.at).slice(0, 1000),
    /** files of jobs go to the Recycle Bin */
    'file-drop': (b) => {
      const l = list(b.files, (x: any) => { const j = jobOf(x?.job), root = real(j.folder, j.folder)!, p = real(str(x?.path, 'The file', 1000), j.folder); if (!p || !inside(p, root) || inside(root, p) || !inside(root, real(work, work)!)) throw new Oops('That file is not in the job’s folder.'); return p }, 1000)
      if (!trash(l)) throw new Oops('Windows did not let that go. Is the file open somewhere?')
    },
    open: (b) => {
      if (b.url) { const u = new URL(str(b.url, 'The address', 4000)); if (!/^https?:$/.test(u.protocol)) throw new Oops('Only web pages can be opened.'); show(u.href); return }
      const j = jobOf(b.job), p = b.path ? real(str(b.path, 'The file'), j.folder) : real(j.folder, j.folder)
      if (!p || !inside(p, real(j.folder, j.folder)!)) throw new Oops('That file is not in the job’s folder.')
      // a file a bot made is never started, only shown
      if (statSync(p).isDirectory() || /\.(txt|md|csv|json|pdf|png|jpe?g|gif|webp|docx|xlsx|pptx)$/i.test(p)) show(p)
      else Bun.spawn(['explorer', `/select,${p}`])
    },
    /** how many windows show the app right now */
    ready: () => windows.size,
    credits: () => credits,
    window: () => openWindow(),
    quit: () => { setTimeout(quit, 50) },
  }

  /** the page that is being looked at. It is locked in: scripts inside it run, but it reaches neither the internet nor Goons */
  const pages = new Map<string, string>()
  /** files that are shown small, under an address nobody can guess. Nothing in them runs */
  const thumbs = new Map<string, { k: string; p: string; root: string; type: string }>()
  const STILL = "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'; frame-ancestors 'self'"
  const CAGE = "sandbox allow-scripts allow-modals; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; form-action 'none'; base-uri 'none'; frame-ancestors 'self'; webrtc 'block'"
  const back = (ok: boolean) => new Response(`<!doctype html><meta charset="utf-8"><title>Goons</title><body style="background:#0D1210;color:#EDF3EF;font:18px system-ui;display:grid;place-content:center;height:100vh;margin:0;text-align:center"><h1 style="font-size:32px;margin:0 0 8px">${ok ? 'Signed in' : 'That did not work'}</h1><p style="color:#9BABA3;margin:0">${ok ? 'You can close this page and go back to Goons.' : 'Go back to Goons and try again.'}</p>`, { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" } })
  const server = Bun.serve({
    port, hostname: '127.0.0.1', development: false, idleTimeout: 60, maxRequestBodySize: 100 * 1024 * 1024,
    routes: { '/': page },
    async fetch(r, s) {
      const u = new URL(r.url)
      if (router && u.pathname === router.path && r.method === 'GET') {
        const { secret } = router, code = u.searchParams.get('code')
        router = undefined
        let ok = false
        try {
          const a = await fetch('https://openrouter.ai/api/v1/auth/keys', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, code_verifier: secret, code_challenge_method: 'S256' }), signal: AbortSignal.timeout(20000) }), j: any = await a.json()
          if (code && a.ok && j.key) { await calls.provider!({ maker: 'openrouter', key: String(j.key), id: store.all('plans').find((p) => p.maker === 'openrouter')?.id }); ok = true }
        } catch {}
        return back(ok)
      }
      if (u.hostname !== '127.0.0.1') return new Response('no', { status: 403 })
      // a sign-in page sends the browser back here; only the one that Goons itself opened counts
      if (u.pathname === '/back') return back(apps.returned(u.searchParams))
      if (u.pathname.startsWith('/page/')) { const t = pages.get(u.pathname.slice(6)); return t === undefined ? new Response('not here', { status: 404 }) : new Response(t, { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': CAGE, 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' } }) }
      if (u.pathname.startsWith('/thumb/')) {
        const t = thumbs.get(u.pathname.slice(7)), p = t && real(t.p, t.root)
        if (!t || !p || !inside(p, t.root) || !existsSync(p)) return new Response('not here', { status: 404 })
        return new Response(Bun.file(p), { headers: { 'content-type': t.type, 'content-security-policy': STILL, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'private, max-age=86400' } })
      }
      if (u.pathname === '/draw') return new Response(await drawPage(), { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': DRAW_CAGE, 'referrer-policy': 'no-referrer' } })
      if (u.pathname === '/live') return mine(u.searchParams.get('k')) && s.upgrade(r, { data: undefined }) ? undefined : new Response('no', { status: 403 })
      if (u.pathname === '/api/give' && r.method === 'POST' && mine(r.headers.get('x-goons'))) {
        try { return Response.json({ ok: true, data: await keep(r, u.searchParams.get('name') || '') }) } catch (e) { return Response.json({ ok: false, error: e instanceof Oops ? e.message : 'That file could not be added.' }, { status: 400 }) }
      }
      const f = u.pathname.startsWith('/api/') ? calls[u.pathname.slice(5)] : undefined
      if (!f || r.method !== 'POST') return new Response('not here', { status: 404 })
      if (!mine(r.headers.get('x-goons'))) return new Response('no', { status: 403 })
      try { return Response.json({ ok: true, data: (await f(await r.json().catch(() => ({})))) ?? null }) } catch (e) { return Response.json({ ok: false, error: e instanceof Error ? e.message : 'It did not work.' }, { status: e instanceof Oops ? 400 : 500 }) }
    },
    websocket: { open(w) { windows.add(w); w.send(JSON.stringify({ t: 'all', all: store.everything(), home: homedir() } satisfies Push)) }, close(w) { windows.delete(w); looking.delete(w) }, message(w, m) { if (m === 'looking') looking.add(w); else if (m === 'away') looking.delete(w) } },
  })
  apps.show = show; apps.back = `http://127.0.0.1:${server.port}/back`
  /** the window that is open comes to the front; false when there is none */
  const front = (room = '') => { if (!windows.size) return false; push({ t: 'front', room }); return true }
  return { port: server.port!, key, windows, front, watched: () => looking.size > 0, stop: () => server.stop(true) }
}
