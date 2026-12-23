// Us against them: which maps to pick or leave, and where one team's proven strength meets the other's proven weakness.
// Only sums over the season rows. The pages draw it with matchup-view.js.
import { enough, gather, prove, range } from './stats.js'

const other = s => s === 'att' ? 'def' : 'att'
const seasons = new WeakMap() // reading a season for one team takes a moment, so keep it
export function season(D, team) { let m = seasons.get(D); if (!m) seasons.set(D, m = new Map()); if (!m.has(team)) m.set(team, gather(D, { team })); return m.get(team) }

// A weighted sum of findings with one 95% range. Whole matches stay together over all parts, so a match
// both teams played in, or both halves of one match, is not counted as separate evidence.
export function combine(parts) {
  const g = new Map(); let m = 0, extra = 0
  for (const { x, w } of parts) { const raw = x.v.reduce((a, o) => a + o.won - o.p, 0) / x.n; m += w * x.m; extra += (w * x.ref) ** 2
    for (const o of x.v) g.set(o.r.sid, (g.get(o.r.sid) || 0) + w * (o.won - o.p - raw) / x.n) }
  const k = g.size, se = k > 1 ? Math.sqrt([...g.values()].reduce((a, b) => a + b * b, 0) * k / (k - 1) + extra) : Infinity, c = Math.min(...parts.map(p => p.x.c))
  return { m, se, c, n: parts.reduce((a, p) => a + p.x.n, 0), ...range(m, se, c) }
}

// Every map either team played. A side of a map is that team's result against the odds, minus what all other teams gain there.
export function veto(D, us, them) {
  const A = season(D, us), B = season(D, them), side = (G, map, s) => G.results.find(x => x.key === `map:${map}|${s}`)
  const maps = [...new Set([...A.results, ...B.results].filter(x => x.what.startsWith('map:')).map(x => x.what.slice(4)))]
  const rows = maps.map(map => {
    const ua = side(A, map, 'att'), ud = side(A, map, 'def'), ta = side(B, map, 'att'), td = side(B, map, 'def'), all = [ua, ud, ta, td]
    if (!all.every(x => x && enough(x))) return { map, call: 'few', least: Math.min(...all.map(x => x?.n ?? 0)), matches: Math.min(...all.map(x => x?.c ?? 0)) }
    return { map, attack: combine([{ x: ua, w: 1 }, { x: td, w: -1 }]), defence: combine([{ x: ud, w: 1 }, { x: ta, w: -1 }]),
      net: combine([{ x: ua, w: .5 }, { x: td, w: -.5 }, { x: ud, w: .5 }, { x: ta, w: -.5 }]), rounds: [ua.n + ud.n, ta.n + td.n], matches: [Math.max(ua.c, ud.c), Math.max(ta.c, td.c)] }
  })
  prove(rows.filter(r => r.net).map(r => r.net))
  // The range has to clear zero, and the map has to survive the test that allows for all the maps looked at.
  for (const r of rows) if (r.net) r.call = r.net.solid && Math.abs(r.net.m) > r.net.half ? r.net.m > 0 ? 'pick' : 'ban' : 'close'
  return rows.sort((a, b) => (b.net?.m ?? -9) - (a.net?.m ?? -9) || (a.map < b.map ? -1 : 1))
}

// What meets what: [what one side does, the other side's answer to it, how to say both]. Sides that attack first where it matters.
const MEET = [
  ['after_plant', 'retake', ['att'], 'play after the plant', 'retake'], ['up_first', 'down_first', ['att', 'def'], 'play with a player ahead', 'play a player down'],
  ['pistol', 'pistol', ['att', 'def'], 'pistol rounds', 'pistol rounds'], ['full_buy', 'full_buy', ['att', 'def'], 'full buys', 'full buys'], ['versus_eco', 'eco', ['att', 'def'], 'rounds against a save', 'saves']]
