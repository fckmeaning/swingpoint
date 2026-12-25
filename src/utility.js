// The Utility tab: abilities a team keeps casting from the same place at the same time.
import { el, nice, pct, side, signed } from './util.js'
import { teamOf } from './stats.js'
import { inCell, inThreeD, nothing, plan, scopeNote, showRounds, swap } from './planmap.js'

const key = g => [g.side, g.agent, g.ability, g.origin, g.start].join('|'), when = g => `${g.start} to ${g.start + 10} s`, what = g => `${nice(g.agent)}, ${nice(g.ability)}`
const pair = c => ['pair', c.side, c.first.agent, c.first.ability, c.first.origin, c.then.agent, c.then.ability, c.then.origin, c.start].join('|'), sec = v => v.toFixed(1).replace('.0', '')
let sel = '', spot = '', all = false, was = ''
const SPAN = 40 // seconds of the round on the strip

export const chosen = () => sel, choose = k => { sel = k } // kept in the page's address

// When in the round: a bar over the middle half of the casts and a dot at the usual second, in as few rows as fit.
function strip(items, s) {
  const box = el('div', 'when'), rows = [], shown = items.filter(x => x.from < SPAN); box.setAttribute('role', 'group'); box.setAttribute('aria-label', `When in the round, ${side(s)}`)
  const lane = el('div', 'lanes'); for (let t = 0; t <= SPAN; t += 10) { const m = el('span', '', `${t} s`); m.style.left = t / SPAN * 100 + '%'; lane.append(m) }
  for (const x of shown.sort((a, b) => a.from - b.from)) { const a = x.from / SPAN * 100, b = Math.min(100, x.to / SPAN * 100), end = Math.max(b, a + 5) + .8; let r = rows.findIndex(e => e <= a); if (r < 0) r = rows.push(0) - 1; rows[r] = end
    const k = el('button', x.on ? 'on' : ''), i = el('i'), d = el('b'); k.type = 'button'; k.dataset.id = 'when ' + x.id; k.setAttribute('aria-pressed', !!x.on); k.setAttribute('aria-label', x.text); k.title = x.text; k.onclick = x.pick
    Object.assign(k.style, { left: a + '%', width: Math.max(5, b - a) + '%', top: 22 + r * 26 + 'px' }); i.style.width = (b - a) / Math.max(5, b - a) * 100 + '%'; d.style.left = Math.min(100, (Math.min(100, x.mid / SPAN * 100) - a) / Math.max(5, b - a) * 100) + '%'; k.append(i, d); lane.append(k) }
  lane.style.height = 26 + rows.length * 26 + 'px'; box.append(lane); return box
}
// Whether an ability still decides who dies seconds later, next to a plain dash aimed the same way.
function lasting(L, demo) {
  const box = el('section', 'lasting'), kept = L.cells.filter(c => c.kept), names = [...new Set(kept.map(c => nice(c.family).toLowerCase()))], { low, high } = L.unseen
  const method = el('details', 'method-note'); method.append(el('summary', '', 'Method'), el('p', '', `Measured across ${(L.kills.dev + L.kills.test).toLocaleString('en')} ${demo ? 'demo ' : ''}kills. Compares enemies caught in an aimed/placed ability zone against a movement dash baseline (which neither reveals nor blocks).`))
  box.append(el('h4', 'lead', 'Ability kill-lift vs dash baseline'),
    el('p', '', kept.length ? `${kept.length}/${L.cells.length} beat the dash: ${names.join(', ')}. ${low > 0 ? 'Held on unseen matches.' : `Did not hold unseen${high < 0 ? ' (negative)' : ''} — lead only.`}` : `0/${L.cells.length} beat the dash alone${low > 0 ? ' (small combined signal)' : ''} — treat casts as tendencies.`), method)
  const more = el('details'), t = el('table'), h = el('tr'), b = el('tbody'); for (const x of ['Ability', 'Window', 'Kills', 'vs Dash', 'Lift', '95% CI']) { const th = el('th', '', x); th.scope = 'col'; h.append(th) }
  const maxL = Math.max(1, ...L.cells.map(c => Math.abs(c.times - 1)))
  for (const c of [...L.cells].sort((a, b) => b.kept - a.kept || b.times - a.times)) {
    const r = el('tr', c.kept ? '' : 'mute')
    const barTd = el('td', 'lift-cell'), bar = el('span', 'lift-bar'), fill = el('i', c.kept ? 'pos' : c.times < 1 ? 'neg' : 'muted')
    const mag = Math.min(48, Math.abs(c.times - 1) / maxL * 48)
    fill.style.width = Math.max(2, mag) + '%'; fill.style.left = (c.times < 1 ? 50 - mag : 50) + '%'
    bar.append(fill); barTd.append(bar)
    r.append(el('td', '', `${nice(c.family)} (${c.shape === 'aim' ? 'aimed' : 'placed'})`), el('td', '', `${sec(c.start)}–${sec(c.end)} s`), el('td', '', c.n.toLocaleString('en')), el('td', '', `${c.times.toFixed(2)}×`), barTd, el('td', '', `${c.low.toFixed(2)}–${c.high.toFixed(2)}`))
    b.append(r)
  }
  const head = el('thead'); head.append(h); t.append(head, b); const wrap = el('div', 'scroll'); wrap.tabIndex = 0; wrap.setAttribute('role', 'region'); wrap.setAttribute('aria-label', 'Every kind of use'); wrap.append(t); more.append(el('summary', '', 'All ability windows'), el('p', 'sub', '1.00× = same as dash. Bright rows pass multiple-testing.'), wrap); box.append(more); return box
}

