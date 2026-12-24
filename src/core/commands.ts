import { existsSync } from 'node:fs'
import { holdsSecrets, kept, real, secret } from './paths'

export type Shell = 'bash' | 'powershell'
export interface Parsed { parts: string[][]; /** files that `>` writes to */ to: string[] }
/** Reads a command word by word. null means: not fully understood, so a person decides. */
export function parse(command: string, shell: Shell): Parsed | null {
  const parts: string[][] = [[]], to: string[] = [], ps = shell === 'powershell'
  let word = '', has = false, target = false
  const c = command.trim().replace(/\r\n/g, '\n')
  const end = () => { if (has) { if (target) to.push(word); else parts[parts.length - 1]!.push(word); target = false } word = ''; has = false }
  const next = () => { end(); if (target) return false; parts.push([]); return true }
  for (let i = 0; i < c.length; i++) {
    const ch = c[i]!, two = c.slice(i, i + 2)
    // in PowerShell a line that begins with quoted text only prints it
    if (ps && !has && !target && !parts[parts.length - 1]!.length && (ch === "'" || ch === '"' || two === "@'" || two === '@"')) parts[parts.length - 1]!.push('write-output')
    if (ch === "'") {
      let j = i
      for (;;) { j = c.indexOf("'", j + 1); if (j < 0) return null; if (ps && c[j + 1] === "'") { j++; continue } break }
      word += ps ? c.slice(i + 1, j).replaceAll("''", "'") : c.slice(i + 1, j); has = true; i = j
    } else if (ch === '"') {
      has = true
      for (i++; c[i] !== '"'; i++) {
        if (i >= c.length || c[i] === '$') return null
        if (c[i] === '`') { if (!ps || !/[ntr0"'`$]/.test(c[i + 1] || '')) return null; i++; word += c[i] === 'n' ? '\n' : c[i]; continue }
        if (!ps && c[i] === '\\' && /["\\$`]/.test(c[i + 1] || '')) i++
        word += c[i]
      }
    } else if (ps && (two === "@'" || two === '@"')) {
      const j = c.indexOf(`\n${two[1]}@`, i)
      if (j < 0 || c[i + 2] !== '\n') return null
      const body = c.slice(i + 3, Math.max(i + 3, j))
      if (two === '@"' && /[$`]/.test(body)) return null
      word += body; has = true; i = j + 2
    } else if (ps && two === '@(') {
      // a list of plain words, nothing that could run
      const m = /^@\((?:\s|,|\d+|'(?:[^']|'')*'|"[^"$`]*")*\)/.exec(c.slice(i))
      if (!m) return null
      word += '(list)'; has = true; i += m[0].length - 1
    } else if (ch === '\\' && !ps) return null
    else if ('`$(){}<'.includes(ch) || ('@#%^!'.includes(ch) && !has)) return null
    else if (ch === '>') {
      const m = /^>(&1|&2|\s*\/dev\/null|\s*\$null)(?=\s|$|[;|&])/.exec(c.slice(i))
      if (/^[12]$/.test(word)) { word = ''; has = false }
      if (m) { i += m[0].length - 1; continue }
      if (target || c[i + 1] === '&' || c[i + 1] === '|') return null
      end(); target = true
      if (c[i + 1] === '>') i++
    } else if (two === '&&' || two === '||') { if (!next()) return null; i++ }
    else if (ch === '|' || ch === ';' || ch === '\n') { if (!next()) return null }
    else if (ch === '&') return null
    else if (/\s/.test(ch)) end()
    else { word += ch; has = true }
  }
  end()
  const full = parts.filter((p) => p.length)
  return full.length && !target ? { parts: full, to } : null
}
export function split(command: string, shell: Shell): string[][] | null { const p = parse(command, shell); return p && !p.to.length ? p.parts : null }
/** the words of a line as a Unix shell would hand them on, whatever they contain */
export function shellWords(line: string): string[] {
  const out: string[] = []
  let w = '', has = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!
    if (c === "'") { const j = line.indexOf("'", i + 1); w += line.slice(i + 1, j < 0 ? undefined : j); has = true; i = j < 0 ? line.length : j }
    else if (c === '"') { has = true; for (i++; i < line.length && line[i] !== '"'; i++) { if (line[i] === '\\' && /["\\$`]/.test(line[i + 1] || '')) i++; w += line[i] } }
    else if (c === '\\' && i + 1 < line.length) { w += line[++i]; has = true }
    else if (/\s/.test(c)) { if (has) out.push(w); w = ''; has = false }
    else { w += c; has = true }
  }
  if (has) out.push(w)
  return out
}

const VERSION = /^(-v|-V|--version)$/
/** programs that only read, and the options that would make them do more */
const READS: Record<string, RegExp | null> = {
  ls: null, dir: null, od: null, xxd: /^-r/, hexdump: null, cat: null, head: null, tail: /^(-f|-F|--follow)/, wc: null, grep: null, pwd: null, echo: null, printf: null, cut: null, stat: null, du: null, df: null, date: /^(-s|--set)/, which: null, where: null, file: /^(-C|--compile)/, diff: null, basename: null, dirname: null, realpath: null, true: null, cd: null, tr: null, nl: null, md5sum: null, sha256sum: null, cmp: null, column: null, seq: null,
  tree: /^-o/, sort: /^(-o|--output|--compress|-T)/, rg: /^(--pre|--hostname-bin|--search-zip|-z)/, find: /^-(exec|execdir|ok|okdir|delete|fprint|fprintf|fls|fprint0)$/, uniq: null,
}
const PS: Record<string, string> = { 'get-content': 'cat', gc: 'cat', type: 'cat', 'get-childitem': 'ls', gci: 'ls', 'get-item': 'stat', 'test-path': 'stat', 'select-string': 'grep', sls: 'grep', 'get-location': 'pwd', gl: 'pwd', 'measure-object': 'wc', measure: 'wc', 'select-object': 'cut', select: 'cut', 'sort-object': 'nl', 'write-output': 'echo', 'write-host': 'echo', 'get-filehash': 'md5sum', 'format-table': 'cut', 'format-list': 'cut', 'out-string': 'cut', 'convertfrom-json': 'cut', 'resolve-path': 'realpath', 'split-path': 'basename', 'get-acl': 'stat', 'group-object': 'cut', 'get-date': 'date', 'set-location': 'cd', sort: 'nl' }
/** programs that only show facts about this computer, and what they may be given */
const plain = (a: string[]) => !a.length
const FACTS = new Set(['logicaldisk', 'volume', 'diskdrive', 'partition', 'os', 'operatingsystem', 'cpu', 'processor', 'memorychip', 'physicalmemory', 'computersystem', 'bios'])
/** switches that reach another computer, and values that can show passwords given to a program */
const far = (a: string[]) => a.some((x) => /^-(c(o|omp.*|im.*|red.*)?|n|asjob)$/i.test(x) || /commandline|startinfo|environment|^\*$/i.test(x))
const SHOWS: Record<string, (a: string[]) => boolean> = {
  hostname: plain, systeminfo: plain, tasklist: plain, uptime: plain, nproc: plain, free: (a) => a.every((x) => /^-[bkmgh]$/.test(x)), uname: (a) => a.every((x) => /^-[a-z]$/.test(x)),
  // `wmic … get` reads; every switch that starts with / can load or write something, so none is let through
  wmic: (a) => FACTS.has((a[0] || '').toLowerCase()) && (a[1]?.toLowerCase() === 'get' || (a[1]?.toLowerCase() === 'where' && a[3]?.toLowerCase() === 'get')) && !a.some((x) => /^\/|^(call|create|delete|set|assoc)$/i.test(x)),
}
const SHOWS_PS: Record<string, (a: string[]) => boolean> = {
  'get-psdrive': (a) => !far(a), 'get-volume': (a) => !far(a), 'get-disk': (a) => !far(a), 'get-physicaldisk': (a) => !far(a), 'get-partition': (a) => !far(a), 'get-service': (a) => !far(a), 'get-process': (a) => !far(a), 'get-uptime': (a) => !far(a),
  'get-ciminstance': (a) => !far(a) && a.some((x, i) => (i === 0 || /^-classname$/i.test(a[i - 1]!)) && FACTS.has(x.toLowerCase().replace(/^win32_/, ''))) && !a.some((x) => /^-(query|namespace|resourceuri|inputobject)$/i.test(x)),
}
const GIT = new Set(['status', 'log', 'diff', 'show', 'ls-files', 'rev-parse', 'blame', 'shortlog', 'describe'])
const DEEP = new Set(['rg', 'find', 'tree', 'grep'])
// `du` goes through whole drives too, but it only shows sizes and names
/** a line made only of these shows names, sizes and dates, never what is in a file */
const NAMES = new Set(['ls', 'dir', 'tree', 'get-childitem', 'gci', 'pwd', 'get-location', 'select-object', 'sort-object', 'format-table', 'measure-object'])
export type Reach = { free: true } | { free: false; never?: boolean; why: string }

/** Does this command only read, and only what a bot may read? */
export function judge(command: string, shell: Shell, cwd: string, parts = split(command, shell)): Reach {
  if (!parts) return { free: false, why: 'It does several things at once, more than Goons can check.' }
  if (parts.some((x) => /^(get-process|get-service)$/i.test(x[0]!)) && parts.some((x) => far(x.slice(1)))) return { free: false, why: 'It can show how programs were started, and that can hold passwords.' }
  let here: string | null = cwd
  const names = parts.every((x) => NAMES.has(x[0]!.toLowerCase())), risky = (folder: string, depth?: number) => !names && holdsSecrets(folder, depth)
  for (const part of parts) {
    // `timeout 60 du …` is `du …` with a time limit
    const [first, ...raw] = shell === 'bash' && part[0] === 'timeout' && /^\d+[sm]?$/.test(part[1] || '') && part.length > 2 ? part.slice(2) : part
    // PowerShell writes lists with commas
    const args = shell === 'powershell' ? raw.flatMap((a) => a.split(',')).filter(Boolean) : raw
    let p = first!.toLowerCase().replace(/\.exe$/, '')
    if (args.length === 1 && VERSION.test(args[0]!) && /^[a-z0-9+-]+$/.test(p)) continue
    if (shell === 'powershell' && PS[p]) p = PS[p]!
    const shows = SHOWS[p] || (shell === 'powershell' ? SHOWS_PS[p] : undefined)
    if (shows) { if (shows(args)) continue; return { free: false, why: 'It may do more than show facts about this computer.' } }
    if (p === 'git') {
      const sub = args[0] || ''
      if (!GIT.has(sub) || args.some((a) => /^(-c$|-C|--output|--ext-diff|--textconv|--exec|--git-dir|--work-tree|-O)/.test(a))) return { free: false, why: 'It can change the project’s history.' }
    } else if (!(p in READS)) return { free: false, why: 'It starts a program.' }
    const bad = READS[p]
    if (bad && args.some((a) => bad.test(a))) return { free: false, why: 'It does more than read.' }
    if (p === 'uniq' && args.filter((a) => !a.startsWith('-')).length > 1) return { free: false, why: 'It writes a file.' }
    if (['echo', 'printf', 'pwd', 'true', 'seq'].includes(p)) continue
    if (!here) return { free: false, why: 'Goons cannot tell which folder it reads.' }
    let target = false
    for (const a of args) {
      const v = /^-/.test(a) ? (a.split(/[=:]/).slice(1).join('=') || '') : a
      if (!v) continue
      const glob = v.search(/[*?[]/)
      const place = real(glob >= 0 ? v.slice(0, glob).replace(/[^\\/]*$/, '') || '.' : v, here)
      if (!place) return { free: false, why: 'It reaches outside this computer’s normal files.' }
      if (secret(place) && !kept(place)) return { free: false, never: true, why: `Passwords, keys and sign-ins are off limits.${parts.length > 1 ? ' The rest of the line is fine in steps of its own.' : ''}` }
      if (glob >= 0 && risky(place, 1)) return { free: false, why: 'That folder also holds secret files.' }
      if (/[\\/]/.test(v) || v === '..' || v === '.') target = true
      if (/[\\/.]/.test(v) && (DEEP.has(p) || (p !== 'du' && args.some((x) => /^-\w*r|^--recursive/i.test(x)))) && risky(place)) return { free: false, why: 'That folder also holds secret files.' }
      if (p === 'cd') here = place
    }
    if (p === 'cd' && !args.length) here = null
    if (!target && here && (DEEP.has(p) || (p !== 'du' && args.some((x) => /^-\w*r|^--recursive/i.test(x)))) && risky(here)) return { free: false, why: 'That folder also holds secret files.' }
  }
  return { free: true }
}

const REMOVE = new Set(['rm', 'del', 'erase', 'rmdir', 'rd', 'remove-item', 'ri', 'unlink'])
const MOVE = new Set(['mv', 'move', 'move-item', 'mi', 'ren', 'rename-item'])
/** What a delete or move command touches, when that can be read for certain. */
export function touched(command: string, shell: Shell, cwd: string): { removes: boolean; paths: string[] } | null {
  const parts = split(command, shell)
  if (parts?.length !== 1) return null
  const [p, ...args] = parts[0]!
  const name = p!.toLowerCase()
  if (!REMOVE.has(name) && !MOVE.has(name)) return null
  const paths = args.filter((a) => !a.startsWith('-') && !(shell === 'powershell' && /^(silentlycontinue|stop)$/i.test(a)))
  if (!paths.length || paths.some((a) => /[*?[]/.test(a))) return null
  if (shell === 'powershell' && paths.some((a) => a.includes(','))) return null
  const all = paths.map((a) => real(a, cwd))
  return all.every((x) => x && (existsSync(x) || MOVE.has(name))) ? { removes: REMOVE.has(name), paths: all as string[] } : null
}
export const deletes = (command: string) => /(^|[\s;&|(])(rm|del|erase|rmdir|rd|remove-item|ri|unlink|shred|format|truncate|git\s+clean|git\s+reset|drop\s+table)(\s|$)/i.test(command)

const PS_WRITE: Record<string, 'content' | 'item'> = { 'set-content': 'content', sc: 'content', 'add-content': 'content', ac: 'content', 'out-file': 'content', 'new-item': 'item', ni: 'item' }
/** The files a command writes, when all it does is read, print and write files with known names. */
export function writes(command: string, shell: Shell, cwd: string): string[] | null {
  const p = parse(command, shell)
  if (!p) return null
  const out = [...p.to], rest: string[][] = []
  for (const [first, ...args] of p.parts) {
    const name = first!.toLowerCase()
    if (name === 'cd' || name === 'set-location') return null // names after it mean something else
    if (shell === 'bash' && (name === 'touch' || name === 'mkdir' || name === 'tee')) {
      if (args.some((a) => a.startsWith('-') && !['-p', '-a'].includes(a))) return null
      out.push(...args.filter((a) => !a.startsWith('-')))
    } else if (shell === 'powershell' && (name === 'mkdir' || name === 'md')) out.push(...args.filter((a) => !/^-(force|p)$/i.test(a)))
    else if (shell === 'powershell' && PS_WRITE[name]) {
      const free: string[] = []
      let path = '', type = ''
      for (let i = 0; i < args.length; i++) {
        const a = args[i]!.toLowerCase()
        if (['-literalpath', '-path', '-filepath'].includes(a)) path = args[++i] || ''
        else if (['-value', '-encoding', '-inputobject', '-width'].includes(a)) i++
        else if (a === '-itemtype' || a === '-type') type = (args[++i] || '').toLowerCase()
        else if (['-nonewline', '-force', '-append', '-passthru', '-confirm:$false'].includes(a)) continue
        else if (a.startsWith('-')) return null
        else free.push(args[i]!)
      }
      path ||= free[0] || ''
      if (!path || path.includes(',') || (type && type !== 'file' && type !== 'directory')) return null
      out.push(path)
    } else rest.push([first!, ...args])
  }
  if (!out.length || (rest.length && !judge(command, shell, cwd, rest).free)) return null
  const places = out.map((o) => (/[*?[]/.test(o) ? null : real(o, cwd)))
  return places.every(Boolean) ? (places as string[]) : null
}
