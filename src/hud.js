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
const clock = t => `${Math.floor(Math.max(0, t) / 60)}:${String(Math.floor(Math.max(0, t) % 60)).padStart(2, '0')}`
const fmtK = v => v >= 1000 ? '$' + (v / 1000).toFixed(1) + 'k' : '$' + v
const PRICE = {
  classic: 0, shorty: 300, frenzy: 450, ghost: 500, sheriff: 800,
  stinger: 1100, spectre: 1600, bucky: 850, judge: 1850,
  bulldog: 2050, guardian: 2250, phantom: 2900, vandal: 2900,
  marshal: 950, outlaw: 2400, operator: 4700, ares: 1600, odin: 3200,
  'light-armor': 400, 'light-shields': 400, light: 400,
  'heavy-armor': 1000, 'heavy-shields': 1000, heavy: 1000, 'regen-shield': 650,
}
const itemCost = items => (items || []).reduce((sum, x) => {
  const k = String(x).toLowerCase().replace(/[\s_]+/g, '-')
  if (k in PRICE) return sum + PRICE[k]
  for (const [nm, val] of Object.entries(PRICE)) if (k.includes(nm)) return sum + val
  return sum
}, 0)
const WHAT = { duel: 'duel', utility: 'ability', assist: 'assist', trade: 'traded by', objective: 'objective', damage: 'damage', death: 'death' }
const settled = e => (e.kind === 'explode' || e.kind === 'defuse') && Math.abs(e.d) < .005 // the clock had already decided the round
const HOW = { opponentEliminated: 'by elimination', bombDefused: 'by defuse', bombExploded: 'by detonation', timeExpired: 'on time' }

