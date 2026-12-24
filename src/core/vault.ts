import { dlopen, FFIType, ptr, toArrayBuffer } from 'bun:ffi'
import type { Pointer } from 'bun:ffi'
import type { Store } from './store'

/** Keys and sign-ins are locked with the person's Windows account (DPAPI): a copy of the file is useless elsewhere. */
const win = process.platform === 'win32'
let lib: { crypt: (name: 'CryptProtectData' | 'CryptUnprotectData', data: Uint8Array) => Uint8Array } | undefined
function dpapi() {
  if (lib) return lib
  const a = [FFIType.ptr, FFIType.ptr, FFIType.ptr, FFIType.ptr, FFIType.ptr, FFIType.u32, FFIType.ptr] as const
  const c = dlopen('crypt32.dll', { CryptProtectData: { args: a, returns: FFIType.i32 }, CryptUnprotectData: { args: a, returns: FFIType.i32 } })
  const k = dlopen('kernel32.dll', { LocalFree: { args: [FFIType.ptr], returns: FFIType.ptr } })
  return (lib = { crypt(name, data) {
    const from = new BigUint64Array([BigInt(data.length), BigInt(ptr(data))]), to = new BigUint64Array(2)
    if (!c.symbols[name](ptr(from), null, null, null, null, 1, ptr(to))) throw new Error('Windows could not lock or open the stored key.')
    const at = Number(to[1]!) as Pointer, out = new Uint8Array(toArrayBuffer(at, 0, Number(to[0]! & 0xffffffffn))).slice()
    k.symbols.LocalFree(at)
    return out
  } })
}
export class Vault {
  constructor(private store: Store) {}
  set(id: string, secret: string | null) {
    if (secret === null) return this.store.hide(`key:${id}`, null)
    if (!win) throw new Error('Keys can only be kept on Windows for now.')
    this.store.hide(`key:${id}`, Buffer.from(dpapi().crypt('CryptProtectData', Buffer.from(secret, 'utf8'))).toString('base64'))
  }
  get(id: string): string | undefined {
    const d = this.store.hidden(`key:${id}`)
    try { return d && win ? Buffer.from(dpapi().crypt('CryptUnprotectData', Buffer.from(d, 'base64'))).toString('utf8') : undefined } catch { return undefined }
  }
}