// A habit that is a leak, and what punishes it. how: 1 when doing it more often than others is what counts, -1 when less often.
const PUNISH = [
  ['empty_site_15', 'def', 'rush', 1, 'fast hits', 'plant area left empty early'], ['retake_alone', 'def', 'after_plant', 1, 'play after the plant', 'lone retake fights'], ['dry_retake', 'def', 'after_plant', 1, 'play after the plant', 'retakes without abilities'],
  ['stack_25', 'def', 'split_hit', 1, 'hits from two sides', 'early stacks'], ['few_at_plant', 'att', 'retake', 1, 'retake', 'thin cover on the plant'], ['first_death_alone', 'def', 'up_first', 1, 'play with a player ahead', 'lone first losses'],
  ['first_death_alone', 'att', 'up_first', 1, 'play with a player ahead', 'lone first losses'], ['dry_contact', 'att', 'operator', 1, 'Operator', 'first fights without abilities']]

// How often a team starts with an Operator, against every other team on the same maps. Ranges per map already keep matches together.
export function operatorHabit(file, team, s) {
  const G = (file?.groups ?? []).filter(g => g.side === s && g.score === 'all' && !g.player && g.rates.equipped), mine = G.filter(g => g.team === team); if (!mine.length) return null
  let n = 0, yes = 0, m = 0, v = 0, c = 0; for (const g of mine) n += g.rates.equipped.n
  for (const g of mine) { const e = g.rates.equipped, rest = G.filter(o => o.map === g.map && o.team !== team).map(o => o.rates.equipped), N = rest.reduce((a, r) => a + r.n, 0); if (N < 50) return null
    const usual = rest.reduce((a, r) => a + r.yes, 0) / N, crit = 1.96 + 2.4 / Math.max(.2, e.matches - 2), w = e.n / n; yes += e.yes; c += e.matches; m += w * (e.yes / e.n - usual); v += (w * (e.high - e.low) / 2 / crit) ** 2 + w * w * usual * (1 - usual) / N }
  const se = Math.sqrt(v); return { key: 'operator|' + s, what: 'operator', s, kind: 'habit', n, c, m, se, rate: yes / n, peers: yes / n - m, v: [], not: [], ...range(m, se, c) }
}

// The meetings that matter most. sure: 'solid' both sides hold up, 'half' one does, 'lead' both only on their own.
export function clashes(D, us, them, operator) {
  const facts = {}, teams = { us, them }
  for (const w in teams) { const G = season(D, teams[w]), op = ['att', 'def'].map(s => operatorHabit(operator, teams[w], s)).filter(Boolean)
    facts[w] = new Map([...G.results.filter(x => !x.what.startsWith('map:')).map(x => ({ ...x, kind: 'result' })), ...G.habits.map(x => ({ ...x, kind: 'habit' })), ...op].filter(enough).map(x => [x.key, x])) }
  const tests = prove([...facts.us.values(), ...facts.them.values()]), out = []
  const add = (hit, leak, by, words, edge) => {
    const count = hit.solid + leak.solid; if (!(count === 2 || hit.p < .05 && leak.p < .05 || count === 1 && Math.max(hit.p, leak.p) < .2)) return
    out.push({ by, hit, leak, words, sure: count === 2 ? 'solid' : count ? 'half' : 'lead', edge }) }
  for (const by of ['them', 'us']) { const H = facts[by], L = facts[by === 'us' ? 'them' : 'us']
    for (const [a, b, sides, x, y] of MEET) for (const s of sides) for (const [p, q, side, words] of [[a, b, s, [x, y]], ...a === b ? [] : [[b, a, other(s), [y, x]]]]) {
      const hit = H.get(p + '|' + side), leak = L.get(q + '|' + other(side)); if (hit && leak && hit.m > 0 && leak.m < 0) add(hit, leak, by, words, hit.m - leak.m) }
    for (const [q, s, p, how, x, y] of PUNISH) { const hit = H.get(p + '|' + other(s)), leak = L.get(q + '|' + s); if (hit && leak && hit.m * how > 0 && leak.m > 0) add(hit, leak, by, [x, y], (Math.abs(hit.m) + leak.m) / 2) } }
  const rank = { solid: 0, half: 1, lead: 2 }, used = new Set() // one strength or leak carries one meeting
  const list = out.sort((a, b) => rank[a.sure] - rank[b.sure] || b.edge - a.edge).filter(o => { const k = [o.by + o.hit.key, (o.by === 'us' ? 'them' : 'us') + o.leak.key]; if (k.some(x => used.has(x))) return false; k.forEach(x => used.add(x)); return true })
  return { tried: tests.length, list: list.slice(0, 3) }
}
