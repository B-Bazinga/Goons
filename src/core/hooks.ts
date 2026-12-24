import { randomBytes } from 'node:crypto'
import type { Action } from '../shared/types'
import type { Desk } from './apps'
import { ASK, specs, step } from './workers/own'
import type { Run } from './workers/types'
import type { Answer } from './gate'
import { MEASURE, measure } from './measure'

interface Job { run: Pick<Run, 'ask' | 'desk' | 'folder' | 'tools' | 'schema'>; /** the program has no tools of its own and gets all of Goons' */ all: boolean; ask: (a: Action) => Promise<Answer>; desk?: Desk; /** the job's folder, when the bot may measure folders */ folder?: string; end: AbortController; /** steps that the gate already let through */ cleared: string[] }
const APP_TOOLS = [
  { name: 'find', description: 'Look for actions in the apps the person connected. Say in a few words what you need. Gives the exact names and what to send.', inputSchema: { type: 'object', properties: { words: { type: 'string' } }, required: ['words'] }, annotations: { readOnlyHint: true } },
  { name: 'use', description: 'Take one action in a connected app, by its exact name from find. The person may be asked first, so it can take a while.', inputSchema: { type: 'object', properties: { action: { type: 'string' }, input: { type: 'object' } }, required: ['action', 'input'] } },
]
const MEASURE_TOOL = { name: MEASURE.name, description: MEASURE.about, inputSchema: { type: 'object', properties: { path: { type: 'string', description: MEASURE.path } }, required: ['path'] }, annotations: { readOnlyHint: true } }
const ASK_TOOL = { name: ASK.name, description: ASK.about, inputSchema: { type: 'object', properties: ASK.props, required: ASK.need } }
const same = (name: unknown, input: unknown) => JSON.stringify([name, input])

