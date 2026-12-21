// The coach page: filters, findings with their evidence, map, situations, habits, players.
// Every number is computed here from rows that name their round, so any claim can be opened in 3D.
import '@fontsource-variable/overpass'
import './coach.css'
import { tabs } from './tabs.js'

const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e }
const $ = s => document.querySelector(s), US = '79'
const D = await fetch('/data/coach.json').then(r => r.json()).catch(() => { $('#title').textContent = 'No match data yet'; $('#scope').textContent = 'Build it once with the steps in the README. The data licence does not allow it to be shipped with the code.'; document.querySelector('main').hidden = true; throw new Error('No coach data') })
const have = new Set(await fetch('/data/rounds/index.json').then(r => r.ok ? r.json() : []).catch(() => []))
const nice = s => s ? s[0].toUpperCase() + s.slice(1).replaceAll('-', ' ') : '', pct = x => Math.round(x * 100) + '%'
const signed = (x, d = 1) => (x < 0 ? '−' : '+') + Math.abs(x * 100).toFixed(d), side = s => s === 'att' ? 'attack' : 'defence'
D.rounds.forEach(r => { r.id = r.game.slice(0, 8) + '_' + r.n })

// ---------- words ----------
const NAME = {
  pistol: 'Pistol rounds', eco: 'On an eco', versus_eco: 'Against an eco', full_buy: 'Both teams on a full buy', up_first: 'After getting the first kill', down_first: 'After losing the first player',
  after_plant: 'After planting the spike', retake: 'After the enemy plants', clutch: 'Last player alive',
  first_death_alone: 'First player lost is far from everyone', dry_contact: 'First fight without any ability', dry_defence: 'First fight without any ability', grouped_25: 'Four or more together at 25 s', spread_25: 'Nobody grouped at 25 s',
  stack_25: 'Three or more defenders together at 25 s', late_start: 'No fight before 45 s', spread_when_up: 'Spread out when a player ahead', grouped_when_down: 'Tight together when a player behind',
  rush: 'On a plant area within 20 s', split_hit: 'Area hit from two sides', readable_20: 'Target readable at 20 s', empty_site_15: 'A plant area left empty at 15 s',
  few_at_plant: 'Two or fewer around the planter', leave_site: 'Off the site 8 s after the plant', retake_alone: 'First retake fight taken alone', dry_retake: 'First retake fight without any ability'
}
const name = w => NAME[w] ?? (w.startsWith('open:') ? 'Opening' : null) ?? (w.startsWith('map:') ? `${nice(w.slice(4))}, whole rounds` : w)
// What to look at on the tape. Never a promise that changing it wins rounds.
const CHECK = {
  pistol: ['Review pistol buys and the first 20 seconds.', 'Keep these pistol plans.'], eco: ['Check whether these ecos stack one site or split for picks.', 'Keep this eco setup.'],
  versus_eco: ['Check who takes close fights against pistols.', 'Keep the same distance against pistols.'], full_buy: ['Review the mid-round calls: money was equal here.', 'The default plan works when money is equal.'],
  up_first: ['Check what happens in the 10 seconds after the first kill.', 'The lead is closed out well.'], down_first: ['Check the fallback plan for four players.', 'The four-player plan works. Teach it as the default.'],
  after_plant: ['Review positions after the plant.', 'Keep these positions after the plant.'], retake: ['Review retake timing and who goes first.', 'Retakes are a strength. Worth giving up space for.'], clutch: ['Review the clutch choices: fight, save or spike.', 'Late rounds are in good hands.']
}

