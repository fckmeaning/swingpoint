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
// ---------- the 3D round: habits, stakes, drawing ----------
const key = r => `${r.game}_${r.n}`, groups = {}; for (const r of D.rounds) if (r.seen.open != null) (groups[[r.att, r.map, r.seen.open]] ??= []).push(r)
const usual = Object.values(groups).sort((a, b) => b.length - a.length)[0], ID = key(usual[0])
const ready = async (query, ...more) => { const p = await visit('/?round=' + ID + query, ...more); await p.waitForFunction(() => window.__ready, null, { timeout: 60000 }); return p }
const scouted = p => p.waitForFunction(() => window.__replay.scout.state.count, null, { timeout: 30000 })
async function habits() {
  const p = await ready('&t=12&mode=map&scout=open'); await scouted(p); const c = await p.evaluate(() => ({ ...window.__replay.scout.state.count, on: window.__replay.scout.state.ghosts, text: document.querySelector('#habit').textContent }))
  check('Scout: an opening link shows 3 to 5 rounds in step', c.ghosts >= 3 && c.ghosts <= 5 && c.on, JSON.stringify(c)); check('Scout: the count is the season\'s', c.text.includes(`in ${usual.length} attack rounds`), c.text.slice(0, 300))
  await p.keyboard.press('s'); check('Scout: S takes the habits off the map', await p.evaluate(() => !window.__replay.scout.state.on && document.querySelector('#scout').hidden)); await p.close()
  const q = await ready('&t=12&mode=map', 320, 700); check('Scout: off unless asked for', await q.evaluate(() => !window.__replay.scout.state.on)); check('3D: fits 320 px', await wide(q) <= 0); await q.close()
  const f = await ready('&t=9&mode=map&scout=op', 390, 844); await scouted(f); check('Scout: on a phone a link leaves the map in view', await f.evaluate(() => window.__replay.scout.state.on && document.querySelector('#scout').hidden)); await f.close()
}
async function drawing() {
  const p = await ready('&t=17&mode=map', 1280, 800, { reducedMotion: 'reduce' }), marks = () => p.evaluate(() => window.__replay.draw.state.marks), spot = await p.locator('#view').boundingBox(), x = spot.width / 2, y = spot.height / 2
  await p.keyboard.press('d'); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 60, y - 60, { steps: 4 }); await p.mouse.up(); check('Draw: an arrow by mouse', (await marks()).length === 1 && (await marks())[0].k === 'arrow')
  const before = await marks(); await p.click('#pen'); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 120, y); await p.mouse.up(); check('Draw: turning the view leaves marks where they were', JSON.stringify(await marks()) === JSON.stringify(before) && await p.evaluate(() => window.__replay.S.orbit !== 0))
  await p.click('#pen'); await p.click('[data-tool=pin]'); await p.focus('#view'); await p.keyboard.press('Enter'); await p.keyboard.press('Shift+ArrowLeft'); await p.keyboard.press('Enter'); await p.keyboard.type('<b>hold</b>'); await p.keyboard.press('Enter'); check('Draw: a note by keyboard', (await marks()).at(-1)?.text === '<b>hold</b>', JSON.stringify(await marks()))
  const [pic] = await Promise.all([p.waitForEvent('download'), p.click('[data-do=picture]')]); check('Draw: the picture is saved', readFileSync(await pic.path()).length > 50000); await p.click('[data-do=undo]'); check('Draw: undo takes the last mark', (await marks()).length === 1)
  await p.reload(); await p.waitForFunction(() => window.__ready); check('Draw: marks are kept for this round', (await marks()).length === 1)
  await p.evaluate(() => { const e = window.__replay.beats.find(e => e.flip != null); window.__replay.seek(e.t + .1); window.__replay.S.play = false }); await p.waitForTimeout(400); check('Stakes: a duel says what rode on it', /^\d+ points? rode on this duel/.test(await p.textContent('.stake')))
  // the same browser: the brief carries the round, and a clean one takes the file
  await p.goto(url + '/brief.html'); await p.waitForSelector('#kept a'); await p.fill('#plan', 'Smoke first'); const [file] = await Promise.all([p.waitForEvent('download'), p.click('#save')]), path = await file.path(), text = readFileSync(path, 'utf8')
  const other = await browser.newContext(), q = await other.newPage(); q.on('pageerror', e => errors.push('packet ' + e.message)); await q.goto(url + '/brief.html'); await q.waitForSelector('#kept .none'); const load = b => q.setInputFiles('#load', { name: 'a.swingpoint.json', mimeType: 'application/json', buffer: Buffer.from(b) })
  await load('{"swingpoint":1}'); await q.waitForFunction(() => document.querySelector('#packed').textContent); check('Packet: another kind of file is refused with a reason', /belongs|not a|no brief|real matches/.test(await q.textContent('#packed'))); await load(text); await q.waitForSelector('#kept a'); check('Packet: plan, round and marks arrive', await q.inputValue('#plan') === 'Smoke first' && /1 mark/.test(await q.textContent('#kept')), await q.textContent('#packed')); await other.close(); await p.close()
}
// ---------- utility timing and the Operator plan ----------
async function profiles() {
  const U = JSON.parse(readFileSync('demo/utility.json', 'utf8')), c = U.combos[0]; check('Utility: the demo has a repeated pair', !!c); if (!c) return
  const p = await visit(`/coach.html#team=${c.team}&map=${c.map}&side=${c.side}&tab=utility`); await p.waitForSelector('.lanes button'); check('Utility: every repeated cast in 40 s is on the strip', await p.locator('.lanes button').count() === U.groups.filter(g => g.team === c.team && g.map === c.map && g.side === c.side && g.time[1] < 40).length)
  await p.locator('.lanes button').first().click(); check('Utility: the strip picks its row', await p.locator('#utility tr.on').count() === 1 && await p.locator('.lanes .on').count() === 1)
  await p.click('.look h5 + table button.name'); await p.waitForSelector('.found .links a', { timeout: 30000 }); check('Utility: a pair marks 1 and 2 and opens its rounds', /1/.test(await p.textContent('#utility .pic .cell')) && await p.locator('.found .links a').count() >= 3); check('Utility: the comparison with a dash is on the page', /beat the dash/.test(await p.textContent('.lasting'))); await p.close()
  const o = await visit('/coach.html#team=80&map=relay&side=def&tab=operator'); await o.waitForSelector('.against'); await o.click('.against li button >> nth=0'); await o.waitForSelector('.found .links a', { timeout: 30000 }); check('Operator: rounds where the holder stays open with the habits', (await o.getAttribute('.found .links a', 'href')).includes('scout=op')); await o.close()
  for (const w of [320, 768]) for (const t of ['utility', 'operator']) { const q = await visit(`/coach.html#team=${c.team}&map=${c.map}&tab=${t}`, w, 800); check(`${t}: fits ${w} px`, await wide(q) <= 0, `${await wide(q)} px too wide`); await q.close() }
}
try { await Promise.all([matchup(), profiles(), habits().then(drawing)]) } catch (e) { check('Features: ran to the end', false, e.message.slice(0, 300)) } finally { await browser.close() }
check('Features: no page errors', !errors.length, errors.slice(0, 4).join('; '))
process.exit(failed ? 1 : 0)
