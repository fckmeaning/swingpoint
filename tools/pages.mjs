// Keyboard, address and small-screen checks on the demo's pages. Run by npm test, or: node tools/pages.mjs --url=http://127.0.0.1:5190
import { readFileSync } from 'node:fs'
import { arg, launchBrowser } from '../scripts/browser.mjs'

const url = arg('url'), D = JSON.parse(readFileSync('demo/coach.json', 'utf8')), M = JSON.parse(readFileSync('demo/matches/index.json', 'utf8')).at(-1)
if (!url) throw new Error('Pass --url')
let failed = 0; const check = (name, ok, more = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ': ' + more}`); failed += !ok }
const browser = await launchBrowser(), focus = p => p.evaluate(() => { const a = document.activeElement; return a.name || a.dataset.key || a.textContent.slice(0, 40) || a.tagName })
const visit = async (path, width = 1280, height = 900) => { const p = await browser.newPage({ viewport: { width, height } }); p.errors = []; p.on('pageerror', e => p.errors.push(e.message)); await p.goto(url + path); await p.waitForLoadState('networkidle'); return p }
const pdf = async p => ((await p.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length
try {
  await Promise.all([
    (async () => { const p = await visit('/coach.html'); await p.focus('#filters [name=team]'); await p.selectOption('#filters [name=team]', Object.keys(D.teams).at(-1)); check('Season: a filter keeps the focus', await focus(p) === 'team', await focus(p))
      await p.focus('#layers button:nth-child(2)'); await p.keyboard.press('Enter'); check('Season: a map layer keeps the focus', await focus(p) === 'Kills', await focus(p))
      await p.click('#tab-openings, [aria-controls=openings]'); const o = p.locator('.f.open:not(:disabled)').first(), key = await o.getAttribute('data-key'); await o.focus(); await p.keyboard.press('Enter'); check('Season: an opening keeps the focus', await focus(p) === key, await focus(p)); check('Season: no page errors', !p.errors.length, p.errors.join()); await p.close() })(),
    (async () => { const p = await visit('/coach.html#team=9999'); check('Season: an unknown team falls back', !(await p.textContent('#title')).includes('Unknown') && await p.inputValue('[name=team]') !== '')
      const t = Object.keys(D.teams).at(-1); await p.evaluate(t => { location.hash = 'team=' + t }, t); await p.waitForFunction(n => document.querySelector('#title').textContent.startsWith(n), D.teams[t], { timeout: 8000 }).then(() => check('Season: a pasted link is followed', true), () => check('Season: a pasted link is followed', false)); await p.close() })(),
    (async () => { const p = await visit('/match.html'); await p.focus('#teams button:nth-child(2)'); await p.keyboard.press('Enter'); const team = await focus(p); check('Match: a team button keeps the focus', team === M.teams[1] || team === M.teams[0], team)
      const link = p.locator('#steps a').first(), h = p.locator('.cols button').nth(8); await h.click(); const title = await p.textContent('#hr'), n = await link.count(); check('Match: the chart text is readable', await p.evaluate(() => { const s = document.querySelector('#curve svg'); return s.getBoundingClientRect().width / s.viewBox.baseVal.width > .95 }))
      await p.reload(); await p.waitForFunction(() => document.querySelector('#hr').textContent); check('Match: the round and team stay in the address', await p.textContent('#hr') === title && await p.textContent('#teams [aria-pressed=true]') === team, `${title} / ${n} links`); await p.close() })(),
    (async () => { const c = await browser.newContext(), [a, b] = [await c.newPage(), await c.newPage()]; for (const p of [a, b]) { await p.goto(url + '/brief.html'); await p.waitForSelector('#plan') }
      await a.fill('#plan', 'From one tab'); await b.waitForFunction(() => document.querySelector('#plan').value === 'From one tab', null, { timeout: 5000 }).then(() => check('Brief: a plan open in two tabs stays the same', true), () => check('Brief: a plan open in two tabs stays the same', false)); await c.close() })(),
    (async () => { const p = await visit('/brief.html'), bad = [] // what the page says about its points agrees with their labels
      for (const t of Object.keys(D.teams)) for (const m of Object.keys(D.maps)) { await p.evaluate(h => { location.hash = h }, `team=${t}&map=${m}`); await p.waitForTimeout(40); const [solid, all, say] = await p.evaluate(() => [document.querySelectorAll('.points .tag.solid').length, document.querySelectorAll('.points li').length, document.querySelector('.points .aside')?.textContent ?? ''])
        if (solid === 1 && !say.includes('one separate') || solid === 2 && !say.includes('two separate') || solid === 3 && say || !solid && all && !say.startsWith('None')) bad.push(`${t} ${m}: ${solid}/${all} ${say}`) }
      check('Brief: the count of solid points matches the labels', !bad.length, bad.join('; ')); await p.close() })(),
    (async () => { const g = JSON.parse(readFileSync('demo/utility.json', 'utf8')).groups[0], p = await visit(`/coach.html#team=${g.team}&map=${g.map}&side=${g.side}`)
      await p.getByRole('tab', { name: 'Utility' }).click(); await p.locator('#utility tr.go').first().click(); await p.waitForTimeout(600); const n = await p.locator('#utility .found a').count()
      check('Season: a repeated cast opens its rounds', n > 0 && !p.errors.length, `${n} links, ${p.errors}`); await p.close() })(),
    (async () => { for (const path of ['/coach.html', '/brief.html', '/match.html']) { const p = await visit(path, 320, 640), w = await p.evaluate(() => document.documentElement.scrollWidth); check(`${path} fits 320 px`, w <= 320, w); await p.close() } })(),
    (async () => { const maps = Object.keys(D.maps), p = await visit('/brief.html'), bad = []
      for (const t of Object.keys(D.teams)) for (const m of maps) { await p.evaluate(h => { location.hash = h }, `team=${t}&map=${m}`); await p.waitForTimeout(60); if (!await p.locator('#plan').count()) continue
        await p.fill('#plan', Array.from({ length: 15 }, (_, i) => `${i + 1}. hold, then hit together`).join('\n')); const n = await pdf(p); if (n !== 1) bad.push(`${D.teams[t]} ${m}: ${n}`) }
      check('Brief: a 15-line plan prints on one page for every pair', !bad.length, bad.join('; ')); await p.close() })()
  ])
} finally { await browser.close() }
process.exit(failed ? 1 : 0)
