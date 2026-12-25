// The coach page: filters, findings with their evidence, map, situations, habits, players.
// Every number is computed here from rows that name their round, so any claim can be opened in 3D.
import '@fontsource-variable/overpass'
import './coach.css'
import './demo.css'
import { DEMO, homeTeam, setHome } from './home.js'
import { tabs } from './tabs.js'
import { NAME, name } from './words.js'
import { counted, drill } from './advice.js'
import { findings, gather, teamOf, tidy } from './stats.js'
import { drawMatchup } from './matchup-view.js'
import { drawOperator } from './operator.js'
import { choose, chosen, drawUtility } from './utility.js'
import { ciMiniSvg, drawMapHistogram, drawPlayerSpotlight, drawVizDeck } from './coach-viz.js'
import { drawPracticePlan } from './practice-plan.js'
import { $, day, el, json, keepFocus, keepPlace, nice, pct, side, signed as points, svg } from './util.js'

const signed = (x, d = 1) => points(x, d)
const D = await fetch('/data/coach.json').then(r => r.json()).then(tidy).catch(() => { $('#title').textContent = 'No match data yet'; $('#scope').textContent = DEMO ? 'The demo files did not load. Reload the page to try again.' : 'Build it once with the steps in the README. The data licence does not allow it to be shipped with the code.'; document.querySelector('main').hidden = true; throw new Error('No coach data') })
const have = new Set(await json('/data/rounds/index.json', []))
const played = {}; for (const r of D.rounds) for (const t of [r.att, r.def]) played[t] = (played[t] || 0) + 1
const US = homeTeam(Object.keys(D.teams), D.home) ?? Object.keys(played).sort((a, b) => played[b] - played[a])[0]
D.rounds.forEach(r => { r.id = r.game.slice(0, 8) + '_' + r.n })

// ---------- words ----------
// What to look at on the tape. Never a promise that changing it wins rounds.
const CHECK = {
  pistol: ['Review pistol buys and the first 20 seconds.', 'Keep these pistol plans.'], eco: ['Check whether these ecos stack one site or split for picks.', 'Keep this eco setup.'],
  versus_eco: ['Check who takes close fights against pistols.', 'Keep the same distance against pistols.'], full_buy: ['Review the mid-round calls: money was equal here.', 'The default plan works when money is equal.'],
  up_first: ['Check what happens in the 10 seconds after the first kill.', 'The lead is closed out well.'], down_first: ['Check the fallback plan for four players.', 'The four-player plan works. Teach it as the default.'],
  after_plant: ['Review positions after the plant.', 'Keep these positions after the plant.'], retake: ['Review retake timing and who goes first.', 'Retakes are a strength. Worth giving up space for.'], clutch: ['Review the clutch choices: fight, save or spike.', 'Late rounds are in good hands.']
}

// ---------- filters ----------
const F = Object.assign({ team: US, map: '', side: '', foe: '', agent: '', weapon: '', player: '', patch: '' }, Object.fromEntries(new URLSearchParams(location.hash.slice(1))))
let focus = F.focus || '', all = false, tab = F.tab || '', versus = F.vs || '', spotPlayer = ''; choose(F.cast || ''); delete F.vs; delete F.focus; delete F.tab; delete F.cast; if (!D.teams[F.team] || !played[F.team]) F.team = US // an old or edited link
let layer = focus ? 'focus' : 'deaths'
const openTab = tabs($('#evidence'))
const teamName = t => D.teams[t] || 'Unknown', by = (a, f) => [...a].sort((x, y) => f(x) < f(y) ? -1 : 1)
function fields() {
  const mine = D.rounds.filter(r => r.att === F.team || r.def === F.team)
  const some = f => [...new Set(mine.flatMap(f))].filter(Boolean)
  return [
    ['team', 'Team', by(Object.keys(D.teams).filter(t => played[t] >= (DEMO ? 1 : 150) || t === US || t === F.team), teamName).map(t => [t, teamName(t)]), null], ['map', 'Map', some(r => [r.map]).sort().map(m => [m, nice(m)]), 'All maps'],
    ['side', 'Side', [['att', 'Attack'], ['def', 'Defence']], 'Both sides'], ['foe', 'Opponent', by(some(r => [r.att === F.team ? r.def : r.att]), teamName).map(t => [t, teamName(t)]), 'All opponents'],
    ['player', 'Player', by(some(r => Object.keys(r.agents).filter(p => teamOf(D, r, p) === F.team)), p => D.players[p][0].toLowerCase()).map(p => [p, D.players[p][0]]), 'All players'],
    ['agent', 'Agent', some(r => Object.entries(r.agents).filter(([p]) => teamOf(D, r, p) === F.team).map(x => x[1])).sort().map(a => [a, nice(a)]), 'Any agent'],
    ['weapon', 'Weapon', some(r => r.kills.map(k => k[3])).sort().map(w => [w, nice(w)]), 'Any weapon'], ['patch', 'Patch', some(r => [r.patch]).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map(p => [p, p]), 'All patches']]
}
function drawFilters() {
  const made = fields().map(([k, label, opts, all]) => { const l = el('label', '', label), s = el('select'); s.name = k
    if (all) s.append(new Option(all, '')); for (const [v, t] of opts) s.append(new Option(t, v)); if (F[k] && !opts.some(o => o[0] === F[k])) F[k] = ''
    s.value = F[k]; s.onchange = () => { F[k] = s.value; if (k === 'team') F.player = F.foe = F.agent = ''; draw() }; l.append(s); return l })
  const more = el('details'), box = el('div'), set = made.slice(3).filter(l => l.lastChild.value).length; more.append(el('summary', '', set ? `More filters (${set})` : 'More filters'), box); box.append(...made.slice(3)); more.open = $('#filters details')?.open ?? set > 0
  keepFocus($('#filters'), () => $('#filters').replaceChildren(...made.slice(0, 3), more))
  const af = $('#active-filters')
  if (af) {
    const CHIP_KEYS = ['map', 'side', 'foe', 'player', 'agent', 'weapon', 'patch']
    const labels = { map: 'Map', side: 'Side', foe: 'vs', player: 'Player', agent: 'Agent', weapon: 'Weapon', patch: 'Patch' }
    const fmt = (k, v) => k === 'foe' ? teamName(v) : k === 'player' ? (D.players[v]?.[0] ?? v) : k === 'side' ? (v === 'att' ? 'Attack' : 'Defence') : nice(v)
    const active = CHIP_KEYS.filter(k => F[k])
    af.hidden = !active.length
    if (active.length) {
      const chips = active.map(k => {
        const b = el('button', 'af-chip')
        b.type = 'button'
        b.append(el('span', 'af-k', labels[k]), el('b', '', fmt(k, F[k])), el('em', 'af-x', '×'))
        b.title = `Remove ${labels[k]} filter`
        b.onclick = () => { F[k] = ''; draw() }
        return b
      })
      const reset = el('button', 'af-reset', 'Reset all')
      reset.type = 'button'
      reset.onclick = () => { for (const k of CHIP_KEYS) F[k] = ''; draw() }
      af.replaceChildren(...chips, reset)
    }
  }
}


