import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'

const TEXT = new Set(['.md', '.txt', '.csv', '.tsv', '.html', '.htm', '.json', '.xml', '.svg', '.css', '.js', '.ts', '.py', '.ics', '.yml', '.yaml'])
/** Windows PowerShell writes text in the old Windows form, and signs like ° or ₹ come out broken elsewhere. Text files made since then in this folder become UTF-8; files that are fine stay untouched. */
export function mend(folder: string, since: number, deep = 3): string[] {
  const done: string[] = []
  let list: string[] = []
  try { list = readdirSync(folder) } catch { return done }
  for (const n of list.slice(0, 500)) {
    const path = join(folder, n)
    try {
      const s = statSync(path)
      if (s.isDirectory()) { if (deep && !n.startsWith('.') && n !== 'node_modules') done.push(...mend(path, since, deep - 1)); continue }
      if (!TEXT.has(extname(n).toLowerCase()) || s.mtimeMs < since || s.size > 2e6 || !s.size) continue
      const b = readFileSync(path)
      let text: string
      if (b[0] === 0xff && b[1] === 0xfe) text = new TextDecoder('utf-16le').decode(b.subarray(2))
      else { try { new TextDecoder('utf-8', { fatal: true }).decode(b); continue } catch { if (b.includes(0)) continue; text = new TextDecoder('windows-1252').decode(b) } }
      writeFileSync(path, text); done.push(path)
    } catch { /* gone or in use: leave it */ }
  }
  return done
}
