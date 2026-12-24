import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import type { Hooks } from '../hooks'
import { newId } from '../store'
import { fits, unpack } from './own'
import { pen } from './pen'
import { cleanEnv, lines, type Run, type Start } from './types'

/** Programs that speak the open Agent Client Protocol: OpenCode, and Google's Antigravity for Gemini.
 * They get no tools of their own. Everything they do goes through the tools Goons hands them, so each step passes the gate. */
export interface Kind { name: string; args: string[]; env: (tools: string) => Record<string, string> }
export const KINDS: Record<'opencode' | 'gemini', Kind> = {
  opencode: { name: 'OpenCode', args: ['acp'], env: (tools) => ({ OPENCODE_CONFIG_CONTENT: JSON.stringify({ permission: { '*': 'deny', [`${tools}_*`]: 'allow' }, share: 'disabled', autoupdate: false }) }) },
  gemini: { name: 'Gemini', args: ['acp'], env: () => ({}) },
}
const TOOLS = 'goons'
/** Is this step one of Goons' own tools? OpenCode names it goons_read_file; Antigravity says call_mcp_tool and puts server and tool inside.
 * Only the exact forms count: a command that merely mentions Goons must not slip through. */
export const ours = (c: any, names: Set<string>): boolean => {
  if (c?.name === 'call_mcp_tool') { const a = c.rawInput ?? c.args; return a?.ServerName === TOOLS && names.has(a?.ToolName) }
  const name = [c?.name, c?.toolName, c?._meta?.toolName, c?.title].find((x) => typeof x === 'string') as string | undefined
  return !!name && [`${TOOLS}_`, `mcp__${TOOLS}__`].some((x) => name.startsWith(x) && names.has(name.slice(x.length)))
}

/** Antigravity writes down what Goons' tools want to know in a folder of its own, and looks there before it uses one. That much it may do by itself. */
const NOTES = join(homedir(), '.gemini', 'antigravity-cli', 'mcp', TOOLS)
export const notes = (c: any): boolean => { const p = c?.rawInput?.Path; return c?.name === 'read_file' && c.kind === 'read' && typeof p === 'string' && /\.json$/i.test(p) && dirname(resolve(p)).toLowerCase() === NOTES.toLowerCase() }

