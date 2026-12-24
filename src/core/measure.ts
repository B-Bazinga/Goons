// What takes the space: sizes a folder or a whole drive in seconds, in a process of its own that ends right after.
import { statfsSync, statSync } from 'node:fs'
import { basename, dirname, join, parse } from 'node:path'
import { dlopen, FFIType, ptr } from 'bun:ffi'
import type { Hello, Item, Part } from './lister'
import { real, secret } from './paths'

const DEPTH = 5, THREADS = 4, LIMIT = 75000
interface Sizes { root: string; folders: [string, number, number][]; big: [string, number][]; closed: string[]; cut: boolean; took: number }

/** only Windows's own file system numbers its files so that two names of one file can be told */
function numbered(root: string): boolean {
  if (process.platform !== 'win32') return true
  const u = FFIType.u64, name = Buffer.alloc(64), k = dlopen('kernel32.dll', { GetVolumeInformationW: { args: [FFIType.ptr, u, FFIType.u32, u, u, u, FFIType.ptr, FFIType.u32], returns: FFIType.i32 } }).symbols
  return !!k.GetVolumeInformationW(ptr(Buffer.from(`${parse(root).root}\0`, 'utf16le')), 0n, 0, 0n, 0n, 0n, ptr(name), 32) && name.toString('utf16le').startsWith('NTFS')
}
const packed = !/(^|[\\/])bun(\.exe)?$/i.test(process.execPath)
async function sizes(root: string): Promise<Sizes> {
  const start = performance.now(), hello: Hello = { seen: new Int32Array(new SharedArrayBuffer(numbered(root) ? 4 << 20 : 0)), depth: DEPTH }
  const sums = new Map<string, [number, number]>(), closed: string[] = [], todo: Item[] = [[root, root, 0]]
  let big: [string, number][] = [], busy = 0, cut = false
  await new Promise<void>((done, fail) => {
    const idle: Worker[] = [], feed = () => {
      while (!cut && idle.length && todo.length) { busy++; idle.pop()!.postMessage(todo.splice(0, Math.max(1, Math.min(64, Math.ceil(todo.length / THREADS))))) }
      if (!busy && (cut || !todo.length)) done()
    }
    setTimeout(() => { cut = true }, LIMIT)
    for (let i = 0; i < THREADS; i++) {
      const w = new Worker(packed ? './core/lister.ts' : join(import.meta.dir, 'lister.ts'))
      w.onerror = (e) => fail(new Error(e.message))
      w.onmessage = ({ data }: { data: Part | 'up' }) => {
        if (data === 'up') w.postMessage(hello)
        else {
          busy--
          for (const [p, size, files] of data.sums) { const s = sums.get(p); if (s) { s[0] += size; s[1] += files } else sums.set(p, [size, files]) }
          big = [...big, ...data.big].sort((a, b) => b[1] - a[1]).slice(0, 40); closed.push(...data.closed); for (const x of data.rest) todo.push(x)
        }
        idle.push(w); feed()
      }
    }
  })
  // what lies in a folder also counts for the folders around it; the deepest go first
  const deep = (p: string) => p.split(/[\\/]/).filter(Boolean).length
  for (const [p, s] of [...sums].sort((a, b) => deep(b[0]) - deep(a[0]))) if (p !== root) { const up = sums.get(dirname(p)); if (up) { up[0] += s[0]; up[1] += s[1] } }
  const least = (sums.get(root)?.[0] || 0) / 500
  return { root, folders: [...sums].filter(([p, s]) => s[0] >= least || dirname(p) === root).map(([p, s]) => [p, ...s]), big, closed, cut, took: performance.now() - start }
}
/** this process was started only to measure */
export async function child(root: string) { await Bun.write(Bun.stdout, JSON.stringify(await sizes(root))) }

