// The sums behind the matchup page: node --test tools/matchup.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { clashes, combine, operatorHabit, veto } from '../src/matchup.js'
import { tidy } from '../src/stats.js'

// A league of six teams. edge(team, side, map) moves a team's chance to win a round.
let seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647
function league({ matches = 12, rounds = 24, edge = () => 0 } = {}) {
  const T = ['1', '2', '3', '4', '5', '6'], R = []; let k = 0
  for (const map of ['a', 'b']) for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) for (let m = 0; m < Math.ceil(matches / 5); m++) { const sid = 's' + k++
    for (let n = 1; n <= rounds; n++) { const [att, def] = n <= rounds / 2 ? [T[i], T[j]] : [T[j], T[i]]; R.push({ sid, game: sid, n, map, att, def, p0: .5, won: rnd() < .5 + edge(att, 'att', map) - edge(def, 'def', map), rows: [], kills: [], agents: {} }) } }
  return tidy({ teams: Object.fromEntries(T.map(t => [t, 'T' + t])), rounds: R })
}
test('equal teams are too close to call', () => {
  let wrong = 0, seen = 0; for (let i = 0; i < 30; i++) for (const r of veto(league(), '1', '2')) { seen++; wrong += r.call === 'pick' || r.call === 'ban' }
  assert.equal(seen, 60); assert.ok(wrong <= 8, `${wrong} of ${seen} equal maps were called`)
})
test('a real difference is called on its own map, and turns around for the other team', () => {
  const D = league({ matches: 30, edge: (t, s, m) => m === 'a' ? t === '1' ? .2 : t === '2' ? -.2 : 0 : 0 }), find = (u, t) => veto(D, u, t).find(r => r.map === 'a'), x = find('1', '2'), y = find('2', '1')
  assert.equal(x.call, 'pick'); assert.equal(y.call, 'ban'); assert.ok(Math.abs(x.net.m + y.net.m) < 1e-9); assert.ok(Math.abs(x.net.half - y.net.half) < 1e-9)
  assert.ok(Math.abs(x.net.m - (x.attack.m + x.defence.m) / 2) < 1e-9)
})
test('small samples never get a call', () => {
  for (const r of veto(league({ matches: 5, rounds: 24, edge: t => t === '1' ? .4 : 0 }), '1', '2')) assert.equal(r.call, 'few')
})
test('a match both teams played in counts once', () => {
  const v = Array.from({ length: 200 }, (_, i) => ({ r: { sid: 'm' + i % 10 }, won: i % 10 < 5, p: .5 })), x = { v, n: 200, c: 10, m: 0, ref: 0 }
  const flip = { ...x, v: v.map(o => ({ ...o, won: !o.won })) }
  assert.ok(Math.abs(combine([{ x, w: 1 }, { x: flip, w: -1 }]).se - 2 * combine([{ x, w: 1 }]).se) < 1e-9) // the same evidence twice, not two samples
})
test('a clash needs a strength on one side and a weakness on the other', () => {
  const D = league({ matches: 30 }); for (const r of D.rounds) { const strong = r.att === '2' || r.def === '1', p = strong ? .85 : .5; r.won = rnd() < p
    r.rows.push(['att', 'after_plant', null, .5, 40, null, null], ['def', 'retake', null, .5, 40, null, null]) }
  const { list } = clashes(D, '1', '2', null); assert.equal(list[0].by, 'them'); assert.equal(list[0].hit.what, 'after_plant'); assert.equal(list[0].leak.what, 'retake'); assert.equal(list[0].sure, 'solid')
  assert.ok(list.every(x => x.hit.m > 0 && x.leak.m < 0)); assert.equal(clashes(league({ matches: 30 }), '1', '2', null).list.length, 0)
})
test('an old season without Operator groups still works', () => { assert.equal(operatorHabit(null, '1', 'def'), null); assert.equal(operatorHabit({ groups: [] }, '1', 'def'), null) })
