import { makerOf, MAKERS } from '../shared/makers'
import type { Plan, RuleId, Used } from '../shared/types'
import { badge, logo, ring, setUp, short, size } from './chat'
import { bot, esc, ic, today, when } from './dom'
import { wordmark } from './mark'
import { modelName, pick } from './pick'
import { botBy, known, left, plans, S, type Section, settings, ZONE, zone } from './state'

const SECTIONS: [Section, string, string][] = [['home', 'Overview', 'home'], ['ai', 'AI providers', 'ai'], ['usage', 'Usage', 'usage'], ['rules', 'Rules', 'rules'], ['general', 'General', 'general'], ['data', 'Your data', 'data'], ['about', 'About', 'about']]
const err = () => (S.error && !S.dialog ? `<p class="er" role="alert">${esc(S.error)}</p>` : '')
const head = (t: string, m: string, act = '') => `<header class="ph"><div><h1>${t}</h1><p class="m">${m}</p></div>${act}</header>${err()}`
const sw = (on: boolean, act: string, title: string, about: string) => `<button class="sw" role="switch" aria-checked="${on}" ${act}><span><b>${title}</b><span class="m">${about}</span></span><i></i></button>`

const how = (p: Plan) => (!p.signedIn || !p.found ? p.note || (p.setup ? 'Being set up' : 'Not connected') : p.engine === 'key' ? (makerOf(p.maker)?.local ? 'On this computer' : p.key ? `Key ending in ${p.key}` : 'Without a key') : p.id === 'claude' ? 'Your plan, through Claude Code' : p.id === 'gemini' ? 'Your plan, through Google’s Antigravity' : p.id === 'opencode' ? 'Through OpenCode, with the models it offers you' : 'Your plan, through Codex')
function meters(p: Plan): string {
  const keep = p.engine === 'key' ? 0 : settings().reserve
  if (p.outUntil && p.outUntil > Date.now() && !p.meters.some((m) => m.used >= 0.995)) return `<div class="mts"><div class="mt"><span><b>Allowance</b><span class="m">Back at ${when(p.outUntil)}</span><b class="us n" data-z="out"><i></i>Used up</b></span><div class="bar" data-z="out" role="img" aria-label="Used up"><i style="width:100%"></i></div></div></div>`
  if (!p.meters.length) return p.engine === 'key' ? '' : `<p class="m">${p.signedIn ? (p.id === 'opencode' ? `${esc(p.name)} does not say how much is left${p.seen ? `. It still had some at ${when(p.seen)}` : ''}. If it runs out, the next provider carries on.` : 'Shows what is left after the first job.') : ''}</p>`
  return `<div class="mts">${p.meters.map((m) => { const gone = m.resets && m.resets < Date.now(), u = Math.min(100, Math.round((gone ? 0 : m.used) * 100)), z = zone(u / 100); return `<div class="mt"><span><b>${esc(m.name)}</b><span class="m">${gone ? 'Refilled' : m.resets ? `Refills ${today(m.resets) ? 'at ' : ''}${when(m.resets)}` : ''}</span><b class="us n" data-z="${z}"><i></i>${z === 'out' ? 'Used up' : `${u}% used`}</b></span><div class="bar" data-z="${z}" role="img" aria-label="${u} percent used. ${ZONE[z]}"><i style="width:${u}%"></i>${keep ? `<u style="width:${keep}%"></u>` : ''}</div></div>` }).join('')}</div>`
}
const ready = (p: Plan) => p.found && p.signedIn
function provider(p: Plan, i: number, n: number): string {
  const out = p.outUntil && p.outUntil > Date.now(), ok = p.found && p.signedIn
  return `<article class="card pv" data-key="p-${p.id}"><header>${logo(p.id, 34)}<div><h2>${esc(p.name)}</h2><p class="${ok || !p.found ? 'm' : 'cl'}">${esc(how(p))}${out ? `. Used up until ${when(p.outUntil!)}` : ''}</p></div>${ok && p.on ? (i ? `<button class="b" data-tone="text" data-do="plan-first" data-id="${p.id}">Use first</button>` : n > 1 ? '<span class="pill">Used first</span>' : '') : ''}${ok || p.engine === 'key' ? `<button role="switch" aria-checked="${p.on}" aria-label="Use ${esc(p.name)}" data-do="plan-on" data-id="${p.id}"><i></i></button>` : ''}</header>
${ok && !p.setup ? '' : setUp(p)}${ok ? meters(p) : ''}<footer>${ok && p.models.length ? `<div class="fld"><span>Model</span>${pick({ act: 'model', id: p.id, label: `Model of ${p.name}`, now: p.model, list: p.models.map(modelName) })}</div>` : ''}${p.engine === 'key' ? `<div class="fld"><span>Limit for a day</span>${pick({ act: 'cap', id: p.id, label: 'Limit for a day', now: String(p.cap || 0), list: [0, 100e3, 500e3, 1e6, 5e6, 20e6].map((c) => ({ v: String(c), name: c ? `${short(c).replace('.0', '')} tokens` : 'None' })) })}</div><span class="gap"></span><button class="b" data-tone="text" data-do="provider" data-v="${p.maker}" data-id="${p.id}">${p.key ? 'Change the key' : 'Change'}</button>${S.sure === p.id ? `<button class="b" data-tone="quiet" data-do="provider-remove" data-id="${p.id}">Remove it and its key</button>` : `<button class="b" data-tone="text" data-do="sure" data-id="${p.id}">Remove</button>`}` : ''}</footer></article>`
}
function ai(): string {
  const l = plans().sort((a, b) => Number(ready(b)) - Number(ready(a))), ok = l.filter((p) => p.on && p.found && p.signedIn), keep = settings().reserve, own = l.some((p) => p.engine !== 'key' && p.signedIn)
  return `${head('AI providers', ok.length > 1 ? 'If one runs out in the middle of a job, the next one carries on.' : 'Add a second one, and jobs carry on when the first runs out.', `<button class="b" data-tone="quiet" data-do="look">${ic('again', 16)}${S.looking ? 'Looking…' : 'Look for plans again'}</button>`)}
<div class="stack">${l.map((p, i) => provider(p, i, l.length)).join('')}</div>
${own ? `<section class="card rs"><div><h2><label for="keep">Keep some of your plan for yourself</label></h2><p class="m">Goons stops using a plan when this much is left. It is the striped end of each bar.</p></div><input type="range" id="keep" data-in="reserve" min="0" max="50" step="5" value="${keep}"><b class="n">${keep}%</b></section>` : ''}
<h2 class="sh0">Add a provider</h2><p class="m">Paid by use, or free on this computer. The same rules hold, whoever does the thinking.</p>
<div class="grid">${MAKERS.map((m) => `<button class="tile" data-do="provider" data-v="${m.id}">${m.id === 'custom' ? `<span class="lg lt" style="--o:38px">${ic('globe', 20)}</span>` : badge(m.id === 'openai' ? 'chatgpt' : m.id, m.name, 30)}<span><b>${esc(m.name)}</b><span class="m">${esc(m.about)}</span></span></button>`).join('')}</div>`
}

