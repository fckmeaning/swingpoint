// The scouting brief: one opponent, one map, one page to print. Every line names its sample and opens its rounds.
import '@fontsource-variable/overpass'
import './coach.css'
import './brief.css'
import './demo.css'
import { counted, drill, HABIT, OPERATOR, RESULT } from './advice.js'
import { DEMO, homeTeam } from './home.js'
import { findings, gather, proof, tidy } from './stats.js'
import { keep, kept, marksOf, pack, take, unpack } from './packet.js'
import { drawMatchup } from './matchup-view.js'
import { $, clock, el, json, nice, pct, side, signed, day, keepPlace, svg } from './util.js'

const sheet = $('#sheet'), [D, open, utility, operator] = await Promise.all([json('/data/coach.json').then(D => D?.rounds && tidy(D)), json('/data/rounds/index.json', []), json('/data/utility.json'), json('/data/operator.json')])
if (!D) {
  $('#pick').hidden = true
  sheet.replaceChildren(el('h2', '', 'No match data yet'), el('p', '', DEMO ? 'The demo files did not load. Reload the page to try again.' : 'Build it once with the steps in the README. The data licence does not allow it to be shipped with the code.'))
  throw new Error('No season data')
}
const have = new Set(open), played = {}
for (const r of D.rounds) { r.id = r.game.slice(0, 8) + '_' + r.n; for (const t of [r.att, r.def]) played[t] = (played[t] || 0) + 1 }
const team = t => D.teams[t] ?? 'Unknown', US = homeTeam(Object.keys(D.teams), D.home) ?? Object.keys(played).sort((a, b) => played[b] - played[a])[0]
const teams = Object.keys(D.teams).filter(t => t !== US && played[t] >= (DEMO ? 1 : 150)).sort((a, b) => team(a) < team(b) ? -1 : 1)
const add = (parent, ...kids) => { parent.append(...kids.filter(Boolean)); return parent }
const link = (text, href) => Object.assign(el('a', '', text), { href })

const F = { team: '', map: '' }
const mapsOf = t => { const n = {}; for (const r of D.rounds) if (r.att === t || r.def === t) n[r.map] = (n[r.map] || 0) + 1; return Object.entries(n).sort((a, b) => b[1] - a[1]) }
// The demo opens on the opponent whose season has the most to say. With real data it is the one met most often.
const telling = () => teams.map(t => [t, points({ team: t, map: mapsOf(t)[0][0] })[1].filter(x => x.solid).length]).sort((a, b) => b[1] - a[1])[0][0]
function read() {
  const h = new URLSearchParams(location.hash.slice(1)), met = {}
  for (const r of D.rounds) if (r.att === US || r.def === US) { const t = r.att === US ? r.def : r.att; met[t] = (met[t] || 0) + 1 }
  F.team = teams.includes(h.get('team')) ? h.get('team') : DEMO ? telling() : [...teams].sort((a, b) => (met[b] || 0) - (met[a] || 0))[0]
  const maps = mapsOf(F.team).map(m => m[0]); F.map = maps.includes(h.get('map')) ? h.get('map') : maps[0]
}
const back = () => `team=${F.team}&map=${F.map}`

// ---------- choosing ----------
function controls() {
  const choose = (label, key, list) => { const l = el('label', '', label), s = el('select'); s.name = key; for (const [v, t] of list) s.append(new Option(t, v)); s.value = F[key]; s.onchange = () => { F[key] = s.value; location.hash = key === 'team' ? `team=${F.team}` : back() }; l.append(s); return l }
  const print = el('button', 'main', 'Print or save as PDF'); print.type = 'button'; print.onclick = () => window.print()
  const kept = document.activeElement?.name
  $('#pick').replaceChildren(choose('Opponent', 'team', teams.map(t => [t, team(t)])), choose('Map', 'map', mapsOf(F.team).map(([m, n]) => [m, `${nice(m)} (${n} rounds)`])), print)
  if (kept) $(`#pick [name=${kept}]`)?.focus()
}

