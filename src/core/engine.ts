import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import type { Ask, Bot, Engines, Job, Message, MessageKind, Plan, PlanId } from '../shared/types'
import type { Apps, Desk } from './apps'
import { eye, recruit, spare } from './crew'
import { HOUR, nextRun, pieces, soundWhen } from './flows'
import { type Gate, ENDED as CUT } from './gate'
import { mend } from './mend'
import { places } from './places'
import { inside } from './paths'
import { home, newId, type Store, work } from './store'
import { trash } from './trash'
import { again, type Check, checkShape, checkWords, flowShape, flowWords, type Given, lessonShape, lessonWords, type Plan as Idea, type More, type Part, planShape, planWords, runWords, workWords } from './words'
import type { Event, Run, Starters, Worker } from './workers/types'

const LIVE = ['planning', 'working', 'asking', 'checking']
const TRIES = 2
const ENDED = ['done', 'notdone', 'stopped']
/** how many parts of one job run at the same time */
const SIDE = 4
/** words that hint at a wish for every time, in a few languages; only then an AI is asked whether it is one */
const LASTING = /\b(always|never|from now on|next time|in (the )?future|every time|each time|don['’]?t ever|stop (doing|using|adding|writing)|immer|nie(mals)?|ab jetzt|künftig|siempre|nunca|toujours|jamais|hamesha|kabhi)\b|हमेशा|कभी/i
/** something the person should notice even when the window is closed */
export interface Notice { title: string; text: string; room: string }
type End = Extract<Event, { t: 'result' | 'limit' | 'error' }>

/** files of the job are named without their long address, and links to them become plain names */
export function near(text: string, folder: string): string {
  let t = text.replace(/\[([^\]]+)\]\((?!https?:)[^)]*\)/g, '$1')
  for (const f of [folder, folder.replaceAll('\\', '/')]) t = t.replaceAll(`${f}\\`, '').replaceAll(`${f}/`, '')
  return t
}

const tidy = (l: unknown) => (Array.isArray(l) ? l : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 6).map((x) => ({ text: x.slice(0, 500) }))

/** the first words of a talk, as its name */
const brief = (t: string) => { const l = t.replace(/\s+/g, ' ').trim(); return l.length <= 48 ? l : `${l.slice(0, 48).replace(/\s+\S*$/, '')}…` }
/** only folders that Goons made for a job are ever thrown away */
const ours = (folder: string) => inside(folder, work) && !inside(work, folder) && !inside(folder, join(work, '.boss'))

/** Takes a job from the first sentence to the proof. */
/** the name of a chat’s room */
export const CHAT = /^chat:[\w-]{6,40}$/
export class Engine {
  private live = new Map<string, { worker?: Worker; stop?: () => void; turn?: (e: End) => void }>()
  private clock: Timer
  constructor(private store: Store, private gate: Gate, private starters: Starters, private apps?: Apps) {
    // a job that was running when Goons closed is not running now
    for (const j of store.all('jobs')) if (LIVE.includes(j.state)) { if (!j.part) this.cut.push(j.id); this.job(j.id, { state: 'paused', now: 'Stopped when Goons closed' }) }
    gate.onAsk = (id) => {
      const j = store.get('jobs', id), a = store.all('asks').findLast((x) => x.job === id && !x.answer)
      if (j && LIVE.includes(j.state)) this.job(id, { state: 'asking' })
      if (j && a) this.onNotice({ title: `${store.get('bots', a.bot)?.name || 'A goon'} needs you`, text: `${a.title}\n${j.title}`, room: id })
    }
    this.clock = setInterval(() => this.wake(), 20000)
  }
  /** jobs that were running when Goons closed the last time */
  private cut: string[] = []
  onNotice: (n: Notice) => void = () => {}
  /** After a restart the work goes on by itself. A job that was cut off three times waits for the person, in case it is the reason. */
  resume() {
    for (const id of this.cut.splice(0)) {
      const j = this.store.get('jobs', id), n = (j?.cut || 0) + 1
      if (j?.state !== 'paused' || this.store.all('asks').some((a) => a.job === id && !a.answer)) continue
      this.job(id, { cut: n })
      if (n > 2) this.message(id, 'boss', 'Goons closed three times during this job, so I wait for you to carry it on.', 'note')
      else this.carry(id)
    }
    this.tick()
  }
  close() { clearInterval(this.clock); for (const l of this.live.values()) { l.worker?.stop(); l.stop?.() } this.live.clear() }
  get busy() { return this.store.all('jobs').some((j) => LIVE.includes(j.state) || j.state === 'resting') }

  /** changes a job and notes who has it now */
  private job(id: string, change: Partial<Job>): Job {
    const j = { ...this.store.get('jobs', id)!, ...change }
    const who = j.state === 'asking' ? 'you' : j.state === 'checking' ? j.checker! : j.state === 'working' ? j.bot : undefined
    if (who && j.trail.at(-1)?.who !== who) j.trail = [...j.trail, { at: Date.now(), who }]
    return this.store.put('jobs', j)
  }
  message(room: string, from: string, text: string, kind: MessageKind = 'text', more: Partial<Message> = {}) {
    const c = room.startsWith('chat:') && this.store.get('chats', room)
    if (c) this.store.put('chats', { ...c, last: Date.now(), ...(from === 'you' ? { archived: undefined } : {}) })
    const m: Message = { id: newId(), at: Date.now(), room, from, kind, text, ...more }
    // an answer may still be on its way when its chat is deleted: then nobody is there to read it
    return room.startsWith('chat:') && !this.store.get('chats', room) ? m : this.store.put('messages', m)
  }
  /** the project a room belongs to: a chat may be in one, and so are the jobs given there */
  private project(room?: string) {
    let r = room
    for (let i = 0; i < 4 && r; i++) { if (r.startsWith('chat:')) { const p = this.store.get('chats', r)?.project; return p ? this.store.get('projects', p) : undefined } r = this.store.get('jobs', r)?.home }
    return undefined
  }

