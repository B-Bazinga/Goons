import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readPlaces } from '../src/core/places'
import { truly } from '../src/core/store'

test('the desktop is where Windows says it is, also inside OneDrive', () => {
  const out = '\r\nHKEY_CURRENT_USER\\Software\\X\\User Shell Folders\r\n    Desktop    REG_EXPAND_SZ    %USERPROFILE%\\OneDrive\\Desktop\r\n    My Pictures    REG_SZ    D:\\My Pictures\r\n    {374DE290-123F-4565-9164-39C4925E467B}    REG_EXPAND_SZ    %USERPROFILE%\\Downloads\r\n'
  const s = readPlaces(out, { USERPROFILE: 'C:\\Users\\Asha' }, (p) => !String(p).includes('Documents'))
  expect(s).toBe('Desktop is C:\\Users\\Asha\\OneDrive\\Desktop, Downloads is C:\\Users\\Asha\\Downloads, Pictures is D:\\My Pictures')
  expect(readPlaces('', {}, () => false)).toBe('')
})
test('a folder behind a link is known by its real place, also before it is made', () => {
  const t = realpathSync.native(mkdtempSync(join(tmpdir(), 'goons-link-')))
  mkdirSync(join(t, 'moved', 'Goons'), { recursive: true }); symlinkSync(join(t, 'moved'), join(t, 'way'), 'junction')
  expect(truly(join(t, 'way', 'Goons'))).toBe(join(t, 'moved', 'Goons'))
  expect(truly(join(t, 'way', 'not yet'))).toBe(join(t, 'moved', 'not yet'))
})
