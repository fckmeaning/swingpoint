// Drives the coach page: screenshots, filters, console errors, sideways scroll.
// Usage: node scripts/coach.mjs [--url=http://127.0.0.1:5190] [--demo-dir=...] [--shots]
import { mkdirSync } from 'node:fs'
import { detectDemoDir, ensureServer, flag, launchBrowser, routeDemoData } from './browser.mjs'

const saveShots = flag('shots')
if (saveShots) mkdirSync('.derived/preview', { recursive: true })

const server = await ensureServer()
const browser = await launchBrowser()
const demoDir = detectDemoDir()
let failed = 0

for (const [w, h] of [[1440, 900], [1024, 768], [390, 844]]) {
  const p = await browser.newPage({ viewport: { width: w, height: h } })
  if (demoDir) await routeDemoData(p, demoDir)
  const errs = []
  p.on('pageerror', e => errs.push('PAGEERROR ' + e.message))
  p.on('console', m => m.type() === 'error' && errs.push('console ' + m.text().slice(0, 200)))
  await p.goto(`${server.url}/coach.html`)
  await p.waitForFunction(() => window.__coach, null, { timeout: 15000 })
  await p.waitForTimeout(300)
  if (saveShots) await p.screenshot({ path: `.derived/preview/coach_${w}.png`, fullPage: true })
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  console.log(w, 'sideways overflow', overflow)
  if (overflow > 1) { failed++; console.error('FAIL overflow', w, overflow) }
  if (w === 1440) {
    const info = await p.evaluate(() => ({
      maps: [...document.querySelectorAll('select[name="map"] option')].map(o => o.value).filter(Boolean),
      teams: [...document.querySelectorAll('select[name="team"] option')].map(o => o.value),
      base: window.__coach.F.team,
      list: window.__coach.found.list.map(x => [x.kind, x.key, x.solid, x.n, (x.m * 100).toFixed(1), (x.half * 100).toFixed(1)].join(' ')).join('\n'),
    }))
    console.log(info.list)
    if (await p.locator('.f').count()) {
      await p.locator('.f').first().click()
      await p.waitForTimeout(200)
      if (saveShots) await p.screenshot({ path: '.derived/preview/coach_pick.png' })
    }
    const probes = [
      ...(info.maps[0] ? [{ map: info.maps[0] }, { map: info.maps[0], side: 'att' }, { map: info.maps[0], side: 'def' }] : [{ side: 'att' }]),
      { weapon: 'operator' },
      ...(info.teams[1] ? [{ team: info.teams[1], player: '' }] : []),
      { map: 'nowhere' },
    ]
    for (const f of probes) {
      const r = await p.evaluate(([f, base]) => {
        const C = window.__coach
        Object.assign(C.F, { team: base, map: '', side: '', foe: '', agent: '', weapon: '', player: '', patch: '' }, f)
        const t = performance.now()
        C.draw()
        return [document.querySelector('#scope').textContent, 'ms', Math.round(performance.now() - t), C.found.list.map(x => `${x.key} ${(x.m * 100).toFixed(0)}±${(x.half * 100).toFixed(0)}${x.solid ? '*' : ''}`).join('; ')].join(' ')
      }, [f, info.base])
      console.log(JSON.stringify(f), r)
    }
    await p.evaluate(base => { const C = window.__coach; Object.assign(C.F, { team: base, map: '', side: '' }); C.draw(); C.pick('') }, info.base)
    const href = await p.evaluate(() => document.querySelector('a.r')?.getAttribute('href'))
    console.log('opens', href)
    if (!href) { failed++; console.error('FAIL no 3D round link found') }
    else {
      const v = await browser.newPage({ viewport: { width: 1440, height: 800 } })
      if (demoDir) await routeDemoData(v, demoDir)
      v.on('pageerror', e => errs.push('VIEWER ' + e.message))
      v.on('console', m => m.type() === 'error' && errs.push('VIEWER console ' + m.text().slice(0, 200)))
      await v.goto(server.url + href)
      await v.waitForFunction(() => window.__ready, null, { timeout: 90000 })
      await v.waitForTimeout(500)
      if (saveShots) await v.screenshot({ path: '.derived/preview/coach_round.png' })
      console.log('back', await v.getAttribute('#back', 'href'))
      await v.close()
    }
  }
  if (errs.length) { failed++; console.error('FAIL errors at', w, errs.join('; ')) }
  await p.close()
}
await browser.close()
await server.stop()
if (failed) process.exit(1)