  // ---- AI plans
  private settings() { return this.store.get('settings', 'settings')! }
  /** a paid key works until its own limit; only a plan keeps something back */
  private full(p: Plan, used: number) { return used >= (p.engine === 'key' ? 1 : 1 - this.settings().reserve / 100) }
  private more(only?: Bot, room?: string): More { const p = this.project(room); return { only, apps: (b) => this.apps?.namesFor(b) || [], me: [this.settings().about?.trim(), p && `This belongs to their project “${p.name}”.${p.about ? ` ${p.about}` : ''}`].filter(Boolean).join('\n'), lessons: this.store.all('lessons'), flows: this.store.all('flows') } }
  /** plans that may work now, in the person's order */
  ready(): Plan[] {
    const now = Date.now()
    return this.store.all('plans').filter((p) => p.on && p.found && p.signedIn && !(p.outUntil && p.outUntil > now) && !p.meters.some((m) => this.full(p, m.used) && (!m.resets || m.resets > now))).sort((a, b) => a.order - b.order)
  }
  /** when the first resting plan can work again */
  nextRefill(): number | undefined {
    const now = Date.now()
    const t = this.store.all('plans').filter((p) => p.on && p.signedIn).map((p) => Math.max(p.outUntil || 0, ...p.meters.filter((m) => this.full(p, m.used)).map((m) => m.resets || 0))).filter((x) => x > now)
    return t.length ? Math.min(...t) : undefined
  }
  private event(plan: PlanId, e: Event, bot: string, model: string) {
    if (e.t === 'spent') this.spent(plan, bot, model, e)
    if (e.t === 'usage') this.store.set('plans', plan, { meters: e.meters, seen: Date.now(), ...(e.meters.every((m) => m.used < 1) ? { outUntil: undefined } : {}) })
    if (e.t === 'limit') this.store.set('plans', plan, { outUntil: e.until || Date.now() + 30 * 60000 })
    if (e.t === 'error' && e.signIn) this.store.set('plans', plan, { signedIn: false, note: this.store.get('plans', plan)?.engine === 'key' ? 'The key was refused.' : 'Signed out.' })
  }
  /** why a job left this AI, for the person */
  private left(id: PlanId, name: string): string {
    const p = this.store.get('plans', id)
    return p && !p.on ? `${name} was switched off.` : p && !(p.outUntil && p.outUntil > Date.now()) && p.meters.some((m) => this.full(p, m.used) && m.used < 1) ? `${name} is down to the part you keep for yourself.` : `${name} reached its limit.`
  }
  /** A plan is switched off or down to what the person keeps back: jobs at work on it go to the next one. With nobody to take over they finish where they are. */
  moveOff(id: PlanId) {
    const l = this.ready()
    if (!l.length || l.some((p) => p.id === id)) return
    for (const [job, slot] of this.live) if (slot.worker && slot.turn && this.store.get('jobs', job)?.state === 'working' && this.store.get('jobs', job)?.plan === id) slot.turn({ t: 'limit' })
  }
  /** one line for each day, bot and model */
  private spent(plan: PlanId, bot: string, model: string, e: Extract<Event, { t: 'spent' }>) {
    const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, id = `${day}|${plan}|${bot}|${model}`
    const u = this.store.get('usage', id) || { id, at: Date.now(), day, plan, bot, model, input: 0, output: 0, cached: 0, turns: 0 }
    this.store.put('usage', { ...u, input: u.input + e.input, output: u.output + e.output, cached: u.cached + e.cached, turns: u.turns + 1, ...(e.cost !== undefined ? { cost: (u.cost || 0) + e.cost } : {}) })
    const p = this.store.get('plans', plan)
    if (p?.cap) this.cap(p, day)
  }
  /** the person's own limit for a day shows up as a meter, so everything else already knows what to do with it */
  cap(p: Plan, day = new Date().toLocaleDateString('sv')) {
    const used = this.store.all('usage', 4000).filter((u) => u.day === day && u.plan === p.id).reduce((n, u) => n + u.input + u.output, 0)
    this.store.set('plans', p.id, { meters: p.cap ? [{ name: 'Today', used: Math.min(1, used / p.cap), resets: new Date().setHours(24, 0, 0, 0) }] : [], seen: Date.now() })
  }
  private start(plan: Plan, run: Run, bot: string) { return this.starters[plan.engine || (plan.id as Engines)](plan, { ...run, on: (e) => { this.event(plan.id, e, bot, run.model); run.on(e) } }) }

