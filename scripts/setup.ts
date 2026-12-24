/** bun run setup: builds Goons and installs it for this person (no administrator needed). Run it again to update. `bun run setup remove` takes the program away and keeps the data. */
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { AUTO_LINK, link as shortcut, setAlone, START_LINK as link } from '../src/core/autostart'
import { join } from 'node:path'

if (process.platform !== 'win32') { console.error('This is for Windows. On other systems, run: bun run build'); process.exit(1) }
const root = join(import.meta.dir, '..'), folder = join(process.env.LOCALAPPDATA!, 'Programs', 'Goons'), exe = join(folder, 'Goons.exe')
const first = !existsSync(exe), remove = process.argv.includes('remove')

if (!remove) {
  const built = Bun.spawnSync([process.execPath, join(root, 'scripts', 'build.ts')], { stdout: 'inherit', stderr: 'inherit', env: { ...process.env, GOONS_OUT: join(root, 'dist', 'setup', 'Goons.exe') } })
  if (!built.success) process.exit(1)
}
// a running Goons closes itself first; a job it was doing is paused, and one click carries it on
try {
  const r = JSON.parse(readFileSync(join(process.env.GOONS_HOME || join(homedir(), '.goons'), 'running.json'), 'utf8'))
  await fetch(`http://127.0.0.1:${r.port}/api/quit`, { method: 'POST', headers: { 'x-goons': r.key }, body: '{}' })
} catch { /* it was not running */ }
const patient = async (what: () => void) => { for (let i = 0; ; i++) try { return what() } catch (e) { if (i > 40) throw e; await Bun.sleep(250) } }

if (remove) {
  await patient(() => rmSync(folder, { recursive: true, force: true })); rmSync(link, { force: true }); rmSync(AUTO_LINK, { force: true })
  console.log('Goons is removed. Your jobs and files are still in .goons and Goons in your user folder.')
} else {
  mkdirSync(folder, { recursive: true }); await patient(() => copyFileSync(join(root, 'dist', 'setup', 'Goons.exe'), exe))
  shortcut(link, exe)
  // an update keeps what the person chose under General
  if (first || process.argv.includes('autostart') || existsSync(AUTO_LINK)) setAlone(true, exe)
  rmSync(join(root, 'dist', 'setup'), { recursive: true, force: true })
  if (!existsSync(link)) { console.error('The Start menu entry could not be made. The program itself is here:', exe); process.exit(1) }
  console.log(`Goons is installed: ${exe}\nFind it in the Start menu as Goons.${existsSync(AUTO_LINK) ? ' It starts with Windows and stays beside the clock.' : ''}`)
}
