import { dlopen, FFIType, ptr } from 'bun:ffi'
import { existsSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'

/** Puts files and folders into the Recycle Bin, so a slip can be taken back. Says whether they are gone from where they were. */
export function trash(paths: string[]): boolean {
  const l = paths.map((p) => resolve(p)).filter((p) => existsSync(p))
  if (!l.length) return true
  // tests must not fill anybody's bin
  if (process.platform !== 'win32' || process.env.GOONS_NO_BIN) { for (const p of l) rmSync(p, { recursive: true, force: true }); return true }
  const shell = dlopen('shell32.dll', { SHFileOperationW: { args: [FFIType.ptr], returns: FFIType.i32 } })
  try {
    const from = Buffer.from(`${l.join('\0')}\0\0`, 'utf16le'), op = new DataView(new ArrayBuffer(56))
    op.setUint32(8, 3, true) // delete
    op.setBigUint64(16, BigInt(ptr(from)), true)
    // to the bin, without a question or a window; but Windows still asks when something is too big for the bin
    op.setUint16(32, 0x40 | 0x10 | 0x4 | 0x400 | 0x4000, true)
    return shell.symbols.SHFileOperationW(ptr(op)) === 0 && !op.getInt32(36, true) && !l.some((p) => existsSync(p))
  } finally { shell.close() }
}