// ---------- the three points ----------
// Where and when it usually happens, if most of it happens in one place.
function spot(v, wide) {
  const S = wide ? [] : D.maps[F.map]?.sites ?? [], at = v.filter(o => o.at), t = v.map(o => o.t).filter(t => t > 0).sort((a, b) => a - b), n = S.map(() => 0)
  for (const { at: [x, y] } of at) { const d = S.map(([a, b]) => Math.hypot(x - a, y - b)), i = d.indexOf(Math.min(...d)); if (d[i] <= 20) n[i]++ }
  const most = n.indexOf(Math.max(...n)), when = t.length >= v.length / 2 && t.length > 4 ? `, around ${clock(t[t.length >> 1])}` : ''
  return at.length >= 10 && n[most] >= at.length / 2 ? `near plant area ${most + 1} (${n[most]} of ${at.length})${when}` : ''
}
const watch = (o, text) => { const a = link(text ?? `${day(o.r.date)} R${o.r.n}`, `/?round=${o.r.id}&t=${Math.max(0, o.t - 4).toFixed(1)}&brief=${encodeURIComponent(back())}`); a.className = 'round-chip'; return a }
function ciMini(m, half, max = .4) {
  const x = v => 28 + Math.max(-25, Math.min(25, v / max * 25)), clear = Math.abs(m) > half
  const col = !clear ? '#7d8a96' : m > 0 ? '#086c7d' : '#bf1e2e'
  const s = svg('svg', { class: 'ci-mini', viewBox: '0 0 56 12', width: 56, height: 12, 'aria-hidden': 'true' })
  s.append(svg('line', { x1: 28, x2: 28, y1: 1, y2: 11, stroke: 'rgba(15,25,35,.32)', 'stroke-width': 1 }),
    svg('line', { x1: x(m - half).toFixed(1), x2: x(m + half).toFixed(1), y1: 6, y2: 6, stroke: col, 'stroke-width': 2 }),
    svg('circle', { cx: x(m).toFixed(1), cy: 6, r: 3, fill: col }))
  return s
}
function briefMeter(aLbl, aVal, bLbl, bVal, deltaText, strong, m, half) {
  const box = el('div', 'f-meter compact'); box.setAttribute('aria-hidden', 'true')
  const mk = (lbl, val, cls) => { const r = el('div', 'f-meter-row' + (cls === 'ref' ? ' ref' : '')), tr = el('span', 'f-meter-track'), f = el('i', 'f-meter-fill ' + cls); f.style.width = Math.max(2, Math.min(100, Math.round(val * 100))) + '%'; tr.append(f); r.append(el('span', 'f-meter-lbl', lbl), tr, el('b', 'f-meter-num', pct(val))); return r }
  box.append(mk(aLbl, aVal, strong ? 'pos' : 'neg'), mk(bLbl, bVal, 'ref'), ciMini(m, half), el('span', `delta ${strong ? 'pos' : 'neg'}`, deltaText)); return box
}
function point(x) {
  const li = el('li'), map = x.what.startsWith('map:'), strong = x.m > 0
  const [say] = x.kind === 'habit' ? HABIT[x.what] : RESULT[map ? 'map' : x.what]
  const sideTag = x.s === 'att' ? 'ATK' : 'DEF'
  const headText = x.kind === 'habit'
    ? `${sideTag} · ${x.rate ? say : say.startsWith('are ') ? `never ${say.slice(4)}` : `never ${say}`}`
    : `${strong ? 'Strong' : 'Weak'} · ${say}${['after_plant', 'retake'].includes(x.what) ? '' : ` (${sideTag})`}`
  const h = el('h3'); h.append(link(headText, `/coach.html#team=${F.team}${x.wide ? '' : `&map=${F.map}`}&focus=${encodeURIComponent(x.key)}`))
  if (x.wide) h.append(' ', el('span', 'scope-pill', 'ALL MAPS'))
  const vis = x.kind === 'habit' ? briefMeter('Team', x.rate, 'Peers', x.peers, `${signed(x.m, 0)} pts`, strong, x.m, x.half) : briefMeter('Won', x.won, 'Odds', x.odds, `${signed(x.m, 0)}/100`, strong, x.m, x.half)
  const place = spot(x.v, x.wide), loc = place && (x.kind !== 'habit' || x.rate > 0) ? el('p', 'spot-note', `Hotspot: ${place}`) : null
  const todo = el('p', 'drill'); todo.append(el('b', 'drill-tag', 'DRILL'), ' ', drill(x.what, x.m))
  const ev = el('p', 'ev'); ev.append(el('span', x.solid ? 'tag solid' : 'tag', x.solid ? 'Solid' : 'Lead'), ` ${x.n} rds · ${x.c}m · CI ${signed(x.m - x.half, 0)}..${signed(x.m + x.half, 0)}`)
  const see = proof(x, have); if (see.length) { ev.append(' · '); see.forEach((o, i) => ev.append(i ? ' ' : '', watch(o))) }
  return add(li, h, vis, loc, todo, ev)
}
function points(F) {
  // this map and all maps are judged as one set, so "solid" allows for everything that could have been printed here
  const { tried, list } = findings(gather(D, { team: F.team, map: F.map }), mapsOf(F.team).length > 1 ? gather(D, { team: F.team }) : null)
  // one point about abilities in first fights, unless a second one is proven and there is room
  const order = list.sort((a, b) => b.solid - a.solid || !!a.wide - !!b.wide), dry = x => x.what.startsWith('dry_'), first = order.find(dry), again = x => dry(x) && x !== first
  const top = [...order.filter(x => x.solid && !again(x)), ...order.filter(x => x.solid && again(x)), ...order.filter(x => !x.solid && !again(x))].slice(0, 3)
  const box = el('section', 'points'), sure = top.filter(x => x.solid).length
  box.append(el('h2', '', top.length ? (sure ? 'Plan for this' : 'Leads only — nothing solid yet') : 'Nothing stands out from chance'))
  if (!sure) box.append(el('p', 'aside', top.length ? `None of ${tried} checks clear chance — check tape before adapting.` : `${tried ? `None of ${tried} checks clear chance` : 'Too few rounds to test'} — nothing proven yet. Play your default.`))
  else if (sure < 3) box.append(el('p', 'aside', `Only ${sure === 1 ? 'one separate point clears' : 'two separate points clear'} chance (${tried} checked).${top.length > sure ? ' Remainder is a lead.' : ''}`))
  if (top.length) box.append(add(el('ol'), ...top.map(point)))
  return [box, top, tried]
}