// ---------- filters ----------
const F = Object.assign({ team: US, map: '', side: '', foe: '', agent: '', weapon: '', player: '', patch: '' }, Object.fromEntries(new URLSearchParams(location.hash.slice(1))))
let focus = F.focus || '', all = false; delete F.focus
let layer = focus ? 'focus' : 'deaths'
const openTab = tabs($('#evidence'))
const teamName = t => D.teams[t] || 'Unknown', by = (a, f) => [...a].sort((x, y) => f(x) < f(y) ? -1 : 1)
function fields() {
  const mine = D.rounds.filter(r => r.att === F.team || r.def === F.team), count = {}
  for (const r of D.rounds) for (const t of [r.att, r.def]) count[t] = (count[t] || 0) + 1
  const some = f => [...new Set(mine.flatMap(f))].filter(Boolean)
  return [
    ['team', 'Team', by(Object.keys(D.teams).filter(t => count[t] >= 150), teamName).map(t => [t, teamName(t)]), null], ['map', 'Map', some(r => [r.map]).sort().map(m => [m, nice(m)]), 'All maps'],
    ['side', 'Side', [['att', 'Attack'], ['def', 'Defence']], 'Both sides'], ['foe', 'Opponent', by(some(r => [r.att === F.team ? r.def : r.att]), teamName).map(t => [t, teamName(t)]), 'All opponents'],
    ['player', 'Player', by(some(r => Object.keys(r.agents).filter(p => D.players[p][1] === F.team)), p => D.players[p][0].toLowerCase()).map(p => [p, D.players[p][0]]), 'All players'],
    ['agent', 'Agent', some(r => Object.entries(r.agents).filter(([p]) => D.players[p][1] === F.team).map(x => x[1])).sort().map(a => [a, nice(a)]), 'Any agent'],
    ['weapon', 'Weapon', some(r => r.kills.map(k => k[3])).sort().map(w => [w, nice(w)]), 'Any weapon'], ['patch', 'Patch', some(r => [r.patch]).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map(p => [p, p]), 'All patches']]
}
function drawFilters() {
  const made = fields().map(([k, label, opts, all]) => { const l = el('label', '', label), s = el('select'); s.name = k
    if (all) s.append(new Option(all, '')); for (const [v, t] of opts) s.append(new Option(t, v)); if (F[k] && !opts.some(o => o[0] === F[k])) F[k] = ''
    s.value = F[k]; s.onchange = () => { F[k] = s.value; if (k === 'team') F.player = F.foe = F.agent = ''; draw() }; l.append(s); return l })
  const more = el('details'), box = el('div'), set = made.slice(3).filter(l => l.lastChild.value).length; more.append(el('summary', '', set ? `More filters (${set})` : 'More filters'), box); box.append(...made.slice(3)); more.open = $('#filters details')?.open ?? set > 0
  $('#filters').replaceChildren(...made.slice(0, 3), more)
}

// ---------- numbers ----------
const crit = m => 1.96 + 2.4 / Math.max(.2, m - 2) // close to Student for few matches
function mean(v, cluster) { // whole matches stay together: rounds of one match are not independent
  const n = v.length; if (!n) return null
  const m = v.reduce((a, b) => a + b, 0) / n, g = new Map(); v.forEach((x, i) => g.set(cluster[i], (g.get(cluster[i]) || 0) + x - m))
  const c = g.size, se = c > 1 ? Math.sqrt([...g.values()].reduce((a, b) => a + b * b, 0) * c / (c - 1)) / n : Infinity, half = crit(c) * se
  return { m, half, n, c, p: se > 0 ? 2 * (1 - cdf(Math.abs(m / se) * 1.96 / crit(c))) : 1 }
}
const cdf = z => { const t = 1 / (1 + .2316419 * z), d = .3989423 * Math.exp(-z * z / 2); return 1 - d * t * (.3193815 + t * (-.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))) }
const inScope = (r, s, t) => (!F.map || r.map === F.map) && (!F.side || s === F.side) && (!F.patch || r.patch === F.patch)

