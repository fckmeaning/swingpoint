// Plays the last 40 s of a round, the busiest part, at the display's own refresh rate and reports frame times. --igpu uses the integrated GPU.
import { chromium } from 'playwright-core'
const igpu = process.argv.includes('--igpu')
const b = await chromium.launch({ channel: 'msedge', headless: false, args: igpu ? ['--force_low_power_gpu'] : ['--force_high_performance_gpu'] })
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } })
p.on('pageerror', e => console.log('PAGEERROR', e.message)); p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 300)))
const t0 = Date.now(); await p.goto('http://localhost:5190/?round=80a0fd03_8'); await p.waitForFunction(() => window.__ready); const load = Date.now() - t0
await p.evaluate(() => { const { S, R, seek, stats } = window.__replay; seek(R.end - 40); S.play = true; stats.frames.length = 0 })
await p.waitForFunction(() => { const { S, R } = window.__replay; return S.t >= R.end + 2.4 }, null, { timeout: 80000, polling: 500 })
console.log(igpu ? 'integrated' : 'dedicated', await p.evaluate(load => { const { stats, renderer, R, scale, beats } = window.__replay, raw = [...stats.frames], f = raw.slice(5).sort((a, b) => a - b), g = renderer.getContext(), d = g.getExtension('WEBGL_debug_renderer_info')
  const q = x => +f[Math.floor(f.length * x)].toFixed(1), sum = f.reduce((a, b) => a + b, 0)
  return { gpu: g.getParameter(d.UNMASKED_RENDERER_WEBGL).slice(0, 60), load, frames: f.length, avgFps: +(f.length / sum * 1000).toFixed(1), p50: q(.5), p95: q(.95), p99: q(.99), worst: +f.at(-1).toFixed(0), over16_7: (f.filter(x => x > 17.5).length / f.length * 100).toFixed(2) + '%', scale, views: beats.map(e => e.kind + ':' + e.cam.seen + '/4').join(' ') } }, load))
await b.close()
