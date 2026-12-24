// makes dist/Goons.exe: one file with everything inside
import { closeSync, mkdirSync, openSync, readSync, statSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { version } from '../package.json'

const root = join(import.meta.dir, '..'), outfile = process.env.GOONS_OUT || join(root, 'dist', process.platform === 'win32' ? 'Goons.exe' : 'goons')
mkdirSync(join(root, 'dist'), { recursive: true })
const r = await Bun.build({
  entrypoints: [join(root, 'src', 'start.ts'), join(root, 'src', 'core', 'lister.ts'), join(root, 'src', 'tray.ts')], minify: true, define: { 'process.env.NODE_ENV': '"production"' },
  compile: { outfile, autoloadDotenv: false, autoloadBunfig: false, windows: { hideConsole: true, icon: join(root, 'src/ui/assets/goons.ico'), title: 'Goons', description: 'Goons', version: `${version}.0`, publisher: 'Goons' } },
} as Parameters<typeof Bun.build>[0])
if (!r.success) { console.error(r.logs.join('\n')); process.exit(1) }
if (process.platform === 'win32') windowed(outfile)
if (!Bun.semver.satisfies(Bun.version, '>=1.5.0')) { console.error('This needs the Bun of this project: use "bun run build".'); process.exit(1) }
console.log(`${outfile}  ${(statSync(outfile).size / 1e6).toFixed(1)} MB`)

/** Marks the file as a program with windows. Bun's own switch for this did nothing in some versions, and then Windows opens a terminal beside Goons that ends it when it is closed. */
function windowed(file: string) {
  const h = openSync(file, 'r+'), b = Buffer.alloc(4)
  try {
    readSync(h, b, 0, 4, 60)
    const at = b.readUInt32LE(0)
    readSync(h, b, 0, 4, at)
    if (b.toString('latin1') !== 'PE\0\0') throw new Error('This is not a Windows program.')
    writeSync(h, Buffer.from([2, 0]), 0, 2, at + 92)
    readSync(h, b, 0, 2, at + 92)
    if (b.readUInt16LE(0) !== 2) throw new Error('Goons would open a terminal. The build is stopped.')
  } finally { closeSync(h) }
}
