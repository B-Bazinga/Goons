<p align="center">
  <img src="docs/images/banner.webp" width="960" alt="Got a job? Send the goons. Five small bots stand under three glowing lines, and job tickets ride along them">
</p>

<p align="center">
  <a href="https://github.com/B-Bazinga/Goons/releases/latest/download/GoonsSetup.exe"><img src="https://img.shields.io/badge/Download_for_Windows-F0643A?style=for-the-badge" alt="Download for Windows"></a>
  <a href="https://send-goons.vercel.app/#try"><img src="https://img.shields.io/badge/Try_it_in_your_browser-28332E?style=for-the-badge" alt="Try it in your browser"></a>
  <a href="https://send-goons.vercel.app/docs/"><img src="https://img.shields.io/badge/Guide-28332E?style=for-the-badge" alt="Guide"></a>
</p>

<p align="center">
  <a href="https://github.com/B-Bazinga/Goons/actions/workflows/check.yml"><img src="https://github.com/B-Bazinga/Goons/actions/workflows/check.yml/badge.svg" alt="Checks"></a>
  <a href="https://github.com/B-Bazinga/Goons/releases"><img src="https://img.shields.io/github/v/release/B-Bazinga/Goons?color=5B84F0" alt="Newest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-2FA76A" alt="MIT licence"></a>
</p>

**Goons** is a team of AI bots that lives on your computer. Tell the Concierge what should be off your plate. He hires whoever the job needs, they share the work, ask before anything serious, and a different goon checks the result before you hear "done".

It runs on the AI plans you already have. No account with us, no server of ours, no tracking.

<img src="docs/images/chat.webp" alt="A chat with the Concierge. Pip wants to send a mail and waits for a yes. Files the goons made are listed beside it">

<p align="center"><sub>All pictures show made-up example data. You can <a href="https://send-goons.vercel.app/#try">click through the same example</a> in your browser.</sub></p>

## What it does

<table>
<tr>
<td width="50%"><img src="docs/images/handover.webp" alt="A job in which Claude is used up and ChatGPT carries on"><br><b>Take one out, the next one steps in</b><br>Claude, ChatGPT, Gemini, a key, or a model on your own computer. When one is used up in the middle of a job, the next carries on from the same place.</td>
<td width="50%"><img src="docs/images/trick.webp" alt="A goon finds a hidden trick message on a page and ignores it"><br><b>Rules nobody can talk round</b><br>Looking is free, changing asks you, passwords are off limits. Ordinary code decides that before every step, so a trick message on a web page gets nowhere.</td>
</tr>
<tr>
<td><img src="docs/images/goons.webp" alt="The page where a goon gets its body, colour, hat and character"><br><b>Goons with a face</b><br>They come for a job and retire after it, or stay on the team. Give them a body, a hat, a way to talk and a way to move. Their face tells you what they are doing.</td>
<td><img src="docs/images/workflows.webp" alt="Two workflows, one of them with a gate"><br><b>Workflows</b><br>"Every weekday at 8, …" becomes a workflow, and so does anything you ask for again and again. It can stop at a gate and wait for you. It never runs before your first yes.</td>
</tr>
<tr>
<td><img src="docs/images/apps.webp" alt="Gmail, Google Calendar, Notion and many other apps"><br><b>55 apps, one click each</b><br>Gmail, Slack, Notion, GitHub, Linear and more. Sign in on the app's own page. There are no keys to look for.</td>
<td><img src="docs/images/activity.webp" alt="A chart of the day and a line for each job, with the goons that worked on it"><br><b>Who did what, and when</b><br>A line for each job, with everybody who had a hand in it. Every step is written down, and a changed file can be put back.</td>
</tr>
</table>

And there is more: **proof** for each point of a finished job, **projects** and chats, live **previews** of pages, tables, pictures and diagrams, an **archive** with filters, **usage** for each plan, goon and day, and **Telegram** on your phone, so you can say yes from the sofa.

## Install

1. Download [**GoonsSetup.exe**](https://github.com/B-Bazinga/Goons/releases/latest/download/GoonsSetup.exe). It is one file, 66 MB, for 64-bit Windows 10 and 11.
2. Open it and press **Install**. It goes into your own user folder and needs no administrator.
3. Under **Settings, AI providers**, press the button beside the plan you have. Goons fetches the maker's own program if it is missing, and opens the sign-in page.

The installer is not signed yet, so Windows may say "Windows protected your PC". Choose **More info**, then **Run anyway**. Or [build it yourself](CONTRIBUTING.md#set-up).

<details>
<summary>Options for the installer, and how to remove Goons</summary>

To remove it, use **Installed apps** in Windows settings. It asks whether your chats and files should stay.

| Option | What it does |
|---|---|
| `/silent` | No window |
| `/dir "folder"` | Install somewhere else |
| `/desktop` | Add a desktop shortcut |
| `/noautostart` | Do not start with Windows |
| `/nolaunch` | With `/silent`, do not open Goons afterwards |
| `/uninstall` | Remove Goons. Add `/purge` to delete chats, settings and the record too |

</details>

## First jobs to try

> Compare three desk lamps under ₹3,000 for me, with sources

> Look at how full my disk is and tell me what takes the space

> Every weekday at 8, look up the weather and the three biggest headlines, and write me a short note

You see what "done" means before the work starts, watch the steps if you like, and get the result with its proof. The [guide](https://send-goons.vercel.app/docs/) has the rest.

| Press | To |
|---|---|
| <kbd>Ctrl</kbd> + <kbd>K</kbd> | Find or do anything |
| <kbd>Ctrl</kbd> + <kbd>N</kbd> | Start a new chat |
| <kbd>Ctrl</kbd> + <kbd>1</kbd> to <kbd>7</kbd> | Chat, Goons, Workflows, Apps, Activity, Archive, Settings |

## Which AI

| | How it connects |
|---|---|
| **Claude, ChatGPT, Gemini, OpenCode** | Your plan, through the maker's own program. Goons sets it up with one click |
| **OpenRouter** | Sign in. There is nothing to copy |
| **Anthropic, OpenAI, Gemini, Groq, Mistral, DeepSeek, xAI** | A key from the maker, with a limit for each day if you want one |
| **Ollama, LM Studio** | Models on your own computer, found by themselves |
| **Anything else** | Any address that speaks the form OpenAI made common |

## Privacy

Chats, jobs, the record and what the goons remember lie in a folder on your computer. Keys and sign-ins are locked with your Windows account, and the goons never see them. Goons sends nothing home, because there is no home.

What does leave: the words of a job and what a goon reads for it go to the AI that works on it. What an app needs goes to that app. Google, Slack and similar apps connect through [Composio](https://composio.dev), which keeps those sign-ins. If you connect your phone, results and questions pass through Telegram.

**Goons is careful, but it is not a wall around a program.** A command you allow runs with your own rights. Read the card before you say yes.

## Join in

Reports, ideas and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) gets you from a fresh copy to a running app, and [how it is put together](docs/ARCHITECTURE.md) and [how it should look](docs/DESIGN.md) are written down too.

Good places to begin: a new hat for the goons, an AI provider that is missing, or a clearer page in the [guide](site/src/guide.ts). Mac and Linux are not there yet, and help with them would be great.

## Licence

The code is [MIT](LICENSE). Fonts, icons and libraries keep [their own licences](THIRD-PARTY.md). The bots move with the help of [Bloub](https://github.com/jeremy-prt/bloub) by Jérémy Perret. The names and logos of other products belong to their owners, and none of them is behind Goons.
