import { dlopen, FFIType, JSCallback, ptr } from 'bun:ffi'

/** The small mark beside the clock, in a thread of its own: it opens Goons, tells what happened, and is where Goons is ended.
 * Windows wants somebody to fetch its messages all the time, and an open menu holds everything up, so the bots' process must not do it itself. */
declare const self: Worker
export type FromTray = { t: 'open'; room?: string } | { t: 'quit' } | { t: 'up' }
export type ToTray = { t: 'say'; title: string; text: string; room: string } | { t: 'tip'; text: string } | { t: 'end' }

const p = FFIType.ptr, u = FFIType.u32, h = FFIType.u64, i = FFIType.i32
const user = dlopen('user32.dll', {
  RegisterClassExW: { args: [p], returns: FFIType.u16 }, CreateWindowExW: { args: [u, p, p, u, i, i, i, i, h, h, h, h], returns: h }, DefWindowProcW: { args: [h, u, h, h], returns: h },
  PeekMessageW: { args: [p, h, u, u, u], returns: i }, TranslateMessage: { args: [p], returns: i }, DispatchMessageW: { args: [p], returns: h },
  PrivateExtractIconsW: { args: [p, i, i, i, p, p, u, u], returns: u }, GetDpiForSystem: { args: [], returns: u }, SetThreadDpiAwarenessContext: { args: [FFIType.i64], returns: h },
  CreatePopupMenu: { args: [], returns: h }, AppendMenuW: { args: [h, u, h, p], returns: i }, TrackPopupMenu: { args: [h, u, i, i, i, h, h], returns: i }, DestroyMenu: { args: [h], returns: i },
  SetForegroundWindow: { args: [h], returns: i }, AllowSetForegroundWindow: { args: [u], returns: i }, GetCursorPos: { args: [p], returns: i }, PostMessageW: { args: [h, u, h, h], returns: i }, RegisterWindowMessageW: { args: [p], returns: u },
}).symbols
const shell = dlopen('shell32.dll', { Shell_NotifyIconW: { args: [u, p], returns: i } }).symbols
const wide = (s: string) => Buffer.from(`${s}\0`, 'utf16le')
const CALL = 0x8001, post = (m: FromTray) => self.postMessage(m)

// without this Windows says the screen has 96 dots an inch, and stretches a small icon until it is soft
user.SetThreadDpiAwarenessContext(-4)
const large = new BigUint64Array(1), small = new BigUint64Array(1), dpi = user.GetDpiForSystem() || 96
for (const [at, size] of [[small, 16], [large, 32]] as const) { const z = Math.round((size * dpi) / 96); user.PrivateExtractIconsW(ptr(wide(process.execPath)), 0, z, z, ptr(at), ptr(new Uint32Array(1)), 1, 0) }
let tip = 'Goons', room = '', open = false, over = false, win = 0n
/** the block of memory Windows wants for everything about the mark */
function mark(what: number, flags: number, say?: { title: string; text: string }) {
  const b = Buffer.alloc(976), text = (at: number, max: number, s: string) => { b.write(s.slice(0, max - 1), at, 'utf16le') }
  b.writeUInt32LE(976, 0); b.writeBigUInt64LE(win, 8); b.writeUInt32LE(1, 16); b.writeUInt32LE(flags, 20); b.writeUInt32LE(CALL, 24); b.writeBigUInt64LE(small[0] || large[0]!, 32)
  text(40, 128, tip)
  if (say) { text(304, 256, say.text || ' '); text(820, 64, say.title); b.writeUInt32LE(0x24, 948); b.writeBigUInt64LE(large[0]!, 968) } else b.writeUInt32LE(4, 816)
  return shell.Shell_NotifyIconW(what, ptr(b))
}
const add = () => { mark(0, 7 | 0x80); mark(4, 0) }
function menu() {
  if (open) return
  open = true
  const m = user.CreatePopupMenu(), at = new Int32Array(2)
  const line = (id: number, s: string, flags = 0) => user.AppendMenuW(m, flags, BigInt(id), ptr(wide(s)))
  line(1, 'Open Goons'); line(0, tip.replace(/^Goons[:.]? ?/, '') || 'All quiet', 1); line(0, '', 0x800); line(2, 'Quit Goons')
  user.GetCursorPos(ptr(at)); user.SetForegroundWindow(win)
  const n = user.TrackPopupMenu(m, 0x100 | 0x20, at[0]!, at[1]!, 0, win, 0n)
  user.PostMessageW(win, 0, 0n, 0n); user.DestroyMenu(m); open = false
  if (n === 1) { user.AllowSetForegroundWindow(0xffffffff); post({ t: 'open' }) }
  if (n === 2) post({ t: 'quit' })
}
const again = user.RegisterWindowMessageW(ptr(wide('TaskbarCreated')))
const proc = new JSCallback((w: bigint, m: number, a: bigint, b: bigint) => {
  if (m === CALL) {
    const what = Number(BigInt(b) & 0xffffn)
    if (what === 0x400 || what === 0x401) { user.AllowSetForegroundWindow(0xffffffff); post({ t: 'open' }) } // a click, or Enter
    else if (what === 0x7b) setTimeout(menu, 0) // the right button
    else if (what === 0x405) { user.AllowSetForegroundWindow(0xffffffff); post({ t: 'open', room }) } // the note itself
    return 0n
  }
  if (m === again) add() // Windows started its bar again
  return user.DefWindowProcW(w, m, a, b)
}, { args: [h, u, h, h], returns: h })

const name = wide('GoonsTray'), cls = Buffer.alloc(80)
cls.writeUInt32LE(80, 0); cls.writeBigUInt64LE(BigInt(proc.ptr as unknown as number), 8); cls.writeBigUInt64LE(BigInt(ptr(name)), 64)
user.RegisterClassExW(ptr(cls))
win = BigInt(user.CreateWindowExW(0, ptr(name), ptr(wide('Goons')), 0, 0, 0, 0, 0, 0n, 0n, 0n, 0n))
if (win) { add(); post({ t: 'up' }) }
self.onmessage = (e: MessageEvent<ToTray>) => {
  const m = e.data
  if (m.t === 'say') { room = m.room; mark(1, 0x10, m) }
  else if (m.t === 'tip') { if (tip !== m.text) { tip = m.text; mark(1, 4 | 0x80) } }
  else { over = true; mark(2, 0); process.exit() }
}
const msg = Buffer.alloc(48)
const pump = setInterval(() => { if (over) return clearInterval(pump); while (user.PeekMessageW(ptr(msg), 0n, 0, 0, 1)) { user.TranslateMessage(ptr(msg)); user.DispatchMessageW(ptr(msg)) } }, 60)
