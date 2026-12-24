# Contributing to Goons

Thank you for being here. Small fixes can go straight to a pull request. For something larger, open an issue first, so nobody builds a thing twice.

## Ways to help

| | Needs |
|---|---|
| **Report a problem** | What you did, what happened, what you expected. Leave out private things |
| **Improve the guide** | Nothing but a text editor: [`site/src/guide.ts`](site/src/guide.ts) |
| **Draw a hat, a body or a face** | An eye for shapes. They live in [`src/ui/bots/goons.ts`](src/ui/bots/goons.ts) |
| **Add an AI provider** | An account there, to try it. One line in [`src/shared/makers.ts`](src/shared/makers.ts) is often enough |
| **Work on the app** | Windows 10 or 11, and [Node](https://nodejs.org) to fetch the rest |

## Set up

```sh
npx bun@1.5.0 install
npm run dev
```

The second command starts Goons without its window and with a test folder of its own, and prints the address to open. Nothing you do there touches the Goons you use every day. **Jobs you give there are real and use your AI plan.**

| Command | What you get |
|---|---|
| `npm run setup` | Goons built and installed for you. Run it again to update |
| `npm run build` | `dist/Goons.exe`, the program as one file |
| `npm run installer` | `dist/GoonsSetup.exe`. It needs nothing but Windows, which brings the compiler and the packer |
| `npm run site` | The website, with the live preview and the guide |

## Before you open a pull request

```sh
npm run typecheck
npm run lint
npm test
```

The tests use made-up AIs. They need no plan, no key and no connection. GitHub runs the same checks.

If you change how the window looks, open the website too: its preview is made of the same code, with [example data](site/demo/data.ts) in place of the core.

## Where things are

| Folder | What is in it |
|---|---|
| `src/core` | The part that works: jobs, rules, workflows, apps, storage |
| `src/core/workers` | One file for each way to talk to an AI |
| `src/ui` | Everything in the window, plain TypeScript without a framework |
| `src/ui/bots` | The goons: shapes, faces, moves |
| `src/shared` | What the core and the window both know |
| `installer` | The installer |
| `site` | The website, the live preview and the guide |
| `test` | The tests |

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how they work together.

## Rules that don't bend

1. **Every step passes the gate.** Whatever a goon does goes through `src/core/gate.ts` first, and what decides there is code, never a model.
2. **Secrets stay shut.** Goons never read passwords, keys or sign-ins, and no setting may change that.
3. **Done means proven.** Something that could not be checked is shown as not proven.
4. **Nothing phones home.** No analytics, no accounts, no server of ours.
5. **Say it plainly.** Short words, no jargon. If a person has to know how it works inside, the text is not finished.

By joining in you agree to the [code of conduct](CODE_OF_CONDUCT.md), and that your work is shared under the [MIT licence](LICENSE).

## Commits

One step per commit, small enough to read in a minute. The first line says what is different now, in plain words. If the reason is not obvious, add it below. A change to the app and its test belong in the same commit. What people will notice goes into [CHANGELOG.md](CHANGELOG.md) too.