  /** one question with one answer in a fixed form, on the first plan that can */
  private async once<T>(run: Omit<Run, 'model' | 'on' | 'ask'>, ask: (p: PlanId) => Run['ask'], hold: (stop: (() => void) | undefined) => void, bot: string, prefer?: (p: Plan) => boolean, last?: PlanId): Promise<{ data?: T; end: End }> {
    let end: End = { t: 'limit' }
    const list = this.ready(), own = last && !list.length ? this.store.get('plans', last) : undefined
    // a job that dipped into what the person keeps back is still brought to its end
    if (own?.on && own.signedIn && own.engine !== 'key' && !(own.outUntil && own.outUntil > Date.now()) && own.meters.every((m) => m.used < 1)) list.push(own)
    if (prefer) list.sort((a, b) => +prefer(b) - +prefer(a))
    for (const plan of list) {
      let w: Worker | undefined
      end = await new Promise<End>((r) => {
        w = this.start(plan, { ...run, model: plan.model, ask: ask(plan.id), on: (e) => { if (e.t === 'result' || e.t === 'limit' || e.t === 'error') r(e) } }, bot)
        hold(() => { w?.stop(); r({ t: 'error', text: 'stopped' }) })
      })
      w?.stop() // one question, one answer: its program must not stay in memory
      if (end.t === 'result') { hold(undefined); if (end.data) return { data: end.data as T, end }; end = { t: 'error', text: 'The answer came in a form Goons could not read.' } }
      if (end.t === 'error' && end.text === 'stopped') break
    }
    return { end }
  }
  private nobody(): string {
    const p = this.store.all('plans')
    if (!p.some((x) => x.found)) return 'I have no AI to work with yet. Add one under Settings: a plan you have with Claude, ChatGPT or Gemini, OpenCode, or a key from another provider.'
    if (!p.some((x) => x.signedIn && x.on)) return 'None of your AI providers is ready and switched on. You can fix that under Settings.'
    const t = this.nextRefill()
    return `All your AI providers are used up${t ? `. The first one refills at ${new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}.`
  }

  // ---- talking
  async say(room: string, text: string, files: string[] = [], project?: string): Promise<void> {
    const words = text.trim() || (files.length ? 'Look at this.' : '')
    if (!words) return
    const only = room.startsWith('bot:') ? this.store.get('bots', room.slice(4)) : undefined, chat = CHAT.test(room), own = room === 'boss' || chat || !!only
    const job = own ? undefined : this.store.get('jobs', room), from = only?.id || 'boss'
    if (!own && !job) throw new Error(room.startsWith('bot:') ? 'That goon is not there.' : 'That job is not there.')
    const given = files.map((f) => ({ name: basename(f), size: statSync(f).size }))
    if (chat && !this.store.get('chats', room)) this.store.put('chats', { id: room, at: Date.now(), last: Date.now(), title: brief(words), ...(project && this.store.get('projects', project) ? { project } : {}) })
    this.message(room, 'you', words, 'text', given.length ? { files: given } : {})
    const told = job ? `${words}${this.take(files, job.folder)}` : words
    if (job && LASTING.test(words) && !ENDED.includes(job.state)) void this.listen(job, words)
    if (job && ['working', 'asking'].includes(job.state)) { this.job(job.id, { request: `${job.request}\n\nLater they added: ${told}` }); const w = this.live.get(job.id)?.worker; if (w) w.tell(`The person adds: ${told}`); else if (job.team) this.message(room, 'boss', 'Noted. I use it when the parts are in.', 'note'); return }
    if (job && ['paused', 'resting', 'waiting'].includes(job.state)) { this.job(job.id, { request: `${job.request}\n\nLater they added: ${told}` }); return void (job.state === 'paused' && this.carry(job.id)) }
    if (job && ['checking', 'planning'].includes(job.state)) { this.job(job.id, { request: `${job.request}\n\nLater they added: ${told}` }); this.message(room, 'boss', 'Noted. The check is running, so I add this when it ends.', 'note'); return }
    const bots = this.store.all('bots'), id = job?.id || newId()
    const folder = job?.folder || join(work, '.boss')
    mkdirSync(folder, { recursive: true })
    if (!this.ready().length) { this.message(room, from, this.nobody()); return }
    const back = bots.filter((b) => b.left && b.id !== 'wren').slice(-6)
    const w = planWords(bots, this.store.all('jobs'), this.store.all('messages').filter((m) => m.room === room && m.kind !== 'note').slice(0, -1), given.length ? `${words}\n(With ${given.length === 1 ? 'a file' : 'files'}: ${given.map((g) => g.name).join(', ')}. The bot that does the job gets ${given.length === 1 ? 'it' : 'them'}.)` : words, job, { ...this.more(only, room), names: only ? [] : spare(this.store), gone: back })
    const key = `plan-${room}|${id}`
    this.thinking(room, true)
    const { data, end } = await this.once<Idea>({ ...w, folder, tools: [], quick: true, schema: planShape(!!only || !!job) }, () => async () => ({ allow: false, reason: 'This is only for planning.' }), (stop) => { if (stop) this.live.set(key, { stop }); else this.live.delete(key) }, from)
    this.live.delete(key); this.thinking(room, false)
    if (!data) { this.message(room, from, end.t === 'limit' ? this.nobody() : end.t === 'error' && end.text !== 'stopped' ? `I could not start on that. ${end.text}` : 'Stopped.'); return }
    if (data.remember?.trim()) this.learn(data.remember, bots.find((b) => b.name.toLowerCase() === data.whom?.trim().toLowerCase() && !b.looks.boss)?.id, room)
    const say = (t: string, kind: MessageKind = 'text', more: Partial<Message> = {}) => this.message(room, from, t, kind, more)
    if (chat && !this.store.get('chats', room)) return // deleted while he was thinking
    const parts = (data.parts || []).filter((p) => p && typeof p === 'object').slice(0, 5), points = tidy(data.done?.length ? data.done : parts.flatMap((p) => p.done || []))
    if (data.kind === 'run' && !only && !job) {
      const f = this.store.all('flows').find((x) => x.name.toLowerCase() === data.title.trim().toLowerCase())
      if (!f) return void say(data.reply || 'There is no workflow with that name.')
      if (f.state === 'draft') return void say(`“${f.name}” is still a draft. Switch it on first.`, 'flow', { flow: f.id })
      say(data.reply || `“${f.name}” is running.`)
      return void this.run(f.id, words, room)
    }
    if (data.kind === 'goon' && !only && !job) {
      const p = parts[0], old = bots.find((b) => b.left && b.id !== 'wren' && [p?.who, p?.name].some((n) => n?.trim().toLowerCase() === b.name.toLowerCase()))
      if (!old && !p?.job?.trim() && !p?.role?.trim()) return void say(data.reply || 'What should it be good at?')
      const b = old ? this.store.set('bots', old.id, { left: undefined, temp: undefined }) : recruit(this.store, { ...p, name: p!.name || (p!.who?.toLowerCase() === 'new' ? '' : p!.who) }, false)
      return void say(data.reply || `${b.name} is on the team.`, 'goon', { bot: b.id })
    }
    if (data.kind === 'retire' && !only && !job) {
      const b = bots.find((x) => !x.left && x.name.toLowerCase() === data.whom?.trim().toLowerCase())
      if (!b) return void say(data.reply || 'Who should leave?')
      try { this.retire(b.id) } catch (e) { return void say(e instanceof Error ? e.message : 'That did not work.') }
      return void say(data.reply || `${b.name} has retired.`, 'goon', { bot: b.id })
    }
    if (data.kind === 'flow' && data.steps?.length) {
      const bot = only || (job && this.store.get('bots', job.bot)) || this.pick(parts[0]), who = (n?: string) => bots.find((b) => n?.trim() && b.name.toLowerCase() === n.trim().toLowerCase() && b.id !== bot.id)?.id
      const f = this.store.put('flows', { id: newId(), at: Date.now(), name: (data.title || words).replace(/\s+/g, ' ').trim().slice(0, 60), goal: words.slice(0, 2000), steps: data.steps.slice(0, 12).map((s) => ({ text: String(s.text).trim().slice(0, 1000), ...(who(s.who) ? { bot: who(s.who) } : {}), ...(s.ask ? { ask: true } : {}) })).filter((s) => s.text), done: points.map((p) => p.text), bot: bot.id, when: soundWhen(data.when), state: 'draft' })
      return void say(data.reply, 'flow', { flow: f.id })
    }
    if (data.kind !== 'job' || !points.length) { say(data.reply || 'Say a little more about what you need?'); return }
    if (job) {
      this.job(job.id, { request: `${job.request}\n\nThen they asked: ${told}`, points: [...job.points, ...points], state: 'working', rounds: 0, why: undefined, ended: undefined })
      say(data.reply)
      return void this.work(job.id, `The person asks for more: ${told}\n\nIt is done when, besides the earlier points:\n${points.map((p) => `- ${p.text}`).join('\n')}`)
    }
    const title = (data.title || words).replace(/\s+/g, ' ').trim().slice(0, 60), place = this.place(title, id), team = !only && parts.length > 1
    const main = this.store.put('jobs', { id, at: Date.now(), request: `${words}${this.take(files, place)}`, title, bot: team ? 'boss' : (only || this.pick(parts[0])).id, state: 'working', folder: place, points, rounds: 0, sessions: {}, grants: [], home: room, trail: [{ at: Date.now(), who: 'boss' }], ...(data.often ? { often: true } : {}) })
    if (!team) this.job(id, { trail: [{ at: Date.now(), who: main.bot }] })
    else {
      const ids = parts.map(() => newId())
      for (const [i, p] of parts.entries()) this.part(main, ids[i]!, { title: (p.title || `Part ${i + 1}`).trim().slice(0, 60), bot: this.pick(p).id, request: `${(p.task || p.title || '').trim()}\n\nThis is one part of what the person wants: ${words}${given.length ? `\nThe files they gave are in ${place}: ${given.map((g) => g.name).join(', ')}` : ''}`, points: tidy(p.done), after: (p.after || []).map((n) => ids[n - 1]).filter((x): x is string => !!x && x !== ids[i] && ids.indexOf(x) < i) })
      this.job(id, { team: ids, now: `${ids.length} goons are on it` })
    }
    say(data.reply, 'job', { job: id })
    const c = chat && this.store.get('chats', room)
    // the first job says better what a chat is about than the first words do
    if (c && !c.named && !this.store.all('jobs').some((j) => j.home === room && j.id !== id)) this.store.put('chats', { ...c, title })
    this.message(id, 'you', words, 'text', given.length ? { files: given } : {})
    void this.work(id)
  }
  private place(title: string, id: string, root = work) { const p = join(root, `${title.replace(/[^\p{L}\p{N} _-]/gu, '').trim().replace(/[. ]+$/, '').slice(0, 40) || 'Job'} ${id.slice(0, 4)}`); mkdirSync(p, { recursive: true }); return p }
  /** Who does it: somebody on the team, somebody who left and comes back, or somebody new. Without a workflow of its own a new goon leaves after the job. */
  private pick(p: Part | undefined): Bot {
    const all = this.store.all('bots').filter((b) => b.id !== 'wren' || !b.left), n = p?.who?.trim().toLowerCase()
    const old = all.find((b) => b.name.toLowerCase() === n) || (n === 'concierge' ? all.find((b) => b.looks.boss) : undefined)
    if (old) return old.left ? this.store.set('bots', old.id, { left: undefined, temp: true }) : old
    if (!p || (!p.role?.trim() && !p.job?.trim())) return all.find((b) => b.looks.boss)!
    return recruit(this.store, { ...p, name: p.name || (n === 'new' ? '' : p.who) }, true)
  }
  private part(main: Job, id: string, o: Pick<Job, 'title' | 'bot' | 'request' | 'points'> & { after?: string[]; hold?: string }) {
    return this.store.put('jobs', { id, at: Date.now(), ...o, state: 'waiting', folder: main.flow ? main.folder : this.place(o.title, id, main.folder), rounds: 0, sessions: {}, grants: [...main.grants], home: main.id, part: main.id, trail: [], ...(main.flow ? { flow: main.flow } : {}) })
  }

  // ---- what the person wants every time
  /** keeps a wish, says so, and shows it under Rules */
  learn(text: string, bot: string | undefined, room: string) {
    const t = text.trim().slice(0, 500)
    if (!t || this.store.all('lessons').some((l) => l.text.toLowerCase() === t.toLowerCase() && l.bot === bot)) return
    this.store.put('lessons', { id: newId(), at: Date.now(), text: t, ...(bot ? { bot } : {}) })
    this.message(room, 'boss', `Remembered for ${bot ? this.store.get('bots', bot)?.name : 'everyone'}: ${t}`, 'note')
  }
  /** the person said something in the middle of a job that may be meant for always */
  async listen(job: Job, words: string) {
    const { data } = await this.once<{ remember: string }>({ ...lessonWords(words, job.title), folder: job.folder, tools: [], quick: true, schema: lessonShape }, () => async () => ({ allow: false, reason: 'This is only a question.' }), () => {}, 'boss')
    if (data?.remember) this.learn(data.remember, undefined, job.id)
  }

  // ---- workflows
  /** the person said yes to a workflow, or switched it off */
  flow(id: string, on: boolean) {
    const f = this.store.get('flows', id)
    if (!f) throw new Error('That workflow is not there.')
    if (on) {
      const b = this.store.get('bots', f.bot)
      if (!b) throw new Error('Choose a goon for it first.')
      if (!b.looks.boss && (b.temp || b.left)) this.store.set('bots', b.id, { temp: undefined, left: undefined })
      const next = nextRun(f.when, Date.now())
      if (f.when.every === 'once' && !next) throw new Error('That time has passed. Choose another one.')
      return this.store.set('flows', id, { state: 'on', next, failed: 0, note: undefined })
    }
    return this.store.set('flows', id, { state: 'paused', next: undefined })
  }
  /** takes a workflow away; a goon that was only made for it leaves too */
  dropFlow(id: string) {
    const f = this.store.get('flows', id)
    if (!f) return
    this.store.remove('flows', id)
    const b = this.store.get('bots', f.bot)
    if (b?.temp) this.store.all('jobs').some((j) => j.bot === b.id) ? this.leave(b.id) : this.store.remove('bots', b.id)
  }
  running(flow: string) { return this.store.all('jobs').some((j) => j.flow === flow && !j.part && !ENDED.includes(j.state)) }
  /** one run of a workflow */
  run(id: string, extra = '', room = 'boss'): string {
    const f = this.store.get('flows', id)
    if (!f) throw new Error('That workflow is not there.')
    if (f.state === 'draft') throw new Error('Switch the workflow on first.')
    if (this.running(id)) throw new Error(`“${f.name}” is still running from the last time.`)
    for (const b of new Set([f.bot, ...f.steps.map((s) => s.bot || f.bot)])) if (!this.store.get('bots', b)) throw new Error('A goon in this workflow was removed. Choose another one first.')
    const jid = newId(), place = this.place(f.name, jid), list = pieces(f), points = tidy(f.done.length ? f.done : f.steps.map((s) => s.text))
    const main = this.store.put('jobs', { id: jid, at: Date.now(), request: runWords(f, f.steps, extra.slice(0, 4000)), title: f.name, bot: f.bot, state: 'working', folder: place, points, rounds: 0, sessions: {}, grants: [], home: room, flow: id, trail: [] })
    if (list.length > 1 || list[0]?.hold) {
      const ids = list.map(() => newId())
      for (const [i, p] of list.entries()) this.part(main, ids[i]!, { title: `${p.steps.length > 1 ? `${p.from} to ${p.from + p.steps.length - 1}` : p.from}. ${p.steps[0]!.text}`.slice(0, 80), bot: p.bot, request: `${main.request}\n\nDo only ${p.steps.length > 1 ? `steps ${p.from} to ${p.from + p.steps.length - 1}` : `step ${p.from}`} now.${p.hold ? ' The person looked at what is there so far and said yes just now. Showing and asking is settled with that, so do what comes after the yes, for real: if something should be saved, sent or changed, take that step now.' : ''}${i < list.length - 1 ? ' Stop there: the steps after that are not yours.' : ''}`, points: p.steps.map((s) => ({ text: s.text })), after: i ? [ids[i - 1]!] : [], ...(p.hold ? { hold: p.hold } : {}) })
      this.job(jid, { team: ids })
    }
    this.store.set('flows', id, { last: Date.now() })
    this.message(room, 'boss', `“${f.name}” is running.`, 'job', { job: jid })
    void this.work(jid)
    return jid
  }
  /** starts what is due */
  tick(now = Date.now()) {
    for (const f of this.store.all('flows')) {
      if (f.state !== 'on' || !f.next || f.next > now) continue
      const late = now - f.next, was = new Date(f.next).toLocaleString('en-GB', { weekday: 'long', hour: '2-digit', minute: '2-digit' }), next = nextRun(f.when, now)
      this.store.set('flows', f.id, { next, ...(next ? {} : { state: 'paused' as const }) })
      const miss = (why: string) => { this.store.set('flows', f.id, { note: `Did not run on ${was}: ${why}` }); this.message('boss', 'boss', `“${f.name}” did not run on ${was}, because ${why}`, 'note'); this.onNotice({ title: `${f.name} did not run`, text: why, room: 'boss' }) }
      if (late > Math.min(12 * HOUR, f.when.every === 'hours' ? (f.when.hours || 1) * HOUR : 12 * HOUR)) { miss('Goons was not running then.'); continue }
      if (this.running(f.id)) { miss('the run before was still going.'); continue }
      try { this.run(f.id, late > 0.5 * HOUR ? `(This run was due on ${was} and starts late.)` : '') } catch (e) { miss(e instanceof Error ? e.message : 'it could not start.') }
    }
  }
  /** after a run: a workflow that fails three times in a row stops and says so */
  private ran(job: Job) {
    const f = this.store.get('flows', job.flow!)
    if (!f || job.state === 'stopped') return
    const failed = job.state === 'done' ? 0 : (f.failed || 0) + 1, off = failed >= 3 && f.when.every !== 'no' && f.state === 'on'
    this.store.set('flows', f.id, { failed, note: failed ? job.why : undefined, ...(off ? { state: 'paused' as const, next: undefined } : {}) })
    if (off) { this.message('boss', 'boss', `“${f.name}” failed three times in a row, so I paused it. The last reason: ${job.why}`, 'flow', { flow: f.id }); this.onNotice({ title: `${f.name} is paused`, text: 'It failed three times in a row.', room: 'boss' }) }
  }
  /** writes a finished job down as a workflow that can be done again. It stays a draft until the person says yes. */
  async draft(id: string, words = 'I wrote it down as a workflow. Look at the steps, and switch it on if they are right.'): Promise<string> {
    const job = this.store.get('jobs', id), bot = job && this.store.get('bots', job.bot)
    if (!job || !bot || job.state !== 'done') throw new Error('Only a finished job can become a workflow.')
    const parts = [id, ...(job.team || [])], answer = this.store.all('messages').findLast((m) => m.room === id && m.kind === 'result' && m.job === id)
    const { data, end } = await this.once<{ name: string; goal: string; steps: { text: string; ask: boolean }[]; done: string[] }>({ ...flowWords(job, bot, this.store.all('deeds').filter((d) => parts.includes(d.job)), answer?.text || ''), folder: job.folder, tools: [], schema: flowShape }, () => async () => ({ allow: false, reason: 'This is only for writing it down.' }), () => {}, 'boss')
    if (!data?.steps?.length) throw new Error(end.t === 'limit' ? this.nobody() : 'It could not be written down. Try again.')
    // the Concierge does not do the same thing every day himself: somebody is brought in for it
    const who = bot.looks.boss ? recruit(this.store, { role: data.name, job: data.goal, tools: ['read', 'write', 'web', ...(job.team || this.store.all('deeds').some((d) => d.job === id && /^Ran /.test(d.what)) ? ['run'] : [])] }, true) : bot
    const f = this.store.put('flows', { id: newId(), at: Date.now(), name: data.name.trim().slice(0, 60) || job.title, goal: data.goal.slice(0, 2000), steps: data.steps.slice(0, 12).map((s) => ({ text: String(s.text).slice(0, 1000), ...(s.ask ? { ask: true } : {}) })), done: (data.done || []).slice(0, 6), bot: who.id, when: { every: 'no' }, state: 'draft', from: id })
    this.message(job.home && !job.part ? job.home : 'boss', 'boss', words, 'flow', { flow: f.id })
    return f.id
  }
  /** puts the files the person gave into the job's folder and says so */
  private take(files: string[], folder: string): string {
    const names = files.map((f) => {
      const ext = extname(f), stem = basename(f, ext)
      let n = basename(f), i = 2
      while (existsSync(join(folder, n))) n = `${stem} ${i++}${ext}`
      copyFileSync(f, join(folder, n))
      return n
    })
    return names.length ? `\n\nThe person gave ${names.length === 1 ? 'this file' : 'these files'}, now in the job's folder: ${names.join(', ')}` : ''
  }
  onThinking: (room: string, on: boolean) => void = () => {}
  private thinking(room: string, on: boolean) { this.onThinking(room, on) }

