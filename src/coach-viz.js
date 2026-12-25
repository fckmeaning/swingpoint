// Visual telemetry components for the Season review page: CI whisker, 3-card telemetry deck, and map timing histogram.
import { day, el, nice, pct, signed, svg } from './util.js'
import { teamOf } from './stats.js'

// Compact 58x12 inline 95% confidence interval whisker centered on zero.
export function ciMiniSvg(m, half, max = .3, plain = false) {
  const low = m - half, high = m + half
  const toX = v => 29 + Math.max(-25, Math.min(25, v / max * 25))
  const c = low <= 0 && high >= 0 ? 'var(--soft)' : plain ? 'var(--on)' : m > 0 ? '#087a8c' : '#d62839'
  const s = svg('svg', { class: 'ci-mini', viewBox: '0 0 58 12', width: 58, height: 12, 'aria-hidden': 'true' })
  s.append(
    svg('line', { x1: 29, x2: 29, y1: 1, y2: 11, stroke: 'currentColor', opacity: .35, 'stroke-width': 1 }),
    svg('line', { x1: toX(low).toFixed(1), x2: toX(high).toFixed(1), y1: 6, y2: 6, stroke: c, 'stroke-width': 2, 'stroke-linecap': 'round' }),
    svg('circle', { cx: toX(m).toFixed(1), cy: 6, r: 2.6, fill: c })
  )
  return s
}

// Aggregate one situation key across att/def (or active side filter) weighted by round count.
function aggResult(G, what) {
  const rows = G.results.filter(x => x.what === what)
  if (!rows.length) return null
  let n = 0, wSum = 0, oSum = 0
  for (const r of rows) { n += r.n; wSum += r.won * r.n; oSum += r.odds * r.n }
  if (!n) return null
  return { won: wSum / n, odds: oSum / n, n }
}

// ---------- Card 1: Season Form (Match-by-Match Trajectory) ----------
function formCard(D, G, F) {
  const card = el('div', 'viz-card viz-form')
  const map = new Map()
  for (const x of G.rounds) {
    const sid = x.r.sid
    const foeId = x.s === 'att' ? x.r.def : x.r.att
    let m = map.get(sid)
    if (!m) { m = { sid, date: x.r.date, foe: D.teams[foeId] ?? 'Opponent', won: 0, n: 0 }; map.set(sid, m) }
    m.n++; if (x.won) m.won++
  }
  const matches = [...map.values()].map(m => ({ ...m, wr: m.won / m.n })).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.sid < b.sid ? -1 : 1)
  const head = el('div', 'viz-head')
  head.append(el('span', 'viz-title', 'Season form'))

  const pills = el('div', 'form-pills')
  pills.setAttribute('aria-label', 'Recent match results')
  for (const m of matches.slice(-5)) {
    const ch = m.wr > .5 ? 'W' : m.wr < .5 ? 'L' : 'T'
    const p = el('span', 'fp ' + ch.toLowerCase(), ch)
    p.title = `${day(m.date, true)} vs ${m.foe}: ${m.won}-${m.n - m.won} (${pct(m.wr)})`
    pills.append(p)
  }
  head.append(pills)
  card.append(head)

  const W = 276, H = 74, padL = 10, padR = 30, padY = 9
  const s = svg('svg', { class: 'spark-svg', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Match win rate across ${matches.length} matches` })
  const X = i => matches.length === 1 ? (padL + W - padR) / 2 : padL + i / (matches.length - 1) * (W - padL - padR)
  const Y = v => padY + (1 - v) * (H - padY * 2)
  const midY = Y(.5)
  s.append(svg('line', { x1: padL, x2: W - padR, y1: midY, y2: midY, stroke: 'rgba(236,232,225,.24)', 'stroke-dasharray': '3 3', 'stroke-width': 1 }))
  s.append(svg('text', { x: W - padR + 5, y: midY + 3, 'text-anchor': 'start', class: 'viz-axis' }, '50%'))

  if (matches.length >= 2) {
    const pts = matches.map((m, i) => [X(i), Y(m.wr)])
    const lineStr = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
    const defs = svg('defs')
    const cidTop = `sf-t-${F.team}-${matches.length}`, cidBot = `sf-b-${F.team}-${matches.length}`
    const cpT = svg('clipPath', { id: cidTop }); cpT.append(svg('rect', { x: 0, y: 0, width: W, height: midY }))
    const cpB = svg('clipPath', { id: cidBot }); cpB.append(svg('rect', { x: 0, y: midY, width: W, height: H - midY }))
    defs.append(cpT, cpB); s.append(defs)
    const areaStr = `${pts[0][0].toFixed(1)},${midY} ${lineStr} ${pts.at(-1)[0].toFixed(1)},${midY}`
    s.append(
      svg('polygon', { points: areaStr, fill: 'rgba(47,211,230,.22)', 'clip-path': `url(#${cidTop})` }),
      svg('polygon', { points: areaStr, fill: 'rgba(255,70,85,.18)', 'clip-path': `url(#${cidBot})` }),
      svg('polyline', { points: lineStr, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 1.8, 'stroke-linejoin': 'round' })
    )
  }
  matches.forEach((m, i) => {
    const dot = svg('circle', { cx: X(i).toFixed(1), cy: Y(m.wr).toFixed(1), r: matches.length > 24 ? 2.4 : 3.4, fill: m.wr >= .5 ? 'var(--us)' : 'var(--lo)', stroke: 'var(--bg)', 'stroke-width': 1.2 })
    dot.append(svg('title', {}, `${day(m.date, true)} vs ${m.foe}: ${m.won}-${m.n - m.won} (${pct(m.wr)})`))
    s.append(dot)
  })
  card.append(s)

  // Compute current streak and best match
  let streak = 0, sType = ''
  for (let i = matches.length - 1; i >= 0; i--) {
    const ch = matches[i].wr > .5 ? 'W' : matches[i].wr < .5 ? 'L' : 'T'
    if (ch === 'T') break
    if (!sType) { sType = ch; streak = 1 } else if (ch === sType) streak++; else break
  }
  const best = [...matches].sort((a, b) => b.wr - a.wr || b.n - a.n)[0]
  const foot = el('div', 'viz-foot')
  foot.append(
    el('span', '', `Best: ${pct(best.wr)} vs ${best.foe}`),
    el('b', 'streak ' + (sType === 'W' ? 'pos' : sType === 'L' ? 'neg' : ''), sType ? `${streak}${sType} streak` : 'Even'),
    el('span', '', `${matches.length}m`)
  )
  card.append(foot)
  return card
}

