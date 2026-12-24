import { dlopen, FFIType, ptr } from 'bun:ffi'
import { readFileSync, writeFileSync } from 'node:fs'

export interface Box { left: number; top: number; right: number; bottom: number }

/** A window that lies fully inside the free part of the screen: where it was left, or in the middle the first time. */
export function fit(free: Box, scale: number, was?: Box): Box {
  const wide = free.right - free.left, high = free.bottom - free.top, gap = Math.round(16 * scale)
  const w = Math.min(was ? was.right - was.left : Math.round(1440 * scale), was ? wide : wide - gap * 2), h = Math.min(was ? was.bottom - was.top : Math.round(900 * scale), was ? high : high - gap * 2)
  const left = was ? Math.min(Math.max(was.left, free.left), free.right - w) : free.left + Math.round((wide - w) / 2), top = was ? Math.min(Math.max(was.top, free.top), free.bottom - h) : free.top + Math.round((high - h) / 2)
  return { left, top, right: left + w, bottom: top + h }
}

/** Puts the window in its place and returns what remembers the place. `file` keeps it between starts. */
export function settle(at: Parameters<typeof ptr>[0] | unknown, scale: number, file: string): () => void {
  const { symbols: u } = dlopen('user32.dll', {
    GetWindowPlacement: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.i32 }, SetWindowPlacement: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.i32 },
    MonitorFromRect: { args: [FFIType.ptr, FFIType.u32], returns: FFIType.ptr }, GetMonitorInfoW: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.i32 },
  })
  const box = (a: Int32Array, i: number): Box => ({ left: a[i]!, top: a[i + 1]!, right: a[i + 2]!, bottom: a[i + 3]! }), list = (b: Box) => [b.left, b.top, b.right, b.bottom]
  // length, flags, how it is shown, two corners for small and full, then the place itself
  const now = () => { const p = new Int32Array(11); p[0] = 44; u.GetWindowPlacement(at as never, ptr(p)); return p }
  let was: (Box & { full?: boolean }) | undefined
  try { const r = JSON.parse(readFileSync(file, 'utf8')); if (['left', 'top', 'right', 'bottom'].every((k) => Number.isInteger(r[k])) && r.right - r.left > 300 && r.bottom - r.top > 200) was = r } catch { /* the first time */ }
  const p = now(), info = new Int32Array(10); info[0] = 40
  if (!u.GetMonitorInfoW(u.MonitorFromRect(ptr(new Int32Array(list(was || box(p, 7)))), was ? 2 : 1) as never, ptr(info))) return () => {}
  // a place is counted from the free part of the screen, not from its corner
  const dx = info[5]! - info[1]!, dy = info[6]! - info[2]!, b = fit(box(info, 5), scale, was && { left: was.left + dx, top: was.top + dy, right: was.right + dx, bottom: was.bottom + dy })
  p.set([b.left - dx, b.top - dy, b.right - dx, b.bottom - dy], 7); p[1] = 0; p[2] = was?.full ? 3 : 1
  u.SetWindowPlacement(at as never, ptr(p))
  let last = ''
  return () => { const n = now(), s = JSON.stringify({ ...box(n, 7), full: n[2] === 3 || (n[2] === 2 && (n[1]! & 2) > 0) }); if (s === last) return; last = s; try { writeFileSync(file, s) } catch { /* then it opens in the middle next time */ } }
}
