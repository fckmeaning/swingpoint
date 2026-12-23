// Angle between each rifle and its real target at the moment of every recorded hit.
// Usage: node scripts/aim.mjs [--url=...] [--demo-dir=...]
import { detectDemoDir, ensureServer, launchBrowser, routeDemoData } from './browser.mjs'

const server = await ensureServer()
const browser = await launchBrowser()
const demoDir = detectDemoDir()
const p = await browser.newPage({ viewport: { width: 900, height: 600 } })
if (demoDir) await routeDemoData(p, demoDir)
let failed = 0
p.on('pageerror', e => { failed++; console.error('PAGEERROR', e.message) })
await p.goto(`${server.url}/?t=1`)
await p.waitForFunction(() => window.__ready, null, { timeout: 60000 })
console.log(await p.evaluate(() => {
  const { actors, THREE, R } = window.__replay, out = []
  for (const e of R.events) {
    if (!['damage', 'kill'].includes(e.kind) || !e.apos || !e.bpos) continue
    const a = actors.get(e.actor); a.update(e.t + 0.02, 9, true); a.root.updateMatrixWorld(true)
    const f = a.rifle.localToWorld(new THREE.Vector3(0, 0, 1)).sub(a.rifle.localToWorld(new THREE.Vector3())), want = Math.atan2(e.bpos[0] - e.apos[0], e.bpos[2] - e.apos[2])
    const d = x => (Math.atan2(Math.sin(x), Math.cos(x)) * 57.3).toFixed(0)
    out.push([e.t.toFixed(1), e.kind, a.info.name, 'rifle-target', d(Math.atan2(f.x, f.z) - want), 'body-target', d(a.yaw - want), 'pitch', (Math.asin(f.y / f.length()) * 57.3).toFixed(0), 'dead', a.dead, 'speed', a.speed.toFixed(1), 'trackgap', Math.hypot(a.pos.x - e.apos[0], a.pos.z - e.apos[2]).toFixed(2)].join(' '))
  }
  return out.join('\n')
}))
await browser.close()
await server.stop()
if (failed) process.exit(1)
