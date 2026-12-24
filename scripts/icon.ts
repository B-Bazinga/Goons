// makes src/ui/assets/goons.ico from the logo in src/ui/mark.ts, without a ground behind it, every size drawn by itself and none shrunk (needs Edge and Python with Pillow)
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eyes, fit, head, tongue } from '../src/ui/mark'
const dir = mkdtempSync(join(tmpdir(), 'goons-icon-')), out = join(import.meta.dir, '..', 'src/ui/assets/goons.ico')
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => Bun.file(p).size > 0)!
const SIZES = [16, 20, 24, 28, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 128, 256]
let y = 0
const one = (z: number) => {
  const pad = z < 48 ? 0 : Math.round(z * 0.03), px = z - 2 * pad, s = fit(px), at = y
  y += z
  return `<svg style="position:absolute;left:0;top:${at}px" width="${z}" height="${z}" viewBox="0 0 ${z} ${z}"><g transform="translate(${pad} ${pad}) scale(${px / 64})"><path fill="#EDF3EF" stroke="#0D1210" stroke-opacity=".5" stroke-width="${(64 / px).toFixed(2)}" d="${head(s)}"/><g fill="#0D1210">${eyes(s)}</g><path fill="#F0643A" d="${tongue(s)}"/></g></svg>`
}
const body = SIZES.map(one).join('')
await Bun.write(join(dir, 'all.html'), `<body style="margin:0">${body}`)
await Bun.spawn([edge, '--headless=new', '--disable-gpu', '--force-device-scale-factor=1', `--user-data-dir=${join(dir, 'edge')}`, '--default-background-color=00000000', `--window-size=600,${y + 200}`, `--screenshot=${join(dir, 'all.png')}`, join(dir, 'all.html')], { stdout: 'ignore', stderr: 'ignore' }).exited
const py = `import sys;from PIL import Image
d,o,*z=sys.argv[1:];z=[int(s) for s in z];A=Image.open(d+'/all.png').convert('RGBA');y=0;im=[]
for s in z: im.append(A.crop((0,y,s,y+s)));y+=s
im[-1].save(o,format='ICO',sizes=[(s,s) for s in z],append_images=im[:-1])
if len(sys.argv)>1:
  W=Image.new('RGBA',(1200,420),(28,30,34,255));W.paste((243,243,243,255),(0,160,1200,420));x=8
  for i,s in enumerate(im[:9]): b=s.resize((s.width*4,s.width*4),Image.NEAREST) if s.width<40 else s; W.paste(b,(x,8),b);x+=b.width+8
  x=8
  for s in im: W.paste(s,(x,160),s);x+=s.width+8
  W.save(d+'/../goons-icon-look.png')`
await Bun.spawn(['python', '-c', py, dir, out, ...SIZES.map(String)], { stdout: 'inherit', stderr: 'inherit' }).exited
try { rmSync(dir, { recursive: true, force: true }) } catch { /* Edge may still hold it for a moment */ }
console.log(out, Bun.file(out).size, join(tmpdir(), 'goons-icon-look.png'))