function gather() {
  const mine = new Map(), peers = new Map(), rounds = [], kills = []
  for (const r of D.rounds) for (const s of ['att', 'def']) {
    if (!inScope(r, s)) continue
    const t = r[s], foe = s === 'att' ? r.def : r.att, own = t === F.team
    if (own && (F.foe && foe !== F.foe || F.agent && !Object.entries(r.agents).some(([p, a]) => a === F.agent && D.players[p][1] === t && (!F.player || p === F.player)) || F.player && !r.agents[F.player])) continue
    if (own) { const won = r.won === (s === 'att'); rounds.push({ r, s, won }); for (const k of r.kills) kills.push({ r, s, k }) }
    for (const x of r.rows) { if (x[0] !== s) continue
      const key = x[1] + '|' + s, M = own ? mine : peers; let a = M.get(key); if (!a) M.set(key, a = [])
      a.push({ r, s, yes: x[2], p: x[3], t: x[4], at: x[5], who: x[6], won: r.won === (s === 'att') }) }
  }
  // every map and side as a whole, from the odds before the round starts
  if (!F.map) for (const { r, s, won } of rounds) { const key = `map:${r.map}|${s}`; let a = mine.get(key); if (!a) mine.set(key, a = []); a.push({ r, s, yes: null, p: s === 'att' ? r.p0 : 1 - r.p0, t: 0, at: null, won }) }
  const results = [], habits = []
  for (const [key, v] of mine) { const [what, s] = key.split('|'), yes = v[0].yes !== null
    if (!yes) { const q = mean(v.map(x => x.won - x.p), v.map(x => x.r.sid)); results.push({ key, what, s, v, ...q, won: v.filter(x => x.won).length / v.length, odds: v.reduce((a, x) => a + x.p, 0) / v.length }) }
    else { const base = {}, all = peers.get(key) || []; for (const x of all) { const b = base[x.r.map] ??= [0, 0]; b[0] += x.yes; b[1]++ }
      const total = all.reduce((a, x) => a + x.yes, 0) / (all.length || 1), q = mean(v.map(x => x.yes - (base[x.r.map]?.[1] >= 20 ? base[x.r.map][0] / base[x.r.map][1] : total)), v.map(x => x.r.sid)), flagged = v.filter(x => x.yes), rate = flagged.length / v.length
      habits.push({ key, what, s, v: flagged, ...q, rate, peers: rate - q.m, price: D.price.find(p => p.what === what && p.side === s) }) } }
  return { rounds, kills, results, habits }
}

// ---------- findings ----------
function findings(G) {
  const tests = [...G.results.map(x => ({ ...x, kind: 'result' })), ...G.habits.map(x => ({ ...x, kind: 'habit' }))].filter(x => x.n >= 25 && x.c >= 6).sort((a, b) => a.p - b.p)
  let last = -1; tests.forEach((x, i) => { if (x.p <= .1 * (i + 1) / tests.length) last = i }) // at most about one in ten of these is luck
  tests.forEach((x, i) => { x.solid = i <= last })
  // a solid result first, then a habit with a proven price, then the rest; weak leads only to fill the list
  const score = x => (x.solid ? 4 : 0) + (x.kind === 'result' ? 1 : 0) + (x.kind === 'habit' && x.price?.confirmed ? 2 : 0) - x.p
  const keep = tests.filter(x => x.solid || x.p < .05), twin = { spread_25: 'grouped_25' } // two ways to say one thing: show one
  return { tried: tests.length, list: keep.filter(x => !keep.some(y => y.what === twin[x.what])).sort((a, b) => score(b) - score(a)).slice(0, 7), weak: tests.filter(x => x.kind === 'result' && x.m < 0 && !x.solid && x.p >= .05 && x.p < .35).sort((a, b) => a.m - b.m).slice(0, 2) }
}
function card(x) {
  const b = el('button', 'f'), big = el('div', 'big', x.kind === 'result' ? signed(x.m, 0) : pct(x.rate)), T = teamName(F.team); b.type = 'button'; b.dataset.key = x.key
  big.append(el('small', '', x.kind === 'result' ? 'rounds per 100 against the odds' : `of ${side(x.s)} rounds, peers ${pct(x.peers)}`))
  const h = el('h3', '', `${name(x.what)}, ${side(x.s)}`), p = el('p'), ev = el('p', 'ev')
  if (x.kind === 'result') p.textContent = `${T} win ${pct(x.won)} where the odds say ${pct(x.odds)}. ${F.team === US ? (CHECK[x.what] ?? ['Weigh this in the veto and review the opening plan.', 'Weigh this in the veto: a side to look for.'])[x.m > 0 ? 1 : 0] : x.m > 0 ? 'Avoid giving them this spot.' : 'A spot to steer them into.'}`
  else { const more = x.m > 0 ? 'more' : 'less', e = x.price
    p.textContent = `${T} do this ${more} often than other top teams. ` + (e?.confirmed ? `In ${e.seen.toLocaleString("en")} rounds across all leagues it ${e.all.effect < 0 ? 'costs' : 'adds'} ${Math.abs(e.all.effect * 100).toFixed(1)} rounds per 100 times it happens, so this is ${(x.m > 0) === (e.all.effect > 0) ? 'an advantage' : 'a leak'}.`
      : F.team === US ? (x.m > 0 ? 'No proven gain or cost across the league, but opponents can read it. Worth varying.' : 'No proven gain or cost across the league, so no reason to change it.') : x.m > 0 ? 'Expect it and prepare for it.' : 'Do not plan around it.') }
  ev.append(el('span', x.solid ? 'tag solid' : 'tag', x.solid ? 'Solid' : 'Lead, needs more rounds'), `${x.n} rounds, ${x.c} matches, range ${signed(x.m - x.half, 0)} to ${signed(x.m + x.half, 0)}${x.kind === 'habit' ? ' points' : ''}`)
  b.append(big, h, p, ev); b.onclick = () => pick(x.key); return b
}