const G = 2 ** 30, much = (n: number) => (n >= G ? `${(n / G).toFixed(1)} GB` : n >= 2 ** 20 ? `${(n / 2 ** 20).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`)
const count = (n: number) => n.toLocaleString('en-US')
/** the answer for the bot. Of places with secrets it names the size, never what is inside. */
export function told(s: Sizes): string {
  const by = new Map<string, [string, number, number][]>(), [, all = 0, files = 0] = s.folders.find(([p]) => p === s.root) || []
  for (const f of s.folders) if (f[0] !== s.root) { const up = dirname(f[0]); by.set(up, [...(by.get(up) || []), f]) }
  const lines: string[] = [], show = (p: string, inner: number) => {
    const list = (by.get(p) || []).sort((a, b) => b[1] - a[1]), own = (s.folders.find(([x]) => x === p)?.[1] || 0) - list.reduce((n, x) => n + x[1], 0)
    const top = list.filter((x, i) => (inner ? i < 6 && x[1] >= all / 50 : i < 15 && x[1] > 0)), rest = list.length - top.length
    for (const [x, size] of top) { lines.push(`${'  '.repeat(inner)}- ${basename(x)}: ${much(size)}`); if (inner < 4 && size >= all / 25 && !secret(x)) show(x, inner + 1) }
    if (!inner && rest) lines.push(`- ${rest} smaller folders together: ${much(list.slice(top.length).reduce((n, x) => n + x[1], 0))}`)
    if (!inner || own >= all / 50) lines.push(`${'  '.repeat(inner)}- files directly in ${inner ? basename(p) : p}: ${much(Math.max(0, own))}`)
  }
  show(s.root, 0)
  const whole = parse(s.root).root === s.root, out: string[] = []
  let used = 0
  if (whole) { const d = statfsSync(s.root); used = (d.blocks - d.bfree) * d.bsize; out.push(`The drive ${s.root} has ${much(d.blocks * d.bsize)} in all: ${much(used)} used, ${much(d.bavail * d.bsize)} free.`) }
  out.push(`${s.root} holds ${much(all)} in ${count(files)} files, measured in ${(s.took / 1000).toFixed(1)} s. This is the space on the disk, in GB as Windows shows them; a file with several names counts once.${s.cut ? ' It took too long and was cut off, so every size here is a minimum. Measure the biggest folders on their own.' : ''}`, ...lines)
  const big = s.big.filter(([p]) => !secret(p)).slice(0, 12)
  if (big.length) out.push('The biggest files:', ...big.map(([p, n]) => `- ${p}: ${much(n)}`))
  if (s.closed.length) out.push(`Not counted: ${count(s.closed.length)} folders that Windows keeps closed, such as ${[...s.closed].sort((a, b) => a.length - b.length).filter((p) => !secret(p)).slice(0, 4).join(', ')}.`)
  if (whole && !s.cut && used > all) out.push(`The other ${much(used - all)} of the used space lie in closed folders and in what Windows keeps for itself.`)
  return out.join('\n')
}

/** how the tool is described to every AI */
export const MEASURE = { name: 'measure_folder', about: 'See what takes the space in a folder or on a whole drive, with everything inside: sizes of the biggest folders several levels deep, the biggest files, and for a drive also its total, used and free space. A whole drive takes seconds. Only looks, so nobody is asked.', path: 'The full path, for example C:\\ or C:\\Users' }

let last: Promise<unknown> = Promise.resolve()
/** Sizes one folder. One at a time, because two would only slow each other down. */
export function measure(path: string, folder: string, signal?: AbortSignal): Promise<string> {
  const mine = last.then(async () => {
    const root = real(path || '.', folder)
    if (!root || !statSync(root, { throwIfNoEntry: false })?.isDirectory()) throw new Error('There is no such folder.')
    signal?.throwIfAborted()
    const p = Bun.spawn([process.execPath, ...(packed ? [] : [join(import.meta.dir, '..', 'main.ts')])], { env: { ...process.env, GOONS_MEASURE: root }, stdout: 'pipe', stderr: 'pipe', stdin: 'ignore', cwd: dirname(process.execPath), signal, timeout: LIMIT + 10000 })
    const [text, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()])
    try { return told(JSON.parse(text)) } catch { throw new Error(signal?.aborted ? 'The job was stopped.' : `It could not be measured. ${err.trim().split('\n').pop() || ''}`) }
  })
  last = mine.catch(() => {})
  return mine
}
