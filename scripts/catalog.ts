// makes src/shared/catalog.json: the apps that connect by signing in, without any key, and what they can do. Source: Composio's public documentation
import { join } from 'node:path'
const APPS: [slug: string, name: string, about: string, kind: string][] = [
  ['gmail', 'Gmail', 'Read, search and write mail', 'first'], ['googlecalendar', 'Google Calendar', 'See your days and plan meetings', 'first'], ['googledrive', 'Google Drive', 'Find and share files', 'first'], ['googledocs', 'Google Docs', 'Read and write documents', 'first'], ['googlesheets', 'Google Sheets', 'Read and fill tables', 'first'], ['slack', 'Slack', 'Read channels and post messages', 'first'], ['github', 'GitHub', 'Code, issues and pull requests', 'first'], ['outlook', 'Outlook', 'Microsoft mail and calendar', 'first'],
  ['googleslides', 'Google Slides', 'Read and make presentations', 'work'], ['googletasks', 'Google Tasks', 'Your to-do lists', 'work'], ['googlemeet', 'Google Meet', 'Meetings and recordings', 'work'], ['googlephotos', 'Google Photos', 'Albums and pictures', 'home'], ['youtube', 'YouTube', 'Videos, channels and playlists', 'home'],
  ['one_drive', 'OneDrive', 'Files at Microsoft', 'work'], ['microsoft_teams', 'Microsoft Teams', 'Chats, channels and meetings', 'work'], ['excel', 'Excel online', 'Workbooks in OneDrive', 'work'], ['share_point', 'SharePoint', 'Sites, lists and files', 'work'],
  ['trello', 'Trello', 'Boards and cards', 'work'], ['asana', 'Asana', 'Tasks and projects', 'work'], ['todoist', 'Todoist', 'Your tasks', 'home'], ['discord', 'Discord', 'Your servers and profile', 'home'], ['linkedin', 'LinkedIn', 'Your profile and posts', 'home'], ['reddit', 'Reddit', 'Read and post in communities', 'home'], ['spotify', 'Spotify', 'Music and playlists', 'home'], ['instagram', 'Instagram', 'Posts of a business account', 'home'], ['facebook', 'Facebook', 'Pages you run', 'home'], ['twitter', 'X', 'Read and write posts', 'home'],
  ['zoom', 'Zoom', 'Meetings and recordings', 'work'], ['calendly', 'Calendly', 'Bookings', 'work'], ['hubspot', 'HubSpot', 'Contacts and deals', 'work'], ['salesforce', 'Salesforce', 'Accounts and leads', 'work'], ['zendesk', 'Zendesk', 'Support tickets', 'work'], ['mailchimp', 'Mailchimp', 'Newsletters', 'work'], ['typeform', 'Typeform', 'Forms and answers', 'work'], ['figma', 'Figma', 'Designs and comments', 'build'], ['gitlab', 'GitLab', 'Code and merge requests', 'build'], ['webflow', 'Webflow', 'Sites and content', 'build'], ['miro', 'Miro', 'Whiteboards', 'work'], ['box', 'Box', 'Files', 'work'], ['shopify', 'Shopify', 'Products and orders', 'work'], ['ticktick', 'TickTick', 'Your tasks', 'home'], ['strava', 'Strava', 'Runs and rides', 'home'],
]
const out: unknown[] = []
await Promise.all(APPS.map(async ([slug, name, about, kind], i) => {
  await Bun.sleep(i * 60)
  const get = async (n = 3): Promise<{ status: number; t: string }> => { try { const r = await fetch(`https://docs.composio.dev/toolkits/${slug}.md`, { signal: AbortSignal.timeout(15000) }); return { status: r.status, t: r.ok ? await r.text() : '' } } catch (e) { if (n < 2) throw e; return get(n - 1) } }
  const { status, t } = await get()
  const managed = /Composio-managed OAuth available\?\*\* Yes/.test(t)
  const tools = [...t.matchAll(/^#{2,4} (.+)\r?\n+\*\*Slug:\*\* `([A-Z0-9_]+)`(?:\r?\n\*\*Tags:\*\*[^\n]*)?\r?\n+([^\n]*)/gm)].map((m) => [m[2]!, m[1]!.trim(), m[3]!.replace(/\s+/g, ' ').slice(0, 120)])
  if (!managed || !tools.length) return console.log(`left out: ${slug} (${status}, ${managed ? 'no actions found' : 'needs a key of its own'})`)
  out[i] = { slug, name, about, kind, tools }
}))
const l = out.filter(Boolean) as { slug: string; name: string; about: string; kind: string; tools: string[][] }[]
await Bun.write(join(import.meta.dir, '..', 'src/shared/signin.json'), `${JSON.stringify(l.map(({ tools, ...a }) => ({ ...a, tools: tools.length })))}\n`)
await Bun.write(join(import.meta.dir, '..', 'src/shared/catalog.json'), `${JSON.stringify(Object.fromEntries(l.map((a) => [a.slug, a.tools])))}\n`)
console.log(l.length, 'apps', l.reduce((n, a) => n + a.tools.length, 0), 'actions')