// ---------- where they stand ----------
const M = () => D.maps[F.map]
const put = (e, x, y) => { e.style.left = (.5 + (y - M().cy) / M().size[0]) * 100 + '%'; e.style.top = (.5 - (x - M().cx) / M().size[1]) * 100 + '%'; return e }
function plan(alt) {
  const p = el('div', 'plan'), i = el('img'); i.src = `/data/${F.map}.plan.png`; i.alt = alt; p.style.aspectRatio = `${M().size[0]}/${M().size[1]}`; p.append(i)
  M().sites.forEach(([x, y], n) => p.append(put(el('u', '', n + 1), x, y))); return p
}
function opening() {
  const v = gather(D, F).rounds.filter(x => x.s === 'att' && x.r.seen.open !== undefined), peers = D.rounds.filter(r => r.map === F.map && r.att !== F.team && r.seen.open !== undefined)
  const list = (M().openings ?? []).map((shape, i) => ({ shape, i, v: v.filter(x => x.r.seen.open === i) })).filter(o => o.v.length).sort((a, b) => b.v.length - a.v.length).slice(0, 2)
  const box = el('div', 'openings')
  if (v.length < 10 || !list.length) return add(box, el('p', 'aside', 'Too few attack rounds to chart openings.'))
  for (const o of list) {
    const p = plan('Where five attackers stand at 20 seconds'), went = M().sites.map((_, i) => o.v.filter(x => x.r.seen.site === i).length), most = went.indexOf(Math.max(...went)), show = o.v.find(x => have.has(x.r.id))
    for (const [x, y] of o.shape) p.append(put(el('i'), x, y))
    const share = o.v.length / v.length, peerShare = peers.filter(r => r.seen.open === o.i).length / (peers.length || 1)
    const row = el('div', 'open-row'); row.append(el('b', 'open-pct', pct(share)), el('span', 'open-pill', `${o.v.length}/${v.length}`), el('span', 'open-pill muted', `peers ${pct(peerShare)}`))
    const bar = el('div', 'open-bar'); bar.setAttribute('aria-hidden', 'true')
    const tr = el('span', 'open-track'), fill = el('i'), mk = el('u'); fill.style.width = Math.max(3, Math.round(share * 100)) + '%'; mk.style.left = Math.round(peerShare * 100) + '%'; tr.append(fill, mk); bar.append(tr)
    const foot = el('div', 'open-foot'); foot.append(el('span', 'open-site', went[most] ? `A${most + 1} ${went[most]}/${o.v.length}` : 'No plants'))
    if (show) { const a = link('3D ▸', `/?round=${show.r.id}&t=0&mode=map&scout=open&brief=${encodeURIComponent(back())}`); a.className = 'open-3d more'; foot.append(a) }
    box.append(add(el('figure'), p, add(el('figcaption'), row, bar, foot)))
  }
  return box
}
function positions(s) {
  const p = plan(`Where they use abilities and the Operator on ${side(s)}`), ul = el('ul'), mark = (at, c, n) => { const e = put(el('s', c, n), ...at); e.style.width = 1000 / M().size[0] + '%'; e.style.height = 1000 / M().size[1] + '%'; p.append(e) }
  const casts = (utility?.groups ?? []).filter(g => g.team === F.team && g.map === F.map && g.side === s).sort((a, b) => b.rounds - a.rounds), cells = new Map()
  for (const g of casts) { const k = [g.agent, g.ability, g.origin].join(); cells.has(k) ? cells.get(k).push(g) : cells.set(k, [g]) }
  const maxCast = Math.max(1, ...casts.map(g => g.rounds))
  // One line and one letter per ability, on every spot it is used from. Two abilities from one spot share the disc.
  const uses = new Map(), discs = new Map(); for (const gs of [...cells.values()].slice(0, 3)) { const k = `${nice(gs[0].agent)} ${nice(gs[0].ability)}`; uses.has(k) ? uses.get(k).push(gs) : uses.set(k, [gs]) }
  let i = 0; for (const [what, spots] of uses) { const n = 'abc'[i++]
    for (const gs of spots) { const k = String(gs[0].origin); discs.set(k, { at: gs[0].origin, n: (discs.get(k)?.n ?? '') + n }) }
    const times = new Map(); for (const g of spots.flat()) times.set(g.start, [...times.get(g.start) ?? [], g.rounds])
    const sorted = [...times].sort((a, b) => a[0] - b[0]), tTag = sorted.map(([t]) => `${t}–${t + 10}s`).join(', '), counts = sorted.flatMap(([, v]) => v), topRds = Math.max(...counts)
    const li = el('li', 'where-item'), body = el('div', 'where-body'), top = el('div', 'where-top'), bar = el('div', 'where-bar'), tr = el('span', 'where-track'), fill = el('i', 'cast')
    fill.style.width = Math.max(12, Math.round(topRds / maxCast * 100)) + '%'; tr.append(fill)
    top.append(el('strong', '', what), el('span', 'where-t', tTag))
    bar.append(tr, el('small', '', `${counts.join('/')} rds`))
    body.append(top, bar); li.append(el('b', 'cast-badge', n), body); ul.append(li) }
  for (const { at, n } of discs.values()) mark(at, 'cast', n)
  const holders = (operator?.groups ?? []).filter(g => g.team === F.team && g.map === F.map && g.side === s && g.score === 'all' && g.player && g.rates.equipped?.yes >= 5).sort((a, b) => b.rates.equipped.yes - a.rates.equipped.yes).slice(0, 2)
  const plot = (operator?.blueprint ?? []).filter(b => b.team === F.team && b.side === s), B = holders.length && (plot.find(b => b.map === F.map && b.stays) ?? plot.find(b => !b.map && b.stays))
  for (const g of holders) {
    const e = g.rates.equipped, f = g.rates.firstFightWon, li = el('li', 'where-item'), body = el('div', 'where-body'), top = el('div', 'where-top'), bar = el('div', 'where-bar'), tr = el('span', 'where-track'), fill = el('i', 'op')
    const share = e.yes / (e.n || 1); fill.style.width = Math.max(8, Math.min(100, Math.round(share * 100))) + '%'; tr.append(fill)
    top.append(el('strong', '', D.players[g.player]?.[0] ?? 'Player'), el('span', 'where-t', `Op ${e.yes}/${e.n}`))
    const meta = [pct(share)]
    if (f && f.high - f.low <= .3) meta.push(`1st duel ${pct(f.value)}`)
    if (g === holders.at(-1) && B) meta.push(`Stays 20s ${B.stays.yes}/${B.stays.n}`)
    bar.append(tr, el('small', '', meta.join(' · ')))
    body.append(top, bar)
    if (g === holders[0] && f && f.high - f.low <= .3) body.append(add(el('span', 'drill'), el('b', 'drill-tag', 'DRILL'), ' ', OPERATOR[s]))
    li.append(el('b', 'op', 'O'), body); ul.append(li); g.holds.slice(0, 3).forEach(h => mark(h.origin, 'op', 'O'))
  }
  if (!ul.children.length) ul.append(el('li', 'aside', utility && operator ? 'No repeated cast or Operator pattern.' : 'Ability and Operator profiles not built yet.'))
  return add(el('div', 'where'), p, ul)
}

