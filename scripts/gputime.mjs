// True GPU time per frame (timer queries), variants interleaved and repeated so drift cannot pass for an effect.
import { detectDemoDir, ensureServer, flag, launchBrowser, routeDemoData } from './browser.mjs'

const dgpu = flag('dgpu')
const server = await ensureServer()
const browser = await launchBrowser({ headed: true, gpu: dgpu ? 'high' : 'low', extraArgs: ['--enable-webgl-developer-extensions', '--enable-privileged-webgl-extension'] })
const demoDir = detectDemoDir()
const p = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
if (demoDir) await routeDemoData(p, demoDir)
let failed = 0
p.on('pageerror', e => { failed++; console.error(e.message) })
for (const t of [20, 66]) {
  await p.goto(`${server.url}/?t=${t}&fixed=1`)
  await p.waitForFunction(() => window.__ready, null, { timeout: 60000 })
  const r = await p.evaluate(async () => {
    const X = window.__replay, { composer, actors, world, sun, renderer, stats, cpu } = X, P = composer.passes, gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
    if (!ext) return 'no timer queries'
    const wait = n => new Promise(r => { const s = () => n-- > 0 ? requestAnimationFrame(s) : r(); s() })
    const render = composer.render.bind(composer); let bag = null; const live = []
    composer.render = d => {
      const q = bag && live.length < 8 ? gl.createQuery() : null; if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q); render(d); if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); live.push([q, bag]) }
      while (live.length && gl.getQueryParameter(live[0][0], gl.QUERY_RESULT_AVAILABLE)) { const [x, to] = live.shift(); if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) to.push(gl.getQueryParameter(x, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(x) }
    }
    const vis = v => { for (const a of actors.values()) a.model.visible = v }
    const on = n => P.filter(x => x.enabled)[n], last = P.filter(x => x.enabled).length - 1
    const A = on(last), E = on(last - 1), base = P[0]
    const V = {
      all: [() => {}, () => {}], 'no aa': [() => { A.enabled = false; E.renderToScreen = true }, () => { A.enabled = true; E.renderToScreen = false }],
      'scene only': [() => { A.enabled = E.enabled = false; base.renderToScreen = true }, () => { A.enabled = E.enabled = true; base.renderToScreen = false }],
      'no shadows': [() => { sun.castShadow = false }, () => { sun.castShadow = true }], 'no actors': [() => vis(false), () => vis(true)], 'no map': [() => { world.group.visible = false }, () => { world.group.visible = true }],
    }
    const G = {}, F = {}, C = {}; for (const k in V) { G[k] = []; F[k] = []; C[k] = [] }
    for (let round = 0; round < 5; round++) for (const k of Object.keys(V).sort(() => Math.random() - 0.5)) {
      V[k][0](); await wait(20); bag = []; stats.frames.length = cpu.length = 0; await wait(40); G[k].push(bag); F[k].push(...stats.frames); C[k].push(...cpu); bag = null; await wait(8); V[k][1]()
    }
    const med = a => +[...a].sort((x, y) => x - y)[a.length >> 1]?.toFixed(1)
    return { scale: X.scale, ...Object.fromEntries(Object.keys(V).map(k => [k, `gpu ${med(G[k].flat())} ms  per repeat ${G[k].map(med).join(' ')} | js ${med(C[k])} | frame ${med(F[k])}`])) }
  })
  console.log('t =', t, r)
}
await browser.close()
await server.stop()
if (failed) process.exit(1)
