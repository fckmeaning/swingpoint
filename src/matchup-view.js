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
  const title = el('h3', '', `Maps: ${U} vs ${T}`), why = el('p', 'mu-note', `${U} edge per 100 vs odds · click a map to switch.`)
  const method = el('details', 'method-note'); method.append(el('summary', '', 'Method'), el('p', '', `Compares both teams' side edge vs odds minus league average. ${DEMO ? 'Demo odds omit team strength, so edge includes overall skill.' : 'Odds already include overall team strength, isolating map fit.'} A lean requires ≥25 rds in ≥6 matches per side and clearing a multiple-map check.`))
  const max = Math.max(.15, ...rated.map(r => Math.abs(r.net.m) + r.net.half)), t = el('table', 'veto'), head = el('tr'), body = el('tbody')
  t.append(Object.assign(el('caption', '', `Edge per map for ${U} against ${T}`))); for (const h of ['Map', 'We attack', 'We defend', 'Both sides', '95% range', 'Call']) { const c = el('th', '', h); c.scope = 'col'; head.append(c) } const th = el('thead'); th.append(head); t.append(th, body)
  for (const r of rows) { const tr = el('tr', r.map === C.map ? 'on' : ''), cell = (label, x) => { const c = el('td'); c.dataset.label = label; c.append(x); tr.append(c); return c }
    const go = el('button', 'name', nice(r.map)); go.type = 'button'; go.dataset.key = 'map-' + r.map; go.title = `Show ${nice(r.map)}`; go.onclick = () => C.goMap(r.map); const first = cell('Map', go)
    if (!r.net) { first.append(el('small', '', r.least ? `≤${r.least} rds (${r.matches} matches) on one side` : 'unplayed by one team')); const c = cell('', el('span', 'call', CALL.few)); c.colSpan = 5; tr.classList.add('mute') }
    else { first.append(el('small', '', `${r.rounds[0]}/${r.rounds[1]} rds · ${r.matches[0]}/${r.matches[1]} matches`)); cell('We attack', signed(r.attack.m)).title = `Range ${range(r.attack)}`; cell('We defend', signed(r.defence.m)).title = `Range ${range(r.defence)}`; cell('Both sides', el('b', '', signed(r.net.m))); const c = cell('95% range', bar(r.net, max)); c.className = 'ci'; c.append(el('small', '', range(r.net))); cell('Call', el('span', 'call ' + r.call, CALL[r.call])) }
    body.append(tr) }
  const said = el('p', 'mu-note', !rated.length ? 'No map meets the 25-round / 6-match threshold on both sides.' : called.length ? `${called.length} of ${rated.length} rated maps show a statistical lean.` : `All ${rated.length} rated maps are within chance — pick on comfort & prep.`)
  const meet = el('ol', 'meet'), h2 = el('h3', '', 'Strength vs weakness clashes')
  for (const x of list) { const li = el('li'), mine = x.by === 'us', [a, b] = x.words, h = el('h4', '', `${mine ? 'Our' : 'Their'} ${a} vs ${mine ? 'their' : 'our'} ${b}`), tag = el('span', x.sure === 'solid' ? 'tag solid' : 'tag', SURE[x.sure]); h.append(' ', tag); li.append(h)
    for (const [f, who] of [[x.hit, mine ? U : T], [x.leak, mine ? T : U]]) {
      const p = el('p'); p.append(el('b', '', who), ` ${say(f)} `, el('small', '', `${f.n} rds · ${f.c}m · CI ${range(f)}${f.solid ? '' : ' (lead)'}`))
      const v = proof(f, C.have, 2); if (v.length) { p.append(' · '); v.forEach((o, i) => { const l = el('a', '', `${day(o.r.date)} R${o.r.n}`); l.href = C.round(o, f.s); p.append(i ? ' ' : '', l) }) }
      li.append(p)
    }
    const vis = el('div', 'clash-vis'); vis.setAttribute('aria-hidden', 'true')
    const cvRow = (lbl, val, ref, pos) => {
      const r = el('span', 'cv-row'), tr = el('span', 'cv-tr'), fl = el('i', pos ? 'pos' : 'neg'), u = el('u')
      fl.style.width = Math.max(2, Math.min(100, Math.round(val * 100))) + '%'
      u.style.left = Math.max(1, Math.min(99, Math.round(ref * 100))) + '%'
      tr.append(fl, u); r.append(el('span', 'cv-lbl', lbl), tr, el('b', '', pct(val))); return r
    }
    const hitVal = x.hit.kind === 'result' ? x.hit.won : x.hit.rate, hitRef = x.hit.kind === 'result' ? x.hit.odds : x.hit.peers
    const leakVal = x.leak.kind === 'result' ? x.leak.won : x.leak.rate, leakRef = x.leak.kind === 'result' ? x.leak.odds : x.leak.peers
    vis.append(cvRow(mine ? 'US' : 'FOE', hitVal, hitRef, x.hit.m >= 0), cvRow(mine ? 'FOE' : 'US', leakVal, leakRef, x.leak.m >= 0))
    li.append(vis)
    const theirs = mine ? x.leak : x.hit, tip = drill(theirs.what, theirs.m); if (tip) { const p = el('p', 'drill'); p.append(el('b', '', 'Practise: '), tip); li.append(p) } meet.append(li) }
  box.replaceChildren(title, why, method, t, said, h2, ...list.length ? [el('p', 'mu-note', `${tried} checks across all maps · Solid clears multiple-testing.`), meet] : [el('p', 'mu-note', `${tried} checks run — no clear strength-vs-weakness clash found.`)])
}
const say = f => f.kind === 'result' ? `win ${pct(f.won)} (${side(f.s)} ${name(f.what).toLowerCase()} vs ${pct(f.odds)} odds).` : f.what === 'operator' ? `start ${pct(f.rate)} of ${side(f.s)} rds with Op (peers ${pct(f.peers)}).` : `${side(f.s)} ${name(f.what).toLowerCase()}: ${pct(f.rate)} (peers ${pct(f.peers)}).`