// Their most common spread over the plant areas at 20 seconds, next to how often other teams use it here.
function setup(G) {
  const count = R => { const n = {}; for (const r of R) if (r.seen.setup) n[r.seen.setup] = (n[r.seen.setup] || 0) + 1; return [n, Object.values(n).reduce((a, b) => a + b, 0)] }
  const [mine, n] = count(G.rounds.filter(x => x.s === 'def').map(x => x.r)), [others, m] = count(D.rounds.filter(r => r.map === F.map && r.def !== F.team)); if (n < 10) return null
  const [key, most] = Object.entries(mine).sort((a, b) => b[1] - a[1])[0], at = key.split(',').map(Number), rest = Math.max(0, 5 - at.reduce((a, b) => a + b, 0))
  const rate = most / n, peer = m ? (others[key] || 0) / m : null, own = peer != null && n >= 30 && rate - peer >= .2
  return { own, at, rest, rate, peer, n }
}
// Visual 20 s defensive formation schematic + empty-site gauge (replaces dense prose).
function hold(G) {
  const habit = k => G.habits.find(x => x.key === k + '|def' && x.n >= 10), all = G.rounds.filter(x => x.s === 'def').flatMap(x => x.r.rows.filter(q => q[0] === 'def' && q[1] === 'dry_defence').map(q => ({ at: q[5], t: q[4] }))), place = spot(all)
  const S = setup(G), empty = habit('empty_site_15')
  const showEmpty = empty && !(Math.abs(empty.rate - empty.peers) < .005 && (empty.rate < .005 || empty.rate > .995))
  if (!S && !place && !showEmpty) return ''
  const card = el('div', 'form-card' + (S?.own ? ' own' : ''))
  if (S) {
    const head = el('div', 'form-head')
    head.append(el('span', 'form-tag', S.own ? 'SIGNATURE 20s' : '20s DEFAULT'), el('b', 'form-pct', pct(S.rate)), el('span', 'form-sub', `${S.peer != null ? `vs ${pct(S.peer)} peers · ` : ''}${S.n} rds`))
    const nodes = el('div', 'form-nodes')
    const zone = (lbl, count, cls = '') => {
      const z = el('div', 'form-zone ' + cls), pips = el('span', 'fz-pips'); pips.setAttribute('aria-hidden', 'true')
      for (let i = 0; i < count; i++) pips.append(el('i'))
      z.append(el('b', 'fz-n', String(count)), pips, el('span', 'fz-l', lbl)); return z
    }
    if (S.at.length === 2) nodes.append(zone('A1', S.at[0], 'site'), zone('MID', S.rest, 'mid'), zone('A2', S.at[1], 'site'))
    else { S.at.forEach((k, i) => nodes.append(zone(`A${i + 1}`, k, 'site'))); if (S.rest) nodes.append(zone('MID', S.rest, 'mid')) }
    card.append(head, nodes)
  }
  if (place) card.append(el('div', 'form-contact', `1st contact: ${place}`))
  if (showEmpty) {
    const g = el('div', 'form-gauge'), tr = el('span', 'fg-track'), fill = el('i'), mk = el('u')
    fill.style.width = Math.max(2, Math.round(empty.rate * 100)) + '%'; mk.style.left = Math.round(empty.peers * 100) + '%'; tr.append(fill, mk)
    g.append(el('span', 'fg-lbl', 'EMPTY @ 15s'), tr, el('b', 'fg-val', pct(empty.rate)), el('small', '', `vs ${pct(empty.peers)} (${empty.n} rds)`))
    card.append(g)
  }
  return card
}

