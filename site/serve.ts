/** bun site/serve.ts: builds the website, serves it on this computer with the same headers as the real one, and builds it again when something changed */
import { existsSync, statSync, watch } from 'node:fs'
import { join } from 'node:path'
import { headers } from '../vercel.json'
const root = join(import.meta.dir, 'dist'), port = Number(process.env.PORT) || 4180
const build = () => { const r = Bun.spawnSync([process.execPath, join(import.meta.dir, 'build.ts')]); console.log(`${r.stdout}${r.stderr}`.trim()) }
build()
let late: ReturnType<typeof setTimeout>
for (const d of ['src', 'demo', '../src/ui']) watch(join(import.meta.dir, d), { recursive: true }, () => { clearTimeout(late); late = setTimeout(build, 200) })
Bun.serve({ port, hostname: '127.0.0.1', fetch(r) {
  const p = decodeURIComponent(new URL(r.url).pathname)
  if (!/\/$|\.\w+$/.test(p)) return Response.redirect(`${p}/`, 308)
  const f = [p, `${p}.html`, join(p, 'index.html')].map((x) => join(root, x)).find((x) => x.startsWith(root) && existsSync(x) && statSync(x).isFile())
  return new Response(Bun.file(f || join(root, '404.html')), { status: f ? 200 : 404, headers: { ...Object.fromEntries(headers.filter((h) => new RegExp(`^${h.source}$`).test(p)).flatMap((h) => h.headers.map((x) => [x.key, x.value]))), 'cache-control': 'no-store' } })
} })
console.log(`http://localhost:${port}`)
