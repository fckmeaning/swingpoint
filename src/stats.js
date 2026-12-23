// The numbers behind every finding, shared by the season page and the scouting brief.
const crit = m => 1.96 + 2.4 / Math.max(.2, m - 2) // close to Student for few matches
export function mean(v, cluster) { // whole matches stay together: rounds of one match are not independent
  const n = v.length; if (!n) return null
  const m = v.reduce((a, b) => a + b, 0) / n, g = new Map(); v.forEach((x, i) => g.set(cluster[i], (g.get(cluster[i]) || 0) + x - m))
  const c = g.size, se = c > 1 ? Math.sqrt([...g.values()].reduce((a, b) => a + b * b, 0) * c / (c - 1)) / n : Infinity, half = crit(c) * se
  return { m, n, c, se, ...range(m, se, c) }
}
// Half the 95% range, and how often chance alone would give a value this far from zero.
export const range = (m, se, c) => ({ half: crit(c) * se, p: se > 0 && c > 1 ? tail(Math.abs(m / se), c - 1) : 1 })
// Both tails of Student's t for a whole number of degrees of freedom. The normal curve calls rare values too often with few matches.
export function tail(t, df) {
  const a = Math.atan(t / Math.sqrt(df)), c = Math.cos(a), odd = df % 2; let term = odd ? c : 1, sum = df === 1 ? 0 : term
  for (let k = odd ? 3 : 2; k < df; k += 2) sum += term *= (k - 1) / k * c * c
  return Math.max(0, 1 - (odd ? 2 / Math.PI * (a + Math.sin(a) * sum) : Math.sin(a) * sum))
}
// A player's team in one round: `was` keeps the rounds played before a transfer.
export const teamOf = (D, r, p) => r.was?.[p] ?? D.players[p]?.[1]
const inScope = (F, r, s) => (!F.map || r.map === F.map) && (!F.side || s === F.side) && (!F.patch || r.patch === F.patch)

// F: { team, map, side, foe, agent, player, patch }. Empty means any.
export function gather(D, F) {
  const mine = new Map(), peers = new Map(), rounds = [], kills = []
  for (const r of D.rounds) for (const s of ['att', 'def']) {
    if (!inScope(F, r, s)) continue
    const t = r[s], foe = s === 'att' ? r.def : r.att, own = t === F.team
    if (own && (F.foe && foe !== F.foe || F.agent && !Object.entries(r.agents).some(([p, a]) => a === F.agent && teamOf(D, r, p) === t && (!F.player || p === F.player)) || F.player && !r.agents[F.player])) continue
    if (own) { const won = r.won === (s === 'att'); rounds.push({ r, s, won }); for (const k of r.kills) kills.push({ r, s, k }) }
    for (const x of r.rows) { if (x[0] !== s) continue
      const key = x[1] + '|' + s, M = own ? mine : peers; let a = M.get(key); if (!a) M.set(key, a = [])
      a.push({ r, s, yes: x[2], p: x[3], t: x[4], at: x[5], who: x[6], won: r.won === (s === 'att') }) }
  }
  // every map and side as a whole, from the odds before the round starts
  if (!F.map) for (const { r, s, won } of rounds) { const key = `map:${r.map}|${s}`; let a = mine.get(key); if (!a) mine.set(key, a = []); a.push({ r, s, yes: null, p: s === 'att' ? r.p0 : 1 - r.p0, t: 0, at: null, won }) }
  const results = [], habits = []
  for (const [key, v] of mine) { const [what, s] = key.split('|'), yes = v[0].yes !== null
    if (!yes) { const q = mean(v.map(x => x.won - x.p), v.map(x => x.r.sid)); let odds = v.reduce((a, x) => a + x.p, 0) / v.length
      // What every other team gains in the same situation belongs to the situation, or to the odds, and not to this team.
      const own = new Set(v.map(x => x.r.sid)), others = (what.startsWith('map:') ? D.rounds.filter(r => r[s] !== F.team && 'map:' + r.map === what && (!F.patch || r.patch === F.patch)).map(r => ({ r, won: r.won === (s === 'att'), p: s === 'att' ? r.p0 : 1 - r.p0 })) : peers.get(key) ?? []).filter(x => !own.has(x.r.sid)), u = mean(others.map(x => x.won - x.p), others.map(x => x.r.sid))
      q.ref = 0; if (u?.c >= 6) { q.ref = u.se; q.m -= u.m; odds += u.m; q.se = Math.hypot(q.se, u.se); Object.assign(q, range(q.m, q.se, q.c)) }
      results.push({ key, what, s, v, ...q, won: v.filter(x => x.won).length / v.length, odds }) }
    else { const base = {}, all = peers.get(key) || []; for (const x of all) { const b = base[x.r.map] ??= [0, 0]; b[0] += x.yes; b[1]++ }
      const total = all.reduce((a, x) => a + x.yes, 0) / (all.length || 1), usual = x => base[x.r.map]?.[1] >= 20 ? base[x.r.map][0] / base[x.r.map][1] : total, sid = x => x.r.sid
      const q = mean(v.map(x => x.yes - usual(x)), v.map(sid)), o = mean(all.map(x => x.yes - usual(x)), all.map(sid)), flagged = v.filter(x => x.yes), rate = flagged.length / v.length
      // The other teams' average is uncertain too, and a team that never does it has no spread of its own: 0 of 170 is not proof of 0%.
      const near = (flagged.length + 1) / (v.length + 2); q.se = Math.hypot(Math.max(q.se, Math.sqrt(near * (1 - near) / v.length)), o?.se ?? 0); Object.assign(q, range(q.m, q.se, q.c))
      habits.push({ key, what, s, v: flagged, not: v.filter(x => !x.yes), ...q, rate, peers: rate - q.m, price: D.price.find(p => p.what === what && p.side === s) }) } }
  return { rounds, kills, results, habits }
}

