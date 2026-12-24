// One thread of the measuring process: goes through folders and adds up what their files take on the disk.
import { lstatSync, readdirSync } from 'node:fs'
import { dlopen, FFIType, ptr } from 'bun:ffi'

declare const self: { onmessage: (e: { data: Hello | Item[] }) => void; postMessage: (m: unknown) => void }
/** a folder to go through, the folder its size counts for, and how deep it lies */
export type Item = [path: string, counts: string, depth: number]
export interface Hello { seen: Int32Array; depth: number }
export interface Part { sums: [string, number, number][]; big: [string, number][]; closed: string[]; rest: Item[] }

const win = process.platform === 'win32', N = 65536, SLICE = 60
const k = win ? dlopen('kernel32.dll', {
  CreateFileW: { args: [FFIType.ptr, FFIType.u32, FFIType.u32, FFIType.u64, FFIType.u32, FFIType.u32, FFIType.u64], returns: FFIType.i64_fast },
  GetFileInformationByHandleEx: { args: [FFIType.i64_fast, FFIType.i32, FFIType.ptr, FFIType.u32], returns: FFIType.i32 }, CloseHandle: { args: [FFIType.i64_fast], returns: FFIType.i32 },
}).symbols : undefined
const buf = Buffer.alloc(N), at = win ? ptr(buf) : undefined, v = new DataView(buf.buffer, buf.byteOffset, N)
let seen: Int32Array = new Int32Array(0), depth = 0
/** true when this file was already counted under another name */
const twice = (id: number) => id < seen.length * 32 && !!(Atomics.or(seen, id >>> 5, 1 << (id & 31)) & (1 << (id & 31)))

/** Windows hands over 64 KB of entries at a time, with sizes, so no file has to be opened. */
function list(dir: string, folder: (name: string) => void, file: (name: string, size: number) => void): boolean {
  if (!k) {
    try { for (const e of readdirSync(dir, { withFileTypes: true })) { if (e.isDirectory()) folder(e.name); else if (e.isFile()) { const s = lstatSync(`${dir}/${e.name}`, { throwIfNoEntry: false }); if (s && !(s.nlink > 1 && twice(s.ino))) file(e.name, s.blocks * 512) } } } catch { return false }
    return true
  }
  // may list, shares everything, follows no link
  const h = Number(k.CreateFileW(ptr(Buffer.from(`\\\\?\\${dir}\0`, 'utf16le')), 1, 7, 0n, 3, 0x02200000, 0n))
  if (h === -1) return false
  while (k.GetFileInformationByHandleEx(h, 10, at!, N)) for (let o = 0, next = -1; next; o += next) {
    next = v.getUint32(o, true)
    const a = v.getUint32(o + 56, true), name = () => buf.toString('utf16le', o + 104, o + 104 + v.getUint32(o + 60, true))
    if (a & 16) {
      // a link to another place is counted there, not here
      if (a & 1024 && v.getUint32(o + 64, true) & 0x20000000) continue
      const n = name(); if (n !== '.' && n !== '..') folder(n)
    } else if (v.getUint16(o + 100, true) || !twice(v.getUint32(o + 96, true))) file(name(), v.getUint32(o + 52, true) * 4294967296 + v.getUint32(o + 48, true))
  }
  k.CloseHandle(h)
  return true
}

if (!Bun.isMainThread) {
  self.onmessage = ({ data }) => {
    if (!Array.isArray(data)) { seen = data.seen; depth = data.depth; return }
    const end = performance.now() + SLICE, sums = new Map<string, [number, number]>(), closed: string[] = [], sep = win ? '\\' : '/'
    let big: [string, number][] = [], least = 0
    while (data.length && performance.now() < end) {
      const [dir, counts, d] = data.pop()!, base = dir.endsWith(sep) ? dir : dir + sep, sum = sums.get(counts) || [0, 0]
      sums.set(counts, sum)
      if (!list(dir, (n) => { const p = base + n; data.push([p, d < depth ? p : counts, d + 1]) }, (n, size) => {
        sum[0] += size; sum[1]++
        if (size > least) { big.push([base + n, size]); if (big.length > 200) { big = big.sort((a, b) => b[1] - a[1]).slice(0, 40); least = big.at(-1)![1] } }
      })) closed.push(dir)
    }
    self.postMessage({ sums: [...sums].map(([p, s]) => [p, ...s]), big: big.sort((a, b) => b[1] - a[1]).slice(0, 40), closed, rest: data } satisfies Part)
  }
  self.postMessage('up')
}
