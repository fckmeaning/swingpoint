// What each part of a frame costs on the integrated GPU, with the refresh cap off.
import { chromium } from 'playwright-core'
const b = await chromium.launch({ channel: 'msedge', headless: false, args: ['--force_low_power_gpu', '--disable-gpu-vsync', '--disable-frame-rate-limit'] })
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); p.on('pageerror', e => console.log(e.message))
for (const t of [20, 66]) {
  await p.goto(`http://localhost:5190/?t=${t}`); await p.waitForFunction(() => window.__ready)
  console.log('t =', t, await p.evaluate(async () => {
    const X = window.__replay, { composer, actors, world, sun, renderer, hud, stats, cpu } = X, P = composer.passes, out = {}
    const wait = n => new Promise(r => { const s = () => n-- ? requestAnimationFrame(s) : r(); s() })
    const measure = async (name, off, on) => { off(); await wait(25); stats.frames.length = 0; cpu.length = 0; await wait(110); const f = [...stats.frames].sort((a, b) => a - b), c = [...cpu].sort((a, b) => a - b); out[name] = `${f[55].toFixed(1)} ms (js ${c[55].toFixed(1)}) calls ${renderer.info.render.calls}`; on() }
    const draw = hud.draw
    await measure('all', () => {}, () => {})
    await measure('no smaa', () => { P[2].enabled = false; P[1].renderToScreen = true }, () => { P[2].enabled = true; P[1].renderToScreen = false })
    await measure('no effects+smaa', () => { P[1].enabled = P[2].enabled = false; P[0].renderToScreen = true }, () => { P[1].enabled = P[2].enabled = true; P[0].renderToScreen = false })
    await measure('no shadows', () => { sun.castShadow = false }, () => { sun.castShadow = true })
    await measure('no actors', () => { for (const a of actors.values()) a.root.visible = false }, () => { for (const a of actors.values()) a.root.visible = true })
    await measure('no map', () => { world.group.visible = false }, () => { world.group.visible = true })
    await measure('no hud', () => { hud.draw = () => {} }, () => { hud.draw = draw })
    return { scale: X.scale, ...out } }))
}
await b.close()
