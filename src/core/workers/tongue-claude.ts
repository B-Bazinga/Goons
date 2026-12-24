import Anthropic from '@anthropic-ai/sdk'
import type { Plan } from '../../shared/types'
import { type Call, Limit, NoEntry, type Spec, type Tongue } from './own'
import type { Run } from './types'

type M = Anthropic.Beta.BetaMessageParam
/** dollars for a million tokens: in, out, and in again from the cache (platform.claude.com, 10 December 2026) */
const PRICE: [RegExp, number, number, number][] = [[/fable-5-2/, 8, 40, 0.2], [/fable-5/, 10, 50, 1], [/opus-5-[56]/, 4, 20, 0.2], [/opus-(5|4-[678])/, 5, 25, 0.5], [/sonnet-5-[56]/, 2, 10, 0.1], [/sonnet-5/, 2, 10, 0.2], [/sonnet-4-6/, 3, 15, 0.3], [/haiku-4-5/, 1, 5, 0.1]]
export function price(model: string, input: number, output: number, read: number, write: number): number | undefined {
  // Haiku 5.5 has two prices, by the size of the question
  const big = input + read + write > 100000, p = /haiku-5-5/.test(model) ? [0, big ? 0.5 : 0.1, big ? 2.5 : 0.5, big ? 0.05 : 0.01] as const : PRICE.find((x) => x[0].test(model))
  return p && (input * p[1] + write * p[1] * 1.25 + output * p[2] + read * p[3]) / 1e6
}
export const anthropicAt = (plan: Pick<Plan, 'url'>, apiKey: string) => new Anthropic({ apiKey, authToken: null, ...(plan.url ? { baseURL: plan.url } : {}) })

/** Anthropic's own API, through its official library */
export function claudeApi(plan: Plan, key: string, run: Run, specs: Spec[], old: unknown[]): Tongue {
  const client = anthropicAt(plan, key), talk = old as M[], m = plan.model
  const modern = /(fable|mythos|opus|sonnet|haiku)-5|(opus|sonnet)-4-[678]/.test(m), updates = /fable-5|(opus|sonnet)-5-[56]/.test(m), falls = /fable-5-[12]|(opus|sonnet)-5-[56]/.test(m)
  const tools: Anthropic.Beta.BetaToolUnion[] = specs.map((s) => ({ name: s.name, description: s.about, input_schema: { type: 'object', properties: s.props, required: s.need }, eager_input_streaming: true }))
  if (run.tools.includes('web')) tools.push({ type: 'web_search_20250305', name: 'web_search', max_uses: 10 })
  return {
    talk,
    say(text) {
      const last = talk.at(-1)
      if (last?.role === 'user' && Array.isArray(last.content)) last.content.push({ type: 'text', text })
      else talk.push({ role: 'user', content: [{ type: 'text', text }] })
    },
    answer(l) { talk.push({ role: 'user', content: l.map((r) => ({ type: 'tool_result', tool_use_id: r.id, content: r.text, is_error: r.bad })) }) },
    async next(signal) {
      try {
        const r = await client.beta.messages.stream({
          model: m, max_tokens: modern ? 64000 : 16000, system: run.system, messages: talk, tools, cache_control: { type: 'ephemeral' },
          betas: [...(modern ? ['context-management-2025-06-27'] : []), ...(updates ? ['thinking-display-updates-2026-08-18'] : []), ...(falls ? ['server-side-fallback-2026-07-01'] : [])],
          ...(modern ? { thinking: { type: 'adaptive', ...(updates ? { display: 'updates' } : {}) }, context_management: { edits: [{ type: 'clear_tool_uses_20250919' }] } } : {}),
          ...(falls ? { fallbacks: 'default' } : {}),
          output_config: { ...(modern ? { effort: run.quick ? 'low' : 'medium' } : {}), ...(run.schema ? { format: { type: 'json_schema', schema: run.schema } } : {}) },
        } as Parameters<typeof client.beta.messages.stream>[0], { signal }).finalMessage()
        if (r.stop_reason === 'refusal') throw new Error('Claude declined this for safety reasons.')
        if (r.stop_reason === 'schema_enforcement_failed') throw new Error('Claude’s answer did not fit the form.')
        talk.push({ role: 'assistant', content: r.content as Anthropic.Beta.BetaContentBlockParam[] })
        const u = r.usage, read = u.cache_read_input_tokens || 0, write = u.cache_creation_input_tokens || 0
        const text = r.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim(), notes = r.content.filter((b) => b.type === 'thinking').map((b) => b.thinking).filter(Boolean).join(' ').trim()
        const uses = r.content.filter((b) => b.type === 'tool_use')
        // a turn that was cut off may hold half a step; it is answered but never done
        const calls: Call[] = uses.map((b) => ({ id: b.id, name: b.name, input: b.input, broken: r.stop_reason !== 'tool_use' }))
        const cost = price(r.model, u.input_tokens, u.output_tokens, read, write)
        const spent = { input: u.input_tokens + read + write, output: u.output_tokens, cached: read, cost: cost === undefined ? undefined : cost + (u.server_tool_use?.web_search_requests || 0) * 0.01, searched: r.content.filter((b) => b.type === 'server_tool_use' && b.name === 'web_search').map((b) => String((b as { input?: { query?: string } }).input?.query || '')).filter(Boolean) }
        if (r.stop_reason === 'pause_turn') { const more = await this.next(signal); return { ...more, input: more.input + spent.input, output: more.output + spent.output, cached: more.cached + spent.cached, cost: (more.cost || 0) + (spent.cost || 0), searched: [...spent.searched, ...(more.searched || [])] } }
        if (r.stop_reason === 'max_tokens' && !calls.length) throw new Error('The answer was too long and was cut off.')
        return { text, notes, calls, ...spent }
      } catch (e) {
        if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new NoEntry('Anthropic refused the key.')
        if (e instanceof Anthropic.RateLimitError) throw new Limit(Date.now() + (Number(e.headers?.get('retry-after')) || 60) * 1000)
        if (e instanceof Anthropic.BadRequestError && /credit balance/i.test(e.message)) throw new Limit(Date.now() + 3600000, 'No credit left.')
        if (e instanceof Anthropic.APIConnectionError) throw new Error('Anthropic could not be reached.')
        throw e
      }
    },
  }
}
