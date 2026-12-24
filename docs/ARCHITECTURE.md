# How it is put together

Goons is one program file, `Goons.exe`. Started once, it becomes two parts that talk over `127.0.0.1`:

```
 the window (src/window.ts)        the core (src/main.ts, src/core)
 shows src/ui in WebView2   <--->  server.ts   the only door between them
                                   engine.ts   jobs, from request to proof
                                   gate.ts     asked before every step
                                   store.ts    one SQLite file
                                   workers/    talk to the AIs
```

The window can be closed while the core goes on beside the clock (`src/tray.ts`). `src/start.ts` is what a click in Windows starts, and it makes sure there is only one of everything.

## A job, step by step

1. **The Concierge reads the request** (`words.ts`) and answers with a plan: just talk, a job, a workflow, or a new goon. A job gets its points, the list of what must be true at the end.
2. **The engine starts the work** (`engine.ts`). Large jobs are cut into parts that run side by side. Each job has its own folder.
3. **A worker talks to the AI** (`workers/`). Plans are used through the makers' own programs: Claude Code, Codex, and those that speak the Agent Client Protocol. Keys and local models use Goons' own worker with the same tools.
4. **Every step passes the gate** (`gate.ts`, `rules.ts`, `commands.ts`). It answers free, ask or never. Commands are read word by word, and one that is not fully understood is a question for the person. Before a file changes, a copy is kept.
5. **When an AI is used up**, the engine picks the next one and hands over what was done so far. If none is left, the job rests until the first is full again.
6. **A different goon checks each point** and writes down how it knows. If a point does not hold, the work goes back. What still cannot be proven is shown as not proven.

## The rules

`rules.ts` takes one action and gives one decision. No model takes part, so no text can talk it round. Some answers cannot be changed in the settings: secrets stay shut, Goons does not change itself, and a checker changes nothing.

How each program is made to ask:

| AI | How its steps reach the gate |
|---|---|
| Claude Code | Its hook before every tool, answered over HTTP (`hooks.ts`) |
| Codex | Its approval requests |
| OpenCode, Gemini | Permission requests of the Agent Client Protocol |
| Keys and local models | Goons runs the tools itself |

Everything a worker starts lives in one Windows job object (`workers/pen.ts`), so stopping a job stops all of it.

## The window

Plain TypeScript, no framework. The core sends rows, `state.ts` keeps them, and each page is a function from state to HTML. `dom.ts` compares that with what is on the screen and changes only the difference, so animations and half-written text survive.

Goons are drawn as SVG by `bots/goons.ts`. Changing `data-state` on one plays the move that belongs to it.

Diagrams are drawn in a hidden, locked frame and come back as a picture. Pages the goons made run in a locked frame without internet.

## What is kept, and where

| | |
|---|---|
| `~/.goons/goons.db` | Chats, jobs, the record, workflows, settings |
| `~/.goons`, the rest | Keys and sign-ins locked with the Windows account (`vault.ts`), and copies of changed files |
| `~/Goons` | A folder for each job, with the files that came out of it |

## The website

`site/build.ts` makes plain files. The preview at `/try/` is the real window code from `src/ui`. `site/demo/core.ts` stands in for the core and answers the same calls with made-up data, so the preview changes whenever the app does.
