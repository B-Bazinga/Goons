import { MEASURE, measure } from '../measure'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import type { Action, Plan } from '../../shared/types'
import { makerOf } from '../../shared/makers'
import { real, secret } from '../paths'
import { home, newId } from '../store'
import type { Vault } from '../vault'
import { pen } from './pen'
import { cleanEnv, type Run, type Start } from './types'

/** Goons' own worker: for every AI that is reached with a key. It has the same tools as the others, and each step asks the gate first. */
export interface Call { id: string; name: string; input: any; broken?: boolean }
export interface Turn { text: string; notes?: string; calls: Call[]; input: number; output: number; cached: number; cost?: number; /** what the maker's own search looked up */ searched?: string[] }
/** one way of speaking to a model; it keeps the talk in the maker's own form */
export interface Tongue { say(text: string): void; answer(results: { id: string; name: string; text: string; bad: boolean }[]): void; next(signal: AbortSignal): Promise<Turn>; talk: unknown[] }
export class Limit extends Error { constructor(public until?: number, text = 'Too many requests.') { super(text) } }
export class NoEntry extends Error {}
export interface Spec { name: string; about: string; need: string[]; props: Record<string, { type: string; description: string }> }

/** a question to the person, in words */
export const ASK = { name: 'ask_person', about: 'Ask the person one short question that only they can answer, and wait for their answer. It can take a while, so use it only when you cannot go on without it.', need: ['question'], props: { question: { type: 'string', description: 'The question, in one sentence' }, detail: { type: 'string', description: 'What they need to see to answer it' } } }

const S = (description: string) => ({ type: 'string', description }), N = (description: string) => ({ type: 'number', description })
const SHELL = process.platform === 'win32' ? 'PowerShell' : 'bash'
export function specs(run: Pick<Run, 'tools' | 'desk' | 'schema'>): Spec[] {
  const t = run.tools, out: Spec[] = []
  if (t.includes('read')) out.push(
    { name: 'read_file', about: 'Read a text file.', need: ['path'], props: { path: S('The file'), from: N('First line, counted from 1'), lines: N('How many lines, 2000 if left out') } },
    { name: 'list_files', about: 'List the files and folders in a folder, with sizes.', need: [], props: { path: S('The folder; the job’s own if left out'), pattern: S('Only names like this, for example **/*.md') } },
    { name: 'search_files', about: 'Find lines in text files that match a pattern.', need: ['pattern'], props: { pattern: S('A regular expression'), path: S('The folder; the job’s own if left out'), files: S('Only in files with names like this, for example *.ts') } })
  if (t.includes('read')) out.push({ name: MEASURE.name, about: MEASURE.about, need: ['path'], props: { path: S(MEASURE.path) } })
  if (t.includes('write')) out.push(
    { name: 'write_file', about: 'Make a file, or replace all of its text.', need: ['path', 'text'], props: { path: S('The file'), text: S('Everything that should be in it') } },
    { name: 'edit_file', about: 'Replace one exact piece of text in a file. It must occur exactly once.', need: ['path', 'old', 'new'], props: { path: S('The file'), old: S('The text that is there now'), new: S('The text to put in its place') } })
  if (t.includes('read') || t.includes('run')) out.push({ name: 'run_command', about: `Run one ${SHELL} command in the job's folder.`, need: ['command'], props: { command: S('The command'), why: S('What it is for, in a few words') } })
  if (t.includes('web')) out.push({ name: 'open_page', about: 'Read a web page or a text file at an address.', need: ['url'], props: { url: S('The full address') } })
  if (run.desk) out.push(
    { name: 'find_app_action', about: `Look for actions in the apps the person connected: ${run.desk.names.join(', ')}. Gives exact names and what to send.`, need: ['words'], props: { words: S('What you need, in a few words') } },
    { name: 'use_app_action', about: 'Take one action in a connected app, by its exact name from find_app_action. The person may be asked first.', need: ['action'], props: { action: S('The exact name'), input: { type: 'object', description: 'What the action needs' } } })
  // a bot that plans or checks decides for itself
  if (!run.schema && t.length) out.push(ASK)
  return out
}

