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
import { $, clock, el, json, nice, pct, side, signed, day, keepPlace } from './util.js'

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
const watch = (o, text) => link(text ?? `${day(o.r.date)}, round ${o.r.n}`, `/?round=${o.r.id}&t=${Math.max(0, o.t - 4).toFixed(1)}&brief=${encodeURIComponent(back())}`)
function point(x) {
  const li = el('li'), map = x.what.startsWith('map:'), strong = x.m > 0, where = x.wide ? ' on all maps' : ''
  const [say] = x.kind === 'habit' ? HABIT[x.what] : RESULT[map ? 'map' : x.what]
  const h = el('h3'); h.append(link(x.kind === 'habit' ? `On ${side(x.s)}, they ${x.rate ? `${say} ${strong ? '' : 'only '}${pct(x.rate)} of the time` : say.startsWith('are ') ? `are never ${say.slice(4)}` : `never ${say}`}${where}` : `${strong ? 'Strong' : 'Weak'} in ${say}${['after_plant', 'retake'].includes(x.what) ? '' : `, on ${side(x.s)}`}${where}`, `/coach.html#team=${F.team}${x.wide ? '' : `&map=${F.map}`}&focus=${encodeURIComponent(x.key)}`))
  const fact = el('p', '', x.kind === 'habit' ? `Counted in ${x.n} ${counted(x.what, x.s)}. Other teams: ${pct(x.peers)}.` : `They win ${pct(x.won)} of these. The odds say ${pct(x.odds)}, so ${signed(x.m)} rounds per 100.`), place = spot(x.v, x.wide); if (place && (x.kind !== 'habit' || x.rate > 0)) fact.append(` Mostly ${place}.`)
  const todo = el('p', 'drill'); todo.append(el('b', '', 'Practise: '), drill(x.what, x.m))
  const ev = el('p', 'ev'); ev.append(el('span', x.solid ? 'tag solid' : 'tag', x.solid ? 'Solid' : 'Lead, not proven'), `${x.n} rounds, ${x.c} matches, 95% range ${signed(x.m - x.half)} to ${signed(x.m + x.half)}`)
  const see = proof(x, have); if (see.length) { ev.append(x.kind === 'habit' && !strong ? '. Typical rounds: ' : '. Watch: '); see.forEach((o, i) => ev.append(i ? '; ' : '', watch(o))) }
  return add(li, h, fact, todo, ev)
}
function points(F) {
  // this map and all maps are judged as one set, so "solid" allows for everything that could have been printed here
  const { tried, list } = findings(gather(D, { team: F.team, map: F.map }), mapsOf(F.team).length > 1 ? gather(D, { team: F.team }) : null)
  // one point about abilities in first fights, unless a second one is proven and there is room
  const order = list.sort((a, b) => b.solid - a.solid || !!a.wide - !!b.wide), dry = x => x.what.startsWith('dry_'), first = order.find(dry), again = x => dry(x) && x !== first
  const top = [...order.filter(x => x.solid && !again(x)), ...order.filter(x => x.solid && again(x)), ...order.filter(x => !x.solid && !again(x))].slice(0, 3)
  const box = el('section', 'points'), sure = top.filter(x => x.solid).length
  box.append(el('h2', '', top.length ? (sure ? 'Plan for this' : 'Nothing solid yet, only leads') : 'Nothing stands out from chance'))
  if (!sure) box.append(el('p', 'aside', top.length ? `None of the ${tried} things checked passes the test for chance. Look at the rounds before you change a plan.` : `${tried ? `None of the ${tried} things checked differs clearly from chance` : 'There are too few rounds to test anything'}. Play your own game, and use the positions below as a picture of what they did.`))
  else if (sure < 3) box.append(el('p', 'aside', `Only ${sure === 1 ? 'one separate point differs' : 'two separate points differ'} clearly from chance, out of ${tried} things checked.${top.length > sure ? ' The rest is a lead to look at, not a plan.' : ''}`))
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
  if (v.length < 10 || !list.length) return add(box, el('p', 'aside', 'Too few attack rounds here to show usual openings.'))
  for (const o of list) {
    const p = plan('Where five attackers stand at 20 seconds'), went = M().sites.map((_, i) => o.v.filter(x => x.r.seen.site === i).length), most = went.indexOf(Math.max(...went)), show = o.v.find(x => have.has(x.r.id))
    for (const [x, y] of o.shape) p.append(put(el('i'), x, y))
    const t = el('p'); t.append(el('b', '', pct(o.v.length / v.length)), ` of ${v.length} attack rounds, other teams ${pct(peers.filter(r => r.seen.open === o.i).length / (peers.length || 1))}. `, went[most] ? `Planted area ${most + 1} in ${went[most]} of ${o.v.length}. ` : 'No plants from it. ')
    if (show) { const a = link('Watch it repeat in 3D', `/?round=${show.r.id}&t=0&mode=map&scout=open&brief=${encodeURIComponent(back())}`); a.className = 'more'; t.append(a) }
    box.append(add(el('figure'), p, add(el('figcaption'), t)))
  }
  return box
}
function positions(s) {
  const p = plan(`Where they use abilities and the Operator on ${side(s)}`), ul = el('ul'), mark = (at, c, n) => { const e = put(el('s', c, n), ...at); e.style.width = 1000 / M().size[0] + '%'; e.style.height = 1000 / M().size[1] + '%'; p.append(e) }
  const casts = (utility?.groups ?? []).filter(g => g.team === F.team && g.map === F.map && g.side === s).sort((a, b) => b.rounds - a.rounds), cells = new Map()
  for (const g of casts) { const k = [g.agent, g.ability, g.origin].join(); cells.has(k) ? cells.get(k).push(g) : cells.set(k, [g]) }
  // One line and one letter per ability, on every spot it is used from. Two abilities from one spot share the disc.
  const uses = new Map(), discs = new Map(); for (const gs of [...cells.values()].slice(0, 3)) { const k = `${nice(gs[0].agent)}, ${nice(gs[0].ability).toLowerCase()}`; uses.has(k) ? uses.get(k).push(gs) : uses.set(k, [gs]) }
  let i = 0; for (const [what, spots] of uses) { const n = 'abc'[i++]
    for (const gs of spots) { const k = String(gs[0].origin); discs.set(k, { at: gs[0].origin, n: (discs.get(k)?.n ?? '') + n }) }
    const times = new Map(); for (const g of spots.flat()) times.set(g.start, [...times.get(g.start) ?? [], g.rounds])
    const say = [...times].sort((a, b) => a[0] - b[0]).map(([t, v]) => `at ${t} to ${t + 10} s in ${v.length > 1 ? v.slice(0, -1).join(', ') + ' and ' : ''}${v.at(-1)} rounds`).join(', ')
    ul.append(add(el('li'), el('b', '', n), `From ${spots.length > 1 ? 'these spots' : 'here'}: ${what}, ${say}`)) }
  for (const { at, n } of discs.values()) mark(at, 'cast', n)
  const holders = (operator?.groups ?? []).filter(g => g.team === F.team && g.map === F.map && g.side === s && g.score === 'all' && g.player && g.rates.equipped?.yes >= 5).sort((a, b) => b.rates.equipped.yes - a.rates.equipped.yes).slice(0, 2)
  for (const g of holders) { const e = g.rates.equipped, f = g.rates.firstFightWon, li = el('li'); li.append(el('b', 'op', 'O'), `${D.players[g.player]?.[0] ?? 'A player'} starts with the Operator in ${e.yes} of ${e.n} rounds${f && f.high - f.low <= .3 ? `, and wins the first fight in ${pct(f.value)} (range ${pct(Math.max(0, f.low))} to ${pct(Math.min(1, f.high))})` : f ? '. Too few fights to rate' : ''}. `); if (g === holders[0] && f && f.high - f.low <= .3) li.append(add(el('span', 'drill'), el('b', '', 'Practise: '), OPERATOR[s])); ul.append(li); g.holds.slice(0, 3).forEach(h => mark(h.origin, 'op', 'O')) }
  const plot = (operator?.blueprint ?? []).filter(b => b.team === F.team && b.side === s), B = holders.length && (plot.find(b => b.map === F.map && b.stays) ?? plot.find(b => !b.map && b.stays))
  if (B) ul.lastChild.append(el('span', 'more', ` Holders stay put until 20 s in ${B.stays.yes} of ${B.stays.n}${B.map ? '' : ', all maps'}.`))
  if (!ul.children.length) ul.append(el('li', 'aside', utility && operator ? 'No repeated ability spot or Operator holder with enough rounds.' : 'Ability and Operator profiles are not built yet.'))
  return add(el('div', 'where'), p, ul)
}

