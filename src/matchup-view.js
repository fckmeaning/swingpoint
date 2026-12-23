// Draws the matchup of two teams: the map veto and the meetings of strength and weakness. Used by the brief and the season page.
import './matchup.css'
import { drill } from './advice.js'
import { DEMO } from './home.js'
import { clashes, veto } from './matchup.js'
import { proof } from './stats.js'
import { day, el, nice, pct, side, signed, svg } from './util.js'
import { name } from './words.js'

const CALL = { pick: 'Lean pick', ban: 'Lean ban', close: 'Too close to call', few: 'Too few rounds' }, SURE = { solid: 'Both sides solid', half: 'One side solid', lead: 'Lead, not proven' }
const range = x => `${signed(x.m - x.half)} to ${signed(x.m + x.half)}`
function bar({ m, half }, max) { // the value and its range around zero
  const x = v => 50 + Math.max(-49, Math.min(49, v / max * 50)) + '%', on = Math.abs(m) > half, s = svg('svg', { role: 'img', class: on ? m > 0 ? 'up' : 'down' : '', 'aria-label': `${signed(m)} per 100, range ${signed(m - half)} to ${signed(m + half)}` })
  s.append(svg('line', { class: 'zero', x1: '50%', x2: '50%', y1: 0, y2: 24 }), svg('line', { x1: x(m - half), x2: x(m + half), y1: 12, y2: 12, 'stroke-width': 2 }), svg('circle', { cx: x(m), cy: 12, r: 5 })); return s
}
// C: { D, us, them, operator, have, name(team), map, goMap(map), round(o, s) -> address }
export function drawMatchup(box, C) {
  const { D, us, them } = C, U = C.name(us), T = C.name(them), rows = veto(D, us, them), { tried, list } = clashes(D, us, them, C.operator), rated = rows.filter(r => r.net), called = rated.filter(r => r.call !== 'close')
  const title = el('h3', '', `Maps: ${U} against ${T}`), why = el('p', 'mu-note', `Each number is ${U}'s edge in rounds per 100. It compares how both teams do on that side of the map against the odds, after taking off what all other teams gain there. ${DEMO ? 'The odds in this demo do not know how strong a team is, so the edge includes that.' : 'The odds already count overall team strength, so this shows which maps suit you better than your level does.'}`)
  const max = Math.max(.15, ...rated.map(r => Math.abs(r.net.m) + r.net.half)), t = el('table', 'veto'), head = el('tr'), body = el('tbody')
  t.append(Object.assign(el('caption', '', `Edge per map for ${U} against ${T}`))); for (const h of ['Map', 'We attack', 'We defend', 'Both sides', '95% range', 'Call']) { const c = el('th', '', h); c.scope = 'col'; head.append(c) } const th = el('thead'); th.append(head); t.append(th, body)
  for (const r of rows) { const tr = el('tr', r.map === C.map ? 'on' : ''), cell = (label, x) => { const c = el('td'); c.dataset.label = label; c.append(x); tr.append(c); return c }
    const go = el('button', 'name', nice(r.map)); go.type = 'button'; go.dataset.key = 'map-' + r.map; go.title = `Show ${nice(r.map)}`; go.onclick = () => C.goMap(r.map); const first = cell('Map', go)
    if (!r.net) { first.append(el('small', '', r.least ? `at most ${r.least} rounds in ${r.matches} matches for one side` : 'one team has not played it')); const c = cell('', el('span', 'call', CALL.few)); c.colSpan = 5; tr.classList.add('mute') }
    else { first.append(el('small', '', `${r.rounds[0]} and ${r.rounds[1]} rounds, ${r.matches[0]} and ${r.matches[1]} matches`)); cell('We attack', signed(r.attack.m)).title = `Range ${range(r.attack)}`; cell('We defend', signed(r.defence.m)).title = `Range ${range(r.defence)}`; cell('Both sides', el('b', '', signed(r.net.m))); const c = cell('95% range', bar(r.net, max)); c.className = 'ci'; c.append(el('small', '', range(r.net))); cell('Call', el('span', 'call ' + r.call, CALL[r.call])) }
    body.append(tr) }
  const said = el('p', 'mu-note', !rated.length ? 'No map has 25 rounds in 6 matches on each side for both teams, so there is no call to make.' : called.length ? `A lean means the whole range is on one side of zero and the map passes a test that allows for all ${rated.length} maps rated. Weigh it with comfort and picks.` : `None of the ${rated.length} maps rated differs clearly from even. Pick on comfort and preparation, not on these numbers.`)
  const meet = el('ol', 'meet'), h2 = el('h3', '', 'Where one side\'s strength meets the other\'s weakness')
  for (const x of list) { const li = el('li'), mine = x.by === 'us', [a, b] = x.words, h = el('h4', '', `${mine ? 'Our' : 'Their'} ${a} against ${mine ? 'their' : 'our'} ${b}`), tag = el('span', x.sure === 'solid' ? 'tag solid' : 'tag', SURE[x.sure]); h.append(' ', tag); li.append(h)
    for (const [f, who, t] of [[x.hit, mine ? U : T, 'hit'], [x.leak, mine ? T : U, 'leak']]) { const p = el('p'); p.append(el('b', '', who), ` ${say(f)} `, el('small', '', `${f.n} ${f.what === 'operator' ? 'rounds' : 'counted'}, ${f.c} matches, range ${range(f)}${f.solid ? '' : ', not proven alone'}.`))
      const v = proof(f, C.have, 2); if (v.length) { p.append(' Watch: '); v.forEach((o, i) => { const l = el('a', '', `${day(o.r.date)}, round ${o.r.n}`); l.href = C.round(o, f.s); p.append(i ? '; ' : '', l) }) } li.append(p) }
    const theirs = mine ? x.leak : x.hit, tip = drill(theirs.what, theirs.m); if (tip) { const p = el('p', 'drill'); p.append(el('b', '', 'Practise: '), tip); li.append(p) } meet.append(li) }
  box.replaceChildren(title, why, t, said, h2, ...list.length ? [el('p', 'mu-note', `Out of ${tried} things checked for both teams, on all maps. "Solid" passes a test that allows for all of them.`), meet] : [el('p', 'mu-note', `Of the ${tried} things checked for both teams, no strength of one side lines up with a weakness of the other clearly enough to plan around.`)])
}
const say = f => f.kind === 'result' ? `win ${pct(f.won)} on ${side(f.s)}, ${name(f.what).toLowerCase()}, where the odds say ${pct(f.odds)}.` : f.what === 'operator' ? `start ${pct(f.rate)} of ${side(f.s)} rounds with an Operator, other teams ${pct(f.peers)}.` : `on ${side(f.s)}: ${name(f.what).toLowerCase()} in ${pct(f.rate)}, other teams ${pct(f.peers)}.`
