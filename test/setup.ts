import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// tests never touch the real Goons folder
const t = mkdtempSync(join(tmpdir(), 'goons-test-'))
process.env.GOONS_HOME = join(t, '.goons')
process.env.GOONS_WORK = join(t, 'Goons')
process.env.GOONS_NO_BIN = '1'
