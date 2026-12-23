// Screenshots of the replay: node scripts/shots.mjs t1,t2,... [mode] [--mobile | --size=1280x640] [--out=name] [--dir=.derived/preview]
import { mkdirSync } from 'node:fs'
import { arg, detectDemoDir, ensureServer, flag, launchBrowser, routeDemoData } from './browser.mjs'

const times = (process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '20').split(',')
const mode = process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : 'director'
const mobile = flag('mobile')
const [width, height] = (arg('size') || (mobile ? '390x844' : '1600x900')).split('x').map(Number)
const outDir = arg('dir', '.derived/preview')
mkdirSync(outDir, { recursive: true })

const server = await ensureServer()
const browser = await launchBrowser({ gpu: 'high' })
const demoDir = detectDemoDir()
const p = await browser.newPage({ viewport: { width, height } })
if (demoDir) await routeDemoData(p, demoDir)
let failed = 0
p.on('console', m => { if (m.type() === 'error') { failed++; console.error('console.error', m.text().slice(0, 900)) } else if (m.type() === 'warning') console.log('warning', m.text().slice(0, 900)) })
p.on('pageerror', e => { failed++; console.error('PAGEERROR', e.message, e.stack?.slice(0, 300)) })

const roundParam = arg('round') ? `round=${encodeURIComponent(arg('round'))}&` : ''
await p.goto(`${server.url}/?${roundParam}t=${times[0]}&mode=${mode}`)
await p.waitForFunction(() => window.__ready, null, { timeout: 60000 })
for (const t of times) {
  await p.evaluate(t => { window.__replay.S.play = false; window.__replay.seek(+t) }, t)
  await p.waitForTimeout(700)
  const file = `${outDir}/${arg('out') || mode.replace(/[^\w]/g, '_')}_${t}${mobile ? '_m' : arg('size') ? '_' + arg('size') : ''}.png`
  await p.screenshot({ path: file })
  console.log('saved', file)
}
await browser.close()
await server.stop()
if (failed) process.exit(1)
