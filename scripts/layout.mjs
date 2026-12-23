// Finds interface panels and name labels that cover each other or leave the window, at several window sizes.
// Usage: node scripts/layout.mjs [--url=...] [--demo-dir=...]
import { detectDemoDir, ensureServer, launchBrowser, routeDemoData } from './browser.mjs'

const server = await ensureServer()
const browser = await launchBrowser()
const demoDir = detectDemoDir()
let bad = 0, seen = 0

const sizes = [[1920, 1080], [1440, 900], [1280, 720], [1024, 768], [820, 1180], [390, 844]]
const look = () => {
  const ids = ['#top', '#card', '#story', '#impact', '#about', '#foot'], out = []
  const parts = (s, e) => s === '#top' || s === '#foot' ? [...e.children] : [e]
  const box = ids.map(s => [s, document.querySelector(s)]).filter(([, e]) => e && !e.hidden && getComputedStyle(e).display !== 'none').flatMap(([s, e]) => parts(s, e).map(x => [s, x.getBoundingClientRect()])).filter(([, q]) => q.width && q.height)
  const cross = (q, w) => [Math.min(q.right, w.right) - Math.max(q.left, w.left), Math.min(q.bottom, w.bottom) - Math.max(q.top, w.top)]
  box.forEach(([s, q], i) => {
    if (q.left < -1 || q.top < -1 || q.right > innerWidth + 1 || q.bottom > innerHeight + 1) out.push(s + ' leaves window')
    for (const [s2, w] of box.slice(i + 1)) {
      const [x, y] = cross(q, w), meant = innerWidth <= 800 && ['#impact', '#about'].includes(s2) && ['#story', '#card'].includes(s)
      if (s !== s2 && !meant && x > 2 && y > 2) out.push(`${s}+${s2} ${x | 0}x${y | 0}`)
    }
  })
  const tags = [...document.querySelectorAll('.tag')].filter(e => e.style.display !== 'none').map(e => e.getBoundingClientRect())
  let n = 0
  tags.forEach((q, i) => tags.slice(i + 1).forEach(w => { const [x, y] = cross(q, w); if (x > 2 && y > 2) n++ }))
  if (n) out.push(n + ' names overlap')
  const badges = [...document.querySelectorAll('[data-util-badge]')].filter(e => e.style.display !== 'none').map(e => e.getBoundingClientRect()).filter(r => r.width > 1 && r.height > 1)
  const calls = [...document.querySelectorAll('.call, .pop')].filter(e => e.style.display !== 'none').map(e => e.getBoundingClientRect()).filter(r => r.width > 1 && r.height > 1)
  const demo = [...document.querySelectorAll('#demo')].filter(e => !e.hidden && getComputedStyle(e).display !== 'none').map(e => e.getBoundingClientRect()).filter(r => r.width > 1 && r.height > 1)
  let badgeHits = 0
  badges.forEach((q, i) => {
    if (q.left < -1 || q.top < -1 || q.right > innerWidth + 1 || q.bottom > innerHeight + 1) badgeHits++
    for (const w of [...badges.slice(i + 1), ...tags, ...calls, ...demo, ...box.map(([, r]) => r)]) {
      const [x, y] = cross(q, w); if (x > 2 && y > 2) badgeHits++
    }
  })
  if (badgeHits) out.push(badgeHits + ' utility badge overlaps')
  return out
}

async function run([width, height]) {
  const p = await browser.newPage({ viewport: { width, height } })
  if (demoDir) await routeDemoData(p, demoDir)
  p.on('pageerror', e => { bad++; console.error(width, 'PAGEERROR', e.message) })
  await p.goto(`${server.url}/?t=2&mode=director`)
  await p.waitForFunction(() => window.__ready, null, { timeout: 60000 })
  const firstPlayer = await p.evaluate(() => Object.values(window.__replay.R.players)[0]?.name || '')
  for (const mode of ['director', 'map', ...(firstPlayer ? [`follow&who=${encodeURIComponent(firstPlayer)}`] : [])]) {
    await p.goto(`${server.url}/?t=2&mode=${mode}`)
    await p.waitForFunction(() => window.__ready, null, { timeout: 60000 })
    const end = await p.evaluate(() => window.__replay.R.end)
    const probes = [[2], [end * 0.5, '#who'], [end * 0.7], [end * 0.85, '#info']]
    for (const [t, open] of probes) {
      await p.evaluate(([t, open]) => {
        window.__replay.S.play = false
        window.__replay.seek(t)
        if (open) document.querySelector(open).click()
      }, [t, open])
      await p.evaluate(() => new Promise(f => { let n = 0; const go = () => ++n > 8 ? f() : requestAnimationFrame(go); go() }))
      seen++
      const r = await p.evaluate(look)
      if (r.length) { bad++; console.error(width, height, mode, t.toFixed(1), r.join('; ')) }
    }
  }
  await p.close()
}

for (const sz of sizes) await run(sz)
console.log('layouts with a collision:', bad, 'of', seen)
await browser.close()
await server.stop()
if (bad > 0) process.exit(1)
