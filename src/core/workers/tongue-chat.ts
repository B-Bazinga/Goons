import { makerOf } from '../../shared/makers'
import type { Plan } from '../../shared/types'
import { type Call, Limit, NoEntry, type Spec, type Tongue } from './own'
import type { Run } from './types'

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((ok) => { const t = setTimeout(ok, ms); signal.addEventListener('abort', () => { clearTimeout(t); ok() }, { once: true }) })
const plain = (m: any) => ({ role: m.role, content: m.content ?? null, ...(m.tool_calls ? { tool_calls: m.tool_calls.map((c: any) => ({ id: c.id, type: 'function', function: c.function })) } : {}), ...(m.tool_call_id ? { tool_call_id: m.tool_call_id } : {}) })

/** The chat form that OpenAI made common, and that most other providers and local programs speak too. */
export function chatApi(plan: Plan, key: string, run: Run, specs: Spec[], old: unknown[]): Tongue {
  const maker = makerOf(plan.maker), name = plan.name, talk = old as any[]
  if (!talk.length) talk.push({ role: 'system', content: run.schema ? `${run.system}\n\nYour last message is JSON alone, in exactly this form: ${JSON.stringify(run.schema)}` : run.system })
  const tools = specs.map((s) => ({ type: 'function', function: { name: s.name, description: s.about, parameters: { type: 'object', properties: s.props, required: s.need } } }))
  // not every model takes a fixed form or extra fields; what it refuses once is left out from then on
  let form = !!run.schema && !tools.length, bare = false
  return {
    talk,
    say(text) { talk.push({ role: 'user', content: text }) },
    answer(l) { for (const r of l) talk.push({ role: 'tool', tool_call_id: r.id, content: r.text }) },
    async next(signal) {
      for (let tries = 0; ; tries++) {
        const body = { model: plan.model, messages: bare ? talk.map(plain) : talk, ...(tools.length ? { tools } : {}), ...(form ? { response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema: run.schema } } } : {}), ...(maker?.id === 'openrouter' ? { usage: { include: true } } : {}) }
        let r: Response
        try { r = await fetch(`${plan.url}/chat/completions`, { method: 'POST', signal, headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body), timeout: false } as RequestInit) } catch (e) {
          if (signal.aborted) throw e
          if (tries < 2) { await wait(1500 * (tries + 1), signal); continue }
          throw new Error(maker?.local ? `${name} is not running.` : `${name} could not be reached.`)
        }
        const raw = await r.text()
        let j: any
        try { j = JSON.parse(raw) } catch { j = {} }
        const err = Array.isArray(j) ? j[0]?.error : j.error
        if (!r.ok || err) {
          const say = String(err?.message || (typeof err === 'string' ? err : '') || raw).replace(/\s+/g, ' ').slice(0, 300), code = r.ok ? Number(err?.code) || 500 : r.status
          if (code === 401 || code === 403) throw new NoEntry(`${name} refused the key.`)
          if (code === 402 || /insufficient[_ ](quota|balance|credit)/i.test(`${say} ${err?.code}`)) throw new Limit(Date.now() + 3600000, 'No credit left.')
          const later = Number(r.headers.get('retry-after')) || 0
          if (code === 429 || code >= 500) { if (tries < 3 && later <= 20) { await wait((later || 2 ** tries * 2) * 1000, signal); if (signal.aborted) throw new Error('stopped'); continue } if (code === 429) throw new Limit(Date.now() + (later || 300) * 1000) }
          if (code === 400 || code === 422) { if (form) { form = false; continue } if (!bare) { bare = true; continue } }
          if (/tool|function/i.test(say) && /support/i.test(say)) throw new Error(`${plan.model} cannot use tools, so it cannot work here. Choose another model.`)
          throw new Error(`${name}: ${say || `error ${code}`}`)
        }
        const c = j.choices?.[0], m = c?.message
        if (!m) throw new Error(`${name} sent an empty answer.`)
        const calls: Call[] = (m.tool_calls || []).map((t: any, n: number) => { t.id ||= `call_${talk.length}_${n}`; let input: unknown, broken = c.finish_reason === 'length'; try { input = typeof t.function.arguments === 'string' ? JSON.parse(t.function.arguments || '{}') : t.function.arguments } catch { broken = true; t.function.arguments = '{}' } return { id: t.id, name: t.function.name, input, broken } })
        talk.push({ role: 'assistant', ...m, content: m.content ?? (calls.length ? null : '') })
        const text = (typeof m.content === 'string' ? m.content : (m.content || []).map((x: any) => x.text || '').join('')).replace(/^\s*<think>[\s\S]*?<\/think>/, '').trim(), u = j.usage || {}
        if (!text && !calls.length) throw new Error(c.finish_reason === 'length' ? 'The answer was too long and was cut off.' : `${name} sent an empty answer.`)
        return { text, calls, input: u.prompt_tokens || 0, output: u.completion_tokens || 0, cached: u.prompt_tokens_details?.cached_tokens || 0, cost: maker?.local ? 0 : typeof u.cost === 'number' ? u.cost : undefined }
      }
    },
  }
}
