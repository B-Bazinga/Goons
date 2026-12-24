import type { OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth.js'
import type { Client } from '@modelcontextprotocol/sdk/client/index.js'
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js'
import { randomBytes } from 'node:crypto'
import { APPS, SIGNIN } from '../shared/makers'
import type { Action, AppTool, Bot, Connection } from '../shared/types'
import { newId, type Store } from './store'
import type { Vault } from './vault'
import { cleanEnv } from './workers/types'

/** what a job gets: look for an action, turn one into a question for the gate, and do it */
export interface Desk { names: string[]; find: (words: string) => Promise<string>; act: (name: string, input: unknown) => Action | string; use: (name: string, input: unknown) => Promise<string> }
interface Full extends AppTool { /** missing until somebody wants to use it */ schema?: unknown }

const CHANGES = /(^|_|-|\s)(send|create|delete|update|remove|post|write|add|insert|edit|modify|set|put|patch|move|copy|upload|publish|share|invite|archive|unarchive|cancel|close|merge|run|execute|trigger|start|stop|pay|refund|buy|order|book|reply|forward|draft|like|follow|subscribe|unsubscribe|mark|clear|reset|revoke|import|append|replace|rename|submit|approve|accept|decline|assign|enable|disable|install|deploy|fork|star|batch)(_|-|\s|$)/i
/** Reading is only believed when the app says so and the name does not say otherwise. */
export const reads = (name: string, hint?: boolean) => hint === true && !CHANGES.test(name.replace(/([a-z])([A-Z])/g, '$1_$2'))
const title = (s: string) => { const t = s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase(); return t[0]!.toUpperCase() + t.slice(1) }
const soon = <T>(p: Promise<T>, ms: number, text: string) => { let t: Timer; return Promise.race([p, new Promise<never>((_, no) => { t = setTimeout(() => no(new Error(text)), ms) })]).finally(() => clearTimeout(t)) }
const plain = (e: unknown) => { const t = e instanceof Error ? e.message : String(e); return (/ECONNREFUSED|Unable to connect|fetch failed|ENOTFOUND/i.test(t) ? 'It could not be reached.' : /ENOENT|not found in PATH/i.test(t) ? 'That program was not found on this computer.' : /Connection closed/i.test(t) ? 'The program closed at once. Check the command.' : /401|unauthori[sz]ed|invalid.*(api[ _]?key|token)/i.test(t) ? 'The sign-in or key was refused.' : t.replace(/\s+/g, ' ').slice(0, 240)) }
/** Composio's address for people: it asks them to sign in once, and needs no key. Google, Slack, GitHub and others only let known companies ask for a sign-in, so it goes through theirs. */
const HUB = 'https://connect.composio.dev/mcp'
const LOOKS = /^(get|fetch|list|search|find|read|query|retrieve|lookup|count|check|view|describe)(_|$)/i
/** Google and others also put the verb last, as in EVENTS_LIST. A name like that is not enough: what the app says about it must begin with looking and name no change. */
const LAST = /_(get|list|search|query|(get|list)_all(_[a-z]+)?)$/i
const MORE = /(^|_)(watch|sync|trash|untrash|restore|lock|unlock|generate|convert|export|download|save|transfer|join|leave|register|request|quick|bulk|toggle|duplicate)(_|$)/i
const SAYS = /^(tool to |action to )?(lists?|gets?|returns?|retrieves?|fetch(es)?|search(es)?|finds?|quer(y|ies)|reads?|shows?|views?)\b/i
const BUT = /\b(creates?|deletes?|removes?|updates?|sends?|modif(y|ies)|marks?|adds?|changes?|writes?|triggers?|starts?)\b/i
/** an action from the list of an app; it only looks things up when its name plainly says so and no other word says otherwise */
export const looksUp = (slug: string, tool: string, about = '') => {
  const short = tool.replace(new RegExp(`^${slug.replaceAll('_', '_?')}_`, 'i'), '')
  return !CHANGES.test(short) && (LOOKS.test(short) || (LAST.test(short) && !MORE.test(short) && SAYS.test(about) && !BUT.test(about)))
}

/** Every app the bots may use. The sign-ins stay here: a bot asks for a step, and Goons does it after the gate said yes. */
export class Apps {
  private live = new Map<string, Promise<Client>>()
  private backs = new Map<string, { code: (c: string) => void; no: (e: Error) => void }>()
  private cache = new Map<string, Full[]>()
  /** opens a page in the person's browser; replaced in tests */
  show: (url: string) => void = () => {}
  /** the sign-in pages that were opened, for whoever closed theirs */
  private pages = new Map<string, string>()
  private send(id: string, url: string) { this.pages.set(id, url); this.show(url) }
  /** opens the sign-in page once more while an app still waits for it */
  again(id: string) { const c = this.store.get('connections', id), url = this.pages.get(id) || (c?.kind === 'hub' ? this.pages.get('hub') : undefined); if (c?.state !== 'waiting' || !url) throw new Error('There is no page to open. Try again in a moment.'); this.show(url) }
  /** where a sign-in page sends the person back to */
  back = ''
  hub = HUB
  /** how long to wait before asking again whether the person has finished */ pause = 4000
  constructor(private store: Store, private vault: Vault) {
    for (const c of store.all('connections')) if (c.state === 'waiting') store.set('connections', c.id, { state: 'broken', note: 'The sign-in was not finished.' })
    // what counts as looking may have become more exact since an app was connected
    for (const c of store.all('connections')) if (c.kind === 'hub' && c.tools.length) {
      const again = <T extends AppTool>(l: T[]) => l.map((t) => ({ ...t, reads: looksUp(c.url || c.slug, t.name, t.about) }))
      store.set('connections', c.id, { tools: again(c.tools) })
      // the goons work from the long list, so it has to say the same
      const long = store.hidden(`tools:${c.id}`)
      if (long) store.hide(`tools:${c.id}`, JSON.stringify(again(JSON.parse(long) as Full[])))
    }
  }
  close() { for (const id of [...this.live.keys()]) this.drop(id) }
  private drop(id: string) { const p = this.live.get(id); this.live.delete(id); void p?.then((c) => c.close(), () => {}) }

  // ---- for the bots
  private mine(bot: Bot) { return this.store.all('connections').filter((c) => c.state === 'ready' && (!c.bots || c.bots.includes(bot.id))) }
  private tools(c: Connection): Full[] {
    if (!this.cache.has(c.id)) this.cache.set(c.id, JSON.parse(this.store.hidden(`tools:${c.id}`) || '[]'))
    return this.cache.get(c.id)!
  }
  namesFor(bot: Bot) { return this.mine(bot).map((c) => c.name) }
  desk(bot: Bot, checking = false): Desk | undefined {
    if (!this.mine(bot).length) return undefined
    const all = () => this.mine(bot).flatMap((c) => this.tools(c).filter((t) => !checking || t.reads).map((t) => ({ c, t, id: `${c.slug}.${t.name}` })))
    const pick = (name: string) => all().find((x) => x.id === name) || all().filter((x) => x.t.name === name).find((_, __, l) => l.length === 1)
    return {
      names: this.mine(bot).map((c) => `${c.name} (${c.slug}, ${c.tools.length} actions)`),
      find: async (words) => {
        const w = words.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((x) => x.length > 1)
        const hit = all().map((x) => { const name = `${x.c.name} ${x.id} ${x.t.title}`.toLowerCase(), about = x.t.about.toLowerCase(); return { x, n: w.reduce((n, k) => n + (name.includes(k) ? 3 : 0) + (about.includes(k) ? 1 : 0), 0) } }).filter((h) => h.n > 0 || !w.length).sort((a, b) => b.n - a.n).slice(0, 8)
        if (!hit.length) return `No action matches. The connected apps are: ${this.mine(bot).map((c) => `${c.name} (for example ${c.tools.slice(0, 6).map((t) => t.title).join(', ')})`).join('; ')}`
        await this.shapes(hit.map(({ x }) => x))
        return hit.map(({ x }) => `${x.id}: ${x.t.about.slice(0, 500)}${x.t.reads ? '' : ' (the person is asked first)'}\ninput: ${(JSON.stringify(x.t.schema) || 'unknown').slice(0, 3500)}`).join('\n\n')
      },
      act: (name, input) => { const x = pick(name); return x ? { kind: 'app', app: x.c.name, title: x.t.title, tool: x.id, input, reads: x.t.reads, strict: x.c.strict, freed: x.c.free?.includes(x.t.name) } : `There is no action called ${name}. Look for it first.` },
      use: async (name, input) => { const x = pick(name); if (!x) throw new Error(`There is no action called ${name}.`); return this.run(x.c, x.t, input) },
    }
  }
  private async run(c: Connection, t: Full, input: unknown): Promise<string> {
    this.store.set('connections', c.id, { used: Date.now() })
    const args = (typeof input === 'object' && input ? input : {}) as Record<string, unknown>
    try {
      if (c.kind === 'hub') return JSON.stringify(await this.through(c, t.name, args)).slice(0, 60000)
      const r: any = await (await this.client(c)).callTool({ name: t.name, arguments: args }, undefined, { timeout: 300000 })
      const text = (r.content || []).map((x: any) => (x.type === 'text' ? x.text : x.type === 'resource' ? x.resource?.text || x.resource?.uri : x.type === 'resource_link' ? x.uri : `(${x.type})`)).join('\n') || JSON.stringify(r.structuredContent ?? '')
      if (r.isError) throw new Error(text.slice(0, 2000))
      return text.slice(0, 60000)
    } catch (e) {
      if (e instanceof Error && /unauthorized|closed|not connected/i.test(`${e.name} ${e.message}`)) this.drop(c.kind === 'hub' ? 'hub' : c.id)
      throw e
    }
  }

  // ---- MCP servers
  private signIn(id: string, interactive: boolean): OAuthClientProvider {
    const v = this.vault, json = (k: string) => { const t = v.get(`${id}:${k}`); return t ? JSON.parse(t) : undefined }, back = this.back
    let state = ''
    return {
      get redirectUrl() { return back },
      get clientMetadata() { return { client_name: 'Goons', ...(id === 'hub' ? { scope: 'openid profile email offline_access' } : {}), redirect_uris: [back], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' } },
      state: () => (state = `${id}.${randomBytes(16).toString('hex')}`),
      clientInformation: () => json('client'), saveClientInformation: (x) => v.set(`${id}:client`, JSON.stringify(x)),
      tokens: () => json('tokens'), saveTokens: (x) => v.set(`${id}:tokens`, JSON.stringify(x)),
      redirectToAuthorization: (u) => { if (!interactive) return; if (!/^https:$/.test(u.protocol) && u.hostname !== '127.0.0.1') throw new Error('The sign-in page has no safe address.'); this.waits.set(id, state); this.send(id, u.href) },
      saveCodeVerifier: (x) => v.set(`${id}:verifier`, x), codeVerifier: () => v.get(`${id}:verifier`) || '',
      invalidateCredentials: (s) => { if (s === 'all' || s === 'tokens') v.set(`${id}:tokens`, null); if (s === 'all' || s === 'client') v.set(`${id}:client`, null) },
    }
  }
  private waits = new Map<string, string>()
  /** the browser came back from a sign-in page */
  returned(q: URLSearchParams): boolean {
    const state = q.get('state') || '', id = state.split('.')[0]!, b = this.backs.get(id)
    if (!b || this.waits.get(id) !== state) return false
    this.waits.delete(id); this.backs.delete(id)
    const code = q.get('code')
    code ? b.code(code) : b.no(new Error(q.get('error') === 'access_denied' ? 'You did not allow it.' : 'The sign-in did not work.'))
    return !!code
  }
  private async client(c: Connection, interactive = false): Promise<Client> {
    const old = this.live.get(c.id)
    if (old) return old
    const p = this.open(c, interactive)
    this.live.set(c.id, p)
    p.then((x) => { x.onclose = () => { if (this.live.get(c.id) === p) this.live.delete(c.id) } }, () => { if (this.live.get(c.id) === p) this.live.delete(c.id) })
    return p
  }
  private async open(c: Connection, interactive: boolean): Promise<Client> {
    const { Client } = await import('@modelcontextprotocol/sdk/client/index.js')
    const make = () => new Client({ name: 'goons', version: '0.1.0' })
    if (c.command) {
      const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js')
      const [command, ...args] = (c.command.match(/"[^"]*"|'[^']*'|\S+/g) || []).map((w) => w.replace(/^(["'])(.*)\1$/, '$2'))
      const extra = Object.fromEntries((this.vault.get(`${c.id}:env`) || '').split('\n').map((l) => l.match(/^\s*([A-Za-z_]\w*)\s*=\s*(.*?)\s*$/)).filter((m) => !!m).map((m) => [m[1]!, m[2]!]))
      const t = new StdioClientTransport({ command: command!, args, env: { ...cleanEnv(), ...extra }, stderr: 'ignore' }), x = make()
      await soon(x.connect(t), 90000, 'The program did not answer in time.')
      return x
    }
    const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js')
    const { UnauthorizedError } = await import('@modelcontextprotocol/sdk/client/auth.js')
    const url = new URL(c.url!), token = this.vault.get(`${c.id}:token`)
    const provider = token ? undefined : this.signIn(c.id, interactive)
    const transport = () => new StreamableHTTPClientTransport(url, token ? { requestInit: { headers: { Authorization: `Bearer ${token}` } } } : { authProvider: provider })
    const first = transport()
    // the browser may come back before the waiting starts, so it starts first
    const code = new Promise<string>((ok, no) => { if (interactive) this.backs.set(c.id, { code: ok, no }) })
    code.catch(() => {})
    try { const x = make(); await soon(x.connect(first as Transport), 30000, 'It did not answer in time.'); this.backs.delete(c.id); return x } catch (e) {
      if (!(e instanceof UnauthorizedError) || !interactive || token) { this.backs.delete(c.id); throw e instanceof UnauthorizedError ? new Error('Sign in again.') : e }
    }
    if (this.store.get('connections', c.id)) this.store.set('connections', c.id, { note: 'Sign in on the page that opened in your browser.' })
    await first.finishAuth(await soon(code, 5 * 60000, 'The sign-in was not finished.').finally(() => { this.backs.delete(c.id); this.waits.delete(c.id) }))
    const x = make(), again = transport()
    await soon(x.connect(again as Transport), 30000, 'It did not answer in time.')
    return x
  }

  /** told when a connection that worked has dropped */
  onBroken: (c: Connection, why: string) => void = () => {}
  private doubt = new Map<string, number>()
  /** asks every connected app for a sign of life, without opening any page. One missed answer may be the network; two are not. */
  async health() {
    for (const c of this.store.all('connections')) {
      if (c.state !== 'ready') continue
      try {
        await (await (c.kind === 'hub' ? this.center() : this.client(c))).listTools({}, { timeout: 30000 })
        this.doubt.delete(c.id)
      } catch (e) {
        const why = plain(e), n = (this.doubt.get(c.id) || 0) + 1
        this.drop(c.kind === 'hub' ? 'hub' : c.id); this.doubt.set(c.id, n)
        if (this.store.get('connections', c.id)?.state !== 'ready' || (n < 2 && !/sign.?in|refused/i.test(why))) continue
        this.doubt.delete(c.id)
        this.onBroken(this.store.set('connections', c.id, { state: 'broken', note: why }), why)
      }
    }
  }

  // ---- connecting
  add(o: { name: string; slug: string; url?: string; command?: string; token?: string; env?: string }): Connection {
    const slug = this.free(o.slug), c = this.store.put('connections', { id: newId(), at: Date.now(), kind: 'mcp', name: o.name, slug, state: 'waiting', url: o.url, command: o.command, tools: [] })
    if (o.token) this.vault.set(`${c.id}:token`, o.token)
    if (o.env) this.vault.set(`${c.id}:env`, o.env)
    void this.load(c.id)
    return c
  }
  /** one of the apps that go through Composio's sign-in */
  join(slug: string): Connection {
    const a = SIGNIN.find((x) => x.slug === slug)
    if (!a) throw new Error('That app is not on the list.')
    const old = this.store.all('connections').find((c) => c.kind === 'hub' && c.url === slug)
    const c = old || this.store.put('connections', { id: newId(), at: Date.now(), kind: 'hub', name: a.name, slug: this.free(slug), url: slug, state: 'waiting', tools: [] })
    if (!old || old.state === 'broken') void this.load(c.id)
    return c
  }
  /** forgets the shared sign-in; the apps behind it wait until somebody signs in again */
  leave() {
    this.drop('hub')
    for (const k of ['tokens', 'client', 'verifier']) this.vault.set(`hub:${k}`, null)
    for (const c of this.store.all('connections')) if (c.kind === 'hub') this.store.set('connections', c.id, { state: 'broken', note: 'Signed out. Connect it again to use it.' })
  }
  private free(s: string) { const base = s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'app', has = new Set(this.store.all('connections').map((c) => c.slug)); let x = base, i = 2; while (has.has(x)) x = `${base}-${i++}`; return x }
  /** connects, signs in when that is needed, and reads which actions there are */
  async load(id: string): Promise<void> {
    const c = this.store.get('connections', id)
    if (!c) return
    this.pages.delete(id); this.store.set('connections', id, { state: 'waiting', note: undefined })
    try {
      const tools = c.kind === 'hub' ? await this.enter(c) : await this.mcpTools(c)
      if (!this.store.get('connections', id)) return
      this.store.hide(`tools:${id}`, JSON.stringify(tools)); this.cache.delete(id)
      this.store.set('connections', id, { state: 'ready', note: undefined, tools: tools.map(({ name, title, about, reads }) => ({ name, title, about: about.slice(0, c.kind === 'hub' ? 90 : 200), reads })) })
    } catch (e) { if (this.store.get('connections', id)) this.store.set('connections', id, { state: 'broken', note: plain(e) }) }
  }
  private async mcpTools(c: Connection): Promise<Full[]> {
    this.drop(c.id)
    // an old sign-in belongs to an old address of Goons
    if (c.url && !this.vault.get(`${c.id}:tokens`)) this.vault.set(`${c.id}:client`, null)
    const x = await this.client(c, true), out: Full[] = []
    let cursor: string | undefined
    do {
      const r = await x.listTools(cursor ? { cursor } : {}, { timeout: 60000 })
      for (const t of r.tools) out.push({ name: t.name, title: (t.title || t.annotations?.title || title(t.name)).slice(0, 80), about: (t.description || '').slice(0, 1500), reads: reads(t.name, t.annotations?.readOnlyHint) || APPS.some((a) => a.url === c.url && a.looks?.includes(t.name)), schema: t.inputSchema })
      cursor = r.nextCursor
    } while (cursor && out.length < 1000)
    return out
  }
  remove(id: string) {
    this.drop(id); this.backs.get(id)?.no(new Error('Removed.')); this.backs.delete(id)
    for (const k of ['token', 'env', 'tokens', 'client', 'verifier']) this.vault.set(`${id}:${k}`, null)
    this.store.hide(`tools:${id}`, null); this.cache.delete(id); this.store.remove('connections', id)
  }

  // ---- the apps that share one sign-in
  private center(interactive = false) { return this.client({ id: 'hub', at: 0, kind: 'mcp', name: 'Composio', slug: 'hub', state: 'ready', url: this.hub, tools: [] }, interactive) }
  /** one question to Composio, its answer unpacked */
  private async ask(name: string, args: Record<string, unknown>, ms = 60000): Promise<any> {
    const r: any = await (await this.center()).callTool({ name, arguments: args }, undefined, { timeout: ms })
    const text = (r.content || []).map((x: any) => x.text || '').join('')
    let j: any = r.structuredContent
    if (!j) try { j = JSON.parse(text) } catch { throw new Error(text.slice(0, 500) || 'Composio gave no answer.') }
    if (r.isError || j.successful === false) throw new Error(String(j.error || j.data?.message || text).slice(0, 2000))
    return j.data ?? j
  }
  /** signs in to Composio once, then to the app itself, and waits until that is done */
  private async enter(c: Connection): Promise<Full[]> {
    const slug = c.url!, note = (t: string) => { if (this.store.get('connections', c.id)) this.store.set('connections', c.id, { note: t }) }, there = () => !!this.store.get('connections', c.id)
    if (!this.vault.get('hub:tokens')) { this.vault.set('hub:client', null); note('Sign in to Composio on the page that opened. Only the first app asks for this.') } else note('Asking for the sign-in page…')
    await this.center(true).catch((e) => { if (/invalid_client|invalid_grant/i.test(String(e))) { this.vault.set('hub:tokens', null); this.vault.set('hub:client', null) } throw e })
    const state = async () => { const d = await this.ask('COMPOSIO_MANAGE_CONNECTIONS', { toolkits: [slug] }), l = d.results; return (Array.isArray(l) ? l.find((x: any) => x.toolkit === slug) || l[0] : l?.[slug] || Object.values(l || {})[0]) as { status?: string; redirect_url?: string; error_message?: string } | undefined }
    const s = await state()
    if (!s) throw new Error('Composio does not know this app any more.')
    if (!/^active$/i.test(s.status || '')) {
      if (!s.redirect_url) throw new Error(s.error_message || 'Composio gave no sign-in page.')
      if (!/^https:/.test(s.redirect_url) && this.hub === HUB) throw new Error('The sign-in page has no safe address.')
      if (!there()) throw new Error('Removed.')
      this.send(c.id, s.redirect_url); note(`Now allow it for ${c.name} on the page that opened.`)
      const end = Date.now() + 5 * 60000
      // asking for the state again would start a new sign-in, so the look-up tells whether it is done
      for (;;) {
        await Bun.sleep(this.pause)
        if (!there()) throw new Error('Removed.')
        if (Date.now() > end) throw new Error('The sign-in was not finished.')
        const d = await this.ask('COMPOSIO_SEARCH_TOOLS', { queries: [{ use_case: `list something in ${c.name}` }], session: { generate_id: true }, search_strategy: 'tool_search' }).catch(() => null)
        if (d?.toolkit_connection_statuses?.some((x: any) => x.toolkit === slug && x.has_active_connection)) break
      }
    }
    const { default: all } = await import('../shared/catalog.json'), l = (all as unknown as Record<string, [string, string, string][]>)[slug] || []
    return l.map(([name, t, about]) => ({ name, title: t.slice(0, 80), about, reads: looksUp(slug, name, about) }))
  }
  /** what an action wants to know is only fetched when somebody is about to use it */
  private async shapes(l: { c: Connection; t: Full }[]) {
    const open = l.filter((x) => x.c.kind === 'hub' && !x.t.schema)
    if (!open.length) return
    const d = await this.ask('COMPOSIO_GET_TOOL_SCHEMAS', { tool_slugs: open.map((x) => x.t.name) })
    for (const { t } of open) { const s = d.tool_schemas?.[t.name]; if (s) { t.schema = s.input_schema || s.inputSchema || s.parameters || {}; if (s.description) t.about = String(s.description).slice(0, 1500) } }
  }
  private async through(c: Connection, tool: string, args: Record<string, unknown>): Promise<unknown> {
    const d = await this.ask('COMPOSIO_MULTI_EXECUTE_TOOL', { tools: [{ tool_slug: tool, arguments: args }], sync_response_to_workbench: false }, 300000), r = d.results?.[0]
    if (!r) throw new Error('The app gave no answer.')
    const bad = r.error || (r.response?.successful === false ? r.response.error || 'The app refused it.' : '')
    if (bad) {
      if (/no active connection|connected account|not connected/i.test(String(bad))) { const why = 'Sign in again.'; this.onBroken(this.store.set('connections', c.id, { state: 'broken', note: why }), why) }
      throw new Error(String(bad).slice(0, 2000))
    }
    return r.response?.data ?? r.response
  }
}
/** a known app by its short name */
export const known = (slug: string) => APPS.find((a) => a.slug === slug)
