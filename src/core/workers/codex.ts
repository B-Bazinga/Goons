import { MEASURE, measure } from '../measure'
import type { Action, Meter } from '../../shared/types'
import { shellWords } from '../commands'
import { ASK } from './own'
import { pen } from './pen'
import { cleanEnv, lines, type Run, type Start } from './types'

const span = (min?: number | null) => (!min ? 'Now' : min >= 40000 ? 'Month' : min >= 10000 ? 'Week' : min >= 1440 ? 'Day' : `${Math.round(min / 60)} hours`)
export function meters(r: any): Meter[] {
  return [r?.primary, r?.secondary].filter(Boolean).map((w: any) => ({ name: span(w.windowDurationMins), used: Math.min(1, w.usedPercent / 100), resets: w.resetsAt ? w.resetsAt * 1000 : undefined }))
}
/** the command inside `powershell -Command '…'` */
export function unwrap(command: string): { command: string; shell: 'bash' | 'powershell' } {
  const w = shellWords(command), i = w.findIndex((x) => /^(-command|-c|-lc|\/c)$/i.test(x)), exe = (w[0] || '').toLowerCase().split(/[\\/]/).pop()!.replace(/\.exe$/, '')
  const flags = w.slice(1, i).every((x) => /^-(noprofile|nologo|noninteractive|l)$/i.test(x))
  if (i < 1 || !flags || !['powershell', 'pwsh', 'bash', 'zsh', 'sh'].includes(exe)) return { command, shell: process.platform === 'win32' ? 'powershell' : 'bash' }
  return { command: w.slice(i + 1).join(' '), shell: /^(powershell|pwsh)$/.test(exe) ? 'powershell' : 'bash' }
}

/** A line to Codex's own server program: asks and answers as JSON. */
export function connect(program: string, cwd: string, onNote: (m: any) => void, onAsk: (m: any) => Promise<unknown>, onEnd: (err: string) => void) {
  // the person's own add-ons stay out: their tools would not pass the gate
  const p = Bun.spawn([program, 'app-server', '-c', 'mcp_servers={}', '-c', 'project_doc_max_bytes=0', '--disable', 'plugins', '--disable', 'apps', '--disable', 'hooks', '--disable', 'multi_agent'], { cwd, env: cleanEnv(), stdin: 'pipe', stdout: 'pipe', stderr: 'pipe', windowsHide: true })
  const empty = pen(p)
  let n = 0, err = '', closed = false
  const wait = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>()
  const send = (o: unknown) => { if (!closed) { p.stdin.write(`${JSON.stringify(o)}\n`); p.stdin.flush() } }
  const read = lines((m) => {
    if (m.id !== undefined && !m.method) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w?.no(new Error(m.error.message || 'ChatGPT refused the request.')) : w?.ok(m.result) }
    else if (m.id !== undefined) onAsk(m).then((result) => send(result === undefined ? { id: m.id, error: { code: -32601, message: 'Goons does not allow this.' } } : { id: m.id, result }))
    else onNote(m)
  })
  ;(async () => {
    const e = (async () => { for await (const c of p.stderr) err = (err + new TextDecoder().decode(c)).slice(-600) })()
    for await (const c of p.stdout) read(c)
    await e
    const was = closed; closed = true
    for (const w of wait.values()) w.no(new Error('ChatGPT’s program closed.'))
    if (!was) onEnd(err)
  })()
  const call = (method: string, params: unknown = {}) => new Promise<any>((ok, no) => { if (closed) return no(new Error('ChatGPT’s program closed.')); wait.set(++n, { ok, no }); send({ id: n, method, params }) })
  return { call, ready: call('initialize', { clientInfo: { name: 'goons', title: 'Goons', version: '0.1.0' }, capabilities: { experimentalApi: true } }).then(() => send({ method: 'initialized' })), stop: () => { closed = true; empty() } }
}

