// Finds interface panels that cover each other or leave the window, at several window sizes: node scripts/layout.mjs
import { chromium } from 'playwright-core'
const b = await chromium.launch({ channel: 'msedge', headless: false, args: ['--force_high_performance_gpu'] }); let bad = 0
for (const [width, height] of [[1920, 1080], [1600, 900], [1536, 730], [1280, 640], [1280, 560], [1000, 700], [820, 1180], [390, 844]]) {
  const p = await b.newPage({ viewport: { width, height } })
  for (const mode of ['director', 'follow&who=mitch']) {
    await p.goto(`http://localhost:5190/?t=64.4&mode=${mode}`); await p.waitForFunction(() => window.__ready, null, { timeout: 60000 })
    for (const t of [2, 59.1, 64.4, 75]) {
      await p.evaluate(t => window.__replay.seek(t), t); await p.waitForTimeout(250)
      const r = await p.evaluate(() => { const ids = ['#top', '#card', '#story', '#table', '#graph', '#note'], out = []
        const box = ids.map(s => [s, document.querySelector(s)]).filter(([, e]) => e && !e.hidden && getComputedStyle(e).display !== 'none').flatMap(([s, e]) => (s === '#top' ? [...e.children] : [e]).map(x => [s, x.getBoundingClientRect()])).filter(([, q]) => q.width && q.height)
        box.forEach(([s, q], i) => { if (q.left < -1 || q.top < -1 || q.right > innerWidth + 1 || q.bottom > innerHeight + 1) out.push(s + ' leaves window')
          for (const [s2, w] of box.slice(i + 1)) { const x = Math.min(q.right, w.right) - Math.max(q.left, w.left), y = Math.min(q.bottom, w.bottom) - Math.max(q.top, w.top); if (s !== s2 && x > 2 && y > 2) out.push(`${s}+${s2} ${x | 0}x${y | 0}`) } })
        return out })
      if (r.length) { bad++; console.log(width, height, mode, t, r.join('; ')) }
    }
  }
  await p.close()
}
console.log('layouts with a collision:', bad); await b.close()
