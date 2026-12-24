import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Meter, Plan } from '../shared/types'
import { inFolder, type Own } from './programs'
import { home, type Store } from './store'
import { connect as line, KINDS, modelsOf, trouble } from './workers/acp'
import { connect, meters } from './workers/codex'
import { cleanEnv } from './workers/types'

const APPDATA = process.env.APPDATA || join(homedir(), 'AppData', 'Roaming')
const LOCAL = process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local')
const first = (l: (string | null)[]) => l.find((p): p is string => !!p && existsSync(p)) || ''
/** the one Goons fetched itself */
const kept = (id: Own, exe: string) => inFolder(join(home, 'programs', id), exe) || null
/** the real program behind the small start scripts npm makes */
export function findClaude() {
  const w = Bun.which('claude')
  return first([w && /\.exe$/i.test(w) ? w : null, join(APPDATA, 'npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe'), w ? join(w, '..', 'node_modules/@anthropic-ai/claude-code/bin/claude.exe') : null, join(homedir(), '.local/bin/claude.exe'), kept('claude', 'claude.exe'), process.platform === 'win32' ? null : w])
}
export function findCodex() {
  const w = Bun.which('codex'), v = (r: string) => ['x86_64', 'aarch64'].flatMap((a) => [join(r, `node_modules/@openai/codex/node_modules/@openai/codex-win32-${a === 'x86_64' ? 'x64' : 'arm64'}/vendor/${a}-pc-windows-msvc/bin/codex.exe`), join(r, `node_modules/@openai/codex-win32-${a === 'x86_64' ? 'x64' : 'arm64'}/vendor/${a}-pc-windows-msvc/bin/codex.exe`)])
  return first([w && /\.exe$/i.test(w) ? w : null, ...v(join(APPDATA, 'npm')), ...(w ? v(join(w, '..')) : []), kept('chatgpt', 'codex.exe'), process.platform === 'win32' ? null : w])
}
/** OpenCode keeps its talks and sign-ins in one database, and only the newest program can read it. The one that comes with its window is always the right one. */
export function findOpencode() {
  const own = first([join(LOCAL, 'Programs/ai.opencode.desktop/opencode-cli.exe')])
  if (own) return own
  const w = Bun.which('opencode'), l = [w && /\.exe$/i.test(w) ? w : null, join(homedir(), '.opencode/bin', process.platform === 'win32' ? 'opencode.exe' : 'opencode'), join(APPDATA, 'npm/node_modules/opencode-ai/bin/opencode.exe'), join(APPDATA, 'npm/node_modules/opencode-ai/node_modules/opencode-windows-x64/bin/opencode.exe'), kept('opencode', 'opencode.exe'), process.platform === 'win32' ? null : w].filter((p): p is string => !!p && existsSync(p))
  const age = (p: string) => { try { return (Bun.spawnSync([p, '--version'], { env: cleanEnv(), stdout: 'pipe', stderr: 'ignore', windowsHide: true, timeout: 8000 }).stdout.toString().match(/(\d+)\.(\d+)\.(\d+)/) || [0, 0, 0, 0]).slice(1).reduce<number>((n, x) => n * 1000 + Number(x), 0) } catch { return 0 } }
  return [...new Set(l)].map((p) => [age(p), p] as const).sort((a, b) => b[0] - a[0])[0]?.[1] || ''
}
/** Google's Antigravity program, which is how a Gemini plan is used now */
export function findGemini() { const w = Bun.which('agy'); return first([join(LOCAL, 'agy/bin/agy.exe'), w && (process.platform !== 'win32' || /\.exe$/i.test(w)) ? w : null, join(homedir(), '.local/bin/agy'), kept('gemini', 'agy.exe')]) }
const soon = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error('No answer.')), ms))])