const SKIP = new Set(['node_modules', '.git', '.venv', '__pycache__'])
async function walk(root: string, max = 20000): Promise<{ path: string; size: number; dir: boolean }[]> {
  const out: { path: string; size: number; dir: boolean }[] = []
  const go = async (d: string) => {
    for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) {
      if (out.length >= max) return
      const p = join(d, e.name)
      if (secret(p)) continue
      if (e.isDirectory()) { out.push({ path: p, size: 0, dir: true }); if (!SKIP.has(e.name)) await go(p) } else if (e.isFile()) out.push({ path: p, size: statSync(p, { throwIfNoEntry: false })?.size || 0, dir: false })
    }
  }
  await go(root)
  return out
}
const cut = (s: string, n = 40000) => (s.length > n ? `${s.slice(0, n)}\n… (${s.length - n} more characters)` : s)
const text = (path: string) => { const s = statSync(path); if (s.isDirectory()) throw new Error('That is a folder.'); if (s.size > 20e6) throw new Error('The file is too large to read.'); const b = readFileSync(path); if (b.subarray(0, 4000).includes(0)) throw new Error('This is not a text file.'); return b.toString('utf8') }
export function readable(html: string): string {
  const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim()
  const body = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|noscript|svg|template|head|title)\b[\s\S]*?<\/\1>/gi, '').replace(/<a\b[^>]*href="(https?:[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, '$2 ($1)').replace(/<\/?(p|div|br|li|tr|h\d|section|article|table|ul|ol|header|footer|main)\b[^>]*>/gi, '\n').replace(/<\/t[dh]>/gi, ' | ').replace(/<[^>]+>/g, '')
  const plain = body.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x?([0-9a-f]+);/gi, (m, c) => { const n = m[2]?.toLowerCase() === 'x' ? parseInt(c, 16) : +c; return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '' }).replace(/&amp;/g, '&')
  return `${t ? `${t}\n\n` : ''}${plain.replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()}`
}
async function page(url: string, ask: Run['ask'], signal: AbortSignal): Promise<string> {
  for (let hop = 0, at = url; hop < 6; hop++) {
    // a page may send the bot on to another address; that address is judged like the first
    const a = await ask({ kind: 'web', url: at })
    if (!a.allow) return a.reason
    const r = await fetch(at, { redirect: 'manual', signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]), headers: { 'user-agent': 'Mozilla/5.0 (compatible; Goons)', accept: 'text/html,text/plain,application/json,*/*;q=0.5' } })
    const to = r.status >= 300 && r.status < 400 && r.headers.get('location')
    if (to) { at = new URL(to, at).href; continue }
    const kind = r.headers.get('content-type') || ''
    if (!/text|json|xml|javascript/i.test(kind)) return `It is not a page with text (${kind || 'unknown kind'}).`
    const body = (await r.text()).slice(0, 3e6)
    return `${r.ok ? '' : `The page answered with ${r.status}.\n`}${cut(/html/i.test(kind) ? readable(body) : body)}`
  }
  return 'The page kept sending on to other addresses.'
}
async function command(line: string, cwd: string, signal: AbortSignal): Promise<string> {
  const p = Bun.spawn(process.platform === 'win32' ? ['powershell', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; ${line}`] : ['bash', '-c', line], { cwd, env: cleanEnv(), stdin: 'ignore', stdout: 'pipe', stderr: 'pipe', windowsHide: true })
  // all it started goes too, not only the shell. A server that it left running may stay until the bot is finished.
  const kill = pen(p)
  const late = setTimeout(kill, 5 * 60000)
  signal.addEventListener('abort', kill, { once: true })
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited])
  clearTimeout(late)
  return `${cut(out.trim(), 25000)}${err.trim() ? `\n[errors]\n${cut(err.trim(), 6000)}` : ''}${code ? `\n[ended with code ${code}]` : ''}` || '(no output)'
}

/** asks the gate, then does it. What comes back is always text for the model. */
export async function step(c: Call, run: Run, signal: AbortSignal): Promise<{ text: string; bad: boolean }> {
  const i = c.input ?? {}, no = (t: string) => ({ text: t, bad: true }), ok = (t: string) => ({ text: t || '(empty)', bad: false })
  const spec = specs(run).find((s) => s.name === c.name)
  if (!spec) return no(`There is no tool called ${c.name}.`)
  if (c.broken || typeof i !== 'object') return no('The input was not complete. Send it again.')
  for (const k of spec.need) if (typeof i[k] !== 'string' && spec.props[k]!.type === 'string') return no(`"${k}" is missing.`)
  const pass = async (a: Action) => { const r = await run.ask(a); return r.allow ? undefined : no(r.reason) }
  const at = (p?: string) => { const r = real(p || '.', run.folder); if (!r) throw new Error('That is not a normal place on this computer.'); return r }
  try {
    switch (c.name) {
      case 'read_file': {
        const stop = await pass({ kind: 'read', path: i.path }); if (stop) return stop
        const l = text(at(i.path)).split('\n'), from = Math.max(1, +i.from || 1), n = Math.min(5000, +i.lines || 2000)
        return ok(cut(l.slice(from - 1, from - 1 + n).join('\n'), 80000) + (l.length > from - 1 + n ? `\n… (${l.length} lines in all)` : ''))
      }
      case 'list_files': {
        const stop = await pass({ kind: 'read', search: true, path: i.path || run.folder, pattern: i.pattern }); if (stop) return stop
        const root = at(i.path), g = i.pattern ? new Bun.Glob(i.pattern) : undefined
        const l = g ? (await walk(root)).filter((f) => { const r = relative(root, f.path).replaceAll('\\', '/'); return g.match(r) || g.match(r.split('/').pop()!) }) : (await readdir(root, { withFileTypes: true })).map((e) => ({ path: join(root, e.name), dir: e.isDirectory(), size: statSync(join(root, e.name), { throwIfNoEntry: false })?.size || 0 })).filter((f) => !secret(f.path))
        return ok(l.slice(0, 500).map((f) => `${relative(root, f.path).replaceAll('\\', '/')}${f.dir ? '/' : `  ${f.size} B`}`).join('\n') + (l.length > 500 ? `\n… (${l.length} in all)` : ''))
      }
      case MEASURE.name: {
        const stop = await pass({ kind: 'measure', path: i.path }); if (stop) return stop
        return ok(await measure(i.path, run.folder, signal))
      }
      case 'search_files': {
        const stop = await pass({ kind: 'read', search: true, path: i.path || run.folder, pattern: i.files }); if (stop) return stop
        const root = at(i.path), re = new RegExp(i.pattern, 'i'), g = i.files ? new Bun.Glob(i.files) : undefined, hits: string[] = [], end = Date.now() + 20000
        for (const f of await walk(root)) {
          if (hits.length >= 200 || Date.now() > end || signal.aborted) break
          const r = relative(root, f.path).replaceAll('\\', '/')
          if (f.dir || f.size > 1e6 || (g && !g.match(r) && !g.match(r.split('/').pop()!))) continue
          try { text(f.path).split('\n').forEach((l, n) => { if (hits.length < 200 && l.length < 5000 && re.test(l)) hits.push(`${r}:${n + 1}: ${l.trim().slice(0, 300)}`) }) } catch { /* not a text file */ }
        }
        return ok(hits.join('\n') || 'Nothing matches.')
      }
      case 'write_file': {
        const stop = await pass({ kind: 'write', path: i.path, text: i.text }); if (stop) return stop
        const p = at(i.path); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, i.text)
        return ok(`Written, ${Buffer.byteLength(i.text)} bytes.`)
      }
      case 'edit_file': {
        // what is there is read by Goons itself, and only to change it
        const p = at(i.path), n = secret(p) ? 1 : text(p).split(i.old).length - 1
        if (n !== 1) return no(n ? `That text occurs ${n} times. Give more of it.` : 'That text is not in the file.')
        const stop = await pass({ kind: 'write', path: i.path, text: `- ${i.old}\n+ ${i.new}` }); if (stop) return stop
        writeFileSync(p, text(p).replace(i.old, () => i.new))
        return ok('Changed.')
      }
      case 'run_command': {
        const stop = await pass({ kind: 'run', command: i.command, shell: SHELL === 'bash' ? 'bash' : 'powershell', cwd: run.folder, about: i.why }); if (stop) return stop
        return ok(await command(i.command, run.folder, signal))
      }
      case 'open_page': return ok(await page(i.url, run.ask, signal))
      case ASK.name: return ok((await run.ask({ kind: 'question', text: i.question, detail: i.detail ? String(i.detail) : undefined })).reason)
      case 'find_app_action': return ok(await run.desk!.find(i.words))
      default: {
        const input = typeof i.input === 'string' ? JSON.parse(i.input || '{}') : i.input ?? {}, act = run.desk!.act(i.action, input)
        if (typeof act === 'string') return no(act)
        const stop = await pass(act); if (stop) return stop
        return ok(await run.desk!.use(i.action, input))
      }
    }
  } catch (e) { return no(e instanceof Error ? e.message : 'It did not work.') }
}

/** the JSON in an answer, also when the model wrapped it in words */
export function unpack(t: string): unknown {
  for (const s of [t.trim(), t.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1], t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)]) if (s) try { const v = JSON.parse(s); if (v && typeof v === 'object') return v } catch { /* the next way */ }
  return undefined
}
export const fits = (v: any, shape: any) => !!v && (shape.required || []).every((k: string) => v[k] !== undefined)

export const own = (vault: Vault): Start => (plan: Plan, run: Run) => {
  const stop = new AbortController(), queue: string[] = [], id = run.session || newId(), file = join(home, 'talks', `${id}.json`)
  let over = false, busy = false, tongue: Tongue | undefined, retried = false
  const make = async (): Promise<Tongue> => {
    let talk: unknown[] = []
    if (run.session) try { talk = JSON.parse(readFileSync(file, 'utf8')) } catch { throw new Error('The earlier talk is gone.') }
    const key = vault.get(`plan:${plan.id}`) || '', list = specs(run)
    const { claudeApi } = await import('./tongue-claude'), { chatApi } = await import('./tongue-chat')
    return makerOf(plan.maker)?.id === 'anthropic' ? claudeApi(plan, key, run, list, talk) : chatApi(plan, key, run, list, talk)
  }
  const end = () => { over = true; stop.abort() }
  const loop = async () => {
    if (busy || over) return
    busy = true
    try {
      tongue ??= await make()
      for (let n = 0; !over; n++) {
        for (const q of queue.splice(0)) tongue.say(q)
        if (n >= 250) throw new Error('It took too many steps and was stopped.')
        const t = await tongue.next(stop.signal)
        if (over) return
        run.on({ t: 'spent', input: t.input, output: t.output, cached: t.cached, cost: t.cost })
        for (const q of t.searched || []) { const a = await run.ask({ kind: 'web', query: q }); if (!a.allow) throw new Error('This bot may not use the web.') }
        const note = (t.calls.length ? t.text || t.notes || '' : '').trim()
        if (note && !run.schema) run.on({ t: 'say', text: note })
        if (t.calls.length) {
          const out = []
          for (const c of t.calls) { const r = await step(c, run, stop.signal); if (over) return; out.push({ id: c.id, name: c.name, ...r }) }
          tongue.answer(out)
        }
        mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(tongue.talk))
        if (t.calls.length || queue.length) continue
        if (!run.schema) { busy = false; run.on({ t: 'say', text: t.text }); return run.on({ t: 'result', text: t.text }) }
        const data = unpack(t.text)
        if (fits(data, run.schema)) { busy = false; return run.on({ t: 'result', text: t.text, data }) }
        if (retried) throw new Error('The AI answered in a form Goons could not read.')
        retried = true
        tongue.say(`Answer with JSON alone, in exactly this form: ${JSON.stringify(run.schema)}`)
      }
    } catch (e) {
      if (over) return
      busy = false
      if (e instanceof Limit) run.on({ t: 'limit', until: e.until })
      else run.on({ t: 'error', text: e instanceof Error ? e.message : 'It stopped with an error.', signIn: e instanceof NoEntry })
      end()
    } finally { busy = false }
  }
  queue.push(run.brief)
  setTimeout(() => { run.on({ t: 'session', id }); void loop() }, 0)
  return { tell(t) { if (over) return; queue.push(t); void loop() }, stop: end }
}