/** A line to such a program: asks and answers as JSON. */
export function connect(program: string, kind: Kind, cwd: string, onNote: (m: any) => void, onAsk: (m: any) => unknown, onEnd: (err: string) => void) {
  const p = Bun.spawn([program, ...kind.args], { cwd, env: { ...cleanEnv(), ...kind.env(TOOLS) }, stdin: 'pipe', stdout: 'pipe', stderr: 'pipe', windowsHide: true })
  const empty = pen(p)
  let n = 0, err = '', closed = false
  const wait = new Map<number, { ok: (v: any) => void; no: (e: any) => void }>()
  const send = (o: object) => { if (!closed) { p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...o })}\n`); p.stdin.flush() } }
  const read = lines((m) => {
    if (m.id !== undefined && !m.method) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w?.no(Object.assign(new Error(m.error.message || `${kind.name} refused the request.`), { code: m.error.code, data: m.error.data })) : w?.ok(m.result) }
    else if (m.id !== undefined) { const result = onAsk(m); send(result === undefined ? { id: m.id, error: { code: -32601, message: 'Goons does not allow this.' } } : { id: m.id, result }) }
    else onNote(m)
  })
  ;(async () => {
    const e = (async () => { for await (const c of p.stderr) err = (err + new TextDecoder().decode(c)).slice(-600) })()
    for await (const c of p.stdout) read(c)
    await e
    const was = closed; closed = true
    for (const w of wait.values()) w.no(new Error(`${kind.name} closed.`))
    if (!was) onEnd(err)
  })()
  const call = (method: string, params: unknown = {}) => new Promise<any>((ok, no) => { if (closed) return no(new Error(`${kind.name} closed.`)); wait.set(++n, { ok, no }); send({ id: n, method, params }) })
  return { call, note: (method: string, params: unknown) => send({ method, params }), ready: call('initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }, clientInfo: { name: 'goons', title: 'Goons', version: '0.1.0' } }), stop: () => { closed = true; empty() } }
}
/** the models such a program offers, from what it says about a new talk */
export function modelsOf(s: any): { ids: string[]; now: string; option?: string } {
  const o = (s?.configOptions || []).find((x: any) => x.category === 'model' || x.id === 'model')
  if (o) return { ids: (o.options || []).flatMap((x: any) => (x.options ? x.options : [x])).map((x: any) => String(x.value)), now: String(o.currentValue || ''), option: o.id }
  return { ids: (s?.models?.availableModels || []).map((x: any) => String(x.modelId)), now: String(s?.models?.currentModelId || '') }
}
/** used up, signed out, or something else */
export function trouble(e: any): { t: 'limit'; until?: number } | { t: 'error'; text: string; signIn?: boolean } {
  const d = e?.data || {}, text = String(d.message || e?.message || 'It stopped with an error.').replace(/^Internal error:\s*/i, ''), name = String(d.errorName || d.name || '')
  if (d.status === 429 || /limit|quota|exhausted/i.test(name) || /(usage|rate|free).{0,12}limit|quota|RESOURCE_EXHAUSTED|too many requests/i.test(text)) { const ms = Number(d.retryAfterMs ?? (d.retryAfter ? d.retryAfter * 1000 : Number.NaN)); return { t: 'limit', until: Number.isFinite(ms) ? Date.now() + ms : undefined } }
  return { t: 'error', text: text.slice(0, 400), signIn: e?.code === -32000 || d.status === 401 || /not (signed|logged) in|sign in|log ?in required|authenticat/i.test(text) }
}

export const acp = (hooks: Hooks, which: 'opencode' | 'gemini'): Start => ({ program }, run: Run) => {
  const kind = KINDS[which], gate = hooks.open(run, true), queue: string[] = [], calls = new Map<string, any>(), mine = new Set<string>()
  let over = false, session = '', busy = false, quiet = false, said = '', last = '', retried = false, spent = { input: 0, output: 0, cached: 0 }
  const end = () => { if (over) return; over = true; gate.close(); if (run.schema && session && drop) { const l = line; void Promise.race([l.call('session/delete', { sessionId: session }).catch(() => {}), Bun.sleep(1500)]).then(() => l.stop()) } else line.stop() }
  let drop = false
  const fail = (e: any) => { if (over) return; run.on(trouble(e)); end() }
  /** what was written before a step is said at once; what comes last is the answer */
  const speak = () => { const t = said.trim(); said = ''; if (t) { last = t; if (!run.schema) run.on({ t: 'say', text: t }) } }
  const line = connect(program, kind, run.folder, (m) => {
    if (over || quiet || m.method !== 'session/update' || (session && m.params?.sessionId !== session)) return
    const u = m.params.update
    if (u.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text') said += u.content.text
    else if (u.sessionUpdate === 'tool_call' || u.sessionUpdate === 'tool_call_update') {
      if (u.sessionUpdate === 'tool_call') speak()
      const c = { ...calls.get(u.toolCallId), ...u }
      calls.set(u.toolCallId, c)
      if (ours(c, gate.names) || (which === 'gemini' && notes(c))) mine.add(u.toolCallId) // at the end the name may be gone
      // something was done that Goons did not hand out
      if (c.status === 'completed' && !mine.has(u.toolCallId) && !['think', 'switch_mode', 'other', undefined].includes(c.kind)) fail({ message: `${kind.name} used a tool that Goons cannot watch (${String(c.title).slice(0, 60)}), so the job was stopped there.` })
    } else if (u.sessionUpdate === 'usage_update' && u._meta?.usage) count(u._meta.usage)
  }, (m) => {
    if (m.method !== 'session/request_permission') return undefined
    const c = { ...calls.get(m.params.toolCall?.toolCallId), ...m.params.toolCall }, l: any[] = m.params.options || []
    // the gate asks the person itself, so here only Goons' own tools pass
    const o = ours(c, gate.names) ? l.find((x) => x.kind === 'allow_always') || l.find((x) => x.kind === 'allow_once') : l.find((x) => /^reject/.test(x.kind))
    return { outcome: o ? { outcome: 'selected', optionId: o.optionId } : { outcome: 'cancelled' } }
  }, (err) => fail({ message: err.trim().split('\n').pop() || `${kind.name} closed unexpectedly.` }))
  const count = (u: any) => { spent = { input: (u.inputTokens || 0) + (u.cachedReadTokens || 0) + (u.cachedWriteTokens || 0), output: (u.outputTokens || 0) + (u.thoughtTokens || 0), cached: u.cachedReadTokens || 0 } }
  const loop = async () => {
    if (busy || over || !session) return
    busy = true
    try {
      while (queue.length && !over) {
        const text = queue.splice(0).join('\n\n')
        said = ''; last = ''; spent = { input: 0, output: 0, cached: 0 }
        const r = await line.call('session/prompt', { sessionId: session, messageId: newId(), prompt: [{ type: 'text', text }] })
        if (over) return
        if (r?.usage) count(r.usage)
        run.on({ t: 'spent', ...spent })
        speak()
        if (r?.stopReason === 'refusal') throw new Error(`${kind.name} declined to go on.`)
        if (r?.stopReason === 'max_turn_requests') throw new Error('It took too many steps and was stopped.')
        if (queue.length) continue
        if (!run.schema) { busy = false; if (!last) throw new Error(`${kind.name} ended without an answer.`); return run.on({ t: 'result', text: last }) }
        const data = unpack(last)
        if (fits(data, run.schema)) { busy = false; return run.on({ t: 'result', text: last, data }) }
        if (retried) throw new Error('The AI answered in a form Goons could not read.')
        retried = true
        queue.push(`Answer with JSON alone, in exactly this form: ${JSON.stringify(run.schema)}`)
      }
    } catch (e) { fail(e) } finally { busy = false }
  }
  ;(async () => {
    try {
      const init = await line.ready, can = init?.agentCapabilities || {}
      drop = !!can.sessionCapabilities?.delete
      if (!can.mcpCapabilities?.http) throw new Error(`This version of ${kind.name} cannot use Goons’ tools. Update it.`)
      const o = { cwd: run.folder, mcpServers: gate.apps ? [{ type: 'http', name: TOOLS, url: gate.apps.url, headers: Object.entries(gate.apps.headers).map(([name, value]) => ({ name, value })) }] : [] }
      let s: any
      if (run.session) {
        quiet = true // an old talk is told again from the start, and that is not news
        s = await line.call(can.sessionCapabilities?.resume ? 'session/resume' : 'session/load', { sessionId: run.session, ...o })
        quiet = false; session = run.session
      } else { s = await line.call('session/new', o); session = s.sessionId }
      const m = modelsOf(s)
      if (run.model && m.now !== run.model && m.ids.includes(run.model)) await (m.option ? line.call('session/set_config_option', { sessionId: session, configId: m.option, value: run.model }) : line.call('session/set_model', { sessionId: session, modelId: run.model }))
      if (over) return
      run.on({ t: 'session', id: session })
      const form = run.schema ? `\n\nDo not use any tool that is not named ${TOOLS}. When you are ready, answer with JSON alone, without any other words, in exactly this form: ${JSON.stringify(run.schema)}` : ''
      queue.unshift(run.session ? run.brief : `<rules>\n${run.system}\nYou have only the tools whose names contain “${TOOLS}”. Any other tool is refused.\n</rules>\n\n${run.brief}${form}`)
      void loop()
    } catch (e) { fail(e) }
  })()
  return { tell(t) { if (over) return; queue.push(t); void loop() }, stop: end }
}