// ---------- KPI overview strip ----------
function drawKpi(G, found) {
  const box = $('#kpi')
  if (!G.rounds.length) { box.hidden = true; return }
  box.hidden = false
  const total = G.rounds.length, won = G.rounds.filter(x => x.won).length, wr = won / total
  const matches = new Set(G.rounds.map(x => x.r.sid)).size
  const att = G.rounds.filter(x => x.s === 'att'), def = G.rounds.filter(x => x.s === 'def')
  const aw = att.length ? att.filter(x => x.won).length / att.length : null
  const dw = def.length ? def.filter(x => x.won).length / def.length : null
  const solidN = found.list.filter(x => x.solid).length, leadsN = found.list.length - solidN
  const mapMap = new Map()
  for (const x of G.rounds) { const m = mapMap.get(x.r.map) ?? [x.r.map, 0, 0]; m[1] += x.won ? 1 : 0; m[2]++; mapMap.set(x.r.map, m) }
  const mapsAll = [...mapMap.values()].map(([m, w, n]) => [m, w, n, w / n]).sort((a, b) => b[3] - a[3] || b[2] - a[2])
  const mapsQual = mapsAll.filter(x => x[2] >= 10), pool = mapsQual.length >= 2 ? mapsQual : mapsAll
  const best = pool[0], worst = pool.length > 1 ? pool.at(-1) : null

  const bar = (val, cls = '') => { const d = el('div', 'kpi-bar'); d.setAttribute('aria-hidden', 'true'); const i = el('i', cls); i.style.width = Math.max(2, Math.min(100, Math.round(val * 100))) + '%'; d.append(i); return d }
  const tile = (label, valNode, visual, sub) => { const t = el('div', 'kpi-tile'); t.append(el('span', 'kpi-label', label), valNode, visual, el('span', 'kpi-sub', sub)); return t }

  const t1 = tile('Overall Win Rate', el('b', 'kpi-val', pct(wr)), bar(wr, wr >= .5 ? 'us' : 'lo'), `${total.toLocaleString('en')} rds · ${matches} match${matches === 1 ? '' : 'es'}`)
  const splitVal = el('b', 'kpi-val')
  if (aw != null && dw != null) splitVal.append(el('span', 'att', pct(aw)), el('small', '', ' / '), el('span', 'def', pct(dw)))
  else splitVal.textContent = aw != null ? `${pct(aw)} ATK` : `${pct(dw)} DEF`
  const splitVis = el('div', 'kpi-split'); splitVis.setAttribute('aria-hidden', 'true')
  const sb = (v, c) => { const s = el('span', 'kpi-bar'), i = el('i', c); i.style.width = (v == null ? 0 : Math.max(2, Math.round(v * 100))) + '%'; s.append(i); return s }
  splitVis.append(sb(aw, 'att'), sb(dw, 'def'))
  const t2 = tile('Attack / Defence', splitVal, splitVis, `${att.length} ATK · ${def.length} DEF rds`)
  const t3 = tile('Solid Patterns', el('b', 'kpi-val', `${solidN} solid`), bar(solidN / Math.max(1, found.list.length || 4), 'accent'), `${leadsN} lead${leadsN === 1 ? '' : 's'} · ${found.tried} tested`)
  const t4 = tile(worst ? 'Best / Worst Map' : 'Active Map', el('b', 'kpi-val', `${nice(best[0])} ${pct(best[3])}`), bar(best[3], best[3] >= .5 ? 'us' : 'lo'), worst ? `Low: ${nice(worst[0])} ${pct(worst[3])} (${worst[2]} rds)` : `${best[2]} rds played`)
  box.replaceChildren(t1, t2, t3, t4)
}