export function drawUtility(box, file, C) {
  const { F, D } = C, map = C.shown(), M = D.maps[map], now = [F.team, map, F.side, F.agent].join('|'); if (now !== was) { if (was) sel = spot = ''; all = false; was = now }
  const again = () => { drawUtility(box, file, C); C.save() }
  if (!file) return box.replaceChildren(el('p', 'empty', file === undefined ? 'Loading repeated utility.' : 'Repeated utility has not been built yet. Run the season build again to add it. The rest of this page does not need it.'))
  const mine = file.groups.filter(g => g.team === F.team && g.map === map && (!F.side || g.side === F.side)), G = mine.filter(g => !F.agent || g.agent === F.agent)
  const top = [...scopeNote(F, { foe: 'opponent', player: 'player', weapon: 'weapon', patch: 'patch' })], who = F.agent ? ` by ${nice(F.agent)}` : ''
  if (!G.length) return box.replaceChildren(...top, nothing(C, file.groups.filter(g => !F.agent || g.agent === F.agent), `No cast${who} is repeated often enough on ${nice(map)}${F.side ? ' ' + side(F.side) : ''}. It takes the same ability, from the same 10 m area, in the same ten seconds, in 10 rounds across 3 matches.`))
  swap(box, [...top, ...(F.side ? [F.side] : ['att', 'def']).map(s => {
    const S = el('section', 'look'), v = G.filter(g => g.side === s).sort((a, b) => b.rounds - a.rounds || a.start - b.start), right = el('div'); S.dataset.side = s
    const h = el('h4', 'lead', nice(side(s))); S.append(h)
    if (!v.length) { S.append(el('p', 'empty', `No cast${who} is repeated often enough on ${side(s)}.`)); return S }
    h.append(el('small', '', `${v.length} repeated cast${v.length > 1 ? 's' : ''}`))
    const near = g => { const d = (M?.sites ?? []).map(([x, y]) => Math.hypot(g.origin[0] - x, g.origin[1] - y)), i = d.indexOf(Math.min(...d)); return d.length ? d[i] < 10 ? `beside plant area ${i + 1}` : `about ${Math.round(d[i] / 10) * 10} m from plant area ${i + 1}` : '' }
    const by = new Map(); for (const g of v) { const k = String(g.origin); by.has(k) ? by.get(k).push(g) : by.set(k, [g]) }
    const cells = [...by].map(([k, a]) => ({ origin: a[0].origin, n: a[0].rounds, on: spot === s + k || a.some(g => key(g) === sel), text: `${a.length > 1 ? `${a.length} repeated casts from here. Most used: ` : ''}${what(a[0])}, ${when(a[0])}, ${a[0].rounds} rounds, ${near(a[0])}`, pick: () => { spot = spot === s + k ? '' : s + k; sel = ''; again() } }))
    const both = (file.combos ?? []).filter(c => c.team === F.team && c.map === map && c.side === s && (!F.agent || [c.first.agent, c.then.agent].includes(F.agent))).sort((a, b) => b.rounds - a.rounds), duo = both.find(c => pair(c) === sel), two = c => `${nice(c.first.agent)}, ${nice(c.first.ability).toLowerCase()}, then ${nice(c.then.agent)}, ${nice(c.then.ability).toLowerCase()} ${sec(c.gap[0])} s later`
    if (duo) cells.splice(0, cells.length, ...(String(duo.first.origin) === String(duo.then.origin) ? [['1, 2', duo.first]] : [['1', duo.first], ['2', duo.then]]).map(([tag, c]) => ({ origin: c.origin, n: 1, tag, on: true, text: `${tag === '2' ? 'The second' : 'The first'}: ${what(c)}${tag === '1, 2' ? ', and the second from the same area' : ''}`, pick: () => { sel = ''; again() } })))
    if (M) S.append(plan(M, map, cells, duo ? two(duo) : '10 m cast zones (larger dot = more rds). Click a zone to filter.'))
    right.append(strip([...v.map(g => ({ id: key(g), from: g.time?.[1] ?? g.start, mid: g.time?.[0] ?? g.start + 5, to: g.time?.[2] ?? g.start + 10, on: key(g) === sel, text: `${what(g)}, usually at ${sec(g.time?.[0] ?? g.start + 5)} s, ${g.rounds} rounds`, pick: () => { spot = ''; all = true; sel = sel === key(g) ? '' : key(g); again() } }))], s), el('p', 'sub', 'Dot = median timing · Bar = middle 50% · Click to select.'))
    const here = spot.startsWith(s) ? v.filter(g => s + g.origin === spot) : v, show = all ? here : here.slice(0, 10), picked = here.find(g => key(g) === sel)
    right.append(C.table([['Cast'], ['Cast at'], ['Won'], ['Odds'], ['Per 100'], ['95% range', 'mid']], show.map(g => { const { value: m, low, high } = g.gain, c = el('span', '', what(g)); c.append(el('small', '', `${g.rounds} rds · ${g.matches} matches`), el('small', '', near(g)))
      return { id: key(g), on: key(g) === sel, mute: low <= 0 && high >= 0, go: () => { sel = sel === key(g) ? '' : key(g); again() }, cells: [c, when(g), pct(g.won), pct(g.odds), signed(m, 1), C.interval(m, 0, .4, false, low, high)] } })))
    if (here.length > 10) { const b = el('button', 'more', all ? 'Show top 10' : `Show all ${here.length}`); b.type = 'button'; b.onclick = () => { all = !all; again() }; right.append(b) }
    if (both.length) { right.append(el('h5', '', 'Combo pairs'), C.table([['First, then'], ['Cast at'], ['Won'], ['Odds'], ['Per 100'], ['95% range', 'mid']], both.map(c => { const { value: m, low, high } = c.gain, x = el('span', '', two(c)); x.append(el('small', '', `${c.rounds} rds · ${c.matches} matches · ${sec(c.gap[1])}–${sec(c.gap[2])} s gap`))
      return { id: pair(c), on: c === duo, mute: low <= 0 && high >= 0, go: () => { sel = c === duo ? '' : pair(c); spot = ''; again() }, cells: [x, `${sec(c.time[0])} s`, pct(c.won), pct(c.odds), signed(m, 1), C.interval(m, 0, .4, false, low, high)] } })), el('p', 'sub', `Pre-cast odds.${both.length > 1 ? ` ${both.length} pairs tested — single outliers can be noise.` : ''}`)) }
    if (duo) { const links = el('div', 'found'), of = (R, c, from, to) => R.events.find(e => e.kind === 'ability' && e.cast && e.ability === c.ability && R.players[e.actor]?.team === F.team && R.players[e.actor].agent === c.agent && e.t >= from && e.t <= to && inCell(M, e.cast, c.origin)); right.append(links)
      showRounds(links, C, s, inThreeD(C, s), R => { for (const e of R.events) if (e.kind === 'ability' && e === of(R, duo.first, e.t, e.t) && e.t >= duo.start && e.t < duo.start + 15) { const f = of(R, duo.then, e.t, Math.min(e.t + 6, duo.start + 14.99)); if (f) return { t: e.t, text: `${sec(f.t - e.t)} s apart, from ${Math.floor(e.t)} s` } } return null }, `with this pair: ${two(duo)}`)
    } else if (picked) { const links = el('div', 'found'); right.append(links)
      showRounds(links, C, s, inThreeD(C, s).filter(r => Object.entries(r.agents).some(([p, a]) => a === picked.agent && teamOf(D, r, p) === F.team)), R => { const e = R.events.find(e => e.kind === 'ability' && e.cast && e.ability === picked.ability && R.players[e.actor]?.team === F.team && R.players[e.actor].agent === picked.agent && e.t >= picked.start && e.t < picked.start + 10 && inCell(M, e.cast, picked.origin)); return e && { t: e.t, text: `cast at ${Math.floor(e.t)} s` } }, `with this cast: ${what(picked)}, ${when(picked)}`)
    } else right.append(el('p', 'sub hint', 'Select a cast to open its 3D rounds.'))
    S.append(right); return S
  }), ...(file.lift ? [lasting(file.lift, file.demo)] : [])])
}
