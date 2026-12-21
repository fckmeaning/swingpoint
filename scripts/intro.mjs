// The opening screen and the way into the round, at several sizes: node scripts/intro.mjs
import { chromium } from 'playwright-core'
const b = await chromium.launch({ channel: 'msedge', headless: false, args: ['--force_high_performance_gpu'] })
await Promise.all([[1440, 900], [1024, 768], [390, 844]].map(async ([width, height]) => {
  const p = await b.newPage({ viewport: { width, height } }); p.on('pageerror', e => console.log('PAGEERROR', e.message)); p.on('console', m => m.type() === 'error' && console.log('console', m.text().slice(0, 300)))
  await p.goto('http://localhost:5190/'); await p.waitForFunction(() => window.__ready, null, { timeout: 60000 }); await p.waitForTimeout(3500)
  await p.screenshot({ path: `.derived/preview/intro_${width}.png` })
  const box = await p.evaluate(() => { const r = document.querySelector('#intro').getBoundingClientRect(); return [document.querySelector('#intro h1').textContent, 'fits', r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, 'to', document.querySelector('#more').getAttribute('href')].join(' ') })
  await p.click('#watch'); await p.waitForTimeout(1500); const t = () => p.evaluate(() => +window.__replay.S.t.toFixed(1)), at = [await t()]
  for (let i = 0; i < 3; i++) { await p.click('#next'); await p.waitForTimeout(150); at.push(await t()) } await p.click('#prev'); await p.waitForTimeout(150); at.push(await t())
  await p.waitForTimeout(2600); await p.screenshot({ path: `.derived/preview/watch_${width}.png` })
  console.log(width, box, '| watch, next x3, prev:', at.join(' ')); await p.close()
}))
await b.close()
