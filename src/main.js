// The first page: the opening note and the round's header from small JSON files at once, then the 3D round behind them.
import '@fontsource-variable/overpass'
import './style.css'
import './demo.css'
import { homeTeam } from './home.js'
import { finding, roundLine } from './round-copy.js'
import { measure } from './round-room.js'
import { $, el, isBeat, json, nice, pct } from './util.js'

const q = new URLSearchParams(location.search), asked = /^\w+$/.test(q.get('round') ?? '') ? `/data/rounds/${q.get('round')}.json` : '/data/round.json'
const intro = document.body.classList.contains('intro') // set before the first paint, in index.html
$('#back').href = q.has('brief') ? '/brief.html#' + q.get('brief') : /^[\w-]+$/.test(q.get('match') ?? '') ? `/match.html?${new URLSearchParams({ id: q.get('match'), team: q.get('team') ?? '', round: q.get('round') ?? '' })}` : '/coach.html#' + (q.get('back') ?? '')
const season = json('/data/headline.json', null)
const R = await json(asked, null)

// A plain message in place of the 3D view. Over the opening note it stays small, so the finding and the links remain usable.
function fail(title, text, again) {
  document.body.classList.add('failed')
  const box = $(document.body.classList.contains('intro') && R ? '#state' : '#load'), make = (t, x, href) => Object.assign(document.createElement(t), { textContent: x }, href && { href })
  box.replaceChildren(make('b', title), make('p', text), make('a', 'Open the season review', '/coach.html'))
  if (again) { const b = make('button', 'Try again'); b.onclick = () => location.reload(); box.append(b) }
  box.hidden = false; box.classList.remove('off')
  if (box.id === 'state') $('#watch').hidden = $('#now').hidden = true
}

if (R) open(); else fail('This round is not available in 3D', 'Its replay file could not be loaded. Every other round is in the season review.')

async function open() {
  const us = homeTeam([R.att, R.def].map(String), R.home) ?? R.att, them = us === R.att ? R.def : R.att
  for (const e of R.events) if (e.kind === 'explode') e.apos ??= R.events.find(x => x.kind === 'plant')?.apos // it goes off where it was planted
  const beats = R.events.filter(isBeat), from = Math.max(0, (beats.at(-4)?.t ?? 8) - 5)
  for (const [box, id] of [['#ta', us], ['#tb', them]]) { $(box + ' .name').textContent = R.teams[id]; $(box + ' .role').textContent = id === R.att ? 'attacking' : 'defending' }
  const p = R.curve[Math.min(R.curve.length - 1, Math.floor((intro ? from : 0) * 2))][1], mine = us === R.att ? p : 1 - p
  $('#pa').textContent = pct(mine); $('#pb').textContent = 100 - Math.round(mine * 100) + '%'; $('#bar i').style.width = pct(mine)
  const plan = $('#plan'); plan.onerror = () => { plan.hidden = true }; plan.src = `/data/${R.map}.plan.png`
  void loadTactics(R.map)
  if (intro) note(await season, us)
  measure(); addEventListener('resize', measure)
  await new Promise(f => requestAnimationFrame(() => setTimeout(f))) // the words are on screen before the heavy part starts

  const watch = $('#watch'), state = $('#state'); let game = null, wanted = false
  const progress = (text, share = 0) => { if (document.body.classList.contains('failed')) return
    $(intro ? '#state' : '#load b').textContent = text; watch.style.setProperty('--p', share); $('#load i').style.setProperty('--p', share) }
  watch.onclick = () => { if (game) return game.watch(); wanted = !wanted; watch.setAttribute('aria-pressed', wanted); $('#watch span').textContent = wanted ? 'Starts when ready' : 'Watch the round' }
  progress('Loading the 3D view')
  const probe = document.createElement('canvas').getContext('webgl2'); probe?.getExtension('WEBGL_lose_context')?.loseContext()
  if (!probe) return fail('This browser cannot show the 3D round', 'It needs WebGL 2, which is missing or switched off. The season review works without it.')
  try {
    const { start } = await import('./round-scene.js')
    game = await start({ R, q, us, intro, from, progress, lost: () => fail('The 3D view stopped', 'The browser took back the graphics memory it was using.', true) })
  } catch (e) {
    console.error('The 3D round did not start:', e)
    return fail('The 3D round did not load', 'A file is missing or the connection dropped. The season review works without it.', true)
  }
  document.body.classList.remove('loading'); $('#load').classList.add('off')
  state.hidden = true; watch.removeAttribute('aria-pressed'); watch.removeAttribute('aria-describedby'); $('#watch span').textContent = 'Watch the round'
  if (wanted) game.watch()
}

function note(H, us) {
  const F = finding(H)
  $('#intro h1').textContent = F?.title ?? `See how ${roundLine(R, 'a')}`
  $('#now').textContent = `On screen: ${roundLine(R)}.`
  if (!F) { $('#more').textContent = 'See the season'; return }
  for (const [box, v, x] of [['#won', F.won, H.won], ['#odds', F.odds, H.odds]]) { $(box + ' b').textContent = v; $(box + ' i').style.setProperty('--w', x) }
  $('#intro .proof').replaceChildren(...F.proof.map(x => el('span', '', x))); $('#stat').hidden = false
  // advice only makes sense about someone we play against
  const id = Object.keys(R.teams).find(t => R.teams[t] === H.team)
  if (F.drill && id && id !== us) { $('#drill').append(el('b', '', 'Practise: '), F.drill); $('#drill').hidden = false; $('.act .second').textContent = `Brief on ${H.team}`; $('.act .second').href = `/brief.html#team=${id}` }
  $('#more').href = `/coach.html#team=${id ?? H.home ?? us}&focus=` + encodeURIComponent(`${H.what}|${H.side}`)
}

async function loadTactics(currentMap) {
  const btn = $('#mapbtn'), listEl = $('#maplist')
  if (!btn || !listEl) return
  const data = await json('/data/tactics.json', null)
  const maps = Array.isArray(data) ? data : (data?.maps ?? data?.arenas ?? [])
  if (!maps.length) return
  const cards = maps.filter(m => m && m.id && m.round).map(m => {
    const label = m.name || nice(m.id)
    const active = m.id === currentMap
    const a = el('a', active ? 'map-card active' : 'map-card')
    a.href = `/?round=${encodeURIComponent(m.round)}&t=12`
    a.dataset.map = m.id
    a.setAttribute('role', 'listitem')
    if (active) a.setAttribute('aria-current', 'page')
    const thumb = el('div', 'map-thumb')
    const img = el('img')
    img.src = `/data/${encodeURIComponent(m.id)}.plan.png`
    img.alt = `${label} floorplan`
    img.loading = 'lazy'
    img.onerror = () => { img.removeAttribute('src'); img.hidden = true }
    const badge = el('span', m.season ? 'map-badge season' : 'map-badge', m.season ? 'Season' : 'Tactics')
    thumb.append(img, badge)
    const meta = el('div', 'map-meta')
    meta.append(el('strong', 'map-name', label))
    const arch = m.archetype || m.theme || ''
    if (arch) meta.append(el('span', 'map-arch', arch))
    if (m.tagline) meta.append(el('small', 'map-tag', m.tagline))
    a.append(thumb, meta)
    return a
  })
  if (!cards.length) return
  listEl.replaceChildren(...cards)
  const heading = $('#hm')
  if (heading) heading.textContent = `Tactical arenas (${cards.length})`
  btn.title = `Browse ${cards.length} tactical arenas (T)`
  btn.setAttribute('aria-label', `Maps (${cards.length} tactical arenas)`)
  btn.hidden = false
  measure()
}
