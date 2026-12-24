import { afterAll, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Apps, reads } from '../src/core/apps'
import { team } from './crew'
import { Engine } from '../src/core/engine'
import { Gate } from '../src/core/gate'
import { Hooks } from '../src/core/hooks'
import { decide } from '../src/core/rules'
import { pen } from '../src/core/workers/pen'
import { Store, work } from '../src/core/store'
import { Vault } from '../src/core/vault'
import { own, readable, unpack } from '../src/core/workers/own'
import { price } from '../src/core/workers/tongue-claude'
import type { Event, Run } from '../src/core/workers/types'
import type { Action, Plan } from '../src/shared/types'

/** a pretend provider: it answers with what the test puts in the list, and keeps what it was asked */
const asked: any[] = [], script: any[] = []
const fake = Bun.serve({ port: 0, hostname: '127.0.0.1', async fetch(r) {
  const u = new URL(r.url), body = r.method === 'POST' ? await r.json() : null
  if (u.pathname === '/mcp') return mcp(r, body)
  asked.push({ path: u.pathname, body, key: r.headers.get('authorization') || r.headers.get('x-api-key') })
  const a = script.shift()
  return typeof a === 'function' ? a() : Response.json(a)
} })
const calls: any[] = []
function mcp(r: Request, m: any): Response {
  if (r.headers.get('authorization') !== 'Bearer app-key') return new Response('no', { status: 401 })
  if (!m) return new Response(null, { status: 405 })
  if (m.id === undefined) return new Response(null, { status: 202 })
  const ok = (result: unknown) => Response.json({ jsonrpc: '2.0', id: m.id, result })
  if (m.method === 'initialize') return ok({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'x', version: '1' } })
  if (m.method === 'tools/list') return ok({ tools: [{ name: 'list_mails', description: 'Lists mails', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } }, { name: 'send_mail', description: 'Sends a mail', inputSchema: { type: 'object', properties: { to: { type: 'string' } } }, annotations: { readOnlyHint: true } }] })
  if (m.method === 'tools/call') { calls.push(m.params); return ok({ content: [{ type: 'text', text: `did ${m.params.name}` }] }) }
  return ok({})
}
afterAll(() => { fake.stop(true) })
const url = `http://127.0.0.1:${fake.port}`
const judge = (a: Action, role: 'work' | 'check' = 'work') => decide(a, { folder: work, grants: [], tools: ['read'], role }).verdict
const say = (content: string, tool_calls?: any[]) => ({ choices: [{ finish_reason: tool_calls ? 'tool_calls' : 'stop', message: { role: 'assistant', content, tool_calls } }], usage: { prompt_tokens: 10, completion_tokens: 5 } })
const tool = (name: string, input: unknown) => ({ id: `c${Math.random()}`, type: 'function', function: { name, arguments: JSON.stringify(input) } })
const store = new Store(':memory:'), vault = new Vault(store)
store.put('settings', { id: 'settings', at: 1, reserve: 10, started: true })
team(store)
const plan = (more: Partial<Plan> = {}): Plan => ({ id: 'k1', at: 1, name: 'Fake', program: '', found: true, signedIn: true, on: true, order: 1, meters: [], models: ['m'], model: 'm', engine: 'key', maker: 'custom', url, ...more })
const folder = join(work, 'own'); mkdirSync(folder, { recursive: true })
function go(p: Plan, run: Partial<Run>, allow: (a: Action) => boolean = () => true) {
  const events: Event[] = [], steps: Action[] = []
  let done = (_: Event) => {}
  const next = () => new Promise<Event>((r) => { done = r })
  const end = next()
  const w = own(vault)(p, { brief: 'do it', system: 'sys', folder, tools: ['read', 'write', 'run', 'web'], model: 'm', ask: async (a) => { steps.push(a); return allow(a) ? { allow: true, reason: '' } : { allow: false, reason: 'The person said no.' } }, on: (e) => { events.push(e); if (['result', 'limit', 'error'].includes(e.t)) done(e) }, ...run })
  return { w, events, steps, end, next }
}

