// Interactive Scrim & Practice Plan builder: auto-generated from active season filters, persisted locally.
import { DEMO } from './home.js'
import { drill, OPERATOR } from './advice.js'
import { proof } from './stats.js'
import { day, el, nice, pct, side, signed } from './util.js'
import { name } from './words.js'
import { ciMiniSvg } from './coach-viz.js'

const BLOCK_COLORS = ['#ff4655', '#2fd3e6', '#ffd35a', '#5b8def', '#93a0ac']

function readStore(key) {
  try {
    const raw = localStorage.getItem(key)
    const parsed = raw ? JSON.parse(raw) : null
    if (parsed && typeof parsed === 'object') {
      return {
        mins: [30, 45, 60].includes(parsed.mins) ? parsed.mins : 45,
        done: Array.isArray(parsed.done) ? parsed.done.filter(x => typeof x === 'string') : [],
        custom: Array.isArray(parsed.custom) ? parsed.custom.filter(x => x && typeof x.id === 'string' && typeof x.title === 'string') : [],
      }
    }
  } catch { /* private browsing */ }
  return { mins: 45, done: [], custom: [] }
}
function writeStore(key, data) {
  try { localStorage.setItem(key, JSON.stringify(data)) } catch { /* ignore */ }
}

function splitMinutes(total, count) {
  if (!count) return []
  const weights = [4, 3, 2, 2, 1.5, 1.5].slice(0, count)
  const sum = weights.reduce((a, b) => a + b, 0)
  const out = weights.map(w => Math.max(5, Math.round(total * w / sum / 5) * 5))
  let diff = total - out.reduce((a, b) => a + b, 0)
  let idx = 0
  while (diff !== 0 && idx < 24) {
    const pos = idx % count
    if (diff > 0) { out[pos] += 5; diff -= 5 }
    else if (out[pos] > 5) { out[pos] -= 5; diff += 5 }
    else { idx++; continue }
    idx++
  }
  return out
}

const OWN_LEAK = {
  up_first: 'Review the 10 s after first kill — group up to close 5v4.',
  down_first: 'Drill the 4v5 trade/fallback plan together as default.',
  after_plant: 'Review post-plant crossfires and spike-tap discipline.',
  retake: 'Wait for teammates and pair retake util before swinging.',
  clutch: 'Review clutch clock, save vs fight, and tap decisions.',
  pistol: 'Tighten pistol buy coordination and first 20 s spacing.',
  eco: 'Drill one-site stacks or grouped off-angles on eco rounds.',
  versus_eco: 'Hold long rifle angles — stop giving close pistol fights.',
  full_buy: 'Review mid-round calls when rifle economy is even.',
}
function ownCue(what, m) {
  if (m < 0) return OWN_LEAK[what] || 'Review VOD tape and run 5 default-vs-counter scrim reps.'
  return 'Keep this edge active — run 3 maintenance reps before match day.'
}

function buildDrills(ctx) {
  const { D, found, F, US, shown, have, utility, operator } = ctx
  const isUs = F.team === US
  const candidates = [...found.list].sort((a, b) => {
    if (isUs) {
      const leakA = a.kind === 'result' && a.m < 0 ? 1 : 0
      const leakB = b.kind === 'result' && b.m < 0 ? 1 : 0
      if (leakA !== leakB) return leakB - leakA
    }
    return b.solid - a.solid || Math.abs(b.m) - Math.abs(a.m)
  })

  const drills = candidates.slice(0, 3).map((x, i) => ({
    id: x.key,
    tag: `P${i + 1}`,
    title: `${name(x.what)} · ${side(x.s)}`,
    solid: !!x.solid,
    badge: x.solid ? 'SOLID' : 'LEAD',
    aLabel: x.kind === 'result' ? 'Won' : 'Team',
    aVal: x.kind === 'result' ? x.won : x.rate,
    bLabel: x.kind === 'result' ? 'Odds' : 'Peers',
    bVal: x.kind === 'result' ? x.odds : x.peers,
    m: x.m,
    half: x.half,
    max: x.kind === 'habit' ? .35 : .25,
    n: x.n,
    c: x.c,
    cue: isUs ? ownCue(x.what, x.m) : (drill(x.what, x.m) || 'Punish this tendency in pre-match scrim reps.'),
    rounds: proof(x, have, 3),
    custom: false,
  }))

  // Optional 4th tactical prep drill: Operator or Utility combo on the active map.
  if (drills.length < 4 && shown && operator?.groups) {
    const op = operator.groups
      .filter(g => g.team === F.team && g.map === shown && (!F.side || g.side === F.side) && g.score === 'all' && g.player && g.rates.equipped?.yes >= 5)
      .sort((a, b) => b.rates.equipped.yes - a.rates.equipped.yes)[0]
    if (op) {
      const holder = D.players[op.player]?.[0] ?? 'Player'
      const eq = op.rates.equipped, ff = op.rates.firstFightWon
      drills.push({
        id: `op:${op.player}:${op.side}`,
        tag: 'OP',
        title: `${isUs ? 'Protect' : 'Counter'} ${holder} Op · ${side(op.side)}`,
        solid: !!(ff && ff.high - ff.low <= .3),
        badge: 'OP PREP',
        aLabel: 'Equip',
        aVal: eq.value,
        bLabel: ff ? '1st W' : 'Hold',
        bVal: ff ? ff.value : 0,
        m: eq.value - .25,
        half: (eq.high - eq.low) / 2,
        max: .5,
        n: eq.n,
        c: null,
        cue: isUs
          ? 'Pair the Operator with close refrag cover and escape utility.'
          : (OPERATOR[op.side] || 'Smoke main sightline early and jump-peek before crossing.'),
        rounds: [],
        custom: false,
      })
    } else if (utility?.combos) {
      const combo = utility.combos
        .filter(c => c.team === F.team && c.map === shown && (!F.side || c.side === F.side))
        .sort((a, b) => b.rounds - a.rounds)[0]
      if (combo) {
        drills.push({
          id: `util:${combo.side}:${combo.first.ability}:${combo.then.ability}`,
          tag: 'UTIL',
          title: `Counter ${nice(combo.first.agent)} + ${nice(combo.then.agent)} combo`,
          solid: combo.gain.low > 0 || combo.gain.high < 0,
          badge: 'UTIL',
          aLabel: 'Won',
          aVal: combo.won,
          bLabel: 'Odds',
          bVal: combo.odds,
          m: combo.gain.value,
          half: (combo.gain.high - combo.gain.low) / 2,
          max: .4,
          n: combo.rounds,
          c: combo.matches,
          cue: `Expect ${nice(combo.first.ability).toLowerCase()} → ${nice(combo.then.ability).toLowerCase()} at ${combo.start}–${combo.start + 15}s; counter-flash or reposition.`,
          rounds: [],
          custom: false,
        })
      }
    }
  }
  return drills
}

