// Drives the coach page: screenshots, filters, console errors, sideways scroll. node scripts/coach.mjs
import { chromium } from 'playwright-core'
const b = await chromium.launch({ channel: 'msedge', headless: true }), say = []
for (const [w, h] of [[1440, 900], [1000, 700], [390, 844]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  p.on('pageerror', e => console.log('PAGEERROR', e.message)); p.on('console', m => m.type() === 'error' && console.log('console', m.text().slice(0, 200)))
  await p.goto('http://localhost:5190/coach.html'); await p.waitForFunction(() => window.__coach)
  await p.waitForTimeout(500); await p.screenshot({ path: `.derived/preview/coach_${w}.png`, fullPage: true })
  console.log(w, 'sideways overflow', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth))
  if (w === 1440) {
    console.log(await p.evaluate(() => __coach.found.list.map(x => [x.kind, x.key, x.solid, x.n, (x.m * 100).toFixed(1), (x.half * 100).toFixed(1)].join(' ')).join('\n')))
    await p.click('.f'); await p.waitForTimeout(300); await p.screenshot({ path: '.derived/preview/coach_pick.png' })
    for (const f of [{ map: 'lotus' }, { map: 'lotus', side: 'att' }, { map: 'split', side: 'def' }, { weapon: 'operator' }, { team: '1079', player: '' }, { map: 'nowhere' }]) {
      const r = await p.evaluate(f => { const C = __coach; Object.assign(C.F, { team: '79', map: '', side: '', foe: '', agent: '', weapon: '', player: '', patch: '' }, f); const t = performance.now(); C.draw(); return [document.querySelector('#scope').textContent, 'ms', Math.round(performance.now() - t), C.found.list.map(x => `${x.key} ${(x.m * 100).toFixed(0)}±${(x.half * 100).toFixed(0)}${x.solid ? '*' : ''}`).join('; ')].join(' ') }, f)
      console.log(JSON.stringify(f), r)
    }
    await p.evaluate(() => { const C = __coach; Object.assign(C.F, { team: '79', map: 'lotus', side: 'att' }); C.draw(); C.pick('') }); const href = await p.evaluate(() => document.querySelector('a.r')?.getAttribute('href')); console.log('opens', href)
    const v = await b.newPage({ viewport: { width: 1440, height: 800 } }); v.on('pageerror', e => console.log('VIEWER', e.message)); await v.goto('http://localhost:5190' + href); await v.waitForFunction(() => window.__ready, null, { timeout: 90000 }); await v.waitForTimeout(1500); await v.screenshot({ path: '.derived/preview/coach_round.png' }); console.log('back', await v.getAttribute('#back', 'href'))
  }
  await p.close()
}
await b.close()
