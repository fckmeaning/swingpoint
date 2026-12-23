// Browser test of the scouting brief on the demo data: npm run test:brief [-- --url=http://127.0.0.1:5190]
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { arg, launchBrowser } from '../scripts/browser.mjs'

const demo = readFileSync('demo/coach.json', 'utf8'), port = 5341, url = arg('url') ?? `http://localhost:${port}`
const server = arg('url') ? null : spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--mode', 'demo', '--port', port, '--strictPort', '--bypass-lock'], { stdio: ['pipe', 'ignore', 'inherit'] })
let failed = 0, browser
const check = (name, ok, more = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ': ' + more}`); failed += !ok }
const pages = async p => ((await p.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length
const visit = async (hash = '', route, size = { width: 1280, height: 900 }) => {
  const p = await browser.newPage({ viewport: size }); p.errors = []; p.on('pageerror', e => p.errors.push(e.message))
  if (route) await route(p)
  await p.goto(`${url}/brief.html${hash}`); await p.waitForFunction(() => !document.querySelector('#sheet .wait'), null, { timeout: 15000 }); return p
}
const text = p => p.evaluate(() => document.querySelector('#sheet').innerText)
const season = change => p => p.route('**/data/coach.json', r => { const d = JSON.parse(demo); change(d); return r.fulfill({ json: d }) })

try {
  for (let i = 0; i < 80 && !await fetch(url + '/brief.html').then(r => r.ok, () => false); i++) await new Promise(f => setTimeout(f, 250))
  browser = await launchBrowser()
  const { teams: all, home } = JSON.parse(demo), teams = Object.entries(all).filter(([t]) => t !== home)
  await Promise.all([
    (async () => { for (const [t, name] of teams) { const p = await visit(`#team=${t}`), s = await text(p)
      check(`${name}: filled, one page, no errors`, s.includes(name) && s.includes('Their defence') && await pages(p) === 1 && !p.errors.length, `${await pages(p)} pages, ${p.errors}`); await p.close() } })(),
    (async () => { const p = await visit(`#team=${teams[0][0]}`); await p.selectOption('[name=team]', teams.at(-1)[0]); await p.waitForFunction(n => document.querySelector('#sheet h1').textContent.startsWith(n), teams.at(-1)[1]); check('changing the opponent redraws the brief', true)
      await p.fill('#plan', 'Hold two, rotate late'); await p.reload(); await p.waitForSelector('#plan'); check('the plan is kept after a reload', await p.inputValue('#plan') === 'Hold two, rotate late')
      const href = await p.locator('#sheet a[href^="/?round="]').first().getAttribute('href'), id = new URL(href, url).searchParams.get('round'); check('a round link opens a real round', (await fetch(`${url}/data/rounds/${id}.json`)).ok, href); await p.close() })(),
    (async () => { const [t] = teams[0], p = await visit(`#team=${t}`, season(d => { for (const r of d.rounds) { if (r.def === t) r.won = false; if (r.att === t) r.won = r.n % 5 === 0 } })), n = await p.locator('.points li').count()
      await p.fill('#plan', Array.from({ length: 6 }, (_, i) => `Call ${i + 1}: a full line of text about what we do here`).join('\n')); check('three long points and a plan still print on one page', n === 3 && await pages(p) === 1, `${n} points, ${await pages(p)} pages`); await p.close() })(),
    (async () => { const p = await visit('', season(d => { d.rounds = d.rounds.slice(0, 30) })), s = await text(p); check('few rounds: says nothing is proven', /nothing/i.test(s) && !/solid\d/i.test(s) && !p.errors.length, s.slice(0, 300) + p.errors); await p.close() })(),
    (async () => { const p = await visit('', p => p.route(/utility|operator\.json/, r => r.fulfill({ status: 404 }))), s = await text(p); check('missing ability and Operator files: page still works', s.includes('not built yet') && !p.errors.length); await p.close() })(),
    (async () => { const p = await visit('', p => p.route('**/data/coach.json', r => r.fulfill({ status: 404 }))); check('no season data: clear message', (await text(p)).includes('No match data yet')); await p.close() })(),
    (async () => { for (const [width, height] of [[390, 844], [768, 1024]]) { const p = await visit('', null, { width, height }), over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); check(`no sideways scroll at ${width}`, over <= 0, over); await p.close() } })()
  ])
} finally { await browser?.close(); server?.kill() }
console.log(failed ? `${failed} failed` : 'All passed'); process.exit(failed ? 1 : 0)
