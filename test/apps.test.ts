import { afterAll, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { Apps, looksUp } from '../src/core/apps'
import { Store } from '../src/core/store'
import { Vault } from '../src/core/vault'
import { SIGNIN } from '../src/shared/makers'
import type { Bot } from '../src/shared/types'

/** a pretend Composio: its sign-in, its app sign-ins and its way of calling actions */
const on = new Set<string>(), did: { slug: string; args: any }[] = [], codes = new Map<string, string>()
let asked = 0, signed = 0
const hub = Bun.serve({ port: 0, hostname: '127.0.0.1', async fetch(r): Promise<Response> {
  const u = new URL(r.url), me: string = u.origin
  if (u.pathname.startsWith('/.well-known/oauth-protected-resource')) return Response.json({ resource: `${me}/mcp`, authorization_servers: [me] })
  if (u.pathname.startsWith('/.well-known/')) return Response.json({ issuer: me, authorization_endpoint: `${me}/authorize`, token_endpoint: `${me}/token`, registration_endpoint: `${me}/register`, response_types_supported: ['code'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'] })
  if (u.pathname === '/register') return Response.json({ ...(await r.json() as object), client_id: 'goons' }, { status: 201 })
  if (u.pathname === '/token') { const f = new URLSearchParams(await r.text()); return createHash('sha256').update(f.get('code_verifier') || '').digest('base64url') === codes.get(f.get('code') || '') ? Response.json({ access_token: 'yes', token_type: 'bearer', refresh_token: 'again', expires_in: 3600 }) : Response.json({ error: 'invalid_grant' }, { status: 400 }) }
  if (u.pathname !== '/mcp') return new Response('', { status: 404 })
  if (r.headers.get('authorization') !== 'Bearer yes') return new Response('', { status: 401, headers: { 'www-authenticate': `Bearer resource_metadata="${me}/.well-known/oauth-protected-resource/mcp"` } })
  if (r.method !== 'POST') return new Response('', { status: 405 })
  const m: any = await r.json()
  if (m.id === undefined) return new Response(null, { status: 202 })
  const ok = (result: unknown) => Response.json({ jsonrpc: '2.0', id: m.id, result }), say = (data: unknown) => ok({ content: [{ type: 'text', text: JSON.stringify({ successful: true, data }) }] })
  if (m.method === 'initialize') return ok({ protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'hub', version: '1' } })
  if (m.method === 'tools/list') return ok({ tools: [] })
  const a = m.params.arguments
  if (m.params.name === 'COMPOSIO_MANAGE_CONNECTIONS') { asked++; return say({ message: '', results: Object.fromEntries(a.toolkits.map((t: string) => [t, on.has(t) ? { toolkit: t, status: 'active' } : { toolkit: t, status: 'initiated', redirect_url: `${me}/app?${t}` }])) }) }
  if (m.params.name === 'COMPOSIO_SEARCH_TOOLS') return say({ toolkit_connection_statuses: ['gmail', 'slack', 'googledrive'].map((t) => ({ toolkit: t, has_active_connection: on.has(t) })) })
  if (m.params.name === 'COMPOSIO_GET_TOOL_SCHEMAS') return say({ success: true, tool_schemas: Object.fromEntries(a.tool_slugs.map((t: string) => [t, { tool_slug: t, description: `All about ${t}`, input_schema: { type: 'object', properties: { max_results: { type: 'integer' } } } }])) })
  if (m.params.name === 'COMPOSIO_MULTI_EXECUTE_TOOL') { const x = a.tools[0]; did.push({ slug: x.tool_slug, args: x.arguments }); return say({ results: [x.tool_slug === 'GMAIL_SEND_EMAIL' ? { index: 0, tool_slug: x.tool_slug, error: 'No active connection found for gmail' } : { index: 0, tool_slug: x.tool_slug, response: { successful: true, data: { messages: ['Hello'] } } }] }) }
  return ok({ isError: true, content: [{ type: 'text', text: 'what?' }] })
} })
afterAll(() => { hub.stop(true) })

const store = new Store(':memory:'), vault = new Vault(store), apps = new Apps(store, vault), bot = { id: 'b' } as Bot
apps.hub = `http://127.0.0.1:${hub.port}/mcp`; apps.back = 'http://127.0.0.1:1/back'; apps.pause = 20
/** the person in the browser: says yes to whatever opens */
apps.show = (url) => { const u = new URL(url)
  if (u.pathname === '/authorize') { signed++; const code = crypto.randomUUID(); codes.set(code, u.searchParams.get('code_challenge')!); setTimeout(() => apps.returned(new URLSearchParams({ code, state: u.searchParams.get('state')! })), 10) } else setTimeout(() => on.add(u.search.slice(1)), 60) }
const until = async (f: () => unknown) => { const end = Date.now() + 8000; while (!f()) { if (Date.now() > end) throw new Error(`too long: ${JSON.stringify(store.all('connections').map((c) => [c.name, c.state, c.note]))}`); await Bun.sleep(10) } }

test('an app connects by signing in: once for all of them, then for the app, and never with a key', async () => {
  const c = apps.join('gmail')
  await until(() => store.get('connections', c.id)!.state === 'ready')
  expect(store.get('connections', c.id)!.tools.length).toBeGreaterThan(40)
  expect([signed, asked]).toEqual([1, 1])
  const s = apps.join('slack')
  await until(() => store.get('connections', s.id)!.state === 'ready')
  expect([signed, asked]).toEqual([1, 2])
  expect(apps.join('gmail').id).toBe(c.id)
})
test('whoever closed the sign-in page can open it again, only while the app waits', async () => {
  const before = apps.show, seen: string[] = []; apps.show = (url) => { seen.push(url) }
  const c = apps.join('googledrive'); await until(() => seen.length); apps.again(c.id); expect(seen[1]).toBe(seen[0]!)
  apps.show = before; apps.again(c.id); await until(() => store.get('connections', c.id)!.state === 'ready'); expect(() => apps.again(c.id)).toThrow('no page'); apps.remove(c.id)
})
test('a goon finds an action, sees what to send, and only looking things up is free', async () => {
  const d = apps.desk(bot)!, found = await d.find('fetch emails')
  expect(found).toContain('gmail.GMAIL_FETCH_EMAILS: All about GMAIL_FETCH_EMAILS'); expect(found).toContain('max_results')
  expect(d.act('gmail.GMAIL_FETCH_EMAILS', {})).toMatchObject({ kind: 'app', reads: true }); expect(d.act('gmail.GMAIL_SEND_EMAIL', {})).toMatchObject({ kind: 'app', reads: false })
  expect(await d.use('gmail.GMAIL_FETCH_EMAILS', { max_results: 3 })).toContain('Hello')
  expect(did.at(-1)).toEqual({ slug: 'GMAIL_FETCH_EMAILS', args: { max_results: 3 } })
  // the shared service's own tools, which could do anything at once, are never offered
  expect(await d.find('COMPOSIO MULTI EXECUTE workbench bash')).not.toContain('COMPOSIO_MULTI')
  expect(typeof d.act('COMPOSIO_MULTI_EXECUTE_TOOL', {})).toBe('string')
})
test('a sign-in that ran out is said, and signing out forgets everything', async () => {
  let told = ''
  apps.onBroken = (c, why) => { told = `${c.name}: ${why}` }
  await expect(apps.desk(bot)!.use('gmail.GMAIL_SEND_EMAIL', {})).rejects.toThrow('No active connection')
  expect(told).toBe('Gmail: Sign in again.')
  apps.leave()
  expect(vault.get('hub:tokens')).toBeUndefined(); expect(store.all('connections').every((c) => c.state === 'broken')).toBe(true); expect(apps.desk(bot)).toBeUndefined()
})
test('an action counts as looking only when it is plain that it changes nothing', async () => {
  for (const [s, t] of [['gmail', 'GMAIL_FETCH_EMAILS'], ['googledrive', 'GOOGLEDRIVE_FIND_FILE'], ['github', 'GITHUB_LIST_BRANCHES'], ['one_drive', 'ONE_DRIVE_GET_ITEM']] as const) expect([t, looksUp(s, t)]).toEqual([t, true])
  for (const [s, t] of [['gmail', 'GMAIL_SEND_EMAIL'], ['gmail', 'GMAIL_REPLY_TO_THREAD'], ['googledrive', 'GOOGLEDRIVE_EMPTY_TRASH'], ['slack', 'SLACK_CHAT_POST_MESSAGE'], ['github', 'GITHUB_ACCEPT_AN_INVITATION'], ['googlecalendar', 'GOOGLECALENDAR_FIND_EVENT_AND_DELETE']] as const) expect([t, looksUp(s, t)]).toEqual([t, false])
  const all = (await import('../src/shared/catalog.json')).default as unknown as Record<string, string[][]>
  expect(Object.keys(all).sort()).toEqual(SIGNIN.map((a) => a.slug).sort())
  for (const s of ['gmail', 'googlecalendar', 'googledrive', 'googledocs', 'slack', 'github']) expect(all[s]!.length).toBeGreaterThan(30)
  const odd = Object.entries(all).flatMap(([s, l]) => l.map((t) => t[0]!).filter((t) => looksUp(s, t) && /DELETE|REMOVE|SEND|CREATE|UPDATE|POST_MESSAGE|EMPTY|REVOKE|MERGE|ARCHIVE/.test(t)))
  if (process.env.SHOW) console.log(odd)
  // the verb may come last, but then the app's own words have to agree; this is the whole list, so a new one is looked at by a person
  const late = Object.entries(all).flatMap(([s, l]) => l.filter((t) => looksUp(s, t[0]!, t[2]) && !looksUp(s, t[0]!)).map((t) => t[0]!))
  expect(late).toContain('GOOGLECALENDAR_EVENTS_LIST_ALL_CALENDARS'); expect(late.length).toBe(18)
  for (const t of ['EVENTS_WATCH', 'SYNC_EVENTS', 'CALENDARS_DELETE', 'ACL_INSERT', 'EVENTS_MOVE', 'CLEAR_CALENDAR', 'QUICK_ADD']) expect([t, looksUp('googlecalendar', `GOOGLECALENDAR_${t}`, 'Returns a list')]).toEqual([t, false])
  expect(looksUp('x', 'X_EVENTS_LIST', 'Lists events and marks them as seen')).toBe(false); expect(looksUp('x', 'X_EVENTS_LIST')).toBe(false)
  expect(odd.filter((t) => /_(DELETE|REMOVE|SEND|CREATE|UPDATE)_/.test(t))).toEqual([])
})
