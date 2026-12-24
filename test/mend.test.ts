import { expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mend } from '../src/core/mend'

test('text in the old Windows form becomes readable, everything else stays as it was', () => {
  const d = mkdtempSync(join(tmpdir(), 'goons-mend-')), at = Date.now() - 5000, f = (n: string, b: Uint8Array | string) => writeFileSync(join(d, n), b)
  f('old.md', new Uint8Array([0x32, 0x33, 0xb0, 0x43, 0x92])); f('wide.txt', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('₹ 5', 'utf16le')])); f('good.md', '₹ 20 °C'); f('photo.png', new Uint8Array([0x89, 0xb0])); f('odd.txt', new Uint8Array([0xb0, 0, 1]))
  expect(mend(d, at).length).toBe(2)
  expect(readFileSync(join(d, 'old.md'), 'utf8')).toBe('23°C’'); expect(readFileSync(join(d, 'wide.txt'), 'utf8')).toBe('₹ 5'); expect(readFileSync(join(d, 'good.md'), 'utf8')).toBe('₹ 20 °C')
  expect([...readFileSync(join(d, 'photo.png'))]).toEqual([0x89, 0xb0]); expect(readFileSync(join(d, 'odd.txt')).length).toBe(3)
  // a file that was there before the job is not touched
  f('before.md', new Uint8Array([0xb0])); expect(mend(d, Date.now() + 5000)).toEqual([])
})
