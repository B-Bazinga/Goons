import { randomBytes } from 'node:crypto'
import type { Ask, Flow, Message, Settings, Table } from '../shared/types'
import { whenWords } from '../shared/when'
import type { Store } from './store'
import type { Vault } from './vault'

/** what the phone may set off. Everything else stays at the computer. */
export interface Acts { say(text: string): void; answer(ask: string, yes: boolean, reason: string): void; flow(id: string): void; /** is the person looking at the window right now */ watched(): boolean }
class Refused extends Error { constructor(public code: number, text: string) { super(text) } }
const LONG = 3300, MINUTES = 10
/** Telegram gets plain words */
const plain = (t: string) => t.replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1 ($2)').replace(/\*\*|__|`/g, '').replace(/^#+ /gm, '')

/**
 * Goons on the phone, through a Telegram bot that belongs to the person. This computer asks Telegram for news, so nothing has to be opened to the internet.
 * Exactly one person can use it: the one who sent the code shown in the settings. A yes counts for the one question it stands under.
 */
export class Phone {
  url = process.env.GOONS_TELEGRAM_URL || 'https://api.telegram.org'
  onLost: (why: string) => void = () => {}
  private turn = 0
  private stopNow?: AbortController
  private code = { text: '', until: 0, wrong: 0 }
  private since = Date.now()
  private seen = new Set<string>()
  private talked = { at: 0, text: '' }
  private line: Promise<unknown> = Promise.resolve()
  constructor(private store: Store, private vault: Vault, private acts: Acts) {}

  private get who() { return Number(this.store.hidden('phone:who')) || 0 }
  /** which message stands for which question */
  private get asked(): Record<string, number> { try { return JSON.parse(this.store.hidden('phone:asks') || '{}') } catch { return {} } }
  private note(id: string, message?: number) { const a = this.asked; if (message) a[id] = message; else delete a[id]; this.store.hide('phone:asks', JSON.stringify(a)) }
  private set(c: Partial<Settings>) { this.store.set('settings', 'settings', c) }

