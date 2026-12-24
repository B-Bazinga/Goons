import type { Action, Engines, Meter, Plan, Tool } from '../../shared/types'
import type { Desk } from '../apps'
import type { Answer } from '../gate'

export type Event =
  | { t: 'session'; id: string }
  | { t: 'say'; text: string }
  | { t: 'usage'; meters: Meter[] }
  /** tokens of one question and its answer */
  | { t: 'spent'; input: number; output: number; cached: number; cost?: number }
  /** the bot finished its turn */
  | { t: 'result'; text: string; data?: unknown }
  /** the plan is used up */
  | { t: 'limit'; until?: number }
  | { t: 'error'; text: string; signIn?: boolean }
export interface Run {
  brief: string; system: string; folder: string; tools: Tool[]; model: string
  schema?: Record<string, unknown>; session?: string; quick?: boolean; /** the connected apps this bot may use */ desk?: Desk
  ask: (a: Action) => Promise<Answer>
  on: (e: Event) => void
}
export interface Worker { tell(text: string): void; stop(): void }
export type Start = (plan: Plan, run: Run) => Worker
export type Starters = Record<Engines, Start>

/** your own keys and settings of these programs stay out of a job, so it always uses the signed-in plan */
export function cleanEnv(): Record<string, string> {
  const e: Record<string, string> = {}
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(CLAUDE|ANTHROPIC|OPENAI|CODEX|GOONS|COMPOSIO|GEMINI|OPENROUTER|OPENCODE)/i.test(k)) e[k] = v
  return e
}
/** calls f for every full line of JSON */
export function lines(f: (m: any) => void) {
  let b = ''
  const d = new TextDecoder()
  return (chunk: Uint8Array) => {
    b += d.decode(chunk, { stream: true })
    for (let i = b.indexOf('\n'); i >= 0; i = b.indexOf('\n')) {
      const l = b.slice(0, i).trim(); b = b.slice(i + 1)
      if (l.startsWith('{')) { let m: unknown; try { m = JSON.parse(l) } catch { continue } f(m) }
    }
  }
}
