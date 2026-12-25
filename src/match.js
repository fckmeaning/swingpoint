// One match: drop a file, get its review, and line up your own recording with it.
import '@fontsource-variable/overpass'
import './coach.css'
import './demo.css'
import { DEMO, homeTeam } from './home.js'
import { tabs } from './tabs.js'
import { $, clock, day, el, json, keepFocus, keepPlace, nice, pct, signed, svg } from './util.js'
import { NAME } from './words.js'

const matches = () => json('/data/matches/index.json', [])
const id = new URLSearchParams(location.search).get('id') ?? (DEMO ? (await matches()).at(-1)?.id : null) // the demo opens its finished review
if (id && /^[\w-]{1,40}$/.test(id)) review(id); else begin()

// ---------- adding a match ----------
async function begin() {
  $('#start').hidden = false; $('#new').setAttribute('aria-current', 'page')
  const list = await matches()
  $('#old').replaceChildren(...list.length ? list.slice().reverse().map(m => { const a = el('a', 'old', m.teams.join(' vs ')); a.href = `?id=${m.id}`; a.append(el('span', '', `${day(m.date, true)}, ${m.maps.map(nice).join(', ')}, ${m.rounds} rounds`)); return a }) : [el('p', 'empty', 'None yet. The first one you add appears here.')])
  const drop = $('#drop'), input = $('#file')
  if (DEMO) { drop.hidden = $('#start .sub').hidden = true; return } // a hosted demo has no analysis service
  let busy = false
  const say = (x, share) => { $('#job').hidden = false; $('#job p').textContent = x; $('#job progress').value = share }
  const fail = x => { busy = false; $('#job').hidden = true; $('#problem').hidden = false; $('#problem').textContent = x }
  const post = async (url, body) => { let r; try { r = await fetch(url, { method: 'POST', body, headers: { 'X-Intake': '1' } }) } catch { throw new Error('The analysis service is not running. Start the app again and retry.') }
    const j = await r.json().catch(() => ({ error: 'The analysis service is not running. Start the app again and retry.' })); if (!r.ok) throw new Error(j.error); return j }
  async function take(files) {
    if (busy || !files.length) return
    busy = true; $('#problem').hidden = true
    try {
      const got = {}
      for (const f of files) { say(`Adding ${f.name}`, .02); const j = await post('/api/file', f); got[j.kind] = j.file }
      if (!got.match) throw new Error('That is an ability positions file. Add the match file together with it.')
      const { job } = await post('/api/run', JSON.stringify({ feed: got.match, extra: got.abilities ?? null }))
      for (;;) { const s = await fetch(`/api/job/${job}`).then(r => r.json()); if (s.error) throw new Error(s.error); say(s.step, s.share); if (s.match) { location.href = `?id=${s.match}`; return } await new Promise(f => setTimeout(f, 400)) }
    } catch (e) { fail(e.message) }
    input.value = ''
  }
  input.onchange = () => take([...input.files])
  // anywhere on the page: a near miss must not make the browser open the file
  addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over') }); addEventListener('dragleave', e => { if (!e.relatedTarget) drop.classList.remove('over') })
  addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); take([...e.dataTransfer.files]) })
}

