// Season habits laid over one round: where a team keeps an Operator and what can be seen from there, and other rounds with the same opening moving in step.
import * as THREE from 'three'
import { el, json, nice } from './util.js'

const EYE = 1.6, CHEST = 1.1, RAYS = 180, REACH = 45, GHOSTS = 4, UNTIL = 25 // metres, rays round a hold, other rounds, seconds

// What can be seen from a spot: for each ray the stretches of floor where a chest is in sight over the walls. top(x, z) is the height of whatever stands there.
export function seen(top, x, z, floor, { rays = RAYS, reach = REACH, step = 1 } = {}) {
  const eye = floor + EYE, out = []
  for (let i = 0; i < rays; i++) {
    const a = i / rays * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), row = []; let steep = -Infinity, ground = floor
    for (let r = .2, next = step; r <= reach + .1; r += .2) {
      const h = top(x + dx * r, z + dz * r), off = h < -50, wall = h - ground > .9
      if (r >= next - .01) { row.push(!off && !wall && (ground + CHEST - eye) / r >= steep ? ground : null); next += step }
      if (off) { steep = Infinity; continue }
      if (!wall) ground = h
      steep = Math.max(steep, (h - eye) / r) }
    out.push(row)
  }
  return out
}
// Up to n other rounds where the same team opened the same way on this map: one per match first, the latest first.
const key = r => `${r.game.slice(0, 8)}_${r.n}`
export function alike(rounds, id, have, n = GHOSTS) {
  const me = rounds.find(r => key(r) === id); if (me?.seen?.open == null) return { me: null, all: 0, list: [] }
  const all = rounds.filter(r => r !== me && r.att === me.att && r.map === me.map && r.seen.open === me.seen.open), open = all.filter(r => have.has(key(r))).sort((a, b) => b.date < a.date ? -1 : b.date > a.date ? 1 : a.n - b.n), games = new Set()
  const first = open.filter(r => !games.has(r.game) && games.add(r.game)); return { me, all: all.length, list: [...first, ...open.filter(r => !first.includes(r))].slice(0, n) }
}
export function along(T, t, out) { // where a track is at time t
  let i = 0; while (i < T.length - 1 && T[i + 1][0] <= t) i++
  const a = T[i], b = T[Math.min(i + 1, T.length - 1)], k = b[0] > a[0] ? THREE.MathUtils.clamp((t - a[0]) / (b[0] - a[0]), 0, 1) : 0
  return out.set(a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k)
}

