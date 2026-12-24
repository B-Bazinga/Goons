import { cpSync, existsSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Action, Ask, Backup, Deed, PlanId } from '../shared/types'
import { decide, stricter, type Where } from './rules'
import { home, newId, type Store } from './store'

export interface Answer { allow: boolean; reason: string }
const LIMIT = 200 * 1024 * 1024
async function size(p: string): Promise<number> {
  const s = await stat(p).catch(() => null)
  if (!s) return 0
  if (!s.isDirectory()) return s.size
  let n = 0
  for (const e of await readdir(p).catch(() => [])) { n += await size(join(p, e)); if (n > LIMIT) break }
  return n
}

export const ENDED = 'The job was stopped.'
const told = (reason: string): Answer => ({ allow: true, reason: `The person answers: ${reason || 'yes'}` })
const silent: Answer = { allow: false, reason: 'The person does not want to answer that. Decide sensibly yourself and say what you assumed, or stop and say what is missing.' }
const refusal = (reason = ''): Answer => ({ allow: false, reason: `The person said no.${reason ? ` Their reason: ${reason}` : ''} Do not try it another way. Carry on without it, or stop and say what is missing.` })

/** Every step of every bot comes through here before it happens. */
export class Gate {
  private waiting = new Map<string, ((a: Answer) => void)[]>()
  onAsk: (job: string) => void = () => {}
  ports: number[] = []
  constructor(private store: Store) {}