// ---------- Card 2: Round Outcomes & Economy Ladder ----------
const HOW_META = [
  ['opponentEliminated', 'Elim', '#2fd3e6'],
  ['bombExploded', 'Spike', '#ffd35a'],
  ['bombDefused', 'Defuse', '#5b8def'],
  ['timeExpired', 'Time', '#7a8c9e'],
]
const ECON_META = [
  ['pistol', 'Pistol'],
  ['eco', 'Eco'],
  ['versus_eco', 'vs Eco'],
  ['full_buy', 'Full'],
]
function econCard(G) {
  const card = el('div', 'viz-card viz-econ')
  const head = el('div', 'viz-head')
  head.append(el('span', 'viz-title', 'Outcomes & economy'))
  card.append(head)

  // Win condition stacked bar (rounds won by this team)
  const won = G.rounds.filter(x => x.won), totalWon = won.length
  const seg = el('div', 'seg-bar')
  seg.setAttribute('aria-label', 'Round win conditions')
  const leg = el('div', 'seg-leg')
  for (const [k, label, col] of HOW_META) {
    const cnt = won.filter(x => x.r.how === k).length
    if (totalWon && cnt) {
      const i = el('i'); i.style.flex = String(cnt); i.style.background = col
      i.title = `${label}: ${cnt} of ${totalWon} wins (${pct(cnt / totalWon)})`
      seg.append(i)
    }
    const lp = el('span', 'seg-pill')
    const sw = el('i'); sw.style.background = col
    lp.append(sw, `${label} ${totalWon ? pct(cnt / totalWon) : '0%'}`)
    leg.append(lp)
  }
  if (!totalWon) { const i = el('i'); i.style.flex = '1'; i.style.background = 'rgba(236,232,225,.12)'; seg.append(i) }
  card.append(seg, leg)

  // Economy win-rate ladder
  const ladder = el('div', 'econ-ladder')
  for (const [k, label] of ECON_META) {
    const a = aggResult(G, k)
    const row = el('div', 'econ-row')
    const tr = el('span', 'econ-track')
    if (a) {
      const fill = el('i', a.won >= a.odds ? 'pos' : 'neg')
      fill.style.width = Math.max(2, Math.min(100, Math.round(a.won * 100))) + '%'
      const tick = el('u')
      tick.style.left = Math.max(1, Math.min(99, Math.round(a.odds * 100))) + '%'
      tick.title = `Expected odds: ${pct(a.odds)}`
      tr.append(fill, tick)
      row.title = `${label}: won ${pct(a.won)} vs ${pct(a.odds)} odds (${a.n} rds)`
      row.append(el('span', 'econ-lbl', label), tr, el('b', 'econ-num', pct(a.won)), el('small', 'econ-n', `${a.n}`))
    } else {
      row.append(el('span', 'econ-lbl', label), tr, el('b', 'econ-num mute', '–'), el('small', 'econ-n', '0'))
    }
    ladder.append(row)
  }
  card.append(ladder)
  return card
}

