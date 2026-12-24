import { afterAll, beforeAll, expect, test } from 'bun:test'
import type { All } from '../src/shared/types'

// the window's own code, without a window; what stands in for it goes away again
const none = () => {}, g = globalThis as Record<string, unknown>, stand: Record<string, unknown> = { localStorage: { getItem: () => null, setItem: none }, sessionStorage: { getItem: () => null, setItem: none }, history: { replaceState: none }, location: { hash: '', host: '' }, document: { addEventListener: none, documentElement: { dataset: {} }, querySelector: () => null, getElementById: () => null }, addEventListener: none, matchMedia: () => ({ matches: false, addEventListener: none }) }, put = Object.keys(stand).filter((k) => g[k] === undefined)
for (const k of put) g[k] = stand[k]
afterAll(() => { for (const k of put) delete g[k] })
let S: typeof import('../src/ui/state').S, A: typeof import('../src/ui/archive'), F: typeof import('../src/ui/files')
beforeAll(async () => {
  ;({ S } = await import('../src/ui/state')); A = await import('../src/ui/archive'); F = await import('../src/ui/files')
  const job = (id: string, bot: string, more: object = {}) => ({ id, at: 1, ended: 2, bot, title: id, request: '', state: 'done', points: [], trail: [], folder: '', ...more })
  const file = (j: string, path: string, size: number, at: number) => ({ job: j, path, size, at })
  S.data = { bots: [{ id: 'boss', name: 'Concierge', looks: {} }, { id: 'pip', name: 'Pip', looks: {} }], jobs: [job('Poster', 'pip', { home: 'chat:a', ended: 9 }), job('Bill', 'boss', { state: 'stopped', team: ['part'] }), job('part', 'pip', { part: 'Bill' }), job('Now', 'pip', { state: 'working', ended: undefined })], messages: [{ id: 'm', room: 'Poster', from: 'you', files: [{ name: 'mine.csv', size: 1 }] }], chats: [{ id: 'chat:a', title: 'A', at: 1, last: 1, project: 'p' }, { id: 'chat:b', title: 'B', at: 1, last: 1, archived: 5 }], projects: [{ id: 'p', name: 'School', at: 1 }], deeds: [], asks: [], plans: [], settings: [], usage: [], connections: [], flows: [], lessons: [] } as unknown as All
  S.made = [file('Poster', 'a.html', 10, 5), file('Poster', 'mine.csv', 1, 1), file('Bill', 'sum.csv', 900, 7), file('Bill', 'b10.md', 5, 1), file('Bill', 'b2.md', 6, 2)]
})
const see = (o: Partial<typeof S.arch>) => { Object.assign(S.arch, { tab: 'jobs', q: '', goon: '', kind: '', end: '', group: '', sort: 'new' }, o); return A.shown().map((r) => r.name) }
test('jobs are sifted by goon, result and project; somebody who did only a part counts too', () => {
  expect(see({})).toEqual(['Poster', 'Bill']); expect(see({ goon: 'boss' })).toEqual(['Bill']); expect(see({ goon: 'pip' })).toEqual(['Poster', 'Bill'])
  expect(see({ end: 'stopped' })).toEqual(['Bill']); expect(see({ group: 'p' })).toEqual(['Poster']); expect(see({ tab: 'chats' })).toEqual(['B'])
})
test('files are sifted by goon and kind, and never hold what the person gave', () => {
  const tab = 'files' as const
  expect(see({ tab })).toEqual(['sum.csv', 'a.html', 'b2.md', 'b10.md']); expect(see({ tab, kind: 'table' })).toEqual(['sum.csv']); expect(see({ tab, goon: 'boss', kind: 'page' })).toEqual([])
  expect(see({ tab, sort: 'size' })).toEqual(['sum.csv', 'a.html', 'b2.md', 'b10.md']); expect(see({ tab, sort: 'name' })).toEqual(['a.html', 'b2.md', 'b10.md', 'sum.csv']); expect(see({ tab, q: 'bill md' })).toEqual(['b2.md', 'b10.md'])
  expect(A.sifted()).toBe(true); see({ tab }); expect(A.sifted()).toBe(false)
})
test('a table is read with quotes, both kinds of separators and tabs', () => {
  expect(F.rows('a;"b;c"\r\n1;"x ""y"""')).toEqual([['a', 'b;c'], ['1', 'x "y"']]); expect(F.rows('a\tb\n1,5\t2')).toEqual([['a', 'b'], ['1,5', '2']])
  expect(['x.PNG', 'x.mmd', 'x', 'x.pptx'].map(F.kindOf)).toEqual(['image', 'tree', 'file', 'slides'])
})