const BASE: Record<Own, Pick<Plan, 'name' | 'order' | 'models' | 'model'>> = {
  claude: { name: 'Claude', order: 1, models: ['sonnet', 'opus', 'haiku'], model: 'sonnet' },
  chatgpt: { name: 'ChatGPT', order: 2, models: [], model: '' },
  gemini: { name: 'Gemini', order: 3, models: [], model: '' },
  opencode: { name: 'OpenCode', order: 4, models: [], model: '' },
}
const asked = new Map<string, number>()
/** OpenCode never says how much is left. One word tells whether anything is: the time it comes back when it is used up, 0 when it is not, nothing when that stays unclear. */
export async function usedUp(program: string, model: string, cwd = homedir()): Promise<number | undefined> {
  const c = line(program, KINDS.opencode, cwd, () => {}, () => undefined, () => {})
  let id = ''
  try {
    await soon(c.ready, 25000)
    const s = await soon(c.call('session/new', { cwd, mcpServers: [] }), 25000), m = modelsOf(s)
    id = s.sessionId
    if (model && m.option && m.now !== model && m.ids.includes(model)) await soon(c.call('session/set_config_option', { sessionId: id, configId: m.option, value: model }), 10000)
    await soon(c.call('session/prompt', { sessionId: id, prompt: [{ type: 'text', text: 'Answer with the word ok.' }] }), 45000)
    return 0
  } catch (e) { const t = trouble(e); return t.t === 'limit' ? t.until || Date.now() + 30 * 60000 : undefined } finally {
    if (id) await soon(c.call('session/delete', { sessionId: id }), 3000).catch(() => {})
    c.stop()
  }
}
/** what Antigravity says is used, for Google's own models or for the others it offers. Asking costs nothing. */
export function geminiMeters(answer: any, model = ''): Meter[] {
  const other = /claude|gpt/i.test(model), l = answer?.command?.data?.groups, g = Array.isArray(l) ? l.find((x: any) => /gemini/i.test(x?.name) !== other) : undefined
  return (Array.isArray(g?.buckets) ? g.buckets : []).filter((b: any) => typeof b?.remaining_fraction === 'number').map((b: any) => { const t = Date.parse(b.reset_time); return { name: b.window === '5h' ? '5 hours' : b.window === 'weekly' ? 'Week' : String(b.window || 'Allowance'), used: Math.min(1, Math.max(0, 1 - b.remaining_fraction)), ...(t ? { resets: t } : {}) } }).sort((a: Meter, b: Meter) => (a.resets || 0) - (b.resets || 0))
}
/** nothing when this version of the program cannot tell */
async function geminiUsage(program: string, model?: string): Promise<{ meters: Meter[]; seen: number } | undefined> {
  const p = Bun.spawn([program, 'usage', '--json'], { env: cleanEnv(), stdout: 'pipe', stderr: 'ignore', stdin: 'ignore', windowsHide: true })
  try { const m = geminiMeters(JSON.parse(await soon(new Response(p.stdout).text(), 30000)), model); return m.length ? { meters: m, seen: Date.now() } : undefined } catch { return undefined } finally { p.kill() }
}
/** Looks for the AI programs on this computer and whether they are signed in. Uses no allowance, except for one word to OpenCode at most every half hour. */
export async function findPlans(store: Store) {
  /** opens a talk without saying anything, only to see which models there are */
  const models = async (id: 'gemini' | 'opencode', program: string) => {
    const old = store.get('plans', id)
    // that takes a program of its own, so a list from the last hours is good enough
    if (old?.models.length && old.program === program && old.signedIn && Date.now() - (asked.get(id) || 0) < 6 * 3600000) return { models: old.models, model: old.model }
    const c = line(program, KINDS[id], homedir(), () => {}, () => undefined, () => {})
    try {
      const i = await soon(c.ready, 25000), s = await soon(c.call('session/new', { cwd: homedir(), mcpServers: [] }), 25000), m = modelsOf(s)
      if (i?.agentCapabilities?.sessionCapabilities?.delete) await soon(c.call('session/delete', { sessionId: s.sessionId }), 5000).catch(() => {})
      asked.set(id, Date.now())
      return { models: m.ids, model: old && m.ids.includes(old.model) ? old.model : m.now || m.ids[0] || '' }
    } finally { c.stop() }
  }
  const save = (id: Own, now: Partial<Plan>) => { const old = store.get('plans', id); store.put('plans', { id, at: 0, on: true, meters: [], ...BASE[id], ...old, engine: id, program: '', found: false, signedIn: false, note: undefined, ...now } as Plan) }
  /** this may take a while, so nobody waits for it */
  const ask = () => {
    const p = store.get('plans', 'opencode')
    if (!p?.on || !p.signedIn || (p.outUntil && p.outUntil > Date.now()) || Date.now() - (asked.get('left') || 0) < 30 * 60000) return
    asked.set('left', Date.now())
    void usedUp(p.program, p.model).then((t) => { if (t !== undefined && store.get('plans', 'opencode')) store.set('plans', 'opencode', { outUntil: t || undefined, seen: Date.now() }) })
  }
  await Promise.all([
    (async () => {
      const program = findClaude()
      if (!program) return save('claude', { note: '' })
      try {
        const p = Bun.spawn([program, 'auth', 'status'], { env: cleanEnv(), stdout: 'pipe', stderr: 'ignore', windowsHide: true })
        const s = JSON.parse(await soon(new Response(p.stdout).text(), 15000))
        save('claude', { program, found: true, signedIn: !!s.loggedIn, note: s.loggedIn ? undefined : 'Not signed in yet.' })
      } catch { save('claude', { program, found: true, note: 'Claude Code did not answer.' }) }
    })(),
    (async () => {
      const program = findCodex()
      if (!program) return save('chatgpt', { note: '' })
      const c = connect(program, homedir(), () => {}, async () => undefined, () => {})
      try {
        await soon(c.ready, 15000)
        const [acc, list] = await soon(Promise.all([c.call('account/read', {}), c.call('model/list')]), 15000)
        const shown = list.data.filter((m: any) => !m.hidden), old = store.get('plans', 'chatgpt')
        const models: string[] = shown.map((m: any) => m.model), pick = shown.find((m: any) => m.isDefault)?.model || models[0] || ''
        const r = acc.account ? await soon(c.call('account/rateLimits/read'), 15000).catch(() => null) : null
        save('chatgpt', { program, found: true, signedIn: !!acc.account, models, model: old && models.includes(old.model) ? old.model : pick, ...(r ? { meters: meters(r.rateLimits), seen: Date.now() } : {}), note: acc.account ? undefined : 'Not signed in yet.' })
      } catch { save('chatgpt', { program, found: true, note: 'Codex did not answer.' }) } finally { c.stop() }
    })(),
    (async () => {
      const program = findGemini()
      if (!program) return save('gemini', { note: '' })
      try {
        const p = Bun.spawn([program, 'login', '--status'], { env: cleanEnv(), stdout: 'ignore', stderr: 'ignore', stdin: 'ignore', windowsHide: true })
        if ((await soon(p.exited, 15000)) !== 0) return save('gemini', { program, found: true, note: 'Not signed in yet.' })
        const m = await models('gemini', program)
        save('gemini', { program, found: true, signedIn: true, ...m, ...(await geminiUsage(program, m?.model)) })
      } catch { save('gemini', { program, found: true, note: 'Antigravity did not answer.' }) }
    })(),
    (async () => {
      const program = findOpencode()
      if (!program) return save('opencode', { note: '' })
      try { const m = await models('opencode', program); save('opencode', { program, found: true, signedIn: m.models.length > 0, ...m, note: m.models.length ? undefined : 'Installed, but it offers no model. Sign in there once.' }); ask() } catch { save('opencode', { program, found: true, note: 'OpenCode did not answer. An update may help.' }) }
    })(),
  ])
}

/** asks a provider which models its key may use; this also shows whether the key works */
export async function findModels(maker: string, url: string, key: string): Promise<string[]> {
  if (maker === 'anthropic') {
    const { anthropicAt } = await import('./workers/tongue-claude'), out: string[] = []
    for await (const m of anthropicAt({ url: url || undefined }, key).models.list({ limit: 100 })) out.push(m.id)
    return out
  }
  const r = await fetch(`${url}/models`, { headers: key ? { authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(20000) })
  if (!r.ok) throw Object.assign(new Error(`error ${r.status}`), { status: r.status })
  const j: any = await r.json(), l: any[] = Array.isArray(j) ? j : j.data || j.models || []
  // only models that can hold a talk
  return [...new Set(l.map((m) => String(m.id || m.name).replace(/^models\//, '')))].filter((m) => !/embed|whisper|tts|dall-e|moderation|image|audio|realtime|transcribe|rerank|sora|veo|imagen|guard|ocr/i.test(m)).sort()
}
