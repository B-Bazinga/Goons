import type { All, Bot, Connection, Deed, Job, Message, Plan, Used } from '../../src/shared/types'
import { CREW } from '../../src/ui/bots/goons'

/** Made-up people, shops and numbers. Nothing here comes from anybody's computer. */
export const NOW = Date.now(), MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR
export const HOME = 'C:\\Users\\you\\Goons'
const midnight = new Date(NOW).setHours(0, 0, 0, 0)
/** a time on an earlier day, or on this one as long as it has passed */
const at = (days: number, h: number, m = 0) => { const t = midnight - days * DAY + h * HOUR + m * MIN; return t < NOW - 20 * MIN ? t : t - DAY }

const goon = (id: string, name: string, role: string, job: string, tools: Bot['tools'], more: Partial<Bot> = {}): Bot => {
  const { role: _r, mood: _m, line, ...looks } = CREW[name]!
  return { id, at: NOW - 20 * DAY + id.length, name, role, job, line, tools, talk: { length: 1, humour: 1 }, looks: { hat: 'none', ...looks } as Bot['looks'], ...more }
}
const PLANETS = '<!doctype html><meta charset="utf-8"><title>Planets</title><style>body{margin:0;height:100vh;background:radial-gradient(circle at 50% 120%,#3b2a63,#0b0d1c 70%);color:#fff;font:600 16px system-ui;display:grid;place-items:center;overflow:hidden}h1{position:absolute;top:18px;font-size:30px;margin:0}div{position:absolute;border:1px solid #ffffff33;border-radius:50%;display:grid;animation:r linear infinite}i{width:var(--s);height:var(--s);border-radius:50%;background:var(--c);margin:calc(var(--s)/-2) auto}@keyframes r{to{transform:rotate(1turn)}}b{width:64px;height:64px;border-radius:50%;background:#ffc94b;box-shadow:0 0 60px #ffb000}</style><h1>Eight planets, one sun</h1><b></b><div style="width:110px;height:110px;animation-duration:5s"><i style="--s:9px;--c:#c9b8a0"></i></div><div style="width:160px;height:160px;animation-duration:9s"><i style="--s:15px;--c:#e8b06a"></i></div><div style="width:220px;height:220px;animation-duration:14s"><i style="--s:16px;--c:#5fa8ff"></i></div><div style="width:280px;height:280px;animation-duration:22s"><i style="--s:12px;--c:#ff6d4a"></i></div><div style="width:380px;height:380px;animation-duration:36s"><i style="--s:36px;--c:#d9a877"></i></div>'
export const LAMP = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Little Lamp Shop</title><style>*{box-sizing:border-box;margin:0}body{font:17px/1.5 Georgia,serif;background:#16120d;color:#f6ead3}header{height:62vh;min-height:300px;display:grid;place-content:center;text-align:center;background:radial-gradient(circle at 50% 8%,#ffcf7a 0,#c67a2b 14%,#3b2411 46%,#16120d 72%)}h1{font-size:clamp(38px,7vw,76px);letter-spacing:-.03em;line-height:1}p{opacity:.8;margin-top:14px}button{margin:26px auto 0;font:600 16px system-ui;padding:14px 22px;border:0;border-radius:99px;background:#ffd27d;color:#2a1807;cursor:pointer}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:14px;padding:26px;max-width:900px;margin:auto}div{background:#231b12;border-radius:16px;padding:18px}i{display:block;height:110px;border-radius:10px;background:radial-gradient(circle at 50% 0,#ffe2a5,#8d5520 60%,#3a2412)}b{display:block;margin-top:12px}.off header{background:#0d0b08}.off i{filter:brightness(.35)}</style><header><h1>Little Lamp Shop</h1><p>Forty lamps, one switch.</p><button onclick="document.body.classList.toggle(\'off\')">Turn the light off</button></header><main><div><i></i><b>Arc 2</b>₹2,450</div><div><i></i><b>Fold</b>₹2,890</div><div><i></i><b>Desk One</b>₹1,990</div></main></html>'
/** the pages of the example that can be opened and used */
export const PAGES: Record<string, string> = { shop: LAMP, planets: PLANETS }
export const FILES: Record<string, { path: string; text: string; at?: number }[]> = {
  lamps: [
    { path: 'suppliers.csv', text: 'Supplier,Lamp,Price,Delivery,Warranty\nBrightworks,Arc 2,₹2,450,3 days,2 years\nLumen & Co,Fold,₹2,890,5 days,1 year\nNorthlight,Desk One,₹1,990,9 days,3 years\n'.replace('₹2,450', '"₹2,450"').replace('₹2,890', '"₹2,890"').replace('₹1,990', '"₹1,990"') },
    { path: 'recommendation.md', text: '# Take Brightworks\n\nNorthlight is ₹460 cheaper, but takes **nine days**. You said the shelf must be full by Friday.\n\n1. Order 40 of the Arc 2\n2. Ask for the price for 50\n3. Keep Northlight for the spring\n' },
  ],
  numbers: [
    { path: 'week.md', text: '# Last week\n\n**₹1,84,200**, up 12%. The desk lamps did it.\n\n| Day | Sales |\n|---|---|\n| Monday | ₹22,400 |\n| Friday | ₹41,900 |\n| Saturday | ₹38,100 |\n' },
    { path: 'sales.csv', text: 'Day,Orders,Sales\nMon,14,22400\nTue,12,19800\nWed,15,23100\nThu,13,20700\nFri,26,41900\nSat,24,38100\nSun,11,18200\n' },
  ],
  goa: [{ path: 'weekend.md', text: '# Goa, two days\n\n**Friday** Night train, 23:05\n\n**Saturday** Fontainhas on foot, then the beach at Ashwem\n\n**Sunday** Late breakfast, train at 15:10\n' }],
  brief: [{ path: 'morning.md', text: '# Good morning\n\n- Two mails need you. **Kavya** asks about her delivery.\n- 11:00 call with Brightworks\n- Rain from four. Take the umbrella.\n' }],
  poster: [{ path: 'planets.html', text: PLANETS }],
}
export const size = (t: string) => new TextEncoder().encode(t).length

const point = (text: string, proof?: string, ok = true) => ({ text, ...(proof ? { ok, proof } : {}) })
const job = (id: string, title: string, bot: string, start: number, mins: number, points: Job['points'], more: Partial<Job> = {}): Job => ({
  id, at: start, request: title, title, bot, checker: 'wren', state: 'done', folder: `${HOME}\\${title}`, home: 'boss', points, rounds: 0, plan: 'claude', sessions: {}, grants: [],
  trail: [{ at: start, who: bot }, { at: start + mins * 0.8 * MIN, who: 'wren' }], ended: start + mins * MIN, ...more,
})
const jobs: Job[] = [], messages: Message[] = [], deeds: Deed[] = []
let n = 0
export const id = () => `x${++n}`
const say = (t: number, room: string, from: string, text: string, more: Partial<Message> = {}) => { messages.push({ id: id(), at: t, room, from, kind: 'text', text, ...more }) }
const did = (j: Job, who: string, mins: number, what: string, detail: string, by = 'It only reads, and that needs no permission.', more: Partial<Deed> = {}) => { deeds.push({ id: id(), at: j.at + mins * MIN, job: j.id, bot: who, plan: j.plan, what, detail, verdict: 'free', by, ...more }) }
/** a finished job, told in its own room and in the one it was given in */
function told(j: Job, ask: string, text: string, answer: string) {
  jobs.push(j)
  const room = j.home || 'boss'
  if (ask) { say(j.at - 9000, room, 'you', ask); say(j.at - 9000, j.id, 'you', ask) }
  say(j.at, room, 'boss', text, { kind: 'job', job: j.id })
  say(j.ended!, room, 'boss', answer, { kind: 'result', job: j.id })
  say(j.ended!, j.id, 'boss', answer, { kind: 'result', job: j.id })
}
const OWN = 'It is in the job’s own folder.'
const week = job('numbers', 'Last week in numbers', 'tally', at(2, 9, 10), 6, [point('The total matches the bank file', 'I added all seven days myself: ₹1,84,200.'), point('Every day is in the table', 'Seven rows, Monday to Sunday.')], { home: 'chat:shop1' })
told(week, 'What did we sell last week?', 'Tally knows where the numbers are.', 'You sold for **₹1,84,200**, 12% more than the week before. Friday was the best day.')
did(week, 'tally', 1, 'Read bank.csv', 'C:\\Users\\you\\Documents\\bank.csv'); did(week, 'tally', 3, 'Changed sales.csv', `${week.folder}\\sales.csv`, OWN); did(week, 'tally', 4, 'Changed week.md', `${week.folder}\\week.md`, OWN); did(week, 'wren', 5, 'Read sales.csv', `${week.folder}\\sales.csv`)
const goa = job('goa', 'Weekend in Goa', 'milo', at(1, 18, 20), 14, [point('Trains there and back, with times', 'Both are on the railway’s own page.'), point('One place to stay, under ₹6,000', 'The Lemon House, ₹4,800 a night.'), point('Dinner on Saturday is booked', 'Nothing was booked. It would have needed your card.', false)], { home: 'chat:goa1', state: 'notdone', plan: 'chatgpt' })
goa.why = 'Dinner is not booked, because paying is yours alone.'
jobs.push(goa)
say(goa.at - 9000, 'chat:goa1', 'you', 'Plan two days in Goa for us, and book dinner on Saturday'); say(goa.at, 'chat:goa1', 'boss', 'I hired Milo for this. He has a thing for timetables.', { kind: 'job', job: 'goa' })
for (const r of ['chat:goa1', 'goa']) say(goa.ended!, r, 'boss', goa.why, { kind: 'result', job: 'goa', answer: 'Night train on Friday at 23:05, back on Sunday at 15:10. The Lemon House has a room for **₹4,800**. For Saturday I would take Viva Panjim.' })
did(goa, 'milo', 2, 'Searched the web for “train Pune Goa Friday”', 'train Pune Goa Friday'); did(goa, 'milo', 6, 'Opened irctc.co.in', 'https://www.irctc.co.in'); did(goa, 'milo', 9, 'Changed weekend.md', `${goa.folder}\\weekend.md`, OWN)
const poster = job('poster', 'Planet poster', 'rivet', at(3, 16, 5), 9, [point('All planets move around the sun', 'I opened the page and watched one turn.'), point('A ten year old can read it', 'Big letters, short words.')], { home: 'chat:school1' })
told(poster, 'Make a page about the planets for my daughter’s class, one that moves', 'Rivet builds it as a web page.', 'It is one file, `planets.html`. Open it in any browser, also without internet.')
did(poster, 'rivet', 3, 'Changed planets.html', `${poster.folder}\\planets.html`, OWN); did(poster, 'wren', 8, 'Read planets.html', `${poster.folder}\\planets.html`)
const lamps = job('lamps', 'Three lamp suppliers', 'finch', at(0, 9, 40), 11, [point('Three suppliers with price and delivery', 'All three prices are on their own pages today.'), point('One of them is recommended, with a reason', 'Brightworks, because of the three days.')], { home: 'chat:shop2' })
told(lamps, 'Compare three suppliers for desk lamps. The shelf must be full by Friday', 'Finch looks around, Wren checks it.', 'Take **Brightworks**: ₹2,450, here in three days. Northlight is cheaper, but too slow for Friday.')
did(lamps, 'finch', 1, 'Searched the web for “desk lamp wholesale India”', 'desk lamp wholesale India'); did(lamps, 'finch', 4, 'Opened brightworks.example', 'https://brightworks.example/arc-2'); did(lamps, 'finch', 5, 'Opened northlight.example', 'https://northlight.example'); did(lamps, 'finch', 8, 'Changed suppliers.csv', `${lamps.folder}\\suppliers.csv`, OWN); did(lamps, 'finch', 9, 'Changed recommendation.md', `${lamps.folder}\\recommendation.md`, OWN); did(lamps, 'wren', 10, 'Opened brightworks.example', 'https://brightworks.example/arc-2')
const brief = job('brief', 'Morning brief', 'ember', at(0, 8), 3, [point('Mail and calendar of today are in it', 'I compared it with both.')], { flow: 'f1' })
jobs.push(brief)
say(brief.at, 'boss', 'boss', 'It is eight. Ember starts your morning brief.', { kind: 'job', job: 'brief' })
for (const r of ['boss', 'brief']) say(brief.ended!, r, 'boss', 'Good morning. **Two mails need you**, the call with Brightworks is at 11:00, and it rains from four.', { kind: 'result', job: 'brief' })
did(brief, 'ember', 0.5, 'Looked in Gmail: Search mail', 'GMAIL_FETCH_EMAILS\nquery: is:unread'); did(brief, 'ember', 1, 'Looked in Google Calendar: List events', 'GOOGLECALENDAR_EVENTS_LIST\nday: today'); did(brief, 'ember', 2, 'Changed morning.md', `${brief.folder}\\morning.md`, OWN)
// the days before, for the activity page
const OLD: [number, number, number, string, string][] = [[1, 9, 22, 'tally', 'Sort the receipts'], [1, 11, 35, 'rivet', 'Slow page on the shop'], [1, 14, 12, 'pip', 'Answer three customers'], [2, 14, 40, 'rivet', 'Clean up the photos folder'], [3, 10, 18, 'finch', 'Rules for posting batteries'], [4, 9, 25, 'pip', 'Invitation for Saturday'], [5, 13, 30, 'finch', 'Which printer to buy'], [6, 10, 15, 'tally', 'Budget for next month']]
for (const [d, h, m, who, title] of OLD) { const j = job(`o${d}${h}`, title, who, at(d, h, 5 * d), m, [point('It does what was asked', 'I looked at the result and it does.')], { plan: d % 2 ? 'claude' : 'chatgpt' }); told(j, title, 'On it.', 'Done, and checked.'); did(j, who, 2, 'Read notes.md', `${j.folder}\\notes.md`); did(j, who, m * 0.6, 'Changed result.md', `${j.folder}\\result.md`, OWN); FILES[j.id] = [{ path: 'result.md', text: `# ${title}\n\nAll of it is here, in the order you asked for.\n` }] }
// one that waits for the person
const kavya: Job = { ...job('kavya', 'Answer Kavya', 'pip', NOW - 4 * MIN, 0, [point('Kavya knows when her lamp comes'), point('The tone is yours')]), state: 'asking', ended: undefined, checker: undefined, now: 'Waiting for your yes', trail: [{ at: NOW - 4 * MIN, who: 'pip' }] }
jobs.push(kavya)
for (const r of ['boss', 'kavya']) say(kavya.at - 7000, r, 'you', 'Kavya asks where her lamp is. Answer her, please')
say(kavya.at, 'boss', 'boss', 'Pip looks up the parcel and writes to her.', { kind: 'job', job: 'kavya' })
say(kavya.at + 1.4 * MIN, 'kavya', 'pip', 'The parcel left Mumbai this morning. I have the mail ready.')
did(kavya, 'pip', 0.6, 'Looked in Gmail: Search mail', 'GMAIL_FETCH_EMAILS\nquery: from:kavya'); did(kavya, 'pip', 1.1, 'Opened track.example', 'https://track.example/LMP-2041')
const diagram = 'Here is the way of an order, from the click to the door:\n\n```mermaid\nflowchart LR\n  A[Order comes in] --> B{In stock?}\n  B -- yes --> C[Pack it]\n  B -- no --> D[Order from Brightworks]\n  D --> C\n  C --> E[Hand it to the post]\n  E --> F[Mail with the number]\n```\n\nThe two days are lost at **Order from Brightworks**.'
say(at(2, 15), 'chat:shop3', 'you', 'Draw me how an order moves through the shop'); say(at(2, 15) + 40000, 'chat:shop3', 'boss', diagram)

const plan = (p: Partial<Plan>): Plan => ({ at: 0, program: '', found: true, signedIn: true, on: true, meters: [], models: [], model: '', seen: NOW, ...p } as Plan)
export const evening = () => { const d = new Date(); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 3); return +d }
const days = (k: number) => { const d = new Date(NOW - k * DAY); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const usage: Used[] = []
for (let k = 0; k < 30; k++) for (const [i, [p, b, m, base]] of ([['claude', 'rivet', 'claude-opus-5-6', 310], ['claude', 'finch', 'claude-sonnet-5-6', 190], ['chatgpt', 'tally', 'gpt-5.5', 230], ['gemini', 'pip', 'gemini-3-flash', 90], ['groq1', 'boss', 'gpt-oss-120b', 60]] as const).entries()) { const f = 0.35 + 0.65 * Math.abs(Math.sin(k * 1.7 + i * 2.1)); usage.push({ id: `${k}${p}${b}`, at: NOW - k * DAY, day: days(k), plan: p, bot: b, model: m, input: Math.round(base * 1000 * f), output: Math.round(base * 40 * f), cached: Math.round(base * 620 * f), turns: 4, ...(p === 'groq1' ? { cost: +(0.021 * f).toFixed(4) } : {}) }) }
const tool = (name: string, title: string, reads: boolean) => ({ name, title, about: title, reads })
const app = (slug: string, name: string, kind: 'hub' | 'mcp', tools: Connection['tools']): Connection => ({ id: slug, at: NOW - 9 * DAY, kind, name, slug: kind === 'hub' ? `hub-${slug}` : slug, state: 'ready', url: slug, tools, used: NOW - 2 * HOUR })
const next = (h: number) => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(h, 0, 0, 0); return +d }

