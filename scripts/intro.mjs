// The opening screen and the way into the round, at 1440, 1024 and 390 px.
// Usage: node scripts/intro.mjs [--url=...] [--demo-dir=...] [--shots]
import { mkdirSync } from 'node:fs'
import { detectDemoDir, ensureServer, flag, launchBrowser, routeDemoData } from './browser.mjs'

const saveShots = flag('shots')
if (saveShots) mkdirSync('.derived/preview', { recursive: true })

const server = await ensureServer()
const browser = await launchBrowser()
const demoDir = detectDemoDir()
let failed = 0

for (const [width, height] of [[1440, 900], [1024, 768], [390, 844]]) {
  const p = await browser.newPage({ viewport: { width, height } })
  if (demoDir) await routeDemoData(p, demoDir)
  const errs = []
  p.on('pageerror', e => errs.push('PAGEERROR ' + e.message))
  p.on('console', m => m.type() === 'error' && errs.push('console ' + m.text().slice(0, 300)))
  await p.goto(`${server.url}/`)
  await p.waitForFunction(() => window.__ready, null, { timeout: 60000 })
  await p.waitForTimeout(500)
  if (saveShots) await p.screenshot({ path: `.derived/preview/intro_${width}.png` })
  const box = await p.evaluate(() => {
    const r = document.querySelector('#intro').getBoundingClientRect()
    const fits = r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1
    return { text: document.querySelector('#intro h1').textContent, fits, to: document.querySelector('#more').getAttribute('href') }
  })
  if (!box.fits) { failed++; console.error('FAIL intro does not fit at', width) }
  await p.click('#watch')
  await p.waitForTimeout(300)
  const t = () => p.evaluate(() => +window.__replay.S.t.toFixed(1))
  const at = [await t()]
  for (let i = 0; i < 3; i++) { await p.click('#next'); await p.waitForTimeout(150); at.push(await t()) }
  await p.click('#prev'); await p.waitForTimeout(150); at.push(await t())
  if (saveShots) { await p.waitForTimeout(400); await p.screenshot({ path: `.derived/preview/watch_${width}.png` }) }
  console.log(width, box.text, 'fits', box.fits, 'to', box.to, '| watch, next x3, prev:', at.join(' '))
  if (errs.length) { failed++; console.error('FAIL errors at', width, errs.join('; ')) }
  await p.close()
}
await browser.close()
await server.stop()
if (failed) process.exit(1)
