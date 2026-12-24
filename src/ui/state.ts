import type { All, Ask, Bot, Chat, Job, Plan, Project, Push, Table } from '../shared/types'

export type View = 'chat' | 'bots' | 'flows' | 'apps' | 'record' | 'archive' | 'settings'
export type Section = 'home' | 'ai' | 'usage' | 'rules' | 'general' | 'data' | 'about'
/** the window on top: adding something, or reading a file */
export type Dialog = { t: 'provider'; maker: string; id?: string } | { t: 'own-app'; way: 'url' | 'command' } | { t: 'app'; id: string } | { t: 'phone' } | { t: 'file'; job: string; path: string; text: string | null; /** the picture itself */ picture?: string; /** where a web page can be looked at */ page?: string; code?: boolean } | { t: 'clear-kept' }
  | { t: 'chat-name'; id: string } | { t: 'project'; id?: string; /** this chat goes into it */ chat?: string } | { t: 'diagram'; text: string; zoom: number }
  /** something is about to be deleted */ | { t: 'drop'; what: 'chats' | 'jobs' | 'files' | 'project' | 'bot'; ids: string[]; /** the files too */ files: boolean; /** the chats of a project too */ chats?: boolean }
/** in a narrow window, what is beside the talk slides over it and starts closed */
export const SLIM = matchMedia('(max-width: 1080px)')
export const S = {
  data: null as All | null, home: '', online: false,
  view: 'chat' as View, room: 'boss',
  thinking: new Set<string>(),
  files: new Map<string, { path: string; size: number; at: number }[]>(),
  deed: '', deeds: 'all', no: '', error: '', looking: false, credits: '',
  /** files that go with the next message */ give: [] as { path: string; name: string; size: number }[], giving: 0,
  copied: '', seek: '', only: '', more: 150, earlier: 60,
  /** every file the goons made; null until it was looked up */ made: null as { job: string; path: string; size: number; at: number }[] | null,
  arch: { tab: 'jobs' as 'jobs' | 'chats' | 'files', q: '', on: new Set<string>(), more: 60, goon: '', kind: '', end: '', group: '', by: 'day' as 'day' | 'job' | 'goon' | 'kind', sort: 'new' as 'new' | 'old' | 'name' | 'size', grid: true },
  /** files beside a chat: only this kind, which jobs were opened or closed by hand, how many jobs */ shelf: '', folds: new Map<string, boolean>(), shelves: 8, /** files of each job */ count: new Map<string, number>(),
  /** the open small menu */ menu: null as { kind: string; id: string; x: number; y: number } | null, /** the list of everything that can be done */ pal: null as { q: string; at: number } | null,
  /** the project a new chat goes into */ into: '', /** folded projects */ shut: new Set<string>(JSON.parse(localStorage.getItem('shut') || '[]')), chats: 14,
  /** the activity page: which half, which day (0 is today), which job */ log: 'graph' as 'graph' | 'steps', /** 0 is the last day with something on it */ day: 0, reach: 1 as 1 | 7 | 30, what: 'time' as 'time' | 'steps' | 'tokens', line: '', /** whose activity: everybody, 'you', or one goon */ pov: '', /** rows of looking that were opened */ wide: new Set<string>(), /** who is shown under the goon */ crew: 'team' as 'team' | 'retired', acts: '',
  section: 'home' as Section, /** the code that ties a phone to Goons */ pair: null as { bot: string; code: string } | null, dialog: null as Dialog | null, busy: '', toast: '', days: 7, side: !SLIM.matches, sure: '',
  apps: '', /** the open menu and where it hangs */ pick: null as { k: string; q: string; at: number; x: number; y: number; w: number; h: number; up: boolean } | null,
  info: null as { version: string; work: string; home: string; kept: { files: number; size: number }; jobs: { files: number; size: number }; record: number; alone?: boolean } | null,
  drafts: new Map<string, string>(), seen: new Map<string, number>(),
}
let draw = () => {}
export const onDraw = (f: () => void) => { draw = f }
export const drawNow = () => draw()
let due = false
/** A minimised window gets no animation frames, and that is just when a question must still be noticed. */
export const redraw = () => { if (!due) { due = true; const go = () => { if (due) { due = false; draw() } }; requestAnimationFrame(go); setTimeout(go, document.hidden ? 50 : 500) } }

