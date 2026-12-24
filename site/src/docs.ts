import { type State, crew } from '../../src/ui/bots/goons'
import { ic } from '../../src/ui/dom'
import { GITHUB } from './config'
import { PAGES, type Page } from './guide'
import { footer, nav } from './layout'

const way = (id: string) => (id === 'start' ? '/docs/' : `/docs/${id}/`)
export function docs(pg: Page): string {
  const i = PAGES.indexOf(pg), prev = PAGES[i - 1], next = PAGES[i + 1], groups = [...new Set(PAGES.map((x) => x.group))]
  const list = groups.map((g) => `<div><p>${g}</p>${PAGES.filter((x) => x.group === g).map((x) => `<a href="${way(x.id)}"${x === pg ? ' aria-current="page"' : ''}>${x.title}</a>`).join('')}</div>`).join('')
  return `<div class="pgx">${nav('/')}<div class="dcs"><aside class="dl0s"><button class="fnd" data-find>${ic('search', 17)}<span>Search</span><kbd>/</kbd></button><nav aria-label="Pages of the guide">${list}</nav></aside>
<main id="main" class="dm"><button class="fnd phn" data-find>${ic('search', 17)}<span>Search</span></button><details class="dmn"><summary>All pages</summary><nav aria-label="Pages of the guide">${list}</nav></details><header class="dh0"><div><p class="crumb">${pg.group}</p><h1>${pg.title}</h1><p class="lead">${pg.lead}</p></div><button class="dg" data-poke aria-hidden="true" tabindex="-1">${crew(pg.who, { size: 150, state: (pg.state || 'idle') as State })}</button></header>
${pg.parts.map((s) => `<section id="${s.id}"><h2><a href="#${s.id}">${s.title}</a></h2>${s.body}</section>`).join('')}
<nav class="pn" aria-label="Next pages">${prev ? `<a href="${way(prev.id)}"><span>Before</span><b>${prev.title}</b></a>` : '<i></i>'}${next ? `<a class="nx" href="${way(next.id)}"><span>Next</span><b>${next.title}</b></a>` : ''}</nav><p class="ed">Something here is not right? <a href="${GITHUB}/issues">Tell us</a>, or <a href="${GITHUB}/blob/main/site/src/guide.ts">change it yourself</a>.</p></main>
<aside class="toc"><p>On this page</p>${pg.parts.map((s) => `<a href="#${s.id}">${s.title}</a>`).join('')}</aside></div>
<dialog class="fdg" aria-label="Search the guide"><div class="fdt">${ic('search', 20)}<input placeholder="Search the guide" aria-label="Search the guide" autocomplete="off"><kbd>Esc</kbd></div><div class="hits"></div></dialog>${footer('/')}</div>`
}