const DESK = [
  { type: 'function', name: 'find_app_action', description: 'Look for actions in the apps the person connected. Say in a few words what you need. Gives the exact names and what to send.', inputSchema: { type: 'object', properties: { words: { type: 'string' } }, required: ['words'], additionalProperties: false } },
  { type: 'function', name: 'use_app_action', description: 'Take one action in a connected app, by its exact name from find_app_action. The person may be asked first.', inputSchema: { type: 'object', properties: { action: { type: 'string' }, input: { type: 'object' } }, required: ['action', 'input'] } },
]
const LOOK = { type: 'function', name: MEASURE.name, description: MEASURE.about, inputSchema: { type: 'object', properties: { path: { type: 'string', description: MEASURE.path } }, required: ['path'], additionalProperties: false } }
const WORDS = { type: 'function', name: ASK.name, description: ASK.about, inputSchema: { type: 'object', properties: ASK.props, required: ASK.need, additionalProperties: false } }
export const codex: Start = ({ program }, run: Run) => {
  let over = false, thread = '', turn = '', last = '', until: number | undefined
  const asked = new Set<string>(), stopped = new AbortController(), looks = run.tools.includes('read'), tools = [...(run.schema ? [] : [WORDS]), ...(looks ? [LOOK] : []), ...(run.desk ? DESK : [])]
  const files = new Map<string, { path: string; kind: { type: string; move_path?: string | null }; diff: string }[]>(), queue: string[] = []
  const end = () => { if (!over) { over = true; stopped.abort(); line.stop() } }
  const fail = (e: any) => {
    if (over) return
    const info = e?.codexErrorInfo, text = String(e?.message || 'ChatGPT stopped with an error.')
    if (['usageLimitExceeded', 'rateLimitExceeded', 'sessionBudgetExceeded'].includes(info) || /usage limit/i.test(text)) run.on({ t: 'limit', until })
    else run.on({ t: 'error', text, signIn: info === 'unauthorized' })
    end()
  }
  const all = async (list: Action[]) => { for (const a of list) if (!(await run.ask(a)).allow) return { decision: 'decline' }; return { decision: 'accept' } }
  const line = connect(program, run.folder, (m) => {
    if (over) return
    const x = m.params
    if (m.method === 'account/rateLimits/updated') note(x.rateLimits)
    else if (m.method === 'item/started') {
      if (x.item.type === 'fileChange') files.set(x.item.id, x.item.changes)
      if (['mcpToolCall', 'collabAgentToolCall', ...(tools.length ? [] : ['dynamicToolCall'])].includes(x.item.type)) fail({ message: 'ChatGPT tried to use a tool that Goons cannot watch, so the job was stopped there.' })
    } else if (m.method === 'item/completed' && ['commandExecution', 'fileChange'].includes(x.item.type) && !asked.has(x.item.id) && x.item.status !== 'declined') {
      // Codex may run a few harmless commands without asking. They still pass the rules and land in the record.
      if (x.item.type === 'fileChange') fail({ message: 'ChatGPT changed a file without asking, so the job was stopped there.' })
      else run.ask({ kind: 'run', cwd: x.item.cwd || run.folder, ...unwrap(x.item.command) }).then((a) => { if (!a.allow) fail({ message: 'ChatGPT ran a command without asking, so the job was stopped there.' }) })
    } else if (m.method === 'item/completed' && x.item.type === 'webSearch') {
      const q = x.item.query || x.item.action?.query || x.item.action?.queries?.[0], u = x.item.action?.url
      if (q || u) run.ask(u && !q ? { kind: 'web', url: String(u) } : { kind: 'web', query: String(q) }).then((a) => { if (!a.allow) fail({ message: 'This bot may not use the web.' }) })
    } else if (m.method === 'item/completed' && x.item.type === 'agentMessage' && x.item.text) { last = x.item.text; if (!run.schema) run.on({ t: 'say', text: last }) }
    else if (m.method === 'thread/tokenUsage/updated') { const u = x.tokenUsage.last; run.on({ t: 'spent', input: u.inputTokens, output: u.outputTokens, cached: u.cachedInputTokens }) }
    else if (m.method === 'turn/started') turn = x.turn.id
    else if (m.method === 'turn/completed') {
      turn = ''
      if (x.turn.error) return fail(x.turn.error)
      const next = queue.shift()
      if (next) return void begin(next)
      let data: unknown
      if (run.schema) try { data = JSON.parse(last) } catch { return fail({ message: 'ChatGPT answered in a form Goons could not read.' }) }
      run.on({ t: 'result', text: last, data })
    }
  }, async (m) => {
    const x = m.params
    if (over) return { decision: 'cancel' }
    if (x.itemId) asked.add(x.itemId)
    if (m.method === 'item/commandExecution/requestApproval') return all([x.command ? { kind: 'run', cwd: x.cwd || run.folder, ...unwrap(x.command) } : { kind: 'other', name: 'the network' }])
    if (m.method === 'item/fileChange/requestApproval') {
      const c = files.get(x.itemId)
      return c?.length ? all(c.map((f) => ({ kind: 'write', path: f.path, text: f.diff, remove: f.kind.type === 'delete', moveTo: f.kind.move_path || undefined }))) : { decision: 'decline' }
    }
    if (m.method === 'item/tool/call' && tools.length) {
      const say = (text: string, success: boolean) => ({ contentItems: [{ type: 'inputText', text }], success }), i = x.arguments || {}
      if (x.tool === MEASURE.name && looks) {
        const a = await run.ask({ kind: 'measure', path: String(i.path || '') })
        return a.allow ? measure(String(i.path || ''), run.folder, stopped.signal).then((t) => say(t, true), (e) => say(e instanceof Error ? e.message : 'It did not work.', false)) : say(a.reason, false)
      }
      if (x.tool === ASK.name && !run.schema) return say((await run.ask({ kind: 'question', text: String(i.question || ''), detail: i.detail ? String(i.detail) : undefined })).reason, true)
      if (!run.desk) return say('There is no such tool.', false)
      if (x.tool === 'find_app_action') return say(await run.desk.find(String(i.words || '')).catch((e) => `The apps did not answer: ${e instanceof Error ? e.message : e}`), true)
      if (x.tool !== 'use_app_action') return say('There is no such tool.', false)
      const act = run.desk.act(String(i.action), i.input)
      if (typeof act === 'string') return say(act, false)
      const a = await run.ask(act)
      if (!a.allow) return say(a.reason, false)
      return run.desk.use(String(i.action), i.input).then((t) => say(t, true), (e) => say(e instanceof Error ? e.message : 'It did not work.', false))
    }
    return undefined
  }, (err) => { if (!over) fail({ message: err.trim().split('\n').pop() || 'ChatGPT’s program closed unexpectedly.' }) })
  const note = (r: any) => { const list = meters(r); until = list.find((x) => x.used >= 1)?.resets || list[0]?.resets; if (list.length) run.on({ t: 'usage', meters: list }) }
  const begin = (text: string) => line.call('turn/start', { threadId: thread, input: [{ type: 'text', text, text_elements: [] }], effort: run.quick ? 'low' : 'medium', ...(run.schema ? { outputSchema: run.schema } : {}) }).catch(fail)
  ;(async () => {
    try {
      await line.ready
      line.call('account/rateLimits/read').then((r) => note(r.rateLimits), () => {})
      const o = { model: run.model, cwd: run.folder, approvalPolicy: 'untrusted', sandbox: run.tools.includes('write') ? 'workspace-write' : 'read-only', developerInstructions: run.system, config: { web_search: run.tools.includes('web') ? 'live' : 'disabled' } }
      const r = run.session ? await line.call('thread/resume', { threadId: run.session, ...o }) : await line.call('thread/start', { ...o, ...(tools.length ? { dynamicTools: tools } : {}) })
      thread = r.thread.id
      run.on({ t: 'session', id: thread })
      await begin(run.brief)
    } catch (e) { fail(e) }
  })()
  return {
    tell(text) {
      if (over) return
      if (turn) line.call('turn/steer', { threadId: thread, expectedTurnId: turn, input: [{ type: 'text', text, text_elements: [] }] }).catch(() => queue.push(text))
      else if (thread) begin(text)
      else queue.push(text)
    },
    stop: end,
  }
}
