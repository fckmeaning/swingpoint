// The Utility tab: abilities a team keeps casting from the same place at the same time.
import { el, nice, pct, side, signed } from './util.js'
import { teamOf } from './stats.js'
import { inCell, inThreeD, nothing, plan, scopeNote, showRounds, swap } from './planmap.js'

const key = g => [g.side, g.agent, g.ability, g.origin, g.start].join('|'), when = g => `${g.start} to ${g.start + 10} s`, what = g => `${nice(g.agent)}, ${nice(g.ability)}`
let sel = '', spot = '', all = false, was = ''

export const chosen = () => sel, choose = k => { sel = k } // kept in the page's address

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
    if (M) S.append(plan(M, map, cells, 'Squares are the 10 m areas they cast from. A bigger disc means more rounds. Choose one to see only its casts.'))
    const here = spot.startsWith(s) ? v.filter(g => s + g.origin === spot) : v, show = all ? here : here.slice(0, 10), picked = here.find(g => key(g) === sel)
    right.append(C.table([['Cast'], ['Cast at'], ['Won'], ['Odds'], ['Per 100'], ['95% range', 'mid']], show.map(g => { const { value: m, low, high } = g.gain, c = el('span', '', what(g)); c.append(el('small', '', `${g.rounds} rounds, ${g.matches} matches`), el('small', '', near(g)))
      return { id: key(g), on: key(g) === sel, mute: low <= 0 && high >= 0, go: () => { sel = sel === key(g) ? '' : key(g); again() }, cells: [c, when(g), pct(g.won), pct(g.odds), signed(m, 1), C.interval(m, 0, .4, false, low, high)] } })))
    if (here.length > 10) { const b = el('button', 'more', all ? 'Show the 10 most used' : `Show all ${here.length}`); b.type = 'button'; b.onclick = () => { all = !all; again() }; right.append(b) }
    if (picked) { const links = el('div', 'found'); right.append(links)
      showRounds(links, C, s, inThreeD(C, s).filter(r => Object.entries(r.agents).some(([p, a]) => a === picked.agent && teamOf(D, r, p) === F.team)), R => { const e = R.events.find(e => e.kind === 'ability' && e.cast && e.ability === picked.ability && R.players[e.actor]?.team === F.team && R.players[e.actor].agent === picked.agent && e.t >= picked.start && e.t < picked.start + 10 && inCell(M, e.cast, picked.origin)); return e && { t: e.t, text: `cast at ${Math.floor(e.t)} s` } }, `with this cast: ${what(picked)}, ${when(picked)}`)
    } else right.append(el('p', 'sub hint', 'Choose a cast to open its rounds in 3D.'))
    S.append(right); return S
  })])
}
