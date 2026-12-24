// makes src/ui/logos.ts: the marks of other companies, only used to name their own services. With names behind it (bun scripts/logos.ts granola gitlab) only those are fetched again
import { join } from 'node:path'
import { APPS, SIGNIN } from '../src/shared/makers'
const LOBE = (n: string) => `https://unpkg.com/@lobehub/icons-static-svg@latest/icons/${n}.svg`, I = (n: string) => `https://api.iconify.design/${n.replace(':', '/')}.svg?height=none`
// AI providers wear their own colours as a tile: background, colour of the mark, how much of the tile it fills
const AI: Record<string, [file: string, back: string, ink: string, fill?: number]> = {
  claude: ['claude', '#D97757', '#fff'], chatgpt: ['openai', '#000', '#fff', 0.66], anthropic: ['anthropic', '#F1F0E8', '#141413', 0.6], gemini: ['gemini-color', '#fff', '', 0.7], opencode: ['opencode', '#131010', '#fff', 0.6],
  openrouter: ['openrouter', '#6566F1', '#fff'], groq: ['groq', '#F55036', '#fff', 0.68], mistral: ['mistral-color', '#fff', '', 0.66], deepseek: ['deepseek', '#4D6BFE', '#fff', 0.7], xai: ['grok', '#000', '#fff', 0.62], ollama: ['ollama', '#fff', '#000', 0.7], lmstudio: ['lmstudio', '#4F39D6', '#fff', 0.6],
}
const PICK: Record<string, string[]> = {
  gmail: ['logos:google-gmail'], googlecalendar: ['logos:google-calendar'], googledrive: ['logos:google-drive'], googledocs: ['simple-icons:googledocs#4285F4'], googlesheets: ['simple-icons:googlesheets#34A853'], googleslides: ['simple-icons:googleslides#FBBC04'], googletasks: ['simple-icons:googletasks#2684FC'], googlemeet: ['logos:google-meet'], googlephotos: ['logos:google-photos'], youtube: ['logos:youtube-icon'],
  outlook: ['vscode-icons:file-type-outlook'], one_drive: ['logos:microsoft-onedrive', 'simple-icons:microsoftonedrive#0078D4'], microsoft_teams: ['logos:microsoft-teams'], excel: ['vscode-icons:file-type-excel'], share_point: ['simple-icons:microsoftsharepoint#0078D4', 'mdi:microsoft-sharepoint#038387'],
  slack: ['logos:slack-icon'], github: ['mdi:github#fff'], trello: ['logos:trello'], asana: ['logos:asana-icon'], todoist: ['logos:todoist-icon'], discord: ['logos:discord-icon'], linkedin: ['logos:linkedin-icon'], reddit: ['logos:reddit-icon'], instagram: ['skill-icons:instagram'], facebook: ['logos:facebook'], zoom: ['logos:zoom-icon', 'simple-icons:zoom#0B5CFF'], calendly: ['simple-icons:calendly#006BFF'], hubspot: ['simple-icons:hubspot#FF7A59'], salesforce: ['logos:salesforce'], zendesk: ['simple-icons:zendesk#03363D'], mailchimp: ['simple-icons:mailchimp#241C15'], typeform: ['own'], figma: ['logos:figma'], gitlab: ['thesvg-color:gitlab'], miro: ['logos:miro-icon', 'simple-icons:miro#050038'], box: ['simple-icons:box#0061D5'], ticktick: ['simple-icons:ticktick#4772FA'],
  exa: [`${LOBE('exa-color')}`, LOBE('exa')], context7: ['simple-icons:context7#fff', LOBE('context7'), 'simple-icons:upstash#00E9A3'], deepwiki: [LOBE('deepwiki-color'), LOBE('devin-color'), LOBE('cognition')], notion: ['logos:notion-icon'], linear: ['logos:linear-icon'], sentry: ['logos:sentry-icon'], atlassian: ['logos:atlassian'], stripe: ['simple-icons:stripe#fff'], supabase: ['logos:supabase-icon'], canva: ['simple-icons:canva#fff', LOBE('canva-color')], airtable: ['logos:airtable'], dropbox: ['logos:dropbox'], monday: ['logos:monday-icon'], clickup: ['simple-icons:clickup#7B68EE'], granola: ['thesvg-color:granola-light'], intercom: ['simple-icons:intercom#6AFDEF', 'logos:intercom-icon'], vercel: ['simple-icons:vercel#fff'], huggingface: ['logos:hugging-face-icon', LOBE('huggingface-color')], telegram: ['logos:telegram'],
}
/** marks that need a tile of their own colour */
const BACK: Record<string, string> = { github: '#24292F', stripe: '#635BFF', vercel: '#000', canva: 'linear-gradient(135deg,#00C4CC,#7D2AE8)', context7: '#059669', granola: '#B2C248', typeform: '#3D323E', mailchimp: '#FFE01B', intercom: '#1F1F1F' }
const get = async (u: string) => { for (let i = 0; i < 3; i++) { try { const r = await fetch(u, { signal: AbortSignal.timeout(15000) }); const t = r.ok ? await r.text() : ''; return t.startsWith('<svg') || t.includes('<svg') ? t : '' } catch { await Bun.sleep(300) } } return '' }
const tidy = (t: string, id: string) => {
  let s = t.slice(t.indexOf('<svg')).replace(/<title>.*?<\/title>/g, '').replace(/\s*(xmlns:xlink|xmlns|style|class|role)="[^"]*"/g, '').replace(/<svg([^>]*)>/, (_, a: string) => `<svg${a.replace(/\s(width|height)="[^"]*"/g, '')}>`).replace(/\s+/g, ' ').trim()
  let n = 0
  for (const m of new Set([...s.matchAll(/ id="([^"]+)"/g)].map((x) => x[1]!))) { const to = `l-${id}-${n++}`; s = s.split(`"${m}"`).join(`"${to}"`).split(`#${m})`).join(`#${to})`).split(`"#${m}"`).join(`"#${to}"`) }
  return s
}
/** Typeform's own sign, a small and a large field side by side; the packs only have its name written out */
const DRAWN: Record<string, string> = { typeform: '<svg viewBox="0 0 48 48"><rect x="3" y="6" width="9" height="36" rx="4.5" fill="#fff"/><rect x="15" y="6" width="30" height="36" rx="8.5" fill="#fff"/></svg>' }
const only = process.argv.slice(2), old = await import('../src/ui/logos'), wanted = ([id]: [string, unknown]) => !only.length || only.includes(id)
const LOGO: Record<string, string> = only.length ? { ...old.LOGO } : {}, TILE: Record<string, [string, string, number]> = only.length ? { ...old.TILE } : {}
await Promise.all([
  ...Object.entries(AI).filter(wanted).map(async ([id, [file, back, ink, fill = 0.64]]) => { const t = await get(LOBE(file)); if (!t) return console.log('missing', id); LOGO[id] = tidy(t, id); TILE[id] = [back, ink || '#111', fill] }),
  ...Object.entries(PICK).filter(wanted).map(async ([id, l], i) => { if (DRAWN[id]) { LOGO[id] = DRAWN[id]!; TILE[id] = [BACK[id]!, '#fff', 0.62]; return } await Bun.sleep(i * 25); for (const x of l) { const [n, c] = x.startsWith('http') ? [x, ''] : x.split('#') as [string, string?], t = await get(x.startsWith('http') ? x : I(n)); if (t) { LOGO[id] = tidy(t, id).replaceAll('currentColor', c ? `#${c}` : 'currentColor'); if (BACK[id]) TILE[id] = [BACK[id]!, '#fff', 0.64]; return } } console.log('missing', id) }),
])
for (const a of [...APPS, ...SIGNIN]) if (!LOGO[a.slug]) console.log('no mark for', a.slug)
const order = (o: object) => Object.entries(o).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`).join('\n')
await Bun.write(join(import.meta.dir, '..', 'src/ui/logos.ts'), `// Marks of other companies, only used to name their own services. Made by scripts/logos.ts from LobeHub Icons (MIT), gilbarbara/logos (CC0), Simple Icons (CC0), Material Design Icons (Apache 2.0), vscode-icons and skill-icons (MIT)\nexport const LOGO: Record<string, string> = {\n${order(LOGO)}\n}\n/** a mark that stands on a tile of its own: background, colour, how much of the tile it fills */\nexport const TILE: Record<string, [back: string, ink: string, fill: number]> = {\n${order(TILE)}\n}\n`)
console.log(Object.keys(LOGO).length, 'marks', Bun.file(join(import.meta.dir, '..', 'src/ui/logos.ts')).size, 'bytes')
for (const [k, v] of Object.entries(LOGO)) if (v.length > 9000) console.log('large', k, v.length)