// ---------- the page ----------
let notes = null // the same plan open in another tab follows along, so neither overwrites the other
addEventListener('storage', e => { if (notes && e.key === notes.key) { notes.area.value = e.newValue ?? ''; notes.copy() } })
function draw() {
  read(); controls()
  const G = gather(D, F), n = G.rounds.length, dates = G.rounds.map(x => x.r.date).sort(), won = G.rounds.filter(x => x.won).length, matches = new Set(G.rounds.map(x => x.r.sid)).size, title = `${team(F.team)} on ${nice(F.map)}`
  document.title = `${title}: scouting brief`
  const top = el('div', 'top'), head = el('div', 'brief-head'), chips = el('div', 'brief-chips'), wr = el('div', 'brief-wr')
  $('#said').textContent = `Brief ready: ${title}`
  chips.append(el('span', 'b-chip primary', `For ${team(US)}`), el('span', 'b-chip', `${n} RDS`), el('span', 'b-chip', `${matches} MATCHES`), el('span', 'b-chip muted', `${day(dates[0])}–${day(dates.at(-1), true)}`))
  const splits = el('div', 'b-wr-splits')
  for (const [s, lbl] of [['att', 'ATK'], ['def', 'DEF']]) {
    const v = G.rounds.filter(x => x.s === s); if (!v.length) continue
    const rate = v.filter(x => x.won).length / v.length, row = el('div', 'b-wr-row'), tr = el('span', 'b-wr-track'), f = el('i', s)
    f.style.width = Math.max(3, Math.round(rate * 100)) + '%'; tr.append(f)
    row.append(el('span', '', lbl), tr, el('b', '', pct(rate))); splits.append(row)
  }
  wr.append(el('div', 'b-wr-main', ''), splits); wr.firstChild.append(el('b', 'b-wr-val', pct(won / n)), el('span', 'b-wr-lbl', 'WIN'))
  head.append(chips, wr); top.append(el('h1', '', title), head)
  const [box, list, tried] = points(F)
  const pos = el('section', 'spots'), a = el('div'), d = el('div')
  if (M()) { add(a, el('h2', '', 'Their attack'), el('h4', '', 'Usual openings at 20 s'), opening(), el('h4', '', 'Abilities & Operator'), positions('att')); add(d, el('h2', '', 'Their defence'), hold(G), el('h4', '', 'Abilities & Operator'), positions('def')) }
  const plan = el('div', 'ours'), key = `swingpoint.plan${DEMO ? '.demo' : ''}.${US}.${F.team}.${F.map}`, area = el('textarea'); area.id = 'plan'; area.rows = 5; area.placeholder = 'Write your calls here — saved locally and included in print.'
  try { area.value = localStorage.getItem(key) ?? ''; localStorage.setItem(key, area.value) } catch { area.placeholder = 'Write your calls here to print (storage disabled in this browser).' }
  const paper = el('div', 'paper'), copy = () => { // printed on ruled lines, closer together when the plan is long
    const rows = area.value.split('\n').reduce((n, x) => n + Math.max(1, Math.ceil(x.length / 50)), 0), rules = el('div', 'rules'); rules.append(...Array.from({ length: Math.max(8, rows) }, () => el('i')))
    paper.style.setProperty('--row', Math.max(14, Math.min(23, Math.floor(218 / Math.max(1, rows)))) + 'px'); paper.replaceChildren(rules, el('div', '', area.value)) }; copy(); notes = { key, area, copy }; area.oninput = () => { copy(); try { localStorage.setItem(key, area.value) } catch { /* private window */ } }
  add(plan, Object.assign(el('label', '', 'Our plan'), { htmlFor: 'plan' }), area, paper); d.append(plan); pos.append(a, d)
  const how = el('details', 'method-note how')
  how.append(el('summary', '', 'Method & caveats'), el('p', '', `Odds account for players alive, ${DEMO ? 'equipment, clock and spike' : 'health, equipment, clock, spike and team strength'}. Solid passes a multiple-testing check across ${tried} tests (~10% false discovery cap). Circles = cast origin; squares = Operator position at 8–10 s. Historical tendency, not a guarantee.`))
  sheet.replaceChildren(top, box, pos, how); sheet.dataset.points = list.length
  rounds()
  drawMatchup($('#matchup .mu'), { D, us: US, them: F.team, operator, have, name: team, map: F.map, goMap: m => { if (m === F.map || !mapsOf(F.team).some(x => x[0] === m)) return; F.map = m; location.hash = back() }, round: (o, s) => watch(o).href })
}
// ---------- practice packet ----------
function rounds() {
  const list = $('#kept'), ids = kept(), byId = new Map(D.rounds.map(r => [r.id, r])); $('#packet').hidden = false
  list.replaceChildren(...ids.length ? ids.map(id => { const r = byId.get(id), li = el('li'), n = marksOf(id).length, off = el('button', '', 'Remove'); off.type = 'button'; off.setAttribute('aria-label', `Remove round ${r ? r.n : id}`); off.onclick = () => { keep(id, false); rounds(); $('#packed').textContent = 'Round removed from the packet. Its drawings stay.' }
    li.append(r && have.has(id) ? link(`${nice(r.map)}, round ${r.n}`, `/?round=${id}&t=0&mode=map&brief=${encodeURIComponent(back())}`) : el('span', '', `Round ${id}, not in this season`), el('small', '', r ? `${day(r.date)}, ${team(r.att)} attack ${team(r.def)}${n ? `, ${n} mark${n > 1 ? 's' : ''}` : ''}` : ''), off); return li }) : [el('li', 'none', 'No rounds kept yet. Open a round in 3D, press D and tick Keep this round for practice.')])
}
$('#save').onclick = () => { const a = el('a'), p = pack({ us: US, team: F.team, map: F.map, notes: notes?.area.value ?? '' }); a.href = URL.createObjectURL(new Blob([JSON.stringify(p)], { type: 'application/json' })); a.download = `${DEMO ? 'demo-' : ''}${F.map}-${F.team}.swingpoint.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); $('#packed').textContent = `Packet saved: our plan, ${p.rounds.length} round${p.rounds.length === 1 ? '' : 's'} and ${Object.values(p.marks).flat().length} marks.` }
$('#load').onchange = async e => { const f = e.target.files[0], out = $('#packed'); if (!f) return
  try { if (f.size > 400_000) throw new Error('This file is too large to be a practice packet.'); const p = unpack(await f.text(), have); if (!D.teams[p.team] || !mapsOf(p.team).some(x => x[0] === p.map)) throw new Error('This season has no brief for the team and map in this packet.')
    take(p); F.team = p.team; F.map = p.map; location.hash = back(); draw(); let said = ''
    if (p.notes.trim()) { const a = notes.area; if (!a.value.trim()) a.value = p.notes; else if (a.value !== p.notes) { a.value = `${a.value}\n\n${p.notes}`; said = ' Its plan was added under yours.' } a.oninput() }
    out.textContent = `Packet opened: ${p.rounds.length} round${p.rounds.length === 1 ? '' : 's'}, ${Object.values(p.marks).flat().length} marks.${said}${p.missing ? ` ${p.missing} of its rounds are not in this season.` : ''}` } catch (x) { out.textContent = x.message } e.target.value = '' }
if (!teams.length) sheet.replaceChildren(el('h2', '', 'No opponent has enough rounds yet'))
else { $('#matchup').hidden = false; $('#matchup input').onchange = e => document.body.classList.toggle('two', e.target.checked); draw(); keepPlace(); addEventListener('hashchange', () => { draw(); scrollTo(0, 0) }) }
window.__brief = { D, F }