  private async api<T = any>(method: string, body: object = {}, key = this.vault.get('telegram'), signal = AbortSignal.timeout(15000)): Promise<T> {
    let r: { ok: boolean; result: T; error_code?: number; description?: string }
    // the address holds the key, so an error never carries it further
    try { r = await (await fetch(`${this.url}/bot${key}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal })).json() as typeof r } catch { throw new Refused(0, 'Telegram cannot be reached.') }
    if (!r.ok) throw new Refused(r.error_code || 0, r.description || 'Telegram refused.')
    return r.result
  }

  /** a new key: tried first, then kept */
  async key(key: string | null): Promise<{ bot: string; code: string } | null> {
    if (key === null) { this.stop(); this.vault.set('telegram', null); for (const k of ['who', 'asks', 'offset']) this.store.hide(`phone:${k}`, null); this.code.until = 0; this.set({ phone: undefined, phoneName: undefined, phoneBot: undefined }); return null }
    if (!/^\d{5,20}:[\w-]{20,100}$/.test(key)) throw new Error('That is not a key from BotFather. It looks like 12345678:AAE…')
    const me = await this.api<{ username: string }>('getMe', {}, key).catch((e: Refused) => { throw new Error(e.code ? 'Telegram does not know this key.' : e.message) })
    if ((await this.api<{ url: string }>('getWebhookInfo', {}, key)).url) throw new Error('This Telegram bot already works for another program. Make a new one for Goons.')
    this.stop()
    for (const k of ['who', 'asks']) this.store.hide(`phone:${k}`, null)
    // what was written to it before does not count
    const last = (await this.api<{ update_id: number }[]>('getUpdates', { offset: -1, timeout: 0 }, key)).at(-1)
    this.store.hide('phone:offset', String(last ? last.update_id + 1 : 0))
    this.vault.set('telegram', key); this.set({ phone: key.slice(-4), phoneName: undefined, phoneBot: me.username })
    this.start()
    return this.pair()
  }
  /** a fresh code; whoever sends it first is the person */
  pair(): { bot: string; code: string } {
    const bot = this.store.get('settings', 'settings')?.phoneBot
    if (!bot) throw new Error('Add the key first.')
    this.code = { text: randomBytes(8).toString('hex'), until: Date.now() + MINUTES * 60000, wrong: 0 }
    return { bot, code: this.code.text }
  }
  start() { this.stop(); this.since = Date.now(); if (this.vault.get('telegram')) void this.listen(++this.turn) }
  stop() { this.turn++; this.stopNow?.abort() }

  private async listen(turn: number) {
    let pause = 2000
    for (const a of this.store.all('asks')) if (!a.answer && !this.asked[a.id]) this.ask(a)
    while (turn === this.turn) {
      try {
        const off = new AbortController(); this.stopNow = off
        const l = await this.api<any[]>('getUpdates', { offset: Number(this.store.hidden('phone:offset')) || 0, timeout: 50, allowed_updates: ['message', 'callback_query'] }, undefined, AbortSignal.any([off.signal, AbortSignal.timeout(65000)]))
        pause = 2000
        for (const u of l) {
          if (turn !== this.turn) return
          // marked as read before it is done: after a crash nothing happens twice
          this.store.hide('phone:offset', String(u.update_id + 1))
          await this.take(u).catch(() => {})
        }
      } catch (e) {
        if (turn !== this.turn) return
        if (e instanceof Refused && (e.code === 401 || e.code === 404)) { this.stop(); return this.onLost('Telegram does not accept the key any more. Add a new one under Settings, General.') }
        await Bun.sleep(pause); pause = Math.min(60000, pause * 2)
      }
    }
  }

  private async take(u: any) {
    const q = u.callback_query, m = q ? q.message : u.message, from = (q || u.message)?.from
    if (!from?.id || m?.chat?.type !== 'private' || m.chat.id !== from.id) return
    if (from.id !== this.who) { if (!q) await this.greet(m, from); return }
    if (q) {
      const [what, id] = String(q.data || '').split('|') as [string, string]
      let said = 'That is settled already.'
      try {
        const a = what === 'f' ? undefined : this.store.get('asks', id), f = what === 'f' ? this.store.get('flows', id) : undefined
        // the question must be the one this very message showed
        if (a && !a.answer && !a.words && this.asked[a.id] === m.message_id && (what === 'n' || (what === 'y' && this.fits(a)))) { this.acts.answer(a.id, what === 'y', ''); said = what === 'y' ? 'You said yes.' : 'You said no.' }
        else if (f?.state === 'draft') { this.acts.flow(f.id); said = 'It is on.'; await this.edit(m.message_id, `${this.flowText(f)}\n\nYou switched it on.`) }
      } catch (e) { said = e instanceof Error ? e.message.slice(0, 180) : 'That did not work.' }
      await this.api('answerCallbackQuery', { callback_query_id: q.id, text: said })
      return
    }
    const text = typeof m.text === 'string' ? m.text.trim().slice(0, 8000) : ''
    if (!text) return void (await this.send('Only words reach me here. Files you can hand over at the computer.'))
    const to = m.reply_to_message?.message_id, a = to && this.store.all('asks').find((x) => x.words && !x.answer && this.asked[x.id] === to)
    if (a) return this.acts.answer(a.id, true, text.slice(0, 1000))
    if (/^\/start\b/.test(text)) return void (await this.send('At your service. Write what should be off your plate.'))
    this.talked = { at: Date.now(), text }
    this.acts.say(text)
  }
  private async greet(m: any, from: any) {
    const c = this.code, given = /^(?:\/start\s+)?([0-9a-f]{16})$/.exec(String(m.text || '').trim())?.[1]
    if (this.who || !given || Date.now() > c.until) return // nobody learns what this bot is for
    if (given !== c.text) { if (++c.wrong >= 5) c.until = 0; return }
    c.until = 0
    this.store.hide('phone:who', String(from.id))
    this.set({ phoneName: String([from.first_name, from.last_name].filter(Boolean).join(' ') || from.username || 'You').slice(0, 60) })
    await this.send('This is the Concierge. From now on you can write to me here, and I ask you here when a goon needs your yes.')
    for (const a of this.store.all('asks')) if (!a.answer) this.ask(a)
  }

  /** everything that changes comes by here */
  row(table: Table, row: { id: string } | null) {
    if (!row || !this.who || !this.vault.get('telegram')) return
    if (table === 'asks') {
      const a = row as Ask, m = this.asked[a.id]
      if (!a.answer) { if (!m) this.ask(a) } else if (m) { this.note(a.id); void this.queue(() => this.edit(m, `${this.askText(a)}\n\n${a.answer === 'no' ? `The answer was no.${a.reason ? ` ${a.reason}` : ''}` : a.words ? `The answer was: ${a.reason}` : 'The answer was yes.'}`)) }
    } else if (table === 'messages') {
      const m = row as Message
      if ((m.room !== 'boss' && !(m.room.startsWith('chat:') && m.kind === 'result')) || m.at < this.since || this.seen.has(m.id)) return
      this.seen.add(m.id); if (this.seen.size > 2000) this.seen = new Set([...this.seen].slice(-500))
      if (m.from === 'you') { if (m.text !== this.talked.text) this.talked.at = 0; return }
      // at the computer they see it anyway, unless they asked from the phone
      if (this.acts.watched() && Date.now() - this.talked.at > 30 * 60000) return
      const f = m.flow ? this.store.get('flows', m.flow) : undefined, j = m.job ? this.store.get('jobs', m.job) : undefined
      const title = m.kind === 'result' && j ? `${j.title}: ${j.state === 'done' ? 'done and checked' : 'not done'}\n\n` : ''
      if (f?.state === 'draft') void this.send(`${m.text}\n\n${this.flowText(f)}`, { inline_keyboard: [[{ text: 'Switch it on', callback_data: `f|${f.id}` }]] })
      else void this.send(title + (m.answer ? `${m.text}\n\nWhat it answered:\n${m.answer}` : m.text))
    }
  }
  private flowText(f: Flow) { return `${f.name} (${whenWords(f.when)})\n${f.steps.map((s, i) => `${i + 1}. ${s.ask ? '[asks you first] ' : ''}${s.text}`).join('\n')}` }
  /** a yes is only possible when the whole thing can be read here */
  private fits(a: Ask) { return a.detail.length <= LONG }
  private askText(a: Ask) {
    const bot = this.store.get('bots', a.bot)?.name || 'A goon', j = this.store.get('jobs', a.job)
    return `${bot} needs you${j ? ` for “${(j.part && this.store.get('jobs', j.part)?.title) || j.title}”` : ''}\n${a.title}${a.detail && a.detail !== a.title ? `\n\n${this.fits(a) ? a.detail : `${a.detail.slice(0, 1200)}…\n\nThis is too long to show here. You can say yes at the computer.`}` : ''}${a.undo ? `\n\n${a.undo}` : ''}${a.words ? '\n\nReply to this message with your answer.' : ''}`
  }
  private ask(a: Ask) {
    if (!this.who) return
    void this.queue(async () => {
      const now = this.store.get('asks', a.id)
      if (!now || now.answer || this.asked[a.id]) return
      const no = { text: 'No', callback_data: `n|${a.id}` }
      const m = await this.api<{ message_id: number }>('sendMessage', { chat_id: this.who, text: this.askText(a).slice(0, 4090), link_preview_options: { is_disabled: true }, reply_markup: a.words ? { force_reply: true } : { inline_keyboard: [this.fits(a) ? [{ text: 'Yes, this once', callback_data: `y|${a.id}` }, no] : [no]] } })
      this.note(a.id, m.message_id)
      // answered at the computer while it was on its way
      const after = this.store.get('asks', a.id); if (!after || after.answer) this.row('asks', after || null)
    })
  }
  /** one after the other, so the talk keeps its order; what cannot be sent now is tried twice more */
  private queue(f: () => Promise<unknown>) {
    this.line = this.line.then(async () => { for (let i = 0; i < 3; i++) try { return await f() } catch (e) { if (e instanceof Refused && e.code && e.code !== 429 && e.code < 500) return; await Bun.sleep(1500 * (i + 1)) } })
    return this.line
  }
  private send(text: string, markup?: object) { return this.queue(() => this.api('sendMessage', { chat_id: this.who, text: plain(text).slice(0, 4090) || '…', link_preview_options: { is_disabled: true }, ...(markup ? { reply_markup: markup } : {}) })) }
  private edit(message: number, text: string) { return this.api('editMessageText', { chat_id: this.who, message_id: message, text: text.slice(0, 4090), link_preview_options: { is_disabled: true } }) }
}
