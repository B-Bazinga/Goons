import type { Meter, Tool } from '../../shared/types'
import type { Hooks } from '../hooks'
import { pen } from './pen'
import { cleanEnv, lines, type Run, type Start } from './types'

const TOOLS: Record<Tool, string[]> = { read: ['Read', 'Glob', 'Grep'], write: ['Write', 'Edit'], run: ['Bash'], web: ['WebSearch', 'WebFetch'] }
const NAMES: Record<string, string> = { five_hour: '5 hours', seven_day: 'Week' }
export function meters(info: any): Meter[] {
  const w = info?.unifiedWindows || {}
  const list = Object.keys(w).filter((k) => NAMES[k]).map((k) => ({ name: NAMES[k]!, used: Math.min(1, w[k].utilization ?? 0), resets: w[k].resetsAt ? w[k].resetsAt * 1000 : undefined }))
  return list.length ? list : info?.utilization !== undefined ? [{ name: NAMES[info.rateLimitType] || 'Now', used: info.utilization, resets: info.resetsAt ? info.resetsAt * 1000 : undefined }] : []
}

/** One conversation with Claude Code, the person's own program and sign-in. */
export const claude = (hooks: Hooks): Start => ({ program }, run: Run) => {
  const gate = hooks.open(run)
  const tools = [...new Set(run.tools.flatMap((t) => TOOLS[t]))]
  const p = Bun.spawn([program, '-p', '--output-format', 'stream-json', '--input-format', 'stream-json', '--verbose', '--model', run.model, '--setting-sources=', '--settings', JSON.stringify(gate.settings), '--strict-mcp-config', '--mcp-config', JSON.stringify({ mcpServers: gate.apps ? { goons: { type: 'http', ...gate.apps } } : {} }), `--tools=${tools.join(',')}`, '--permission-prompts', 'none', '--append-system-prompt', run.system, ...(run.quick ? ['--effort', 'low'] : []), ...(run.schema ? ['--json-schema', JSON.stringify(run.schema)] : []), ...(run.session ? ['--resume', run.session] : [])], { cwd: run.folder, env: cleanEnv(), stdin: 'pipe', stdout: 'pipe', stderr: 'pipe', windowsHide: true })
  const empty = pen(p)
  let over = false, told = false, limit: { until?: number } | null = null, session = '', err = '', late: Timer | undefined
  const end = () => { if (over) return; over = true; gate.close(); clearTimeout(late); empty() }
  const send = (text: string) => { p.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } })}\n`); p.stdin.flush() }
  const read = lines((m) => {
    if (over) return
    if (m.session_id && m.session_id !== session) { session = m.session_id; run.on({ t: 'session', id: session }) }
    if (m.type === 'rate_limit_event') {
      run.on({ t: 'usage', meters: meters(m.rate_limit_info) })
      if (m.rate_limit_info?.status === 'rejected') limit = { until: m.rate_limit_info.resetsAt ? m.rate_limit_info.resetsAt * 1000 : undefined }
      else limit = null
    } else if (m.type === 'assistant' && !m.parent_tool_use_id) {
      clearTimeout(late); late = undefined
      if (m.error === 'authentication_failed' || m.error === 'billing_error') { run.on({ t: 'error', text: 'Claude is not signed in.', signIn: true }); return end() }
      if (m.error === 'rate_limit') limit = limit || {}
      const text = (m.message?.content || []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n').trim()
      if (text && !m.error && !run.schema) run.on({ t: 'say', text })
    } else if (m.type === 'result') {
      if (m.is_error && limit) { run.on({ t: 'limit', until: limit.until }); return end() }
      if (m.is_error || m.subtype !== 'success') { run.on({ t: 'error', text: String(m.result || m.errors?.[0] || 'Claude stopped with an error.') }); return end() }
      const finish = () => { told = false; run.on({ t: 'result', text: String(m.result || ''), data: m.structured_output }) }
      const u = m.usage || {}, read = u.cache_read_input_tokens || 0
      run.on({ t: 'spent', input: (u.input_tokens || 0) + read + (u.cache_creation_input_tokens || 0), output: u.output_tokens || 0, cached: read })
      // a message sent during the turn may start another turn right after this one
      if (told) late = setTimeout(finish, 1500)
      else finish()
    }
  })
  ;(async () => {
    const e = (async () => { for await (const c of p.stderr) err = (err + new TextDecoder().decode(c)).slice(-600) })()
    for await (const c of p.stdout) read(c)
    await e
    if (!over) { run.on({ t: 'error', text: err.trim() || 'Claude Code closed unexpectedly.' }); end() }
  })()
  send(run.brief)
  return { tell(text) { if (!over) { told = true; clearTimeout(late); send(text) } }, stop: end }
}
