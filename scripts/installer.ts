/** bun run installer: dist/GoonsSetup.exe, one file that installs Goons. It needs nothing but Windows: its own compiler builds the window, its own packer shrinks the program. */
import { dlopen, FFIType, ptr } from 'bun:ffi'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { version } from '../package.json'
import { fit, head, tongue } from '../src/ui/mark'

if (process.platform !== 'win32') { console.error('The installer can only be made on Windows.'); process.exit(1) }
const root = join(import.meta.dir, '..'), here = join(root, 'installer'), tmp = join(root, 'dist', 'installer'), out = join(root, 'dist', 'GoonsSetup.exe'), exe = join(tmp, 'Goons.exe')
mkdirSync(tmp, { recursive: true })
const run = (cmd: string[], env = {}) => { const r = Bun.spawnSync(cmd, { env: { ...process.env, ...env } }); if (!r.success) { console.error(`${r.stdout}${r.stderr}`); process.exit(1) } }
run([process.execPath, join(root, 'scripts', 'build.ts')], { GOONS_OUT: exe })

/** The program in blocks of 32 MB, each packed by Windows (LZMS): the number of blocks, then for each its two sizes and its bytes. */
function pack(data: Buffer): Buffer {
  const { symbols: c } = dlopen('cabinet.dll', { CreateCompressor: { args: [FFIType.u32, FFIType.ptr, FFIType.ptr], returns: FFIType.i32 }, SetCompressorInformation: { args: [FFIType.u64, FFIType.u32, FFIType.ptr, FFIType.u64], returns: FFIType.i32 }, Compress: { args: [FFIType.u64, FFIType.ptr, FFIType.u64, FFIType.ptr, FFIType.u64, FFIType.ptr], returns: FFIType.i32 } })
  const at = new BigUint64Array(1), size = 32 * 2 ** 20, parts: Buffer[] = [], n = Math.ceil(data.length / size)
  if (!c.CreateCompressor(5, null, ptr(at))) throw new Error('Windows could not start its packer.')
  c.SetCompressorInformation(at[0]!, 1, ptr(new Uint32Array([size])), 4)
  const int = (v: number) => { const b = Buffer.alloc(4); b.writeInt32LE(v); return b }
  for (let i = 0; i < n; i++) {
    const from = Buffer.from(data.subarray(i * size, (i + 1) * size)), to = Buffer.alloc(from.length + 2 ** 20), used = new BigUint64Array(1)
    if (!c.Compress(at[0]!, ptr(from), from.length, ptr(to), to.length, ptr(used))) throw new Error('Windows could not pack the program.')
    parts.push(int(from.length), int(Number(used[0])), to.subarray(0, Number(used[0])))
  }
  return Buffer.concat([int(n), ...parts])
}
writeFileSync(join(tmp, 'program'), pack(readFileSync(exe)))

const s = fit(256), win = join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319'), src = join(tmp, 'Setup.cs')
writeFileSync(src, `\ufeff${readFileSync(join(here, 'Setup.cs'), 'utf8').replace('@HEAD@', head(s)).replace('@TONGUE@', tongue(s)).replace('0.1.0.0', `${version}.0`)}`)
const compile = (to: string, extra: string[]) => run([join(win, 'csc.exe'), '/nologo', '/target:winexe', '/platform:x64', '/optimize+', `/out:${to}`, `/win32icon:${join(root, 'src/ui/assets/goons.ico')}`, `/win32manifest:${join(here, 'app.manifest')}`, `/lib:${win},${join(win, 'WPF')}`, ...['PresentationFramework', 'PresentationCore', 'WindowsBase', 'System.Xaml', 'System', 'System.Core'].map((x) => `/r:${x}.dll`), `/res:${join(here, 'head.ttf')},head`, ...(existsSync(join(here, 'crew.png')) ? [`/res:${join(here, 'crew.png')},crew`] : []), ...extra, src])
compile(join(tmp, 'Uninstall.exe'), [])
compile(out, [`/res:${join(tmp, 'program')},program`, `/res:${join(tmp, 'Uninstall.exe')},uninstall`])
rmSync(tmp, { recursive: true, force: true })
console.log(`${out}  ${(statSync(out).size / 1e6).toFixed(1)} MB`)
