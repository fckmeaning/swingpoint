// Plays the busiest part of a round at the display's refresh rate and reports frame times.
// Usage: node scripts/perf.mjs [--igpu] [--round=<id>] [--url=...] [--demo-dir=...] [--seconds=15]
import { arg, detectDemoDir, ensureServer, flag, launchBrowser, routeDemoData } from './browser.mjs'

const igpu = flag('igpu')
const seconds = Number(arg('seconds', '18'))
const roundId = arg('round')
const server = await ensureServer()
const browser = await launchBrowser({ headed: true, gpu: igpu ? 'low' : 'high' })
const demoDir = detectDemoDir()
const p = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
if (demoDir) await routeDemoData(p, demoDir)
p.on('pageerror', e => console.error('PAGEERROR', e.message))
p.on('console', m => m.type() === 'error' && console.error('console', m.text().slice(0, 300)))

const target = roundId ? `${server.url}/?round=${roundId}&t=2` : `${server.url}/?t=2`
const t0 = Date.now()
await p.goto(target)
await p.waitForFunction(() => window.__ready, null, { timeout: 60000 })
const load = Date.now() - t0

await p.evaluate(sec => {
  const { S, R, seek, stats } = window.__replay
  seek(Math.max(0, R.end - sec))
  S.play = true
  stats.frames.length = 0
}, seconds)

await p.waitForFunction(() => {
  const { S, R } = window.__replay
  return S.t >= R.end + 1.5
}, null, { timeout: 90000, polling: 500 })

const report = await p.evaluate(load => {
  const { stats, renderer, scale, beats } = window.__replay
  const raw = [...stats.frames]
  const f = raw.slice(5).sort((a, b) => a - b)
  const g = renderer.getContext()
  const d = g.getExtension('WEBGL_debug_renderer_info')
  const q = x => +f[Math.min(f.length - 1, Math.floor(f.length * x))].toFixed(1)
  const sum = f.reduce((a, b) => a + b, 0)
  return {
    gpu: d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL).slice(0, 80) : 'unknown',
    load,
    frames: f.length,
    avgFps: +(f.length / sum * 1000).toFixed(1),
    p50: q(0.5),
    p95: q(0.95),
    p99: q(0.99),
    worst: +f.at(-1).toFixed(0),
    over16_7: (f.filter(x => x > 17.5).length / f.length * 100).toFixed(2) + '%',
    scale,
    beats: beats.length,
  }
}, load)

console.log(igpu ? 'integrated' : 'dedicated', report)
await browser.close()
await server.stop()
const minFps = igpu ? 28 : 55
if (report.avgFps < minFps) {
  console.error(`FAIL avgFps ${report.avgFps} < ${minFps}`)
  process.exit(1)
}
