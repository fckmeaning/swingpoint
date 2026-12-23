// Broadcast layer: win chance, what just changed it and why, and the running swing table.
import * as THREE from 'three'
import { at } from './actors.js'
import { DEMO } from './home.js'
import { roundLine } from './round-copy.js'
import { measure } from './round-room.js'

const $ = s => document.querySelector(s)
const nice = s => (s || '').replace(/[-_]/g, ' ').replace(/^./, c => c.toUpperCase())
const pct = v => Math.round(v * 100)
const signed = v => { const n = Math.abs(v * 100).toFixed(0); return (+n ? v < 0 ? '−' : '+' : '') + n }
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e }
const WHAT = { duel: 'duel', utility: 'ability', assist: 'assist', trade: 'traded by', objective: 'objective', damage: 'damage', death: 'death' }
const settled = e => (e.kind === 'explode' || e.kind === 'defuse') && Math.abs(e.d) < .005 // the clock had already decided the round
const HOW = { opponentEliminated: 'by elimination', bombDefused: 'by defuse', bombExploded: 'by detonation', timeExpired: 'on time' }

export function makeHud({ R, us, them, usAtt, HEX, actors, beats, casts, faces, seek, follow }) {
  const mine = p => usAtt ? p : 1 - p // win chance and swings are shown for the teal side
  const steps = R.events.map(e => [e.t, e.p])
  const name = id => R.players[id]?.name ?? '?'
  const men = new Map()
  for (const [box, id] of [['#ta', us], ['#tb', them]]) { $(box + ' .name').textContent = R.teams[id]; $(box + ' .role').textContent = id === R.att ? 'attacking' : 'defending' }
  $('#note').textContent = `${nice(R.map)}, round ${R.round}, ${R.date}. ${DEMO ? 'An invented map' : 'A model of the map built from where professionals walk'}, with the walls cut low so you can see over them. Lighter floor means busier paths. Numbers mark plant areas. A pointer shows where a player looks, a cross where one fell. Positions between samples are filled in: a faint name is an older position, a dashed ring an estimated landing spot.`
  $('#legal').textContent = `This project isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties.`

  const rows = new Map(), table = $('#table')
  for (const [id, p] of Object.entries(R.players)) {
    const face = el('img'), m = el('button'), who = `${p.name}, ${nice(p.agent)}`; face.src = faces[id]; face.alt = ''
    m.append(face); m.title = who; m.setAttribute('aria-label', 'Follow ' + who); m.style.setProperty('--c', HEX[p.team]); m.onclick = () => follow(id); $(p.team === us ? '#ta .men' : '#tb .men').append(m); men.set(id, m)
    const r = el('button', 'row'), n = el('span', '', p.name), v = el('b', '', '0'), bar = el('i')
    n.append(el('small', '', nice(p.agent))); r.style.setProperty('--c', HEX[p.team]); r.append(n, v, bar, el('u')); r.onclick = () => follow(id); r.dataset.id = id
    table.append(r); rows.set(id, { r, v, bar, shown: null, rank: -1 })
  }
  const gains = new Map([...rows.keys()].map(id => [id, []]))
  for (const e of R.events) for (const [id, , v] of e.credit) gains.get(id).push([e.t, (gains.get(id).at(-1)?.[1] ?? 0) + v])

  const widest = Math.max(.05, ...[...gains.values()].flat().map(([, v]) => Math.abs(v))) // bars compare players within this round

  const tags = [...actors.values()].map(a => { const d = el('div', 'tag', a.info.name); d.style.setProperty('--c', HEX[a.info.team]); d.append(el('em')); document.body.append(d); return d })
  const calls = Array.from({ length: 5 }, () => { const d = el('div', 'call'); d.append(el('b'), el('span')); document.body.append(d); return d })
  const pops = Array.from({ length: 1 }, () => { const d = el('div', 'pop'); document.body.append(d); return d })

  const canvas = $('#curve'), g = canvas.getContext('2d'), tip = $('#tip'), T = R.end
  let W = 1, H = 1, vw = 1, vh = 1, still = null
  const X = t => 7 + t / T * (W - 14), Y = p => H - 8 - p * (H - 16)
  function plot() {
    still = document.createElement('canvas'); still.width = canvas.width; still.height = canvas.height
    const c = still.getContext('2d'); c.scale(canvas.width / W, canvas.height / H)
    const line = () => { c.beginPath(); R.curve.forEach(([t, p], i) => c[i ? 'lineTo' : 'moveTo'](X(t), Y(mine(p)))) }
    c.fillStyle = '#ffffff0f'; c.beginPath(); c.roundRect(0, 0, W, H, 6); c.fill()
    for (const [clipY, h, col] of [[0, H / 2, HEX[us]], [H / 2, H / 2, HEX[them]]]) {
      c.save(); c.beginPath(); c.rect(0, clipY, W, h); c.clip(); line(); c.lineTo(X(T), H / 2); c.lineTo(X(0), H / 2); c.closePath(); c.globalAlpha = .3; c.fillStyle = col; c.fill(); c.globalAlpha = 1
      line(); c.lineWidth = 2; c.strokeStyle = col; c.stroke(); c.restore()
    }
    c.fillStyle = '#ffffff40'; c.fillRect(7, H / 2, W - 14, 1)
    for (const e of beats) { c.fillStyle = e.kind === 'kill' ? HEX[R.players[e.actor].team] : '#ffd35a'; c.beginPath(); c.arc(X(e.t), Y(mine(e.p)), 5.5, 0, 7); c.fill(); c.lineWidth = 1.5; c.strokeStyle = '#182123'; c.stroke() }
  }
  const pick = e => { const b = canvas.getBoundingClientRect(); return THREE.MathUtils.clamp((e.clientX - b.left - 7) / (b.width - 14), 0, 1) * T }
  let held = false
  canvas.onpointerdown = e => { held = true; canvas.setPointerCapture(e.pointerId); seek(pick(e)) }
  canvas.onpointerup = canvas.onpointercancel = () => { held = false }
  canvas.onpointerleave = () => { tip.style.opacity = 0 }
  canvas.onpointermove = e => { const t = pick(e); if (held) seek(t)
    const p = mine(R.curve[Math.min(R.curve.length - 1, Math.round(t * 2))][1]); tip.textContent = `${R.teams[us]} ${pct(p)}% at ${t.toFixed(0)} s`; tip.style.opacity = 1; tip.style.left = THREE.MathUtils.clamp(X(t), 80, W - 80) + 'px' }
  canvas.onmousedown = e => e.preventDefault() // focus stays where it was, so the arrow keys keep stepping through moments
  // The same graph from the keyboard: a slider over the round's time.
  const slider = $('#graph'); slider.setAttribute('aria-valuemax', Math.round(T)); $('#axis').textContent = `Win chance, ${R.teams[us]}`
  let now = 0, told = -1
  slider.onkeydown = e => { const to = { ArrowRight: now + 1, ArrowUp: now + 1, ArrowLeft: now - 1, ArrowDown: now - 1, PageUp: now + 10, PageDown: now - 10, Home: 0, End: T }[e.key]; if (to === undefined || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); e.stopPropagation(); seek(now = THREE.MathUtils.clamp(to, 0, T)) }

  function title(e) {
    if (e.kind === 'kill') return `${name(e.actor)} kills ${name(e.target)}`
    if (e.kind === 'plant') return `${name(e.actor)} plants the spike`
    if (e.kind === 'defuse_start') return `${name(e.actor)} starts the defuse`
    if (e.kind === 'defuse') return `${name(e.actor)} defuses`
    return 'The spike detonates'
  }
  function why(e, i) {
    const c = count(e.t + .001), was = count(e.t - .001)
    const parts = []
    if (e.kind === 'kill') parts.push(`${e.weapon ? `${nice(e.weapon)} kill: ` : ''}${was[0]}v${was[1]} becomes ${c[0]}v${c[1]}.`)
    if (e.trade) parts.push('It answers a teammate’s death within 5 seconds.')
    if (e.kind === 'kill' && e.credit.some(c => c[0] === e.actor && c[1] === 'utility')) parts.push('The ability itself got the kill.')
    if (e.assists?.length) parts.push(`${e.assists.map(name).join(' and ')} set it up.`)
    if (e.kind === 'explode') { const left = c[us === R.att ? 1 : 0]; parts.push(left ? `${left} ${left === 1 ? 'defender was' : 'defenders were'} alive and ${R.events.some(x => x.kind === 'defuse_start') ? 'did not finish a defuse' : 'did not try to defuse'}.` : 'No defender was left to defuse.') }
    if (e.kind === 'defuse_start') parts.push(c[us === R.att ? 0 : 1] ? 'Only a kill or letting go can stop it now.' : 'No attacker is left to stop it.')
    if (e.kind === 'defuse' && settled(e)) parts.push('Nobody stopped it.')
    if (e.kind === 'plant') parts.push('The clock now works for the attackers.')
    if (over && i === beats.length - 1) parts.push(`${R.teams[R.winner]} win the round ${HOW[R.how] || ''}.`)
    return parts.join(' ')
  }
  function count(t) { // players alive: teal, orange
    const out = [0, 0]
    for (const a of actors.values()) { const k = at(a.died, t); if (!(k >= 0 && a.died[k][1])) out[a.info.team === us ? 0 : 1]++ }
    return out
  }
  let over = false, shownBeat = -2, shownAlive = '', shownP = -1, shownClock = ''
  let open = false; const story = $('#story')
  function tell(i) {
    story.replaceChildren()
    if (i < 0) { // before anything happened: what this round is and why it is worth a look
      const b = el('div', 'beat')
      b.style.setProperty('--c', HEX[R.winner]); b.append(el('h2', '', `${roundLine(R)}`), el('p', '', 'Each moment gets a number: how many points of win chance it was worth.')); story.append(b); return
    }
    const e = beats[i], team = e.actor ? R.players[e.actor].team : R.att, d = e.d * (team === R.att ? 1 : -1)
    const b = el('div', 'beat'); b.style.setProperty('--c', HEX[team])
    const big = settled(e) ? el('span', 'big') : el('span', 'big', signed(d)); big.append(el('small', '', settled(e) ? 'already decided' : 'win chance'))
    b.append(big, el('small', 'when', `Moment ${i + 1} of ${beats.length}`), el('h2', '', title(e)), el('p', '', why(e, i)))
    const more = el('details'); more.append(el('summary', '', 'Who earned it')); more.open = open; more.ontoggle = () => { open = more.open }
    const plus = e.credit.filter(c => c[1] !== 'death' && c[2] > 0)
    if (plus.length) {
      const s = el('div', 'split'), w = el('div', 'who')
      for (const [id, what, v] of plus) { const k = el('i'); k.style.flex = v; s.append(k); const x = el('span'); x.append(el('b', '', name(id)), ` ${what === 'trade' ? 'avenged' : WHAT[what]} ${signed(v)}`); w.append(x) }
      more.append(s, w)
    }
    // What the duel was worth before anyone shot: the model asked twice, once with each player falling.
    if (e.flip != null) { const up = team === R.att ? e.p : 1 - e.p, low = team === R.att ? e.flip : 1 - e.flip, was = up - d, at = pct(up) - pct(low)
      if (at > 0) { const x = el('p', 'stake'); x.append(el('b', '', `${at} point${at === 1 ? '' : 's'} rode on this duel. `), `${R.teams[team]} had ${pct(was)}%. Winning it made that ${pct(up)}%, losing it would have made it ${pct(low)}%.`); more.append(x) } }
    if (e.setup?.length) {
      const u = el('div', 'setup')
      for (const [id, ability, age, how] of e.setup) { const x = el('p'); x.append(el('b', '', `${name(id)}, ${nice(ability)}`), ` ${how === 'near' ? 'used next to this spot' : 'aimed this way'} ${Math.max(1, Math.round(age))} s earlier`); u.append(x) }
      u.append(el('small', '', 'Context, not scored')); more.append(u)
    }
    if (more.children.length > 1) b.append(more)
    if (i === beats.length - 1) { const n = el('nav'), go = (x, href) => { const a = el('a', '', x); a.href = href; n.append(a) }; const foe = Object.keys(R.teams).find(t => t !== us); go(`Brief on ${R.teams[foe]}`, `/brief.html#team=${foe}&map=${R.map}`); go('Season review', '/coach.html'); b.append(n) }
    story.append(b)
  }
  // Career card of the followed player, against the player's own league.
  const card = $('#card'), SUB = [['swing', 'Swing'], ['support', 'Support'], ['kills', 'Kills'], ['survival', 'Survival'], ['damage', 'Damage'], ['consistency', 'Consistency'], ['multikills', 'Multi-kills']]
  function profile(id) {
    for (const [i, m] of men) { m.classList.toggle('on', i === id); m.setAttribute('aria-pressed', i === id) }
    const p = id && R.players[id], q = p?.rating
    story.hidden = !!q && innerHeight < 900 || !!p && vw <= 800
    card.hidden = !p; moved()
    if (!p) return
    card.style.setProperty('--c', HEX[p.team])
    const face = el('img'), stop = el('button', 'stop', 'Stop following'); face.src = faces[id]; face.alt = ''; stop.onclick = () => follow(id)
    if (!q) { card.replaceChildren(face, el('h2', '', p.name), el('p', '', `${nice(p.agent)}, ${p.role.toLowerCase()}${p.items?.length ? '. Carries ' + p.items.map(nice).join(', ') : ''}.`), el('small', '', 'No season rating for this player.'), stop); return }
    const scale = el('div', 'scale'), pos = x => THREE.MathUtils.clamp(x / 2 * 100, 0, 100) + '%', span = el('i'), dot = el('b'), one = el('u')
    span.style.left = pos(q.low); span.style.right = 100 - parseFloat(pos(q.high)) + '%'; dot.style.left = pos(q.rating); one.style.left = '50%'; scale.append(span, one, dot)
    const list = el('dl')
    for (const [k, label] of SUB) { const x = q.sub[k] - 1, row = el('div'), bar = el('i'), w = Math.min(50, Math.abs(x) * 50); bar.style.width = w + '%'; bar.style.left = (x < 0 ? 50 - w : 50) + '%'; if (x < 0) bar.className = 'neg'
      const track = el('span'); track.append(bar); row.append(el('dt', '', label), track, el('dd', '', q.sub[k].toFixed(2))); list.append(row) }
    card.replaceChildren(face, el('span', 'num', q.rating.toFixed(2)), el('h2', '', p.name), el('p', '', q.provisional ? `${q.rounds} rounds, provisional` : `${q.league}, ${q.rank} of ${q.of}`), scale,
      el('small', '', `80% range ${q.low.toFixed(2)} to ${q.high.toFixed(2)} from ${q.rounds.toLocaleString('en')} rounds. 1.00 is average.`), el('h3', '', `Compared with other ${p.role.toLowerCase()}s`), list, stop)
  }
  // Labels in the scene keep clear of every panel, the two bars and each other. Panels are measured now and then: layout reads are dear.
  let seen = 0, boxes = []
  const moved = () => { seen = 0 }
  const SOLID = ['#story', '#card', '#impact', '#scout', '#draw', '#about', '#intro', '#ta', '#tb', '#chance', '#demo', '#foot']
  const panels = () => { if (seen++ % 12 === 0) boxes = SOLID.map(s => $(s)).filter(e => e && !e.hidden && e.offsetHeight > 20).map(e => e.getBoundingClientRect()); return boxes }
  const hits = (list, l, t, r, b, gap = 3) => list.find(q => l < q.right + gap && r > q.left - gap && t < q.bottom + gap && b > q.top - gap)
  const v = new THREE.Vector3()
  let laid = [], fanned = false
  // Puts a label with its foot at x, y, moved up past any other label, or hides it when that spot is taken by a panel.
  function lay(d, x, y, busy, far = 200) {
    if (!d._w) d.style.display = ''
    const w = d._w ||= d.offsetWidth, h = d._h ||= d.offsetHeight, y0 = y
    x = THREE.MathUtils.clamp(x, w / 2 + 6, vw - w / 2 - 6)
    for (let q, n = 0; n < 12 && (q = hits(laid, x - w / 2, y - h, x + w / 2, y)); n++) y = q.top - 4
    if (y0 - y > far || hits(busy, x - w / 2, y - h, x + w / 2, y)) { d.style.display = 'none'; return false }
    d.style.display = ''; laid.push({ left: x - w / 2, right: x + w / 2, top: y - h, bottom: y })
    d.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; return true
  }
  // From high above, players stand closer together than their names are wide. Teammates in a bunch get one column of names beside it,
  // ours on the left and theirs on the right, each name with a line to its player.
  const NEAR = 80, link = (d, dx, dy, w, h) => { const line = d.lastChild, ex = Math.sign(dx) * -w / 2, X = -dx - ex, Y = h / 2 - dy, on = dx ? Math.hypot(X, Y) : 0
    line.style.width = on.toFixed(1) + 'px'; if (on) line.style.transform = `translate(${(w / 2 + ex).toFixed(1)}px,0) rotate(${Math.atan2(Y, X).toFixed(3)}rad)` }
  function columns(put, busy) {
    const left = new Set(put), close = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < NEAR
    for (const one of put) { if (!left.delete(one)) continue
      const group = [one]; for (const g of group) for (const o of left) if (o[3] === one[3] && close(g, o)) { left.delete(o); group.push(o) }
      if (group.length === 1 && !put.some(o => o !== one && close(o, one))) { link(one[2], 0); lay(one[2], one[0], one[1] - 8, busy); continue }
      group.sort((a, b) => a[1] - b[1])
      for (const [, , d] of group) if (!d._w) { d.style.display = ''; d._w = d.offsetWidth; d._h = d.offsetHeight }
      const s = one[3] ? 1 : -1, w = Math.max(...group.map(g => g[2]._w)), h = group[0][2]._h, row = h + 4, tall = group.length * row, xs = group.map(g => g[0]), mid = group.reduce((n, g) => n + g[1], 0) / group.length
      const spots = [0, -1, 1, -2, 2, -3, 3, -4, 4].flatMap(k => [s, -s].map(side => [side, (side > 0 ? Math.max(...xs) : Math.min(...xs)) + side * (w / 2 + 30), mid - tall / 2 + k * row]))
      const spot = spots.find(([, x, y]) => x - w / 2 > 4 && x + w / 2 < vw - 4 && ![laid, busy].some(l => hits(l, x - w / 2, y, x + w / 2, y + tall)))
      if (!spot) { for (const [, , d] of group) d.style.display = 'none'; continue }
      group.forEach(([ax, ay, d], i) => { const x = spot[1] - spot[0] * (w - d._w) / 2, y = spot[2] + h + i * row; link(d, x - ax, y - ay, d._w, h); laid.push({ left: x - d._w / 2, right: x + d._w / 2, top: y - h, bottom: y })
        d.style.display = ''; d.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)` })
    }
  }
  const place = (x, y, z, camera) => { v.set(x, y, z).project(camera); return v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 ? [(v.x + 1) / 2 * vw, (1 - v.y) / 2 * vh] : null }
  return {
    profile, moved,
    size(w, h) { vw = w; vh = h; measure(); moved(); for (const d of [...tags, ...calls, ...pops]) d._w = d._h = 0; const b = $('#graph').getBoundingClientRect(), r = Math.min(2, devicePixelRatio); if (!b.width) return; W = b.width; H = b.height; canvas.width = W * r; canvas.height = H * r; plot() },
    draw(t, camera, wide) {
      const i = Math.min(R.curve.length - 1, Math.floor(t * 2)), k = at(steps, t)
      const fresh = k >= 0 && steps[k][0] > R.curve[i][0] ? steps[k][1] : R.curve[i][1]
      const p = t >= R.end ? +(R.winner === us) : mine(fresh), P = pct(p)
      if (P !== shownP) { $('#pa').textContent = P + '%'; $('#pb').textContent = 100 - P + '%'; $('#bar i').style.width = P + '%'; shownP = P }
      const plant = R.events.find(e => e.kind === 'plant'), planted = plant && t >= plant.t, left = Math.max(0, planted ? 45 - (t - plant.t) : 100 - t)
      const c = t >= R.end ? `${R.teams[R.winner]} win` : `${planted ? 'Spike ' : ''}${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`
      if (c !== shownClock) { $('#clock').textContent = shownClock = c; $('#clock').classList.toggle('spike', !!planted) }
      const alive = count(t), key = alive.join()
      if (key !== shownAlive) { for (const [id, m] of men) m.classList.toggle('dead', actors.get(id).dead); shownAlive = key }
      const b = at(beats.map(e => [e.t]), t)
      const done = b === beats.length - 1 && t >= Math.min(R.end - .3, Math.max(R.end - 3, beats[b]?.t ?? 0)) // the result is told when it happens, not after the last kill
      if (b !== shownBeat || done !== over) { over = done; tell(b); shownBeat = b
        const loud = R.events.find(e => e.kind === 'explode' && e.t <= t), box = $('#spike'); box.hidden = !loud || settled(loud); if (loud) box.textContent = `The spike's detonation: ${signed(mine(1) > mine(0) ? loud.d : -loud.d)} for ${R.teams[us]}. It belongs to no single player.` }
      // table, best first
      const list = [...rows.keys()].map(id => { const G = gains.get(id), j = at(G, t); return [id, j < 0 ? 0 : G[j][1]] }).sort((a, z) => z[1] - a[1])
      list.forEach(([id, x], rank) => { const o = rows.get(id), s = signed(x)
        if (s !== o.shown) { o.v.textContent = s === '−0' ? '+0' : s; o.shown = s; const w = Math.abs(x) / widest * 50; o.bar.style.width = w + '%'; o.bar.style.left = (x < 0 ? 50 - w : 50) + '%' }
        if (rank !== o.rank) { o.r.style.order = rank; o.rank = rank }
        o.r.classList.toggle('dead', actors.get(id).dead) })
      // names over heads first, then what was just used, then what just happened
      const busy = panels(), put = []; laid = []; let n = 0
      for (const a of actors.values()) { const d = tags[n++], at2 = a.dead ? null : place(a.pos.x, a.pos.y + (wide ? .6 : 2.15), a.pos.z, camera)
        if (!at2) { d.style.display = 'none'; continue }
        put.push([...at2, d, a.info.team === them]); const old = a.age > 1.5; if (d._old !== old) { d.classList.toggle('old', old); d._old = old } }
      put.sort((a, b) => b[1] - a[1]); if (wide) columns(put, busy); else for (const [x, y, d] of put) { if (fanned) link(d, 0); lay(d, x, y, busy) }
      fanned = wide
      n = 0
      for (const c of casts) { const a = t - c.e.t; if (a < 0 || a > 2.4 || n >= calls.length) continue
        const at2 = place(c.from.x, c.from.y + 2.75, c.from.z, camera); if (!at2) continue
        const d = calls[n++]; if (d._c !== c) { d.children[0].textContent = nice(c.e.ability); d.children[1].textContent = c.f.label; d.style.setProperty('--c', HEX[c.team]); d._c = c; d._w = 0 }
        if (lay(d, ...at2, busy, 90)) d.style.opacity = Math.min(1, a * 6, (2.4 - a) * 2) }
      for (; n < calls.length; n++) calls[n].style.display = 'none'
      { const e = beats[b], d = pops[0], a = e ? t - e.t : -1, spot = e && (e.bpos || e.apos), at2 = a >= 0 && a <= 2 && spot ? place(spot[0], spot[1] + 2.9, spot[2], camera) : null
        if (!at2) d.style.display = 'none'
        else { const team = e.actor ? R.players[e.actor].team : R.att; if (d._e !== e) { d.style.setProperty('--c', HEX[team]); d.replaceChildren(settled(e) ? '' : signed(e.d * (team === R.att ? 1 : -1)), el('span', '', title(e))); d._e = e; d._w = 0 }
          if (lay(d, ...at2, busy, 140)) d.style.opacity = Math.min(1, (2 - a) * 2) } }
      now = Math.min(t, T); const sec = Math.round(now); if (sec !== told) { told = sec; slider.setAttribute('aria-valuenow', sec); slider.setAttribute('aria-valuetext', `${sec} seconds, ${R.teams[us]} ${P}%`) }
      if (!still) return
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); g.drawImage(still, 0, 0)
      g.fillStyle = '#fff'; g.fillRect(Math.round(X(Math.min(t, T)) * canvas.width / W) - 1, 0, 2, canvas.height)
      const e = beats[b]; if (e) { const k = canvas.width / W; g.beginPath(); g.arc(X(e.t) * k, Y(mine(e.p)) * k, 6 * k, 0, 7); g.fillStyle = e.kind === 'kill' ? HEX[R.players[e.actor].team] : '#ffd35a'; g.fill(); g.lineWidth = 2 * k; g.strokeStyle = '#fff'; g.stroke() } // the moment on the card, over the time line
    }
  }
}