// Their most common spread over the plant areas at 20 seconds, next to how often other teams use it here.
function setup(G) {
  const count = R => { const n = {}; for (const r of R) if (r.seen.setup) n[r.seen.setup] = (n[r.seen.setup] || 0) + 1; return [n, Object.values(n).reduce((a, b) => a + b, 0)] }
  const [mine, n] = count(G.rounds.filter(x => x.s === 'def').map(x => x.r)), [others, m] = count(D.rounds.filter(r => r.map === F.map && r.def !== F.team)); if (n < 10) return []
  const [key, most] = Object.entries(mine).sort((a, b) => b[1] - a[1])[0], at = key.split(',').map(Number), rest = 5 - at.reduce((a, b) => a + b, 0)
  // far from what others do: the part of the page to plan from
  const own = m && n >= 30 && most / n - (others[key] || 0) / m >= .2
  return [own, `At 20 s, usually ${at.map((k, i) => `${k} at area ${i + 1}`).join(', ')}${rest ? `, ${rest} between` : ''} (${pct(most / n)} of ${n} rounds${m ? `, other teams ${pct((others[key] || 0) / m)}` : ''}).`]
}
// How they defend this map, from what the season counts: where first contact comes, and how they spread.
function hold(G) {
  const habit = k => G.habits.find(x => x.key === k + '|def' && x.n >= 10), all = G.rounds.filter(x => x.s === 'def').flatMap(x => x.r.rows.filter(q => q[0] === 'def' && q[1] === 'dry_defence').map(q => ({ at: q[5], t: q[4] }))), place = spot(all), say = place ? [`First contact is mostly ${place}.`] : []
  const [own, usual] = setup(G); if (usual) say.unshift(usual)
  for (const [k, what] of [['empty_site_15', 'A plant area is empty at 15 s']]) { const x = habit(k); if (x && !(Math.abs(x.rate - x.peers) < .005 && (x.rate < .005 || x.rate > .995))) say.push(`${what} in ${pct(x.rate)} of ${x.n} rounds, other teams ${pct(x.peers)}.`) }
  if (!say.length) return ''
  const p = el('p', 'hold'); p.append(...own ? [el('b', '', say.shift()), ' '] : [], say.join(' ')); return p
}