// ---------- the review ----------
const HOW = { opponentEliminated: 'by elimination', bombDefused: 'by defuse', bombExploded: 'with the spike', timeExpired: 'on time' }
async function review(id) {
  const M = await fetch(`/data/matches/${id}.json`).then(r => r.ok ? r.json() : null).catch(() => null)
  if (!M) { $('#scope').textContent = DEMO ? 'This match is not in the demo. Choose one below.' : 'This match is not here. Add its file below.'; return begin() }
  const open = tabs($('#evidence')), asked = new URLSearchParams(location.search); $('#report').hidden = false; $('#new').setAttribute('aria-current', 'page')
  const T = Object.keys(M.teams), P = M.players, by = new Map(M.rounds.map(r => [r.id, r])), who = p => P[p]?.[0] ?? 'Unknown'
  const wins = t => M.games.filter(g => g.score[t] > g.score[T.find(x => x !== t)]).length
  let us = T.includes(asked.get('team')) ? asked.get('team') : homeTeam(T, M.home) ?? T[0], pick = by.get(asked.get('round')) ?? null
  const them = () => T.find(t => t !== us), color = t => t === us ? 'var(--us)' : 'var(--lo)', mapNo = r => M.games.find(g => g.id === r.game)
  const of = (r, p) => us === r.att ? p : 1 - p

  // ----- recording -----
  const film = $('video'), key = f => `sync:${id}:${f.name}:${f.size}`; let shift = null, file = null
  const at = (r, t) => shift + r.t0 + t
  const state = x => { $('#state').textContent = x }
  function show(r, t) {
    if (!file) { $('#video').scrollIntoView({ block: 'center' }); state(''); return }
    if (shift === null) { state('Mark the start of a round first, then this opens the right second.'); return }
    const s = at(r, t) - 4
    if (s < 0 || (isFinite(film.duration) && s > film.duration)) { state(`Round ${r.n} on ${nice(r.map)} is outside this recording.`); return }
    film.currentTime = s; film.play().catch(() => {}); state(`${nice(r.map)}, round ${r.n}, ${clock(Math.max(0, t - 4))} into the round`); $('#video').scrollIntoView({ block: 'nearest' })
  }
  $('#clip').onchange = e => { file = e.target.files[0]; if (!file) return; if (film.src) URL.revokeObjectURL(film.src); film.src = URL.createObjectURL(file); $('#none').hidden = true; $('#player').hidden = false
    shift = null; try { const v = localStorage.getItem(key(file)); if (v !== null && isFinite(+v)) shift = +v } catch {}
    state(shift === null ? 'Pause where barriers drop, pick that round, and press Live at this frame.' : 'Synced from last session.') }
  film.onerror = () => { if (file) state('Unsupported format. Use MP4 (H.264).') }
  const keep = () => { try { localStorage.setItem(key(file), shift) } catch {} }
  $('#which').replaceChildren(...M.rounds.map(r => new Option(`${nice(r.map)}, round ${r.n}`, r.id)))
  $('#mark').onclick = () => { const r = by.get($('#which').value); shift = film.currentTime - r.t0; keep(); state(`Synced to ${nice(r.map)} R${r.n}. Every moment now jumps to video.`) }
  document.querySelectorAll('#sync [data-d]').forEach(b => b.onclick = () => { if (shift === null) return state('Mark a round start first.'); shift += +b.dataset.d; film.currentTime += +b.dataset.d; keep(); state(`Shifted ${b.dataset.d > 0 ? '+' : '−'}1 s.`) })

  // ----- moments -----
  const line = e => ({ kill: () => `${who(e.who)} kills ${who(e.on)}${e.with ? ` (${nice(e.with)})` : ''}`, plant: () => `${who(e.who)} plants the spike`, defuse_start: () => `${who(e.who)} starts defuse`, defuse: () => `${who(e.who)} defuses`, explode: () => 'Spike explodes' })[e.kind]()
  function moment(r, t, big, head, sub, mag = null) {
    const m = el('div', 'm'), p = el('p', '', head), go = el('div', 'go'), v = el('button', '', 'Video'); p.append(el('span', '', sub)); v.type = 'button'; v.onclick = () => show(r, t)
    const num = el('b', 'n' + (mag != null && Math.abs(mag) >= .005 ? (mag > 0 ? ' pos' : ' neg') : ''), big)
    if (mag != null && Math.abs(mag) >= .005) {
      const bar = el('span', 'm-bar'), fill = el('i', mag > 0 ? 'pos' : 'neg')
      bar.setAttribute('aria-hidden', 'true'); fill.style.width = Math.max(4, Math.min(100, Math.round(Math.abs(mag) * 100))) + '%'
      bar.append(fill); p.append(bar)
    }
    if (r.open) { const a = el('a', '', '3D'); a.href = `/?round=${r.id}&t=${Math.max(0, t - 4).toFixed(1)}&match=${id}&team=${us}`; go.append(a) } go.append(v); m.append(num, p, go); return m
  }
  const place = r => `${nice(r.map)}, round ${r.n}`, none = x => [el('p', 'empty', x)]

  function round(r) {
    pick = r; history.replaceState(null, '', `?${new URLSearchParams({ id, team: us, round: r.id })}`); $('#which').value = r.id; document.querySelectorAll('.cols button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === r.id))
    $('#hr').textContent = `${place(r)}: ${M.teams[r.winner]} win ${HOW[r.how] ?? ''}`; $('#rsub').textContent = `${M.teams[us]} ${us === r.att ? 'ATK' : 'DEF'}${r.seen?.site === undefined ? '' : r.seen.known ? ` · Site read at ${clock(r.seen.known)} (${Math.round(r.seen.plant - r.seen.known)}s pre-plant)` : ' · Site unreadable pre-plant'}`
    chart(r)
    $('#steps').replaceChildren(...r.steps.map(e => { const d = us === r.att ? e.d : -e.d; return moment(r, e.t, signed(d), line(e), `${clock(e.t)} · ${pct(of(r, e.p - e.d))} → ${pct(of(r, e.p))}`, d) }))
  }
  // Dual-shaded win-chance area chart with 25/50/75% gridlines and spike-plant marker.
  function chart(r) {
    const W = Math.max(240, $('#curve').clientWidth || 600), H = 180, L = 34, R = W - 8, T = 10, B = H - 22
    const X = t => L + t / r.end * (R - L), Y = p => T + (1 - p) * (B - T), midY = Y(.5)
    const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMidYMid meet', role: 'img', 'aria-label': `Chance to win over the round, ending ${r.winner === us ? 'won' : 'lost'}` })
    const defs = svg('defs')
    const cpT = svg('clipPath', { id: 'mc-top' }); cpT.append(svg('rect', { x: L, y: 0, width: R - L, height: midY }))
    const cpB = svg('clipPath', { id: 'mc-bot' }); cpB.append(svg('rect', { x: L, y: midY, width: R - L, height: H - midY }))
    defs.append(cpT, cpB); g.append(defs)
    for (const p of [0, .25, .5, .75, 1]) {
      g.append(svg('line', { x1: L, x2: R, y1: Y(p), y2: Y(p), stroke: p === .5 ? 'rgba(236,232,225,.28)' : 'rgba(236,232,225,.1)', 'stroke-dasharray': p === .5 ? '4 3' : '' }))
      if (p === 0 || p === .5 || p === 1) g.append(svg('text', { x: L - 6, y: Y(p) + 4, 'text-anchor': 'end' }, pct(p)))
    }
    for (let t = 0; t <= r.end; t += 30) g.append(svg('text', { x: X(t), y: H - 4, 'text-anchor': 'middle' }, clock(t)))
    const plant = r.steps.find(e => e.kind === 'plant')
    if (plant) {
      const px = X(plant.t)
      g.append(
        svg('rect', { x: px, y: T, width: Math.max(0, R - px), height: B - T, fill: 'rgba(255,211,90,.06)' }),
        svg('line', { x1: px, x2: px, y1: T, y2: B, stroke: 'rgba(255,211,90,.65)', 'stroke-dasharray': '3 3', 'stroke-width': 1.2 }),
        svg('text', { x: Math.min(R - 4, px + 4), y: T + 10, fill: '#ffd35a', 'font-size': 10, 'font-weight': 800, 'letter-spacing': '0.06em' }, 'SPIKE')
      )
    }
    const pts = [...r.curve.map(([t, p]) => [X(t), Y(of(r, p))]), [X(r.end), Y(+(r.winner === us))]]
    const lineStr = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
    const areaStr = `${pts[0][0].toFixed(1)},${midY} ${lineStr} ${pts.at(-1)[0].toFixed(1)},${midY}`
    g.append(
      svg('polygon', { points: areaStr, fill: 'rgba(47,211,230,.24)', 'clip-path': 'url(#mc-top)' }),
      svg('polygon', { points: areaStr, fill: 'rgba(255,70,85,.22)', 'clip-path': 'url(#mc-bot)' }),
      svg('polyline', { points: lineStr, fill: 'none', stroke: 'var(--us)', 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'clip-path': 'url(#mc-top)' }),
      svg('polyline', { points: lineStr, fill: 'none', stroke: 'var(--lo)', 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'clip-path': 'url(#mc-bot)' })
    )
    for (const e of r.steps) {
      const side = e.kind === 'explode' ? r.att : P[e.who]?.[1]
      const c = svg('circle', { cx: X(e.t).toFixed(1), cy: Y(of(r, e.p)).toFixed(1), r: 5.5, fill: e.kind === 'plant' || e.kind === 'explode' ? '#ffd35a' : side ? color(side) : 'var(--dim)', stroke: 'var(--bg)', 'stroke-width': 2 })
      c.append(svg('title', {}, `${clock(e.t)} ${line(e)}`))
      g.append(c)
    }
    $('#curve').replaceChildren(g)
  }

  function draw() {
    $('#title').textContent = `${M.teams[us]} ${wins(us)}\u2060–\u2060${wins(them())} ${M.teams[them()]}`; document.title = `${M.teams[us]} vs ${M.teams[them()]}: match review`
    $('#scope').textContent = `${day(M.date, true)} · ${M.games.map(g => `${nice(g.map)} ${g.score[us]}–${g.score[them()]}`).join(' · ')}${M.whole === false ? ' · Partial file' : ''}${M.abilities ? '' : ' · No ability data'}`
    $('#model').textContent = M.known ? '' : 'New team to model — match starts at even baseline.'
    keepFocus($('#teams'), () => $('#teams').replaceChildren(...T.map(t => { const b = el('button', '', M.teams[t]); b.type = 'button'; b.setAttribute('aria-pressed', t === us); b.onclick = () => { us = t; draw() }; return b })))
    $('#strip').replaceChildren(...M.games.map(g => { const d = el('div', 'map'), c = el('div', 'cols'), n = el('div', 'nums'), R = M.rounds.filter(r => r.game === g.id); d.style.width = `${R.length * 19 + (R.length > 12 ? 8 : 0)}px`
      for (const r of R) {
        if (r.n === 13) { const ht = el('i', 'ht'); ht.setAttribute('aria-hidden', 'true'); c.append(ht); n.append(el('span', 'ht-gap', '')) }
        const b = el('button'), i = el('i'); b.type = 'button'; b.dataset.id = r.id; b.title = `Round ${r.n}: ${M.teams[r.winner]}, lowest chance ${pct(r.low[0])}`; b.setAttribute('aria-label', b.title); i.style.setProperty('--c', color(r.winner)); i.style.height = Math.max(6, (1 - r.low[0]) * 100) + '%'; b.append(i); b.onclick = () => round(r); c.append(b); n.append(el('span', '', r.n % 3 === 1 ? r.n : ''))
      }
      d.append(el('h3', '', `${nice(g.map)} ${g.score[us]}–${g.score[them()]}`), c, n); return d }))
    const k = el('div', 'key'); for (const t of [us, them()]) { const s = el('span'), i = el('i'); i.style.setProperty('--c', color(t)); s.append(i, `${M.teams[t]} win`); k.append(s) } $('#strip').append(k); k.style.flexBasis = '100%'
    // lost from a strong spot: the highest chance the loser had and when it slipped
    const lost = M.rounds.filter(r => r.winner !== us && 1 - r.low[0] >= .75).sort((a, b) => a.low[0] - b.low[0])
    $('#lost').replaceChildren(...lost.length ? lost.slice(0, 6).map(r => { const worst = r.steps.filter(e => e.t >= r.low[1] && (us === r.att ? e.d : -e.d) < 0).sort((a, b) => us === r.att ? a.d - b.d : b.d - a.d)[0]; return moment(r, r.low[1], pct(1 - r.low[0]), place(r), worst ? `Key drop: ${line(worst)} (${signed(us === r.att ? worst.d : -worst.d)})` : `No deaths after peak · ${M.teams[r.winner]} win ${HOW[r.how] ?? ''}`, -(1 - r.low[0])) }) : none('None — no round lost from ≥75%.'))
    const turns = M.rounds.flatMap(r => r.steps.map(e => [r, e])).sort((a, b) => Math.abs(b[1].d) - Math.abs(a[1].d)).slice(0, 6)
    const decided = []
    $('#turns').replaceChildren(...turns.map(([r, e]) => { const d = us === r.att ? e.d : -e.d; return moment(r, e.t, signed(d), line(e), `${place(r)} · ${clock(e.t)}`, d) }))
    const S = {}; for (const r of M.rounds) for (const p in r.swing) { const s = S[p] ??= { n: 0, k: 0, d: 0, a: 0, net: 0, duel: 0, support: 0, spike: 0, death: 0 }, w = r.swing[p], [a, b, c] = r.count[p]; s.n++; s.k += a; s.d += b; s.a += c
      s.net += Object.values(w).reduce((x, y) => x + y, 0); s.duel += w.duel + w.damage; s.support += w.assist + w.trade + w.utility; s.spike += w.objective; s.death += w.death }
    const rows = Object.entries(S).sort((a, b) => (b[1].net - a[1].net)), top = Math.max(...rows.map(x => Math.abs(x[1].net))), f = x => (x < 0 ? '−' : '+') + Math.abs(x).toFixed(1)
    const tab = el('table'), h = el('tr'), body = el('tbody'); ['Player', 'Team', 'K', 'D', 'A', 'Net rounds', '', 'Gun fights', 'Support', 'Spike', 'Deaths'].forEach((x, i) => { const th = el('th', [1, 7, 8, 9, 10].includes(i) ? 'hide' : '', x); th.scope = 'col'; h.append(th) }); const th = el('thead'); th.append(h); tab.append(th, body)
    for (const [p, s] of rows) { const tr = el('tr'), bar = svg('svg', { 'aria-hidden': 'true' }), w = Math.abs(s.net) / top * 48; bar.append(svg('line', { x1: '50%', x2: '50%', y1: 0, y2: 30, stroke: '#ffffff40' }), svg('rect', { x: (s.net < 0 ? 50 - w : 50) + '%', width: w + '%', y: 10, height: 10, rx: 2, fill: color(P[p][1]) }))
      ;[[who(p)], [M.teams[P[p][1]], 'hide'], [s.k], [s.d], [s.a], [f(s.net)], [bar, 'ci'], [f(s.duel), 'hide'], [f(s.support), 'hide'], [f(s.spike), 'hide'], [f(s.death), 'hide']].forEach(([x, c]) => { const td = el('td', c); td.append(x); tr.append(td) }); body.append(tr) }
    $('#people').replaceChildren(tab)
    // the three things to say first, each opening its evidence
    const say = (big, head, sub, go) => { const b = el('button', 'f'), h = el('h3', '', head); b.type = 'button'; b.append(el('div', 'big', big), h, el('p', '', sub)); b.onclick = go; decided.push(b) }
    const look = r => { round(r); $('#hr').scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }) }
    const saved = M.rounds.filter(r => r.winner === us && 1 - r.low[0] >= .75).length
    const mom = $('#momentum')
    if (mom) {
      const h1 = M.rounds.filter(r => r.n <= 12), h2 = M.rounds.filter(r => r.n >= 13 && r.n <= 24), ot = M.rounds.filter(r => r.n > 24)
      const atk = M.rounds.filter(r => r.att === us), def = M.rounds.filter(r => r.def === us)
      const pis = M.rounds.filter(r => r.n === 1 || r.n === 13)
      const wOf = arr => arr.filter(r => r.winner === us).length
      const tile = (lbl, ...kids) => { const d = el('div', 'mm-tile'); d.append(el('span', 'mm-lbl', lbl), ...kids); return d }
      const halfStr = el('div', 'mm-val')
      halfStr.append(el('span', '', `H1 ${wOf(h1)}–${h1.length - wOf(h1)}`), el('small', '', ' · '), el('span', '', `H2 ${wOf(h2)}–${h2.length - wOf(h2)}`))
      if (ot.length) halfStr.append(el('small', '', ' · '), el('span', 'mm-ot', `OT ${wOf(ot)}–${ot.length - wOf(ot)}`))
      const halfSub = el('span', 'mm-sub', `${M.games.length} map${M.games.length === 1 ? '' : 's'} · ${M.rounds.length} rounds`)
      const sideBars = el('div', 'mm-sides')
      for (const [label, arr, cls] of [['ATK', atk, 'atk'], ['DEF', def, 'def']]) {
        const w = wOf(arr), wr = arr.length ? w / arr.length : 0
        const row = el('div', 'mm-side-row')
        const tr = el('span', 'mm-track'), fl = el('i', cls); fl.style.width = Math.max(2, Math.round(wr * 100)) + '%'; tr.append(fl)
        row.append(el('span', 'mm-sk', label), tr, el('b', '', arr.length ? pct(wr) : '–'))
        sideBars.append(row)
      }
      const pWins = wOf(pis), pBox = el('div', 'mm-val')
      pBox.append(el('span', pWins > pis.length / 2 ? 'c-pos' : pWins < pis.length / 2 ? 'c-neg' : '', `${pWins} / ${pis.length}`))
      const pSub = el('span', 'mm-sub', pis.length ? `${pct(pWins / pis.length)} pistol win rate` : 'No pistols')
      const swBox = el('div', 'mm-val')
      swBox.append(el('span', 'c-pos', `${saved} won`), el('small', '', ' / '), el('span', lost.length ? 'c-neg' : '', `${lost.length} lost`))
      const swSub = el('span', 'mm-sub', '≤25% comebacks / ≥75% blown')
      mom.hidden = false
      mom.replaceChildren(
        tile('Half split', halfStr, halfSub),
        tile('Side split', sideBars),
        tile('Pistols', pBox, pSub),
        tile('Momentum swings', swBox, swSub)
      )
    }
    if (lost.length) say(String(lost.length), `${lost.length === 1 ? 'Round' : 'Rounds'} lost from ≥75%`, `${saved} won from ≤25% · Start: ${place(lost[0])} (${pct(1 - lost[0].low[0])} → L)`, () => look(lost[0]))
    else { const hard = M.rounds.filter(r => r.winner === us).sort((a, b) => a.low[0] - b.low[0])[0]; if (hard) say(pct(hard.low[0]), 'Deepest comeback won', `${place(hard)} · Zero rounds lost from ≥75%`, () => look(hard)) }
    if (turns[0]) { const [r, e] = turns[0]; say(signed(us === r.att ? e.d : -e.d), 'Biggest single moment', `${line(e)} · ${place(r)}, ${clock(e.t)}`, () => look(r)) }
    const best = rows.find(([p]) => P[p][1] === us); if (best) say(f(best[1].net), `${who(best[0])} top impact`, `${best[1].k}/${best[1].d}/${best[1].a} KDA · Net rounds added`, () => { open('squad'); $('#evidence').scrollIntoView({ block: 'start' }) })
    $('#decided').replaceChildren(...decided)
    const H = M.habits.filter(x => x.team === us && x.n >= 5).sort((a, b) => Math.abs(b.yes - b.usual) - Math.abs(a.yes - a.usual))
    $('#habits').replaceChildren(...H.slice(0, 8).map(x => {
      const r = x.where.length && by.get((x.where.find(w => by.get(w[0]).winner !== us) ?? x.where[0])[0]), t = r && x.where.find(w => w[0] === r.id)[1]
      const head = `${NAME[x.what] ?? x.what}, ${x.side === 'att' ? 'attack' : 'defence'}`, sub = `${x.yes}/${x.n} rds · usual ~${Math.round(x.usual)}${r ? ` · ${place(r)}` : ''}`
      const node = r ? moment(r, t, String(x.yes), head, sub) : (() => { const m = el('div', 'm'), p = el('p', '', head); p.append(el('span', '', sub)); m.append(el('b', 'n', '0'), p); return m })()
      const hb = el('span', 'm-bar h-bar'); hb.setAttribute('aria-hidden', 'true')
      const fl = el('i', x.yes > x.usual ? 'warn' : 'pos'); fl.style.width = Math.max(2, Math.min(100, Math.round(x.yes / x.n * 100))) + '%'
      const tk = el('u'); tk.style.left = Math.max(1, Math.min(99, Math.round(x.usual / x.n * 100))) + '%'
      hb.append(fl, tk); node.querySelector('p')?.append(hb)
      return node
    }))
    round(pick ?? lost[0] ?? M.rounds[0])
  }
  draw(); keepPlace(); let wide = $('#curve').clientWidth; new ResizeObserver(() => { const w = $('#curve').clientWidth; if (w !== wide) { wide = w; chart(pick) } }).observe($('#curve'))
  window.__match = { M, get us() { return us }, get shift() { return shift }, show, by }
}