export function makeScout({ scene, world, R, HEX, id, foe, want, box, calm }) {
  const root = new THREE.Group(), S = { on: false, ready: null, holds: false, ghosts: false, id }; root.visible = false; scene.add(root)
  const flat = (o, lift = -4) => Object.assign(o, { transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: lift, polygonOffsetUnits: lift * 10 })
  let holds = null, paths = null, dots = null, tracks = []; const p = new THREE.Vector3(), m = new THREE.Matrix4()

  // ----- Operator holds: the 10 m area, its count, and the floor in sight from the middle of it -----
  function drawHolds(cells, M, team) {
    const pos = [], fade = [], g = new THREE.Group(), color = new THREE.Color(HEX[team])
    for (const c of cells) {
      const cx = c.origin[1] - M.cy, cz = M.cx - c.origin[0], spot = stand(cx, cz); if (!spot) continue
      const rows = seen(world.topAt, spot.x, spot.z, spot.y), at = (i, k) => { const a = i / RAYS * Math.PI * 2; return [spot.x + Math.cos(a) * (k + 1), rows[i % RAYS][k] + .07, spot.z + Math.sin(a) * (k + 1)] }, dim = k => 1 - (k + 1) / REACH
      for (let i = 0; i < RAYS; i++) { const a = rows[i], b = rows[(i + 1) % RAYS]
        for (let k = 0; k < a.length - 1; k++) { if (a[k] == null || a[k + 1] == null || b[k] == null || b[k + 1] == null) continue
          const q = [at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)]; for (const j of [0, 1, 2, 0, 2, 3]) { pos.push(...q[j]); fade.push(dim(j === 1 || j === 2 ? k + 1 : k)) } } }
      g.add(label(cx, spot.y, cz, `${c.yes} of ${c.n}`, HEX[team]))
    }
    const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); f.setAttribute('fade', new THREE.Float32BufferAttribute(fade, 1))
    // drawn once per pixel, so two areas that see the same floor do not add up to a brighter claim
    const fan = new THREE.Mesh(f, flat(new THREE.ShaderMaterial({ uniforms: { c: { value: color } }, stencilWrite: false,
      vertexShader: 'attribute float fade; varying float v; void main(){ v = fade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying float v; uniform vec3 c; void main(){ gl_FragColor = vec4(c, .10 + .20 * v); }' })))
    fan.frustumCulled = false; g.add(fan); return g
  }
  // The middle of an area can lie inside a wall: the nearest floor around it instead.
  const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0)
  function stand(cx, cz) {
    for (let r = 0; r <= 5; r += .5) for (let i = 0; i < (r ? 16 : 1); i++) { const x = cx + Math.cos(i * Math.PI / 8) * r, z = cz + Math.sin(i * Math.PI / 8) * r
      ray.set(p.set(x, 60, z), down); const y = ray.intersectObject(world.ground)[0]?.point.y; if (y != null && Math.abs(world.topAt(x, z) - y) < .6) return { x, y, z } }
    return null
  }
  function label(x, y, z, text, color) {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.strokeStyle = color; g.lineWidth = 10; g.setLineDash([44, 22]); g.strokeRect(12, 12, 488, 488)
    g.textAlign = 'center'; g.fillStyle = '#f4efe2'; g.shadowColor = '#000'; g.shadowBlur = 14; g.font = '800 150px "Overpass Variable", sans-serif'; g.fillText(text, 256, 270, 470); g.font = '700 96px "Overpass Variable", sans-serif'; g.fillText('Operator', 256, 380, 470)
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
    const o = new THREE.Mesh(new THREE.PlaneGeometry(10, 10).rotateX(-Math.PI / 2), flat(new THREE.MeshBasicMaterial({ map: t }), -8)); o.position.set(x, y + .12, z); o.renderOrder = 2; return o
  }

  // ----- other rounds with this opening: one ribbon mesh for every path, one instanced ring for every player -----
  function drawGhosts(files) {
    tracks = files.flatMap(f => Object.entries(f.tracks).filter(([q]) => f.players[q].team === f.att).map(([q, T]) => ({ T, dead: f.events.find(e => (e.kind === 'kill' || e.kind === 'selfkill' || e.kind === 'teamkill') && e.target === q)?.t ?? Infinity })))
    const pos = [], when = [], idx = [], a = new THREE.Vector3(), b = new THREE.Vector3()
    for (const { T, dead } of tracks) { const base = pos.length / 3; let n = 0
      for (let t = 0; t <= Math.min(UNTIL, dead); t += .25) { along(T, t, a); along(T, t + .25, b); const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1, w = .09
        pos.push(a.x - dz / L * w, a.y + .09, a.z + dx / L * w, a.x + dz / L * w, a.y + .09, a.z - dx / L * w); when.push(t, t); if (n++) { const k = base + 2 * n - 4; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('when', new THREE.Float32BufferAttribute(when, 1)); g.setIndex(idx)
    paths = new THREE.Mesh(g, flat(new THREE.ShaderMaterial({ uniforms: { t: { value: 0 }, c: { value: new THREE.Color(HEX[R.att]).lerp(new THREE.Color(1, 1, 1), .45) } },
      vertexShader: 'attribute float when; varying float w; void main(){ w = when; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying float w; uniform float t; uniform vec3 c; void main(){ if (w > t) discard; gl_FragColor = vec4(c, .16 + .5 * exp(-(t - w) * .35)); }' }), -6)); paths.frustumCulled = false
    dots = new THREE.InstancedMesh(new THREE.RingGeometry(.28, .5, 20).rotateX(-Math.PI / 2), flat(new THREE.MeshBasicMaterial({ color: paths.material.uniforms.c.value, opacity: .75 }), -7), Math.max(1, tracks.length)); dots.frustumCulled = false
    const o = new THREE.Group(); o.add(paths, dots); return o
  }

  async function load() {
    const [C, O, open] = await Promise.all([json('/data/coach.json', null), json('/data/operator.json', null), json('/data/rounds/index.json', [])]), M = C?.maps?.[R.map], side = t => t === R.att ? 'att' : 'def'
    const areas = t => (O?.groups ?? []).filter(g => g.team === t && g.map === R.map && g.side === side(t) && g.score === 'all' && !g.player).flatMap(g => g.holds).sort((a, b) => b.yes - a.yes).slice(0, 3)
    const other = foe === R.att ? R.def : R.att, team = areas(foe).length || want.of ? foe : other, cells = areas(team), same = C ? alike(C.rounds, id, new Set(open)) : { list: [], all: 0 }
    const files = (await Promise.all(same.list.map(r => json(`/data/rounds/${key(r)}.json`, null)))).filter(Boolean), rows = []
    if (M && cells.length) { holds = drawHolds(cells, M, team); root.add(holds); S.holds = want.what !== 'open' || !files.length; rows.push(line('holds', 'Operator holds', `${R.teams[team]} on ${side(team) === 'att' ? 'attack' : 'defence'}: the 10 m areas where they most often stood with an Operator at 8 to 10 s this season, and the floor in sight from the middle of each. Recorded habits, not where anyone looks in this round.`)) }
    if (files.length) { const g = drawGhosts(files); S.group = g; root.add(g); S.ghosts = want.what !== 'op' || !cells.length; rows.push(line('ghosts', `${files.length} more round${files.length > 1 ? 's' : ''} with this opening`, `${R.teams[R.att]} opened like this in ${same.all + 1} attack rounds on ${nice(R.map)}. The pale paths are ${files.length === 1 ? 'one of them' : `${files.length} of them`}, in step with this round until 0:${UNTIL}: ${same.list.map(r => `${R.teams[r.def] ?? C.teams[r.def]}, round ${r.n}`).join('; ')}.`)) }
    box.replaceChildren(...rows.length ? rows : [el('p', '', 'No repeated Operator area or opening is known for these teams on this map.')]); S.count = { holds: cells.length, ghosts: files.length }
  }
  function line(key, title, text) {
    const o = el('div', 'habit'), l = el('label'), c = el('input'); c.type = 'checkbox'; c.checked = S[key]; c.name = key; c.onchange = () => { S[key] = c.checked }; l.append(c, title); o.append(l, el('p', '', text)); return o
  }
  return {
    state: S,
    set(on) { S.on = on; if (on && !S.ready) { box.replaceChildren(el('p', '', 'Reading the season.')); S.ready = load().catch(e => { console.error('Season habits did not load:', e); S.ready = null; box.replaceChildren(el('p', '', 'The season files could not be read.')) }) } return S.ready },
    draw(t, camera, far) {
      root.visible = S.on; if (!S.on) return
      if (holds) holds.visible = S.holds
      if (!S.group) return
      S.group.visible = S.ghosts && t < UNTIL + 4; if (!S.group.visible) return
      const now = calm.matches ? UNTIL : t; paths.material.uniforms.t.value = Math.min(now, UNTIL)
      dots.visible = t <= UNTIL; if (!dots.visible) return
      tracks.forEach((k, i) => { along(k.T, t, p); m.makeScale(far, 1, far).setPosition(p.x, p.y + .1, p.z); if (t > k.dead) m.makeScale(0, 0, 0); dots.setMatrixAt(i, m) }); dots.instanceMatrix.needsUpdate = true
    }
  }
}
