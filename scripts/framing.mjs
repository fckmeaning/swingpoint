// Does the director keep players in the picture? Samples every 2 s of several rounds. node scripts/framing.mjs [round ...]
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
const all = JSON.parse(readFileSync('public/data/rounds/index.json')), ids = process.argv.slice(2).length ? process.argv.slice(2) : ['80a0fd03_8', ...[40, 170, 300, 430, 560, 690, 820, 940].map(i => all[i])]
const b = await chromium.launch({ channel: 'msedge', headless: false, args: ['--force_high_performance_gpu'] }); let bad = 0, n = 0
for (const id of ids) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', e => console.log(id, 'PAGEERROR', e.message))
  await p.goto(`http://localhost:5190/?round=${id}&t=0`); await p.waitForFunction(() => window.__ready, null, { timeout: 90000 })
  const r = await p.evaluate(async () => { const { S, R, actors, camera, seek, world } = window.__replay, out = [], v = camera.position.clone(); S.play = false
    for (let t = 1; t < R.end; t += 2) { seek(t); await new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f))); let seen = 0, clear = 0
      for (const a of actors.values()) { if (a.dead) continue; v.copy(a.pos); v.y += 1.1; const w = v.clone(); v.project(camera); if (v.z < 1 && Math.abs(v.x) < .85 && Math.abs(v.y) < .75) { seen++; clear += !world.hidden(camera.position, w) } } out.push([t, seen, clear]) } return [R.map, out] })
  const empty = r[1].filter(x => !x[1]).map(x => x[0]), dark = r[1].filter(x => x[1] && !x[2]).map(x => x[0]); n += r[1].length; bad += empty.length
  console.log(id, r[0], 'samples', r[1].length, 'nobody in view at', empty.join(',') || 'never', '| all behind walls at', dark.join(',') || 'never'); await p.close()
}
console.log('empty frames', bad, 'of', n); await b.close()