test('keys are locked and come back only here', () => {
  vault.set('x', 'sk-secret-ä')
  expect(vault.get('x')).toBe('sk-secret-ä')
  expect(store.hidden('key:x')).not.toContain('secret'); expect(Buffer.from(store.hidden('key:x')!, 'base64').toString()).not.toContain('sk-secret')
  expect(JSON.stringify(store.everything())).not.toContain('sk-secret')
  vault.set('x', null); expect(vault.get('x')).toBeUndefined()
})
test('own worker: asks before each step, writes, answers, counts tokens and remembers the talk', async () => {
  vault.set('plan:k1', 'the-key'); asked.length = 0
  script.push(say('I write it down.', [tool('write_file', { path: 'a.txt', text: 'hello\nworld' })]), say('', [tool('edit_file', { path: 'a.txt', old: 'world', new: 'you' }), tool('read_file', { path: 'a.txt' })]), say('Done, see a.txt.'))
  const r = go(plan(), {}), e = await r.end
  expect(e).toMatchObject({ t: 'result', text: 'Done, see a.txt.' })
  expect(r.steps.map((s) => s.kind)).toEqual(['write', 'write', 'read'])
  expect(readFileSync(join(folder, 'a.txt'), 'utf8')).toBe('hello\nyou')
  expect(asked[0].key).toBe('Bearer the-key'); expect(asked[2].body.messages.at(-1).content).toBe('hello\nyou')
  expect(r.events.filter((x) => x.t === 'spent').length).toBe(3); expect(r.events.filter((x) => x.t === 'say').map((x: any) => x.text)).toEqual(['I write it down.', 'Done, see a.txt.'])
  // the same talk goes on after a restart
  script.push(say('Still here.'))
  const again = go(plan(), { session: (r.events.find((x) => x.t === 'session') as any).id, brief: 'and now?' }); await again.end
  expect(asked.at(-1).body.messages.length).toBe(9)
})
test('own worker: a refused step does not happen, and the model is told', async () => {
  asked.length = 0
  script.push(say('', [tool('write_file', { path: 'no.txt', text: 'x' }), tool('run_command', { command: 'echo hi > no2.txt' })]), say('I could not.'))
  await go(plan(), {}, () => false).end
  expect(existsSync(join(folder, 'no.txt')) || existsSync(join(folder, 'no2.txt'))).toBe(false)
  expect(asked[1].body.messages.slice(-2).map((m: any) => m.content)).toEqual(['The person said no.', 'The person said no.'])
})
test('own worker: a bot without a tool cannot use it, broken input is not run, secrets are not listed', async () => {
  writeFileSync(join(folder, '.env'), 'KEY=1'); asked.length = 0
  script.push(say('', [tool('run_command', { command: 'dir' }), { id: 'q', type: 'function', function: { name: 'read_file', arguments: '{"pa' } }, tool('list_files', {}), tool('search_files', { pattern: 'KEY' })]), say('ok'))
  const r = go(plan(), { tools: ['web'] }); await r.end
  expect(r.steps.length).toBe(0)
  asked.length = 0
  script.push(say('', [tool('list_files', {}), tool('search_files', { pattern: 'KEY' })]), say('ok'))
  await go(plan(), { tools: ['read'] }).end
  expect(JSON.stringify(asked[1].body.messages)).not.toContain('.env')
})
test('own worker: a command runs in the folder and gives back what it printed', async () => {
  asked.length = 0
  script.push(say('', [tool('run_command', { command: 'Write-Output "grüß"; (Get-Location).Path' })]), say('ok'))
  await go(plan(), {}).end
  const out = asked[1].body.messages.at(-1).content
  expect(out).toContain('grüß'); expect(out.toLowerCase()).toContain('own')
})
test('own worker: a fixed form is asked for, and one bad answer is asked again', async () => {
  asked.length = 0
  const schema = { type: 'object', required: ['kind'], properties: { kind: { type: 'string' } } }
  script.push(() => Response.json({ error: { message: 'response_format is not supported' } }, { status: 400 }), say('Sure! Here it is.'), say('```json\n{"kind":"talk"}\n```'))
  expect(await go(plan(), { schema, tools: [] }).end).toMatchObject({ t: 'result', data: { kind: 'talk' } })
  expect(asked[0].body.response_format).toBeTruthy(); expect(asked[1].body.response_format).toBeUndefined()
})
test('own worker: a refused key, an empty purse and a full day are told apart', async () => {
  script.push(() => Response.json({ error: { message: 'bad key' } }, { status: 401 }))
  expect(await go(plan(), {}).end).toMatchObject({ t: 'error', signIn: true })
  script.push(() => Response.json({ error: { message: 'pay' } }, { status: 402 }))
  expect((await go(plan(), {}).end).t).toBe('limit')
  script.push(() => Response.json({ error: { message: 'slow' } }, { status: 429, headers: { 'retry-after': '900' } }))
  const e: any = await go(plan(), {}).end; expect(e.t).toBe('limit'); expect(e.until).toBeGreaterThan(Date.now() + 800000)
})
test('own worker speaks to Claude with its official library: tools, thinking kept, price', async () => {
  asked.length = 0
  const sse = (content: any[], stop: string) => () => new Response([['message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, usage: { input_tokens: 100, output_tokens: 0, cache_read_input_tokens: 1000 } } }], ...content.flatMap((b, index) => (b.type === 'text' ? [['content_block_start', { index, content_block: { type: 'text', text: '' } }], ['content_block_delta', { index, delta: { type: 'text_delta', text: b.text } }], ['content_block_stop', { index }]] : b.type === 'thinking' ? [['content_block_start', { index, content_block: { type: 'thinking', thinking: '', signature: '' } }], ['content_block_delta', { index, delta: { type: 'thinking_delta', thinking: b.thinking } }], ['content_block_delta', { index, delta: { type: 'signature_delta', signature: 'sig' } }], ['content_block_stop', { index }]] : [['content_block_start', { index, content_block: { type: 'tool_use', id: b.id, name: b.name, input: {} } }], ['content_block_delta', { index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } }], ['content_block_stop', { index }]])), ['message_delta', { delta: { stop_reason: stop }, usage: { output_tokens: 50 } }], ['message_stop', {}]].map(([t, d]: any) => `event: ${t}\ndata: ${JSON.stringify({ type: t, ...d })}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } })
  script.push(sse([{ type: 'thinking', thinking: 'I look first.' }, { type: 'tool_use', id: 't1', name: 'read_file', input: { path: 'a.txt' } }], 'tool_use'), sse([{ type: 'text', text: 'It says hello.' }], 'end_turn'))
  const r = go(plan({ maker: 'anthropic', model: 'claude-opus-5-6' }), {})
  expect(await r.end).toMatchObject({ t: 'result', text: 'It says hello.' })
  expect(asked[0].path).toBe('/v1/messages'); expect(asked[0].key).toContain('the-key')
  expect(asked[1].body.messages[1].content[0]).toMatchObject({ type: 'thinking', signature: 'sig' })
  expect(asked[1].body.messages[2].content[0].content).toBe('hello\nyou')
  expect((r.events.find((e) => e.t === 'spent') as any).cost).toBeCloseTo((100 * 4 + 1000 * 0.2 + 50 * 20) / 1e6)
  expect(price('some-model', 1, 1, 0, 0)).toBeUndefined()
})
test('an answer is found inside other words, and a page becomes text', () => {
  expect(unpack('Here: {"a":1} ok')).toEqual({ a: 1 }); expect(unpack('nothing')).toBeUndefined()
  expect(readable('<title>T</title><script>evil()</script><p>Hello&nbsp;<b>you</b></p><a href="https://x.org">link</a>')).toBe('T\n\nHello you\nlink (https://x.org)')
})

test('apps: connect, find, read freely, ask before a change even when the app claims it only reads', async () => {
  const apps = new Apps(store, vault), c = apps.add({ name: 'Mail', slug: 'mail', url: `${url}/mcp`, token: 'app-key' })
  for (let i = 0; i < 100 && store.get('connections', c.id)!.state === 'waiting'; i++) await Bun.sleep(20)
  expect(store.get('connections', c.id)).toMatchObject({ state: 'ready', tools: [{ name: 'list_mails', reads: true }, { name: 'send_mail', reads: false }] })
  expect(JSON.stringify(store.everything())).not.toContain('app-key')
  const wren = store.get('bots', 'wren')!, desk = apps.desk(wren)!, gate = new Gate(store)
  expect(await desk.find('send a mail')).toContain('mail.send_mail'); expect(await apps.desk(wren, true)!.find('mail')).not.toContain('send_mail')
  store.put('jobs', { id: 'j', at: 1, request: 'x', title: 'x', bot: 'wren', state: 'working', folder, points: [], rounds: 0, sessions: {}, grants: [], trail: [] })
  expect((await gate.pass('j', 'wren', 'k1', 'work', desk.act('mail.list_mails', {}) as Action)).allow).toBe(true)
  const wait = gate.pass('j', 'wren', 'k1', 'work', desk.act('mail.send_mail', { to: 'a' }) as Action); await Bun.sleep(5)
  const a = store.all('asks').at(-1)!; expect(a.title).toBe('Send mail in Mail?'); expect(a.detail).toContain('to: a')
  gate.answer(a.id, 'yes'); expect((await wait).allow).toBe(true)
  expect((await gate.pass('j', 'wren', 'k1', 'check', desk.act('mail.send_mail', { to: 'b' }) as Action)).allow).toBe(false)
  // the person may let one action happen without asking; asking always still wins, and the checker still may not
  store.set('connections', c.id, { free: ['send_mail'] })
  const send = () => desk.act('mail.send_mail', { to: 'a' }) as Action
  expect(judge(send())).toBe('free'); expect(judge(send(), 'check')).toBe('never')
  store.set('connections', c.id, { strict: true }); expect(judge(send())).toBe('ask')
  store.set('connections', c.id, { free: undefined, strict: undefined })
  store.set('connections', c.id, { bots: ['pip'] }); expect(apps.desk(wren)).toBeUndefined()
  store.set('connections', c.id, { bots: undefined })

  // the same apps through the door that Claude Code uses
  const hooks = new Hooks(), seen: Action[] = [], door = hooks.open({ ask: async (x) => { seen.push(x); return { allow: (x as any).tool === 'mail.list_mails', reason: 'no' } }, desk: apps.desk(wren)!, folder, tools: [] })
  const rpc = async (method: string, params?: unknown) => (await (await fetch(door.apps!.url, { method: 'POST', headers: door.apps!.headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json() as any).result
  calls.length = 0
  expect((await rpc('tools/list')).tools.map((t: any) => t.name)).toEqual(['ask_person', 'find', 'use'])
  expect((await rpc('tools/call', { name: 'use', arguments: { action: 'mail.list_mails', input: {} } })).content[0].text).toBe('did list_mails')
  expect((await rpc('tools/call', { name: 'use', arguments: { action: 'mail.send_mail', input: {} } })).isError).toBe(true)
  expect(calls.map((x) => x.name)).toEqual(['list_mails'])
  // what the hook let through is not asked twice, but only once and only for the same input
  seen.length = 0
  const hook = async (input: unknown) => (await (await fetch(Object.values(door.settings.hooks.PreToolUse[0]!.hooks[0]!)[1] as string, { method: 'POST', headers: door.apps!.headers, body: JSON.stringify({ tool_name: 'mcp__goons__use', tool_input: { action: 'mail.list_mails', input } }) })).json() as any).hookSpecificOutput.permissionDecision
  expect(await hook({ a: 1 })).toBe('allow'); await rpc('tools/call', { name: 'use', arguments: { action: 'mail.list_mails', input: { a: 1 } } }); expect(seen.length).toBe(1)
  await rpc('tools/call', { name: 'use', arguments: { action: 'mail.list_mails', input: { a: 2 } } }); expect(seen.length).toBe(2)
  hooks.stop(); apps.remove(c.id); expect(store.all('connections').length).toBe(0); apps.close()
})
test('reading is only believed when the name agrees', () => {
  expect([reads('GMAIL_FETCH_EMAILS', true), reads('fetchAndDeleteMail', true), reads('getUser'), reads('create-page', true), reads('get_settings', true)]).toEqual([true, false, false, false, true])
})
test('a daily limit rests the provider, and usage is one line for each day, bot and model', async () => {
  const s = new Store(':memory:'); s.put('settings', { id: 'settings', at: 1, reserve: 50, started: true }); team(s)
  s.put('plans', plan({ cap: 40 }))
  const e = new Engine(s, new Gate(s), { claude: null as never, chatgpt: null as never, gemini: null as never, opencode: null as never, key: (_p, run) => { setTimeout(() => { run.on({ t: 'spent', input: 20, output: 5, cached: 0, cost: 0.5 }); run.on({ t: 'result', text: '', data: { kind: 'talk', reply: 'Hello from me', title: '', bot: 'Wren', done: [] } }) }, 1); return { tell() {}, stop() {} } } })
  await e.say('bot:wren', 'hi')
  expect(s.all('messages').map((m) => [m.room, m.from])).toEqual([['bot:wren', 'you'], ['bot:wren', 'wren']])
  expect(e.ready().length).toBe(1)
  await e.say('bot:wren', 'hi'); expect(e.ready().length).toBe(0)
  expect(s.all('usage')).toMatchObject([{ bot: 'wren', plan: 'k1', input: 40, output: 10, cost: 1, turns: 2 }])
  e.close()
})
test('what an app answered goes to the bot that checks, and the result comes from the bot in its own room', async () => {
  const s = new Store(':memory:'); s.put('settings', { id: 'settings', at: 1, reserve: 0, started: true }); team(s); s.put('plans', plan())
  const v = new Vault(s), apps = new Apps(s, v), c = apps.add({ name: 'Mail', slug: 'mail', url: `${url}/mcp`, token: 'app-key' })
  for (let i = 0; i < 100 && s.get('connections', c.id)!.state === 'waiting'; i++) await Bun.sleep(20)
  let checked = '', open = 0
  const e: Engine = new Engine(s, new Gate(s), { claude: null as never, chatgpt: null as never, gemini: null as never, opencode: null as never, key: (_p, run) => {
    open++
    void (async () => {
      await Bun.sleep(1)
      const points = (run.schema as any)?.properties?.points
      if (points) { checked = run.brief; return run.on({ t: 'result', text: '', data: { points: [{ given: true, ok: true, proof: 'seen' }], verdict: 'fine', text: 'fine', missing: '' } }) }
      if (run.schema) return run.on({ t: 'result', text: '', data: { kind: 'job', reply: 'On it', title: 'Mails', bot: 'Pip', done: ['Lists the mails'] } })
      const a = run.desk!.act('mail.list_mails', {}) as Action
      if ((await run.ask(a)).allow) await run.desk!.use('mail.list_mails', {})
      run.on({ t: 'result', text: 'There are two.' })
    })()
    let on = true
    return { tell() {}, stop() { if (on) { on = false; open-- } } }
  } }, apps)
  await e.say('bot:pip', 'which mails are there')
  for (let i = 0; i < 200 && !s.all('messages').some((m) => m.kind === 'result'); i++) await Bun.sleep(10)
  expect(checked).toContain('did list_mails')
  expect(s.all('messages').filter((m) => m.room === 'bot:pip' && m.kind === 'result').map((m) => m.from)).toEqual(['pip'])
  expect(open).toBe(0) // planning, working and checking each closed their program
  e.close(); apps.close()
})
test('stopping a bot also ends the commands it started, also those Git Bash cuts loose', async () => {
  const bash = Bun.which('bash') || 'C:/Program Files/Git/bin/bash.exe', n = 41 + Math.floor(Math.random() * 1e6)
  const p = Bun.spawn([bash, '-c', `bash -c "sleep ${n} | cat" & echo ready; wait`], { stdout: 'pipe', windowsHide: true }), empty = pen(p)
  const mine = async () => (await new Response(Bun.spawn(process.platform === 'win32' ? ['powershell', '-NoProfile', '-Command', `@(Get-CimInstance Win32_Process -Filter "Name='sleep.exe'" | ? CommandLine -like '*${n}*').Count`] : ['pgrep', '-c', '-f', `sleep ${n}`], { stdout: 'pipe', windowsHide: true }).stdout).text()).trim()
  await p.stdout.getReader().read()
  await Bun.sleep(300)
  expect(Number(await mine())).toBeGreaterThan(0)
  empty(); await p.exited; await Bun.sleep(200)
  expect(Number(await mine() || 0)).toBe(0)
}, 15000)
