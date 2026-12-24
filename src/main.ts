import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Apps } from './core/apps'
import { firstCrew } from './core/crew'
import { Engine } from './core/engine'
import { findPlans } from './core/find'
import { Gate } from './core/gate'
import { Hooks } from './core/hooks'
import { Phone } from './core/phone'
import { Programs } from './core/programs'
import { serve } from './core/server'
import { home, Store, work } from './core/store'
import type { FromTray, ToTray } from './tray'
import { Vault } from './core/vault'
import { acp } from './core/workers/acp'
import { claude } from './core/workers/claude'
import { codex } from './core/workers/codex'
import { own } from './core/workers/own'

const RUN = join(home, 'running.json')

if (process.env.GOONS_MEASURE) {
  const { child } = await import('./core/measure')
  await child(process.env.GOONS_MEASURE)
  process.exit(0)
}
if (process.env.GOONS_WINDOW) {
  process.env.WEBVIEW2_USER_DATA_FOLDER = join(home, 'window')
  const { openWindow } = await import('./window')
  openWindow(process.env.GOONS_WINDOW)
  process.exit(0)
}

/** true when Goons already runs: that one shows its window */
async function other(silent = false): Promise<boolean> {
  try {
    const r = JSON.parse(readFileSync(RUN, 'utf8'))
    // the person clicked this one, so only it can hand on the right to come to the front
    if (!silent && process.platform === 'win32') { const { dlopen, FFIType } = await import('bun:ffi'); dlopen('user32.dll', { AllowSetForegroundWindow: { args: [FFIType.u32], returns: FFIType.i32 } }).symbols.AllowSetForegroundWindow(0xffffffff) }
    return (await fetch(`http://127.0.0.1:${r.port}/api/${silent ? 'ready' : 'window'}`, { method: 'POST', headers: { 'x-goons': r.key }, body: '{}', signal: AbortSignal.timeout(2000) })).ok
  } catch { return false }
}
const quiet = process.argv.includes('--quiet')
if (quiet && (await other(true))) process.exit(0)
if (!quiet && (await other())) process.exit(0)

mkdirSync(home, { recursive: true }); mkdirSync(work, { recursive: true })
const store = new Store()
if (!store.get('settings', 'settings')) store.put('settings', { id: 'settings', at: 0, reserve: 10, started: false })
firstCrew(store)
const gate = new Gate(store), hooks = new Hooks(), vault = new Vault(store), apps = new Apps(store, vault)
if (process.env.GOONS_HUB_URL) apps.hub = process.env.GOONS_HUB_URL
const programs = new Programs(store, join(home, 'programs'), () => findPlans(store))
const engine = new Engine(store, gate, { claude: claude(hooks), chatgpt: codex, gemini: acp(hooks, 'gemini'), opencode: acp(hooks, 'opencode'), key: own(vault) }, apps)
let child: ReturnType<typeof Bun.spawn> | undefined, tray: Worker | undefined
const packed = !/(^|[\\/])bun(\.exe)?$/i.test(process.execPath)

/** Shows the window: the one that is there comes to the front, otherwise a new one opens. Goons itself goes on without any. */
function openWindow(room = '') {
  if (process.env.GOONS_NO_WINDOW) return
  if (child && server.front(room)) return
  child?.kill()
  const mine = Bun.spawn([process.execPath, ...(packed ? [] : [import.meta.path])], { env: { ...process.env, GOONS_WINDOW: room ? `${url}@${room}` : url }, stdout: 'ignore', stderr: 'ignore', stdin: 'ignore', onExit: () => { if (child === mine) child = undefined; if (!tray) leave() } })
  child = mine
}
/** where there is no mark beside the clock, a closed window ends Goons once the work is done, or nobody could end it */
function leave() { setTimeout(() => { if (child || tray) return; if (engine.busy) return leave(); quit() }, 3000) }
function quit() { phone.stop(); programs.close(); engine.close(); apps.close(); hooks.stop(); server.stop(); child?.kill(); say({ t: 'end' }); rmSync(RUN, { force: true }); store.close(); setTimeout(() => process.exit(0), tray ? 250 : 0) }
const say = (m: ToTray) => tray?.postMessage(m)
function openTray() {
  if (process.platform !== 'win32' || process.env.GOONS_NO_TRAY || process.env.GOONS_NO_WINDOW) return
  try {
    tray = new Worker(packed ? './tray.ts' : new URL('./tray.ts', import.meta.url).href, { smol: true } as WorkerOptions)
    tray.onerror = () => { tray = undefined; if (!child) openWindow() }
    tray.onmessage = ({ data }: MessageEvent<FromTray>) => { if (data.t === 'open') openWindow(data.room); else if (data.t === 'quit') quit() }
  } catch { tray = undefined }
}
/** what the goons are doing, in the words beside the clock */
function status() {
  const asks = store.all('asks').filter((a) => !a.answer).length, busy = store.all('jobs').filter((x) => !x.part && ['working', 'checking', 'asking'].includes(x.state)).length
  say({ t: 'tip', text: asks ? `Goons: ${asks === 1 ? 'a goon needs you' : `${asks} questions for you`}` : busy ? `Goons: ${busy === 1 ? 'one job is running' : `${busy} jobs are running`}` : 'Goons: all quiet' })
}
engine.onNotice = (n) => { if (!store.get('settings', 'settings')?.quiet && !server.watched()) say({ t: 'say', ...n }) }

const phone: Phone = new Phone(store, vault, {
  say: (t) => void engine.say('boss', t).catch((e) => engine.message('boss', 'boss', `Something went wrong: ${e.message}`)),
  answer: (id, yes, reason) => engine.answered(gate.answer(id, yes ? 'yes' : 'no', reason), yes, reason),
  flow: (id) => engine.flow(id, true), watched: (): boolean => server.watched(),
})
store.onAlso = (table, row) => phone.row(table, row)
phone.onLost = (text) => { engine.message('boss', 'boss', text, 'note'); engine.onNotice({ title: 'Your phone is cut off', text, room: 'boss' }) }
const server = serve({ store, gate, engine, apps, vault, phone, programs, openWindow, quit }, Number(process.env.GOONS_PORT) || 0)
gate.ports = [server.port, hooks.port]
const url = `http://127.0.0.1:${server.port}/#${server.key}`
writeFileSync(RUN, JSON.stringify({ port: server.port, key: server.key, pid: process.pid }), { mode: 0o600 })
process.on('SIGINT', quit); process.on('SIGTERM', quit)
if (process.env.GOONS_NO_WINDOW) console.log(url)
openTray()
if (!quiet || !tray) openWindow()
setInterval(status, 3000)
/** a plan that signed itself out is said once, before a job needs it */
async function plans() {
  const was = new Map(store.all('plans').map((p) => [p.id, p.signedIn]))
  await findPlans(store)
  for (const p of store.all('plans')) if (p.on && was.get(p.id) && !p.signedIn) { const text = `${p.name} is not ready any more. ${p.note || 'Sign in again.'}`; engine.message('boss', 'boss', text, 'note'); engine.onNotice({ title: p.name, text, room: 'boss' }) }
}
void plans().finally(() => { phone.start(); engine.resume() })
setInterval(() => void plans(), 30 * 60000)
apps.onBroken = (c, why) => { const text = `${c.name} is not connected any more. ${why}`; engine.message('boss', 'boss', text, 'note'); engine.onNotice({ title: `${c.name} dropped out`, text: why, room: 'boss' }) }
setTimeout(() => void apps.health(), 60000)
setInterval(() => void apps.health(), 3 * 3600000)
