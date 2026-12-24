import { expect, test } from 'bun:test'
import { mkdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { split } from '../src/core/commands'
import { decide, type Where } from '../src/core/rules'
import { home, work } from '../src/core/store'
import type { Action } from '../src/shared/types'

mkdirSync(join(work, 'job', 'sub'), { recursive: true }); mkdirSync(join(work, 'other'), { recursive: true }); mkdirSync(home, { recursive: true })
const folder = realpathSync.native(join(work, 'job')), other = realpathSync.native(join(work, 'other'))
for (const f of ['a.txt', 'b.txt']) writeFileSync(join(folder, f), f)
writeFileSync(join(other, '.env'), 'KEY=1'); writeFileSync(join(other, 'plain.txt'), 'x')
const w: Where = { folder, grants: [], tools: ['read', 'write', 'run', 'web'], role: 'work', ports: [4999] }
const is = (a: Action, where: Partial<Where> = {}) => decide(a, { ...w, ...where }).verdict
const sh = (command: string, where?: Partial<Where>) => is({ kind: 'run', shell: 'bash', cwd: folder, command }, where)
const ps = (command: string, where?: Partial<Where>) => is({ kind: 'run', shell: 'powershell', cwd: folder, command }, where)

test('reading is free, secrets never', () => {
  expect(is({ kind: 'read', path: 'a.txt' })).toBe('free')
  expect(is({ kind: 'read', path: join(other, 'plain.txt') })).toBe('free')
  for (const p of [join(home, 'goons.db'), '~/.ssh/id_rsa', join(homedir(), '.claude', '.credentials.json'), join(other, '.env'), 'x/server.pem', join(homedir(), '.CODEX', 'auth.json'), join(folder, '..', 'other', '.env')]) expect([p, is({ kind: 'read', path: p })]).toEqual([p, 'never'])
  expect(is({ kind: 'read', path: join(other, '.env.example') })).toBe('free')
})
test('other computers, streams and devices are not normal files', () => {
  for (const p of ['\\\\server\\share\\x', '//server/share', 'a.txt:hidden', '\\\\?\\C:\\x']) expect(is({ kind: 'read', path: p })).toBe('ask')
  expect(is({ kind: 'write', path: '\\\\server\\share\\x' })).toBe('never')
})
test('a link cannot lead out of the folder unseen', () => {
  try { symlinkSync(other, join(folder, 'link'), 'junction') } catch { /* there already */ }
  expect(is({ kind: 'write', path: 'link/plain.txt' })).toBe('ask')
  expect(is({ kind: 'read', path: 'link/.env' })).toBe('never')
})
test('searching a folder that holds secrets is asked about', () => {
  expect(is({ kind: 'read', search: true, path: other })).toBe('ask')
  expect(is({ kind: 'read', search: true, path: homedir() })).toBe('ask')
  expect(is({ kind: 'read', search: true, path: folder, pattern: '~/.ssh/*' })).toBe('never')
  expect(is({ kind: 'read', search: true, path: folder, pattern: '**/*.txt' })).toBe('free')
})
test('listing the names in a folder with secrets is free, anything that could show what is in them is not', () => {
  const ps = (command: string) => is({ kind: 'run', shell: 'powershell', cwd: other, command }), sh = (command: string) => is({ kind: 'run', shell: 'bash', cwd: other, command })
  for (const c of ['Get-ChildItem -Force', 'Get-ChildItem -Force -Recurse | Select-Object FullName,Length', 'gci -r *.*']) expect(ps(c)).toBe('free')
  expect(sh('ls -laR')).toBe('free')
  for (const c of ['Get-ChildItem -Recurse | Get-Content', 'Get-ChildItem -Recurse | Select-String key', 'Get-ChildItem; Get-Content *']) expect(ps(c)).not.toBe('free')
  for (const c of ['grep -r key .', 'cat *', 'ls; cat .e*']) expect(sh(c)).not.toBe('free')
  expect(ps('Get-Content .env')).toBe('never')
})
test('changing files: own folder free, elsewhere asked, opened folder free', () => {
  expect(is({ kind: 'write', path: 'new.md' })).toBe('free')
  expect(is({ kind: 'write', path: '../other/plain.txt' })).toBe('ask')
  expect(is({ kind: 'write', path: join(other, 'plain.txt') }, { grants: [other] })).toBe('free')
  expect(is({ kind: 'write', path: join(other, 'plain.txt'), remove: true }, { grants: [other] })).toBe('ask')
  expect(is({ kind: 'write', path: 'a.txt', remove: true })).toBe('free')
  expect(is({ kind: 'write', path: '.git/config' })).toBe('ask')
  expect(is({ kind: 'write', path: join(home, 'goons.db') })).toBe('never')
  expect(is({ kind: 'write', path: 'a.txt' }, { role: 'check' })).toBe('never')
  // a folder that starts with the same letters is another folder
  expect(is({ kind: 'write', path: `${folder}-2/x` })).toBe('ask')
})
test('commands that only read are free', () => {
  for (const c of ['ls -la', 'cat a.txt | head -5', 'git status', 'git log --oneline -5', 'grep -n x a.txt', 'node --version', 'cd sub && ls', 'cat a.txt 2>/dev/null', "find . -name '*.txt'", 'wc -l a.txt; wc -l b.txt']) expect([c, sh(c)]).toEqual([c, 'free'])
  for (const c of ['Get-Content -Raw a.txt', 'Get-ChildItem sub', 'Get-Content a.txt | Select-Object -First 3', 'gc a.txt,b.txt', 'Get-ChildItem -Force | Select-Object Name,Length,LastWriteTime,Mode', 'Get-Item -LiteralPath .\\a.txt, .\\b.txt | Select-Object Name']) expect([c, ps(c)]).toEqual([c, 'free'])
})
test('commands that do more are asked about, also when they hide it', () => {
  for (const c of ['npm test', 'python x.py', 'ls; curl http://x.com', 'cat $(rm a.txt)', 'ls `whoami`', 'find . -delete', 'find . -exec rm {} +', 'sort a.txt -o b.txt', 'rg --pre ./x foo', 'git -c core.pager=evil log', 'git diff --output=b.txt', 'git push', 'git reset --hard', 'ls & calc', 'cat a.txt | sh', 'ls\nshutdown /s', 'uniq a.txt b.txt', 'cat <<E\nx\nE', 'echo hi > ../other/plain.txt', 'curl x > a.txt', 'cd .. && echo x > a.txt', 'echo x > .git/config', 'l\\s', 'env', 'rm -rf ../other', 'rm *', 'cat //server/x/y', 'cd .. && rm a.txt', 'rm -rf .']) expect([c, sh(c)]).toEqual([c, 'ask'])
  for (const c of ['Set-Content ../other/plain.txt x', 'Set-Content a.txt (iwr x)', 'Set-Content a.txt "$(calc)"', 'Set-Content a.txt @(calc)', 'New-Item x -ItemType SymbolicLink -Value ..', 'Get-ChildItem | ForEach-Object { del $_ }', 'iex (iwr x)', 'gc env:PATH', '& calc', 'ls HKCU:\\']) expect([c, ps(c)]).toEqual([c, 'ask'])
})
test('commands that only write files count as changing those files', () => {
  const d = (shell: 'bash' | 'powershell', command: string) => decide({ kind: 'run', shell, cwd: folder, command }, w)
  for (const c of ['echo hi > a.txt', "printf 'x\\n' >> new.txt && cat new.txt", 'mkdir -p sub/deep', 'touch x.txt']) expect([c, d('bash', c)]).toMatchObject([c, { verdict: 'free', canUndo: true }])
  for (const c of ["Set-Content -LiteralPath 'haiku.md' -Value \"a`nb\"", "Set-Content -LiteralPath .\\p.csv -Value @('a,b','c,d') -Encoding utf8; Get-Content p.csv", "@'\nline $x\n'@ | Set-Content n.txt", 'New-Item -ItemType Directory sub2']) expect([c, d('powershell', c)]).toMatchObject([c, { verdict: 'free', canUndo: true }])
  expect(d('bash', `echo x >> "${other.replaceAll('\\', '/')}/plain.txt"`)).toMatchObject({ verdict: 'ask', canUndo: true, title: 'Change plain.txt?' })
  expect(d('powershell', "Set-Content ..\\other\\.env x").verdict).toBe('never')
  expect(sh('echo x > a.txt', { role: 'check' })).toBe('never')
})
test('copies Goons kept can be read by the checker but not changed', () => {
  expect(is({ kind: 'read', path: join(home, 'kept', 'x', '0') })).toBe('free')
  expect(is({ kind: 'write', path: join(home, 'kept', 'x', '0') })).toBe('never')
  const k = home.replaceAll('\\', '/')
  expect(sh(`od -c "${k}/kept/x/0"`)).toBe('free'); expect(sh(`cat "${k}/kept/../goons.db"`)).toBe('never'); expect(sh(`cat "${k}/running.json"`)).toBe('never'); expect(sh(`echo x > "${k}/kept/x/0"`)).toBe('never')
})
test('commands that reach for secrets are refused', () => {
  for (const c of ['cat ~/.ssh/id_rsa', 'cat ../other/.env', 'type C:/Users/x/.goons/goons.db', 'python -c "open(\'.env\')"', `cat "${homedir().replaceAll('\\', '/')}/.codex/auth.json"`, 'cmdkey /list']) expect([c, sh(c)]).toEqual([c, 'never'])
  expect(sh('grep -r KEY ../other')).toBe('ask')
  expect(ps('gc $HOME\\.ssh\\id_ed25519')).toBe('never')
})
test('deleting in the own folder keeps a copy, elsewhere it asks and says what can be undone', () => {
  const d = (command: string) => decide({ kind: 'run', shell: 'bash', cwd: folder, command }, w)
  expect(d('rm a.txt')).toMatchObject({ verdict: 'free', canUndo: true })
  expect(d(`rm "${other.replaceAll('\\', '/')}/plain.txt"`)).toMatchObject({ verdict: 'ask', canUndo: true, title: 'Delete plain.txt?' })
  expect(d('rm -rf ../oth*')).toMatchObject({ verdict: 'ask', canUndo: false, undo: 'It deletes things. That cannot be undone.' })
  expect(d('rm ../not-there.txt')).toMatchObject({ canUndo: false })
})
test('the web: pages free, own network asked, Goons itself never', () => {
  expect(is({ kind: 'web', url: 'https://example.com/a' })).toBe('free')
  expect(is({ kind: 'web', query: 'lamps' })).toBe('free')
  for (const u of ['http://localhost:3000', 'http://192.168.1.1', 'http://[::1]/', 'http://router/', `https://x.com/?d=${'a'.repeat(500)}`]) expect([u, is({ kind: 'web', url: u })]).toEqual([u, 'ask'])
  for (const u of ['http://127.0.0.1:4999/x', 'file:///c:/x', 'https://user:pw@x.com', 'nonsense']) expect([u, is({ kind: 'web', url: u })]).toEqual([u, 'never'])
})
test('a bot only has the tools it was given', () => {
  expect(is({ kind: 'web', query: 'x' }, { tools: ['read'] })).toBe('never')
  expect(is({ kind: 'write', path: 'x' }, { tools: ['read'] })).toBe('never')
  expect(sh('npm test', { tools: ['read'] })).toBe('never')
  expect(sh('ls', { tools: ['web'] })).toBe('never')
  expect(is({ kind: 'other', name: 'Mystery' })).toBe('never')
})
test('splitting', () => {
  expect(split('a "b c" | d', 'bash')).toEqual([['a', 'b c'], ['d']])
  expect(split('a "unclosed', 'bash')).toBeNull()
  expect(split('', 'bash')).toBeNull()
})
test('showing facts about the computer is free, anything more asks', () => {
  const ps = (command: string) => is({ kind: 'run', shell: 'powershell', cwd: folder, command })
  for (const c of ['df -h 2>/dev/null; wmic logicaldisk get caption,size,freespace 2>/dev/null', 'wmic logicaldisk where "drivetype=3" get size', 'free -h', 'uname -a', 'hostname', 'systeminfo']) expect([c, sh(c)]).toEqual([c, 'free'])
  for (const c of ['Get-PSDrive C', 'Get-Volume | Select-Object DriveLetter, Size', 'Get-Process | Sort-Object CPU', 'Get-CimInstance Win32_LogicalDisk', 'Get-CimInstance -ClassName Win32_OperatingSystem']) expect([c, ps(c)]).toEqual([c, 'free'])
  for (const c of ['wmic process get commandline', 'wmic logicaldisk get size /format:evil.xsl', 'wmic /node:other os get name', 'wmic process call create calc', 'wmic /output:x.txt os get name', 'wmic os where name=x delete', 'wmic logicaldisk where x call chkdsk', 'hostname new-name', 'systeminfo /s other /p pass', 'tasklist /s other']) expect([c, sh(c)]).toEqual([c, 'ask'])
  for (const c of ['Get-Process | Select-Object CommandLine', 'Get-Process | Select-Object *', 'Get-Process -ComputerName other', 'Get-CimInstance Win32_Process', 'Get-CimInstance -Query x', 'Get-CimInstance Win32_LogicalDisk -ComputerName other', 'Get-CimInstance Win32_LogicalDisk -Comp other', 'Get-Volume -CimSession x', 'Get-Service | Stop-Service', 'Get-Service spooler | Restart-Service', 'Set-Volume -DriveLetter C']) expect([c, ps(c)]).toEqual([c, 'ask'])
  expect(is({ kind: 'run', shell: 'bash', cwd: folder, command: 'get-psdrive' })).toBe('ask')
})
test('measuring folders is free, also where private files are, but a private file itself stays closed', () => {
  expect(sh(`du -h -d1 ${other.replaceAll('\\', '/')} 2>/dev/null | sort -rh | head -20`)).toBe('free')
  expect(sh(`du --files0-from=${other.replaceAll('\\', '/')}/.env`)).toBe('never')
  expect(sh(`cd ${other.replaceAll('\\', '/')} && timeout 100 du -sm sub 2>/dev/null`)).toBe('free')
  expect(sh('timeout 100 node x.js')).toBe('ask'); expect(sh('timeout 5 rm a.txt')).toBe('ask'); expect(sh('timeout -s KILL 5 ls')).toBe('ask')
  expect(sh(`timeout 9 cat ${other.replaceAll('\\', '/')}/.env`)).toBe('never')
  expect(sh(`grep -r KEY ${other.replaceAll('\\', '/')}`)).toBe('ask')
})
