// Drives the match review page: demo report mode (no args) or full intake + recording sync (MATCH_FILE CLOCK_MP4).
// Usage: node scripts/match.mjs [MATCH_FILE CLOCK_MP4] [--shots]
import { mkdirSync, writeFileSync } from 'node:fs'
import { detectDemoDir, ensureServer, flag, launchBrowser, routeDemoData } from './browser.mjs'

const posArgs = process.argv.slice(2).filter(a => !a.startsWith('--'))
const [feed, clip] = posArgs
const saveShots = flag('shots')
const D = '.derived/preview'
if (saveShots || feed) mkdirSync(D, { recursive: true })

const server = await ensureServer()
const browser = await launchBrowser()
const demoDir = detectDemoDir()
const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
if (demoDir && !feed) await routeDemoData(p, demoDir)
let failed = 0
const watch = (q, n) => {
  q.on('pageerror', e => { failed++; console.error(n, 'PAGEERROR', e.message) })
  q.on('console', m => m.type() === 'error' && (failed++, console.error(n, 'console', m.text().slice(0, 160))))
}
watch(p, 'page')
await p.goto(`${server.url}/match.html`)

if (feed && clip) {
  await p.waitForSelector('#old > *')
  if (saveShots) await p.screenshot({ path: `${D}/match_start.png` })
  writeFileSync('.derived/bad.jsonl', 'hello')
  writeFileSync('.derived/bad2.jsonl', '{"a":1}\n')
  writeFileSync('.derived/empty.jsonl', '')
  for (const f of ['.derived/bad.jsonl', '.derived/bad2.jsonl', '.derived/empty.jsonl', clip]) {
    await p.setInputFiles('#file', f)
    await p.waitForSelector('#problem:not([hidden])')
    console.log('refused', f, '->', await p.textContent('#problem'))
    await p.evaluate(() => { document.querySelector('#problem').hidden = true })
  }
  const t = Date.now()
  await p.setInputFiles('#file', feed)
  const steps = new Set()
  while (!p.url().includes('id=')) {
    if (await p.isVisible('#problem').catch(() => false)) { console.error('FAILED', await p.textContent('#problem')); process.exit(1) }
    const s = await p.textContent('#job p').catch(() => '')
    if (s && !steps.has(s)) { steps.add(s); if (saveShots && steps.size === 3) await p.screenshot({ path: `${D}/match_job.png` }) }
    await p.waitForTimeout(200)
  }
  console.log('analysed in', ((Date.now() - t) / 1000).toFixed(1), 's')
} else {
  await p.waitForFunction(() => Boolean(window.__match) || document.querySelectorAll('#old a.old').length > 0, null, { timeout: 15000 })
  if (!(await p.evaluate(() => Boolean(window.__match)))) {
    await p.locator('#old a.old').first().click()
  }
}

await p.waitForFunction(() => window.__match, null, { timeout: 15000 })
for (const [w, h] of [[1440, 900], [1024, 768], [390, 844]]) {
  await p.setViewportSize({ width: w, height: h })
  await p.waitForTimeout(250)
  if (saveShots) await p.screenshot({ path: `${D}/match_${w}.png`, fullPage: true })
  const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  console.log(w, 'overflow', ov)
  if (ov > 1) { failed++; console.error('FAIL overflow', w, ov) }
}
await p.setViewportSize({ width: 1440, height: 900 })
console.log(await p.textContent('#title'), '|', await p.textContent('#scope'))

if (clip) {
  await p.setInputFiles('#clip', clip)
  await p.waitForFunction(() => document.querySelector('video').readyState >= 1)
  await p.click('[role=tab]:has-text("Turning points")')
  await p.click('#turns button')
  console.log('before marking:', await p.textContent('#state'))
  const off = await p.evaluate(async () => {
    const v = document.querySelector('video'), { by } = window.__match, r = [...by.values()][2]
    document.querySelector('#which').value = r.id; v.currentTime = r.t0 + 30
    await new Promise(f => v.onseeked = f); document.querySelector('#mark').click(); v.pause()
    let worst = 0, n = 0, out = 0
    for (const r of by.values()) for (const e of r.steps) { if (r.t0 + e.t + 26 > v.duration) { out++; continue } window.__match.show(r, e.t); v.pause(); worst = Math.max(worst, Math.abs(v.currentTime - (r.t0 + e.t + 26))); n++ }
    return { shift: window.__match.shift, moments: n, worst, outside: out }
  })
  console.log('recording', JSON.stringify(off))
  if (saveShots) await p.screenshot({ path: `${D}/match_video.png` })
}

await p.click('[role=tab]:has-text("Turning points")')
const href = await p.getAttribute('#turns a', 'href')
if (href) {
  const v = await browser.newPage({ viewport: { width: 1440, height: 800 } })
  if (demoDir && !feed) await routeDemoData(v, demoDir)
  watch(v, '3d')
  await v.goto(server.url + href)
  await v.waitForFunction(() => window.__ready, null, { timeout: 90000 })
  await v.waitForTimeout(400)
  if (saveShots) await v.screenshot({ path: `${D}/match_round.png` })
  console.log(href, 'back', await v.getAttribute('#back', 'href'))
  await v.close()
}
if (await p.locator('#teams button').count() >= 2) {
  await p.click('#teams button:nth-child(2)')
  console.log('other side:', await p.textContent('#title'))
}
await browser.close()
await server.stop()
if (failed) process.exit(1)
