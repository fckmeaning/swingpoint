// Every recorded ability, drawn as a pure function of replay time, plus Codex X4 repeated cast-origin zones.
// The data gives who, when, from where and in which direction. Where it landed is known only when it hurt someone ("hit");
// otherwise it is drawn as an estimated landing spot (dashed ring + "Est. landing" label) or cast-origin only.
import * as THREE from 'three'

export const FAMILY = {
  recon: { label: 'Recon', color: 0x7ee8ff, life: 3.2 },
  flash: { label: 'Flash', color: 0xfff2c4, life: 1.1 },
  'stun and pull': { label: 'Stun', color: 0xb78bff, life: 2.6 },
  smoke: { label: 'Smoke', color: 0x8f9bd8, life: 2.6 },
  'damage zone': { label: 'Damage', color: 0xff8a2a, life: 3.6 },
  'trap and turret': { label: 'Trap', color: 0x9dffb0, life: 5 },
  control: { label: 'Movement', color: 0xffffff, life: .7 },
}
const SPEED = { recon: 17, flash: 22, 'stun and pull': 18, 'damage zone': 18, 'trap and turret': 9, smoke: 20, control: 20 }
const ease = THREE.MathUtils.smoothstep
const v = new THREE.Vector3(), w = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), tint = new THREE.Color(), proj = new THREE.Vector3(), proj2 = new THREE.Vector3()
const nice = s => (s || '').replace(/[-_]/g, ' ').replace(/^./, c => c.toUpperCase())
const SMOKE_ABILITIES = new Set([
  'dark-cover', 'nebula-dissipate', 'cyber-cage', 'cloudburst',
  'poison-cloud', 'toxic-screen', 'sky-smoke', 'ruse',
  'cove', 'high-tide', 'cascade', 'fast-lane',
])
const isSmokeAbility = name => SMOKE_ABILITIES.has(String(name || '').toLowerCase().replace(/[\s_]+/g, '-'))

function castPhrase(agent, ability, fam) {
  const who = nice(agent) || 'Player'
  if (fam === 'smoke') return `${who} smokes from here`
  return `${who} uses ${nice(ability)} from here`
}

const noise = `float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);} float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);} float fb(vec2 p){return ns(p)*.55+ns(p*2.1+3.)*.3+ns(p*4.3+9.)*.15;}`
const ground = (body, extra = {}) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  uniforms: { c: { value: new THREE.Color() }, a: { value: 0 }, k: { value: 0 }, dash: { value: 0 }, ...extra },
  vertexShader: 'varying vec2 q; void main(){ q = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec2 q; uniform vec3 c; uniform float a, k, dash; ${noise} void main(){ float r = length(q), g = atan(q.y, q.x); float o = 0.; ${body} gl_FragColor = vec4(c * o * a, 1.); }`,
})

function makeBadge(kind) {
  const d = document.createElement('div')
  d.dataset.utilBadge = kind
  d.style.cssText = [
    'position:fixed', 'left:0', 'top:0', 'pointer-events:none', 'z-index:1', 'display:none',
    'font:650 13px/1.3 "Overpass Variable",system-ui,sans-serif', 'letter-spacing:.005em',
    'color:#ece8e1', 'background:rgba(15,25,35,.95)', 'border:1px solid rgba(236,232,225,.24)',
    'border-left:3px solid var(--c,#2fd3e6)', 'border-radius:4px', 'padding:5px 9px',
    'white-space:nowrap', 'max-width:min(320px,calc(100vw - 24px))', 'overflow:hidden', 'text-overflow:ellipsis',
    'box-shadow:0 3px 10px rgba(0,0,0,.44)',
  ].join(';')
  const b = document.createElement('b')
  b.style.fontWeight = '700'
  const s = document.createElement('span')
  s.style.cssText = 'display:block;font-size:13px;color:#ddd6c8;font-weight:500'
  d.append(b, s)
  document.body.append(d)
  return d
}

// Dashed 10m x 10m floor square (rotated 45° diamond for defence) marking an X4 repeated cast-origin cell.
function makeOriginZoneMesh() {
  const half = 4.85, segs = 16, pts = []
  const edge = (x0, z0, x1, z1) => {
    for (let i = 0; i < segs; i += 2) {
      const a = i / segs, b = (i + 0.85) / segs
      pts.push(x0 + (x1 - x0) * a, 0, z0 + (z1 - z0) * a, x0 + (x1 - x0) * b, 0, z0 + (z1 - z0) * b)
    }
  }
  edge(-half, -half, half, -half)
  edge(half, -half, half, half)
  edge(half, half, -half, half)
  edge(-half, half, -half, -half)
  // Inner crosshairs at the cell centre so origin is unmistakable
  pts.push(-0.9, 0, 0, 0.9, 0, 0, 0, 0, -0.9, 0, 0, 0.9)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
  const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }))
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(half * 2, half * 2).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -30 })
  )
  const grp = new THREE.Group()
  grp.add(fill, lines)
  grp.userData = { fill, lines }
  return grp
}