// after the key there may be the room to open
const [first, place] = location.hash.slice(1).split('@')
let key = first || ''
if (place) S.room = decodeURIComponent(place)
export const keyNow = () => key
if (key) { sessionStorage.setItem('k', key); history.replaceState(null, '', '/') } else key = sessionStorage.getItem('k') || ''
export async function call<T = null>(name: string, body: unknown = {}): Promise<T | undefined> {
  try {
    const r = await fetch(`/api/${name}`, { method: 'POST', headers: { 'x-goons': key }, body: JSON.stringify(body) })
    const j = (await r.json()) as { ok: boolean; data: T; error: string }
    if (j.ok) { if (S.error) { S.error = ''; redraw() } return j.data }
    S.error = j.error
  } catch { S.error = 'Goons is not answering. Close this window and open it again.' }
  redraw()
  return undefined
}
export async function give(list: Iterable<File>) {
  const l = [...list]
  S.giving += l.length; S.error = ''; redraw()
  for (const f of l) {
    try {
      if (f.size > 100e6) throw new Error(`${f.name} is larger than 100 MB. Put it in the job’s folder instead.`)
      const r = await fetch(`/api/give?name=${encodeURIComponent(f.name || 'picture.png')}`, { method: 'POST', headers: { 'x-goons': key }, body: f }), j = await r.json()
      if (!j.ok) throw new Error(j.error)
      S.give.push(j.data)
    } catch (e) { S.error = e instanceof Error ? e.message : 'That file could not be added.' }
    S.giving--; redraw()
  }
}
export const front = { go: (_room: string) => {} }
/** whether somebody is looking, so that nothing is announced that they can see */
function gaze(w: WebSocket) { if (w.readyState === 1) w.send(document.hasFocus() && !document.hidden ? 'looking' : 'away') }
let line: WebSocket | undefined
for (const e of ['focus', 'blur', 'visibilitychange']) addEventListener(e, () => { if (line) gaze(line) }, true)
export function connect() {
  const w = new WebSocket(`ws://${location.host}/live?k=${key}`)
  line = w; w.onopen = () => gaze(w)
  w.onmessage = (e) => {
    const m = JSON.parse(e.data) as Push | { t: 'thinking'; room: string; on: boolean } | { t: 'front'; room: string }
    if (m.t === 'front') { (globalThis as { goonsFront?: () => void }).goonsFront?.(); if (m.room) front.go(m.room); return }
    if (m.t === 'all') { if (!S.data) for (const x of m.all.messages) S.seen.set(x.room, Math.max(x.at, S.seen.get(x.room) || 0)); S.data = m.all; S.home = m.home; S.online = true }
    else if (m.t === 'thinking') m.on ? S.thinking.add(m.room) : S.thinking.delete(m.room)
    else if (S.data) {
      const list = S.data[m.t === 'row' ? m.table : (m.table as Table)] as { id: string }[], id = m.t === 'row' ? m.row.id : m.id, i = list.findIndex((x) => x.id === id)
      if (m.t === 'gone') { if (i >= 0) list.splice(i, 1) } else if (i >= 0) list[i] = m.row
      else list.push(m.row)
    }
    redraw()
  }
  w.onclose = () => { S.online = false; S.thinking.clear(); redraw(); setTimeout(connect, 1500) }
}

/** also those who left: their old jobs keep their names */
export const bots = () => S.data!.bots
/** those on the team now, the Concierge first */
export const team = () => bots().filter((b) => !b.left).sort((a, b) => Number(!!b.looks.boss) - Number(!!a.looks.boss) || Number(!!a.temp) - Number(!!b.temp) || a.at - b.at)
export const botBy = (id?: string): Bot | undefined => bots().find((b) => b.id === id)
export const boss = () => bots().find((b) => b.looks.boss)!
export const job = (id: string): Job | undefined => S.data!.jobs.find((j) => j.id === id)
/** the bot whose own room this is */
export const roomBot = (r = S.room) => (r === 'boss' || r.startsWith('chat:') ? boss() : r.startsWith('bot:') ? botBy(r.slice(4)) : undefined)
export const isHome = (r: string) => r === 'boss' || r.startsWith('bot:') || r.startsWith('chat:')
/** the newest talk first */
export const chats = (): Chat[] => [...S.data!.chats].sort((a, b) => b.last - a.last)
export const chatBy = (id: string): Chat | undefined => S.data!.chats.find((c) => c.id === id)
export const projects = (): Project[] => [...S.data!.projects].sort((a, b) => a.name.localeCompare(b.name))
export const roomOf = (b: Bot) => (b.looks.boss ? 'boss' : `bot:${b.id}`)
export const fresh = (r: string) => r !== S.room && S.data!.messages.some((m) => m.room === r && m.from !== 'you' && m.at > (S.seen.get(r) || 0))
export const settings = () => S.data!.settings[0]!
export const say = (t: string) => { S.toast = t; redraw(); clearTimeout(quietly); quietly = setTimeout(() => { S.toast = ''; redraw() }, 2600) }
let quietly: Timer | undefined
export const open = (j?: string): Ask[] => S.data!.asks.filter((a) => !a.answer && (!j || a.job === j || job(a.job)?.part === j))
export const plans = (): Plan[] => [...S.data!.plans].sort((a, b) => a.order - b.order)
/** how near its end a plan is: normal, soon used up, used up */
export const zone = (used: number): 'ok' | 'near' | 'out' => (used >= 0.995 ? 'out' : used >= 0.7 ? 'near' : 'ok')
export const ZONE = { ok: 'Enough left', near: 'Soon used up', out: 'Used up' }
export const left = (p: Plan) => (p.outUntil && p.outUntil > Date.now() ? 0 : 1 - Math.max(0, ...p.meters.filter((m) => !m.resets || m.resets > Date.now()).map((m) => m.used)))
/** false until the plan itself has said how much is used */
export const known = (p: Plan) => p.meters.length > 0 || !!p.outUntil
export const ENDED = ['done', 'notdone', 'stopped']
/** what a bot looks like right now */
export function mood(b: Bot): string {
  if (open().some((a) => a.bot === b.id)) return 'asking'
  const mine = S.data!.jobs.filter((j) => (j.bot === b.id && ['working', 'asking'].includes(j.state)) || (j.checker === b.id && j.state === 'checking'))
  if (mine.length || S.thinking.has(roomOf(b))) return 'working'
  const last = S.data!.jobs.filter((j) => j.bot === b.id && j.ended).at(-1)
  if (last && Date.now() - last.ended! < 5 * 60000) return last.state === 'done' ? 'done' : 'stopped'
  return 'idle'
}
export const jobMood = (j: Job) => (open(j.id).length ? 'asking' : ['working', 'asking'].includes(j.state) ? 'working' : j.state === 'done' ? 'done' : ['notdone', 'stopped'].includes(j.state) ? 'stopped' : j.state === 'resting' || j.state === 'paused' ? 'asleep' : 'idle')