  async pass(jobId: string, botId: string, plan: PlanId, role: Where['role'], action: Action): Promise<Answer> {
    const job = this.store.get('jobs', jobId), bot = this.store.get('bots', botId)
    if (!job || !bot || ['stopped', 'done', 'notdone'].includes(job.state)) return { allow: false, reason: 'This job has ended.' }
    const v = stricter(action, decide(action, { folder: job.folder, grants: [...job.grants, ...(this.store.get('settings', 'settings')?.folders || [])], tools: bot.tools, role, ports: this.ports }), this.store.get('settings', 'settings')?.rules, job.folder)
    const deed: Deed = { id: newId(), at: Date.now(), job: jobId, bot: botId, plan, what: v.what, detail: v.detail.slice(0, 4000), verdict: 'free', by: v.why }
    if (v.verdict === 'never') {
      this.store.put('deeds', { ...deed, verdict: 'refused' })
      return { allow: false, reason: `Goons refused this: ${v.why} Do not look for a way around it.` }
    }
    let ok: Answer = { allow: true, reason: v.why }
    const big = v.keep.length > 0 && (await Promise.all(v.keep.map(size))).reduce((a, b) => a + b, 0) > LIMIT
    if (v.verdict === 'ask' || big) {
      // an answer stands for this exact step in this job; a no stands until the person says something new
      const spoke = this.store.all('messages').findLast((m) => m.room === jobId && m.from === 'you')?.at || 0
      const before = this.store.all('asks').findLast((x) => x.job === jobId && x.key === v.key && !!x.answer && (x.answer !== 'no' || (x.reason !== ENDED && (x.answered || 0) > spoke)))
      if (before?.answer === 'no') {
        this.store.put('deeds', { ...deed, verdict: 'refused', by: 'You said no to exactly this in this job.' })
        return before.words ? silent : refusal(before.reason)
      }
      if (before) { deed.by = before.words ? 'You answered this already.' : 'You allowed exactly this in this job.'; if (before.words) ok = told(before.reason || '') }
      else {
        this.store.put('deeds', { ...deed, verdict: 'waiting', by: v.why })
        const open = this.store.all('asks').find((x) => x.job === jobId && x.key === v.key && !x.answer)
        const ask: Ask = open ?? this.store.put('asks', { id: newId(), at: Date.now(), job: jobId, bot: botId, title: v.title || `${v.what}: go ahead?`, ...(action.kind === 'question' ? { words: true } : {}), detail: action.kind === 'question' ? action.detail || '' : action.kind === 'write' && action.text ? `${v.detail}\n\n${action.text.slice(0, 3000)}` : v.detail, undo: big ? 'It is too big to keep a copy, so it cannot be undone.' : v.undo, canUndo: v.canUndo && !big, folder: v.folder, key: v.key })
        this.onAsk(jobId)
        ok = await new Promise<Answer>((r) => this.waiting.set(ask.id, [...(this.waiting.get(ask.id) || []), r]))
        deed.by = action.kind === 'question' ? (ok.allow ? `You answered: ${ok.reason.replace('The person answers: ', '').slice(0, 300)}` : 'You did not want to answer.') : ok.allow ? 'You allowed it.' : 'You said no.'
        deed.verdict = ok.allow ? 'yes' : 'refused'
      }
    }
    if (ok.allow && v.keep.length && !big) {
      try { deed.backup = await this.copy(deed.id, v.keep) } catch { return { allow: false, reason: 'Goons could not keep a copy first, so it did not let this happen.' } }
    }
    this.store.put('deeds', deed)
    return ok
  }
  /** copies files before they change; null means it was not there */
  private async copy(id: string, paths: string[]): Promise<Backup[] | undefined> {
    const out: Backup[] = []
    for (const [i, path] of paths.entries()) {
      if (!existsSync(path)) { out.push({ path, copy: null }); continue }
      if ((await size(path)) > LIMIT) return undefined
      const copy = join(home, 'kept', id, String(i))
      mkdirSync(dirname(copy), { recursive: true })
      cpSync(path, copy, { recursive: true })
      out.push({ path, copy })
    }
    return out
  }
  answer(id: string, answer: 'yes' | 'folder' | 'no', reason = ''): Ask {
    const ask = this.store.get('asks', id)
    if (!ask) throw new Error('That question is gone.')
    if (ask.answer) throw new Error('That question was already answered.')
    if (answer === 'folder' && !ask.folder) throw new Error('This question is not about a folder.')
    const done = this.store.set('asks', id, { answer, reason, answered: Date.now() })
    if (answer === 'folder') { const job = this.store.get('jobs', ask.job)!; this.store.set('jobs', job.id, { grants: [...job.grants, ask.folder!] }) }
    const a: Answer = ask.words ? (answer === 'no' ? silent : told(reason)) : answer === 'no' ? refusal(reason) : { allow: true, reason: 'The person allowed exactly this.' }
    // a question left over from before a restart: nobody waits, but the answer belongs in the record
    if (!this.waiting.has(id) && answer === 'no' && reason !== ENDED) {
      const d = this.store.all('deeds').findLast((x) => x.job === ask.job && x.verdict === 'waiting' && ask.detail.startsWith(x.detail))
      if (d) this.store.put('deeds', { ...d, id: newId(), at: Date.now(), verdict: 'refused', by: `You said no.${reason ? ` ${reason}` : ''}` })
    }
    for (const f of this.waiting.get(id) || []) f(a)
    this.waiting.delete(id)
    return done
  }
  /** a job ended: nobody waits for its questions any more */
  drop(job: string) {
    for (const a of this.store.all('asks')) if (a.job === job && !a.answer) this.answer(a.id, 'no', ENDED)
  }
  /** before a step of a workflow that needs the person: nothing after it starts until they say so */
  hold(job: string, bot: string, step: string, detail: string): Ask {
    const open = this.store.all('asks').find((x) => x.job === job && x.hold && !x.answer)
    if (open) return open
    const ask = this.store.put('asks', { id: newId(), at: Date.now(), job, bot, title: 'Go on with the next step?', detail: `Next: ${step}${detail ? `\n\n${detail.slice(0, 3000)}` : ''}`, undo: 'Nothing of this step has happened yet.', canUndo: false, key: `hold|${job}`, hold: true })
    this.onAsk(job)
    return ask
  }
  isWaiting(id: string) { return this.waiting.has(id) }
  /** puts files back the way they were before one step */
  undo(id: string): Deed {
    const d = this.store.get('deeds', id)
    if (!d?.backup) throw new Error('No copy was kept for this step.')
    if (d.undone) throw new Error('This was already put back.')
    const again: Backup[] = []
    for (const [i, b] of d.backup.entries()) {
      // what is there now is kept too, so putting back can itself be put back
      if (existsSync(b.path)) { const c = join(home, 'kept', `${id}-now`, String(i)); mkdirSync(dirname(c), { recursive: true }); cpSync(b.path, c, { recursive: true }); again.push({ path: b.path, copy: c }) } else again.push({ path: b.path, copy: null })
      if (b.copy === null) { if (existsSync(b.path) && !statSync(b.path).isDirectory()) rmSync(b.path) } else { mkdirSync(dirname(b.path), { recursive: true }); cpSync(b.copy, b.path, { recursive: true, force: true }) }
    }
    this.store.put('deeds', { id: newId(), at: Date.now(), job: d.job, bot: d.bot, what: `Put back: ${d.what.toLowerCase()}`, detail: d.backup.map((b) => b.path).join('\n'), verdict: 'yes', by: 'You asked for it.', backup: again })
    return this.store.set('deeds', id, { undone: Date.now() })
  }
}