// Short aim-direction ray from the cast origin when view direction is recorded.
function makeAimRay() {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
  return new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }))
}

export function makeAbilities(scene, R, HEX) {
  const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  const casts = R.events.filter(e => e.kind === 'ability' && e.cast).map(e => {
    const path = e.path?.length ? e.path.map(p => new THREE.Vector3(...p)) : null
    const f = FAMILY[e.family] ?? FAMILY.control
    const length = path ? path.reduce((s, p, i) => i ? s + p.distanceTo(path[i - 1]) : 0, 0) : 0
    const fly = path ? Math.min(1.9, Math.max(.18, length / (SPEED[e.family] ?? 18))) : .25
    const view = e.view?.length >= 3 ? new THREE.Vector3(...e.view) : null
    if (view && view.lengthSq() > 1e-6) view.normalize()
    const team = R.players[e.actor]?.team ?? R.att
    return {
      e, f, path, length, fly, view: view && view.lengthSq() > 1e-6 ? view : null,
      who: R.players[e.actor]?.name ?? '',
      agent: R.players[e.actor]?.agent ?? '',
      team,
      side: team === R.att ? 'att' : 'def',
      end: e.t + fly + f.life,
      from: new THREE.Vector3(...e.cast),
      to: e.to ? new THREE.Vector3(...e.to) : null,
      repeat: null,
    }
  })

  const add = o => { o.visible = false; o.frustumCulled = false; scene.add(o); return o }
  const pool = (n, make) => Array.from({ length: n }, () => add(make()))
  const disc = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2)
  const basic = o => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, ...o })

  // Cast-origin sigil, target ring (dashed when estimated), burning ground, projectiles, trails
  const sigils = pool(6, () => new THREE.Mesh(disc, ground(`o = smoothstep(.04,.0,abs(r-.92)) + .6*smoothstep(.03,.0,abs(r-.66)) + step(.66,r)*step(r,.92)*step(.72,fract(g*2.5465+k*.6))*.8; o *= step(r, 1.);`)))
  const marks = pool(6, () => new THREE.Mesh(disc, ground(`float cut = mix(1., step(.5, fract(g * 2.5465 + k * .3)), dash); o = smoothstep(.045,.0,abs(r-.93)) * cut + (1.-r)*.10*step(r,.93) + smoothstep(.10,.0,abs(r-fract(k*.8)))*.5*(1.-r);`)))
  const fires = pool(4, () => new THREE.Mesh(disc, ground(`float n = fb(vec2(g*1.2, r*3.-k*1.6)+q*2.); o = smoothstep(1.,.35,r+n*.5-.18)*(.35+1.8*pow(n,2.2)); `)))
  const orbs = pool(8, () => new THREE.Mesh(new THREE.IcosahedronGeometry(.13, 2), basic({ color: 0xffffff })))
  const halo = pool(8, () => new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })))
  const N = 24, trails = pool(8, () => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3))
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 6), 3))
    const ix = []
    for (let i = 0; i < N - 1; i++) ix.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2)
    g.setIndex(ix)
    return new THREE.Mesh(g, basic({ vertexColors: true, side: THREE.DoubleSide }))
  })
  const shells = pool(4, () => new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { c: { value: new THREE.Color() }, a: { value: 0 } },
    vertexShader: 'varying vec3 n, e; varying float y; void main(){ vec4 m = modelViewMatrix * vec4(position,1.); n = normalize(normalMatrix * normal); e = normalize(-m.xyz); y = position.y; gl_Position = projectionMatrix * m; }',
    fragmentShader: 'varying vec3 n, e; varying float y; uniform vec3 c; uniform float a; void main(){ float f = pow(1. - abs(dot(n, e)), 3.); gl_FragColor = vec4(c * a * (f + .10 * step(.93, fract(y * 14.))), 1.); }',
  })))
  const spikes = pool(3, () => new THREE.InstancedMesh(new THREE.ConeGeometry(.10, 1, 5).translate(0, .5, 0), new THREE.MeshStandardMaterial({ color: 0x17131f, emissive: 0xffffff, emissiveIntensity: 1.4, roughness: .4, transparent: true }), 14))
  const puffs = pool(24, () => new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), new THREE.MeshStandardMaterial({ color: 0x20223a, roughness: 1, transparent: true, depthWrite: false })))
  const smokeDomes = pool(4, () => new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI * .5), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9, metalness: 0, transparent: true, opacity: .22, depthWrite: false, side: THREE.DoubleSide })))
  const nodes = pool(5, () => {
    const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x1b2024, metalness: .5, roughness: .4 }), l = new THREE.MeshBasicMaterial({ fog: false })
    g.add(new THREE.Mesh(new THREE.OctahedronGeometry(.17), l))
    for (let i = 0; i < 4; i++) { const p = new THREE.Mesh(new THREE.ConeGeometry(.06, .38, 4).translate(0, .30, 0), m); p.rotation.set(0, 0, 1.15); const a = new THREE.Group(); a.rotation.y = i * Math.PI / 2; a.add(p); g.add(a) }
    g.userData.l = l
    return g
  })
  const waves = pool(2, () => new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), basic({ side: THREE.DoubleSide, opacity: .5 })))
  const aimRays = pool(6, makeAimRay)
  const originZones = pool(6, makeOriginZoneMesh)

  // Floating labels for estimated landing rings & X4 repeated cast-origin zones (non-blocking, clipped clear of HUD, players, and tags)
  const estBadges = Array.from({ length: 2 }, () => makeBadge('est'))
  const repBadges = [makeBadge('repeat')]
  const resetBadgeCache = () => { for (const b of [...estBadges, ...repBadges]) b._l1 = '' }
  addEventListener('resize', resetBadgeCache)
  document.fonts?.ready?.then(resetBadgeCache).catch(() => {})

  // Resolve floor height for an X4 origin cell (supports elevated floors/multi-level maps, not just y=0).
  const floorRay = new THREE.Raycaster()
  const down = new THREE.Vector3(0, -1, 0)
  function floorHeightAt(wx, wz, team, ability) {
    // 1. Prefer matching recorded cast height near this cell
    let bestD = Infinity, bestY = null
    for (const c of casts) {
      if (c.team !== team) continue
      const d = Math.hypot(c.from.x - wx, c.from.z - wz)
      if (d <= 6.5 && (c.e.ability === ability || bestY === null) && d < bestD) {
        bestD = d; bestY = c.from.y
      }
    }
    if (bestY !== null) return bestY
    // 2. Fallback to nearest player track sample near this cell
    for (const tr of Object.values(R.tracks || {})) {
      for (const pt of tr) {
        const d = Math.hypot(pt[1] - wx, pt[3] - wz)
        if (d <= 8 && d < bestD) { bestD = d; bestY = pt[2] }
      }
    }
    if (bestY !== null) return bestY
    // 3. Fallback to downward raycast against static map meshes in scene
    const targets = []
    scene.traverse(o => { if (o.isMesh && o.receiveShadow && o.visible) targets.push(o) })
    if (targets.length) {
      floorRay.set(v.set(wx, 60, wz), down)
      const hit = floorRay.intersectObjects(targets, false)[0]
      if (hit) return hit.point.y
    }
    return 0
  }

  // Load Codex X4 repeated cast-origin groups asynchronously so initial 3D load stays fast.
  const repeats = []
  ;(async () => {
    try {
      const ur = await fetch('/data/utility.json')
      if (!ur.ok) return
      const U = await ur.json()
      const groups = (U?.groups ?? []).filter(g =>
        g.map === R.map && ((g.side === 'att' && String(g.team) === String(R.att)) || (g.side === 'def' && String(g.team) === String(R.def)))
      )
      if (!groups.length) return
      let cx = 0, cy = 0
      try {
        const cr = await fetch('/data/coach.json')
        if (cr.ok) {
          const C = await cr.json()
          const M = C?.maps?.[R.map]
          if (M) { cx = M.cx ?? 0; cy = M.cy ?? 0 }
        }
      } catch {}
      for (const g of groups) {
        const [fx, fy] = g.origin
        const wx = fy - cy, wz = cx - fx
        const fy3 = floorHeightAt(wx, wz, String(g.team), g.ability)
        const cellKey = `${g.team}|${g.side}|${Math.round(wx)}|${Math.round(wz)}`
        const item = { ...g, team: String(g.team), cellKey, pos: new THREE.Vector3(wx, fy3 + 0.08, wz) }
        repeats.push(item)
        // Link matching casts in this round to their X4 recurring pattern
        for (const c of casts) {
          if (String(c.team) === item.team && c.e.ability === g.ability && Math.abs(c.e.t - g.start) <= 12 &&
              Math.abs(c.from.x - wx) <= 6.5 && Math.abs(c.from.z - wz) <= 6.5) {
            if (!c.repeat || item.rounds > c.repeat.rounds) c.repeat = item
          }
        }
      }
    } catch {}
  })()

  const along = (c, u, out) => { // position after the fraction u of the flight
    if (!c.path?.length) return out.copy(c.from)
    if (c.path.length === 1) return out.copy(c.path[0])
    const x = THREE.MathUtils.clamp(u, 0, 1) * (c.path.length - 1), i = Math.min(c.path.length - 2, Math.floor(x))
    return i < 0 ? out.copy(c.path[0]) : out.lerpVectors(c.path[i], c.path[i + 1], x - i)
  }

  // Batch-read all visible HUD panels, player/callout labels, and projected player bodies ONCE per microtask flush
  // (after hud.draw() has updated .tag/.call/.pop for this exact frame, still before browser layout/paint).
  function snapshotObstacles(camera) {
    const out = []
    for (const s of ['#top > *', '#foot > *', '#story', '#card', '#impact', '#maps', '#about', '#intro', '#demo', '#pov-hud .pov-bar']) {
      for (const e of document.querySelectorAll(s)) {
        if (!e || e.hidden || getComputedStyle(e).display === 'none') continue
        const r = e.getBoundingClientRect()
        if (r.width > 1 && r.height > 1) out.push(r)
      }
    }
    for (const e of document.querySelectorAll('.tag, .call, .pop')) {
      if (e.style.display === 'none') continue
      const r = e.getBoundingClientRect()
      if (r.width > 1 && r.height > 1) out.push(r)
    }
    const actors = typeof window !== 'undefined' ? window.__replay?.actors : null
    if (actors && camera) {
      const vw = innerWidth, vh = innerHeight
      for (const a of actors.values()) {
        if (a.dead) {
          // Keep recently fallen kill victims and their death cross clear during active combat moments.
          if (a.since > 4) continue
          proj.set(a.pos.x, a.pos.y + 0.35, a.pos.z).project(camera)
          if (Math.abs(proj.z) > 1 || Math.abs(proj.x) > 1.05 || Math.abs(proj.y) > 1.05) continue
          const px = (proj.x + 1) / 2 * vw, py = (1 - proj.y) / 2 * vh
          out.push({ left: px - 34, right: px + 34, top: py - 28, bottom: py + 28 })
          continue
        }
        // Project feet and head so the obstacle box matches true screen size at any camera zoom or viewport.
        proj.set(a.pos.x, a.pos.y, a.pos.z).project(camera)
        proj2.set(a.pos.x, a.pos.y + 1.85, a.pos.z).project(camera)
        if (Math.abs(proj.z) > 1 || Math.abs(proj2.z) > 1) continue
        if (Math.abs(proj.x) > 1.08 && Math.abs(proj2.x) > 1.08) continue
        if (Math.abs(proj.y) > 1.08 && Math.abs(proj2.y) > 1.08) continue
        const x1 = (proj.x + 1) / 2 * vw, y1 = (1 - proj.y) / 2 * vh
        const x2 = (proj2.x + 1) / 2 * vw, y2 = (1 - proj2.y) / 2 * vh
        const h = Math.max(36, Math.abs(y1 - y2))
        const hw = Math.max(24, h * 0.28)
        const cx = (x1 + x2) / 2
        const top = Math.min(y1, y2) - 6, bottom = Math.max(y1, y2) + 8
        out.push({ left: cx - hw, right: cx + hw, top, bottom })
      }
    }
    return out
  }

  const hitsAny = (r, list, pad = 6) => list.some(o => r.left < o.right + pad && r.right > o.left - pad && r.top < o.bottom + pad && r.bottom > o.top - pad)

  function placeBadge(el, worldPos, camera, colorHex, line1, line2, obstacles, placed) {
    if (document.body.classList.contains('intro')) { el.style.display = 'none'; return false }
    proj.copy(worldPos).project(camera)
    if (Math.abs(proj.z) > 1 || Math.abs(proj.x) > 0.9 || Math.abs(proj.y) > 0.8) { el.style.display = 'none'; return false }
    const vw = innerWidth, vh = innerHeight
    const ax = (proj.x + 1) / 2 * vw, ay = (1 - proj.y) / 2 * vh
    if (el._l1 !== line1 || el._l2 !== line2 || el._c !== colorHex) {
      el.children[0].textContent = line1
      el.children[1].textContent = line2 || ''
      el.children[1].style.display = line2 ? 'block' : 'none'
      el.style.setProperty('--c', colorHex)
      el._l1 = line1; el._l2 = line2; el._c = colorHex
      el.style.display = ''
      el.style.visibility = 'hidden'
      el._w = el.offsetWidth || 200
      el._h = el.offsetHeight || 38
      el.style.visibility = ''
    }
    const hw = el._w / 2 + 4, hh = el._h + 4
    const minX = hw + 10, maxX = vw - hw - 10, minY = hh + 36, maxY = vh - 36
    if (minX > maxX || minY > maxY) { el.style.display = 'none'; return false }

    // Try clean candidate positions around the anchor without covering any HUD panel, tag, callout, or player body.
    const candidates = [
      [ax, ay - 14],
      [ax, ay + hh + 30],
      [ax + hw + 34, ay - 4],
      [ax - hw - 34, ay - 4],
      [ax, ay - hh - 26],
      [ax + hw + 34, ay + hh + 22],
      [ax - hw - 34, ay + hh + 22],
      [ax + hw + 34, ay - hh - 22],
      [ax - hw - 34, ay - hh - 22],
      [ax, ay - hh * 2 - 32],
    ]
    for (const [cx0, by0] of candidates) {
      const cx = THREE.MathUtils.clamp(cx0, minX, maxX)
      const by = THREE.MathUtils.clamp(by0, minY, maxY)
      const r = { left: cx - hw, right: cx + hw, top: by - hh, bottom: by }
      if (!hitsAny(r, obstacles, 6) && !hitsAny(r, placed, 6)) {
        placed.push(r)
        el.style.display = ''
        el.style.opacity = '0.96'
        el.style.transform = `translate(${cx.toFixed(1)}px,${by.toFixed(1)}px) translate(-50%,-100%)`
        return true
      }
    }
    el.style.display = 'none'
    return false
  }

  // Defer badge DOM placement to a microtask so it runs right after hud.draw() in the same animation frame
  // (before browser layout/paint), eliminating any 1-frame lag against moving .tag/.call/.pop labels.
  const estPool = Array.from({ length: 6 }, () => ({ pos: new THREE.Vector3(), color: '', l1: '', l2: '' }))
  const repPool = Array.from({ length: 6 }, () => ({ pos: new THREE.Vector3(), color: '', l1: '', l2: '' }))
  let estWant = 0, repWant = 0, flushCamera = null, flushQueued = false

  function flushBadges() {
    flushQueued = false
    const camera = flushCamera
    if (!camera || (!estWant && !repWant)) {
      for (const b of estBadges) b.style.display = 'none'
      for (const b of repBadges) b.style.display = 'none'
      return
    }
    const maxEst = innerWidth <= 800 ? 1 : estBadges.length
    const obstacles = snapshotObstacles(camera)
    const placed = []
    let eOut = 0, rOut = 0
    for (let i = 0; i < estWant && eOut < maxEst; i++) {
      const p = estPool[i]
      if (placeBadge(estBadges[eOut], p.pos, camera, p.color, p.l1, p.l2, obstacles, placed)) eOut++
    }
    for (let i = 0; i < repWant && rOut < repBadges.length; i++) {
      const p = repPool[i]
      if (placeBadge(repBadges[rOut], p.pos, camera, p.color, p.l1, p.l2, obstacles, placed)) rOut++
    }
    for (let i = eOut; i < estBadges.length; i++) estBadges[i].style.display = 'none'
    for (let i = rOut; i < repBadges.length; i++) repBadges[i].style.display = 'none'
  }

  return {
    casts,
    repeats,
    draw(t, camera) {
      const calm = reducedMotion()
      const isMapMode = (typeof window !== 'undefined' && window.__replay?.S?.mode === 'map') || Boolean(document.querySelector('#modes [data-m="map"].on'))
      const n = { sigils: 0, marks: 0, fires: 0, orbs: 0, trails: 0, shells: 0, spikes: 0, puffs: 0, domes: 0, nodes: 0, waves: 0, rays: 0, zones: 0 }
      estWant = 0
      repWant = 0
      flushCamera = camera
      const take = (k, list) => n[k] < list.length ? (list[n[k]].visible = true, list[n[k]++]) : null

      // Track active casts so landing badges get placement priority and matching X4 cells rise to the top.
      const activeCastCells = new Set()

      // 1. Render recorded casts, cast-origin aim rays, and labeled estimated/hit destinations FIRST
      for (const c of casts) {
        const a = t - c.e.t
        if (a < 0 || t > c.end) continue
        if (c.repeat) activeCastCells.add(c.repeat.cellKey)
        const fam = c.e.family, b = a - c.fly, team = HEX[c.team] ?? '#2fd3e6', left = 1 - ease(t, c.end - .7, c.end)
        const isHit = c.e.how === 'hit'
        const sideWord = c.side === 'att' ? 'attack' : 'defence'

        if (a < 1.3) {
          const m = take('sigils', sigils)
          if (m) {
            m.position.copy(c.from); m.position.y += .07
            m.scale.setScalar(.5 + .75 * ease(a, 0, .25))
            m.material.uniforms.c.value.set(team)
            m.material.uniforms.a.value = 2.0 * (1 - ease(a, .6, 1.3))
            m.material.uniforms.k.value = calm ? 0.5 : a * 4
          }
          // Cast-origin horizontal aim vector ray (shows recorded direction without claiming landing)
          if (c.view || c.to) {
            const ray = take('rays', aimRays)
            if (ray) {
              const p = ray.geometry.attributes.position
              if (c.view) v.set(c.view.x, 0, c.view.z)
              else v.subVectors(c.to, c.from).setY(0)
              if (v.lengthSq() > 1e-4) {
                v.normalize()
                const span = c.to ? Math.min(c.from.distanceTo(c.to), 12) : 5.5
                p.setXYZ(0, c.from.x, c.from.y + 0.22, c.from.z)
                p.setXYZ(1, c.from.x + v.x * span, c.from.y + 0.22, c.from.z + v.z * span)
                p.needsUpdate = true
                ray.material.color.set(team)
                ray.material.opacity = 0.65 * (1 - ease(a, .7, 1.3))
              } else {
                ray.visible = false
              }
            }
          }
        }

        if (c.path && b < .25) { // in flight
          const wave = !calm && (c.e.ability === 'paranoia' || fam === 'stun and pull' && c.length > 23)
          along(c, a / c.fly, v)
          if (b < 0) {
            const o = take('orbs', orbs), s = halo[n.orbs - 1]
            if (o) {
              o.position.copy(v); o.scale.setScalar(wave ? 1.8 : 1)
              o.material.color.set(c.f.color).multiplyScalar(2.2)
              s.visible = true; s.position.copy(v); s.scale.setScalar(wave ? 3.4 : 1.5); s.material.color.set(team).multiplyScalar(1.1)
            }
            if (wave) {
              const m = take('waves', waves)
              if (m) { along(c, a / c.fly - .04, w); m.position.copy(v); m.quaternion.setFromUnitVectors(up, w.subVectors(v, w).normalize()); m.scale.set(2.3, 1.1, 2.3); m.material.color.set(team).multiplyScalar(.5) }
            }
          }
          const m = take('trails', trails)
          if (m) {
            const p = m.geometry.attributes.position, q = m.geometry.attributes.color; tint.set(team)
            for (let i = 0; i < N; i++) {
              const u = a / c.fly - i / N * Math.min(.55, 5 / Math.max(5, c.length)); along(c, u, v); const z = .07 * (1 - i / N)
              w.subVectors(camera.position, v).normalize().cross(up).normalize().multiplyScalar(z)
              p.setXYZ(2 * i, v.x - w.x, v.y + z * .5, v.z - w.z); p.setXYZ(2 * i + 1, v.x + w.x, v.y - z * .5, v.z + w.z)
              const k = (1 - i / N) ** 1.5 * 1.5 * (1 - ease(b, 0, .25)) * +(u >= 0)
              for (const j of [0, 1]) q.setXYZ(2 * i + j, tint.r * k, tint.g * k, tint.b * k)
            }
            p.needsUpdate = q.needsUpdate = true
          }
        }

        if (fam === 'smoke') {
          // Rising smoke puffs mark the recorded cast origin; if an estimated target is given, also draw a clearly dashed estimate ring.
          for (let i = 0; i < 4; i++) {
            const m = take('puffs', puffs); if (!m) break
            const u = ease(a - i * .12, 0, 2.2)
            m.position.copy(c.from); m.position.y += .9 + u * 3.1
            const sway = calm ? 0.25 : (1 + u)
            m.position.x += Math.sin(i * 2.1 + (calm ? 0 : a * 1.6)) * .35 * sway
            m.position.z += Math.cos(i * 2.1 + (calm ? 0 : a * 1.6)) * .35 * sway
            m.scale.setScalar(.10 + .42 * u)
            m.material.emissive.set(team).multiplyScalar(.16)
            m.material.opacity = .75 * ease(a - i * .12, 0, .2) * (1 - ease(a, 1.5, 2.8))
          }
          if (c.to && b >= 0) {
            const m = take('marks', marks)
            if (m) {
              m.position.copy(c.to); m.position.y += .08; m.scale.setScalar(2.0 * ease(b, 0, .25))
              const u = m.material.uniforms
              u.c.value.set(team); u.a.value = 1.05 * left; u.k.value = calm ? 0.2 : b; u.dash.value = 1
            }
            const dm = take('domes', smokeDomes)
            if (dm) {
              dm.position.copy(c.to); dm.position.y += .04
              dm.scale.setScalar(2.0 * ease(b, 0, .25))
              dm.material.color.set(team)
              dm.material.opacity = .22 * left
            }
            if (!isMapMode && estWant < estPool.length && left > 0.2) {
              const p = estPool[estWant++]
              p.pos.copy(c.to); p.pos.y += 0.5
              p.color = team
              p.l1 = `Estimated landing: ${nice(c.e.ability)}`
              p.l2 = [c.who || nice(c.agent), sideWord].filter(Boolean).join(', ')
            }
          }
          continue
        }

        if (b < 0 || !c.to) continue
        const size = { recon: 1.9, flash: 1.2, 'stun and pull': 2.3, 'damage zone': 2.1, 'trap and turret': .8 }[fam] ?? 1
        const pop = ease(b, 0, .22)
        if (fam !== 'control') {
          const m = take('marks', marks)
          if (m) {
            m.position.copy(c.to); m.position.y += .08; m.scale.setScalar(size * pop)
            const u = m.material.uniforms
            u.c.value.set(team); u.a.value = 1.3 * left; u.k.value = calm ? 0.2 : b; u.dash.value = isHit ? 0 : 1
          }
          if (!isMapMode && estWant < estPool.length && left > 0.2) {
            const p = estPool[estWant++]
            p.pos.copy(c.to); p.pos.y += 0.55
            p.color = team
            p.l1 = `${isHit ? 'Hit' : 'Estimated landing'}: ${nice(c.e.ability)}`
            p.l2 = [c.who || nice(c.agent), sideWord].filter(Boolean).join(', ')
          }
        }
        if (fam === 'recon') {
          const m = take('orbs', orbs), s = halo[n.orbs - 1]
          if (m) { m.position.copy(c.to); m.position.y += 1.5 * pop; m.scale.setScalar(1.3); m.material.color.set(c.f.color).multiplyScalar(2.4 * left); s.visible = true; s.position.copy(m.position); s.scale.setScalar(1.7); s.material.color.set(team).multiplyScalar(left) }
          const h = take('shells', shells); if (h) { const u = calm ? 0.45 : (b * .9 % 1); h.position.copy(c.to); h.position.y += 1.4; h.scale.setScalar(.4 + u * 5.2); h.material.uniforms.c.value.set(team); h.material.uniforms.a.value = 1.1 * (1 - u) ** 1.5 * left }
        } else if (fam === 'flash') {
          const m = take('orbs', orbs), s = halo[n.orbs - 1]
          if (m) { m.position.copy(c.to); m.position.y += 1.2; const u = calm ? 0.35 * left : Math.exp(-b * 5); m.scale.setScalar(.8 + 2 * u); m.material.color.set(0xffffff).multiplyScalar(3 * u); s.visible = true; s.position.copy(m.position); s.scale.setScalar(1 + (calm ? 3 : 9) * u); s.material.color.set(c.f.color).multiplyScalar(1.6 * u) }
        } else if (fam === 'stun and pull') {
          const m = take('spikes', spikes)
          if (m) {
            m.position.copy(c.to); const g = ease(b, 0, .3) * left
            for (let i = 0; i < 14; i++) { const q = i / 14 * Math.PI * 2, r = 1.3 + .75 * ((i * 7) % 5) / 5; D.position.set(Math.cos(q) * r, 0, Math.sin(q) * r); D.rotation.set(-Math.sin(q) * .45, 0, Math.cos(q) * .45); D.scale.set(1, Math.max(.01, g * (.5 + .7 * ((i * 3) % 4) / 4)), 1); D.updateMatrix(); m.setMatrixAt(i, D.matrix) }
            m.instanceMatrix.needsUpdate = true; m.material.emissive.set(team); m.material.emissiveIntensity = .9 * left; m.material.opacity = left
          }
        } else if (fam === 'damage zone') {
          const m = take('fires', fires); if (m) { m.position.copy(c.to); m.position.y += .11; m.scale.setScalar(size * pop); const u = m.material.uniforms; u.c.value.set(c.f.color); u.a.value = 2 * left; u.k.value = calm ? 0.2 : b }
          const s = take('orbs', orbs), g = halo[n.orbs - 1]; if (s) { const u = calm ? 0.25 * left : Math.exp(-b * 4); s.position.copy(c.to); s.position.y += .7; s.scale.setScalar(1 + 5 * (1 - u)); s.material.color.set(c.f.color).multiplyScalar(3 * u); g.visible = true; g.position.copy(s.position); g.scale.setScalar(2 + 5 * u); g.material.color.set(c.f.color).multiplyScalar(1.5 * u) }
        } else if (fam === 'trap and turret') {
          const m = take('nodes', nodes); if (m) { m.position.copy(c.to); m.position.y += .22; m.rotation.y = calm ? 0 : b * .8; m.scale.setScalar(Math.max(.01, pop * left)); m.userData.l.color.set(team).multiplyScalar(calm ? 1.8 : (1.6 + .8 * Math.sin(b * 6))) }
        }
      }

      // 2. Render Codex X4 repeated cast-origin zones deduplicated by 10m cell (no stacked floor fills or label walls)
      const byCell = new Map()
      for (const g of repeats) {
        const dt = t - g.start
        if (dt < -2 || dt > 12) continue
        const fade = ease(dt, -2, 0) * (1 - ease(dt, 9.5, 12))
        if (fade <= 0.01) continue
        let cell = byCell.get(g.cellKey)
        if (!cell) {
          cell = { key: g.cellKey, pos: g.pos, team: g.team, side: g.side, fade: 0, groups: [], abilities: new Set() }
          byCell.set(g.cellKey, cell)
        }
        cell.fade = Math.max(cell.fade, fade)
        cell.groups.push(g)
        cell.abilities.add(g.ability)
      }
      const activeCells = [...byCell.values()].sort((a, b) => {
        const ac = activeCastCells.has(a.key) ? 1 : 0, bc = activeCastCells.has(b.key) ? 1 : 0
        if (ac !== bc) return bc - ac
        const am = Math.max(...a.groups.map(x => x.rounds)), bm = Math.max(...b.groups.map(x => x.rounds))
        return bm - am
      })
      for (const cell of activeCells) {
        const z = take('zones', originZones)
        if (!z) break
        const pulse = calm ? 1 : (0.85 + 0.15 * Math.sin(t * 2.4))
        const teamHex = HEX[cell.team] ?? '#2fd3e6'
        z.position.copy(cell.pos)
        // Shape cue for color-blind accessibility: attack is axis-aligned square, defence rotates 45° diamond
        z.rotation.y = cell.side === 'def' ? Math.PI / 4 : 0
        z.userData.lines.material.color.set(teamHex)
        z.userData.lines.material.opacity = 0.65 * cell.fade * pulse
        z.userData.fill.material.color.set(teamHex)
        z.userData.fill.material.opacity = 0.09 * cell.fade * pulse
        if (!isMapMode && innerWidth > 520 && innerHeight > 480 && repWant < repPool.length && cell.fade > 0.35) {
          cell.groups.sort((a, b) => b.rounds - a.rounds)
          const top = cell.groups[0]
          const matchedCast = casts.find(c => c.e.ability === top.ability)
          const fam = matchedCast?.e?.family ?? (isSmokeAbility(top.ability) ? 'smoke' : '')
          const p = repPool[repWant++]
          p.pos.copy(cell.pos); p.pos.y += 0.35
          p.color = teamHex
          p.l1 = `${castPhrase(top.agent, top.ability, fam)}, ${top.rounds} ${top.rounds === 1 ? 'round' : 'rounds'}`
          p.l2 = ''
        }
      }

      for (const [k, list] of [['sigils', sigils], ['marks', marks], ['fires', fires], ['trails', trails], ['shells', shells], ['spikes', spikes], ['puffs', puffs], ['domes', smokeDomes], ['nodes', nodes], ['waves', waves], ['rays', aimRays], ['zones', originZones]]) {
        for (let i = n[k]; i < list.length; i++) list[i].visible = false
      }
      for (let i = n.orbs; i < orbs.length; i++) orbs[i].visible = halo[i].visible = false
      if (!flushQueued) {
        flushQueued = true
        queueMicrotask(flushBadges)
      }
    },
  }
}

const D = new THREE.Object3D()
let glow
function glowTex() {
  if (glow) return glow
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(.25, '#ffffff80'); r.addColorStop(1, '#fff0'); g.fillStyle = r; g.fillRect(0, 0, 64, 64)
  return glow = new THREE.CanvasTexture(c)
}