// ---------- findings ----------
function meter(aLabel, aVal, bLabel, bVal, pos) {
  const m = el('div', 'f-meter'); m.setAttribute('aria-hidden', 'true')
  const row = (lbl, val, cls) => {
    const r = el('div', 'f-meter-row' + (cls === 'ref' ? ' ref' : ''))
    const tr = el('span', 'f-meter-track'), fill = el('i', 'f-meter-fill ' + cls)
    fill.style.width = Math.max(2, Math.min(100, Math.round(val * 100))) + '%'
    tr.append(fill); r.append(el('span', 'f-meter-lbl', lbl), tr, el('b', 'f-meter-num', pct(val))); return r
  }
  m.append(row(aLabel, aVal, pos ? 'pos' : 'neg'), row(bLabel, bVal, 'ref')); return m
}
function card(x) {
  const b = el('button', 'f'), big = el('div', 'big', x.kind === 'result' ? signed(x.m, 0) : pct(x.rate)); b.type = 'button'; b.dataset.key = x.key
  big.append(el('small', '', x.kind === 'result' ? 'rds/100 vs odds' : `vs ${pct(x.peers)} peers`))
  const body = el('div', 'f-body'), h = el('h3', '', `${name(x.what)}, ${side(x.s)}`), cue = el('p', 'f-cue'), ev = el('p', 'ev')
  const visRow = el('div', 'f-vis-row')
  const vis = x.kind === 'result' ? meter('Won', x.won, 'Odds', x.odds, x.m >= 0) : meter('Team', x.rate, 'Peers', x.peers, x.m >= 0)
  visRow.append(vis, ciMiniSvg(x.m, x.half, x.kind === 'habit' ? .35 : .25))
  let badge = '', cls = 'edge', txt = ''
  if (x.kind === 'result') {
    const pos = x.m >= 0
    badge = F.team === US ? (pos ? 'EDGE' : 'LEAK') : (pos ? 'STRONG' : 'DRILL')
    cls = pos ? 'edge' : 'leak'
    txt = F.team === US ? (CHECK[x.what] ?? ['Review opening plan.', 'Veto strength.'])[x.m > 0 ? 1 : 0] : drill(x.what, x.m) ?? ''
  } else {
    const e = x.price
    if (e?.confirmed) {
      const good = (x.m > 0) === (e.all.effect > 0)
      badge = good ? 'EDGE' : 'LEAK'; cls = good ? 'edge' : 'leak'
      txt = `League ${e.all.effect < 0 ? '−' : '+'}${Math.abs(e.all.effect * 100).toFixed(1)}/100 (${e.seen.toLocaleString('en')} rds)`
    } else if (F.team === US) {
      badge = x.m > 0 ? 'TELL' : 'INFO'; cls = x.m > 0 ? 'warn' : 'muted'
      txt = x.m > 0 ? 'Readable tendency — vary timing.' : 'No proven league cost.'
    } else {
      badge = 'DRILL'; cls = 'leak'; txt = drill(x.what, x.m) ?? ''
    }
  }
  cue.append(el('b', 'cue-badge ' + cls, badge), ' ', txt)
  ev.append(el('span', x.solid ? 'tag solid' : 'tag', x.solid ? 'Solid' : 'Lead'), ` ${x.n} rds · ${x.c}m · CI ${signed(x.m - x.half, 0)}..${signed(x.m + x.half, 0)}${x.kind === 'habit' ? ' pts' : ''}`)
  body.append(h, visRow, cue, ev); b.append(big, body); b.onclick = () => pick(x.key); return b
}