// ---------- map ----------
const LAYERS = { deaths: ['Deaths', 'lo'], kills: ['Kills', 'us'], first: ['First deaths', 'lo'], focus: ['Selected', 'us'], plants: ['Plants', 'us'] }
let dots = [], shown = ''
function drawMap(G, sel) {
  const maps = [...new Set(G.rounds.map(x => x.r.map))].filter(m => D.maps[m]), count = m => G.rounds.filter(x => x.r.map === m).length
  shown = F.map || maps.sort((a, b) => count(b) - count(a))[0]
  const M = D.maps[shown], ours = p => D.players[p][1] === F.team
  $('#hp').textContent = shown ? `${nice(shown)}${F.map ? '' : ', the most played map here'}` : 'No map for these filters'
  $('#layers').replaceChildren(...Object.entries(LAYERS).filter(([k]) => k !== 'focus' || sel).map(([k, [t]]) => { const b = el('button', '', k === 'focus' ? name(sel.what) : t); b.type = 'button'; b.setAttribute('aria-pressed', layer === k); b.onclick = () => { layer = k; drawMap(G, sel) }; return b }))
  if (!M) { $('#map').hidden = true; return } $('#map').hidden = false
  dots = []
  const add = (x, y, r, s, t, text) => dots.push({ u: .5 + (y / 1 - M.cy) / M.size[0], v: .5 - (x / 1 - M.cx) / M.size[1], r, s, t, text })
  const mineKills = G.kills.filter(x => x.r.map === shown && (!F.weapon || x.k[3] === F.weapon)), nm = p => D.players[p][0]
  if (layer === 'kills') for (const { r, s, k } of mineKills) { if (ours(k[1]) && (!F.player || k[1] === F.player) && (k[4] || k[5])) add(k[4], k[5], r, s, k[0], `${nm(k[1])} kills ${nm(k[2])}, ${nice(k[3])}`) }
  if (layer === 'deaths') for (const { r, s, k } of mineKills) if (ours(k[2]) && (!F.player || k[2] === F.player)) add(k[6], k[7], r, s, k[0], `${nm(k[2])} dies to ${nm(k[1])}, ${nice(k[3])}`)
  if (layer === 'first') for (const { r, s } of G.rounds) { if (r.map !== shown) continue; const k = r.kills.find(k => ours(k[2])); if (k && (!F.player || k[2] === F.player) && (!F.weapon || k[3] === F.weapon)) add(k[6], k[7], r, s, k[0], `${nm(k[2])} is lost first`) }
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
  const tip = $('#tip'), near = e => { const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; let m = null, q = 18 ** 2; for (const d of dots) { const z = (d.u * b.width - x) ** 2 + (d.v * b.height - y) ** 2; if (z < q) { q = z; m = d } } return [m, x, y, b.width] }
  cv.onmousemove = e => { const [d, x, y, w] = near(e); tip.hidden = !d; cv.style.cursor = d && have.has(d.r.id) ? 'pointer' : 'default'; if (!d) return
    tip.replaceChildren(el('b', '', d.text), el('br'), `${vs(d.r, d.s)}, round ${d.r.n}, ${Math.floor(d.t)} s`); tip.style.left = Math.min(x + 14, w - tip.offsetWidth - 4) + 'px'; tip.style.top = Math.max(0, y - 52) + 'px' }
  cv.onmouseleave = () => { tip.hidden = true }; cv.onclick = e => { const [d] = near(e); if (d && have.has(d.r.id)) location.href = link(d.r, d.t) }
  $('#focus').textContent = `${dots.length} places from ${new Set(dots.map(d => d.r.id)).size} rounds${dots.length && [...dots].some(d => have.has(d.r.id)) ? '. Click one to open its round in 3D.' : '.'} Numbers mark plant areas.${layer === 'plants' ? ' ' + siteShare(G, M) : ''}`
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
const vs = (r, s) => `${r.date}, ${teamName(s === 'att' ? r.def : r.att)}`
const link = (r, t) => `/?round=${r.id}&t=${Math.max(0, t - 4).toFixed(1)}&back=${encodeURIComponent(location.hash.slice(1))}`

// ---------- rounds that show it ----------
// Where five attackers stand at 20 s. The groups come from every pro round on the map, the pictures are real rounds.
function drawOpenings(G) {
  const M = D.maps[shown], box = $('#opens'); if (!M?.openings?.length || F.side === 'def') { $('#ho').textContent = 'Attack openings'; box.replaceChildren(el('p', 'empty', F.side === 'def' ? 'Openings describe the attack. Choose both sides or attack to see them.' : 'No openings learned for this map.')); G.opens = []; return }
  const mine = G.rounds.filter(x => x.s === 'att' && x.r.map === shown && x.r.seen.open !== undefined), all = D.rounds.filter(r => r.map === shown && r.att !== F.team && r.seen.open !== undefined)
  $('#ho').textContent = `Attack openings on ${nice(shown)}`
  G.opens = M.openings.map((shape, i) => { const v = mine.filter(x => x.r.seen.open === i); return { key: `open:${i}|att`, what: `open:${i}`, s: 'att', shape, i, habit: true, v: v.map(x => ({ ...x, p: x.r.p0, t: 20, at: null })), n: v.length, share: v.length / (mine.length || 1), peers: all.filter(r => r.seen.open === i).length / (all.length || 1) } })
  box.replaceChildren(...G.opens.filter(o => o.n || o.peers > .05).sort((a, b) => b.n - a.n).map(o => {
    const b = el('button', 'f open'), pic = el('span', 'pic'), im = el('img'), sv = svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' }); b.type = 'button'; b.dataset.key = o.key; b.setAttribute('aria-pressed', focus === o.key); im.src = `/data/${shown}.plan.png`; im.alt = ''; pic.style.aspectRatio = `${M.size[0]}/${M.size[1]}`; pic.append(im)
    for (const [x, y] of o.shape) { const d = el('i'); d.style.left = (.5 + (y - M.cy) / M.size[0]) * 100 + '%'; d.style.top = (.5 - (x - M.cx) / M.size[1]) * 100 + '%'; pic.append(d) }
    M.sites.forEach(([x, y], i) => { const d = el('u', '', i + 1); d.style.left = (.5 + (y - M.cy) / M.size[0]) * 100 + '%'; d.style.top = (.5 - (x - M.cx) / M.size[1]) * 100 + '%'; pic.append(d) })
    const went = M.sites.map((_, i) => o.v.filter(x => x.r.seen.site === i).length), won = o.v.filter(x => x.won).length, p = el('p')
    p.textContent = o.n ? `${o.n} rounds, ${won} won. Then planted ${went.map((n, i) => `area ${i + 1}: ${n}`).join(', ')}, no plant: ${o.n - went.reduce((a, b) => a + b, 0)}.` : 'Not used here.'
    const h = el('h3', '', pct(o.share)); h.append(el('small', '', ` of attack rounds, peers ${pct(o.peers)}`)); b.append(pic, h, p); b.disabled = !o.n; b.onclick = () => pick(o.key); return b }))
}
function drawRounds(G, sel) {
  let v, title
  if (sel) { const bad = sel.kind !== 'habit' && sel.m < 0; v = [...sel.v]; title = sel.yesOnly || sel.habit ? 'Rounds where it happened' : bad ? 'Rounds that got away' : 'Rounds won from the worst odds'
    if (!sel.habit) v = v.filter(x => x.won !== bad).sort((a, b) => bad ? b.p - a.p : a.p - b.p); else v.sort((a, b) => b.p - a.p || a.won - b.won).sort((a, b) => a.won - b.won) }
  else { title = 'Closest escapes'; v = G.results.filter(x => ['down_first', 'retake', 'clutch', 'after_plant'].includes(x.what)).flatMap(x => x.v).filter(x => x.won).sort((a, b) => a.p - b.p) }
  const seen = new Set(); v = v.filter(x => !seen.has(x.r.id) && seen.add(x.r.id)); const total = v.length
  $('#hr').textContent = total ? `${title}: ${Math.min(8, total)} of ${total}` : 'No such rounds in these filters'
  $('#rounds').replaceChildren(...v.slice(0, 8).map(x => { const open = have.has(x.r.id), a = el(open ? 'a' : 'div', 'r', `${nice(x.r.map)}, round ${x.r.n}`); if (open) a.href = link(x.r, x.t); a.style.setProperty('--c', x.won ? 'var(--us)' : 'var(--lo)')
    a.append(el('span', '', vs(x.r, x.s)), el('span', '', `${x.won ? 'Won' : 'Lost'} from ${pct(x.p)}${open ? '' : ', no 3D yet'}`)); return a }))
}

// ---------- tables ----------
const svg = (t, a) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const k in a) e.setAttribute(k, a[k]); return e }
function interval(m, half, max, plain) { // value and its range around zero
  const s = svg('svg', { role: 'img', 'aria-label': `${signed(m)} with range ${signed(m - half)} to ${signed(m + half)}` }), x = v => 50 + Math.max(-49, Math.min(49, v / max * 50)) + '%', c = Math.abs(m) <= half ? 'var(--dim)' : plain ? 'var(--ink)' : m > 0 ? 'var(--us)' : 'var(--lo)'
  s.append(svg('line', { x1: '50%', x2: '50%', y1: 0, y2: 30, stroke: '#ffffff40' }), svg('line', { x1: x(m - half), x2: x(m + half), y1: 15, y2: 15, stroke: c, 'stroke-width': 2 }), svg('circle', { cx: x(m), cy: 15, r: 5, fill: c, stroke: 'var(--bg)', 'stroke-width': 2 })); return s
}
function table(head, rows) {
  const t = el('table'), h = el('tr'); head.forEach(([x, c]) => { const th = el('th', c || '', x); th.scope = 'col'; h.append(th) }); const th = el('thead'), b = el('tbody'); th.append(h); t.append(th, b)
  for (const { cells, key } of rows) { const tr = el('tr', key ? 'go' : ''); if (key) { tr.dataset.key = key; tr.onclick = () => pick(key) }
    cells.forEach((c, i) => { const td = el('td', [head[i][1], c instanceof SVGElement ? 'ci' : ''].filter(Boolean).join(' ')); if (!i && key) { const n = el('button', 'name', c); n.type = 'button'; td.append(n) } else td.append(c); tr.append(td) }); b.append(tr) }
  return t
}
function drawTables(G) {
  const order = Object.keys(NAME), rank = x => order.indexOf(x.what) + 1 || 99, sort = (a, b) => rank(a) - rank(b) || (a.what < b.what ? -1 : a.what > b.what ? 1 : 0) || (a.s < b.s ? -1 : 1), label = x => F.side ? name(x.what) : `${name(x.what)}, ${side(x.s)}`
  const R = G.results.filter(x => x.n >= 10).sort(sort), H = G.habits.filter(x => x.n >= 10).sort(sort)
  $('#table').replaceChildren(table([['Situation'], ['Rounds'], ['Won'], ['Odds', 'hide'], ['Per 100', 'hide'], ['']], R.map(x => ({ key: x.key, cells: [label(x), x.n, pct(x.won), pct(x.odds), signed(x.m), interval(x.m, x.half, .25)] }))))
  $('#habit').replaceChildren(table([['Habit'], ['Rounds'], [teamName(F.team)], ['Others'], ['']], H.map(x => ({ key: x.key, cells: [label(x), x.n, pct(x.rate), pct(x.peers), interval(x.m, x.half, .35, true)] }))))
  // players: duels only, so this table is not the career rating
  const P = {}, get = p => P[p] ??= { rounds: 0, k: 0, d: 0, fk: 0, fd: 0, net: 0, op: 0, opd: 0, opr: new Set(), opw: 0, traded: 0 }
  for (const { r, won } of G.rounds) { for (const p in r.agents) if (D.players[p][1] === F.team) get(p).rounds++
    r.kills.forEach((k, i) => { const [a, v] = [k[1], k[2]], mine = D.players[a][1] === F.team; if (F.weapon && k[3] !== F.weapon) return
      if (mine) { const q = get(a); q.k++; q.net += k[8]; if (!i) q.fk++; if (k[3] === 'operator') { q.op++; if (!q.opr.has(r.id)) { q.opr.add(r.id); q.opw += won } } } else { const q = get(v); q.d++; q.net -= k[8]; q.traded += k[9]; if (!i) q.fd++; if (k[3] === 'operator') q.opd++ } }) }
  const L = Object.entries(P).filter(([p, q]) => q.rounds >= 10 && (!F.player || p === F.player)).sort((a, b) => b[1].net / b[1].rounds - a[1].net / a[1].rounds), per = (x, n) => (x / n * 100).toFixed(0)
  $('#psub').textContent = `Duels only, per 100 rounds${F.weapon ? `, ${nice(F.weapon)} only` : ''}. Net is how far the player's kills and deaths moved the chance to win, in rounds.`
  $('#people').replaceChildren(table([['Player'], ['Rounds'], ['Net'], ['Kills'], ['Deaths'], ['First kills'], ['First deaths'], ['Deaths traded'], ['Operator kills'], ['Rounds won with one'], ['Lost to Operator']],
    L.map(([p, q]) => ({ cells: [D.players[p][0], q.rounds, signed(q.net / q.rounds), per(q.k, q.rounds), per(q.d, q.rounds), per(q.fk, q.rounds), per(q.fd, q.rounds), q.d ? pct(q.traded / q.d) : '0%', per(q.op, q.rounds), q.opr.size ? `${q.opw} of ${q.opr.size}` : 'none', per(q.opd, q.rounds)] }))))
}