export const enough = x => x.n >= 25 && x.c >= 6
// Benjamini and Hochberg: marks what holds up when all of these are judged together. At most about one in ten marked ones is luck.
export function prove(tests) {
  tests.sort((a, b) => a.p - b.p); let last = -1; tests.forEach((x, i) => { if (x.p <= .1 * (i + 1) / tests.length) last = i })
  tests.forEach((x, i) => { x.solid = i <= last }); return tests
}
// Rounds that show a finding best, from different matches where possible, and only ones that open in 3D.
export function proof(x, have, n = 3) {
  const gun = o => x.what === 'pistol' || o.r.n !== 1 && o.r.n !== 13, habit = x.kind === 'habit', strong = habit || x.m > 0, seen = new Set(), from = habit && x.m < 0 ? x.not : x.v
  const v = from.filter(o => have.has(o.r.id) && (habit || o.won === strong)).sort((a, b) => strong ? a.p - b.p : b.p - a.p)
  v.sort((a, b) => gun(b) - gun(a)) // pistol rounds only when there is nothing else, unless they are the point
  const once = v.filter(o => !seen.has(o.r.id) && seen.add(o.r.id)), games = new Set(), spread = once.filter(o => !games.has(o.r.sid) && games.add(o.r.sid))
  return [...spread, ...once.filter(o => !spread.includes(o))].slice(0, n)
}
// Which results stand out from chance, allowing for how many were checked. Everything a page may show is judged together:
// wide is a second, broader look (the brief adds all maps to one map), and its results carry wide: true.
export function findings(G, wide) {
  const all = (X, more) => [...X.results.map(x => ({ ...x, ...more, kind: 'result' })), ...X.habits.map(x => ({ ...x, ...more, kind: 'habit' }))]
  const tests = [...all(G), ...wide ? all(wide, { wide: true }).filter(x => !x.what.startsWith('map:')) : []].filter(enough)
  prove(tests)
  // a solid result first, then a habit with a proven price, then the rest; weak leads only to fill the list
  const score = x => (x.solid ? 4 : 0) + (x.kind === 'result' ? 1 : 0) + (x.kind === 'habit' && x.price?.confirmed ? 2 : 0) - x.p - (x.wide ? .5 : 0)
  const same = x => (x.what === 'spread_25' ? 'grouped_25' : x.what) + x.s, seen = new Set() // one thing said two ways, or seen on one map and on all: the stronger one is shown
  const list = tests.filter(x => x.solid || x.p < .05 && !x.wide).sort((a, b) => b.solid - a.solid || !!a.wide - !!b.wide || a.p - b.p).filter(x => !seen.has(same(x)) && seen.add(same(x)))
  return { tried: tests.length, list: list.sort((a, b) => score(b) - score(a)).slice(0, 7), weak: tests.filter(x => x.kind === 'result' && x.m < 0 && !x.solid && x.p >= .05 && x.p < .35).sort((a, b) => a.m - b.m).slice(0, 2) }
}

// Fills what an older or partial season file may leave out, so that a gap costs a detail and not the page.
export function tidy(D) {
  D.price ??= []; D.maps ??= {}; D.players ??= {}
  for (const r of D.rounds) {
    r.seen ??= {}; r.rows ??= []; r.kills ??= []; r.agents ??= {}; r.att = String(r.att); r.def = String(r.def)
    for (const p of [...Object.keys(r.agents), ...r.kills.flatMap(k => [k[1], k[2]])]) if (p != null) D.players[p] ??= ['Unknown', null]
  }
  return D
}
