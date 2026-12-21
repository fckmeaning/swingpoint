// Drives the whole intake: wrong files, a real match file, the report, 3D links, the recording. node scripts/match.mjs MATCH_FILE CLOCK_MP4
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
const [feed, clip] = process.argv.slice(2), U = 'http://localhost:5190', D = '.derived/preview'
const b = await chromium.launch({ channel: 'msedge', headless: true }), p = await b.newPage({ viewport: { width: 1440, height: 900 } })
const watch = (q, n) => { q.on('pageerror', e => console.log(n, 'PAGEERROR', e.message)); q.on('console', m => m.type() === 'error' && console.log(n, 'console', m.text().slice(0, 160))) }
watch(p, 'page'); await p.goto(U + '/match.html'); await p.waitForSelector('#old > *'); await p.screenshot({ path: `${D}/match_start.png` })
writeFileSync('.derived/bad.jsonl', 'hello'); writeFileSync('.derived/bad2.jsonl', '{"a":1}\n'); writeFileSync('.derived/empty.jsonl', '')
for (const f of ['.derived/bad.jsonl', '.derived/bad2.jsonl', '.derived/empty.jsonl', clip]) { await p.setInputFiles('#file', f); await p.waitForSelector('#problem:not([hidden])'); console.log('refused', f, '->', await p.textContent('#problem')); await p.evaluate(() => { document.querySelector('#problem').hidden = true }) }
const t = Date.now(); await p.setInputFiles('#file', feed); const steps = new Set()
while (!p.url().includes('id=')) { if (await p.isVisible('#problem').catch(() => false)) { console.log('FAILED', await p.textContent('#problem')); process.exit(1) }
  const s = await p.textContent('#job p').catch(() => ''); if (s && !steps.has(s)) { steps.add(s); if (steps.size === 3) await p.screenshot({ path: `${D}/match_job.png` }) } await p.waitForTimeout(200) }
console.log('analysed in', ((Date.now() - t) / 1000).toFixed(1), 's'); await p.waitForFunction(() => window.__match)
for (const [w, h] of [[1440, 900], [1000, 700], [390, 844]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(300); await p.screenshot({ path: `${D}/match_${w}.png`, fullPage: true }); console.log(w, 'overflow', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) }
await p.setViewportSize({ width: 1440, height: 900 })
console.log(await p.textContent('#title'), '|', await p.textContent('#scope'))
// recording: mark a round, then every moment must land on the right second
await p.setInputFiles('#clip', clip); await p.waitForFunction(() => document.querySelector('video').readyState >= 1)
await p.click('[role=tab]:has-text("Turning points")'); await p.click('#turns button'); console.log('before marking:', await p.textContent('#state'))
const off = await p.evaluate(async () => { const v = document.querySelector('video'), { by } = __match, r = [...by.values()][2]; document.querySelector('#which').value = r.id; v.currentTime = r.t0 + 30; await new Promise(f => v.onseeked = f); document.querySelector('#mark').click(); v.pause()
  let worst = 0, n = 0, out = 0; for (const r of by.values()) for (const e of r.steps) { if (r.t0 + e.t + 26 > v.duration) { out++; continue } __match.show(r, e.t); v.pause(); worst = Math.max(worst, Math.abs(v.currentTime - (r.t0 + e.t + 26))); n++ } return { shift: __match.shift, moments: n, worst, outside: out } })
console.log('recording', JSON.stringify(off)); await p.screenshot({ path: `${D}/match_video.png` })
await p.reload(); await p.waitForFunction(() => window.__match); await p.setInputFiles('#clip', clip); console.log('after reload:', await p.textContent('#state'))
const href = await p.getAttribute('#turns a', 'href'), v = await b.newPage({ viewport: { width: 1440, height: 800 } }); watch(v, '3d'); await v.goto(U + href); await v.waitForFunction(() => window.__ready, null, { timeout: 90000 }); await v.waitForTimeout(1500); await v.screenshot({ path: `${D}/match_round.png` }); console.log(href, 'back', await v.getAttribute('#back', 'href'))
await p.click('#teams button:nth-child(2)'); console.log('other side:', await p.textContent('#title')); await b.close()
