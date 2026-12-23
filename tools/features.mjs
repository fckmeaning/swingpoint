// Browser checks for the matchup, the scout layer, utility timing, drawing and the scrim packet. Run by npm test, or: node tools/features.mjs --url=http://127.0.0.1:5190
import { readFileSync } from 'node:fs'
import { arg, launchBrowser } from '../scripts/browser.mjs'

const url = arg('url'), D = JSON.parse(readFileSync('demo/coach.json', 'utf8')), rivals = Object.keys(D.teams).filter(t => t !== D.home); if (!url) throw new Error('Pass --url')
let failed = 0; const check = (name, ok, more = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ': ' + more}`); failed += !ok }
const browser = await launchBrowser(), errors = []
const visit = async (path, width = 1280, height = 900, options = {}) => { const p = await browser.newPage({ viewport: { width, height }, ...options }); p.on('pageerror', e => errors.push(`${path} ${e.message}`)); p.on('console', m => m.type() === 'error' && errors.push(`${path} ${m.text()}`)); await p.goto(url + path); await p.waitForLoadState('networkidle'); return p }
const pages = async p => ((await p.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length
const wide = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth)

// ---------- matchup and veto ----------
async function matchup() {
  const p = await visit('/brief.html'), bad = [], paper = []
  for (const t of rivals) { await p.evaluate(t => { location.hash = 'team=' + t }, t); await p.waitForFunction(n => document.querySelector('#matchup h3')?.textContent.endsWith(n), D.teams[t])
    // the call on the page has to agree with the range printed next to it
    const rows = await p.$$eval('.veto tbody tr', R => R.map(r => [r.querySelector('.call').textContent, r.querySelector('.ci small')?.textContent])); if (rows.length !== 3) bad.push(`${t}: ${rows.length} maps`)
    for (const [call, range] of rows) { if (!range) continue; const [lo, hi] = range.replaceAll('−', '-').split(' to ').map(Number); if (call === 'Lean pick' && lo < 0 || call === 'Lean ban' && hi > 0 || lo < -.5 && hi > .5 && call !== 'Too close to call') bad.push(`${t}: ${call} for ${range}`) }
    if (await pages(p) !== 1) paper.push(t); await p.check('#matchup input'); if (await pages(p) !== 2) paper.push(t + ' with matchup'); await p.uncheck('#matchup input') }
  check('Matchup: every call agrees with its range', !bad.length, bad.join('; ')); check('Matchup: the brief prints on one page, or two with the matchup', !paper.length, paper.join('; '))
  await p.click('.veto .name >> nth=2'); check('Matchup: a map opens its brief', (await p.textContent('.veto tr.on .name')) === await p.$eval('#pick [name=map]', s => s.selectedOptions[0].text.split(' ')[0]))
  const see = await p.$$eval('.meet a', A => A.map(a => a.getAttribute('href'))); check('Matchup: rounds of a meeting open in 3D', see.every(h => /round=demo\d+_\d+/.test(h)), see.join()); await p.close()
  for (const w of [320, 390, 768, 1920]) for (const path of ['/brief.html', '/coach.html#tab=matchup']) { const q = await visit(path, w, 800); check(`Matchup: ${path} fits ${w} px`, await wide(q) <= 0 && await q.locator('.veto').isVisible(), String(await wide(q))); await q.close() }
  const c = await visit('/coach.html#tab=matchup'); await c.focus('[name=versus]'); await c.selectOption('[name=versus]', rivals[1]); check('Matchup: another opponent can be chosen in the season', (await c.textContent('#matchup h3')).endsWith(D.teams[rivals[1]]) && await c.evaluate(() => document.activeElement.name) === 'versus')
  await c.reload(); await c.waitForSelector('#matchup h3'); check('Matchup: the opponent stays in the address', (await c.textContent('#matchup h3')).endsWith(D.teams[rivals[1]])); await c.close()
}
try { await Promise.all([matchup()]) } catch (e) { check('Features: ran to the end', false, e.message.slice(0, 300)) } finally { await browser.close() }
check('Features: no page errors', !errors.length, errors.slice(0, 4).join('; '))
process.exit(failed ? 1 : 0)
