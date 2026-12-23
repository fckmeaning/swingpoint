// The numbers behind every finding, shared by the season page and the scouting brief.
const crit = m => 1.96 + 2.4 / Math.max(.2, m - 2) // close to Student for few matches
export function mean(v, cluster) { // whole matches stay together: rounds of one match are not independent
  const n = v.length; if (!n) return null
  const m = v.reduce((a, b) => a + b, 0) / n, g = new Map(); v.forEach((x, i) => g.set(cluster[i], (g.get(cluster[i]) || 0) + x - m))
  const c = g.size, se = c > 1 ? Math.sqrt([...g.values()].reduce((a, b) => a + b * b, 0) * c / (c - 1)) / n : Infinity, half = crit(c) * se
  return { m, n, c, se, ...range(m, se, c) }
}
// Half the 95% range, and how often chance alone would give a value this far from zero.
const range = (m, se, c) => ({ half: crit(c) * se, p: se > 0 ? 2 * (1 - cdf(Math.abs(m / se) * 1.96 / crit(c))) : 1 })
const cdf = z => { const t = 1 / (1 + .2316419 * z), d = .3989423 * Math.exp(-z * z / 2); return 1 - d * t * (.3193815 + t * (-.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))) }
const inScope = (F, r, s) => (!F.map || r.map === F.map) && (!F.side || s === F.side) && (!F.patch || r.patch === F.patch)

// F: { team, map, side, foe, agent, player, patch }. Empty means any.
export function gather(D, F) {
  const mine = new Map(), peers = new Map(), rounds = [], kills = []
  for (const r of D.rounds) for (const s of ['att', 'def']) {
    if (!inScope(F, r, s)) continue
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
      const total = all.reduce((a, x) => a + x.yes, 0) / (all.length || 1), usual = x => base[x.r.map]?.[1] >= 20 ? base[x.r.map][0] / base[x.r.map][1] : total, sid = x => x.r.sid
      const q = mean(v.map(x => x.yes - usual(x)), v.map(sid)), o = mean(all.map(x => x.yes - usual(x)), all.map(sid)), flagged = v.filter(x => x.yes), rate = flagged.length / v.length
      // The other teams' average is uncertain too, and a team that never does it has no spread of its own: 0 of 170 is not proof of 0%.
      const near = (flagged.length + 1) / (v.length + 2); q.se = Math.hypot(Math.max(q.se, Math.sqrt(near * (1 - near) / v.length)), o?.se ?? 0); Object.assign(q, range(q.m, q.se, q.c))
      habits.push({ key, what, s, v: flagged, not: v.filter(x => !x.yes), ...q, rate, peers: rate - q.m, price: D.price.find(p => p.what === what && p.side === s) }) } }
  return { rounds, kills, results, habits }
}

// Which results stand out from chance, allowing for how many were checked.
export function findings(G) {
  const tests = [...G.results.map(x => ({ ...x, kind: 'result' })), ...G.habits.map(x => ({ ...x, kind: 'habit' }))].filter(x => x.n >= 25 && x.c >= 6).sort((a, b) => a.p - b.p)
  let last = -1; tests.forEach((x, i) => { if (x.p <= .1 * (i + 1) / tests.length) last = i }) // at most about one in ten of these is luck
  tests.forEach((x, i) => { x.solid = i <= last })
  // a solid result first, then a habit with a proven price, then the rest; weak leads only to fill the list
  const score = x => (x.solid ? 4 : 0) + (x.kind === 'result' ? 1 : 0) + (x.kind === 'habit' && x.price?.confirmed ? 2 : 0) - x.p
  const keep = tests.filter(x => x.solid || x.p < .05), twin = { spread_25: 'grouped_25' } // two ways to say one thing: show one
  return { tried: tests.length, list: keep.filter(x => !keep.some(y => y.what === twin[x.what])).sort((a, b) => score(b) - score(a)).slice(0, 7), weak: tests.filter(x => x.kind === 'result' && x.m < 0 && !x.solid && x.p >= .05 && x.p < .35).sort((a, b) => a.m - b.m).slice(0, 2) }
}