export function drawPracticePlan(box, ctx) {
  if (!box) return
  const { F, US, teamName, shown, link } = ctx
  const storeKey = `swingpoint.scrim${DEMO ? '.demo' : ''}.${F.team}.${shown || 'all'}`
  const state = readStore(storeKey)
  const autoDrills = buildDrills(ctx)
  const customDrills = state.custom.map((c, i) => ({
    id: c.id,
    tag: `C${i + 1}`,
    title: c.title,
    solid: false,
    badge: 'CUSTOM',
    cue: c.cue || 'Custom scrim block.',
    rounds: [],
    custom: true,
  }))
  const allDrills = [...autoDrills, ...customDrills]
  const rerender = () => drawPracticePlan(box, ctx)

  if (!allDrills.length) {
    const empty = el('p', 'empty', 'No drill candidates in the current filters. Widen filters to auto-build a scrim plan.')
    const form = makeCustomForm(state, storeKey, rerender)
    box.replaceChildren(empty, form)
    return
  }

  const minsList = splitMinutes(state.mins, allDrills.length)
  const doneSet = new Set(state.done)
  const doneCount = allDrills.filter(d => doneSet.has(d.id)).length

  // Top Scrim Control Bar
  const bar = el('div', 'scrim-bar')
  const durGroup = el('div', 'dur-group')
  durGroup.setAttribute('role', 'group')
  durGroup.setAttribute('aria-label', 'Scrim duration')
  for (const m of [30, 45, 60]) {
    const b = el('button', 'dur-btn' + (state.mins === m ? ' on' : ''), `${m}m`)
    b.type = 'button'
    b.setAttribute('aria-pressed', state.mins === m)
    b.onclick = () => { state.mins = m; writeStore(storeKey, state); rerender() }
    durGroup.append(b)
  }

  const prog = el('div', 'scrim-prog')
  const progTxt = el('span', 'scrim-prog-txt', `${doneCount} / ${allDrills.length} DONE`)
  const progTr = el('span', 'scrim-prog-tr')
  const progFill = el('i')
  progFill.style.width = Math.round(doneCount / allDrills.length * 100) + '%'
  progTr.append(progFill)
  prog.append(progTxt, progTr)

  const act = el('div', 'scrim-act')
  const sendBtn = el('button', 'btn-send', F.team === US ? 'Copy checklist' : 'Send to Brief')
  sendBtn.type = 'button'
  const status = el('span', 'scrim-status')
  const openBrief = el('a', 'scrim-link', 'Open Brief →')
  openBrief.href = `/brief.html#${new URLSearchParams({ team: F.team, ...(shown ? { map: shown } : {}) })}`
  openBrief.hidden = true
  sendBtn.onclick = () => {
    const lines = allDrills.map((d, i) => `${i + 1}. [${minsList[i]}m] ${d.title} — ${d.cue}`).join('\n')
    if (F.team !== US && shown) {
      try {
        localStorage.setItem(`swingpoint.plan${DEMO ? '.demo' : ''}.${US}.${F.team}.${shown}`, lines)
        status.textContent = `Saved to ${teamName(F.team)} on ${nice(shown)} brief`
        openBrief.hidden = false
      } catch {
        status.textContent = 'Storage unavailable'
      }
    } else if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(lines).then(() => { status.textContent = 'Checklist copied' }, () => { status.textContent = 'Ready to print' })
    } else {
      status.textContent = 'Checklist ready'
    }
  }
  const priv = el('span', 'privacy-badge scrim-priv', '100% Local')
  act.append(sendBtn, openBrief, status, priv)
  bar.append(durGroup, prog, act)

  // Visual proportional time allocation bar
  const alloc = el('div', 'alloc-bar')
  alloc.setAttribute('aria-label', 'Time allocation across scrim drills')
  allDrills.forEach((d, i) => {
    const seg = el('span', 'alloc-seg')
    seg.style.flex = String(minsList[i])
    seg.style.background = BLOCK_COLORS[i % BLOCK_COLORS.length]
    seg.title = `${d.tag}: ${d.title} (${minsList[i]} min)`
    seg.textContent = `${d.tag} · ${minsList[i]}m`
    alloc.append(seg)
  })

  // Drill cards grid
  const grid = el('div', 'drill-grid')
  allDrills.forEach((d, i) => {
    const checked = doneSet.has(d.id)
    const card = el('article', 'drill-card' + (checked ? ' drill-done' : ''))
    card.style.setProperty('--dc', BLOCK_COLORS[i % BLOCK_COLORS.length])

    const top = el('div', 'dc-top')
    const cbWrap = el('label', 'dc-check')
    const cb = el('input'); cb.type = 'checkbox'; cb.checked = checked
    cb.setAttribute('aria-label', `Mark ${d.title} done`)
    cb.onchange = () => {
      if (cb.checked) doneSet.add(d.id); else doneSet.delete(d.id)
      state.done = [...doneSet]
      writeStore(storeKey, state)
      rerender()
    }
    cbWrap.append(cb)
    top.append(
      cbWrap,
      el('span', 'dc-tag', d.tag),
      el('span', 'dc-mins', `${minsList[i]}m`),
      el('span', d.solid ? 'tag solid dc-badge' : 'tag dc-badge', d.badge)
    )
    if (d.custom) {
      const rm = el('button', 'dc-rm', '×')
      rm.type = 'button'
      rm.setAttribute('aria-label', `Remove ${d.title}`)
      rm.onclick = () => {
        state.custom = state.custom.filter(x => x.id !== d.id)
        state.done = state.done.filter(x => x !== d.id)
        writeStore(storeKey, state)
        rerender()
      }
      top.append(rm)
    }

    const h = el('h4', 'dc-title', d.title)
    card.append(top, h)

    if (!d.custom && d.aVal != null) {
      const vis = el('div', 'f-vis-row dc-vis')
      const m = el('div', 'f-meter compact')
      const mkRow = (lbl, val, cls) => {
        const r = el('div', 'f-meter-row' + (cls === 'ref' ? ' ref' : ''))
        const tr = el('span', 'f-meter-track'), fl = el('i', 'f-meter-fill ' + cls)
        fl.style.width = Math.max(2, Math.min(100, Math.round(val * 100))) + '%'
        tr.append(fl)
        r.append(el('span', 'f-meter-lbl', lbl), tr, el('b', 'f-meter-num', pct(val)))
        return r
      }
      const pos = d.m >= 0
      m.append(mkRow(d.aLabel, d.aVal, pos ? 'pos' : 'neg'))
      if (d.bVal > 0) m.append(mkRow(d.bLabel, d.bVal, 'ref'))
      vis.append(m, ciMiniSvg(d.m, d.half, d.max))
      card.append(vis)
    }

    const cueRow = el('p', 'dc-cue')
    cueRow.append(el('b', 'cue-badge drill', d.custom ? 'NOTE' : 'DRILL'), ' ', d.cue)
    card.append(cueRow)

    if (!d.custom) {
      const foot = el('div', 'dc-foot')
      foot.append(el('span', 'dc-ev', `${d.n} rds${d.c ? ` · ${d.c}m` : ''}${Number.isFinite(d.m) ? ` · ${signed(d.m, 0)} pts` : ''}`))
      if (d.rounds?.length) {
        const chips = el('span', 'dc-chips')
        for (const o of d.rounds) {
          const a = el('a', 'round-chip', `${day(o.r.date)} R${o.r.n} ▸`)
          a.href = link(o.r, o.t)
          chips.append(a)
        }
        foot.append(chips)
      }
      card.append(foot)
    }
    grid.append(card)
  })

  box.replaceChildren(bar, alloc, grid, makeCustomForm(state, storeKey, rerender))
}

function makeCustomForm(state, storeKey, rerender) {
  const form = el('form', 'custom-drill')
  const input = el('input')
  input.type = 'text'
  input.maxLength = 80
  input.placeholder = 'Add custom scrim rep...'
  input.setAttribute('aria-label', 'Add custom scrim drill')
  const add = el('button', 'cd-add', 'Add')
  add.type = 'submit'
  form.onsubmit = e => {
    e.preventDefault()
    const val = input.value.trim()
    if (!val) return
    state.custom.push({ id: `c:${Date.now()}`, title: val, cue: 'Custom coach objective.' })
    writeStore(storeKey, state)
    rerender()
  }
  form.append(input, add)
  return form
}