export function makeHud({ R, us, them, usAtt, HEX, actors, beats, casts, faces, seek, follow, pov }) {
  const mine = p => usAtt ? p : 1 - p // win chance and swings are shown for the teal side
  const steps = R.events.map(e => [e.t, e.p])
  const name = id => R.players[id]?.name ?? '?'
  const men = new Map()
  for (const [box, id] of [['#ta', us], ['#tb', them]]) { $(box + ' .name').textContent = R.teams[id]; $(box + ' .role').textContent = id === R.att ? 'attacking' : 'defending' }
  $('#note').textContent = `${nice(R.map)} · R${R.round} · ${R.date}. ${DEMO ? 'Demo tactical map' : 'Pro pathing map'} with cut-down walls. Lighter floor = heavier traffic · Numbers = plant areas · Faint tag = older sample · Dashed ring = est. landing.`
  $('#legal').textContent = `This project isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties.`

  const rows = new Map(), table = $('#table')
  for (const [id, p] of Object.entries(R.players)) {
    const face = el('img'), m = el('button'), who = `${p.name}, ${nice(p.agent)}`; face.src = faces[id]; face.alt = ''
    m.append(face)
    if ((p.items || []).some(i => /operator/i.test(i))) m.append(el('em', 'op-tag', 'OP'))
    m.append(el('span', 'm-nm', p.name))
    m.title = who; m.setAttribute('aria-label', 'Follow ' + who); m.style.setProperty('--c', HEX[p.team]); m.onclick = () => follow(id); $(p.team === us ? '#ta .men' : '#tb .men').append(m); men.set(id, m)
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

  const canvas = $('#curve'), g = canvas.getContext('2d'), tip = $('#tip'), T = Math.max(.1, R.end)
  const gMetrics = $('#g-metrics'), gToggles = $('#g-toggles')
  const gear = new Map(Object.entries(R.players).map(([id, p]) => [id, itemCost(p.items)]))
  const hasGear = [...gear.values()].some(v => v > 0)
  const snapAt = t => {
    let au = 0, atC = 0, lu = 0, lt = 0
    for (const [id, a] of actors) {
      const k = at(a.died, t)
      if (!(k >= 0 && a.died[k][1])) {
        const c = gear.get(id) ?? 0
        if (a.info.team === us) { au++; lu += c } else { atC++; lt += c }
      }
    }
    return { au, at: atC, lu, lt }
  }
  const series = R.curve.map(([t, p]) => ({ t, p: mine(p), ...snapAt(t) }))
  const killTimes = R.events.filter(e => e.kind === 'kill').map(e => e.t).sort((a, b) => a - b)
  const castTimes = casts.map(c => c.e.t).sort((a, b) => a - b)
  const plantEv = R.events.find(e => e.kind === 'plant')
  const defuseEv = R.events.find(e => e.kind === 'defuse_start' || e.kind === 'defuse')
  const layers = { alive: true, util: true, load: false }

  let W = 1, H = 1, vw = 1, vh = 1, still = null, lastT = 0, lastB = -1
  const padL = () => 10, padR = () => layers.alive && W > 220 ? 18 : 10, padT = () => 7, padB = () => H >= 56 ? 16 : 6
  const X = t => padL() + t / T * Math.max(1, W - padL() - padR())
  const Y = p => padT() + (1 - p) * Math.max(1, H - padT() - padB())

  function plot() {
    if (W < 2 || H < 2) return
    still = document.createElement('canvas'); still.width = canvas.width; still.height = canvas.height
    const c = still.getContext('2d'); c.scale(canvas.width / W, canvas.height / H)
    const pL = padL(), pR = padR(), pT = padT(), pB = padB(), midY = Y(.5), plotW = W - pL - pR, plotH = H - pT - pB
    c.fillStyle = 'rgba(255,255,255,.035)'; c.beginPath(); c.roundRect(0, 0, W, H, 3); c.fill()

    // Spike plant shaded gold zone
    if (plantEv) {
      const px = X(plantEv.t)
      c.fillStyle = 'rgba(255,211,90,.09)'; c.fillRect(px, pT, Math.max(0, X(T) - px), plotH)
      c.save(); c.strokeStyle = 'rgba(255,211,90,.55)'; c.lineWidth = 1; c.setLineDash([3, 3])
      c.beginPath(); c.moveTo(px, pT); c.lineTo(px, pT + plotH); c.stroke(); c.restore()
      if (H >= 58 && X(T) - px > 36) {
        c.fillStyle = 'rgba(255,211,90,.85)'; c.font = '800 9px "Overpass Variable",sans-serif'; c.textAlign = 'left'
        c.fillText('SPIKE', px + 4, pT + 9)
      }
    }

    // Horizontal 25% / 50% / 75% hairlines
    for (const lv of [.25, .5, .75]) {
      c.fillStyle = lv === .5 ? 'rgba(236,232,225,.28)' : 'rgba(236,232,225,.09)'
      c.fillRect(pL, Math.round(Y(lv)), plotW, 1)
    }

    // Vertical 20 s time ticks
    const step = T > 90 ? 30 : 20
    if (H >= 56) {
      c.font = '700 9.5px "Overpass Variable",sans-serif'; c.textAlign = 'center'
      for (let s = 0; s <= T; s += step) {
        const tx = X(s)
        c.fillStyle = 'rgba(236,232,225,.07)'; c.fillRect(Math.round(tx), pT, 1, plotH)
        c.fillStyle = 'rgba(147,160,172,.82)'
        c.fillText(clock(s), Math.max(pL + 12, Math.min(W - pR - 12, tx)), H - 3)
      }
    }

    // Primary Win % area + crisp stroke
    const line = () => { c.beginPath(); series.forEach((s, i) => c[i ? 'lineTo' : 'moveTo'](X(s.t), Y(s.p))) }
    for (const [clipY, clipH, col] of [[pT, midY - pT, HEX[us]], [midY, pT + plotH - midY, HEX[them]]]) {
      c.save(); c.beginPath(); c.rect(pL, clipY, plotW, Math.max(0, clipH)); c.clip()
      line(); c.lineTo(X(T), midY); c.lineTo(X(0), midY); c.closePath(); c.globalAlpha = .26; c.fillStyle = col; c.fill(); c.globalAlpha = 1
      line(); c.lineWidth = 2.2; c.strokeStyle = col; c.stroke(); c.restore()
    }

    // Loadout surviving share overlay (dashed gold)
    if (layers.load && hasGear) {
      c.save(); c.strokeStyle = 'rgba(255,211,90,.85)'; c.lineWidth = 1.5; c.setLineDash([4, 3]); c.beginPath()
      series.forEach((s, i) => { const sh = s.lu + s.lt > 0 ? s.lu / (s.lu + s.lt) : .5; c[i ? 'lineTo' : 'moveTo'](X(s.t), Y(sh)) })
      c.stroke(); c.restore()
    }

    // Alive-count stepped traces (0..5) + right scale
    if (layers.alive) {
      for (const [prop, col, dy] of [['au', HEX[us], -1], ['at', HEX[them], 1]]) {
        c.save(); c.strokeStyle = col; c.globalAlpha = .72; c.lineWidth = 1.4; c.beginPath()
        series.forEach((s, i) => {
          const x = X(s.t), y = Y(s[prop] / 5) + dy
          if (!i) c.moveTo(x, y); else { c.lineTo(x, Y(series[i - 1][prop] / 5) + dy); c.lineTo(x, y) }
        })
        c.stroke(); c.restore()
      }
      if (W > 220) {
        c.fillStyle = 'rgba(147,160,172,.7)'; c.font = '700 9px "Overpass Variable",sans-serif'; c.textAlign = 'right'
        c.fillText('5', W - 3, pT + 8); c.fillText('0', W - 3, pT + plotH)
      }
    }

    // Utility cast ticks along lower rail + defuse marker
    if (layers.util) {
      const railY = pT + plotH
      for (const cst of casts) {
        const cx = X(cst.e.t)
        c.fillStyle = HEX[cst.team] ?? '#ffd35a'; c.globalAlpha = .85
        c.fillRect(Math.round(cx) - 1, railY - 6, 2, 6)
      }
      c.globalAlpha = 1
      if (defuseEv) {
        const dx = X(defuseEv.t)
        c.fillStyle = '#ffd35a'; c.beginPath(); c.moveTo(dx, railY - 8); c.lineTo(dx + 3.5, railY - 4); c.lineTo(dx, railY); c.lineTo(dx - 3.5, railY - 4); c.closePath(); c.fill()
      }
    }

    // Beat dots (kills / plant / defuse)
    for (const e of beats) {
      c.fillStyle = e.kind === 'kill' ? HEX[R.players[e.actor].team] : '#ffd35a'
      c.beginPath(); c.arc(X(e.t), Y(mine(e.p)), 5, 0, 7); c.fill(); c.lineWidth = 1.5; c.strokeStyle = '#0f1923'; c.stroke()
    }
  }

  function paintPlayhead(t, b) {
    if (!still) return
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); g.drawImage(still, 0, 0)
    const kx = canvas.width / W, ky = canvas.height / H
    g.fillStyle = '#fff'; g.fillRect(Math.round(X(Math.min(t, T)) * kx) - 1, 0, 2, canvas.height)
    const e = beats[b]
    if (e) { g.beginPath(); g.arc(X(e.t) * kx, Y(mine(e.p)) * ky, 6 * kx, 0, 7); g.fillStyle = e.kind === 'kill' ? HEX[R.players[e.actor].team] : '#ffd35a'; g.fill(); g.lineWidth = 2 * kx; g.strokeStyle = '#fff'; g.stroke() }
  }

  if (gToggles) {
    const mk = (label, key) => {
      if (!key) return el('span', 'g-chip on primary', label)
      const b = el('button', 'g-chip' + (layers[key] ? ' on' : ''), label); b.type = 'button'; b.dataset.layer = key; b.setAttribute('aria-pressed', layers[key])
      b.onpointerdown = e => e.stopPropagation()
      b.onclick = e => { e.stopPropagation(); layers[key] = !layers[key]; b.classList.toggle('on', layers[key]); b.setAttribute('aria-pressed', layers[key]); plot(); paintPlayhead(lastT, lastB) }
      return b
    }
    const chips = [mk('Win %', null), mk('Alive', 'alive'), mk('Utility', 'util')]
    if (hasGear) chips.push(mk('Loadout', 'load'))
    gToggles.replaceChildren(...chips)
  }

  const pick = e => { const b = canvas.getBoundingClientRect(); const pL = padL(), pR = padR(); return THREE.MathUtils.clamp((e.clientX - b.left - pL) / Math.max(1, b.width - pL - pR), 0, 1) * T }
  let held = false
  canvas.onpointerdown = e => { held = true; canvas.setPointerCapture(e.pointerId); seek(pick(e)) }
  canvas.onpointerup = canvas.onpointercancel = () => { held = false }
  canvas.onpointerleave = () => { tip.style.opacity = 0 }
  canvas.onpointermove = e => { const t = pick(e); if (held) seek(t)
    const s = series[Math.min(series.length - 1, Math.round(t * 2))]
    tip.textContent = `${R.teams[us]} ${pct(s.p)}% · ${s.au}v${s.at}${hasGear ? ` · ${fmtK(s.lu)}/${fmtK(s.lt)}` : ''} · ${clock(t)}`
    tip.style.opacity = 1; tip.style.left = THREE.MathUtils.clamp(X(t), 96, Math.max(96, W - 96)) + 'px' }
  canvas.onmousedown = e => e.preventDefault() // focus stays where it was, so the arrow keys keep stepping through moments
  // The same graph from the keyboard: a slider over the round's time.
  const slider = $('#graph'); slider.setAttribute('aria-valuemax', Math.round(T)); $('#axis').textContent = `Win % · ${R.teams[us]}`
  let now = 0, told = -1, shownMetrics = ''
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
    if (e.kind === 'kill') parts.push(`${e.weapon ? `${nice(e.weapon)} · ` : ''}${was[0]}v${was[1]} → ${c[0]}v${c[1]}.`)
    if (e.trade) parts.push('Traded (<5s).')
    if (e.kind === 'kill' && e.credit.some(c => c[0] === e.actor && c[1] === 'utility')) parts.push('Ability kill.')
    if (e.assists?.length) parts.push(`Assist: ${e.assists.map(name).join(', ')}.`)
    if (e.kind === 'explode') { const left = c[us === R.att ? 1 : 0]; parts.push(left ? `${left} DEF alive — ${R.events.some(x => x.kind === 'defuse_start') ? 'defuse unfinished' : 'no defuse attempt'}.` : '0 DEF alive.') }
    if (e.kind === 'defuse_start') parts.push(c[us === R.att ? 0 : 1] ? 'Live defuse — must stop or stick.' : 'Uncontested defuse.')
    if (e.kind === 'defuse' && settled(e)) parts.push('Uncontested.')
    if (e.kind === 'plant') parts.push('Clock favours attackers.')
    if (over && i === beats.length - 1) parts.push(`${R.teams[R.winner]} win ${HOW[R.how] || ''}.`)
    return parts.join(' ')
  }
  function count(t) { // players alive: teal, orange
    const out = [0, 0]
    for (const a of actors.values()) { const k = at(a.died, t); if (!(k >= 0 && a.died[k][1])) out[a.info.team === us ? 0 : 1]++ }
    return out
  }
  let over = false, shownBeat = -2, shownAlive = '', shownP = -1, shownClock = '', shownFeed = ''
  const killfeed = $('#killfeed')
  const actPill = e => e.kind === 'kill' ? (e.weapon ? nice(e.weapon) : 'Kill') : e.kind === 'plant' ? 'SPIKE' : e.kind === 'defuse_start' ? 'DEFUSING' : e.kind === 'defuse' ? 'DEFUSE' : 'BOOM'
  let open = false; const story = $('#story')
  function tell(i) {
    story.replaceChildren()
    if (i < 0) { // before anything happened: what this round is and why it is worth a look
      const b = el('div', 'beat')
      b.style.setProperty('--c', HEX[R.winner]); b.append(el('h2', '', `${roundLine(R)}`), el('p', '', 'Each moment is scored by win-chance swing.')); story.append(b); return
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
      if (at > 0) { const x = el('p', 'stake'); x.append(el('b', '', `${at} point${at === 1 ? '' : 's'} rode on this duel. `), `${pct(was)}% → ${pct(up)}% win / ${pct(low)}% loss.`); more.append(x) } }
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
    const face = el('img'), stop = el('button', 'stop', 'Stop following'), act = el('div', 'card-act')
    face.src = faces[id]; face.alt = ''; stop.type = 'button'; stop.onclick = () => follow(id)
    if (pov) { const pb = el('button', 'pov-btn', 'First-person (V)'); pb.type = 'button'; pb.onclick = () => pov(id); act.append(pb) }
    act.append(stop)
    if (!q) { card.replaceChildren(face, el('h2', '', p.name), el('p', '', `${nice(p.agent)}, ${p.role.toLowerCase()}${p.items?.length ? '. Carries ' + p.items.map(nice).join(', ') : ''}.`), el('small', '', 'No season rating for this player.'), act); return }
    const scale = el('div', 'scale'), pos = x => THREE.MathUtils.clamp(x / 2 * 100, 0, 100) + '%', span = el('i'), dot = el('b'), one = el('u')
    span.style.left = pos(q.low); span.style.right = 100 - parseFloat(pos(q.high)) + '%'; dot.style.left = pos(q.rating); one.style.left = '50%'; scale.append(span, one, dot)
    const list = el('dl')
    for (const [k, label] of SUB) { const x = q.sub[k] - 1, row = el('div'), bar = el('i'), w = Math.min(50, Math.abs(x) * 50); bar.style.width = w + '%'; bar.style.left = (x < 0 ? 50 - w : 50) + '%'; if (x < 0) bar.className = 'neg'
      const track = el('span'); track.append(bar); row.append(el('dt', '', label), track, el('dd', '', q.sub[k].toFixed(2))); list.append(row) }
    card.replaceChildren(face, el('span', 'num', q.rating.toFixed(2)), el('h2', '', p.name), el('p', '', q.provisional ? `${q.rounds} rds · provisional` : `${q.league} · #${q.rank}/${q.of}`), scale,
      el('small', '', `80% CI ${q.low.toFixed(2)}–${q.high.toFixed(2)} · ${q.rounds.toLocaleString('en')} rds · 1.00 = avg`), el('h3', '', `vs ${p.role.toLowerCase()}s`), list, act)
  }
  // Labels in the scene keep clear of every panel, the two bars and each other. Panels are measured now and then: layout reads are dear.
  let seen = 0, boxes = []
  const moved = () => { seen = 0 }
  const SOLID = ['#story', '#card', '#impact', '#scout', '#draw', '#about', '#intro', '#ta', '#tb', '#chance', '#demo', '#foot', '#killfeed']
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
    size(w, h) { vw = w; vh = h; measure(); moved(); for (const d of [...tags, ...calls, ...pops]) d._w = d._h = 0; const b = canvas.getBoundingClientRect(), r = Math.min(2, devicePixelRatio); if (!b.width || !b.height) return; W = b.width; H = b.height; canvas.width = Math.round(W * r); canvas.height = Math.round(H * r); plot() },
    draw(t, camera, wide, povId = null) {
      const i = Math.min(R.curve.length - 1, Math.floor(t * 2)), k = at(steps, t)
      const fresh = k >= 0 && steps[k][0] > R.curve[i][0] ? steps[k][1] : R.curve[i][1]
      const p = t >= R.end ? +(R.winner === us) : mine(fresh), P = pct(p)
      if (P !== shownP) { $('#pa').textContent = P + '%'; $('#pb').textContent = 100 - P + '%'; $('#bar i').style.width = P + '%'; shownP = P }
      const plant = plantEv, planted = plant && t >= plant.t, left = Math.max(0, planted ? 45 - (t - plant.t) : 100 - t)
      const c = t >= R.end ? `${R.teams[R.winner]} win` : `${planted ? 'Spike ' : ''}${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`
      if (c !== shownClock) { $('#clock').textContent = shownClock = c; $('#clock').classList.toggle('spike', !!planted) }
      const alive = count(t), key = alive.join()
      if (key !== shownAlive) { for (const [id, m] of men) m.classList.toggle('dead', actors.get(id).dead); shownAlive = key }
      const b = at(beats.map(e => [e.t]), t)
      lastT = t; lastB = b
      const done = b === beats.length - 1 && t >= Math.min(R.end - .3, Math.max(R.end - 3, beats[b]?.t ?? 0)) // the result is told when it happens, not after the last kill
      if (killfeed) {
        const recent = beats.filter(e => t >= e.t && t - e.t <= 6.5).slice(-4)
        const fKey = recent.map(e => e.t).join(',')
        if (fKey !== shownFeed) {
          shownFeed = fKey
          killfeed.replaceChildren(...recent.map(e => {
            const team = e.actor ? R.players[e.actor].team : R.att
            const row = el('button', 'kf-row')
            row.type = 'button'
            row.dataset.t = String(e.t)
            row.style.setProperty('--kc', HEX[team])
            if (e.actor) row.append(el('b', 'kf-act', name(e.actor)))
            row.append(el('span', 'kf-wep', actPill(e)))
            if (e.kind === 'kill' && e.target) {
              const vt = R.players[e.target]?.team
              const vic = el('b', 'kf-vic', name(e.target))
              if (vt) vic.style.color = HEX[vt]
              row.append(vic)
            }
            if (!settled(e)) {
              const d = e.d * (team === R.att ? 1 : -1)
              const sw = el('span', 'kf-sw', signed(d))
              if (Math.abs(d) >= .1) sw.classList.add('big')
              row.append(sw)
            }
            row.title = `Jump to ${title(e)} (${clock(e.t)})`
            row.onclick = ev => { ev.stopPropagation(); seek(Math.max(0, e.t - 1.5)) }
            return row
          }))
          moved()
        }
        for (let idx = 0; idx < recent.length; idx++) {
          const age = t - recent[idx].t, row = killfeed.children[idx]
          if (row) row.style.opacity = age > 5.3 ? Math.max(0, (6.5 - age) / 1.2).toFixed(2) : '1'
        }
      }
      if (b !== shownBeat || done !== over) { over = done; tell(b); shownBeat = b
        const loud = R.events.find(e => e.kind === 'explode' && e.t <= t), box = $('#spike'); box.hidden = !loud || settled(loud); if (loud) box.textContent = `The spike's detonation: ${signed(mine(1) > mine(0) ? loud.d : -loud.d)} for ${R.teams[us]}. It belongs to no single player.` }
      // Live multi-metric pills in #g-metrics
      if (gMetrics) {
        const curBeat = b >= 0 ? beats[b] : null
        const sw = curBeat && !settled(curBeat) ? signed(curBeat.d * (usAtt ? 1 : -1)) : ''
        let nKills = 0; while (nKills < killTimes.length && killTimes[nKills] <= t) nKills++
        let nCasts = 0; while (nCasts < castTimes.length && castTimes[nCasts] <= t) nCasts++
        let lu = 0, lt = 0
        if (hasGear) for (const [id, a] of actors) if (!a.dead) { const cost = gear.get(id) ?? 0; if (a.info.team === us) lu += cost; else lt += cost }
        const mKey = `${P}|${sw}|${alive[0]}v${alive[1]}|${lu}|${lt}|${nKills}|${nCasts}`
        if (mKey !== shownMetrics) {
          shownMetrics = mKey
          const pWin = el('span', 'gm gm-win'), pAlive = el('span', 'gm gm-alive'), pEv = el('span', 'gm gm-ev', `${nKills}K · ${nCasts} util`)
          pWin.append(el('b', P >= 50 ? 'c-us' : 'c-them', P + '%'))
          if (sw) pWin.append(el('small', 'gm-sw', sw))
          pAlive.append(el('b', 'c-us', String(alive[0])), el('small', '', 'v'), el('b', 'c-them', String(alive[1])))
          const nodes = [pWin, pAlive]
          if (hasGear) { const pLoad = el('span', 'gm gm-load'); pLoad.append(fmtK(lu), el('small', '', '/'), fmtK(lt)); nodes.push(pLoad) }
          nodes.push(pEv)
          gMetrics.replaceChildren(...nodes)
        }
      }
      // table, best first
      const list = [...rows.keys()].map(id => { const G = gains.get(id), j = at(G, t); return [id, j < 0 ? 0 : G[j][1]] }).sort((a, z) => z[1] - a[1])
      list.forEach(([id, x], rank) => { const o = rows.get(id), s = signed(x)
        if (s !== o.shown) { o.v.textContent = s === '−0' ? '+0' : s; o.shown = s; const w = Math.abs(x) / widest * 50; o.bar.style.width = w + '%'; o.bar.style.left = (x < 0 ? 50 - w : 50) + '%' }
        if (rank !== o.rank) { o.r.style.order = rank; o.rank = rank }
        o.r.classList.toggle('dead', actors.get(id).dead) })
      // names over heads first, then what was just used, then what just happened
      const busy = panels(), put = []; laid = []; let n = 0
      for (const [id, a] of actors) { const d = tags[n++], at2 = (a.dead || id === povId) ? null : place(a.pos.x, a.pos.y + (wide ? .6 : 2.15), a.pos.z, camera)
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
      paintPlayhead(t, b)
    }
  }
}
