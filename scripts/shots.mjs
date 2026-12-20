// Screenshots of the replay: node scripts/shots.mjs t1,t2,... [mode] [--mobile | --size=1280x640] [--out=name]
import { chromium } from 'playwright-core'
const opt = k => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1]
const times = (process.argv[2] || '5').split(','), mode = process.argv[3]?.startsWith('--') ? 'director' : process.argv[3] || 'director', mobile = process.argv.includes('--mobile')
const [width, height] = (opt('size') || (mobile ? '390x844' : '1600x900')).split('x').map(Number)
const b = await chromium.launch({ channel: 'msedge', headless: false, args: ['--force_high_performance_gpu', '--window-position=40,40'] })
const p = await b.newPage({ viewport: { width, height } })
p.on('console', m => { if (['error', 'warning'].includes(m.type())) console.log(m.type(), m.text().slice(0, 900)) })
p.on('pageerror', e => console.log('PAGEERROR', e.message, e.stack?.slice(0, 300)))
await p.goto(`http://localhost:5190/?t=${times[0]}&mode=${mode}`)
await p.waitForFunction(() => window.__ready, null, { timeout: 60000 }).catch(() => console.log('not ready'))
for (const t of times) {
  await p.evaluate(t => window.__replay.seek(+t), t)
  await p.waitForTimeout(700)
  await p.screenshot({ path: `.derived/preview/${opt('out') || mode.replace(/[^\w]/g, '_')}_${t}${mobile ? '_m' : opt('size') ? '_' + opt('size') : ''}.png` })
}
await b.close()
