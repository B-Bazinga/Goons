// @ts-expect-error the library is taken along as a file, not as code
import mermaid from '../../node_modules/mermaid/dist/mermaid.min.js' with { type: 'file' }

/** The room where diagrams are drawn. It is locked in like a page of a job: no internet, no Goons, no key. It gets words and gives back a picture. */
const page = `<!doctype html><meta charset="utf-8"><title>Drawing</title><style>body{margin:0;font-family:"Segoe UI",sans-serif}</style><div id="here"></div><script>LIBRARY</script><script>
let n = 0, last = ''
const post = (m) => parent.postMessage(m, '*')
let turn = Promise.resolve()
async function draw({ id, text, vars, dark }) {
  try {
    const look = JSON.stringify([vars, dark])
    if (look !== last) { mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'base', darkMode: dark, themeVariables: { darkMode: dark, ...vars }, fontFamily: '"Segoe UI", sans-serif', suppressErrorRendering: true, gantt: { useWidth: 860, fontSize: 13, sectionFontSize: 13, barHeight: 26, barGap: 6, leftPadding: 90, axisFormat: '%e %b' } }); last = look }
    const r = await mermaid.render('d' + ++n, text), box = document.createElement('div')
    box.innerHTML = r.svg
    const s = box.querySelector('svg'), v = (s.getAttribute('viewBox') || '').split(/[ ,]+/).map(Number)
    const w = Math.ceil(v[2] || parseFloat(s.getAttribute('width')) || 600), h = Math.ceil(v[3] || parseFloat(s.getAttribute('height')) || 400)
    s.setAttribute('width', w); s.setAttribute('height', h); s.style.maxWidth = ''
    post({ id, svg: new XMLSerializer().serializeToString(s), w, h })
  } catch (e) { document.querySelectorAll('body > [id^=dd]').forEach((x) => x.remove()); post({ id, error: String((e && e.message) || e).slice(0, 500) }) }
}
addEventListener('message', (e) => { if (e.source === parent && e.data && typeof e.data.text === 'string') turn = turn.then(() => draw(e.data)) })
post({ ready: true })
</script>`
/** the library stands inside the page, so the room has nothing to load */
export const drawPage = async () => page.replace('LIBRARY', (await Bun.file(mermaid).text()).replace(/<\/(script)/gi, '<\\/$1').replaceAll('<!--', '<\\!--').replaceAll('$', '$$$$'))
export const DRAW_CAGE = `sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'; frame-ancestors 'self'; webrtc 'block'`