/** The address Claude Code asks before every step, and where the programs reach the connected apps. Each job has its own key. */
export class Hooks {
  private jobs = new Map<string, Job>()
  private server = Bun.serve({ port: 0, hostname: '127.0.0.1', idleTimeout: 0, fetch: (r) => this.answer(r) })
  get port() { return this.server.port! }
  open(run: Job['run'], all = false) {
    const { ask, desk } = run, folder = run.tools.includes('read') ? run.folder : undefined, list = all ? specs(run) : []
    const key = randomBytes(24).toString('hex'), headers = { 'x-goons': key }, end = new AbortController()
    this.jobs.set(key, { run, all, ask, desk, folder, end, cleared: [] })
    return { settings: { hooks: { PreToolUse: [{ matcher: '*', hooks: [{ type: 'http', url: `http://127.0.0.1:${this.port}/step`, headers, timeout: 604800, onFailure: 'block' }] }] } }, names: new Set(list.map((s) => s.name)), apps: desk || folder || !run.schema ? { url: `http://127.0.0.1:${this.port}/apps`, headers } : undefined, close: () => { end.abort(); this.jobs.delete(key) } }
  }
  private async answer(r: Request): Promise<Response> {
    const job = this.jobs.get(r.headers.get('x-goons') || '')
    if (!job) return new Response('no', { status: 403 })
    if (new URL(r.url).pathname === '/apps') return this.apps(r, job)
    if (r.method !== 'POST') return new Response('no', { status: 403 })
    let a: Answer
    try {
      const b = (await r.json()) as { tool_name: string; tool_input: Record<string, any>; cwd: string }
      if (b.tool_name === `mcp__goons__${ASK.name}`) a = { allow: true, reason: 'ok' } // the question itself goes to the person
      else if (b.tool_name === `mcp__goons__${MEASURE.name}` && job.folder) {
        a = await job.ask({ kind: 'measure', path: String(b.tool_input?.path || '') })
        if (a.allow) job.cleared.push(same(MEASURE.name, b.tool_input))
      } else if (/^mcp__goons__/.test(b.tool_name) && job.desk) {
        const act = b.tool_name.endsWith('__use') ? job.desk.act(String(b.tool_input?.action), b.tool_input?.input) : undefined
        a = act && typeof act !== 'string' ? await job.ask(act) : { allow: true, reason: 'ok' }
        if (act && typeof act !== 'string' && a.allow) job.cleared.push(same(b.tool_input.action, b.tool_input.input))
      } else {
        const action = fromClaude(b.tool_name, b.tool_input || {}, b.cwd)
        a = action === 'fine' ? { allow: true, reason: 'ok' } : await job.ask(action)
      }
    } catch (e) { a = { allow: false, reason: `Goons could not decide, so it did not let this happen. ${e instanceof Error ? e.message : ''}` } }
    return Response.json({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: a.allow ? 'allow' : 'deny', permissionDecisionReason: a.reason } })
  }
  /** a small MCP server: measuring folders, and two tools that lead to every connected app */
  private async apps(r: Request, job: Job): Promise<Response> {
    if (r.method !== 'POST') return new Response(null, { status: 405 })
    const m = (await r.json().catch(() => null)) as { id?: number | string; method?: string; params?: any } | null
    if (!m || m.id === undefined) return new Response(null, { status: 202 })
    const ok = (result: unknown) => Response.json({ jsonrpc: '2.0', id: m.id, result }), say = (text: string, isError = false) => ok({ content: [{ type: 'text', text }], isError })
    if (m.method === 'initialize') return ok({ protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'goons', version: '0.1.0' } })
    if (m.method === 'ping') return ok({})
    if (job.all && m.method === 'tools/list') return ok({ tools: specs(job.run).map((s) => ({ name: s.name, description: s.about, inputSchema: { type: 'object', properties: s.props, required: s.need } })) })
    if (job.all && m.method === 'tools/call') { const r = await step({ id: String(m.id), name: String(m.params?.name), input: m.params?.arguments ?? {} }, job.run as Run, job.end.signal); return say(r.text, r.bad) }
    if (m.method === 'tools/list') return ok({ tools: [...(job.run.schema ? [] : [ASK_TOOL]), ...(job.folder ? [MEASURE_TOOL] : []), ...(job.desk ? APP_TOOLS : [])] })
    if (m.method === 'tools/call' && m.params?.name === MEASURE.name && job.folder) try {
      const i = m.params.arguments, at = job.cleared.indexOf(same(MEASURE.name, i))
      if (at >= 0) job.cleared.splice(at, 1)
      else { const a = await job.ask({ kind: 'measure', path: String(i?.path || '') }); if (!a.allow) return say(a.reason, true) }
      return say(await measure(String(i?.path || ''), job.folder, job.end.signal))
    } catch (e) { return say(e instanceof Error ? e.message : 'It did not work.', true) }
    if (m.method === 'tools/call' && m.params?.name === ASK.name && !job.run.schema) { const i = m.params.arguments || {}, a = await job.ask({ kind: 'question', text: String(i.question || ''), detail: i.detail ? String(i.detail) : undefined }); return say(a.reason) }
    if (m.method !== 'tools/call' || !job.desk) return Response.json({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'not here' } })
    const { name, arguments: i } = m.params || {}
    if (name === 'find') return say(await job.desk.find(String(i?.words || '')).catch((e) => `The apps did not answer: ${e instanceof Error ? e.message : e}`))
    if (name !== 'use') return say('There is no such tool.', true)
    try {
      const at = job.cleared.indexOf(same(i?.action, i?.input))
      if (at >= 0) job.cleared.splice(at, 1)
      else {
        const act = job.desk.act(String(i?.action), i?.input)
        if (typeof act === 'string') return say(act, true)
        const a = await job.ask(act)
        if (!a.allow) return say(a.reason, true)
      }
      return say(await job.desk.use(String(i?.action), i?.input))
    } catch (e) { return say(e instanceof Error ? e.message : 'It did not work.', true) }
  }
  stop() { this.server.stop(true) }
}
export function fromClaude(name: string, i: Record<string, any>, cwd: string): Action | 'fine' {
  switch (name) {
    case 'StructuredOutput': case 'TodoWrite': return 'fine'
    case 'Read': return { kind: 'read', path: String(i.file_path || '') }
    case 'Glob': case 'Grep': return { kind: 'read', search: true, path: String(i.path || cwd), pattern: name === 'Glob' ? String(i.pattern || '') : i.glob ? String(i.glob) : undefined }
    case 'Write': return { kind: 'write', path: String(i.file_path || ''), text: String(i.content ?? '') }
    case 'Edit': return { kind: 'write', path: String(i.file_path || ''), text: `- ${i.old_string ?? ''}\n+ ${i.new_string ?? ''}` }
    case 'Bash': case 'PowerShell': return i.run_in_background ? { kind: 'other', name: 'a command in the background' } : { kind: 'run', shell: name === 'Bash' ? 'bash' : 'powershell', command: String(i.command || ''), cwd, about: i.description }
    case 'WebSearch': return { kind: 'web', query: String(i.query || '') }
    case 'WebFetch': return { kind: 'web', url: String(i.url || '') }
    default: return { kind: 'other', name }
  }
}
