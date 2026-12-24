// Goons without its window and with its own test folder, for looking at it in a browser
import { join } from 'node:path'
const t = join(import.meta.dir, '..', 'dist', 'dev')
process.env.GOONS_HOME ||= join(t, 'home')
process.env.GOONS_WORK ||= join(t, 'work')
process.env.GOONS_NO_WINDOW = '1'
process.env.GOONS_PORT ||= '4477'
await import('../src/main')
