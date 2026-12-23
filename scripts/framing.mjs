// Does the director keep players in the picture? Samples every 2 s of several rounds.
// Usage: node scripts/framing.mjs [round ...] [--demo-dir=...]
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { detectDemoDir, ensureServer, launchBrowser, routeDemoData } from './browser.mjs'

const server = await ensureServer()
const browser = await launchBrowser()
const demoDir = detectDemoDir()

const posArgs = process.argv.slice(2).filter(a => !a.startsWith('--'))
const indexPath = demoDir ? join(demoDir, 'rounds', 'index.json') : existsSync('demo/rounds/index.json') ? 'demo/rounds/index.json' : 'public/data/rounds/index.json'
const all = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')) : []
const ids = posArgs.length ? posArgs : all.slice(0, 5)
if (!ids.length) {
  console.error('No round IDs found in', indexPath)
  await browser.close(); await server.stop(); process.exit(1)
}

let bad = 0, n = 0
for (const id of ids) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  if (demoDir) await routeDemoData(p, demoDir)
  p.on('pageerror', e => { bad++; console.error(id, 'PAGEERROR', e.message) })
  await p.goto(`${server.url}/?round=${id}&t=0`)
  await p.waitForFunction(() => window.__ready, null, { timeout: 90000 })
  const r = await p.evaluate(async () => {
    const { S, R, actors, camera, seek, world } = window.__replay, out = [], v = camera.position.clone()
    S.play = false
    for (let t = 1; t < R.end; t += 2) {
      seek(t)
      await new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f)))
      let seen = 0, clear = 0
      for (const a of actors.values()) {
        if (a.dead) continue
        v.copy(a.pos); v.y += 1.1; const w = v.clone(); v.project(camera)
        if (v.z < 1 && Math.abs(v.x) < 0.85 && Math.abs(v.y) < 0.75) { seen++; clear += !world.hidden(camera.position, w) }
      }
      out.push([t, seen, clear])
    }
    return [R.map, out]
  })
  const empty = r[1].filter(x => !x[1]).map(x => x[0]), dark = r[1].filter(x => x[1] && !x[2]).map(x => x[0])
  n += r[1].length; bad += empty.length
  console.log(id, r[0], 'samples', r[1].length, 'nobody in view at', empty.join(',') || 'never', '| all behind walls at', dark.join(',') || 'never')
  await p.close()
}
console.log('empty frames', bad, 'of', n)
await browser.close()
await server.stop()
if (bad > 0) process.exit(1)
