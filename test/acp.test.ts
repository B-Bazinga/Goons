import { afterAll, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { usedUp } from '../src/core/find'
import { Hooks } from '../src/core/hooks'
import { acp, notes, ours, trouble } from '../src/core/workers/acp'
import type { Run } from '../src/core/workers/types'
import type { Plan } from '../src/shared/types'

const dir = mkdtempSync(join(tmpdir(), 'goons-acp-')), hooks = new Hooks()
afterAll(() => { hooks.stop(); try { rmSync(dir, { recursive: true, force: true }) } catch { /* the program may still let go of it */ } })
/** a pretend OpenCode: "bun acp" runs this script, and MODE says how it behaves */
const fake = `
const out = (o) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\\n')
let mcp, n = 0, wait
const say = (text) => out({ method: 'session/update', params: { sessionId: 's1', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } } })
const tool = (u) => out({ method: 'session/update', params: { sessionId: 's1', update: u } })
const rpc = async (method, params) => (await (await fetch(mcp.url, { method: 'POST', headers: Object.fromEntries(mcp.headers.map((h) => [h.name, h.value])), body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json()).result
async function prompt(id, text) {
  n++
  if (text.includes('LIMIT') || (text.includes('the word ok') && process.env.TEST_USED_UP)) return out({ id, error: { code: -32603, message: 'Internal error: Free usage limit reached', data: { status: 429, errorName: 'provider.free-limit', retryAfterMs: 60000 } } })
  if (text.includes('the word ok')) { say('ok'); return out({ id, result: { stopReason: 'end_turn' } }) }
  if (text.includes('OWN')) { tool({ sessionUpdate: 'tool_call', toolCallId: 'b', title: 'bash', kind: 'execute', status: 'pending' }); tool({ sessionUpdate: 'tool_call_update', toolCallId: 'b', status: 'completed' }); return }
  if (text.includes('JSON')) { say(text.includes('Answer with') ? '{"a":"yes"}' : 'Sure! here you go'); return out({ id, result: { stopReason: 'end_turn' } }) }
  if (text.includes('and more')) { say('Second answer.'); return out({ id, result: { stopReason: 'end_turn' } }) }
  const list = (await rpc('tools/list')).tools.map((t) => t.name)
  say('I look first.')
  out({ id: 900, method: 'session/request_permission', params: { sessionId: 's1', toolCall: { toolCallId: 't', title: 'goons_read_file' }, options: [{ optionId: 'y', kind: 'allow_once' }, { optionId: 'n', kind: 'reject_once' }] } })
  const a = await new Promise((r) => { wait = r })
  out({ id: 901, method: 'session/request_permission', params: { sessionId: 's1', toolCall: { toolCallId: 'u', title: 'webfetch' }, options: [{ optionId: 'y', kind: 'allow_once' }, { optionId: 'n', kind: 'reject_once' }] } })
  const b = await new Promise((r) => { wait = r })
  tool({ sessionUpdate: 'tool_call', toolCallId: 't', title: 'goons_read_file', kind: 'read', status: 'pending' })
  const r = await rpc('tools/call', { name: 'read_file', arguments: { path: 'note.txt' } })
  tool({ sessionUpdate: 'tool_call_update', toolCallId: 't', title: '', status: 'completed' })
  say(JSON.stringify([list.includes('read_file'), list.includes('run_command'), a.outcome.optionId, b.outcome.optionId, r.content[0].text]))
  out({ id, result: { stopReason: 'end_turn', usage: { inputTokens: 10, outputTokens: 4, cachedReadTokens: 5 } } })
}
let buf = ''
process.stdin.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); go(m) } })
function go(m) {
  if (m.id >= 900) return wait(m.result)
  if (m.method === 'initialize') return out({ id: m.id, result: { protocolVersion: 1, agentCapabilities: { mcpCapabilities: { http: true }, sessionCapabilities: { resume: {}, delete: {} } } } })
  if (m.method === 'session/new' || m.method === 'session/resume') { mcp = m.params.mcpServers[0]; return out({ id: m.id, result: { sessionId: 's1', configOptions: [{ id: 'model', category: 'model', currentValue: 'a/x', options: [{ value: 'a/x', name: 'x' }, { value: 'a/y', name: 'y' }] }] } }) }
  if (m.method === 'session/prompt') return prompt(m.id, m.params.prompt[0].text)
  out({ id: m.id, result: {} })
}
`
mkdirSync(join(dir, 'job')); writeFileSync(join(dir, 'job', 'fake.js'), fake); writeFileSync(join(dir, 'job', 'package.json'), JSON.stringify({ scripts: { acp: `"${process.execPath.replaceAll('\\', '/')}" fake.js` } })); writeFileSync(join(dir, 'job', 'note.txt'), 'the word is plum')
function start(brief: string, o: Partial<Run> = {}) {
  const seen: any[] = [], steps: any[] = []
  const w = acp(hooks, 'opencode')({ program: process.execPath } as Plan, { model: 'a/y', system: 'S', brief, folder: join(dir, 'job'), tools: ['read'], ask: async (a) => { steps.push(a); return { allow: true, reason: 'ok' } }, on: (e) => seen.push(e), ...o })
  const until = async (t: string, n = 1) => { for (let i = 0; i < 800; i++) { const l = seen.filter((e) => e.t === t); if (l.length >= n) return l[n - 1]; await Bun.sleep(10) } throw new Error(`no ${t}: ${JSON.stringify(seen)}`) }
  return { w, seen, steps, until }
}

test('it works only with the tools Goons hands out, each through the gate, and goes on when told more', async () => {
  const s = start('look at the note'), r = await s.until('result')
  expect(JSON.parse(r.text)).toEqual([true, true, 'y', 'n', expect.stringContaining('the word is plum')])
  expect(s.steps).toMatchObject([{ kind: 'read' }]); expect(s.seen.filter((e) => e.t === 'say')[0]!.text).toBe('I look first.')
  expect(s.seen.find((e) => e.t === 'spent')).toMatchObject({ input: 15, output: 4, cached: 5 }); expect(s.seen[0]).toEqual({ t: 'session', id: 's1' })
  s.w.tell('and more'); expect((await s.until('result', 2)).text).toBe('Second answer.'); s.w.stop()
}, 20000)
test('a tool that Goons did not hand out ends the job', async () => { const s = start('OWN'); expect((await s.until('error')).text).toContain('cannot watch') }, 20000)
test('a used-up allowance is a limit with a time, not a crash', async () => { const s = start('LIMIT'), e = await s.until('limit'); expect(e.until).toBeGreaterThan(Date.now() + 50000) }, 20000)
test('one word tells whether OpenCode still has something left', async () => {
  const at = join(dir, 'job')
  expect(await usedUp(process.execPath, 'a/y', at)).toBe(0)
  process.env.TEST_USED_UP = '1'
  try { expect(await usedUp(process.execPath, 'a/y', at)).toBeGreaterThan(Date.now() + 50000) } finally { delete process.env.TEST_USED_UP }
  expect(await usedUp(process.execPath, 'a/y', dir)).toBeUndefined()
}, 20000)
test('an answer in the wrong form is asked for once more', async () => {
  const s = start('question', { schema: { type: 'object', required: ['a'], properties: { a: { type: 'string' } } }, tools: [] })
  expect((await s.until('result')).data).toEqual({ a: 'yes' })
}, 20000)
test('only the exact names of Goons’ own tools pass', () => {
  const names = new Set(['read_file', 'write_file']), agy = (ServerName: string, ToolName: string, name = 'call_mcp_tool') => ({ name, title: `MCP Tool ${ToolName}`, kind: 'execute', rawInput: { Arguments: {}, ServerName, ToolName } })
  for (const c of [{ title: 'goons_read_file' }, { title: 'mcp__goons__write_file' }, agy('goons', 'read_file')]) expect(ours(c, names)).toBe(true)
  for (const c of [{ title: 'run: echo goons read_file' }, { title: 'goons_delete_all' }, { title: 'read_file' }, {}, agy('other', 'read_file'), agy('goons', 'delete_all'), agy('goons', 'read_file', 'run_command'), { name: 'run_command', title: 'goons_read_file' }]) expect(ours(c, names)).toBe(false)
})
test('Antigravity may look up what Goons’ tools want to know, and nothing else', () => {
  const at = join(homedir(), '.gemini', 'antigravity-cli', 'mcp', 'goons'), c = (Path: unknown, o = {}) => ({ name: 'read_file', kind: 'read', rawInput: { Path }, ...o })
  expect(notes(c(join(at, 'read_file.json')))).toBe(true)
  for (const x of [c(`${at}/../../oauth_creds.json`), c(join(homedir(), '.gemini', 'oauth_creds.json')), c(join(at, '..', 'other', 'a.json')), c(join(at, 'deep', 'a.json')), c(undefined), c(join(at, 'read_file.json'), { name: 'write_file' }), c(join(at, 'read_file.json'), { kind: 'edit' })]) expect(notes(x)).toBe(false)
})
test('troubles are told apart', () => {
  expect(trouble({ code: -32000, message: 'Authentication required' })).toMatchObject({ t: 'error', signIn: true })
  expect(trouble({ message: 'model not found' })).toEqual({ t: 'error', text: 'model not found', signIn: false }); expect(trouble({ message: 'RESOURCE_EXHAUSTED' }).t).toBe('limit')
})
