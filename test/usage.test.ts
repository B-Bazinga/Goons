import { expect, test } from 'bun:test'
import { geminiMeters } from '../src/core/find'

test('what Antigravity says is left becomes the bars of the chosen kind of model', () => {
  const b = (window: string, left: number, day: number) => ({ window, remaining_fraction: left, reset_time: `2026-12-${day}T10:00:00Z` })
  const a = { command: { data: { groups: [{ name: 'Gemini Models', buckets: [b('weekly', 0.55, 28), b('5h', 0.96, 24)] }, { name: 'Claude and GPT models', buckets: [b('weekly', 0.2, 28)] }] } } }
  expect(geminiMeters(a, 'gemini-pro').map((m) => [m.name, +m.used.toFixed(2)])).toEqual([['5 hours', 0.04], ['Week', 0.45]])
  expect(geminiMeters(a, 'claude-opus').map((m) => +m.used.toFixed(2))).toEqual([0.8])
  for (const x of [null, {}, { command: { data: { groups: 'no' } } }]) expect(geminiMeters(x)).toEqual([])
})
