// The Operator tab: who starts rounds with one, how that goes, and where they hold.
import { el, nice, pct, side } from './util.js'
import { inCell, inThreeD, nothing, plan, scopeNote, showRounds, swap } from './planmap.js'

const RATES = [['equipped', 'Starts with it'], ['firstFightWon', 'First fight won'], ['died', 'Holder died'], ['traded', 'Death traded'], ['wonAfterDeath', 'Round won after that death']]
const who = {}, spot = {}; let asked = {}, was = ''

// The rate first, then its sample and range. Grey when the range is too wide to lean on.
function rate(q) {
  if (!q) { const s = el('span', 'rate weak', '–'); s.append(el('small', '', 'under 10')); return s }
  const weak = q.high - q.low > .3
  const s = el('span', weak ? 'rate weak' : 'rate', pct(q.value))
  const bar = el('span', 'rate-bar'); bar.setAttribute('aria-hidden', 'true')
  const fill = el('i', weak ? 'weak' : ''); fill.style.width = Math.max(2, Math.min(100, Math.round(q.value * 100))) + '%'
  bar.append(fill)
  s.append(bar, el('small', '', `${q.yes}/${q.n}`), el('small', '', q.yes === q.n ? 'all rds' : q.yes ? `${pct(q.low)}–${pct(q.high)}` : '0 rds'))
  return s
}

