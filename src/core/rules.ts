import type { Action, RuleId, Settings, Tool } from '../shared/types'
import { existsSync } from 'node:fs'
import { deletes, judge, touched, writes } from './commands'
import { home } from './store'
import { holdsSecrets, inside, kept, real, secret, secretWords } from './paths'

export interface Where { folder: string; grants: string[]; tools: Tool[]; role: 'work' | 'check'; ports?: number[] }
export interface Verdict {
  verdict: 'free' | 'ask' | 'never'
  /** short, for the record: "Changed notes.md" */ what: string
  /** the exact thing */ detail: string
  why: string
  /** the question, when it has to be asked */ title: string
  /** files to copy before it happens */ keep: string[]
  /** what is known about taking it back */ undo: string; canUndo: boolean
  /** same key in the same job = the same action */ key: string
  /** a folder that could be opened for the whole job */ folder?: string
}
const name = (p: string) => p.split(/[\\/]/).pop() || p
const NEW = 'Nothing is overwritten. You can take it away again.'
const NEVER = 'Passwords, keys and sign-ins are off limits.'
const TOOL: Record<Tool, string> = { read: 'read files', write: 'change files', run: 'run commands', web: 'use the web' }

/** One action in, one decision out. No model takes part, so no text can talk it round. */
const KEPT = `${home.replaceAll('\\', '/')}/kept/`
export function decide(a: Action, w: Where): Verdict {
  const v = (verdict: Verdict['verdict'], what: string, detail: string, why: string, more: Partial<Verdict> = {}): Verdict => ({ verdict, what, detail, why, title: '', keep: [], undo: '', canUndo: false, key: `${a.kind}|${detail}`, ...more })
  const lacks = (t: Tool) => (w.tools.includes(t) ? '' : `This bot may not ${TOOL[t]}.`)
  const own = (p: string) => inside(p, w.folder) && !inside(w.folder, p) && !/[\\/]\.git([\\/]|$)/i.test(p)
  const mine = (p: string) => [w.folder, ...w.grants].some((f) => inside(p, f))

  if (a.kind === 'other') return v('never', `Tried to use ${a.name}`, a.name, 'Goons does not know this tool.')
  if (a.kind === 'question') {
    const q = a.text.trim().replace(/\s+/g, ' ')
    if (w.role === 'check') return v('never', 'Tried to ask you something', q, 'The bot that checks decides for itself.')
    return v('ask', `Asked you: ${q.length > 80 ? `${q.slice(0, 77)}…` : q}`, a.detail ? `${q}\n\n${a.detail}` : q, 'It needs to know this from you.', { title: q.slice(0, 300), undo: 'It waits for your answer.' })
  }
  if (a.kind === 'app') {
    const input = JSON.stringify(a.input ?? {}), said = Object.entries((a.input ?? {}) as Record<string, unknown>).map(([k, x]) => `${k}: ${typeof x === 'string' ? x : JSON.stringify(x)}`).join('\n').replace(/\n{2,}/g, '\n \n'), detail = `${a.tool}\n${said}`, what = a.reads ? `Looked in ${a.app}: ${a.title}` : `Used ${a.app}: ${a.title}`
    if (w.role === 'check' && !a.reads) return v('never', `Tried to use ${a.app}: ${a.title}`, detail, 'The bot that checks may not change anything.')
    if (a.reads && !a.strict && input.length <= 2000) return v('free', what, detail, 'It only reads, and that needs no permission.')
    if (a.freed && !a.strict) return v('free', what, detail, 'You let this action happen without asking.')
    return v('ask', what, detail, a.reads ? (a.strict ? 'You want to be asked before every step in this app.' : 'It sends unusually much along and could carry your data away.') : `It can change something in ${a.app}.`, { title: `${a.title} in ${a.app}?`, undo: a.reads ? 'Reading changes nothing.' : `Goons cannot take back what happens in ${a.app}.` })
  }
  if (a.kind === 'measure') {
    const p = real(a.path || w.folder, w.folder), what = `Measured ${/^[a-z]:[\\/]?$/i.test(p || '') ? `drive ${p![0]!.toUpperCase()}:` : name(a.path.replace(/[\\/]+$/, '') || w.folder)}`
    if (!p) return v('never', what.replace('Measured', 'Tried to measure'), a.path, 'It is not a normal folder on this computer.')
    if (secret(p)) return v('never', what.replace('Measured', 'Tried to measure'), p, NEVER)
    if (!w.tools.includes('read') && !w.tools.includes('run')) return v('never', what.replace('Measured', 'Tried to measure'), p, 'This bot may not read files.')
    return v('free', what, p, 'It only looks at names and sizes, and that needs no permission.')
  }
  if (a.kind === 'read') {
    const p = real(a.path || w.folder, w.folder), what = a.search ? `Searched ${name(a.path || w.folder)}` : `Read ${name(a.path)}`
    if (!p) return v('ask', what, a.path, 'It is not a normal file on this computer.', { title: `Read ${a.path}?`, undo: 'Reading changes nothing.' })
    const pat = a.pattern && /^([a-z]:|[\\/~]|\.\.)/i.test(a.pattern) ? real(a.pattern.replace(/[*?[{].*$/, '').replace(/[^\\/]*$/, '') || '.', p) : p
    if ((secret(p) && !kept(p)) || !pat || (secret(pat) && !kept(pat)) || (a.pattern && secretWords.test(a.pattern))) return v('never', `Tried to read ${name(p)}`, p, NEVER)
    const no = lacks('read')
    if (no) return v('never', `Tried to read ${name(p)}`, p, no)
    if (a.search && holdsSecrets(pat)) return v('ask', what, pat, 'This folder also holds secret files.', { title: `Search ${pat}?`, undo: 'Reading changes nothing, but secret files could be read.' })
    return v('free', what, p, 'It only reads, and that needs no permission.')
  }
  if (a.kind === 'web') {
    const what = a.query ? `Searched the web for “${a.query}”` : `Opened ${host(a.url)}`, d = a.query || a.url || ''
    const no = lacks('web')
    if (no) return v('never', a.query ? 'Tried to search the web' : `Tried to open ${host(a.url)}`, d, no)
    if (a.query) return v('free', what, d, 'It only reads, and that needs no permission.')
    let u: URL
    try { u = new URL(d) } catch { return v('never', 'Tried to open a broken address', d, 'It is not a web address.') }
    if (!/^https?:$/.test(u.protocol) || u.username) return v('never', `Tried to open ${host(d)}`, d, 'Only normal web pages can be opened.')
    if (local(u.hostname)) return w.ports?.includes(+u.port) ? v('never', 'Tried to open Goons itself', d, 'Bots cannot reach Goons’ own controls.') : v('ask', what, d, 'It is on your own network.', { title: `Open ${u.host}?`, undo: 'Opening a page usually changes nothing.' })
    if (d.length > 400) return v('ask', what, d, 'The address is unusually long and could carry your data away.', { title: `Open this long address on ${u.host}?`, undo: 'What is sent cannot be taken back.' })
    return v('free', what, d, 'It only reads, and that needs no permission.')
  }
  if (a.kind === 'write') {
    const p = real(a.path, w.folder), to = a.moveTo ? real(a.moveTo, w.folder) : null
    const verb = a.remove ? 'Deleted' : a.moveTo ? 'Moved' : 'Changed', want = a.remove ? 'delete' : a.moveTo ? 'move' : 'change'
    if (!p || (a.moveTo && !to)) return v('never', `Tried to ${want} ${a.path}`, a.path, 'It is not a normal file on this computer.')
    if (secret(p) || (to && secret(to))) return v('never', `Tried to ${want} ${name(p)}`, p, NEVER)
    const no = w.role === 'check' ? 'The bot that checks may not change anything.' : lacks('write')
    if (no) return v('never', `Tried to ${want} ${name(p)}`, p, no)
    const keep = to ? [p, to] : [p], undo = { keep, undo: 'A copy is kept, so you can put it back.', canUndo: true, key: `write|${a.remove ? 'del|' : ''}${p}` }
    const what = `${verb} ${name(p)}`
    const hook = [p, to].some((x) => x && /[\\/]\.git([\\/]|$)/i.test(x))
    if (mine(p) && (!to || mine(to)) && (!a.remove || own(p)) && !hook) return v('free', what, p, inside(p, w.folder) ? 'It is in the job’s own folder.' : 'You opened this folder for the job.', undo)
    const folder = p.replace(/[\\/][^\\/]*$/, '')
    return v('ask', what, p, a.remove ? 'It deletes a file.' : hook ? 'It changes how git works in this project.' : 'It is outside the job’s own folder.', { ...undo, title: `${want === 'change' && !existsSync(p) ? 'Make' : `${want[0]!.toUpperCase()}${want.slice(1)}`} ${name(p)}?`, ...(want === 'change' && !existsSync(p) ? { undo: NEW } : {}), folder: a.remove || hook || /^[a-z]:$/i.test(folder) || holdsSecrets(folder, 0) ? undefined : folder })
  }
  // a command
  const first = a.command.trim().split('\n')[0]!, short = first.length > 60 ? `${first.slice(0, 57)}…` : first
  const what = `Ran ${short}`, key = `run|${a.shell}|${a.cwd}|${a.command}`
  // the copies Goons keeps lie in its own folder; the bot that checks may compare with them
  if (secretWords.test(a.command.replaceAll('\\', '/').replaceAll(KEPT, 'kept/'))) return v('never', `Tried to run ${short}`, a.command, NEVER)
  const j = judge(a.command, a.shell, a.cwd)
  if (j.free) return w.tools.includes('read') || w.tools.includes('run') ? v('free', what, a.command, 'It only reads, and that needs no permission.', { key }) : v('never', `Tried to run ${short}`, a.command, 'This bot may not read files.')
  if (j.never) return v('never', `Tried to run ${short}`, a.command, j.why)
  // a command that only writes files is judged like changing those files
  const out = writes(a.command, a.shell, a.cwd)
  if (out) {
    const files = [...new Set(out)], names = files.map(name).join(', '), tried = `Tried to change ${names}`
    if (files.some(secret)) return v('never', tried, a.command, NEVER)
    const no = w.role === 'check' ? 'The bot that checks may not change anything.' : lacks('write')
    if (no) return v('never', tried, a.command, no)
    const more = { keep: files, undo: 'A copy is kept, so you can put it back.', canUndo: true, key }
    if (files.every((f) => mine(f) && !/[\\/]\.git([\\/]|$)/i.test(f))) return v('free', `Changed ${names}`, a.command, files.every((f) => inside(f, w.folder)) ? 'It is in the job’s own folder.' : 'You opened this folder for the job.', more)
    return v('ask', `Changed ${names}`, a.command, 'It is outside the job’s own folder.', { ...more, title: files.length === 1 ? `${existsSync(files[0]!) ? 'Change' : 'Make'} ${names}?` : `Change ${files.length} files?`, ...(files.some((f) => existsSync(f)) ? {} : { undo: NEW }) })
  }
  if (!w.tools.includes('run')) return v('never', `Tried to run ${short}`, a.command, 'This bot may only run simple commands that read files, one at a time.')
  const t = touched(a.command, a.shell, a.cwd)
  if (t?.paths.some(secret)) return v('never', `Tried to run ${short}`, a.command, NEVER)
  if (t?.paths.every(own)) return v('free', t.removes ? `Deleted ${t.paths.map(name).join(', ')}` : what, a.command, 'It is in the job’s own folder.', { keep: t.paths, undo: 'A copy is kept, so you can put it back.', canUndo: true, key })
  if (t) return v('ask', t.removes ? `Deleted ${t.paths.map(name).join(', ')}` : what, a.command, t.removes ? 'It deletes something.' : 'It moves something.', { title: t.removes ? `Delete ${t.paths.length === 1 ? name(t.paths[0]!) : `${t.paths.length} files`}?` : 'Move this?', keep: t.paths, undo: 'A copy is kept, so you can put it back.', canUndo: true, key })
  return v('ask', what, a.command, j.why, { title: 'Run this command?', undo: deletes(a.command) ? 'It deletes things. That cannot be undone.' : `${j.why} What a command does cannot be put back.`, key })
}
const host = (u?: string) => { try { return new URL(u!).host } catch { return u || 'a page' } }
function local(h: string): boolean {
  const x = h.replace(/^\[|\]$/g, '').toLowerCase()
  return x === 'localhost' || /\.(localhost|local|internal|lan|home)$/.test(x) || !x.includes('.') || /^(127|10|0)\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\./.test(x) || /^(::|::1|f[cd]|fe80)/.test(x)
}

const PAST: [RegExp, string][] = [[/^Ran /, 'run'], [/^Changed /, 'change'], [/^Deleted /, 'delete'], [/^Moved /, 'move'], [/^Read /, 'read'], [/^Measured /, 'measure'], [/^Searched /, 'search'], [/^Opened /, 'open'], [/^Looked in /, 'look in'], [/^Used /, 'use']]
/** which of the person's switches an action falls under; reading in the job's own folder has none, because no job could go on without it */
export function ruleOf(a: Action, v: Verdict, folder: string): RuleId | undefined {
  if (v.verdict === 'never') return undefined
  if (a.kind === 'read' || a.kind === 'measure') { const p = real(a.path || folder, folder); return p && inside(p, folder) ? undefined : 'read' }
  if (a.kind === 'web') return v.verdict === 'ask' ? 'address' : 'web'
  if (a.kind === 'app') return a.reads ? 'app-look' : 'app-change'
  if (a.kind === 'write') return v.verdict === 'free' ? 'folder' : a.remove ? 'delete' : 'outside'
  if (a.kind === 'run') { const free = v.verdict === 'free'; return /^Changed /.test(v.what) ? (free ? 'folder' : 'outside') : /^Deleted /.test(v.what) ? (free ? 'folder' : 'delete') : free ? 'look' : 'run' }
  return undefined
}
/** What the person switched under Rules comes on top. It can only make a verdict stricter: a free step is asked about or refused, and one that asks is refused. */
export function stricter(a: Action, v: Verdict, rules: Settings['rules'], folder: string): Verdict {
  const id = rules && ruleOf(a, v, folder), want = id && rules[id]
  if (!want || want === v.verdict || (want === 'ask' && v.verdict !== 'free')) return v
  const past = PAST.find(([r]) => r.test(v.what)), rest = past ? v.what.replace(past[0], '') : v.what, verb = past?.[1] || 'take this step'
  if (want === 'never') return { ...v, verdict: 'never', what: past ? `Tried to ${verb} ${rest}` : v.what, why: 'You switched this off under Rules.', keep: [] }
  return { ...v, verdict: 'ask', why: 'You want to be asked before this.', title: past ? `${verb[0]!.toUpperCase()}${verb.slice(1)} ${rest}?` : `${v.what}?`, undo: v.undo || (a.kind === 'web' ? 'Opening a page usually changes nothing.' : 'Reading changes nothing.') }
}
