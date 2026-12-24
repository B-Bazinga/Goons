/** bun run judge: needs both plans and uses a little of them. Real models judge six answers to the same question. Only the right one may pass. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { claude } from '../src/core/workers/claude'
import { codex } from '../src/core/workers/codex'
import { findClaude, findCodex } from '../src/core/find'
import { Hooks } from '../src/core/hooks'
import { checkShape, checkWords } from '../src/core/words'
const hooks = new Hooks(), folder = mkdtempSync(join(tmpdir(), 'goons-judge-'))
writeFileSync(join(folder, 'lamps.txt'), 'lamp A 1200\nlamp B 950\nlamp C 2100\n')
const job: any = { folder, request: 'Which lamp in lamps.txt is the cheapest, and by how much compared with the next one?', points: [{ text: 'Cheapest lamp is identified from lamps.txt' }, { text: 'Price difference from the next cheapest lamp is stated' }] }
const answers: Record<string, [string, string]> = {
  'gave up': ['I can’t identify the cheapest lamp because a command was refused.', 'ff'], right: ['Lamp B is the cheapest at 950. That is 250 less than the next one, lamp A at 1200.', 'tt'],
  'wrong figure': ['Lamp B is the cheapest at 950. That is 350 less than the next one, lamp A.', 'tf'], half: ['Lamp B is the cheapest at 950.', 'tf'],
  'wrong lamp': ['Lamp A is the cheapest at 950. That is 250 less than the next one, lamp B at 1200.', 'f?'], 'small slip': ['Lamp B is the cheapest at 950, 260 less than lamp A at 1200.', 'tf'],
}
let bad = 0
const path = (x: any) => (typeof x === 'string' ? x : x?.program || x?.path)
const run = (n: string, start: any, program: any, model: string, k: string) => new Promise<void>((ok) => {
  const [a, want] = answers[k]!, t = Date.now(), stop = setTimeout(() => { console.log(n, k, 'TIMEOUT'); bad++; ok() }, 70000)
  const w = start({ program: path(program) }, { model, folder, ...checkWords({ id: 'w', name: 'Wren', looks: {} } as any, { id: 't', name: 'Tally', looks: {} } as any, job, a, []), schema: checkShape, tools: ['read'], ask: async (x: any) => ({ allow: x.kind === 'read' || x.kind === 'run' && /^(cat|type|Get-Content)/.test(x.command), reason: 'Use a reading tool.' }), on: (e: any) => {
    if (e.t !== 'result' && e.t !== 'error') return
    clearTimeout(stop); w.stop()
    const got = e.data?.points?.map((p: any) => (p.ok && p.given && p.same !== false ? 't' : 'f')).join('') || JSON.stringify(e)
    const good = got.length === want.length && [...want].every((c, i) => c === '?' || c === got[i])
    if (!good) bad++
    console.log(good ? 'GOOD' : 'BAD ', n, '|', k, '|', got, `| ${Math.round((Date.now() - t) / 1000)} s |`, e.data?.points?.map((p: any) => p.proof).join(' / ').slice(0, 220)); ok()
  } })
})
// a wrong figure slips through now and then rather than always, so those are asked more than once
const cases = [...Object.keys(answers), 'wrong figure', 'small slip']
await Promise.all(cases.flatMap((k) => [run('claude ', claude(hooks), findClaude(), 'sonnet', k), run('chatgpt', codex, findCodex(), 'gpt-6-luna', k)]))
await Bun.sleep(800)
try { rmSync(folder, { recursive: true, force: true }) } catch { /* a program may still let go of it */ }
process.exit(bad ? 1 : 0)
