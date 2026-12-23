// Shared by the Utility and Operator tabs: areas on a map plan, and real rounds found by reading the replays themselves.
import { $, el, json, nice, side } from './util.js'

export const at = (M, x, y) => [(.5 + (y - M.cy) / M.size[0]) * 100, (.5 - (x - M.cx) / M.size[1]) * 100] // feed metres to percent of the plan
const cell = v => Math.floor(v / 10) * 10 + 5
export const inCell = (M, p, o) => cell(M.cx - p[2]) === o[0] && cell(p[0] + M.cy) === o[1] // world X,Y,Z back to the 10 m feed cell

// cells: { origin, n, text, on, pick }. The square is the real 10 m area, the disc inside grows with n.
export function plan(M, map, cells, hint) {
  const box = el('figure', 'plan'), pic = el('div', 'pic'), im = el('img'), cap = el('figcaption', 'sub', hint), top = Math.max(1, ...cells.map(c => c.n))
  im.src = `/data/${map}.plan.png`; im.alt = `Plan of ${nice(map)}`; pic.style.aspectRatio = `${M.size[0]}/${M.size[1]}`; pic.append(im)
  M.sites.forEach(([x, y], i) => { const d = el('u', '', i + 1), [u, v] = at(M, x, y); d.style.left = u + '%'; d.style.top = v + '%'; pic.append(d) })
  for (const c of [...cells].sort((a, b) => b.n - a.n)) { const b = el('button', 'cell'), d = el('i'), [u, v] = at(M, ...c.origin); b.type = 'button'; b.setAttribute('aria-label', c.text); b.setAttribute('aria-pressed', !!c.on); b.dataset.cell = c.origin
    Object.assign(b.style, { left: u + '%', top: v + '%', width: 1000 / M.size[0] + '%', height: 1000 / M.size[1] + '%' }); d.style.width = d.style.height = Math.max(c.tag ? 62 : 30, Math.sqrt(c.n / top) * 92) + '%'; if (c.tag) d.textContent = c.tag
    b.onmouseenter = b.onfocus = () => { cap.textContent = c.text }; b.onmouseleave = b.onblur = () => { cap.textContent = cells.find(c => c.on)?.text ?? hint }; b.onclick = c.pick; b.append(d); pic.append(b) }
  if (cells.some(c => c.on)) cap.textContent = cells.find(c => c.on).text
  box.append(pic, cap); return box
}

// Redraws a tab without losing the keyboard's place in it.
export function swap(box, nodes) {
  const a = document.activeElement, k = box.contains(a) && (a.dataset.cell ? `[data-cell="${a.dataset.cell}"]` : a.dataset.id ? `[data-id="${a.dataset.id}"]` : ''), s = a?.closest?.('[data-side]')?.dataset.side
  box.replaceChildren(...nodes); if (k) (box.querySelector(`[data-side="${s}"] ${k}`) ?? box.querySelector(k))?.focus({ preventScroll: true })
}

// Season totals follow team, map and side only. Say so when another filter is set.
export function scopeNote(F, skip) {
  const set = Object.entries(skip).filter(([k]) => F[k]).map(([, t]) => t); if (!set.length) return []
  return [el('p', 'note', `Not filtered by ${set.length > 1 ? set.slice(0, -1).join(', ') + ' or ' + set.at(-1) : set[0]}. These are season totals per team, map and side, so ${set.length > 1 ? 'those filters do' : 'that filter does'} not change them.`)]
}

// Nothing on this map: offer the maps that do have something.
export function nothing(C, groups, text) {
  const p = el('p', 'empty', C.shown() ? text : 'No rounds match the filters above, so there is no map to show.'), maps = [...new Set(groups.filter(g => g.team === C.F.team && (!C.F.side || g.side === C.F.side)).map(g => g.map))].filter(m => m !== C.shown())
  if (maps.length) { p.append(' There is data on '); maps.sort().forEach((m, i) => { const b = el('button', 'text', nice(m)); b.type = 'button'; b.onclick = () => C.goMap(m); p.append(i ? ', ' : '', b) }); p.append('.') }
  return p
}

// Rounds the team played on this map and side that exist in 3D. Season totals ignore opponent and patch, so this does too.
export const inThreeD = (C, s) => C.D.rounds.filter(r => r.map === C.shown() && r[s] === C.F.team && C.have.has(r.id))
const files = new Map(), load = id => { if (!files.has(id)) files.set(id, json(`/data/rounds/${id}.json`, null)); return files.get(id) }

// Opens each candidate replay and keeps the ones where test finds the thing itself. Nothing is linked on likeness.
export async function showRounds(box, C, s, rounds, test, words) {
  const run = box._run = {}, h = el('h4', '', 'Reading the replays'), list = el('div', 'links'), hits = []; let read = 0, missed = 0; box.replaceChildren(h, list); h.setAttribute('role', 'status')
  for (let i = 0; i < rounds.length && hits.length < 8; i += 6) {
    const some = rounds.slice(i, i + 6), got = await Promise.all(some.map(r => load(r.id))); if (box._run !== run) return
    some.forEach((r, j) => { if (!got[j]) { missed++; return } read++; const x = test(got[j], r); if (x) hits.push({ r, s, won: r.won === (s === 'att'), ...x }) })
  }
  const all = `${read} of ${rounds.length} 3D replay${rounds.length === 1 ? '' : 's'} on ${nice(C.shown())} ${side(s)}`
  h.textContent = hits.length ? `Rounds ${words}` : `No 3D replay yet for rounds ${words}`
  list.replaceChildren(...hits.slice(0, 8).map(x => C.roundCard(x, x.text)))
  h.after(el('p', 'sub', rounds.length ? `${hits.length ? `${Math.min(8, hits.length)} shown, found` : 'Looked'} by reading ${all}.${missed ? ` ${missed} could not be read.` : ''} The season total also counts rounds that have no replay.` : `None of these rounds are in 3D yet.`))
}