export const ALL: All = {
  bots: [
    goon('boss', 'Concierge', 'Your right hand', 'Your right hand. Talks with you, does plain jobs himself, brings in goons for the rest, and answers for the result.', ['read', 'write', 'run', 'web'], { at: 1 }),
    goon('rivet', 'Rivet', 'Code', 'Finds a bug, fixes it and shows you that it works.', ['read', 'write', 'run', 'web']),
    goon('pip', 'Pip', 'Mail', 'Reads the mail, writes answers in your tone, and never sends one without your yes.', ['read', 'write', 'web']),
    goon('tally', 'Tally', 'Numbers', 'Turns files and figures into the page you needed.', ['read', 'write']),
    goon('ember', 'Ember', 'Early shift', 'Runs what has to be ready before you are.', ['read', 'write', 'web']),
    { ...goon('finch', 'Wren', 'Research', 'Reads the web and gives a source for every claim.', ['read', 'write', 'web']), name: 'Finch', line: 'One more tab. Just one.', looks: { kind: 'lens', color: 'sky', hat: 'cap', face: 'Curious', seed: 14, tempo: 0.9 } },
    { ...goon('milo', 'Wren', 'Travel', 'Finds the way there and back.', ['read', 'write', 'web']), name: 'Milo', line: 'Platform nine. Bring snacks.', looks: { kind: 'ticket', color: 'violet', hat: 'none', wear: 'shades', face: 'Cheeky', seed: 9, tempo: 0.8 }, left: at(1, 18, 40) },
    goon('wren', 'Wren', 'Second look', 'Looks over finished work with fresh eyes. Does not take anybody’s word for it.', ['read', 'run', 'web'], { left: 1 }),
  ],
  jobs, messages, deeds,
  asks: [{ id: 'ask-kavya', at: NOW - 2 * MIN, job: 'kavya', bot: 'pip', title: 'Send mail in Gmail?', detail: 'To: Kavya\nSubject: Your lamp is on its way\n\nHi Kavya, your Arc 2 left Mumbai this morning and should be with you on Thursday before noon. Sorry for the wait!', undo: 'Goons cannot take back what happens in Gmail.', canUndo: false, key: 'k' }],
  plans: [
    plan({ id: 'claude', name: 'Claude', order: 1, models: ['opus', 'sonnet', 'haiku'], model: 'opus', meters: [{ name: '5 hours', used: 0.62, resets: evening() }, { name: 'Week', used: 0.34, resets: NOW + 3 * DAY }] }),
    plan({ id: 'chatgpt', name: 'ChatGPT', order: 2, models: ['gpt-5.5', 'gpt-5.6'], model: 'gpt-5.5', meters: [{ name: '5 hours', used: 0.18, resets: NOW + 4 * HOUR }] }),
    plan({ id: 'gemini', name: 'Gemini', order: 3, models: ['gemini-3-pro', 'gemini-3-flash'], model: 'gemini-3-flash', meters: [{ name: 'Today', used: 0.76, resets: next(0) }] }),
    plan({ id: 'groq1', name: 'Groq', order: 4, engine: 'key', maker: 'groq', key: 'x7Qa', models: ['gpt-oss-120b'], model: 'gpt-oss-120b', cap: 500000, meters: [{ name: 'Today', used: 0.09, resets: next(0) }] }),
    plan({ id: 'opencode', name: 'OpenCode', order: 5, found: false, signedIn: false, on: false }),
  ],
  settings: [{ id: 'settings', at: 0, reserve: 10, started: true, theme: 'dark', step: 1, settled: true, about: 'I run a small lamp shop. Prices in rupees. Keep it short.', rules: {} }],
  usage,
  connections: [
    app('gmail', 'Gmail', 'hub', [tool('GMAIL_FETCH_EMAILS', 'Search mail', true), tool('GMAIL_SEND_EMAIL', 'Send mail', false), tool('GMAIL_CREATE_DRAFT', 'Make a draft', false)]),
    app('googlecalendar', 'Google Calendar', 'hub', [tool('GOOGLECALENDAR_EVENTS_LIST', 'List events', true), tool('GOOGLECALENDAR_CREATE_EVENT', 'Create an event', false)]),
    app('notion', 'Notion', 'mcp', [tool('search', 'Search pages', true), tool('update', 'Change a page', false)]),
    app('exa', 'Exa web search', 'mcp', [tool('web_search_exa', 'Web search', true)]),
  ],
  flows: [
    { id: 'f1', at: NOW - 12 * DAY, name: 'Morning brief', goal: 'One short note with what matters today', steps: [{ text: 'Read the unread mail and pick what needs me.' }, { text: 'Look at the calendar and the weather.' }, { text: 'Write one note, five lines at most.' }], done: ['Mail and calendar of today are in it'], bot: 'ember', when: { every: 'week', at: '08:00', days: [1, 2, 3, 4, 5] }, state: 'on', next: next(8), last: brief.at, failed: 0 },
    { id: 'f2', at: NOW - 6 * DAY, name: 'New supplier', goal: 'A supplier checked before the first order', steps: [{ text: 'Look up the firm and its reviews.', bot: 'finch' }, { text: 'Compare the price with ours.', bot: 'tally' }, { text: 'Write to them and ask for a sample.', bot: 'pip', ask: true }], done: ['Price, delivery and two sources are there'], bot: 'finch', when: { every: 'no' }, state: 'on', failed: 0 },
  ],
  lessons: [{ id: 'l1', at: NOW - 5 * DAY, text: 'Always give prices in rupees.' }, { id: 'l2', at: NOW - 2 * DAY, text: 'Never write to a customer after eight in the evening.', bot: 'pip' }],
  chats: [
    { id: 'chat:shop2', at: lamps.at, last: lamps.ended!, title: 'Lamp suppliers', project: 'shop' }, { id: 'chat:shop1', at: week.at, last: week.ended!, title: 'Monday numbers', project: 'shop' }, { id: 'chat:shop3', at: at(2, 15), last: at(2, 15), title: 'How an order moves', project: 'shop' },
    { id: 'chat:goa1', at: goa.at, last: goa.ended!, title: 'Two days in Goa' }, { id: 'chat:school1', at: poster.at, last: poster.ended!, title: 'Planet poster' },
  ],
  projects: [{ id: 'shop', at: NOW - 14 * DAY, name: 'Lamp shop', about: 'A small shop for desk lamps. Customers are in India.' }],
}