// ---------- everything together ----------
let G, found
function pick(key) { focus = focus === key ? '' : key; layer = focus ? 'focus' : 'deaths'; select(); save(); if (innerWidth < 980 && focus) $('#place').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }) }
function select() {
  const r = G.results.find(x => x.key === focus), h = G.habits.find(x => x.key === focus) || G.opens?.find(x => x.key === focus), sel = r || (h && { ...h, habit: true }); if (!sel) { focus = ''; if (layer === 'focus') layer = 'deaths' }
  if (sel && layer === 'focus' && !sel.v.some(x => x.at)) layer = 'deaths'
  document.querySelectorAll('.f').forEach(b => b.setAttribute('aria-pressed', b.dataset.key === focus)); document.querySelectorAll('tr.go').forEach(t => t.classList.toggle('on', t.dataset.key === focus))
  drawMap(G, sel); drawRounds(G, sel); drawOpenings(G)
}
const save = () => history.replaceState(null, '', '#' + new URLSearchParams(Object.entries({ ...F, focus }).filter(([, v]) => v)))
function draw() {
  drawFilters(); G = gather(); found = findings(G)
  const w = G.rounds.filter(x => x.won).length, T = teamName(F.team), m = new Set(G.rounds.map(x => x.r.sid)).size
  $('#title').textContent = F.team === US ? `${T}: review` : `${T}: scouting`; $('#hf').textContent = F.team === US ? 'What stands out' : 'How to play against them'
  $('#scope').textContent = G.rounds.length ? `${G.rounds.length.toLocaleString('en')} rounds in ${m} matches, ${pct(w / G.rounds.length)} won` : 'No rounds for these filters'
  $('#tested').textContent = `${found.tried} things checked. Solid ones pass a test that allows for checking many at once.`
  const show = all || found.list.findIndex(x => x.key === focus) > 2 ? found.list : found.list.slice(0, 3)
  $('#rest').hidden = found.list.length <= 3; $('#rest').textContent = show.length < found.list.length ? `Show ${found.list.length - 3} more` : 'Show the top three'; $('#rest').onclick = () => { all = show.length < found.list.length; if (!all && found.list.findIndex(x => x.key === focus) > 2) focus = ''; draw() }
  $('#list').replaceChildren(...found.list.length ? show.map(card) : [el('p', 'empty', `Nothing stands out from chance in ${G.rounds.length} rounds. Widen the filters, for example all maps or both sides.`)])
  if (found.weak.length && show === found.list) $('#list').append(el('p', 'empty', `Below the odds, but could still be chance: ${found.weak.map(x => `${name(x.what).toLowerCase()} on ${side(x.s)} (${signed(x.m, 0)} per 100, ${x.n} rounds)`).join('; ')}.`))
  drawTables(G); select(); save()
}
draw(); if (focus.startsWith('open:')) openTab('openings'); else if (focus && !found.list.some(x => x.key === focus)) openTab(G.habits.some(x => x.key === focus) ? 'habits' : 'situations')
window.__coach = { D, F, get G() { return G }, get found() { return found }, draw, pick }
