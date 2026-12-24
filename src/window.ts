import { dlopen, FFIType, ptr } from 'bun:ffi'
import { SizeHint, Webview } from 'webview-bun'
import { join } from 'node:path'
import { home } from './core/store'
import { settle } from './place'

/** The window process. It only shows the page; the bots live in the other process. */
export function openWindow(url: string) {
  const w = new Webview(false, { width: 1440, height: 900, hint: SizeHint.NONE })
  w.title = 'Goons'
  w.size = { width: 1080, height: 660, hint: SizeHint.MIN }
  if (process.platform === 'win32') {
    try {
      // the frame takes the colour of the app
      const dwm = dlopen('dwmapi.dll', { DwmSetWindowAttribute: { args: [FFIType.ptr, FFIType.u32, FFIType.ptr, FFIType.u32], returns: FFIType.i32 } })
      const set = (what: number, value: number) => dwm.symbols.DwmSetWindowAttribute(w.unsafeWindowHandle, what, ptr(new Uint32Array([value])), 4)
      // colours are written blue first
      const dress = (light: boolean) => { set(20, light ? 0 : 1); set(35, light ? 0xeaede9 : 0x10120d); set(36, light ? 0x5a6153 : 0xa3ab9b) }
      dress(false)
      w.bind('goonsTheme', (light: boolean) => dress(light))
      // the icon of the program file, small and large
      const user = dlopen('user32.dll', { PrivateExtractIconsW: { args: [FFIType.ptr, FFIType.i32, FFIType.i32, FFIType.i32, FFIType.ptr, FFIType.ptr, FFIType.u32, FFIType.u32], returns: FFIType.u32 }, GetDpiForWindow: { args: [FFIType.ptr], returns: FFIType.u32 }, FlashWindowEx: { args: [FFIType.ptr], returns: FFIType.i32 }, GetForegroundWindow: { args: [], returns: FFIType.ptr }, SetForegroundWindow: { args: [FFIType.ptr], returns: FFIType.i32 }, ShowWindow: { args: [FFIType.ptr, FFIType.i32], returns: FFIType.i32 }, IsIconic: { args: [FFIType.ptr], returns: FFIType.i32 }, SendMessageW: { args: [FFIType.ptr, FFIType.u32, FFIType.u64, FFIType.u64], returns: FFIType.i64 } })
      w.bind('goonsFront', () => { const at = w.unsafeWindowHandle; if (user.symbols.IsIconic(at)) user.symbols.ShowWindow(at, 9); user.symbols.SetForegroundWindow(at) })
      // a bot needs the person: the button in the taskbar lights up until they come
      w.bind('goonsCall', () => {
        if (user.symbols.GetForegroundWindow() === w.unsafeWindowHandle) return
        const info = new DataView(new ArrayBuffer(32))
        info.setUint32(0, 32, true); info.setBigUint64(8, BigInt(w.unsafeWindowHandle as unknown as number), true); info.setUint32(16, 14, true); info.setUint32(20, 4, true)
        user.symbols.FlashWindowEx(ptr(info))
      })
      const file = Buffer.from(`${process.execPath}\0`, 'utf16le'), dpi = user.symbols.GetDpiForWindow(w.unsafeWindowHandle) || 96
      w.bind('goonsPlace', settle(w.unsafeWindowHandle, dpi / 96, join(home, 'place.json')))
      // 16 for the title, 24 for the taskbar: drawn for this screen, so Windows has nothing to shrink
      for (const [which, size] of [[0n, 16], [1n, 24]] as const) { const at = new BigUint64Array(1), z = Math.round((size * dpi) / 96); if (user.symbols.PrivateExtractIconsW(ptr(file), 0, z, z, ptr(at), ptr(new Uint32Array(1)), 1, 0) === 1 && at[0]) user.symbols.SendMessageW(w.unsafeWindowHandle, 0x80, which, at[0]) }
    } catch { /* an older Windows keeps its own frame */ }
  }
  w.navigate(url)
  w.run()
}