export function drawOperator(box, file, C) {
  const { F, D } = C, map = C.shown(), M = D.maps[map], now = [F.team, map, F.side, F.player].join('|'), again = () => drawOperator(box, file, C)
  if (now !== was) { for (const s of ['att', 'def']) { who[s] = F.player || ''; spot[s] = '' } asked = {}; was = now }
  if (!file) return box.replaceChildren(el('p', 'empty', file === undefined ? 'Loading Operator rounds.' : 'Operator rounds have not been built yet. Run the season build again to add them. The rest of this page does not need them.'))
  const G = file.groups.filter(g => g.team === F.team && g.map === map && (!F.side || g.side === F.side)), top = scopeNote(F, { foe: 'opponent', agent: 'agent', weapon: 'weapon', patch: 'patch' }), nm = p => p ? D.players[p]?.[0] ?? 'Unknown' : 'Whole team'
  if (!G.length) return box.replaceChildren(...top, nothing(C, file.groups, `Fewer than 10 rounds across 3 matches on ${nice(map)}${F.side ? ' ' + side(F.side) : ''}, so there is nothing to show.`))
  swap(box, [...top, ...(F.side ? [F.side] : ['att', 'def']).map(s => {
    const S = el('section', 'look'), v = G.filter(g => g.side === s && g.score === 'all'), team = v.find(g => !g.player), right = el('div'); S.dataset.side = s
    const h = el('h4', 'lead', nice(side(s))); S.append(h)
    const rows = v.filter(g => g.rates.equipped?.yes && (!F.player || g.player === F.player)).sort((a, b) => !!a.player - !!b.player || b.rates.equipped.yes - a.rates.equipped.yes)
    if (!rows.length) { const one = v.find(g => g.player === (F.player || null)), n = one?.rates.equipped?.n; S.append(el('p', 'empty', n ? `${F.player ? nm(F.player) : C.teamName(F.team)} started none of ${n} rounds on ${side(s)} with an Operator.` : `Fewer than 10 rounds across 3 matches on ${side(s)}.`)); return S }
    const only = rows.length === 2 && !rows[0].player && rows[0].rates.equipped.yes === rows[1].rates.equipped.yes; if (only) rows.shift() // one holder: the team line would repeat them
    const me = rows.find(g => (g.player ?? '') === who[s]) ?? rows[0], p = me.player ?? '', name = p ? nm(p) : C.teamName(F.team)
    if (team && !F.player) h.append(el('small', '', `an Operator in ${team.rates.equipped.yes} of ${team.rates.equipped.n} rounds`))
    const holds = me.holds.map(q => ({ origin: q.origin, n: q.yes, on: spot[s] === String(q.origin), text: `${name} here at 8 to 10 s in ${q.yes} of ${q.n} Operator rounds, ${pct(q.value)} (${pct(q.low)} to ${pct(q.high)})`, pick: () => { spot[s] = spot[s] === String(q.origin) ? '' : String(q.origin); asked[s] = true; again() } }))
    if (M) S.append(plan(M, map, holds, holds.length ? `8–10 s hold zones for ${name} (larger dot = more rds).` : `No repeated hold zone for ${name}.`))
    const label = g => { const b = el('span', '', nm(g.player)); if (only) b.append(el('small', '', 'sole holder')); return b }
    const head = [['', ''], ...RATES.map(([, t]) => [t])]
    right.append(C.table([['Player'], ...head.slice(1)], rows.map(g => ({ id: g.player || 'team', on: g === me, go: () => { who[s] = g.player ?? ''; spot[s] = ''; asked[s] = true; again() }, cells: [label(g), ...RATES.map(([k]) => rate(g.rates[k]))] })), 'rates'))
    right.append(el('h5', '', `${name} by score`), C.table([['Score'], ...head.slice(1)], ['tied', 'ahead', 'behind'].map(z => { const g = G.find(g => g.side === s && g.score === z && (g.player ?? '') === p); return { cells: [nice(z), ...RATES.map(([k]) => rate(g?.rates[k]))] } }), 'rates'))
    const B = (file.blueprint ?? []).filter(b => b.team === F.team && b.side === s), b = B.find(b => b.map === map), wide = B.find(b => !b.map)
    if (wide && !F.player) right.append(against(C, s, b, wide, M, asked, again))
    if (/^(stays|moves)$/.test(asked[s])) { const links = el('div', 'found'), stay = asked[s] === 'stays'; right.append(links)
      showRounds(links, C, s, inThreeD(C, s), (R, r) => { for (const id of Object.keys(R.players)) { if (R.players[id].team !== F.team || !R.players[id].items?.includes('operator') || r.kills.some(k => k[2] === id && k[0] <= 20)) continue
        const a = place(R.tracks[id], 9), z = place(R.tracks[id], 22); if (!a || !z) return null; const far = Math.hypot(a[0] - z[0], a[2] - z[2]); return far <= 10 === stay ? { t: stay ? 14 : 10, scout: `&scout=op&of=${F.team}`, text: `${nm(id)} ${stay ? 'stays within' : 'moves'} ${Math.round(far)} m` } : null } return null }, stay ? 'where the holder stays' : 'where the holder has moved')
    } else if (asked[s]) { const links = el('div', 'found'), o = spot[s] && holds.find(q => q.on)?.origin; right.append(links)
      const armed = (R, id) => R.players[id]?.team === F.team && (!p || id === p) && R.players[id].items?.includes('operator')
      showRounds(links, C, s, inThreeD(C, s).filter(r => !p || r.agents[p]), (R, r) => {
        const h = Object.keys(R.players).filter(id => armed(R, id) && (!o || [8, 9, 10].some(t => { const q = place(R.tracks[id], t); return q && inCell(M, q, o) }))); if (!h.length) return null
        const k = r.kills.find(k => h.includes(k[1]) || h.includes(k[2])), won = k && h.includes(k[1]), scout = `&scout=op&of=${F.team}`
        return o ? { t: 10, scout, text: `${nm(h[0])} here by 10 s` } : { t: k?.[0] ?? 0, scout, text: k ? `${nm(won ? k[1] : k[2])} ${won ? 'wins' : 'loses'} the first fight at ${Math.floor(k[0])} s` : `${nm(h[0])} has no fight` }
      }, o ? `where the replay puts ${p ? name : 'a holder'} in this area at 8 to 10 s` : `${p ? name + ' starts' : 'the team starts'} with an Operator`)
    } else right.append(el('p', 'sub hint', 'Select a player or zone to open 3D rounds.'))
    S.append(right); return S
  })])
}
// What to plan against it: when it comes out, whether the holder stays put, and what happens once the holder is dead.
const WHEN = [['full', 'Rich'], ['mid', 'Half'], ['low', 'Poor'], ['second', 'After pistol']]
function against(C, s, here, wide, M, asked, again) {
  const box = el('div', 'against'), some = k => here?.[k] ? [here[k], ''] : [wide[k], ' (all maps)'], ul = el('ul'), add = (...x) => { const li = el('li'); li.append(...x); ul.append(li) }
  const [q, on] = some('stays'), [f, off] = some('fall'), go = (k, t) => { const b = el('button', 'text', t); b.type = 'button'; b.setAttribute('aria-pressed', asked[s] === k); b.onclick = () => { asked[s] = asked[s] === k ? false : k; again() }; return b }
  box.append(el('h5', '', 'Counterplay profile')); const cols = WHEN.filter(([k]) => wide.start[k])
  if (cols.length) box.append(C.table([['Economy'], ...cols.map(([, t]) => [t])], [{ cells: [Object.assign(el('span', '', 'Starts with Op'), { title: '' }), ...cols.map(([k]) => rate(wide.start[k]))] }], 'rates'), el('p', 'sub', 'All maps · Rich ≥3.9k / Poor <2.5k on teammates.'))
  const agBar = (val, ref = null, lo = null, hi = null, tone = 'us') => {
    const tr = el('span', 'ag-bar'); tr.setAttribute('aria-hidden', 'true')
    const fl = el('i', tone); fl.style.width = Math.max(2, Math.min(100, Math.round(val * 100))) + '%'; tr.append(fl)
    if (lo != null && hi != null) {
      const ci = el('em', 'ag-ci'); ci.style.left = Math.max(0, Math.round(lo * 100)) + '%'; ci.style.width = Math.max(2, Math.round((hi - lo) * 100)) + '%'; tr.append(ci)
    }
    if (ref != null) { const tick = el('u'); tick.style.left = Math.max(1, Math.min(99, Math.round(ref * 100))) + '%'; tr.append(tick) }
    return tr
  }
  if (q) add(el('b', '', `Anchors 20–25s: ${pct(q.value)}`), agBar(q.value, null, q.low, q.high, 'us'), el('small', 'ag-meta', `${q.n} rds${on} · CI ${pct(q.low)}–${pct(q.high)}`), ...(here ? [' ', go('stays', 'Stays'), ' · ', go('moves', 'Moves')] : []))
  if (f) add(el('b', '', `Post-Op-death win: ${pct(f.won)}`), agBar(f.won, f.odds, null, null, f.won >= f.odds ? 'us' : 'lo'), el('small', 'ag-meta', `vs ${pct(f.odds)} odds · ${f.rounds} rds${off} · ${f.gain.high < 0 ? 'Vulnerable' : f.gain.low > 0 ? 'Resilient' : 'Within chance'}`))
  if (!q && !f) add('Too few Operator rounds to rate anchor/post-death behaviour.')
  box.append(ul); return box
}
// Where a player stands at time t, between the two nearest points of the track. Null before it starts or after it ends.
function place(T, t) {
  const i = T?.findIndex(q => q[0] >= t) ?? -1; if (i < 0) return null; const b = T[i], a = T[i - 1]; if (!a) return b[0] === t ? b.slice(1) : null
  const k = (t - a[0]) / (b[0] - a[0] || 1); return [1, 2, 3].map(j => a[j] + (b[j] - a[j]) * k)
}
