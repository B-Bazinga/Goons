import { crew } from '../../src/ui/bots/goons'
import { mark, wordmark } from '../../src/ui/mark'
import { download, GITHUB, HUB, SETUP, SITE, SOCIAL } from './config'
import { PAGES } from './guide'

const STAR = '<svg class="st" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.600l2.900 5.900 6.500.950-4.700 4.580 1.110 6.470L12 17.450 6.190 20.500l1.110-6.470L2.600 9.450l6.500-.950z"/></svg>'
/** the number rolls up, the star fills with it, and sparks fly once it is full. src/stars.ts moves it */
export const stars = `<a class="gst" href="${GITHUB}" target="_blank" rel="noreferrer noopener" aria-label="Goons on GitHub">${HUB}<span class="gn n" hidden>0</span><span class="sw0"><span class="s0">${STAR}</span><span class="s1">${STAR}</span></span></a>`
export const nav = (home: string) => `<header class="nv"><a class="brand" href="${home || '#top'}" aria-label="Goons, to the start">${wordmark(26, 'brand')}</a><nav aria-label="Site"><a href="${home}#try">Try it</a><a href="${home}#box">Signal box</a><a href="${home}#team">The goons</a><a href="/docs/">Docs</a></nav><div class="nr">${stars}<a class="dl sm" href="${SETUP}">Download</a></div></header>`
const link = (id: string) => `<a href="/docs/${id === 'start' ? '' : `${id}/`}">${PAGES.find((p) => p.id === id)!.title}</a>`
export const footer = (home: string) => `<footer class="ft"><div class="fsc" aria-hidden="true"><div class="gw">${mark(400)}<span class="oo"><i>o</i><i>o</i><i>n</i><i>s</i></span>${['Rivet', 'Pip', 'Concierge', 'Ember'].map((n, i) => `<button class="fg0" tabindex="-1" data-i="${i}">${crew(n, { size: 150, state: n === 'Ember' ? 'asleep' : 'idle' })}</button>`).join('')}</div></div>
<div class="fcs"><div class="fme"><p>Organised help for the things you would rather not do.</p>${download('sm')}<nav class="soc" aria-label="Goons elsewhere">${SOCIAL.map(([n, u, i]) => `<a href="${u}" target="_blank" rel="noreferrer noopener" aria-label="${n}" title="${n}">${i}</a>`).join('')}</nav></div>
<nav aria-label="Guide"><h3>Learn</h3>${['start', 'ai', 'jobs', 'goons', 'workflows', 'apps'].map(link).join('')}</nav><nav aria-label="Safety and help"><h3>Trust</h3>${['rules', 'privacy', 'phone', 'keys', 'help'].map(link).join('')}</nav>
<nav aria-label="Goons"><h3>Goons</h3><a href="${home}#try">Live preview</a><a href="${home}#box">Signal box</a><a href="${GITHUB}">Source code</a><a href="${GITHUB}/releases">Versions</a><a href="${GITHUB}/issues">Report a problem</a></nav></div>
<p class="fl">Free and open source under the <a href="${GITHUB}/blob/main/LICENSE">MIT licence</a>. This page sets no cookies and counts nobody. The names and logos of other products belong to their owners.</p></footer>`
export function page(o: { path: string; title: string; about: string; body: string; script: string; cls?: string; v: string }) {
  const url = `${SITE}${o.path}`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${o.title}</title>
<meta name="description" content="${o.about}">
<meta name="theme-color" content="#0D1210">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website"><meta property="og:title" content="${o.title}"><meta property="og:description" content="${o.about}"><meta property="og:url" content="${url}"><meta property="og:image" content="${SITE}/card.png"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/goons.ico">
<link rel="preload" href="/fonts/gabarito.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/fonts/figtree.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css?v=${o.v}">
</head>
<body class="${o.cls || ''}" id="top">
<a class="skip" href="#main">To the content</a>
${o.body}
<script type="module" src="/${o.script}.js?v=${o.v}"></script>
</body>
</html>
`
}
