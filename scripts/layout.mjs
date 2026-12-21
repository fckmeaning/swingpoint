// Finds interface panels and name labels that cover each other or leave the window, at several window sizes: node scripts/layout.mjs
import { chromium } from 'playwright-core'
const b = await chromium.launch({ channel: 'msedge', headless: false, args: ['--force_high_performance_gpu'] }); let bad = 0, seen = 0
const sizes = [[1920, 1080], [1600, 900], [1536, 730], [1280, 640], [1280, 560], [1000, 700], [820, 1180], [390, 844]]
const look = () => { const ids = ['#top', '#card', '#story', '#impact', '#about', '#foot'], out = []
  const parts = (s, e) => s === '#top' || s === '#foot' ? [...e.children] : [e] // the bars themselves are only a soft shade
  const box = ids.map(s => [s, document.querySelector(s)]).filter(([, e]) => e && !e.hidden && getComputedStyle(e).display !== 'none').flatMap(([s, e]) => parts(s, e).map(x => [s, x.getBoundingClientRect()])).filter(([, q]) => q.width && q.height)
  const cross = (q, w) => [Math.min(q.right, w.right) - Math.max(q.left, w.left), Math.min(q.bottom, w.bottom) - Math.max(q.top, w.top)]
  box.forEach(([s, q], i) => { if (q.left < -1 || q.top < -1 || q.right > innerWidth + 1 || q.bottom > innerHeight + 1) out.push(s + ' leaves window')
    for (const [s2, w] of box.slice(i + 1)) { const [x, y] = cross(q, w), meant = innerWidth <= 800 && ['#impact', '#about'].includes(s2) && ['#story', '#card'].includes(s); if (s !== s2 && !meant && x > 2 && y > 2) out.push(`${s}+${s2} ${x | 0}x${y | 0}`) } })
  const tags = [...document.querySelectorAll('.tag')].filter(e => e.style.display !== 'none').map(e => e.getBoundingClientRect()); let n = 0
  tags.forEach((q, i) => tags.slice(i + 1).forEach(w => { const [x, y] = cross(q, w); if (x > 2 && y > 2) n++ })); if (n) out.push(n + ' names overlap'); return out }
async function run([width, height]) {
  const p = await b.newPage({ viewport: { width, height } }); p.on('pageerror', e => console.log(width, 'PAGEERROR', e.message))
  for (const mode of ['director', 'follow&who=mitch']) {
    await p.goto(`http://localhost:5190/?t=2&mode=${mode}`); await p.waitForFunction(() => window.__ready, null, { timeout: 60000 })
    for (const [t, open] of [[2], [59.1, '#who'], [64.4], [75, '#info']]) {
      await p.evaluate(([t, open]) => { window.__replay.seek(t); if (open) document.querySelector(open).click() }, [t, open]); await p.evaluate(() => new Promise(f => { let n = 0; const go = () => ++n > 15 ? f() : requestAnimationFrame(go); go() })); seen++
      const r = await p.evaluate(look); if (r.length) { bad++; console.log(width, height, mode, t, r.join('; ')) }
    }
  }
  await p.close()
}
for (let i = 0; i < sizes.length; i += 2) await Promise.all(sizes.slice(i, i + 2).map(run))
console.log('layouts with a collision:', bad, 'of', seen); await b.close()
