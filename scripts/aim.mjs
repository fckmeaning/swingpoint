// Angle between each rifle and its real target at the moment of every recorded hit, and how deep bodies sit in the map.
import { chromium } from 'playwright-core'
const b = await chromium.launch({ channel: 'msedge', headless: false, args: ['--force_high_performance_gpu'] })
const p = await b.newPage({ viewport: { width: 900, height: 600 } })
p.on('pageerror', e => console.log('PAGEERROR', e.message))
await p.goto('http://localhost:5190/?t=1'); await p.waitForFunction(() => window.__ready)
console.log(await p.evaluate(() => {
  const { actors, THREE, R } = window.__replay, out = []
  for (const e of R.events) { if (!['damage', 'kill'].includes(e.kind) || !e.apos || !e.bpos) continue
    const a = actors.get(e.actor); a.update(e.t + .02, 9, true); a.root.updateMatrixWorld(true)
    const f = a.rifle.localToWorld(new THREE.Vector3(0, 0, 1)).sub(a.rifle.localToWorld(new THREE.Vector3())), want = Math.atan2(e.bpos[0] - e.apos[0], e.bpos[2] - e.apos[2])
    const d = x => (Math.atan2(Math.sin(x), Math.cos(x)) * 57.3).toFixed(0)
    out.push([e.t.toFixed(1), e.kind, a.info.name, 'rifle-target', d(Math.atan2(f.x, f.z) - want), 'body-target', d(a.yaw - want), 'pitch', (Math.asin(f.y / f.length()) * 57.3).toFixed(0), 'dead', a.dead, 'speed', a.speed.toFixed(1), 'trackgap', Math.hypot(a.pos.x - e.apos[0], a.pos.z - e.apos[2]).toFixed(2)].join(' ')) }
  return out.join('\n') }))
await b.close()
