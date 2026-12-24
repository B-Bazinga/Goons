// measures the finished program against its targets for size, memory and speed
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const exe = join(import.meta.dir, '..', 'dist', 'Goons.exe'), dir = mkdtempSync(join(tmpdir(), 'goons-measure-'))
const env = { ...process.env, GOONS_HOME: join(dir, 'home'), GOONS_WORK: join(dir, 'work') }
const t = performance.now(), p = Bun.spawn([exe], { env, stdout: 'ignore', stderr: 'ignore' })
let run: { port: number; key: string; pid: number } | undefined, seen = 0
while (performance.now() - t < 15000 && !seen) { try { run ||= JSON.parse(readFileSync(join(dir, 'home', 'running.json'), 'utf8')); const r = await fetch(`http://127.0.0.1:${run!.port}/api/ready`, { method: 'POST', headers: { 'x-goons': run!.key }, body: '{}' }); if ((await r.json()).data > 0) seen = performance.now() - t } catch { /* not up yet */ } await Bun.sleep(20) }
await Bun.sleep(8000)
// what Task Manager shows. Bun also reserves about 100 MB that it does not use.
const mem = async (id: number) => +(await new Response(Bun.spawn(['powershell', '-NoProfile', '-Command', `(Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -Filter 'IDProcess=${id}').WorkingSetPrivate`]).stdout).text()) / 1e6
const core = await mem(run!.pid) // the one that was started only starts the real one
await fetch(`http://127.0.0.1:${run!.port}/api/quit`, { method: 'POST', headers: { 'x-goons': run!.key }, body: '{}' }).catch(() => {})
await p.exited; await Bun.sleep(800)
try { rmSync(dir, { recursive: true, force: true }) } catch { /* the window may still let go of its files */ }
const row = (what: string, is: number, max: number, unit: string) => { console.log(`${is <= max ? 'ok  ' : 'OVER'} ${what}: ${is.toFixed(unit === 's' ? 2 : 0)} ${unit} (at most ${max})`); if (is > max) process.exitCode = 1 }
row('Window shows the app', seen ? seen / 1000 : 99, 2, 's'); row('File', statSync(exe).size / 1e6, 140, 'MB'); row('Memory at rest', core, 150, 'MB')