// ---------- the page ----------
let notes = null // the same plan open in another tab follows along, so neither overwrites the other
addEventListener('storage', e => { if (notes && e.key === notes.key) { notes.area.value = e.newValue ?? ''; notes.copy() } })
function draw() {
  read(); controls()
  const G = gather(D, F), n = G.rounds.length, dates = G.rounds.map(x => x.r.date).sort(), won = G.rounds.filter(x => x.won).length, title = `${team(F.team)} on ${nice(F.map)}`
  document.title = `${title}: scouting brief`
  const top = el('div', 'top'), by = s => { const v = G.rounds.filter(x => x.s === s); return v.length ? `${pct(v.filter(x => x.won).length / v.length)} of ${side(s)} rounds` : null }
  $('#said').textContent = `Brief ready: ${title}`
  top.append(el('h1', '', title), el('p', '', `Brief for ${team(US)}. ${n} rounds in ${new Set(G.rounds.map(x => x.r.sid)).size} matches, ${day(dates[0])} to ${day(dates.at(-1), true)}. They won ${pct(won / n)}: ${[by('att'), by('def')].filter(Boolean).join(', ')}.`))
  const [box, list, tried] = points(F)
  const pos = el('section', 'spots'), a = el('div'), d = el('div')
  if (M()) { add(a, el('h2', '', 'Their attack'), el('h4', '', 'Usual openings at 20 s'), opening(), el('h4', '', 'Abilities and Operator'), positions('att')); add(d, el('h2', '', 'Their defence'), hold(G), el('h4', '', 'Abilities and Operator'), positions('def')) }
  const plan = el('div', 'ours'), key = `swingpoint.plan${DEMO ? '.demo' : ''}.${US}.${F.team}.${F.map}`, area = el('textarea'); area.id = 'plan'; area.rows = 5; area.placeholder = 'Write your calls here. They stay on this computer and print with the page.'
  try { area.value = localStorage.getItem(key) ?? ''; localStorage.setItem(key, area.value) } catch { area.placeholder = 'Write your calls here and print the page. This browser does not let the page keep them.' }
  const paper = el('div', 'paper'), copy = () => { // printed on ruled lines, closer together when the plan is long
    const rows = area.value.split('\n').reduce((n, x) => n + Math.max(1, Math.ceil(x.length / 50)), 0), rules = el('div', 'rules'); rules.append(...Array.from({ length: Math.max(8, rows) }, () => el('i')))
    paper.style.setProperty('--row', Math.max(14, Math.min(23, Math.floor(218 / Math.max(1, rows)))) + 'px'); paper.replaceChildren(rules, el('div', '', area.value)) }; copy(); notes = { key, area, copy }; area.oninput = () => { copy(); try { localStorage.setItem(key, area.value) } catch { /* private window */ } }
  add(plan, Object.assign(el('label', '', 'Our plan'), { htmlFor: 'plan' }), area, paper); d.append(plan); pos.append(a, d)
  const how = el('p', 'how', `Odds count players alive, ${DEMO ? 'equipment, the clock and the spike' : 'health, equipment, the clock, the spike and team strength'} before each moment, and what other teams win in the same situation. Solid means it passed a test that allows for the ${tried} things checked, so at most about one solid point in ten should be luck.${DEMO ? ' The odds in this demo do not know how strong a team is.' : ''} Circles show where an ability was used from, not where it landed. Squares show where the Operator stood 8 to 10 s in. This is what they did, not a promise of what they will do.`)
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
