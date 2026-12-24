/** The first thing that runs. A click in Windows starts this one, and it starts Goons itself in a clean way:
 *  without the strange outputs Windows hands over with a click, and with Bun's crash reporter off from the first moment.
 *  That one would open a terminal and send a report to its makers, and Goons sends nothing home. */
const e = process.env, own = e.GOONS_STARTED || e.GOONS_WINDOW || e.GOONS_MEASURE || e.GOONS_NO_WINDOW
if (process.platform === 'win32' && !own && !/(^|[\\/])bun(\.exe)?$/i.test(process.execPath)) {
  try {
    // only the program that was clicked can hand on the right to come to the front
    const { dlopen, FFIType } = await import('bun:ffi')
    dlopen('user32.dll', { AllowSetForegroundWindow: { args: [FFIType.u32], returns: FFIType.i32 } }).symbols.AllowSetForegroundWindow(0xffffffff)
  } catch { /* then the window may open behind others */ }
  Bun.spawn([process.execPath, ...process.argv.slice(2)], { env: { ...e, GOONS_STARTED: '1', BUN_ENABLE_CRASH_REPORTING: '0', DO_NOT_TRACK: '1' }, stdin: 'ignore', stdout: 'ignore', stderr: 'ignore', windowsHide: true, detached: true }).unref()
  process.exit(0)
}
await import('./main')
export {}