const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const sum = (l: Used[]) => l.reduce((n, u) => ({ all: n.all + u.input + u.output, out: n.out + u.output, cached: n.cached + u.cached, cost: n.cost + (u.cost || 0), turns: n.turns + u.turns, paid: n.paid || u.cost !== undefined }), { all: 0, out: 0, cached: 0, cost: 0, turns: 0, paid: false })
const money = (n: number) => (n === 0 ? '$0' : n < 0.01 ? 'under $0.01' : `$${n.toFixed(2)}`)
const nameOf = (id: string) => plans().find((p) => p.id === id)?.name || 'Removed provider'
/** how far each plan is, first of all */
function measured(): string {
  const l = plans().filter((p) => p.on && p.signedIn && (p.meters.length || (p.outUntil && p.outUntil > Date.now())))
  return l.length ? `<section class="card um"><div class="gh"><h2>Your plans</h2>${LEGEND}</div>${l.map((p) => `<div>${logo(p.id, 24)}<b>${esc(p.name)}</b>${meters(p)}</div>`).join('')}</section>` : ''
}
function usage(): string {
  const days = Array.from({ length: S.days }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - S.days + 1 + i); return d }), from = key(days[0]!)
  const l = S.data!.usage.filter((u) => u.day >= from), t = sum(l), jobs = S.data!.jobs.filter((j) => !j.part && key(new Date(j.at)) >= from)
  // a provider keeps its colour, whatever the days shown
  const every = [...plans().map((p) => p.id), ...S.data!.usage.map((u) => u.plan)].filter((x, i, a) => a.indexOf(x) === i), here = every.filter((p) => l.some((u) => u.plan === p)), hue = (p: string) => `var(--c${Math.min(6, every.indexOf(p) + 1)})`
  const tot = days.map((d) => sum(l.filter((u) => u.day === key(d))).all), raw = Math.max(1000, ...tot), unit = 10 ** Math.floor(Math.log10(raw)), top = [1, 2, 2.5, 5, 10].map((x) => x * unit).find((x) => x >= raw)!
  const tip = (d: Date) => `<span class="tp2"><b>${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</b>${here.map((p) => [p, sum(l.filter((u) => u.day === key(d) && u.plan === p)).all] as const).filter((x) => x[1]).map(([p, n]) => `<span><i style="background:${hue(p)}"></i>${esc(nameOf(p))}<b class="n">${short(n)}</b></span>`).join('') || '<span>Nothing used</span>'}</span>`
  const chart = `<figure class="card uc"><figcaption><h2>Tokens a day</h2>${here.length > 1 ? `<div class="lgd">${here.map((p) => `<span><i style="background:${hue(p)}"></i>${esc(nameOf(p))}</span>`).join('')}</div>` : ''}</figcaption><div class="plot"><div class="ya">${[1, 0.5, 0].map((x) => `<span class="n">${short(top * x).replace('.0', '')}</span>`).join('')}</div><div class="cols" style="--n:${days.length}">${days.map((d, i) => { const now = key(d); return `<button class="col${i > days.length * 0.7 ? ' rt0' : ''}" aria-label="${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}: ${short(tot[i]!)} tokens"><span class="stk">${here.map((p) => [p, sum(l.filter((u) => u.day === now && u.plan === p)).all] as const).filter((x) => x[1]).map(([p, n]) => `<i style="height:${((n / top) * 100).toFixed(2)}%;background:${hue(p)}"></i>`).join('')}</span><span class="dy n">${S.days <= 7 ? d.toLocaleDateString('en-GB', { weekday: 'short' }) : (days.length - 1 - i) % 5 === 0 ? d.getDate() : ''}</span>${tip(d)}</button>` }).join('')}</div></div></figure>`
  const table = (title: string, of: (u: Used) => string, show: (id: string) => string) => { const ids = [...new Set(l.map(of))].map((id) => [id, sum(l.filter((u) => of(u) === id))] as const).sort((a, b) => b[1].all - a[1].all); return `<section class="card tb1"><table><thead><tr><th>${title}</th><th>Share</th><th>Tokens</th><th>Cost</th></tr></thead><tbody>${ids.map(([id, s]) => `<tr><td>${show(id)}</td><td><span class="shr"><i style="width:${Math.max(1, (s.all / t.all) * 100).toFixed(1)}%"></i></span></td><td class="n">${short(s.all)}</td><td class="n m">${s.paid ? money(s.cost) : 'not given'}</td></tr>`).join('')}</tbody></table></section>` }
  const none = '<section class="card emp"><h2>Nothing used in these days</h2><p class="m">After the first job, this page shows which goon and which AI used how much.</p></section>'
  return `${head('Usage', 'What the goons used, on this computer. Your plans may also be used elsewhere.', `<div class="seg" role="group" aria-label="Days">${[7, 30].map((d) => `<button data-do="days" data-v="${d}" aria-pressed="${S.days === d}">${d} days</button>`).join('')}</div>`)}
<dl class="tiles"><div class="card"><dt>Tokens</dt><dd>${short(t.all)}</dd><p class="m">${t.all ? `${Math.round((t.cached / t.all) * 100)}% of it repeated, which costs less` : 'read and written'}</p></div><div class="card"><dt>Jobs</dt><dd>${jobs.length}</dd><p class="m">${jobs.filter((j) => j.state === 'done').length} done and proven</p></div><div class="card"><dt>Paid by use</dt><dd>${t.paid ? money(t.cost) : '$0'}</dd><p class="m">${t.paid ? 'where the price is known' : 'your plans are paid by the month'}</p></div></dl>
${measured()}${l.length ? `${chart}<div class="two">${table('Goon', (u) => u.bot, (id) => `<span class="rw">${bot(botBy(id), 22)}${esc(botBy(id)?.name || 'A goon that left')}</span>`)}${table('Model', (u) => `${u.plan}|${u.model}`, (id) => { const [p, m] = id.split('|') as [string, string]; return `<span class="rw">${logo(p, 14)}<span title="${esc(nameOf(p))}, ${esc(m)}">${esc(modelName(m).name)}</span></span>` })}</div>` : none}`
}
const looks = () => [['dark', 'Dark'], ['light', 'Light'], ['auto', 'Like Windows']].map(([v, n]) => `<button data-do="theme" data-v="${v}" aria-pressed="${(settings().theme || 'dark') === v}">${n}</button>`).join('')
const LEGEND = `<p class="zl">${(['ok', 'near', 'out'] as const).map((k) => `<span class="us" data-z="${k}"><i></i>${{ ok: 'Under 70% used', near: 'From 70%', out: 'Used up' }[k]}</span>`).join('')}</p>`
type Way = 'free' | 'ask' | 'never'
const RULES: [string, string, [RuleId, string, string, string, Way][]][] = [
  ['Looking', 'Nothing changes when they look.', [
    ['read', 'read', 'Read your files', 'Anything outside the job’s own folder. Private files are never read', 'free'], ['web', 'web', 'Read web pages and search', 'Normal pages on the internet', 'free'],
    ['look', 'look', 'Run commands that only look', 'Such as listing the files in a folder', 'free'], ['app-look', 'app-look', 'Look things up in your apps', 'Read a mail, see what is in the calendar', 'free'],
    ['address', 'address', 'Open unusual addresses', 'In your own network, or so long that something could be hidden in them', 'ask']]],
  ['Changing', 'A copy is kept wherever that is possible, so you can put it back.', [
    ['folder', 'folder', 'Make files in the job’s own folder', 'Each job has one, inside your Goons folder', 'free'], ['outside', 'outside', 'Change files anywhere else', 'On your desktop, in your documents', 'ask'],
    ['delete', 'delete', 'Delete something', 'Outside the job’s own folder', 'ask'], ['run', 'run', 'Run programs and install things', 'Scripts, programs, and commands that do more than look', 'ask'],
    ['app-change', 'app-change', 'Change something in your apps', 'Send, post, create or delete there', 'ask']]],
]
const NEVER = [['secret', 'Open passwords, keys, sign-ins and wallets'], ['self', 'Change how Goons itself works'], ['only', 'Change what they are only meant to check']] as const
const WAY: Record<Way, string> = { free: 'Free', ask: 'Ask me', never: 'Never' }
function rules(): string {
  const f = settings().folders || [], own = settings().rules || {}, n = Object.keys(own).length
  const line = ([id, icon, t, m, base]: [RuleId, string, string, string, Way]) => { const now = own[id] || base; return `<li data-key="ru-${id}" data-w="${now}"><span class="ico">${ic(icon, 24)}</span><span><b>${t}</b><span class="m">${m}</span></span><span class="seg sm" role="group" aria-label="${t}">${(base === 'free' ? (['free', 'ask', 'never'] as Way[]) : (['ask', 'never'] as Way[])).map((w) => `<button data-do="rule" data-id="${id}" data-v="${w === base ? '' : w}" data-w="${w}" aria-pressed="${now === w}">${WAY[w]}</button>`).join('')}</span></li>` }
  return `${head('Rules', 'What the goons may do, for every goon and every AI. Click to change it. A goon cannot, and neither can a text it reads.', n ? '<button class="b" data-tone="quiet" data-do="rules-back">Back to normal</button>' : '')}
${RULES.map(([t, m, l]) => `<section class="card ru"><h2>${t}</h2><p class="m">${m}</p><ul>${l.map(line).join('')}</ul></section>`).join('')}
<section class="card ru"><h2>Never, whatever you choose</h2><ul>${NEVER.map(([i, x]) => `<li><span class="ico">${ic(i, 24)}</span><span><b>${x}</b></span></li>`).join('')}</ul></section>
<section class="card"><div class="gh"><div><h2>Folders they may always change</h2><p class="m">In these, goons make and change files without asking. A copy is still kept of what was there.</p></div><button class="b" data-tone="quiet" data-do="folder-add">${ic('plus', 16)}${S.busy === 'folder' ? 'Choosing…' : 'Add a folder'}</button></div>${f.length ? `<ul class="fds">${f.map((p) => `<li>${ic('folder', 20)}<span>${esc(p)}</span><button class="b" data-tone="text" data-do="folder-drop" data-v="${esc(p)}">Take away</button></li>`).join('')}</ul>` : ''}</section>
<section class="card"><h2>What you told them</h2><p class="m">Say “always”, “never” or “from now on” in any talk, and it lands here. It goes along with every job from then on.</p>${S.data!.lessons.length ? `<ul class="fds">${S.data!.lessons.map((l) => `<li data-key="l-${l.id}"><span>${esc(l.text)}${l.bot ? ` <span class="m">Only ${esc(botBy(l.bot)?.name || 'a goon that left')}</span>` : ''}</span><button class="b" data-tone="text" data-do="lesson-drop" data-id="${l.id}">Forget it</button></li>`).join('')}</ul>` : ''}<form class="rw lsn" data-form="lesson"><input data-key="lsn" placeholder="Always give prices in rupees" aria-label="A new wish" maxlength="500"><button class="b" data-tone="quiet">Add</button></form></section>
<p class="m">Single actions of an app, such as only sending mail, have their own switches under <button class="ln1" data-do="view" data-v="apps">Apps</button>.</p>`
}
/** everything at a glance: how it stands, and the switches people reach for most */
function overview(): string {
  const s = settings(), on = plans().filter((p) => p.on && p.found && p.signedIn), apps = S.data!.connections.filter((c) => c.state === 'ready'), own = Object.keys(s.rules || {}).length, week = S.data!.usage.filter((u) => u.at > Date.now() - 7 * 864e5).reduce((n, u) => n + u.input + u.output, 0)
  const card = (v: string, icon: string, t: string, body: string, act = `data-do="settings" data-v="${v}"`) => `<button class="card oc" ${act}><span class="oh"><span class="ico">${ic(icon, 24)}</span><b>${t}</b>${ic('chevron-right', 15)}</span>${body}</button>`
  const worst = on.filter(known).sort((a, b) => left(a) - left(b))[0]
  return `${head('Settings', 'How things stand, and the switches you reach for most.')}
<button class="fa0" data-do="find">${ic('search', 18)}<span>Find any setting, action, chat or file</span><kbd>Ctrl K</kbd></button>
<div class="ov0">
${card('ai', 'ai', 'AI providers', on.length ? `<span class="or">${on.slice(0, 5).map((p) => `<span title="${esc(p.name)}">${ring(p, 44)}</span>`).join('')}</span><span class="m">${esc(on[0]!.name)} works first${on.length > 1 ? `, then ${on.length === 2 ? esc(on[1]!.name) : `${on.length - 1} more`}` : ''}</span>` : '<span class="cl">None is ready. Connect one to start.</span>')}
${card('usage', 'usage', 'Usage', `<span class="on1">${short(week)}</span><span class="m">tokens in seven days${worst ? `. ${esc(worst.name)}: <span class="us" data-z="${zone(1 - left(worst))}"><i></i>${left(worst) <= 0.005 ? 'used up' : `${Math.round((1 - left(worst)) * 100)}% used`}</span>` : ''}</span>`)}
${card('rules', 'rules', 'Rules', `<span class="ow">${RULES.flatMap((g) => g[2]).map(([id, icon, t, , base]) => { const w = s.rules?.[id] || base; return `<span data-w="${w}" title="${t}: ${WAY[w].toLowerCase()}">${ic(icon, 20)}</span>` }).join('')}</span><span class="m">${own ? `You changed ${own === 1 ? 'one' : own}` : 'Looking is free, changing asks you'}</span>`)}
${card('apps', 'apps', 'Apps', `<span class="or">${apps.slice(0, 6).map((c) => badge(c.kind === 'hub' ? c.url || c.slug : c.slug.replace(/-\d+$/, ''), c.name, 24)).join('') || '<span class="on1">0</span>'}</span><span class="m">${apps.length ? `${apps.length} connected` : 'Connect mail, calendar and more'}</span>`, 'data-do="view" data-v="apps"')}
</div>
<section class="card sws">${sw(!s.quiet, 'data-do="quiet"', 'Tell me when something happens', 'When a goon needs you, when a job is done, and when something stops working')}${sw(!!S.info?.alone, 'data-do="alone"', 'Start with Windows', 'Quietly, with only the G beside the clock. Workflows need it to run on time')}<div class="gh"><span><b>Look</b></span><div class="seg" role="group" aria-label="Look">${looks()}</div></div></section>
<div class="ov0 three">${card('general', 'general', 'About you', `<span class="m">${s.about?.trim() ? esc(s.about.trim().slice(0, 90)) : 'Tell the goons once, so you need not repeat it'}</span>`)}${card('general', 'phone', 'Your phone', `<span class="m">${s.phoneName ? `Connected with ${esc(s.phoneName)}` : 'Give jobs and say yes from anywhere'}</span>`)}${card('data', 'data', 'Your data', `<span class="m">${S.info ? `${size(S.info.jobs.size)} made by the goons` : 'All of it on this computer'}</span>`)}</div>`
}
function general(): string {
  const s = settings()
  return `${head('General', 'How Goons knows you, looks and calls.')}
<section class="card"><h2><label for="me">What every goon should know about you</label></h2><p class="m">Your city, your work, how you like things written. It goes along with every job, so leave out what an AI provider should not see.</p><textarea id="me" data-key="me" data-in="about" rows="5" maxlength="4000" placeholder="I live in Pune and work with spreadsheets all day. Prices in rupees. Keep it short.">${esc(s.about || '')}</textarea></section>
<section class="card"><h2>Look</h2><div class="seg th0" role="group" aria-label="Look">${looks()}</div></section>
<section class="card sws">${sw(!!S.info?.alone, 'data-do="alone"', 'Start with Windows', 'Without a window, only the G beside the clock. Workflows need it to run on time.')}${sw(!s.quiet, 'data-do="quiet"', 'Tell me when something happens', 'A note beside the clock when a goon needs you, when a job is done, and when something stops working.')}</section>
${phone()}`
}
function phone(): string {
  const s = settings(), p = S.pair, off = S.sure === 'phone' ? '<button class="b" data-tone="quiet" data-do="phone-drop">Cut it off</button>' : '<button class="b" data-tone="text" data-do="sure" data-id="phone">Remove</button>'
  const top = (t: string, act: string) => `<div class="gh"><div><h2>On your phone</h2><p class="m">${t}</p></div><div class="rw">${act}</div></div>`
  const body = !s.phone ? top('Give jobs, get results and say yes or no, wherever you are. It works through a Telegram bot of your own.', '<button class="b" data-tone="quiet" data-do="dialog" data-v="phone">Set it up</button>')
    : s.phoneName ? `${top(`Connected with ${esc(s.phoneName)}, through @${esc(s.phoneBot || '')}. Nobody else can use it.`, off)}`
      : `${top(`The key works. Now Goons must know which Telegram account is yours.`, off)}${p ? `<p><a class="b" data-tone="main" href="https://t.me/${esc(p.bot)}?start=${p.code}">Open it in Telegram and press Start</a></p><p class="m">Or send this to @${esc(p.bot)}: <code>/start ${p.code}</code>. It works for ten minutes.</p>` : '<button class="b" data-tone="main" data-do="phone-code">Show the code</button>'}`
  return `<section class="card phn">${body}${s.phone ? '<p class="m">What Goons writes you there passes through Telegram. A yes there counts for that one step only.</p>' : ''}</section>`
}
function data(): string {
  const i = S.info
  const line = (ico: string, t: string, m: string, n: string, act = '') => `<li>${ic(ico, 22)}<span><b>${t}</b><span class="m">${m}</span></span><b class="n">${n}</b>${act}</li>`
  return `${head('Your data', 'Everything lies on this computer. Goons has no server and sends nothing home.')}
<section class="card"><ul class="dts">${i ? line('folder', 'What the goons made', esc(i.work), size(i.jobs.size), '<button class="b" data-tone="quiet" data-do="place" data-v="work">Open</button>') + line('data', 'Talks and the record', esc(i.home), size(i.record), '<button class="b" data-tone="quiet" data-do="place" data-v="home">Open</button>') + line('undo', 'Kept copies', 'What files looked like before a goon changed them', i.kept.files ? size(i.kept.size) : 'None', i.kept.files ? '<button class="b" data-tone="quiet" data-do="dialog" data-v="clear-kept">Delete…</button>' : '') : '<li class="m">Looking…</li>'}</ul></section>
<section class="card"><h2>What leaves this computer</h2><p>The words of a job, and what a goon reads for it, go to the AI provider that works on it. What an app needs goes to that app. Nothing else.</p><p>Keys and sign-ins are locked with your Windows account. Another person on this computer cannot open them, and the goons never see them.</p></section>`
}
function about(): string {
  return `<div class="abt">${wordmark(64)}<p class="m">A team of goons for the things you would rather not do.</p><p class="pill">Version ${esc(S.info?.version || '')}</p></div>
<section class="card"><h2>Free and open source</h2><p>Goons is a personal project. It costs nothing, shows no advertising and counts nothing about you.</p></section>
<section class="card"><details><summary data-do="credits">Built with the work of others</summary><pre class="q">${esc(S.credits || 'Opening…')}</pre></details></section>`
}
const PAGES: Record<Section, () => string> = { home: overview, ai, usage, rules, general, data, about }
export const settingsView = () => `<nav class="sn" aria-label="Settings"><h1>Settings</h1>${SECTIONS.map(([k, n, i]) => `<button data-do="settings" data-v="${k}"${S.section === k ? ' aria-current="page"' : ''}>${ic(i, 22)}${n}</button>`).join('')}</nav><div class="page" data-key="s-${S.section}"><div class="col0">${PAGES[S.section]()}</div></div>`
