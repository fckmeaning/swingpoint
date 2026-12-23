// Plays the busiest part of a round at the display's refresh rate and reports frame times.
// Usage: node scripts/perf.mjs [--igpu] [--scout] [--round=<id>] [--url=...] [--demo-dir=...] [--seconds=15]
import { arg, detectDemoDir, ensureServer, flag, launchBrowser, routeDemoData } from './browser.mjs'

const igpu = flag('igpu'), scout = flag('scout') // --scout: the first 25 s with season habits drawn on the map
const seconds = Number(arg('seconds', '18'))
const roundId = arg('round')
const server = await ensureServer()
const browser = await launchBrowser({ headed: true, gpu: igpu ? 'low' : 'high' })
const demoDir = detectDemoDir()
const p = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
if (demoDir) await routeDemoData(p, demoDir)
let failed = 0
p.on('pageerror', e => { failed++; console.error('PAGEERROR', e.message) })
p.on('console', m => { if (m.type() === 'error') { failed++; console.error('console', m.text().slice(0, 300)) } })

const target = roundId ? `${server.url}/?round=${roundId}&t=2` : `${server.url}/?t=2`
const t0 = Date.now()
await p.goto(target + (scout ? '&mode=map&scout=open' : ''))
await p.waitForFunction(() => window.__ready, null, { timeout: 60000 })
const load = Date.now() - t0
if (scout) { await p.waitForFunction(() => window.__replay.scout.state.count, null, { timeout: 30000 }); await p.evaluate(() => window.__replay.scout.set(true)) }
await p.bringToFront()

await p.evaluate(([sec, scout]) => {
  const { S, R, seek, stats } = window.__replay
  seek(scout ? 2 : Math.max(0, R.end - sec))
  S.play = true
  stats.frames.length = 0
}, [seconds, scout])

await p.waitForFunction(to => {
  const { S, R } = window.__replay
  return S.t >= (to ?? R.end + 1.5)
}, scout ? 2 + seconds : null, { timeout: 90000, polling: 500 })

const report = await p.evaluate(load => {
  const { stats, renderer, scale, beats, scout } = window.__replay
  const raw = [...stats.frames].slice(5)
  const throttled = raw.filter(x => x > 250).length
  const active = raw.filter(x => x <= 250)
  const f = (active.length >= 20 ? active : raw).sort((a, b) => a - b)
  const g = renderer.getContext()
  const d = g.getExtension('WEBGL_debug_renderer_info')
  const q = x => +f[Math.min(f.length - 1, Math.floor(f.length * x))].toFixed(1)
  const sum = f.reduce((a, b) => a + b, 0)
  return {
    gpu: d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL).slice(0, 80) : 'unknown',
    load,
    frames: f.length,
    throttled,
    avgFps: +(f.length / sum * 1000).toFixed(1),
    p50: q(0.5),
    p95: q(0.95),
    p99: q(0.99),
    worst: +f.at(-1).toFixed(0),
    over16_7: (f.filter(x => x > 17.5).length / f.length * 100).toFixed(2) + '%',
    scale,
    beats: beats.length,
    scout: scout.state.on ? scout.state.count : 'off',
  }
}, load)

console.log(igpu ? 'integrated' : 'dedicated', report)
await browser.close()
await server.stop()
const minFps = igpu ? 28 : 55
if (failed || report.avgFps < minFps) {
  console.error(`FAIL failed=${failed} avgFps=${report.avgFps} < ${minFps}`)
  process.exit(1)
}
