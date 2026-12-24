import { APPS, MAKERS, SIGNIN } from '../../src/shared/makers'
import { GITHUB, SETUP } from './config'

/** The guide. Every page is a few parts; a part has a title and plain HTML. What is said here has to be true of the program. */
export interface Part { id: string; title: string; body: string }
export interface Page { id: string; group: string; title: string; lead: string; who: string; state?: string; parts: Part[] }
const p = (id: string, title: string, body: string): Part => ({ id, title, body })
const steps = (...l: string[]) => `<ol class="stl">${l.map((x) => `<li>${x}</li>`).join('')}</ol>`
const list = (...l: string[]) => `<ul>${l.map((x) => `<li>${x}</li>`).join('')}</ul>`
const table = (head: string[], ...rows: string[][]) => `<div class="tbw"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
const tip = (t: string) => `<p class="tip0">${t}</p>`
const try0 = (t: string) => `<div class="cpy"><code>${t}</code><button class="copy" data-copy="${t.replace(/"/g, '&quot;')}">Copy</button></div>`
const k = (s: string) => s.split(' ').map((x) => `<kbd>${x}</kbd>`).join(' ')
const first = (kind: string) => SIGNIN.filter((a) => a.kind === kind).map((a) => a.name).join(', ')

export const PAGES: Page[] = [
  { id: 'start', group: 'Begin', title: 'Get started', who: 'Concierge', lead: 'From the download to the first finished job in about five minutes.', parts: [
    p('install', 'Install Goons', steps(`<a href="${SETUP}">Download the installer</a>. It is one file, for Windows 10 and 11.`, 'Open it and press <b>Install</b>. It needs no administrator and goes into your own user folder.', 'Goons opens by itself when it is ready. Later you find it in the Start menu.') + tip('Windows may say that it protected your PC, because the installer is not signed with a paid certificate. Press <b>More info</b>, then <b>Run anyway</b>. If you would rather see first what you run, the whole source is <a href="' + GITHUB + '">on GitHub</a>.')),
    p('connect', 'Connect an AI', '<p>Goons does the organising. The thinking comes from an AI you already have: a Claude, ChatGPT or Gemini plan, a key, or a model on your own computer. One click fetches what is missing and opens the sign-in page of the maker.</p><p><a href="/docs/ai/">More about AI plans and keys</a></p>'),
    p('first', 'Give the first job', `<p>Write to the Concierge the way you would to a colleague. For a start, try one of these:</p>${try0('Compare three desk lamps under ₹3,000 for me, with sources')}${try0('Look at how full my disk is and tell me what takes the space')}<p>You see what done means, watch the steps, and get the result with its proof.</p>`),
    p('update', 'Get a newer version', '<p>Download the installer again and open it. It finds the Goons you have, replaces the program and leaves your chats, files and sign-ins as they are.</p>'),
    p('remove', 'Take it off again', '<p>Open <b>Settings, Apps</b> in Windows, look for Goons and choose <b>Uninstall</b>. You are asked whether your chats and files should stay.</p>'),
  ] },
  { id: 'ai', group: 'Begin', title: 'Connect an AI', who: 'Rivet', lead: 'Use the plan you already pay for. When it runs out, the next one carries on.', parts: [
    p('plans', 'With a plan you have', '<p>Open <b>Settings, AI providers</b> and press the button beside Claude, ChatGPT, Gemini or OpenCode. If the maker’s own program is not on your computer yet, Goons fetches it from the maker, checks it, and opens the sign-in page in your browser. No terminal, no commands.</p><p>Goons never sees your password. The sign-in stays with the maker’s program.</p>'),
    p('keys', 'With a key, or on your own computer', `<p>Goons also works with ${MAKERS.filter((m) => m.id !== 'custom').map((m) => m.name).join(', ').replace(/, ([^,]*)$/, ' and $1')}, and with any other service that speaks the form OpenAI made common.</p>${list('<b>OpenRouter</b> connects by signing in. There is nothing to copy.', '<b>Ollama</b> and <b>LM Studio</b> run on your computer, free and private. Goons finds them by itself. Choose a model that can use tools.', 'For all others you make a key on the maker’s page and paste it. It is tried at once and locked with your Windows account.')}`),
    p('order', 'What happens when one runs out', '<p>The provider at the top of the list is used first. When its allowance is used up in the middle of a job, the next one takes over from the same place. If none is left, the job rests and carries on by itself when the first one is full again.</p><p>The coloured rings on the left show how full each one is: blue is fine, yellow starts at 70 percent, red is used up.</p>'),
    p('keep', 'Keep some for yourself', '<p>With <b>Keep some of your plan for yourself</b> Goons stops before a plan is empty, so there is something left for your own work. For a key you can set a limit for each day.</p>'),
  ] },
  { id: 'jobs', group: 'Begin', title: 'Give a job', who: 'Wren', state: 'working', lead: 'Say what you want in your own words. The rest is their problem.', parts: [
    p('ask', 'Say it plainly', '<p>You need no special words. Say what should come out, and what matters to you: a price limit, a date, a tone. Add files with the plus sign, or drop them on the chat.</p>' + try0('Turn the notes in this file into one page for my boss. Short, no jargon')),
    p('done', 'What done means', '<p>Before the work starts, the Concierge writes down what has to be true at the end. You see this list beside the chat. At the end a <b>different</b> goon looks at each point and writes down how it knows.</p>' + list('A round tick: proven.', 'An empty square: not proven. The result says so openly, and what is missing.', 'If a point does not hold, the work goes back before you see it.')),
    p('questions', 'When a goon needs you', '<p>A goon that needs you turns orange, and so does the logo. The card shows the exact step, what changes, and whether it can be put back. Say yes to this one step, or no, with a reason if you like. The other goons keep working in the meantime.</p>'),
    p('many', 'Several goons at once', '<p>Large jobs are cut into parts, and each part gets a goon. You can also ask for it:</p>' + try0('Plan a weekend in Goa for two: one of you finds trains, one finds places to stay, one finds where to eat')),
    p('stop', 'Add something, stop, carry on', '<p>Write into a running job to add something. <b>Stop</b> ends it, and what was made so far stays. If Goons is closed in the middle, the job waits and goes on when you open it again.</p>'),
  ] },
  { id: 'goons', group: 'Every day', title: 'The goons', who: 'Pip', lead: 'You start with the Concierge. He hires whoever the job needs.', parts: [
    p('come', 'They come and go', '<p>For plain things the Concierge does the work himself. For the rest he hires a goon that fits, and it retires when the job is done. Press <b>Keep it on the team</b> if you want it to stay. Retired goons can be brought back at any time, with their memory of what you told them.</p>'),
    p('make', 'Make your own', '<p>Open <b>Goons</b>, press the plus sign and describe the work. The body, colour, hat, face, eyes, what it wears and how it moves are up to you. So is how much it talks, how much it jokes, and what it may use: read files, change files, run commands, use the web.</p>'),
    p('states', 'What their faces say', table(['You see', 'It means'], ['Eyes moving, busy', 'Working'], ['Hopping, with an orange dot', 'It needs you'], ['Smiling, with a tick', 'Done and checked'], ['Leaning, with a square', 'Stopped or not proven'], ['Asleep', 'Resting, for example because no plan has anything left'])),
    p('teach', 'Teach them', '<p>Say “always”, “never” or “from now on” in any chat, and it is kept for every job after that. Everything they remember is listed under <b>Settings, Rules</b>, where you can also make them forget it.</p>' + try0('From now on give all prices in rupees')),
  ] },
  { id: 'chats', group: 'Every day', title: 'Chats and projects', who: 'Tally', lead: 'One chat for each thing, and a project for things that belong together.', parts: [
    p('new', 'Start a new chat', `<p>Press ${k('Ctrl N')}. A new chat starts fresh and keeps its own talk, jobs and files. The first words become its name, and you can change it from the menu with the three dots.</p>`),
    p('projects', 'Projects', '<p>A project holds chats that belong together. What you write into the project goes along with every job in it, such as “Two people, first week of February, no flights before eight”.</p>'),
    p('archive', 'Put away or delete', '<p>Archived chats leave the list but are not gone. When you delete a chat, you choose whether the files that came out of it go too. They land in the Recycle Bin of Windows.</p>'),
  ] },
  { id: 'workflows', group: 'Every day', title: 'Workflows', who: 'Ember', state: 'working', lead: 'Work that is done the same way every time, started by you or by the clock.', parts: [
    p('make', 'Three ways to make one', list('Say it with a time: “Every weekday at 8, look up the weather and the three biggest headlines”.', 'Open a finished job and press <b>Make it a workflow</b>.', 'Do nothing. When you have asked for the same kind of thing a few times, Goons writes it down for you.') + '<p>A workflow is a draft first. It never runs before you have said yes.</p>'),
    p('steps', 'Steps and gates', '<p>Each step can belong to a different goon. Press <b>Ask me here</b> above a step, and the workflow stops there, shows what it has, and waits for you.</p>'),
    p('when', 'When it runs', '<p>Once, every few hours, every day, on chosen weekdays, once a month, or only when you press Run. Your computer has to be on, and Goons has to be running. Switch on <b>Start with Windows</b> under Settings, General: then it waits quietly beside the clock.</p>'),
    p('fail', 'If something goes wrong', '<p>You hear about it, in Goons and on your phone. A workflow that fails again and again is paused, so it does not use up your plan.</p>'),
  ] },
  { id: 'apps', group: 'Every day', title: 'Connect your apps', who: 'Pip', state: 'working', lead: `${SIGNIN.length + APPS.length} apps, each one click and a sign-in away.`, parts: [
    p('how', 'How to connect one', steps('Open <b>Apps</b> and click the one you want.', 'Sign in on the app’s own page, in your browser.', 'Done. The goons can use it in the next job.') + '<p>You never have to find or paste a key.</p>'),
    p('which', 'What there is', `<p><b>Mail, calendar, files and talk:</b> ${first('first')}.</p><p><b>For work:</b> ${first('work')}.</p><p><b>For building:</b> ${first('build')}.</p><p><b>For you:</b> ${first('home')}.</p><p><b>Directly, with the app’s own connection:</b> ${APPS.map((a) => a.name).join(', ')}.</p><p>Any other server that speaks MCP can be added by its address or as a program.</p>`),
    p('may', 'What they may do there', '<p>Looking something up is free. Anything that sends, changes or deletes asks you first. For each app you can switch single actions to free, ask before reading too, or give it only to certain goons.</p>'),
    p('composio', 'Who keeps the sign-ins', '<p>Google, Slack and the like connect through <a href="https://composio.dev">Composio</a>, a service that keeps these sign-ins. The first time you also make a free account there. The apps with their own connection go straight to the maker, without anybody in between.</p>'),
  ] },
  { id: 'files', group: 'Every day', title: 'Files and archive', who: 'Tally', state: 'working', lead: 'Everything they make is a normal file on your computer.', parts: [
    p('where', 'Where the files are', '<p>Each job has a folder of its own inside <b>Goons</b> in your user folder. Beside every chat you see what came out of it, with a small look at each file.</p>'),
    p('look', 'Look at them right away', '<p>Click on a file to open it in Goons: text, tables, pictures, diagrams and whole web pages. Web pages run in a locked room without internet. From there you can copy it or open it in its own program.</p>'),
    p('archive', 'Find old things again', '<p>The <b>Archive</b> holds all jobs, chats and files. Search by name, filter by goon, by kind of file and by how it ended, or sort by day, name or size. Mark several to delete them together.</p>'),
    p('undo', 'Put a change back', '<p>Before a goon changes or deletes a file of yours, Goons keeps a copy. Open <b>Activity, Every step</b>, find the change and press <b>Put it back</b>.</p>'),
  ] },
  { id: 'activity', group: 'Every day', title: 'Activity and usage', who: 'Wren', lead: 'Who did what, when, and what it cost.', parts: [
    p('graph', 'The day as lines', '<p><b>Activity</b> shows a line for each job. The colour is the goon that worked on it, dotted means it was being checked, and orange means it waited for you. Switch between a day, a week and a month, or look at one goon alone.</p>'),
    p('steps', 'Every step', '<p>The list shows each file that was read, each page, each command and each refused step, with the rule that decided it.</p>'),
    p('usage', 'Usage', '<p><b>Settings, Usage</b> shows how full your plans are, the tokens for each day, and which goon and which model used them. Where a price is known, you see it.</p>'),
  ] },
  { id: 'phone', group: 'Trust', title: 'On your phone', who: 'Pip', state: 'asking', lead: 'Give jobs and answer questions from anywhere, through a Telegram bot that is only yours.', parts: [
    p('set', 'Set it up', steps('In Goons, open <b>Settings, General</b> and press <b>Set it up</b> beside “On your phone”.', 'In Telegram, open <b>BotFather</b>, send <code>/newbot</code> and choose a name.', 'Copy the key it gives you into Goons.', 'Press the button that opens your bot, and then <b>Start</b>. That tells Goons which account is yours.')),
    p('use', 'What it can do', list('Write a job, just like at the computer.', 'Say yes or no to a step, with buttons.', 'Get results and failed workflows as a message.') + '<p>Only the account you connected is heard. Everybody else gets no answer at all. A yes on the phone counts for that one step.</p>'),
    p('know', 'Good to know', '<p>What Goons writes you there passes through Telegram. Your computer has to be on. Very long questions have to be answered at the computer, because you should see all of what you agree to.</p>'),
  ] },
  { id: 'rules', group: 'Trust', title: 'Rules and questions', who: 'Concierge', state: 'asking', lead: 'What they may do by themselves, what needs your yes, and what never happens.', parts: [
    p('lock', 'Rules that cannot be talked round', '<p>Every step goes through Goons before it happens. That check is ordinary code, no AI takes part in it. So a trick message on a web page can fool a model, but not the rule.</p>'),
    p('table', 'How it is set at the start', table(['Step', 'At the start', 'You can choose'], ['Read files, web pages and what is in your apps', 'Free', 'Ask or never'], ['Make files in the job’s own folder', 'Free', 'Ask or never'], ['Change files anywhere else', 'Asks you', 'Never'], ['Delete something', 'Asks you', 'Never'], ['Run programs and install things', 'Asks you', 'Never'], ['Send, post or change something in an app', 'Asks you', 'Never'], ['Open passwords, keys, sign-ins and wallets', 'Never', 'Nothing. It stays never'])),
    p('folders', 'Folders they may always change', '<p>If you trust them with a folder, add it under <b>Settings, Rules</b>. A copy of each file is still kept. Whole drives and folders with secrets cannot be opened this way.</p>'),
    p('limits', 'What this does not do', '<p>Goons is careful, but it is not a wall around a program. A command that you allow runs with your own rights, and what it does cannot be undone by Goons. Read the card before you say yes, and say no when you are not sure.</p>'),
  ] },
  { id: 'privacy', group: 'Trust', title: 'Your data', who: 'Ember', lead: 'It lies on your computer. There is no server of ours.', parts: [
    p('stays', 'What stays with you', list('Chats, jobs, files and the record of every step', 'What the goons remember about you', 'Keys and sign-ins, locked with your Windows account. The goons never see them') + '<p>Goons has no account, no tracking and no advertising. It sends nothing home, because there is no home.</p>'),
    p('leaves', 'What leaves your computer', list('The words of a job, and what a goon reads for it, go to the AI provider that works on it.', 'What an app needs goes to that app, through Composio where it keeps the sign-in.', 'With the phone connected, results and questions pass through Telegram.') + '<p>With a model on your own computer, not even the first of these leaves.</p>'),
    p('clean', 'Clean up', '<p><b>Settings, Your data</b> shows how much room everything takes, opens the folders, and deletes kept copies.</p>'),
  ] },
  { id: 'keys', group: 'Help', title: 'Keys', who: 'Rivet', lead: 'Everything can be reached without the mouse.', parts: [
    p('all', 'All of them', table(['Press', 'What happens'], [k('Ctrl K'), 'Find or do anything: a chat, a file, a setting, an action'], [k('Ctrl N'), 'New chat'], [`${k('Ctrl 1')} to ${k('Ctrl 7')}`, 'Chat, Goons, Workflows, Apps, Activity, Archive, Settings'], [k('Enter'), 'Send'], [k('Shift Enter'), 'New line'], [k('Esc'), 'Close what is open'])),
  ] },
  { id: 'help', group: 'Help', title: 'If something is wrong', who: 'Tally', state: 'stopped', lead: 'The usual suspects, and what to do about them.', parts: [
    p('noai', 'No AI can work', '<p>Open <b>Settings, AI providers</b>. If all rings are red, wait for the time that is shown or add another provider. If one says that it is not connected, press its button and sign in again.</p>'),
    p('window', 'The window does not open', '<p>Goons uses WebView2, which is part of Windows 11 and of most Windows 10 computers. The installer tells you if it is missing and links to Microsoft’s page. If Goons is already running, look for the G beside the clock.</p>'),
    p('late', 'A workflow did not start', '<p>The computer was off or asleep, or Goons was not running. Switch on <b>Start with Windows</b>. A missed run is noted in the chat of the Concierge.</p>'),
    p('app', 'An app is not connected any more', '<p>Sign-ins end after some time. Open <b>Apps</b>, click the app and connect it again.</p>'),
    p('ask', 'Something else', `<p>Look through the <a href="${GITHUB}/issues">open questions on GitHub</a>, or write a new one. Say what you did, what happened and what you expected. Leave out private things.</p>`),
  ] },
]
export const text = (h: string) => h.replace(/<button.*?<\/button>/g, '').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim()
