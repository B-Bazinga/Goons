/** bun site/build.ts: the website, made of the same parts as the app. Everything lands in site/dist, plain files that need no server. */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { version } from '../package.json'
import { drawPage } from '../src/core/draw'
import { PAGES as FILES } from './demo/data'
import { docs } from './src/docs'
import { PAGES } from './src/guide'
import { home } from './src/home'
import { page } from './src/layout'

const here = import.meta.dir, out = join(here, 'dist'), ui = join(here, '..', 'src', 'ui')
rmSync(out, { recursive: true, force: true })
for (const d of ['fonts', 'try', 'page', 'docs']) mkdirSync(join(out, d), { recursive: true })
const put = (f: string, t: string) => { mkdirSync(join(out, f, '..'), { recursive: true }); writeFileSync(join(out, f), t) }
const js = async (from: string, to: string) => { const r = await Bun.build({ entrypoints: [join(here, from)], minify: true, target: 'browser', define: { __VERSION__: JSON.stringify(version), 'process.env.NODE_ENV': '"production"' } }); if (!r.success) throw new Error(r.logs.join('\n')); put(to, await r.outputs[0]!.text()) }
const small = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n\s*/g, '\n').replace(/\n{2,}/g, '\n')
await Promise.all([js('src/main.ts', 'home.js'), js('src/guide-main.ts', 'guide.js'), js('demo/main.ts', 'try/app.js')])
const fonts = (t: string) => t.replace(/url\("\.\/assets\/(\w+\.woff2)"\)/g, 'url("/fonts/$1")').replaceAll('font-display: block', 'font-display: swap')
const css = small(fonts(readFileSync(join(here, 'src/style.css'), 'utf8'))), app = small(fonts(readFileSync(join(ui, 'style.css'), 'utf8')) + readFileSync(join(here, 'demo/demo.css'), 'utf8'))
put('style.css', css); put('try/app.css', app)
for (const f of ['gabarito.woff2', 'figtree.woff2']) cpSync(join(ui, 'assets', f), join(out, 'fonts', f))
cpSync(join(ui, 'assets/goons.ico'), join(out, 'goons.ico')); cpSync(join(here, 'public'), out, { recursive: true })
const v = Bun.hash(css + ['home.js', 'guide.js'].map((f) => readFileSync(join(out, f), 'utf8')).join('')).toString(36).slice(0, 8), vt = Bun.hash(app + readFileSync(join(out, 'try/app.js'), 'utf8')).toString(36).slice(0, 8)
put('try/index.html', readFileSync(join(here, 'demo/index.html'), 'utf8').replace('./app.css', `/try/app.css?v=${vt}`).replace('./app.js', `/try/app.js?v=${vt}`))
for (const [k, t] of Object.entries(FILES)) put(`page/${k}/index.html`, t)
put('draw/index.html', await drawPage())
put('index.html', page({ path: '/', title: 'Goons. Got a job? Send the goons.', about: 'A team of AI bots on your own computer. They share the work, ask before anything serious, and prove that a job is done. Free and open source, for Windows.', body: home(), script: 'home', v }))
for (const p of PAGES) put(p.id === 'start' ? 'docs/index.html' : `docs/${p.id}/index.html`, page({ path: p.id === 'start' ? '/docs/' : `/docs/${p.id}/`, title: `${p.title}. Goons guide`, about: p.lead, body: docs(p), script: 'guide', cls: 'doc', v }))
put('404.html', page({ path: '/404', title: 'Nobody here. Goons', about: 'This page does not exist.', body: `<main id="main" class="lost0"><h1>Nobody here.</h1><p>Somebody made this page an offer it could not refuse.</p><p><a class="dl" href="/">Back to the start</a></p></main>`, script: 'guide', v }))
put('robots.txt', 'User-agent: *\nAllow: /\nDisallow: /try/\nSitemap: https://send-goons.vercel.app/sitemap.xml\n')
put('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', ...PAGES.map((p) => (p.id === 'start' ? '/docs/' : `/docs/${p.id}/`))].map((u) => `<url><loc>https://send-goons.vercel.app${u}</loc></url>`).join('')}</urlset>\n`)
console.log(`site/dist, ${PAGES.length + 1} pages`)
