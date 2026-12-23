// Broadcast layer: win chance, what just changed it and why, and the running swing table.
import * as THREE from 'three'
import { at } from './actors.js'
import { DEMO } from './home.js'

const $ = s => document.querySelector(s)
const nice = s => (s || '').replace(/[-_]/g, ' ').replace(/^./, c => c.toUpperCase())
const pct = v => Math.round(v * 100)
const signed = v => (v < 0 ? '−' : '+') + Math.abs(v * 100).toFixed(0)
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e }
const WHAT = { duel: 'duel', utility: 'ability', assist: 'assist', trade: 'traded by', objective: 'objective', damage: 'damage', death: 'death' }
const HOW = { opponentEliminated: 'by elimination', bombDefused: 'by defuse', bombExploded: 'by detonation', timeExpired: 'on time' }

export function makeHud({ R, us, them, usAtt, HEX, actors, beats, casts, faces, seek, follow }) {
  const mine = p => usAtt ? p : 1 - p // win chance and swings are shown for the teal side
  const steps = R.events.map(e => [e.t, e.p])
  const name = id => R.players[id]?.name ?? '?'
  const men = new Map()
  for (const [box, id] of [['#ta', us], ['#tb', them]]) { $(box + ' .name').textContent = R.teams[id]; $(box + ' .role').textContent = id === R.att ? 'attacking' : 'defending' }
  $('#note').textContent = `${nice(R.map)}, round ${R.round}, ${R.date}. ${DEMO ? 'An invented map' : 'A model of the map built from where professionals walk'}, with the walls cut low so you can see over them. Lighter floor means busier paths. Numbers mark plant areas. A pointer shows where a player looks, a cross where one fell. Positions between samples are filled in, and a dashed ring is an estimated landing spot. This project isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties.`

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

  const tags = [...actors.values()].map(a => { const d = el('div', 'tag', a.info.name); d.style.setProperty('--c', HEX[a.info.team]); d.append(el('em')); document.body.append(d); return d })
  const calls = Array.from({ length: 5 }, () => { const d = el('div', 'call'); d.append(el('b'), el('span')); document.body.append(d); return d })
  const pops = Array.from({ length: 4 }, () => { const d = el('div', 'pop'); document.body.append(d); return d })

  const canvas = $('#curve'), g = canvas.getContext('2d'), tip = $('#tip'), T = R.end
  let W = 1, H = 1, vw = 1, vh = 1, still = null
  const X = t => t / T * W, Y = p => H - 4 - p * (H - 8)
  function plot() {
    still = document.createElement('canvas'); still.width = canvas.width; still.height = canvas.height
    const c = still.getContext('2d'); c.scale(canvas.width / W, canvas.height / H)
    const line = () => { c.beginPath(); R.curve.forEach(([t, p], i) => c[i ? 'lineTo' : 'moveTo'](X(t), Y(mine(p)))) }
    for (const [clipY, h, col] of [[0, H / 2, HEX[us]], [H / 2, H / 2, HEX[them]]]) {
      c.save(); c.beginPath(); c.rect(0, clipY, W, h); c.clip(); line(); c.lineTo(W, H / 2); c.lineTo(0, H / 2); c.closePath(); c.globalAlpha = .3; c.fillStyle = col; c.fill(); c.globalAlpha = 1
      line(); c.lineWidth = 2; c.strokeStyle = col; c.stroke(); c.restore()
    }
    c.fillStyle = '#ffffff40'; c.fillRect(0, H / 2, W, 1)
    for (const e of beats) { c.fillStyle = e.kind === 'kill' ? HEX[R.players[e.actor].team] : '#ffd35a'; c.beginPath(); c.arc(X(e.t), Y(mine(e.p)), 5.5, 0, 7); c.fill(); c.lineWidth = 1.5; c.strokeStyle = '#182123'; c.stroke() }
  }
  const pick = e => { const b = canvas.getBoundingClientRect(); return THREE.MathUtils.clamp((e.clientX - b.left) / b.width, 0, 1) * T }
  let held = false
  canvas.onpointerdown = e => { held = true; canvas.setPointerCapture(e.pointerId); seek(pick(e)) }
  canvas.onpointerup = canvas.onpointercancel = () => { held = false }
  canvas.onpointerleave = () => { tip.style.opacity = 0 }
  canvas.onpointermove = e => { const t = pick(e); if (held) seek(t)
    const p = mine(R.curve[Math.min(R.curve.length - 1, Math.round(t * 2))][1]); tip.textContent = `${R.teams[us]} ${pct(p)}% at ${t.toFixed(0)} s`; tip.style.opacity = 1; tip.style.left = X(t) + 'px' }

  function title(e) {
    if (e.kind === 'kill') return `${name(e.actor)} kills ${name(e.target)}`
    if (e.kind === 'plant') return `${name(e.actor)} plants the spike`
    if (e.kind === 'defuse') return `${name(e.actor)} defuses`
    return 'The spike detonates'
  }
  function why(e, i) {
    const c = count(e.t + .001), was = count(e.t - .001)
    const parts = []
    if (e.kind === 'kill') parts.push(`${was[0]}v${was[1]} becomes ${c[0]}v${c[1]}${e.weapon ? ' with the ' + nice(e.weapon) : ''}.`)
    if (e.trade) parts.push('It answers a teammate’s death within 5 seconds.')
    if (e.kind === 'kill' && e.credit.some(c => c[0] === e.actor && c[1] === 'utility')) parts.push('The ability itself got the kill.')
    if (e.assists?.length) parts.push(`${e.assists.map(name).join(' and ')} set it up.`)
    if (e.kind === 'plant') parts.push('The clock now works for the attackers.')
    if (i === beats.length - 1) parts.push(`${R.teams[R.winner]} win the round ${HOW[R.how] || ''}.`)
    return parts.join(' ')
  }
  function count(t) { // players alive: teal, orange
    const out = [0, 0]
    for (const a of actors.values()) { const k = at(a.died, t); if (!(k >= 0 && a.died[k][1])) out[a.info.team === us ? 0 : 1]++ }
    return out
  }
  let shownBeat = -2, shownAlive = '', shownP = -1, shownClock = ''
  let open = false; const story = $('#story')
  function tell(i) {
    story.replaceChildren()
    if (i < 0) { // before anything happened: what this round is and why it is worth a look
      const b = el('div', 'beat'), low = Math.min(...R.curve.map(([, p]) => R.winner === R.att ? p : 1 - p))
      b.style.setProperty('--c', HEX[R.winner]); b.append(el('h2', '', `${R.teams[R.winner]} win a round they had at ${Math.max(1, pct(low))}%`), el('p', '', 'The number on each moment is how many points of win chance it was worth.')); story.append(b); return
    }
    const e = beats[i], team = e.actor ? R.players[e.actor].team : R.att, d = e.d * (team === R.att ? 1 : -1)
    const b = el('div', 'beat'); b.style.setProperty('--c', HEX[team])
    b.append(el('span', 'big', signed(d)), el('h2', '', title(e)), el('p', '', why(e, i)))
    const more = el('details'); more.append(el('summary', '', 'Who earned it')); more.open = open; more.ontoggle = () => { open = more.open }
    const plus = e.credit.filter(c => c[1] !== 'death' && c[2] > 0)
    if (plus.length) {
      const s = el('div', 'split'), w = el('div', 'who')
      for (const [id, what, v] of plus) { const k = el('i'); k.style.flex = v; s.append(k); const x = el('span'); x.append(el('b', '', name(id)), ` ${what === 'trade' ? 'avenged' : WHAT[what]} ${signed(v)}`); w.append(x) }
      more.append(s, w)
    }
    if (e.setup?.length) {
      const u = el('div', 'setup')
      for (const [id, ability, age, how] of e.setup) { const x = el('p'); x.append(el('b', '', `${name(id)}, ${nice(ability)}`), ` ${how === 'near' ? 'used next to this spot' : 'aimed this way'} ${Math.max(1, Math.round(age))} s earlier`); u.append(x) }
      u.append(el('small', '', 'Context, not scored')); more.append(u)
    }
    if (more.children.length > 1) b.append(more)
    story.append(b)
  }
  // Career card of the followed player, against the player's own league.
  const card = $('#card'), SUB = [['swing', 'Swing'], ['support', 'Support'], ['kills', 'Kills'], ['survival', 'Survival'], ['damage', 'Damage'], ['consistency', 'Consistency'], ['multikills', 'Multi-kills']]
  function profile(id) {
    for (const [i, m] of men) { m.classList.toggle('on', i === id); m.setAttribute('aria-pressed', i === id) }
    story.hidden = !!id && innerHeight < 900
    const p = id && R.players[id], q = p?.rating
    card.hidden = !q
    if (!q) return
    card.style.setProperty('--c', HEX[p.team])
    const scale = el('div', 'scale'), pos = x => THREE.MathUtils.clamp(x / 2 * 100, 0, 100) + '%', span = el('i'), dot = el('b'), one = el('u')
    span.style.left = pos(q.low); span.style.right = 100 - parseFloat(pos(q.high)) + '%'; dot.style.left = pos(q.rating); one.style.left = '50%'; scale.append(span, one, dot)
    const list = el('dl')
    for (const [k, label] of SUB) { const x = q.sub[k] - 1, row = el('div'), bar = el('i'), w = Math.min(50, Math.abs(x) * 50); bar.style.width = w + '%'; bar.style.left = (x < 0 ? 50 - w : 50) + '%'; if (x < 0) bar.className = 'neg'
      const track = el('span'); track.append(bar); row.append(el('dt', '', label), track, el('dd', '', q.sub[k].toFixed(2))); list.append(row) }
    const face = el('img'); face.src = faces[id]; face.alt = ''
    card.replaceChildren(face, el('span', 'num', q.rating.toFixed(2)), el('h2', '', p.name), el('p', '', q.provisional ? `${q.rounds} rounds, provisional` : `${q.league}, ${q.rank} of ${q.of}`), scale,
      el('small', '', `80% range ${q.low.toFixed(2)} to ${q.high.toFixed(2)} from ${q.rounds.toLocaleString('en')} rounds. 1.00 is average.`), el('h3', '', `Compared with other ${p.role.toLowerCase()}s`), list)
  }
  let seen = 0, boxes = []
  const notes = () => { if (seen++ % 12 === 0) boxes = ['#story', '#card', '#impact', '#about'].map(s => $(s)).filter(e => !e.hidden && e.offsetHeight > 20).map(e => e.getBoundingClientRect()); return boxes } // measured now and then: layout reads are dear
  const v = new THREE.Vector3(), side = $('#impact'), covered = () => document.body.classList.contains('intro') && (vw > 800 ? (v.x + 1) / 2 * vw < 540 : v.y < 0) || !side.hidden && (v.x + 1) / 2 * vw > vw - 360
  return {
    profile,
    size(w, h) { vw = w; vh = h; const b = $('#graph').getBoundingClientRect(), r = Math.min(2, devicePixelRatio); if (!b.width) return; W = b.width; H = b.height; canvas.width = W * r; canvas.height = H * r; plot() },
    draw(t, camera) {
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
      if (b !== shownBeat) { tell(b); shownBeat = b }
      // table, best first
      const list = [...rows.keys()].map(id => { const G = gains.get(id), j = at(G, t); return [id, j < 0 ? 0 : G[j][1]] }).sort((a, z) => z[1] - a[1])
      list.forEach(([id, x], rank) => { const o = rows.get(id), s = signed(x)
        if (s !== o.shown) { o.v.textContent = s === '−0' ? '+0' : s; o.shown = s; const w = Math.min(50, Math.abs(x) * 60); o.bar.style.width = w + '%'; o.bar.style.left = (x < 0 ? 50 - w : 50) + '%' }
        if (rank !== o.rank) { o.r.style.order = rank; o.rank = rank }
        o.r.classList.toggle('dead', actors.get(id).dead) })
      // names over heads
      let n = 0
      const busy = notes(), put = []
      for (const a of actors.values()) { const d = tags[n++]; v.copy(a.pos); v.y += 2.15; v.project(camera)
        const x = (v.x + 1) / 2 * vw, y = (1 - v.y) / 2 * vh, on = !a.dead && v.z < 1 && Math.abs(v.x) < 1 && !covered() && v.y > -.78 && v.y < .78 && !busy.some(b => x > b.left - 20 && x < b.right + 20 && y > b.top - 4 && y < b.bottom + 30)
        if (d._on !== on) { d.style.display = on ? '' : 'none'; d._on = on }
        if (on) { put.push([x, y, d]); const old = a.age > 1.5; if (d._old !== old) { d.classList.toggle('old', old); d._old = old } } }
      put.sort((a, b) => b[1] - a[1])
      put.forEach(([x, y, d], i) => { const w = d._w ??= d.offsetWidth; for (let k = 0; k < i; k++) { const [X, , o] = put[k]; if (Math.abs(X - x) < (w + o._w) / 2 + 3 && Math.abs(o._y - y) < 28) { y = o._y - 28; k = -1 } } d._y = y
        d.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)` })
      n = 0
      for (const c of casts) { const a = t - c.e.t; if (a < 0 || a > 2.4 || n >= calls.length) continue
        v.copy(c.from); v.y += 2.75; v.project(camera); if (v.z > 1 || Math.abs(v.x) > .93 || v.y > .72 || v.y < -.7 || covered()) continue
        const d = calls[n++]; if (d._c !== c) { d.children[0].textContent = nice(c.e.ability); d.children[1].textContent = c.f.label; d.style.setProperty('--c', HEX[c.team]); d._c = c }
        d.style.display = ''; d.style.opacity = Math.min(1, a * 6, (2.4 - a) * 2); d.style.transform = `translate(${((v.x + 1) / 2 * vw).toFixed(1)}px,${((1 - v.y) / 2 * vh).toFixed(1)}px) translate(-50%,-100%)` }
      for (; n < calls.length; n++) calls[n].style.display = 'none'
      n = 0
      for (const e of [beats[b]]) { const a = e ? t - e.t : -1; if (a < 0 || a > 2 || n >= 1 || !e.actor) continue
        const d = pops[n++], team = R.players[e.actor].team, at3 = e.bpos || e.apos; v.set(at3[0], at3[1] + 2.9, at3[2]).project(camera)
        const px = (v.x + 1) / 2 * vw, py = (1 - v.y) / 2 * vh, shown = card.hidden ? null : card.getBoundingClientRect()
        d.style.display = v.z > 1 || v.y > .66 || covered() || shown && px < shown.right + 40 && py > shown.top && py < shown.bottom + 50 ? 'none' : ''; d.style.setProperty('--c', HEX[team]); if (d._e !== e) { d.replaceChildren(signed(e.d * (team === R.att ? 1 : -1)), el('span', '', title(e))); d._e = e } d.style.opacity = Math.min(1, (2 - a) * 2)
        d.style.transform = `translate(${((v.x + 1) / 2 * vw).toFixed(1)}px,${((1 - v.y) / 2 * vh).toFixed(1)}px) translate(-50%,-100%) scale(${(1 + .15 * Math.exp(-a * 14)).toFixed(3)})` }
      for (; n < pops.length; n++) pops[n].style.display = 'none'
      if (!still) return
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); g.drawImage(still, 0, 0)
      g.fillStyle = '#fff'; g.fillRect(Math.round(X(Math.min(t, T)) * canvas.width / W) - 1, 0, 2, canvas.height)
    }
  }
}
