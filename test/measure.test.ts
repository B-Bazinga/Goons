import { afterAll, expect, test } from 'bun:test'
import { linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hooks } from '../src/core/hooks'
import { measure, told } from '../src/core/measure'
import { decide } from '../src/core/rules'
import { truly } from '../src/core/store'
import { step } from '../src/core/workers/own'
import type { Action } from '../src/shared/types'

const dir = truly(mkdtempSync(join(tmpdir(), 'goons-measure-'))), MB = 2 ** 20
const put = (p: string, mb: number) => { mkdirSync(join(dir, p, '..'), { recursive: true }); writeFileSync(join(dir, p), Buffer.alloc(mb * MB, 1)) }
put('big/a/film.bin', 30); put('big/b.bin', 10); put('small/c.bin', 5); put('top.bin', 3); put('safe/.ssh/id_rsa', 4)
linkSync(join(dir, 'big/a/film.bin'), join(dir, 'small/same film.bin'))
symlinkSync(join(dir, 'big'), join(dir, 'way to big'), 'junction')
afterAll(() => rmSync(dir, { recursive: true, force: true }))

test('sizes are right: files with two names count once, links are not followed', async () => {
  const t = await measure(dir, dir)
  expect(t).toContain('holds 52.0 MB in 5 files'); expect(t).toContain('safe: 4.0 MB'); expect(t).toContain(`files directly in ${dir}: 3.0 MB`); expect(t).not.toContain('way to big')
  // the film counts in one of its two places, whichever comes first
  expect(/- big: 40\.0 MB[\s\S]*- small: 5\.0 MB/.test(t) || /- small: 35\.0 MB[\s\S]*- big: 10\.0 MB/.test(t)).toBe(true)
}, 20000)
test('what lies in a secret place is never named', () => {
  const s = { root: 'D:\\x', folders: [['D:\\x', 100 * MB, 3], ['D:\\x\\.env', 60 * MB, 1], ['D:\\x\\.env\\inner', 50 * MB, 1]] as [string, number, number][], big: [['D:\\x\\.env\\inner\\f', 50 * MB], ['D:\\x\\id_rsa', 9 * MB], ['D:\\x\\ok.bin', MB]] as [string, number][], closed: [], cut: false, took: 5 }
  const t = told(s)
  expect(t).toContain('.env: 60.0 MB'); expect(t).toContain('ok.bin'); expect(t).not.toContain('inner'); expect(t).not.toContain('id_rsa')
})
test('measuring needs no yes, but secret places, other computers and bots without reading are refused', () => {
  const w = { folder: dir, grants: [], tools: ['read'] as any, role: 'check' as const }, m = (path: string, more = {}) => decide({ kind: 'measure', path }, { ...w, ...more })
  expect(m('C:\\')).toMatchObject({ verdict: 'free', what: 'Measured drive C:' }); expect(m(homedir()).verdict).toBe('free')
  expect(m(join(homedir(), '.ssh')).verdict).toBe('never'); expect(m('\\\\server\\share').verdict).toBe('never'); expect(m('C:\\', { tools: ['web'] }).verdict).toBe('never')
})
test('every way in asks the gate first, and a wrong folder is told plainly', async () => {
  const seen: Action[] = [], yes = async (a: Action) => { seen.push(a); return { allow: true, reason: '' } }, no = async () => ({ allow: false, reason: 'not now' })
  const run = (ask: any) => ({ tools: ['read'], folder: dir, ask }) as any, go = (path: string, ask: any) => step({ id: '1', name: 'measure_folder', input: { path } } as any, run(ask), new AbortController().signal)
  expect((await go(join(dir, 'big'), yes)).text).toContain('files'); expect(await go(dir, no)).toEqual({ text: 'not now', bad: true })
  expect((await go(join(dir, 'nowhere'), yes)).text).toBe('There is no such folder.')
  const hooks = new Hooks(), door = hooks.open(run(yes)), rpc = async (d: any, method: string, params?: any) => ((await (await fetch(d.apps.url, { method: 'POST', headers: d.apps.headers, body: JSON.stringify({ id: 1, method, params }) })).json()) as any).result
  expect((await rpc(door, 'tools/list')).tools.map((t: any) => t.name)).toEqual(['ask_person', 'measure_folder'])
  seen.length = 0
  expect((await rpc(door, 'tools/call', { name: 'measure_folder', arguments: { path: join(dir, 'small') } })).content[0].text).toContain('c.bin')
  expect(seen).toEqual([{ kind: 'measure', path: join(dir, 'small') }])
  expect((await rpc(hooks.open(run(no)), 'tools/call', { name: 'measure_folder', arguments: { path: dir } })).isError).toBe(true)
  expect(hooks.open({ ...run(yes), tools: [], schema: {} }).apps).toBeUndefined()
  hooks.stop()
}, 30000)