// ---------- Card 3: Tactical Profile (6-Axis Radar SVG) ----------
const RADAR_AXES = [
  ['pistol', 'Pistol'],
  ['full_buy', 'Full Buy'],
  ['up_first', '5v4 Lead'],
  ['down_first', '4v5 Down'],
  ['after_plant', 'Post-Plant'],
  ['retake', 'Retake'],
]
function radarCard(G) {
  const card = el('div', 'viz-card viz-radar')
  const head = el('div', 'viz-head')
  head.append(el('span', 'viz-title', 'Tactical profile'))
  const leg = el('div', 'radar-leg')
  const s1 = el('span'); s1.append(el('i', 'rl-team'), 'Win %')
  const s2 = el('span'); s2.append(el('i', 'rl-odds'), 'Odds')
  leg.append(s1, s2); head.append(leg)
  card.append(head)

  const W = 260, H = 158, cx = 130, cy = 79, R = 56, N = RADAR_AXES.length
  const pt = (i, val) => {
    const a = -Math.PI / 2 + i * (Math.PI * 2 / N)
    return [cx + Math.cos(a) * R * val, cy + Math.sin(a) * R * val]
  }
  const s = svg('svg', { class: 'radar-svg', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': '6-axis tactical profile comparing win rate to expected odds' })
  // Rings (25%, 50%, 75%, 100%)
  for (const frac of [.25, .5, .75, 1]) {
    const pts = RADAR_AXES.map((_, i) => pt(i, frac).map(v => v.toFixed(1)).join(',')).join(' ')
    s.append(svg('polygon', { points: pts, fill: 'none', stroke: frac === .5 ? 'rgba(236,232,225,.24)' : 'rgba(236,232,225,.1)', 'stroke-width': frac === .5 ? 1 : .8 }))
  }
  // Spokes & perimeter labels
  const data = RADAR_AXES.map(([k, label]) => ({ k, label, a: aggResult(G, k) }))
  data.forEach((d, i) => {
    const [x2, y2] = pt(i, 1)
    s.append(svg('line', { x1: cx, y1: cy, x2: x2.toFixed(1), y2: y2.toFixed(1), stroke: 'rgba(236,232,225,.12)', 'stroke-width': .8 }))
    const [lx, ly] = pt(i, 1.24)
    const anchor = Math.abs(lx - cx) < 10 ? 'middle' : lx > cx ? 'start' : 'end'
    const dy = ly < cy - 35 ? -2 : ly > cy + 35 ? 6 : 3
    s.append(svg('text', { x: lx.toFixed(1), y: (ly + dy).toFixed(1), 'text-anchor': anchor, class: 'radar-lbl' }, d.label))
  })
  // Polygons (substitute .5 when a filtered slice has no rounds on an axis)
  const oddsPts = data.map((d, i) => pt(i, d.a ? d.a.odds : .5).map(v => v.toFixed(1)).join(',')).join(' ')
  const winPts = data.map((d, i) => pt(i, d.a ? d.a.won : 0).map(v => v.toFixed(1)).join(',')).join(' ')
  s.append(
    svg('polygon', { points: oddsPts, fill: 'rgba(147,160,172,.1)', stroke: 'rgba(196,204,212,.72)', 'stroke-dasharray': '3 2.5', 'stroke-width': 1.3 }),
    svg('polygon', { points: winPts, fill: 'rgba(47,211,230,.24)', stroke: 'var(--us)', 'stroke-width': 1.8 })
  )
  data.forEach((d, i) => {
    if (!d.a) return
    const [px, py] = pt(i, d.a.won)
    const up = d.a.won >= d.a.odds
    const c = svg('circle', { cx: px.toFixed(1), cy: py.toFixed(1), r: 3.3, fill: up ? 'var(--us)' : 'var(--lo)', stroke: 'var(--bg)', 'stroke-width': 1.2 })
    c.append(svg('title', {}, `${d.label}: ${pct(d.a.won)} won vs ${pct(d.a.odds)} odds (${signed(d.a.won - d.a.odds, 0)} pts, ${d.a.n} rds)`))
    s.append(c)
  })
  card.append(s)
  return card
}

export function drawVizDeck(box, D, G, F) {
  if (!box) return
  if (!G.rounds.length) { box.hidden = true; return }
  box.hidden = false
  box.replaceChildren(formCard(D, G, F), econCard(G), radarCard(G))
}

// 10-second bucket timing distribution strip directly below the map canvas.
export function drawMapHistogram(box, dots, tone = 'lo') {
  if (!box) return
  if (!dots || dots.length < 3) { box.hidden = true; return }
  box.hidden = false
  const bins = new Array(10).fill(0)
  for (const d of dots) {
    const t = Number.isFinite(d.t) ? d.t : 0
    const idx = Math.max(0, Math.min(9, Math.floor(t / 10)))
    bins[idx]++
  }
  const peak = Math.max(...bins)
  const peakIdx = bins.indexOf(peak)
  const total = bins.reduce((a, b) => a + b, 0) || 1

  const head = el('div', 'mh-head')
  head.append(
    el('span', 'mh-title', 'Timing distribution'),
    el('span', 'mh-peak ' + tone, `Peak ${peakIdx * 10}–${(peakIdx + 1) * 10}s (${pct(peak / total)})`)
  )
  const bars = el('div', 'mh-bars')
  bars.setAttribute('role', 'img')
  bars.setAttribute('aria-label', `Event timing across round: peak at ${peakIdx * 10} to ${(peakIdx + 1) * 10} seconds`)
  bins.forEach((n, i) => {
    const col = el('div', 'mh-col')
    const bar = el('i', (i === peakIdx ? 'peak ' : '') + tone)
    bar.style.height = n ? Math.max(10, Math.round(n / peak * 100)) + '%' : '2%'
    col.title = `${i * 10}–${(i + 1) * 10}s: ${n} spot${n === 1 ? '' : 's'} (${pct(n / total)})`
    col.append(bar)
    bars.append(col)
  })
  const axis = el('div', 'mh-axis')
  for (const lbl of ['0s', '30s', '60s', '90s']) axis.append(el('span', '', lbl))
  box.replaceChildren(head, bars, axis)
}

// ---------- Interactive Player Tactical Spotlight ----------
const WEP_COLORS = ['#2ce5d8', '#ff4655', '#f6c852', '#5b8def', '#6c7e90']
export function drawPlayerSpotlight(box, { D, G, F, playerId, operator, onFilterPlayer, onOpenOp }) {
  if (!box) return
  if (!playerId || !D.players[playerId] || !G?.rounds?.length) { box.hidden = true; return }
  let rounds = 0, k = 0, d = 0, fk = 0, fd = 0, traded = 0, net = 0
  const agents = new Map(), weapons = new Map()
  for (const { r } of G.rounds) {
    if (teamOf(D, r, playerId) === F.team) {
      rounds++
      const ag = r.agents[playerId]
      if (ag) agents.set(ag, (agents.get(ag) || 0) + 1)
    }
    r.kills.forEach((ev, i) => {
      if (F.weapon && ev[3] !== F.weapon) return
      if (ev[1] === playerId) {
        k++; net += ev[8]; if (!i) fk++
        const w = ev[3] || 'other'
        weapons.set(w, (weapons.get(w) || 0) + 1)
      } else if (ev[2] === playerId) {
        d++; net -= ev[8]; traded += ev[9]; if (!i) fd++
      }
    })
  }
  if (!rounds) { box.hidden = true; return }
  box.hidden = false
  const pname = D.players[playerId][0], tname = D.teams[F.team] || ''
  const net100 = net / rounds
  const hasOp = !!operator?.groups?.some(g => g.team === F.team && g.player === playerId && g.rates?.equipped?.yes > 0)
  const isFiltered = F.player === playerId

  // Left column: identity, Net/100, Agent Pool, actions
  const left = el('div', 'ps-left')
  const head = el('div', 'ps-head')
  const meta = el('div', 'ps-meta')
  meta.append(el('span', 'ps-team', tname), el('span', 'ps-rds', `${rounds} rds · ${k}/${d} K/D`))
  const netBox = el('div', 'ps-net ' + (net100 >= 0 ? 'pos' : 'neg'), signed(net100, 1))
  netBox.append(el('small', '', 'net / 100 rds'))
  head.append(el('div', 'ps-id', ''), netBox)
  head.firstChild.append(el('h4', '', pname), meta)
  left.append(head)

  const agSorted = [...agents.entries()].sort((a, b) => b[1] - a[1])
  if (agSorted.length) {
    const agWrap = el('div', 'ps-agents')
    for (const [ag, n] of agSorted.slice(0, 5)) {
      const chip = el('span', 'ps-ag-chip', nice(ag))
      chip.append(el('b', '', String(n)))
      agWrap.append(chip)
    }
    left.append(agWrap)
  }

  const acts = el('div', 'ps-acts')
  const fBtn = el('button', 'ps-btn', isFiltered ? 'Clear player filter' : `Filter by ${pname}`)
  fBtn.type = 'button'; fBtn.setAttribute('aria-pressed', isFiltered)
  fBtn.onclick = () => onFilterPlayer(isFiltered ? '' : playerId)
  acts.append(fBtn)
  if (hasOp) {
    const opBtn = el('button', 'ps-btn ps-btn-op', 'Operator profile →')
    opBtn.type = 'button'
    opBtn.onclick = () => onOpenOp(playerId)
    acts.append(opBtn)
  }
  left.append(acts)

  // Right column: weapon kills stacked bar, opening duels dual bar, trade protection gauge
  const right = el('div', 'ps-right')

  const wWrap = el('div', 'ps-block')
  wWrap.append(el('span', 'ps-lbl', `Weapon kills (${k})`))
  const wSorted = [...weapons.entries()].sort((a, b) => b[1] - a[1])
  const topW = wSorted.slice(0, 4)
  const otherN = wSorted.slice(4).reduce((s, [, n]) => s + n, 0)
  if (otherN) topW.push(['other', otherN])
  const wBar = el('div', 'ps-wep-bar')
  const wLeg = el('div', 'ps-wep-leg')
  if (k) {
    topW.forEach(([w, n], i) => {
      const col = WEP_COLORS[i % WEP_COLORS.length]
      const seg = el('i'); seg.style.flex = String(n); seg.style.background = col
      seg.title = `${nice(w)}: ${n} kill${n === 1 ? '' : 's'} (${pct(n / k)})`
      wBar.append(seg)
      const lp = el('span', 'ps-wl')
      const sw = el('i'); sw.style.background = col
      lp.append(sw, `${nice(w)} ${n}`)
      wLeg.append(lp)
    })
  } else {
    const seg = el('i'); seg.style.flex = '1'; seg.style.background = 'rgba(236,232,225,.12)'; wBar.append(seg)
    wLeg.append(el('span', 'ps-wl mute', 'No kills in current filter'))
  }
  wWrap.append(wBar, wLeg)

  const odWrap = el('div', 'ps-block')
  const odTot = Math.max(1, fk + fd)
  odWrap.append(el('span', 'ps-lbl', `Opening duels · ${fk} FK / ${fd} FD`))
  const odBar = el('div', 'ps-duels')
  const fkFill = el('i', 'fk'); fkFill.style.flex = String(fk || (fd ? 0 : 1))
  const fdFill = el('i', 'fd'); fdFill.style.flex = String(fd || (fk ? 0 : 1))
  if (fk) odBar.append(fkFill)
  if (fd) odBar.append(fdFill)
  if (!fk && !fd) { const empty = el('i', 'none'); empty.style.flex = '1'; odBar.append(empty) }
  const odMeta = el('div', 'ps-od-meta')
  odMeta.append(
    el('span', 'c-pos', `${fk} won (${fk + fd ? pct(fk / odTot) : '–'})`),
    el('span', 'c-neg', `${fd} lost (${fk + fd ? pct(fd / odTot) : '–'})`)
  )
  odWrap.append(odBar, odMeta)

  const trWrap = el('div', 'ps-block')
  const trRate = d ? traded / d : 0
  trWrap.append(el('span', 'ps-lbl', `Trade protection · ${d ? `${traded}/${d} deaths (${pct(trRate)})` : '0 deaths'}`))
  const trTrack = el('div', 'ps-tr-track')
  const trFill = el('i'); trFill.style.width = (d ? Math.max(2, Math.round(trRate * 100)) : 0) + '%'
  trTrack.append(trFill)
  trWrap.append(trTrack)

  right.append(wWrap, odWrap, trWrap)

  const card = el('div', 'ps-card')
  card.append(left, right)
  box.replaceChildren(card)
}