  // ---- working
  private async work(id: string, extra?: string): Promise<void> {
    let from: string | undefined, broken = 0, more = extra
    const skip = new Set<PlanId>()
    for (;;) {
      const job = this.store.get('jobs', id)!, bot = this.store.get('bots', job.bot)
      if (!bot) return this.finish(id, 'notdone', 'The goon for this job was removed.')
      if (job.team && !this.gather(job)) return
      if (bot.left) this.store.set('bots', bot.id, { left: undefined, temp: true })
      const plan = this.ready().find((p) => !skip.has(p.id))
      if (!plan) {
        if (broken) return this.finish(id, 'notdone', job.why || 'The AI program stopped with an error.')
        const t = this.nextRefill()
        this.job(id, { state: 'resting', resumeAt: t, now: t ? undefined : 'No AI plan can work' })
        this.message(id, 'boss', `${this.nobody()} ${t ? 'The job keeps its place and carries on by itself.' : 'The job keeps its place.'}`, 'note')
        return
      }
      if (from && job.plan && job.plan !== plan.id) this.message(id, 'boss', `${this.left(job.plan, from)} ${plan.name} carries on from the same place.`, 'moved', { plans: [job.plan, plan.id] })
      this.job(id, { state: 'working', plan: plan.id, model: plan.model, now: 'Getting started', resumeAt: undefined })
      const session = job.sessions[plan.id]
      const w = workWords(bot, job, this.store.all('deeds').filter((d) => d.job === id), from || (!session && Object.values(job.sessions).some(Boolean) ? 'Another AI' : undefined), { ...this.more(undefined, id), given: this.given(job), places: places(), agreed: this.agreed(job) })
      const end = await this.turns(id, bot, plan, { ...w, brief: session ? more || `You were interrupted. This is what the person wants, with everything they added later:\n${job.request}\n\nLook at what is there and carry on until it is done.` : more ? `${w.brief}\n${more}` : w.brief, folder: job.folder, tools: bot.tools, model: plan.model, session, desk: this.desk(id, bot) })
      if (!end) return
      if (end.t === 'limit') { from = plan.name; more = undefined; continue }
      // an old conversation that cannot be opened again: start a new one once
      if (session && !broken) { broken++; this.job(id, { sessions: { ...job.sessions, [plan.id]: undefined } }); continue }
      broken++
      skip.add(plan.id)
      this.job(id, { why: end.text })
      this.message(id, 'boss', `${plan.name} stopped with an error: ${end.text.slice(0, 300)}`, 'note')
    }
  }
  /** what the person was asked in this job and in the parts around it, and what they said */
  private agreed(job: Job): string[] {
    const main = job.part ? this.store.get('jobs', job.part) || job : job, ids = [main.id, ...(main.team || [])]
    const all = this.store.all('asks').filter((a) => ids.includes(a.job) && a.answer)
    // a no to a single step stands, unless they said yes to the same step later
    const no = (a: Ask) => a.answer === 'no' && a.reason !== CUT && all.findLast((x) => x.job === a.job && x.key === a.key) === a
    return all.filter((a) => a.hold || a.words || no(a)).map((a) => (!a.hold && !a.words ? `“${a.title}” (${a.detail.split('\n')[0]!.slice(0, 300)}) They said no${a.reason ? `: ${a.reason}` : '.'} That stands: this is not to be done, also not in another way.` : a.hold ? `Go on with this step? “${a.detail.split('\n')[0]!.replace(/^Next: /, '').slice(0, 300)}” They said ${a.answer === 'no' ? 'no' : 'yes'}${a.reason ? `: ${a.reason}` : '.'}${a.answer !== 'no' && a.detail.includes('\n\n') ? ` This is what they saw and approved, after it had been checked:\n<approved>\n${a.detail.split('\n\n').slice(1).join('\n\n')}\n</approved>` : ''}` : `“${a.title}” They ${a.answer === 'no' ? 'did not want to say' : `answered: ${a.reason}`}`))
  }
  /** Is this the part a person sees before they say yes? */
  private shown(job: Job): boolean {
    return !!this.store.get('jobs', job.part!)?.team?.some((x) => { const k = this.store.get('jobs', x); return !!k?.hold && !!k.after?.includes(job.id) })
  }
  /** what the others handed in for this job */
  private given(job: Job): Given[] {
    return [...(job.team || []), ...(job.after || [])].map((x) => this.store.get('jobs', x)).filter((k): k is Job => !!k).map((k) => ({ title: k.title, by: this.store.get('bots', k.bot)?.name || 'a goon', state: k.state === 'done' ? 'finished' : 'not finished', folder: this.empty(k.folder) ? '' : k.folder, text: k.answer || k.why || 'Nothing.' }))
  }
  private empty(folder: string): boolean {
    try { return !readdirSync(folder).length } catch { return true }
  }
  /** Looks after the parts of a job: starts those that can start. True when all have ended and it can be put together. */
  private gather(main: Job): boolean {
    const kids = main.team!.map((x) => this.store.get('jobs', x)).filter((k): k is Job => !!k), over = kids.filter((k) => ENDED.includes(k.state)), bad = main.flow ? over.find((k) => k.state !== 'done') : undefined
    if (bad) {
      // a workflow goes step by step: without this one the next makes no sense
      for (const k of kids) if (!ENDED.includes(k.state)) this.halt(k.id)
      this.finish(main.id, 'notdone', `${bad.title} did not work out. ${bad.why || 'It was stopped.'}`)
      return false
    }
    if (over.length === kids.length) return true
    let busy = kids.filter((k) => ['working', 'asking', 'resting'].includes(k.state)).length
    for (const k of kids) {
      const asked = this.store.all('asks').some((a) => a.job === k.id && !a.answer)
      if (k.state === 'paused' && !asked) { this.carry(k.id); busy++ }
      if (k.state !== 'waiting' || busy >= SIDE || (k.after || []).some((a) => !ENDED.includes(this.store.get('jobs', a)?.state || 'done'))) continue
      if (k.hold) { if (!asked) this.gate.hold(k.id, k.bot, k.hold, this.given(k).at(-1)?.text || ''); continue }
      busy++
      this.job(k.id, { state: 'working', now: 'Getting started' })
      void this.work(k.id)
    }
    const names = this.store.get('jobs', main.id)!.team!.map((x) => this.store.get('jobs', x)!).filter((k) => ['working', 'asking'].includes(k.state)).map((k) => this.store.get('bots', k.bot)?.name)
    this.job(main.id, { state: 'working', now: `${over.length} of ${kids.length} parts are in${names.length ? `. ${[...new Set(names)].join(', ')} at work` : ''}`, resumeAt: undefined })
    return false
  }
  /** one conversation: work, check, fix. Returns only when another plan should take over. */
  private async turns(id: string, bot: Bot, plan: Plan, run: Omit<Run, 'on' | 'ask'>): Promise<Exclude<End, { t: 'result' }> | null> {
    const slot: { worker?: Worker; stop?: () => void; turn?: (e: End) => void } = {}
    this.live.set(id, slot)
    const next = () => new Promise<End>((r) => { slot.turn = r })
    let turn = next()
    slot.worker = this.start(plan, { ...run, ask: async (a) => {
      const r = await this.gate.pass(id, bot.id, plan.id, 'work', a)
      const j = this.store.get('jobs', id)!
      if (j.state === 'asking' && !this.store.all('asks').some((x) => x.job === id && !x.answer)) this.job(id, { state: 'working' })
      return r
    }, on: (e) => {
      if (this.live.get(id) !== slot) return
      if (e.t === 'session') this.job(id, { sessions: { ...this.store.get('jobs', id)!.sessions, [plan.id]: e.id } })
      else if (e.t === 'say') { e.text = near(e.text, run.folder); this.message(id, bot.id, e.text); this.job(id, { now: e.text.split('\n')[0]!.slice(0, 120) }) }
      else if (e.t === 'usage') this.moveOff(plan.id)
      else if (e.t !== 'spent') slot.turn?.(e)
    } }, bot.id)
    const over = () => { slot.worker?.stop(); if (this.live.get(id) === slot) this.live.delete(id) }
    for (;;) {
      const end = await turn
      if (this.live.get(id) !== slot) return null
      if (end.t !== 'result') { over(); return end }
      turn = next()
      end.text = near(end.text, run.folder)
      const job = this.store.get('jobs', id)!, before = job.request
      mend(job.folder, job.at)
      // a part goes to the one who puts it together, and the whole is checked. What the person is about to approve is checked before they see it
      if (job.part && this.store.get('jobs', job.part)?.state === 'working' && !this.shown(job)) { over(); this.finish(id, 'done', end.text); return null }
      const c = await this.check(id, bot, end.text)
      if (this.live.get(id) !== slot) return null
      if (!c) { over(); return null }
      const now = this.store.get('jobs', id)!
      const added = now.request.slice(before.length).trim()
      const failed = now.points.filter((p) => !p.ok)
      if (!failed.length && !added) { over(); this.finish(id, 'done', end.text); return null }
      if (!added && (!c.more || now.rounds >= TRIES)) { over(); this.finish(id, 'notdone', c.why || failed[0]!.proof || failed[0]!.text, end.text); return null }
      this.job(id, { state: 'working', rounds: now.rounds + (added ? 0 : 1), now: added ? 'Adding what you asked' : 'Fixing what the check found' })
      if (failed.length) this.message(id, c.by, `Not yet. ${failed.map((p) => p.proof || p.text).join(' ')}`)
      slot.worker.tell([failed.length ? again(failed.map((p) => `${p.text} (${p.proof || 'no proof'})`)) : '', added].filter(Boolean).join('\n\n'))
    }
  }
  /** a different bot, in a new conversation, looks at every point */
  private async check(id: string, bot: Bot, result: string): Promise<{ more: boolean; why: string; by: string } | null> {
    // the goons report to the Concierge; what he did himself is looked over by somebody else
    const checker = bot.looks.boss ? eye(this.store) : this.store.all('bots').find((b) => b.looks.boss) || eye(this.store), job = this.store.get('jobs', id)!, whole = [id, ...(job.team || [])]
    this.job(id, { state: 'checking', checker: checker.id, now: `${checker.name} is checking it` })
    const slot = this.live.get(id)
    const look = (points: Job['points']) => this.once<Check>({ ...checkWords(checker, bot, { ...job, points }, result, this.store.all('deeds').filter((d) => whole.includes(d.job) && !(d.job === id && d.bot === checker.id)), { ...this.more(), places: places(), agreed: this.agreed(job) }), folder: job.folder, tools: ['read', 'run', 'web'], desk: this.desk(id, checker, true), schema: checkShape }, (p) => async (a) => {
      const r = await this.gate.pass(id, checker.id, p, 'check', a)
      if (this.store.get('jobs', id)!.state === 'asking' && !this.store.all('asks').some((x) => x.job === id && !x.answer)) this.job(id, { state: 'checking' })
      return r
    }, (stop) => { if (slot) slot.stop = stop }, checker.id, undefined, job.plan)
    const { data, end } = await look(job.points)
    if (!slot || this.live.get(id) !== slot) return null
    if (!data) {
      this.finish(id, 'notdone', `${bot.name} says it is finished, but nobody could check it. ${end.t === 'limit' ? this.nobody() : end.t === 'error' ? end.text : ''}`, result)
      return null
    }
    // a point the check skipped is asked for once more; what is left out again counts as not proven
    const left = job.points.map((_, i) => i + 1).filter((n) => !data.points.some((x) => x.number === n))
    if (left.length) {
      const more = (await look(left.map((n) => job.points[n - 1]!))).data
      if (!slot || this.live.get(id) !== slot) return null
      for (const x of more?.points || []) if (left[x.number - 1]) data.points.push({ ...x, number: left[x.number - 1]! })
      if (more?.more) { data.more = true; data.why ||= more.why }
    }
    const points = job.points.map((p, i) => { const r = data.points.find((x) => x.number === i + 1); return { text: p.text, ok: r?.ok === true && r.given === true && r.same !== false, proof: r?.proof || 'It was not checked.' } })
    this.job(id, { points })
    return { more: data.more, why: data.why, by: checker.id }
  }
  private finish(id: string, state: 'done' | 'notdone', text: string, answer?: string) {
    this.live.get(id)?.worker?.stop(); this.live.delete(id)
    const j = this.job(id, { state, ended: Date.now(), now: undefined, resumeAt: undefined, cut: undefined, why: state === 'notdone' ? text : undefined, answer: (answer || text).slice(0, 20000) }), home = j.home || 'boss'
    this.gate.drop(id)
    for (const room of [id, home]) if (!room.startsWith('chat:') || this.store.get('chats', room)) this.message(room, room === id || home === 'boss' || home.startsWith('chat:') ? 'boss' : home.startsWith('bot:') ? home.slice(4) : j.bot, text, 'result', { job: id, ...(answer ? { answer } : {}) })
    if (j.part) this.back(j)
    else this.onNotice({ title: state === 'done' ? `Done: ${j.title}` : `Not done: ${j.title}`, text: text.replace(/[*#`_]+/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').slice(0, 220), room: id })
    if (j.flow && !j.part) this.ran(j)
    this.leave(j.bot)
    if (state === 'done' && j.often && !j.flow) void this.draft(id, 'You have asked for this a few times now, so I wrote it down as a workflow. Switch it on if you like it.').catch(() => {})
  }
  /** a goon that was made for one job goes when its last job is over */
  private leave(id: string) {
    const b = this.store.get('bots', id)
    if (!b?.temp || b.left || this.store.all('jobs').some((j) => j.bot === id && !ENDED.includes(j.state)) || this.store.all('flows').some((f) => f.bot === id || f.steps.some((s) => s.bot === id))) return
    this.store.set('bots', id, { left: Date.now() })
  }
  /** a part has ended: the one who puts it together goes on */
  private back(k: Job) { const main = this.store.get('jobs', k.part!); if (main && ['working', 'asking'].includes(main.state) && !this.live.has(main.id)) void this.work(main.id) }

  /** the apps of a bot; what they answer is kept beside the step, so the checking bot can compare */
  private desk(job: string, bot: Bot, checking = false): Desk | undefined {
    const d = this.apps?.desk(bot, checking)
    return d && { ...d, use: async (name, input) => {
      const gave = await d.use(name, input), step = this.store.all('deeds', 200).findLast((x) => x.job === job && x.bot === bot.id && !x.gave && ['free', 'yes'].includes(x.verdict) && x.detail.startsWith(`${name}\n`))
      if (step) this.store.put('deeds', { ...step, gave: gave.slice(0, 6000) })
      return gave
    } }
  }

  // ---- the person's hand
  /** Takes an ended job away with its talk. Its lines in the record stay, and so do its files, unless the person wants those gone too: then they go to the Recycle Bin. */
  forget(id: string, files = false) {
    const job = this.store.get('jobs', id)
    if (!job || !['done', 'notdone', 'stopped'].includes(job.state)) throw new Error('Stop the job first.')
    // files first: if Windows does not let them go, the job stays to say where they are
    if (files && !job.part && ours(job.folder) && !trash([job.folder])) throw new Error(`The files of “${job.title}” could not be moved to the Recycle Bin. Is one of them open?`)
    for (const m of this.store.all('messages', 1e6)) if (m.room === id || m.job === id) this.store.remove('messages', m.id)
    for (const a of this.store.all('asks')) if (a.job === id) this.store.remove('asks', a.id)
    for (const k of job.team || []) if (this.store.get('jobs', k)) this.forget(k)
    for (const s of Object.values(job.sessions)) if (s) rmSync(join(home, 'talks', `${s}.json`), { force: true })
    this.store.remove('jobs', id)
  }
  /** empties a room: what was said there and the jobs given there. Jobs that still run are stopped first. */
  clear(room: string, files = false) {
    for (const [k, l] of [...this.live]) if (k.startsWith(`plan-${room}|`)) l.stop?.()
    const jobs = this.store.all('jobs').filter((j) => (j.home || 'boss') === room && !j.part)
    for (const j of jobs) this.stop(j.id)
    for (const j of jobs) this.forget(j.id, files)
    for (const m of this.store.all('messages', 1e6)) if (m.room === room) this.store.remove('messages', m.id)
    if (room.startsWith('chat:')) this.store.remove('chats', room)
  }
  /** A goon goes into retirement: its name and face stay for its old jobs, and it can be called back any time. */
  retire(id: string) {
    const b = this.store.get('bots', id)
    if (!b || b.looks.boss) throw new Error('The Concierge stays.')
    if (this.store.all('jobs').some((j) => j.bot === id && !ENDED.includes(j.state))) throw new Error(`${b.name} still has a job. Stop it first.`)
    const f = this.store.all('flows').find((x) => x.bot === id || x.steps.some((s) => s.bot === id))
    if (f) throw new Error(`${b.name} does the workflow “${f.name}”. Give that to somebody else first.`)
    this.store.set('bots', id, { left: Date.now(), temp: undefined })
  }
  stop(id: string) {
    const job = this.store.get('jobs', id)
    if (!job || ENDED.includes(job.state)) return
    this.halt(id)
    this.message(id, 'boss', 'Stopped. The files made so far stay in the folder.', 'note')
    if (job.part) this.back(job)
  }
  private halt(id: string) {
    const l = this.live.get(id), job = this.store.get('jobs', id)!
    for (const k of job.team || []) { const x = this.store.get('jobs', k); if (x && !ENDED.includes(x.state)) this.halt(k) }
    this.live.delete(id); l?.worker?.stop(); l?.stop?.()
    this.job(id, { state: 'stopped', now: undefined, ended: Date.now(), resumeAt: undefined })
    this.gate.drop(id)
    this.leave(job.bot)
  }
  /** an answer to a question that was still open when Goons closed: the bot is not waiting any more, so it is told */
  answered(a: Ask, yes: boolean, reason: string) {
    const j = this.store.get('jobs', a.job)
    if (!j) return
    if (reason && LASTING.test(reason)) void this.listen(j, `${a.title}\nTheir answer: ${yes ? 'yes' : 'no'}. ${reason}`)
    if (a.hold && j.part) {
      const main = this.store.get('jobs', j.part)!
      if (yes) { this.job(j.id, { hold: undefined, ...(reason ? { request: `${j.request}\n\nWhen they allowed it, they added: ${reason}` } : {}) }); if (main.state === 'working') this.gather(main); return }
      this.halt(main.id)
      return void this.message(main.id, 'boss', `You said no before “${a.detail.split('\n')[0]!.replace(/^Next: /, '').slice(0, 200)}”, so it ended there. Nothing after that happened.`, 'note')
    }
    if (j.state !== 'paused') return
    this.carry(j.id, `You were interrupted, and your last step did not happen. You had asked: ${a.title}\n${a.detail.slice(0, 1000)}\nThe person now answers: ${a.words ? reason || (yes ? 'yes' : 'they do not want to say. Decide sensibly yourself.') : yes ? 'yes. Do exactly that step now.' : `no.${reason ? ` Their reason: ${reason}` : ''} Do not take that step in any form.`}\nLook at what is there and carry on.`)
  }
  carry(id: string, words?: string) {
    const job = this.store.get('jobs', id)
    if (!job || !['paused', 'resting', 'stopped', 'notdone'].includes(job.state) || this.live.has(id)) return
    // parts that did not work out are tried again too
    if (job.team && ENDED.includes(job.state)) for (const k of job.team) { const x = this.store.get('jobs', k); if (x && ['stopped', 'notdone'].includes(x.state)) this.job(k, { state: 'waiting', ended: undefined, why: undefined, answer: undefined }) }
    // a question from before is out of date: the bot goes on and asks again if it still needs to
    this.gate.drop(id)
    this.job(id, { state: 'working', why: undefined, ended: undefined, rounds: 0, now: 'Carrying on' })
    void this.work(id, words)
  }
  private wake() {
    this.tick()
    if (!this.ready().length) return
    for (const j of this.store.all('jobs')) if (j.state === 'resting') this.carry(j.id)
  }
}
