import { expect, test } from 'bun:test'
import { fromClaude, Hooks } from '../src/core/hooks'
import { meters as claudeMeters } from '../src/core/workers/claude'
import { meters, unwrap } from '../src/core/workers/codex'

test('the real command is taken out of its wrapper', () => {
  const exe = '"C:\\\\WINDOWS\\\\System32\\\\WindowsPowerShell\\\\v1.0\\\\powershell.exe"'
  expect(unwrap(`${exe} -Command 'Get-Content -Raw note.txt'`)).toEqual({ command: 'Get-Content -Raw note.txt', shell: 'powershell' })
  expect(unwrap(`${exe} -Command "Set-Content -NoNewline made.txt '7'"`)).toEqual({ command: "Set-Content -NoNewline made.txt '7'", shell: 'powershell' })
  expect(unwrap([exe, '-Command', `"Set-Content a 'x"'${'`'}nNight'"'"`].join(' '))).toEqual({ command: "Set-Content a 'x`nNight'", shell: 'powershell' })
  expect(unwrap("bash -lc 'ls'")).toEqual({ command: 'ls', shell: 'bash' })
  // anything unknown is judged as it stands
  expect(unwrap('evil.exe -Command ls').command).toBe('evil.exe -Command ls')
})
test('usage from both programs', () => {
  expect(meters({ primary: { usedPercent: 9, windowDurationMins: 43200, resetsAt: 2 }, secondary: null })).toEqual([{ name: 'Month', used: 0.09, resets: 2000 }])
  expect(claudeMeters({ unifiedWindows: { five_hour: { utilization: 0.02, resetsAt: 1 }, seven_day: { utilization: 0.25, resetsAt: 2 } } })).toEqual([{ name: '5 hours', used: 0.02, resets: 1000 }, { name: 'Week', used: 0.25, resets: 2000 }])
})
test('the address for permissions only answers with the job’s own key, and refuses when it fails', async () => {
  const h = new Hooks(), g = h.open({ ask: async (a) => { if (a.kind === 'web') throw new Error('broken'); return { allow: a.kind === 'read', reason: 'r' } }, folder: '.', tools: ['read'] })
  const url = `http://127.0.0.1:${h.port}/step`, key = g.settings.hooks.PreToolUse[0]!.hooks[0]!.headers['x-goons']
  const ask = async (tool_name: string, k = key) => { const r = await fetch(url, { method: 'POST', headers: { 'x-goons': k }, body: JSON.stringify({ tool_name, tool_input: { file_path: 'a' }, cwd: '.' }) }); return r.ok ? ((await r.json()) as any).hookSpecificOutput.permissionDecision : r.status }
  expect(await ask('Read')).toBe('allow'); expect(await ask('Write')).toBe('deny'); expect(await ask('WebFetch')).toBe('deny'); expect(await ask('Read', 'wrong')).toBe(403)
  g.close(); expect(await ask('Read')).toBe(403)
  h.stop()
})
test('unknown tools and background commands are not let through as something else', () => {
  expect(fromClaude('Task', {}, '.')).toEqual({ kind: 'other', name: 'Task' })
  expect(fromClaude('Bash', { command: 'ls', run_in_background: true }, '.')).toMatchObject({ kind: 'other' })
})