// ---------- map ----------
const LAYERS = { deaths: ['Deaths', 'lo'], kills: ['Kills', 'us'], first: ['First deaths', 'lo'], focus: ['Selected', 'us'], plants: ['Plants', 'us'] }
let dots = [], shown = ''
function drawMap(G, sel) {
  const maps = [...new Set(G.rounds.map(x => x.r.map))].filter(m => D.maps[m]), count = m => G.rounds.filter(x => x.r.map === m).length
  shown = F.map || maps.sort((a, b) => count(b) - count(a))[0]
  const M = D.maps[shown], ours = (r, p) => teamOf(D, r, p) === F.team
  $('#hp').textContent = shown ? `${nice(shown)}${F.map ? '' : ', the most played map here'}` : 'No map for these filters'
  keepFocus($('#layers'), () => $('#layers').replaceChildren(...Object.entries(LAYERS).filter(([k]) => k !== 'focus' || sel).map(([k, [t]]) => { const b = el('button', '', k === 'focus' ? name(sel.what) : t); b.type = 'button'; b.setAttribute('aria-pressed', layer === k); b.onclick = () => { layer = k; drawMap(G, sel) }; return b })))
  if (!M) { $('#map').hidden = true; return } $('#map').hidden = false
  dots = []
  const add = (x, y, r, s, t, text) => dots.push({ u: .5 + (y / 1 - M.cy) / M.size[0], v: .5 - (x / 1 - M.cx) / M.size[1], r, s, t, text })
  const mineKills = G.kills.filter(x => x.r.map === shown && (!F.weapon || x.k[3] === F.weapon)), nm = p => D.players[p][0]
  if (layer === 'kills') for (const { r, s, k } of mineKills) { if (ours(r, k[1]) && (!F.player || k[1] === F.player) && (k[4] || k[5])) add(k[4], k[5], r, s, k[0], `${nm(k[1])} kills ${nm(k[2])}, ${nice(k[3])}`) }
  if (layer === 'deaths') for (const { r, s, k } of mineKills) if (ours(r, k[2]) && (!F.player || k[2] === F.player)) add(k[6], k[7], r, s, k[0], `${nm(k[2])} dies to ${nm(k[1])}, ${nice(k[3])}`)
  if (layer === 'first') for (const { r, s } of G.rounds) { if (r.map !== shown) continue; const k = r.kills.find(k => ours(r, k[2])); if (k && (!F.player || k[2] === F.player) && (!F.weapon || k[3] === F.weapon)) add(k[6], k[7], r, s, k[0], `${nm(k[2])} is lost first`) }
  if (layer === 'plants') for (const { r, s } of G.rounds) { if (r.map !== shown) continue; const x = r.rows.find(x => x[1] === 'after_plant'); if (x?.[5]) add(x[5][0], x[5][1], r, s, x[4], s === 'att' ? 'Plants' : 'Enemy plants') }
  if (layer === 'focus' && sel) for (const x of sel.v) if (x.r.map === shown && x.at) add(x.at[0], x.at[1], x.r, x.s, x.t, name(sel.what))
  const img = $('#map img'); img.src = `/data/${shown}.plan.png`; img.alt = `Plan of ${nice(shown)}`; img.style.aspectRatio = `${M.size[0]}/${M.size[1]}`
  const cv = $('#map canvas'), paint = () => { const w = cv.clientWidth, h = cv.clientHeight, k = devicePixelRatio; if (!w) return; cv.width = w * k; cv.height = h * k; const g = cv.getContext('2d'); g.scale(k, k)
    const hex = getComputedStyle(document.documentElement).getPropertyValue(LAYERS[layer][1] === 'lo' ? '--lo' : '--us').trim(), R = w * .034
    // how crowded: a soft sum, scaled by the busiest spot
    if (dots.length > 12) { const n = 120, m = Math.round(n * h / w), a = new Float32Array(n * m), q = R / w * n
      for (const d of dots) { const cx = d.u * n, cy = d.v * m; for (let i = Math.max(0, cy - 3 * q | 0); i < Math.min(m, cy + 3 * q); i++) for (let j = Math.max(0, cx - 3 * q | 0); j < Math.min(n, cx + 3 * q); j++) a[i * n + j] += Math.exp(-((i - cy) ** 2 + (j - cx) ** 2) / (2 * (q * .8) ** 2)) }
      const top = Math.max(...a), o = new OffscreenCanvas(n, m), og = o.getContext('2d'), im = og.createImageData(n, m), c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
      for (let i = 0; i < a.length; i++) { im.data[i * 4] = c[0]; im.data[i * 4 + 1] = c[1]; im.data[i * 4 + 2] = c[2]; im.data[i * 4 + 3] = 205 * Math.max(0, a[i] / top - .06) } og.putImageData(im, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(o, 0, 0, w, h) }
    for (const d of dots) { g.beginPath(); g.arc(d.u * w, d.v * h, dots.length > 250 ? 1.8 : 4, 0, 7); g.fillStyle = hex; g.globalAlpha = dots.length > 250 ? .75 : 1; g.fill(); if (dots.length <= 250) { g.strokeStyle = '#182123'; g.lineWidth = 1.5; g.stroke() } } g.globalAlpha = 1
    g.font = '700 14px "Overpass Variable"'; g.textAlign = 'center'; M.sites.forEach(([x, y], i) => { const u = (.5 + (y - M.cy) / M.size[0]) * w, v = (.5 - (x - M.cx) / M.size[1]) * h; g.strokeStyle = '#f1ead9'; g.lineWidth = 1.5; g.strokeRect(u - 11, v - 11, 22, 22); g.fillStyle = '#182123cc'; g.fillRect(u - 11, v - 11, 22, 22); g.fillStyle = '#f1ead9'; g.fillText(i + 1, u, v + 4.5) }) }
  paint.map = 1; repaint = paint; img.complete ? paint() : img.onload = paint
  reach(cv)
  drawMapHistogram($('#map-hist'), dots, LAYERS[layer][1])
  $('#focus').textContent = `${dots.length.toLocaleString('en')} spots (${new Set(dots.map(d => d.r.id)).size} rds)${dots.some(d => have.has(d.r.id)) ? matchMedia('(pointer:coarse)').matches ? ' · Tap any point to open in 3D' : ' · Click any point to open in 3D' : ''}${layer === 'plants' && siteShare(G, M) ? ' · ' + siteShare(G, M) : ''}`
}
// Reaching a point by mouse, touch or keyboard. Points on the same spot are one stop, rounds with a replay first.
function reach(cv) {
  const tip = $('#tip'), ring = $('#ring'), live = $('#said'), at = new Map(); let cur = null, n = 0, touch = false
  for (const d of dots) { const k = Math.round(d.u * 250) + ',' + Math.round(d.v * 250), s = at.get(k); s ? s.list.push(d) : at.set(k, { u: d.u, v: d.v, list: [d] }) }
  const stops = [...at.values()]; for (const s of stops) s.list.sort((a, b) => have.has(b.r.id) - have.has(a.r.id))
  const hide = () => { tip.hidden = ring.hidden = true; cur = null }, open = d => { if (d && have.has(d.r.id)) location.href = link(d.r, d.t) }
  const near = (e, reach) => { const b = cv.getBoundingClientRect(); let m = null, q = reach ** 2; for (const s of stops) { const z = (s.u * b.width - e.clientX + b.left) ** 2 + (s.v * b.height - e.clientY + b.top) ** 2; if (z < q) { q = z; m = s } } return m }
  const show = (s, i, how) => { if (s === cur && i === n && !tip.hidden) return; cur = s; n = i; const d = s.list[i], w = cv.clientWidth, h = cv.clientHeight, ok = have.has(d.r.id), where = `${vs(d.r, d.s)}, round ${d.r.n}, ${Math.floor(d.t)} s`, more = s.list.length > 1 ? `${i + 1} of ${s.list.length} at this spot${how === 'key' ? ', Page Down for the next' : ''}` : ''
    tip.replaceChildren(el('b', '', d.text), el('span', '', where)); if (more) tip.append(el('span', '', more))
    if (how === 'touch' && ok) { const a = el('a', 'btn', 'Open round in 3D'); a.href = link(d.r, d.t); tip.append(a) } else tip.append(el('span', 'do', ok ? how === 'key' ? 'Enter opens it in 3D' : 'Click to open it in 3D' : 'No 3D replay yet'))
    tip.classList.toggle('held', how === 'touch'); tip.hidden = ring.hidden = false; ring.style.left = s.u * 100 + '%'; ring.style.top = s.v * 100 + '%'
    const x = s.u * w, y = s.v * h, tw = tip.offsetWidth, th = tip.offsetHeight; tip.style.left = Math.max(4, Math.min(x + 16, w - tw - 4)) + 'px'; tip.style.top = (y - th - 14 >= 0 ? y - th - 14 : y + 16) + 'px'
    if (how === 'key') live.textContent = `${d.text}. ${where}. ${more ? more + '. ' : ''}${ok ? 'Enter opens it in 3D.' : 'No 3D replay yet.'}` }
  hide(); live.textContent = ''; cv.tabIndex = stops.length ? 0 : -1
  cv.setAttribute('aria-label', `${LAYERS[layer][0]} on ${nice(shown)}, ${stops.length} spots. Arrow keys move to the next spot, with Shift further. Page Up and Page Down go through rounds at one spot. Enter opens the round in 3D.`)
  cv.onpointerdown = e => { touch = e.pointerType !== 'mouse' }
  cv.onpointermove = e => { if (e.pointerType !== 'mouse') return; const s = near(e, 18); cv.style.cursor = s && have.has(s.list[0].r.id) ? 'pointer' : 'default'; s ? show(s, s === cur ? n : 0, 'mouse') : hide() }
  cv.onpointerleave = e => { if (e.pointerType === 'mouse') hide() }
  cv.onclick = e => { const s = near(e, touch ? 28 : 18); if (!touch) return open(s?.list[s === cur ? n : 0]); s ? show(s, 0, 'touch') : hide() } // a finger has no hover, so the tap shows and the button opens
  cv.onfocus = () => { if (cv.matches(':focus-visible') && stops.length) show(stops.reduce((a, b) => b.list.length > a.list.length ? b : a), 0, 'key') }
  cv.onblur = () => { if (!touch) hide() }
  cv.onkeydown = e => { if (e.ctrlKey || e.metaKey || e.altKey || !stops.length) return; touch = false; const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (e.key === 'Enter') { e.preventDefault(); return open(cur?.list[n]) } if (e.key === 'Escape') return hide()
    const turn = { PageDown: 1, PageUp: -1 }[e.key]; if (!way && !turn) return; e.preventDefault()
    if (!cur) return show(stops[0], 0, 'key'); if (turn) return show(cur, (n + turn + cur.list.length) % cur.list.length, 'key')
    const ratio = cv.clientHeight / cv.clientWidth, far = e.shiftKey ? .12 : 0; let best = null, q = Infinity
    for (const s of stops) { const x = s.u - cur.u, y = (s.v - cur.v) * ratio, on = x * way[0] + y * way[1], off = Math.abs(x * way[1] + y * way[0]); if (on <= Math.max(far, .001) || off > on * 2) continue; if (on + off * 2 < q) { q = on + off * 2; best = s } }
    if (best) show(best, 0, 'key') }
}
// Where a team plants, and whether an early group gives it away.
function siteShare(G, M) {
  const go = G.rounds.filter(x => x.r.map === shown && x.s === 'att').map(x => ({ x, at: x.r.rows.find(q => q[1] === 'after_plant')?.[5], tight: x.r.rows.find(q => q[0] === 'att' && q[1] === 'grouped_25')?.[2] })).filter(o => o.at)
  const share = v => M.sites.map((s, i) => [i, v.filter(o => M.sites.map(([a, b]) => Math.hypot(o.at[0] - a, o.at[1] - b)).reduce((m, d, j, all) => d < all[m] ? j : m, 0) === i).length]).map(([i, n]) => `area ${i + 1} ${pct(n / v.length)}`).join(', ')
  const tight = go.filter(o => o.tight)
  return go.length ? `${teamName(F.team)} plant ${go.length} times: ${share(go)}.${tight.length >= 10 ? ` After grouping early (${tight.length}): ${share(tight)}.` : ''}` : ''
}
let repaint = () => {}
new ResizeObserver(() => repaint()).observe($('#map'))
const vs = (r, s) => `${day(r.date, true)}, ${teamName(s === 'att' ? r.def : r.att)}`
const link = (r, t, more = '') => `/?round=${r.id}&t=${more.includes('scout=open') ? '0&mode=map' : Math.max(0, t - 4).toFixed(1)}${more}&back=${encodeURIComponent(location.hash.slice(1))}`

// ---------- rounds that show it ----------
// The odds on a card are those when the situation began, so they can differ from the lowest chance on the match page.
const start = 'before the round', WHEN = { pistol: start, eco: start, versus_eco: start, full_buy: start, up_first: 'after the first kill', down_first: 'after the first kill', after_plant: 'when the spike was planted', retake: 'when the spike was planted', clutch: 'with one player left' }
// Where five attackers stand at 20 s. The groups come from every pro round on the map, the pictures are real rounds.
function drawOpenings(G) {
  const M = D.maps[shown], box = $('#opens'); if (!M?.openings?.length || F.side === 'def') { $('#ho').textContent = 'Attack openings'; box.replaceChildren(el('p', 'empty', F.side === 'def' ? 'Openings describe the attack. Choose both sides or attack to see them.' : 'No openings learned for this map.')); G.opens = []; return }
  const mine = G.rounds.filter(x => x.s === 'att' && x.r.map === shown && x.r.seen.open !== undefined), all = D.rounds.filter(r => r.map === shown && r.att !== F.team && r.seen.open !== undefined)
  $('#ho').textContent = `Attack openings on ${nice(shown)}`
  G.opens = M.openings.map((shape, i) => { const v = mine.filter(x => x.r.seen.open === i); return { key: `open:${i}|att`, what: `open:${i}`, s: 'att', shape, i, habit: true, v: v.map(x => ({ ...x, p: x.r.p0, t: 20, at: null, scout: '&scout=open' })), n: v.length, share: v.length / (mine.length || 1), peers: all.filter(r => r.seen.open === i).length / (all.length || 1) } })
  keepFocus(box, () => box.replaceChildren(...G.opens.filter(o => o.n || o.peers > .05).sort((a, b) => b.n - a.n).map(o => {
    const b = el('button', 'f open'), pic = el('span', 'pic'), im = el('img'), sv = svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' }); b.type = 'button'; b.dataset.key = o.key; b.setAttribute('aria-pressed', focus === o.key); im.src = `/data/${shown}.plan.png`; im.alt = ''; pic.style.aspectRatio = `${M.size[0]}/${M.size[1]}`; pic.append(im)
    for (const [x, y] of o.shape) { const d = el('i'); d.style.left = (.5 + (y - M.cy) / M.size[0]) * 100 + '%'; d.style.top = (.5 - (x - M.cx) / M.size[1]) * 100 + '%'; pic.append(d) }
    M.sites.forEach(([x, y], i) => { const d = el('u', '', i + 1); d.style.left = (.5 + (y - M.cy) / M.size[0]) * 100 + '%'; d.style.top = (.5 - (x - M.cx) / M.size[1]) * 100 + '%'; pic.append(d) })
    const went = M.sites.map((_, i) => o.v.filter(x => x.r.seen.site === i).length), won = o.v.filter(x => x.won).length, noPlant = o.n - went.reduce((a, b) => a + b, 0)
    const h = el('h3', '', pct(o.share)); h.append(el('small', '', ` vs ${pct(o.peers)} peers`))
    b.append(pic, h)
    if (o.n) {
      const meta = el('div', 'open-meta')
      meta.append(el('span', 'om-n', `${o.n} rds`), el('b', 'om-w ' + (won / o.n >= .5 ? 'pos' : 'neg'), `${pct(won / o.n)} W`))
      const split = el('div', 'open-split'); split.setAttribute('aria-label', 'Site plant split')
      const cols = ['#2fd3e6', '#ff4655', '#ffd35a', '#7a8c9e']
      went.forEach((cnt, i) => { if (cnt) { const seg = el('i'); seg.style.flex = String(cnt); seg.style.background = cols[i % 3]; seg.title = `Area ${i + 1}: ${cnt}`; split.append(seg) } })
      if (noPlant) { const seg = el('i'); seg.style.flex = String(noPlant); seg.style.background = '#516070'; seg.title = `No plant: ${noPlant}`; split.append(seg) }
      const leg = el('p', 'open-leg', `${went.map((cnt, i) => `A${i + 1} ${cnt}`).join(' · ')} · None ${noPlant}`)
      b.append(meta, split, leg)
    } else {
      b.append(el('p', 'open-leg', 'Unused here.'))
    }
    b.disabled = !o.n; b.onclick = () => pick(o.key); return b })))
}
function drawRounds(G, sel) {
  let v, title
  if (sel) { const bad = sel.kind !== 'habit' && sel.m < 0; v = [...sel.v]; title = sel.yesOnly || sel.habit ? 'Rounds where it happened' : bad ? 'Rounds that got away' : 'Rounds won from the worst odds'
    if (!sel.habit) v = v.filter(x => x.won !== bad).sort((a, b) => bad ? b.p - a.p : a.p - b.p); else v.sort((a, b) => b.p - a.p || a.won - b.won).sort((a, b) => a.won - b.won) }
  else { title = 'Closest escapes'; v = G.results.filter(x => ['down_first', 'retake', 'clutch', 'after_plant'].includes(x.what)).flatMap(x => x.v.map(o => ({ ...o, what: x.what }))).filter(x => x.won && x.p < .25).sort((a, b) => a.p - b.p) }
  const seen = new Set(); v = v.filter(x => !seen.has(x.r.id) && seen.add(x.r.id)); v = [...v.filter(x => have.has(x.r.id)), ...v.filter(x => !have.has(x.r.id))]; const total = v.length // rounds you can open come first
  $('#hr').textContent = total ? `${title}: ${Math.min(8, total)} of ${total}` : 'No such rounds in these filters'
  $('#rounds').replaceChildren(...v.slice(0, 8).map(x => roundCard(x, `${pct(x.p)} ${WHEN[x.what ?? sel?.what] ?? 'at that moment'}`)))
}
function roundCard(x, text) { const open = have.has(x.r.id), a = el(open ? 'a' : 'div', 'r', `${nice(x.r.map)}, round ${x.r.n}`); if (open) a.href = link(x.r, x.t, x.scout); a.style.setProperty('--c', x.won ? 'var(--us)' : 'var(--lo)')
  a.append(el('span', '', vs(x.r, x.s)), el('span', '', `${x.won ? 'Won' : 'Lost'}${', '}${text}${open ? '' : ', no 3D yet'}`)); return a }

// ---------- tables ----------
function interval(m, half, max, plain, low = m - half, high = m + half) { // value and its range around zero
  const s = svg('svg', { role: 'img', 'aria-label': `${signed(m)} with range ${signed(low)} to ${signed(high)}` }), x = v => 50 + Math.max(-49, Math.min(49, v / max * 50)) + '%', c = low <= 0 && high >= 0 ? 'var(--dim)' : plain ? 'var(--ink)' : m > 0 ? 'var(--us)' : 'var(--lo)'
  s.append(svg('line', { x1: '50%', x2: '50%', y1: 0, y2: 30, stroke: '#ffffff40' }), svg('line', { x1: x(low), x2: x(high), y1: 15, y2: 15, stroke: c, 'stroke-width': 2 }), svg('circle', { cx: x(m), cy: 15, r: 5, fill: c, stroke: 'var(--bg)', 'stroke-width': 2 })); return s
}
function table(head, rows, kind) {
  const t = el('table', kind), h = el('tr'); head.forEach(([x, c]) => { const th = el('th', c || '', x); th.scope = 'col'; h.append(th) }); const th = el('thead'), b = el('tbody'); th.append(h); t.append(th, b)
  for (const { cells, key, id, go = key && (() => pick(key)), on, mute } of rows) { const tr = el('tr', [go && 'go', on && 'on', mute && 'mute'].filter(Boolean).join(' ')); if (go) tr.onclick = go; if (key) tr.dataset.key = key
    cells.forEach((c, i) => { const td = el('td', [head[i][1], c instanceof SVGElement ? 'ci' : ''].filter(Boolean).join(' ')); if (head[i][0]) td.dataset.label = head[i][0]; if (!i && go) { const n = el('button', 'name'); n.type = 'button'; n.append(c); if (id) { n.dataset.id = id; n.setAttribute('aria-pressed', !!on) } td.append(n) } else td.append(c); tr.append(td) }); b.append(tr) }
  return t
}
function drawTables(G) {
  const order = Object.keys(NAME), rank = x => order.indexOf(x.what) + 1 || 99, sort = (a, b) => rank(a) - rank(b) || (a.what < b.what ? -1 : a.what > b.what ? 1 : 0) || (a.s < b.s ? -1 : 1), label = x => F.side ? name(x.what) : `${name(x.what)}, ${side(x.s)}`
  const R = G.results.filter(x => x.n >= 10).sort(sort), flat = x => !x.solid && Math.abs(x.rate - x.peers) < .03 && (x.rate < .03 || x.rate > .97), H = G.habits.filter(x => x.n >= 10 && !flat(x)).sort(sort), same = G.habits.filter(x => x.n >= 10 && flat(x)).length
  $('#table').replaceChildren(table([['Situation'], ['Rounds'], ['Won'], ['Odds', 'hide'], ['Per 100', 'hide'], ['95% range', 'mid']], R.map(x => ({ key: x.key, cells: [label(x), x.n, pct(x.won), pct(x.odds), signed(x.m), interval(x.m, x.half, .25)] }))))
  $('#habit').replaceChildren(table([['Habit'], ['Rounds'], [teamName(F.team)], ['Other teams'], ['95% range', 'mid']], H.map(x => ({ key: x.key, cells: [label(x), x.n, pct(x.rate), pct(x.peers), interval(x.m, x.half, .35, true)] }))), ...same ? [el('p', 'sub', `${same} flat habit${same === 1 ? '' : 's'} hidden (0% or 100% across teams).`)] : [])
  // players: duels only, so this table is not the career rating
  const P = {}, get = p => P[p] ??= { rounds: 0, k: 0, d: 0, fk: 0, fd: 0, net: 0, op: 0, opd: 0, opr: new Set(), opw: 0, traded: 0 }
  for (const { r, won } of G.rounds) { for (const p in r.agents) if (teamOf(D, r, p) === F.team) get(p).rounds++
    r.kills.forEach((k, i) => { const [a, v] = [k[1], k[2]], mine = teamOf(D, r, a) === F.team; if (F.weapon && k[3] !== F.weapon) return
      if (mine) { const q = get(a); q.k++; q.net += k[8]; if (!i) q.fk++; if (k[3] === 'operator') { q.op++; if (!q.opr.has(r.id)) { q.opr.add(r.id); q.opw += won } } } else { const q = get(v); q.d++; q.net -= k[8]; q.traded += k[9]; if (!i) q.fd++; if (k[3] === 'operator') q.opd++ } }) }
  const L = Object.entries(P).filter(([p, q]) => q.rounds >= 10 && (!F.player || p === F.player)).sort((a, b) => b[1].net / b[1].rounds - a[1].net / a[1].rounds), per = (x, n) => (x / n * 100).toFixed(0)
  const maxNet = Math.max(.01, ...L.map(([, q]) => Math.abs(q.net / q.rounds)))
  const netCell = val => {
    const w = el('span', 'p-net')
    const bar = el('span', 'p-net-bar'); bar.setAttribute('aria-hidden', 'true')
    const fill = el('i', val >= 0 ? 'pos' : 'neg'), mag = Math.min(50, Math.abs(val) / maxNet * 50)
    fill.style.width = Math.max(2, mag) + '%'; fill.style.left = (val < 0 ? 50 - mag : 50) + '%'
    bar.append(fill)
    w.append(el('b', val >= 0 ? 'c-pos' : 'c-neg', signed(val)), bar)
    return w
  }
  const tradeCell = (traded, d) => {
    const rate = d ? traded / d : 0
    const w = el('span', 'p-pct')
    const bar = el('span', 'p-pct-bar'); bar.setAttribute('aria-hidden', 'true')
    const fill = el('i'); fill.style.width = Math.round(rate * 100) + '%'; bar.append(fill)
    w.append(el('span', '', pct(rate)), bar)
    return w
  }
  $('#psub').textContent = `Per 100 rds${F.weapon ? ` (${nice(F.weapon)})` : ''} · Net = win-chance rounds gained · Click a player for spotlight.`
  const activeSpot = F.player || (L.some(([p]) => p === spotPlayer) ? spotPlayer : L[0]?.[0] || '')
  $('#people').replaceChildren(table([['Player'], ['Rounds'], ['Net'], ['Kills'], ['Deaths'], ['FK'], ['FD'], ['Traded'], ['Op K'], ['Op W/Rds'], ['Died to Op']],
    L.map(([p, q]) => {
      const fkp = q.fk / q.rounds * 100, fdp = q.fd / q.rounds * 100
      const fkEl = el('span', fkp > fdp + 1 ? 'c-pos' : fkp < fdp - 1 ? 'c-neg' : '', per(q.fk, q.rounds))
      return { id: p, on: p === activeSpot, go: () => { spotPlayer = p; drawTables(G) }, cells: [D.players[p][0], q.rounds, netCell(q.net / q.rounds), per(q.k, q.rounds), per(q.d, q.rounds), fkEl, per(q.fd, q.rounds), tradeCell(q.traded, q.d), per(q.op, q.rounds), q.opr.size ? `${q.opw}/${q.opr.size}` : '–', per(q.opd, q.rounds)] }
    })))
  drawPlayerSpotlight($('#player-spot'), {
    D, G, F, playerId: activeSpot, operator: extra.operator,
    onFilterPlayer: p => { F.player = p; draw() },
    onOpenOp: p => { F.player = p; draw(); openTab('operator'); tab = 'operator'; save(); $('#evidence').scrollIntoView({ behavior: 'smooth', block: 'start' }) },
  })
}

// ---------- everything together ----------
let G, found
function pick(key) { focus = focus === key ? '' : key; layer = focus ? 'focus' : 'deaths'; select(); save(); if (innerWidth < 980 && focus) $('#place').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }) }
function select() {
  const r = G.results.find(x => x.key === focus), h = G.habits.find(x => x.key === focus) || G.opens?.find(x => x.key === focus), sel = r || (h && { ...h, habit: true }); if (!sel) { focus = ''; if (layer === 'focus') layer = 'deaths' }
  if (sel && layer === 'focus' && !sel.v.some(x => x.at)) layer = 'deaths'
  document.querySelectorAll('.f').forEach(b => b.setAttribute('aria-pressed', b.dataset.key === focus)); document.querySelectorAll('tr[data-key]').forEach(t => t.classList.toggle('on', t.dataset.key === focus))
  drawMap(G, sel); drawRounds(G, sel); drawOpenings(G)
}
// The address holds the whole view, so a shared link and the way back from 3D return to it.
function save() {
  history.replaceState(null, '', '#' + new URLSearchParams(Object.entries({ ...F, focus, tab, cast: chosen(), vs: versus }).filter(([, v]) => v)))
  for (const a of document.querySelectorAll('a[href^="/?round="]')) a.href = a.getAttribute('href').replace(/&back=.*/, '&back=' + encodeURIComponent(location.hash.slice(1)))
}
// Two season files of their own. Undefined while loading, null when they were never built.
const extra = { utility: undefined, operator: undefined }
const C = { D, F, have, table, interval, roundCard, teamName, shown: () => shown, goMap: m => { F.map = m; draw() }, save: () => save() }
const drawExtra = () => { drawUtility($('#casts'), extra.utility, C); drawOperator($('#ops'), extra.operator, C); drawVersus(); if (G && found) { drawPracticePlan($('#scrim'), { D, G, found, F, US, teamName, shown, have, link, utility: extra.utility, operator: extra.operator }); drawTables(G) } }
// Our team against the one on this page, or against the one chosen in the tab when the page is about us.
function drawVersus() {
  const box = $('#matchup'); if (box.hidden) return
  const rivals = Object.keys(D.teams).filter(t => t !== US && played[t] >= (DEMO ? 1 : 150)), met = t => D.rounds.filter(r => r.att === US && r.def === t || r.def === US && r.att === t).length
  const them = F.team !== US ? F.team : rivals.includes(F.foe) ? F.foe : rivals.includes(versus) ? versus : rivals.map(t => [t, met(t)]).sort((a, b) => b[1] - a[1])[0]?.[0]
  if (!them) return box.querySelector('.mu').replaceChildren(el('p', 'empty', 'No opponent has enough rounds yet.'))
  const l = el('label', '', `${teamName(US)} against`), s = el('select'); s.name = 'versus'; for (const t of by(rivals, teamName)) s.append(new Option(teamName(t), t)); s.value = them; l.append(s)
  s.onchange = () => { if (F.team === US) { versus = s.value; F.foe &&= versus } else F.team = s.value; draw() }
  keepFocus($('#versus'), () => $('#versus').replaceChildren(l)); drawMatchup(box.querySelector('.mu'), { D, us: US, them, operator: extra.operator, have, name: teamName, map: F.map, goMap: m => { F.map = m; draw() }, round: o => link(o.r, o.t) })
}
const loaded = Promise.all(Object.keys(extra).map(k => json(`/data/${k}.json`, null).then(x => { extra[k] = Array.isArray(x?.groups) ? x : null; drawExtra() })))
function draw() {
  drawFilters(); G = gather(D, F); found = findings(G)
  const w = G.rounds.filter(x => x.won).length, T = teamName(F.team), m = new Set(G.rounds.map(x => x.r.sid)).size
  $('#title').textContent = F.team === US ? `${T}: review` : `${T}: scouting`; $('#hf').textContent = F.team === US ? 'What stands out' : 'How to play against them'
  $('#ours').hidden = F.team === US; $('#ours').onclick = () => { if (setHome(F.team)) { save(); location.reload() } else $('#ours').textContent = 'This browser does not keep choices' }
  $('#scope').textContent = G.rounds.length ? `${G.rounds.length.toLocaleString('en')} rds · ${m} matches · ${pct(w / G.rounds.length)} won` : 'No rounds for these filters'
  $('#tested').textContent = `${found.tried} checks · click a card to map & open rounds.`
  drawKpi(G, found)
  drawVizDeck($('#viz-deck'), D, G, F)
  const show = all || found.list.findIndex(x => x.key === focus) > 2 ? found.list : found.list.slice(0, 3)
  $('#rest').hidden = found.list.length <= 3; $('#rest').textContent = show.length < found.list.length ? `Show ${found.list.length - 3} more` : 'Show top 3'; $('#rest').onclick = () => { all = show.length < found.list.length; if (!all && found.list.findIndex(x => x.key === focus) > 2) focus = ''; draw() }
  $('#list').replaceChildren(...found.list.length ? show.map(card) : [el('p', 'empty', `No clear edge in ${G.rounds.length} rounds. Try widening filters.`)])
  if (found.weak.length && show.length === found.list.length) $('#list').append(el('p', 'empty', `Below odds (unproven): ${found.weak.map(x => `${name(x.what).toLowerCase()} ${side(x.s)} (${signed(x.m, 0)}/100, ${x.n} rds)`).join(' · ')}`))
  drawTables(G); select(); $('#brief').hidden = false; $('#brief').href = '/brief.html#' + new URLSearchParams({ team: F.team, ...shown && { map: shown } }); drawExtra(); save()
}
draw(); if (tab && $(`#tab-${CSS.escape(tab)}`)) openTab(tab); else if (focus.startsWith('open:')) openTab('openings'); else if (focus && !found.list.some(x => x.key === focus)) openTab(G.habits.some(x => x.key === focus) ? 'habits' : 'situations')
drawVersus()
const bar = $('#evidence [role=tablist]'), kept = () => { tab = bar.querySelector('[aria-selected=true]').getAttribute('aria-controls'); drawVersus(); save() }; bar.addEventListener('click', kept); bar.addEventListener('keydown', kept)
loaded.then(() => { save(); keepPlace() }); addEventListener('hashchange', () => location.reload()) // a link pasted over this one
window.__coach = { D, F, get G() { return G }, get found() { return found }, draw, pick }
