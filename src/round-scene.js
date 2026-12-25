// The round in 3D: scene, camera, effects and controls. Loaded behind the opening note, because it is most of the page's weight.
import * as THREE from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { EffectComposer, RenderPass, EffectPass, BloomEffect, SMAAEffect, FXAAEffect, VignetteEffect, HueSaturationEffect, BrightnessContrastEffect, ToneMappingEffect, ToneMappingMode } from 'postprocessing'
import { loadWorld } from './world.js'
import { loadBodies, Actor, at, cast } from './actors.js'
import { makeAbilities } from './abilities.js'
import { portraits } from './portraits.js'
import { makeHud } from './hud.js'
import { makeScout } from './scout.js'
import { makeDraw } from './draw.js'
import { isBeat, nice } from './util.js'

const $ = s => document.querySelector(s)
const breathe = () => new Promise(f => setTimeout(f)) // between heavy steps, so links and buttons keep answering

// progress(text, share) says what is being loaded; lost() says the browser took the 3D view away.
export async function start({ R, q, us, intro, from, progress, lost }) {
  const calm = matchMedia('(prefers-reduced-motion:reduce)')
  await document.fonts.load('800 40px "Overpass Variable"').catch(() => {}) // the plant numbers on the floor are drawn with it
  const canvas = $('#view')
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false })
  canvas.addEventListener('webglcontextlost', lost)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.NoToneMapping
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x0f1923)
  const camera = new THREE.PerspectiveCamera(38, 1, 1, 600)

  const heroes = cast(R.players)
  let share = 0; THREE.DefaultLoadingManager.onProgress = (_, done, all) => { share = Math.max(share, done / all); progress(`Loading the 3D round, ${done} of ${all} files`, share) }
  const [world, bodies, sky] = await Promise.all([loadWorld(R.map, renderer), loadBodies(Object.values(heroes)), new HDRLoader().loadAsync('/tex/sky.hdr')])
  progress('Placing the players', 1); await breathe()
  if (world.biome?.bg != null) scene.background.setHex(world.biome.bg)
  sky.mapping = THREE.EquirectangularReflectionMapping
  scene.environment = new THREE.PMREMGenerator(renderer).fromEquirectangular(sky).texture
  scene.environmentIntensity = 1.5
  sky.dispose()
  scene.add(world.group)
  const B = world.biome
  const mapSpan = Math.max(world.spec.size?.[0] ?? 80, world.spec.size?.[1] ?? 80)
  const mapScale = THREE.MathUtils.clamp(mapSpan / 80, 1, 1.6)
  scene.fog = new THREE.Fog(scene.background.getHex(), mapSpan * 1.6, mapSpan * 4.2)
  const sun = new THREE.DirectionalLight(B?.sunColor ?? 0xffd9a3, B?.sunIntensity ?? 7.5)
  sun.castShadow = true
  sun.shadow.mapSize.set(3072, 3072)
  const shadowNearHalf = Math.round(28 * Math.min(1.3, mapScale))
  const shadowWideHalf = Math.round(mapSpan * 0.58)
  Object.assign(sun.shadow.camera, { left: -shadowNearHalf, right: shadowNearHalf, top: shadowNearHalf, bottom: -shadowNearHalf, near: 1, far: Math.round(140 * mapScale) })
  sun.shadow.bias = -.0006; sun.shadow.normalBias = .04; sun.shadow.radius = 3
  scene.add(sun, sun.target)
  let shadowHalf = shadowNearHalf
  const setShadowSpan = h => {
    if (shadowHalf === h) return
    shadowHalf = h
    Object.assign(sun.shadow.camera, { left: -h, right: h, top: h, bottom: -h })
    sun.shadow.camera.updateProjectionMatrix()
  }
  // Opposing cool rim/fill light + studio hemisphere + localized site-pool accents (site pools auto-disable in light iGPU mode).
  const rimLight = new THREE.DirectionalLight(B?.rimLightColor ?? 0x72b4d8, B?.rimLightIntensity ?? 1.8)
  rimLight.position.set(-world.sun.x * 65 * mapScale, 38 * mapScale, -world.sun.z * 65 * mapScale)
  const hemi = new THREE.HemisphereLight(B?.hemiSky ?? 0x8cb8d4, B?.hemiGround ?? 0x1e2224, .78)
  scene.add(rimLight, hemi)
  const siteLights = (world.sites ?? []).slice(0, 2).map(([sx, sy, sz]) => {
    const pt = new THREE.PointLight(B?.siteLightColor ?? 0xffb878, 26 * Math.min(1.25, mapScale), 30 * mapScale, 1.6)
    pt.position.set(sx, sy + 7.6 * Math.min(1.2, mapScale), sz)
    scene.add(pt)
    return pt
  })

  const them = us === R.att ? R.def : R.att
  const HEX = { [us]: '#2fd3e6', [them]: '#ff4655' }
  const tone = { [us]: new THREE.Color(0x12a3b8), [them]: new THREE.Color(0xd92b3a) }
  const usAtt = us === R.att
  const actors = new Map(Object.entries(R.players).sort((a, b) => a[1].team.localeCompare(b[1].team)).map(([id, p]) =>
    [id, new Actor(bodies[heroes[id]], id, p, tone[p.team], R.tracks[id], R.events)]))
  for (const a of actors.values()) scene.add(a.root)

  // ---- effects: pooled, and placed from replay time alone
  const additive = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }
  const beam = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, .5)
  const pool = (n, make) => Array.from({ length: n }, () => { const o = make(); o.visible = false; o.frustumCulled = false; scene.add(o); return o })
  const tracers = pool(16, () => new THREE.Mesh(beam, new THREE.MeshBasicMaterial({ ...additive })))
  // Who killed whom: a line that stays long enough to read, from the killer to where the victim fell.
  const links = pool(4, () => new THREE.Mesh(beam, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false })))
  // An earlier ability that covered the spot: an arc from where it was used to where the victim fell.
  const ARC = 40, arcs = pool(3, () => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC * 6), 3)); g.setAttribute('along', new THREE.BufferAttribute(Float32Array.from({ length: ARC * 2 }, (_, i) => (i >> 1) / (ARC - 1)), 1))
    const ix = []; for (let i = 0; i < ARC - 1; i++) ix.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2); g.setIndex(ix)
    return new THREE.Mesh(g, new THREE.ShaderMaterial({ ...additive, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color() }, k: { value: 0 }, head: { value: 0 } },
      vertexShader: 'attribute float along; varying float a; void main(){ a = along; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying float a; uniform vec3 c; uniform float k, head; void main(){ float on = step(a, head) * (.45 + .55 * step(.5, fract(a * 14.))); gl_FragColor = vec4(c * on * k * (1. + 3. * exp(-abs(a - head) * 18.)), 1.); }' }))
  })
  const ringGeo = new THREE.RingGeometry(.93, 1, 64).rotateX(-Math.PI / 2)
  const rings = pool(14, () => new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ ...additive, side: THREE.DoubleSide })))
  // Table tokens: a disc in the team colour with a pointer where the player looks, and a cross where one fell.
  const flat = pts => { const s = new THREE.Shape(pts.map(p => new THREE.Vector2(...p))); return s }
  const tokenGeoDef = (() => { const ring = new THREE.Shape().absarc(0, 0, .62, 0, Math.PI * 2), hole = new THREE.Path().absarc(0, 0, .46, 0, Math.PI * 2); ring.holes.push(hole); return new THREE.ShapeGeometry([ring, flat([[-.26, -.66], [.26, -.66], [0, -1.08]])], 28).rotateX(-Math.PI / 2).rotateY(0) })()
  const tokenGeoAtk = (() => {
    const poly = (r, n) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2 + Math.PI / n; return [Math.cos(a) * r, Math.sin(a) * r] })
    const ring = flat(poly(.62, 6)), hole = new THREE.Path(poly(.46, 6).reverse().map(([x, y]) => new THREE.Vector2(x, y))); ring.holes.push(hole)
    return new THREE.ShapeGeometry([ring, flat([[-.26, -.66], [.26, -.66], [0, -1.08]])], 1).rotateX(-Math.PI / 2)
  })()
  const crossGeo = (() => { const w = .11, L = .62, bar = a => flat([[-w, -L], [w, -L], [w, L], [-w, L]].map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)])); return new THREE.ShapeGeometry([bar(Math.PI / 4), bar(-Math.PI / 4)]).rotateX(-Math.PI / 2) })()
  const mark3 = (geo, color, opacity) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40 })); m.visible = false; scene.add(m); return m }
  const feet = [...actors.values()].map(a => mark3(a.info.team === R.att ? tokenGeoAtk : tokenGeoDef, HEX[a.info.team], .95)), crosses = [...actors.values()].map(a => mark3(crossGeo, HEX[a.info.team], .8))
  // Soft floor-hugging sight cones matching token pointer direction (+Z after rotateX(-PI/2) from -Y).
  const coneTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128
    const g = c.getContext('2d'), r = g.createRadialGradient(64, 128, 4, 64, 128, 124)
    r.addColorStop(0, '#fff'); r.addColorStop(.55, '#666'); r.addColorStop(1, '#000')
    g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c)
  })()
  const coneGeo = (() => {
    const s = new THREE.Shape(), R0 = 4.2, fov = 56 * Math.PI / 180, half = fov / 2, steps = 12
    s.moveTo(0, 0)
    for (let i = 0; i <= steps; i++) { const a = -half + fov * i / steps; s.lineTo(Math.sin(a) * R0, -Math.cos(a) * R0) }
    s.closePath()
    const g = new THREE.ShapeGeometry(s)
    // Map radial distance into alphaMap UV (y=0 bottom=origin bright, y=1 top=edge dark after flipY=false? Wait CanvasTexture has flipY=true so canvas bottom y=128 is uv.y=0)
    const p = g.attributes.position, uv = new Float32Array(p.count * 2)
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); uv[i * 2] = .5 + x / (R0 * 2); uv[i * 2 + 1] = Math.min(1, Math.hypot(x, y) / R0) }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    return g.rotateX(-Math.PI / 2)
  })()
  const cones = [...actors.values()].map(a => { const m = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color: HEX[a.info.team], alphaMap: coneTex, transparent: true, opacity: .17, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -30 })); m.visible = false; scene.add(m); return m })
  const swingHalo = new THREE.Mesh(new THREE.RingGeometry(.76, .94, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd35a, transparent: true, opacity: .94, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -50 }))
  swingHalo.visible = false; scene.add(swingHalo)
  const TRAIL = 36
  const trails = [...actors.values()].map(a => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3))
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TRAIL * 8), 4))
    const idx = []; for (let i = 0; i < TRAIL - 1; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2)
    g.setIndex(idx)
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, vertexColors: true, side: THREE.DoubleSide })); m.frustumCulled = false; scene.add(m); return m
  })
  const spike = new THREE.Group()
  {
    const dark = new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: .4, metalness: .6 }), hot = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffc23a, emissiveIntensity: 6 })
    const core = new THREE.Mesh(new THREE.CylinderGeometry(.13, .19, .62, 8).translate(0, .31, 0), dark), eye = new THREE.Mesh(new THREE.CylinderGeometry(.145, .145, .09, 8).translate(0, .46, 0), hot)
    for (let i = 0; i < 3; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(.07, .34, .2).translate(0, .17, .2), dark); f.rotation.y = i * Math.PI * 2 / 3; spike.add(f) }
    spike.add(core, eye); spike.traverse(o => { o.castShadow = true }); spike.visible = false; scene.add(spike)
  }

  // The spike going off: a glow that flares and dies, a thin dome that grows, and a ring that runs out over the floor.
  const glow = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [k, v] of [[0, 1], [.12, .8], [.35, .25], [.7, .05], [1, 0]]) r.addColorStop(k, `rgba(255,255,255,${v})`); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c) })()
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ ...additive, map: glow, depthTest: false })), dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.ShaderMaterial({ ...additive, side: THREE.DoubleSide, uniforms: { k: { value: 0 } },
    vertexShader: 'varying vec3 n, e; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.); n = normalize(normalMatrix * normal); e = normalize(-m.xyz); gl_Position = projectionMatrix * m; }',
    fragmentShader: 'varying vec3 n, e; uniform float k; void main(){ gl_FragColor = vec4(vec3(1., .52, .12) * k * (.05 + pow(1. - abs(dot(normalize(n), normalize(e))), 2.5)), 1.); }' })), shock = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ ...additive, side: THREE.DoubleSide }))
  const boom = [flash, dome, shock]; for (const m of boom) { m.visible = m.frustumCulled = false; scene.add(m) }
  function blast(t) {
    const a = explode?.apos ? t - explode.t : -1, on = a >= 0 && a < 2.4; for (const m of boom) m.visible = on
    if (!on) return
    const grow = 1 - Math.exp(-a * 3.2), fade = (1 - a / 2.4) ** 2
    for (const m of boom) m.position.copy(V(explode.apos, .08))
    flash.position.y += .6; flash.scale.setScalar(5 + grow * 9); flash.material.color.set(0xffb245).multiplyScalar(4 * Math.exp(-a * 2.6))
    dome.scale.setScalar(.3 + grow * 5.5); dome.material.uniforms.k.value = 2.2 * fade; shock.scale.setScalar(.5 + grow * 8); shock.material.color.set(0xffc23a).multiplyScalar(1.4 * fade)
  }

  const explode = R.events.find(e => e.kind === 'explode'), kills = R.events.filter(e => e.kind === 'kill'), plant = R.events.find(e => e.kind === 'plant'), defuse = R.events.find(e => e.kind === 'defuse')
  for (const e of R.events) if (e.kind === 'explode') e.apos ??= R.events.find(x => x.kind === 'plant')?.apos // it goes off where it was planted
  const beats = R.events.filter(isBeat)
  const acts = R.events.filter(e => beats.includes(e) || e.kind === 'ability' && e.cast)
  const shots = R.events.filter(e => (e.kind === 'damage' || e.kind === 'kill') && e.apos && e.bpos)
  const V = (a, y = 0) => new THREE.Vector3(a[0], a[1] + y, a[2])

  await breathe()
  const abilities = makeAbilities(scene, R, HEX)
  const END = R.end + 2.5
  const S = { t: 0, play: true, mode: 'director', who: kills[0]?.actor ?? [...actors.keys()][0], jump: true, orbit: 0, zoom: 1, rate: 1, speed: 1, tilt: 0, intro }
  if (q.has('t')) { S.t = THREE.MathUtils.clamp(+q.get('t') || 0, 0, END); S.play = q.has('round') }
  if (q.has('mode')) S.mode = q.get('mode')
  if (q.has('who')) S.who = Object.keys(R.players).find(id => R.players[id].name === q.get('who')) ?? S.who
  const pickLiving = prefer => {
    const cur = actors.get(prefer)
    if (cur && !cur.dead) return prefer
    const team = cur?.info.team
    const list = [...actors.values()]
    return list.find(a => !a.dead && a.info.team === team)?.id ?? list.find(a => !a.dead)?.id ?? prefer
  }
  const hud = makeHud({
    R, casts: abilities.casts, faces: portraits(renderer, scene.environment, actors), us, them, usAtt, HEX, actors, beats,
    seek: t => { S.t = t; S.jump = true },
    follow: id => S.mode === 'pov' ? show('pov', id, true) : S.mode === 'follow' && S.who === id ? show('director') : show('follow', id),
    pov: id => show('pov', id, true),
  })
  const modes = [...document.querySelectorAll('#modes [data-m]')]
  const povHud = $('#pov-hud'), povName = $('#pov-name'), povMeta = $('#pov-meta')
  const syncLens = () => {
    const isPov = S.mode === 'pov' && !S.intro
    const wantFov = isPov ? 74 : (innerWidth < innerHeight ? 58 : 38)
    const wantNear = isPov ? 0.22 : 1
    if (camera.fov !== wantFov || camera.near !== wantNear) {
      camera.fov = wantFov; camera.near = wantNear; camera.updateProjectionMatrix()
    }
    setShadowSpan(S.mode === 'map' ? shadowWideHalf : shadowNearHalf)
  }
  const mark = () => { for (const b of modes) { const on = b.dataset.m === S.mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on) } hud.profile(S.mode === 'follow' ? S.who : null); syncLens() }
  const show = (mode, who = S.who, explicit = false) => {
    const wasPov = S.mode === 'pov', target = mode === 'pov' && !explicit ? pickLiving(who) : who
    S.mode = mode; S.who = target; S.orbit = S.tilt = 0; S.zoom = 1
    if (mode === 'pov' || wasPov) S.cut = true
    mark()
  }
  for (const b of modes) b.onclick = () => show(b.dataset.m)
  const round = q.get('round') ?? R.id ?? `${R.series}_${R.round}`, ask = q.get('scout'), scout = makeScout({ scene, world, R, HEX, id: round, foe: R.teams[q.get('of')] ? q.get('of') : them, want: { what: ask, of: R.teams[q.get('of')] }, box: $('#habit'), calm })
  const PANELS = [['#mapbtn', '#maps'], ['#who', '#impact'], ['#habits', '#scout'], ['#pen', '#draw'], ['#info', '#about']]
  const panel = want => { for (const [b, p] of PANELS) { const on = b === want && $(p).hidden; $(p).hidden = !on; $(b).classList.toggle('on', on || p === '#scout' && scout.state.on); $(b).setAttribute('aria-expanded', on) } document.body.classList.toggle('panel-open', PANELS.some(([, p]) => !$(p).hidden)); hud.moved() }
  // The habits stay on the map when their panel is closed or another one opens; the button takes them off again.
  const habits = () => { const on = !scout.state.on; scout.set(on)?.then(() => hud.moved()); $('#habits').setAttribute('aria-pressed', on); if (on === $('#scout').hidden) panel('#habits'); else panel(null) }
  for (const [b] of PANELS) $(b).onclick = b === '#habits' ? habits : () => panel(b)
  // Drawing lasts as long as its bar is open. The round stops, unless the whole map is in view and stays still.
  const draw = makeDraw({ scene, world, camera, canvas, renderer, frame: () => composer.render(0), R, id: round, bar: $('#ink'), begin: () => { if (S.play && S.mode !== 'map') toggle(); S.t = Math.min(S.t, R.end) } })
  new MutationObserver(() => { if (draw.state.on === $('#draw').hidden) draw.set(!$('#draw').hidden) }).observe($('#draw'), { attributes: true, attributeFilter: ['hidden'] })
  for (const b of document.querySelectorAll('.shut')) b.onclick = () => { const [open] = PANELS.find(([, p]) => !$(p).hidden); panel(null); $(open).focus({ preventScroll: true }) }
  // One step at a time through what decided the round: this is how a coach reads it.
  const LEAD = 2.6, step = d => { const list = beats.filter((b, i) => !i || b.t - beats[i - 1].t > 1.2).map(b => Math.max(0, b.t - LEAD)), t = S.t; const to = d > 0 ? list.find(x => x > t + .05) : list.findLast(x => x < t - 1.5); S.t = to ?? (d > 0 ? R.end : 0); S.jump = true; if (S.mode === 'map') show('director'); if (!S.play) toggle() }
  $('#next').onclick = () => step(1); $('#prev').onclick = () => step(-1)
  const toggle = () => { if (S.t >= END) { S.t = 0; S.jump = true } S.play = !S.play; $('#play').textContent = S.play ? 'Pause' : 'Play' }
  $('#play').onclick = toggle
  const SPEEDS = [.5, 1, 1.5, 2]
  const setSpeed = v => { S.speed = v; const sb = $('#speed'); if (sb) { sb.textContent = v + '×'; sb.classList.toggle('on', v !== 1); sb.setAttribute('aria-pressed', v !== 1) } }
  const stepSpeed = d => { const i = SPEEDS.indexOf(S.speed); setSpeed(SPEEDS[THREE.MathUtils.clamp((i < 0 ? 1 : i) + d, 0, SPEEDS.length - 1)]) }
  if ($('#speed')) $('#speed').onclick = () => { const i = SPEEDS.indexOf(S.speed); setSpeed(SPEEDS[(i + 1) % SPEEDS.length]) }
  // Numbers pick players in the order of the faces at the top, as they do for a VALORANT observer.
  const order = [...$('#ta .men').children, ...$('#tb .men').children]
  addEventListener('keydown', e => {
    if (S.intro || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input,select,textarea') || draw.key(e)) return
    if (e.code === 'Space') { if (e.target.closest?.('button,a,summary')) return; e.preventDefault(); if (!e.repeat) toggle(); return }
    if (e.key === 'ArrowRight') return step(1)
    if (e.key === 'ArrowLeft') return step(-1)
    if (e.repeat) return
    if (e.key === 'Escape') { const open = PANELS.find(([, p]) => !$(p).hidden); if (open) { panel(null); $(open[0]).focus({ preventScroll: true }) } else if (S.mode !== 'director') show('director'); return }
    const k = e.key.toLowerCase()
    if (k === 'a') show('director'); else if (k === 'm') show('map'); else if (k === 'v') show('pov'); else if (k === 't' && !$('#mapbtn')?.hidden) panel('#mapbtn'); else if (k === 'i') panel('#who'); else if (k === 's') habits(); else if (k === 'd') panel('#pen'); else if (k === '?' || k === 'h') panel('#info')
    else if (e.key === '[') stepSpeed(-1); else if (e.key === ']') stepSpeed(1)
    else if (/^Digit\d$/.test(e.code) && !e.shiftKey) order[(+e.code[5] + 9) % 10]?.click()
  })
  // A mouse click leaves no focus behind, so the space bar keeps meaning play and pause.
  for (const box of ['#foot', '#top']) $(box).addEventListener('click', e => { if (e.detail) e.target.closest('button')?.blur() })
  const held = new Map(), gap = () => { const [a, b] = [...held.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) }
  canvas.onpointerdown = e => { if (!held.size && draw.down(e)) { if (draw.state.busy) canvas.setPointerCapture(e.pointerId); return } held.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId) }
  canvas.onpointermove = e => { if (draw.move(e)) return; const was = held.get(e.pointerId); if (!was) return; const now = [e.clientX, e.clientY]
    if (held.size === 2) { const g = gap(); held.set(e.pointerId, now); S.zoom = THREE.MathUtils.clamp(S.zoom * g / Math.max(1, gap()), .45, 2); return } // two fingers zoom
    S.orbit -= (now[0] - was[0]) * .005; S.tilt += (now[1] - was[1]) * .004; held.set(e.pointerId, now) }
  canvas.onpointerup = canvas.onpointercancel = e => { if (!draw.up(e)) held.delete(e.pointerId) }
  canvas.onwheel = e => { S.zoom = THREE.MathUtils.clamp(S.zoom * Math.exp(e.deltaY * .001), .45, 2) }
  if (S.intro) { S.t = S.from = from; if (calm.matches) S.play = false }
  // Leaves the opening note and plays the round from just before the first fight.
  const watch = () => { S.intro = false; $('#intro').hidden = true; document.body.classList.remove('intro'); S.t = Math.max(0, (kills[0]?.t ?? 4) - 5); S.jump = S.play = true; $('#play').textContent = 'Pause'; fit(); hud.moved(); $('#play').focus({ preventScroll: true }) }
  mark(); $('#play').textContent = S.play ? 'Pause' : 'Play'; if (ask && !S.intro) { if (innerWidth > 800) habits(); else { scout.set(true); $('#habits').classList.add('on'); $('#habits').setAttribute('aria-pressed', true) } } // on a phone the panel would cover the map

  // ---- camera: every mode gives a target and an offset; one spring moves between them
  const look = new THREE.Vector3(), eye = new THREE.Vector3(), goalLook = new THREE.Vector3(), goalEye = new THREE.Vector3()
  // The table never spins on its own: the map lies as on the review page, left is always left.
  const BASE = .16, tanV = () => Math.tan(camera.fov * Math.PI / 360), right = new THREE.Vector3(), upward = new THREE.Vector3(), back = new THREE.Vector3(), rel = new THREE.Vector3()
  function axes(yaw, pitch) { back.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)); right.set(Math.cos(yaw), 0, -Math.sin(yaw)); upward.crossVectors(back, right) }
  // The part of the window the opening note leaves free, as a middle and a half size from -1 to 1.
  const free = { x: 0, w: 1, y: 0, h: 1, side: false }
  function room() {
    const b = S.intro && $('#intro').getBoundingClientRect(), top = $('#top').lastElementChild.getBoundingClientRect().bottom
    Object.assign(free, { x: 0, w: 1, y: 0, h: 1, side: !!b && b.right < innerWidth * .75 }); if (!b) return
    if (free.side) { free.x = b.right / innerWidth; free.w = 1 - free.x } else { const c = (top + b.top) / 2 / innerHeight; free.y = 1 - 2 * c; free.h = Math.max(.14, (b.top - top) / innerHeight) }
  }
  // Looks at the middle of the points from just far enough to keep all of them clear of the panels.
  function frameOn(points, yaw, pitch, least) {
    axes(yaw, pitch); let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity, e = 0
    for (const p of points) { const x = p.dot(right), y = p.dot(upward); a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); e += p.dot(back) / points.length }
    goalLook.copy(right).multiplyScalar((a + b) / 2).addScaledVector(upward, (c + d) / 2).addScaledVector(back, e)
    const wide = S.mode === 'map', ty = tanV() * (wide ? .60 : S.intro && !free.side ? free.h : .54), tx = tanV() * camera.aspect * (wide ? .80 : S.intro && free.side ? free.w * .8 : innerWidth > 900 ? .62 : .8); let D = least
    for (const p of points) { rel.subVectors(p, goalLook); D = Math.max(D, rel.dot(back) + Math.max(Math.abs(rel.dot(right)) / tx, Math.abs(rel.dot(upward)) / ty)) }
    if (S.intro) goalLook.addScaledVector(right, -D * tanV() * camera.aspect * free.x).addScaledVector(upward, -D * tanV() * free.y)
    else if (wide) goalLook.addScaledVector(upward, -D * tanV() * .08) // lift overview clear of the enlarged bottom telemetry dock
    else if (innerHeight <= 600 && innerWidth >= 640) { goalLook.addScaledVector(right, -D * tanV() * camera.aspect * .36) } // a short window: the card stands on the left
    else if (innerWidth <= 800) goalLook.addScaledVector(upward, -D * tanV() * .2) // the moment card covers the bottom
    return D
  }
  // The corners of the map whichever way it lies: the farthest wall point in each of 32 directions.
  const corners = (() => { const P = world.walls.geometry.attributes.position, out = []
    for (let k = 0; k < 32; k++) { const x = Math.cos(k * Math.PI / 16), z = Math.sin(k * Math.PI / 16); let far = -Infinity, at = 0; for (let i = 0; i < P.count; i++) { const d = P.getX(i) * x + P.getZ(i) * z; if (d > far) { far = d; at = i } } out.push(new THREE.Vector3().fromBufferAttribute(P, at)) }
    return out })()
  await breathe()
  // One clear angle per key moment, found once: both people in sight, turned from the usual view no more than needed.
  const ray = new THREE.Raycaster(); world.group.updateMatrixWorld(true)
  camera.aspect = innerWidth / innerHeight; S.intro = false // angles are for the round itself, not for the opening note
  for (const e of beats) {
    const A = V(e.apos || e.bpos), B = V(e.bpos || e.apos); let best = null
    e.spots = [A, B].flatMap(p => [p, p.clone().setY(p.y + 1.9)])
    for (const pitch of [.8, .98, 1.16]) for (const turnBy of [0, .35, -.35, .7, -.7]) {
      const D = frameOn(e.spots, BASE + turnBy, pitch, 15), from = goalLook.clone().addScaledVector(back, D); let seen = 0
      for (const p of [A, B]) for (const h of [.35, 1.5]) { const to = p.clone(); to.y += h; const L = to.distanceTo(from); ray.set(from, to.sub(from).normalize()); ray.far = L - .15; if (!ray.intersectObject(world.walls).length) seen++ }
      const score = seen - Math.abs(turnBy) * .8 - pitch * .5
      if (!best || score > best.score) best = { score, yaw: BASE + turnBy, pitch }
    }
    e.cam = best
  }
  S.intro = intro
  const onSpot = (e, at) => [e.actor, e.target].some(id => { const a = actors.get(id); return a && !a.dead && a.pos.distanceTo(at) < 7 })
  const heads = Array.from({ length: 24 }, () => new THREE.Vector3())
  function shot(t) {
    const b = beats.find(e => e.t > t - 1.6) ?? beats.at(-1), aim = (points, yaw, pitch, least) => { const y = yaw + S.orbit, p = THREE.MathUtils.clamp(pitch + S.tilt, .35, 1.5), D = frameOn(points, y, p, least); goalEye.copy(goalLook).addScaledVector(back, D * S.zoom) }
    let speed = 2.2, n = 0; const put = p => { if (n < 23) { heads[n++].copy(p); heads[n++].copy(p).y += 1.9 } }
    if (S.mode === 'map') aim(corners, BASE, 1.12, 40 * mapScale)
    else if (S.mode === 'pov' && !S.intro) {
      const a = actors.get(S.who)
      if (a && !a.dead) {
        const yaw = a.yaw + S.orbit, pitch = THREE.MathUtils.clamp((a.pitch ?? 0) - S.tilt, -0.75, 0.75)
        const cp = Math.cos(pitch), fx = Math.sin(yaw) * cp, fy = Math.sin(pitch), fz = Math.cos(yaw) * cp
        goalEye.set(a.pos.x, a.pos.y + 1.58, a.pos.z)
        goalLook.set(goalEye.x + fx * 12, goalEye.y + fy * 12, goalEye.z + fz * 12)
        speed = 18
      } else if (a) {
        // Gentle over-body death cam looking toward killer or death spot
        const fatal = kills.findLast(e => e.target === a.id && e.t <= t + 0.1)
        const killer = fatal?.actor ? actors.get(fatal.actor) : null
        const lookAt = killer && !killer.dead ? killer.pos : fatal?.apos ? V(fatal.apos, 0.9) : null
        const yaw = lookAt ? Math.atan2(lookAt.x - a.pos.x, lookAt.z - a.pos.z) : a.yaw
        goalEye.set(a.pos.x - Math.sin(yaw) * 2.2, a.pos.y + 1.65, a.pos.z - Math.cos(yaw) * 2.2)
        if (lookAt) goalLook.set(lookAt.x, lookAt.y + 1.0, lookAt.z)
        else goalLook.set(a.pos.x, a.pos.y + 0.6, a.pos.z)
        speed = 8
      }
    }
    else if (S.mode === 'follow') { put(actors.get(S.who).pos); aim(heads.slice(0, n), BASE, .86, 17); speed = 4 }
    else if (b && b.t - t < 3.2 && (b.t - t < .25 || onSpot(b, V(b.bpos || b.apos)) || onSpot(b, V(b.apos || b.bpos)))) { aim(b.spots, b.cam.yaw, b.cam.pitch, 15); speed = 3 } // not before somebody is there
    else { // between duels: the people around whatever happens next, abilities included
      const next = acts.find(e => e.t > t - 1.6), p = next && V(next.bpos || next.apos || next.cast)
      if (p) { put(p); for (const a of actors.values()) if (!a.dead && (a.pos.distanceTo(p) < 15 || a.id === next.actor && a.pos.distanceTo(p) < 45)) put(a.pos) }
      else for (const a of actors.values()) if (!a.dead) put(a.pos)
      if (n) aim(heads.slice(0, n), BASE, .98, 24); else aim(corners, BASE, 1.12, 40 * mapScale)
    }
    if (S.mode === 'director' && look.distanceTo(goalLook) > 34 * mapScale) S.cut = true // too far to fly: cut, as a broadcast does
    return speed
  }

  const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType })
  composer.addPass(new RenderPass(scene, camera))
  const bloom = new BloomEffect({ luminanceThreshold: 1.02, luminanceSmoothing: .28, mipmapBlur: true, intensity: .60, radius: .58 })
  const grade = () => [new ToneMappingEffect({ mode: ToneMappingMode.AGX }), new HueSaturationEffect({ saturation: .20 }), new BrightnessContrastEffect({ contrast: .15, brightness: 0 }), new VignetteEffect({ offset: .30, darkness: .48 })]
  const rich = new EffectPass(camera, bloom, ...grade()), plain = new EffectPass(camera, ...grade())
  composer.addPass(rich); composer.addPass(plain)
  const fine = new EffectPass(camera, new SMAAEffect()), quick = new EffectPass(camera, new FXAAEffect())
  composer.addPass(fine); composer.addPass(quick)
  // Two quality levels. Integrated GPUs start on the light one; any other machine falls to it before losing resolution.
  let light = false
  function setLight(v) {
    light = v; rich.enabled = !v; plain.enabled = v; fine.enabled = !v; quick.enabled = v; fine.renderToScreen = !v; quick.renderToScreen = v
    for (const pt of siteLights) pt.visible = !v
    const n = v ? 1024 : 3072; sun.shadow.mapSize.set(n, n); sun.shadow.radius = v ? 1 : 3; sun.shadow.map?.dispose(); sun.shadow.map = null
    renderer.shadowMap.type = v ? THREE.BasicShadowMap : THREE.PCFShadowMap
    scene.traverse(o => { for (const m of [o.material].flat()) if (m) m.needsUpdate = true })
  }
  { const g = renderer.getContext(), d = g.getExtension('WEBGL_debug_renderer_info'), name = d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : ''
    setLight(q.get('quality') ? q.get('quality') === 'light' : /Intel|UHD|Iris|Mali|Adreno|PowerVR|SwiftShader/i.test(name) && !/Arc/i.test(name)) }
  let scale = 1, pace = 0, full = 0, floorAt = 0, keepUntil = 0
  function fit() {
    const w = innerWidth, h = innerHeight
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5) * scale)
    composer.setSize(w, h)
    room(); camera.aspect = w / h; syncLens(); camera.updateProjectionMatrix()
    hud.size(w, h)
  }
  addEventListener('resize', fit)
  fit()

  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), white = new THREE.Color(1, .92, .75)
  let lastWave = -1
  function effects(t) {
    let n = 0
    for (const e of shots) { const a = t - e.t; if (a < 0 || a > .16 || n >= tracers.length) continue
      const m = tracers[n++], who = actors.get(e.actor); m.visible = true
      if (who && !who.dead) who.muzzle(m.position); else m.position.copy(V(e.apos, 1.4))
      tmp.copy(V(e.bpos, 1.25)); m.lookAt(tmp); const w = .022 * (1 - a / .16); m.scale.set(w, w, m.position.distanceTo(tmp))
      m.material.color.copy(white).multiplyScalar(5) }
    for (; n < tracers.length; n++) tracers[n].visible = false
    n = 0
    for (const e of kills) { const a = t - e.t; if (a < 0 || a > 2 || !e.bpos || !e.apos || n >= links.length) continue
      const m = links[n++]; m.visible = true; m.position.copy(V(e.apos, 1.3)); tmp.copy(V(e.bpos, 1)); m.lookAt(tmp); m.scale.set(.045, .045, m.position.distanceTo(tmp) * Math.min(1, a * 9))
      m.material.color.set(HEX[R.players[e.actor].team]); m.material.opacity = Math.min(1, (2 - a) * 2) }
    for (; n < links.length; n++) links[n].visible = false
    n = 0
    if (plant && t >= plant.t && (!defuse || t < defuse.t + .2) && (!explode || t < explode.t) && n < rings.length) {
      const a = (t - plant.t) % 1, m = rings[n++]; m.visible = true; m.position.copy(V(plant.apos, .07)); m.scale.setScalar(.3 + a * 1.7); m.material.color.set(0xffc23a).multiplyScalar(1.6 * (1 - a)) }
    for (; n < rings.length; n++) rings[n].visible = false
    n = 0
    const linked = kills.findLast(e => e.setup && t >= e.t - .6 && t < e.t + 1.8)
    for (const [, , , , from] of (linked?.setup ?? []).slice(0, 1)) // the latest one only: more lines hide the duel
      { if (n >= arcs.length) break
      const m = arcs[n++], A = V(from, 1.3), B = V(linked.bpos, 1), p = m.geometry.attributes.position, mid = A.clone().lerp(B, .5); mid.y += 1.5 + A.distanceTo(B) * .22
      const sideways = tmp2.set(B.z - A.z, 0, A.x - B.x).normalize().multiplyScalar(.05)
      for (let i = 0; i < ARC; i++) { const u = i / (ARC - 1), a = (1 - u) ** 2, b = 2 * u * (1 - u), c = u * u
        const x = A.x * a + mid.x * b + B.x * c, y = A.y * a + mid.y * b + B.y * c, z = A.z * a + mid.z * b + B.z * c; p.setXYZ(2 * i, x - sideways.x, y, z - sideways.z); p.setXYZ(2 * i + 1, x + sideways.x, y, z + sideways.z) }
      p.needsUpdate = true; m.visible = true; m.material.uniforms.c.value.set(HEX[R.players[linked.actor].team]); m.material.uniforms.head.value = THREE.MathUtils.smoothstep(t, linked.t - .6, linked.t)
      m.material.uniforms.k.value = 1 - THREE.MathUtils.smoothstep(t, linked.t + 1, linked.t + 1.8) }
    for (; n < arcs.length; n++) arcs[n].visible = false
    spike.visible = !!plant && t >= plant.t && !(explode && t >= explode.t + .15); blast(t)
    if (spike.visible) spike.position.copy(V(plant.apos))
    const w = at(beats.map(b => [b.t]), t)
    if (S.jump) { world.calm(); lastWave = w }
    else if (w > lastWave) { const e = beats[w], p = e.bpos || e.apos, up = e.d > 0 ? R.att : R.def
      world.wave(p[0], p[2], e.t, Math.min(1.6, .25 + Math.abs(e.d) * 3.4), new THREE.Color(HEX[up])); lastWave = w }
  }
  function paths(t, povSelf = null) {
    const far = THREE.MathUtils.clamp(camera.position.distanceTo(look) * .022, 1, 3.4) // seen from high up the tokens grow, as counters on a map do
    const trailWidth = THREE.MathUtils.clamp(camera.position.distanceTo(look) * .0016, .016, .09)
    let i = 0
    for (const a of actors.values()) {
      const hideSelf = a.id === povSelf && !a.dead
      const m = trails[i], g = m.geometry, p = g.attributes.position.array, c = g.attributes.color.array, until = a.dead ? t - a.since : t
      m.visible = !hideSelf && t - until < 2
      if (m.visible) {
        for (let k = 0; k < TRAIL; k++) {
          const s = until - k * .16, T = a.track, j = Math.max(0, at(T, s)), A = T[j], B = T[Math.min(j + 1, T.length - 1)], f = B[0] > A[0] ? THREE.MathUtils.clamp((s - A[0]) / (B[0] - A[0]), 0, 1) : 0
          const x = A[1] + (B[1] - A[1]) * f, y = A[2] + (B[2] - A[2]) * f + .05, z = A[3] + (B[3] - A[3]) * f, dx = B[1] - A[1], dz = B[3] - A[3], L = Math.hypot(dx, dz) || 1, w = trailWidth
          p.set([x - dz / L * w, y, z + dx / L * w, x + dz / L * w, y, z - dx / L * w], k * 6)
          const sure = Math.max(A[4], B[4], B[0] - A[0]) > 1.5 ? .22 : 1, v = (1 - k / TRAIL) ** 1.6 * .9 * sure
          for (const o of [0, 4]) c.set([a.color.r * 1.6, a.color.g * 1.6, a.color.b * 1.6, v], k * 8 + o)
        }
        g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true
      }
      const x = crosses[i], cn = cones[i], r = feet[i++]; r.visible = !a.dead && !hideSelf; x.visible = a.dead; r.position.copy(a.pos); r.position.y += .05; r.rotation.y = a.yaw; x.position.copy(r.position); r.scale.setScalar(far); x.scale.setScalar(far)
      cn.visible = !a.dead && !hideSelf && S.mode !== 'map'; if (cn.visible) { cn.position.set(a.pos.x, a.pos.y + .04, a.pos.z); cn.rotation.y = a.yaw; cn.scale.set(a.operator ? .52 : 1, 1, a.operator ? 1.65 : 1) }
    }
    const bw = at(beats.map(b => [b.t]), t), activeBeat = bw >= 0 && t - beats[bw].t <= 2.4 ? beats[bw] : null
    const mover = activeBeat?.actor ? actors.get(activeBeat.actor) : null
    swingHalo.visible = !!mover && !(mover.id === povSelf && !mover.dead)
    if (swingHalo.visible) { swingHalo.position.set(mover.pos.x, mover.pos.y + .055, mover.pos.z); swingHalo.scale.setScalar(far * (calm.matches ? 1 : 1 + .07 * Math.sin(t * 6))) }
  }

  // ---- loop
  const view = new THREE.Frustum(), mview = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 4)
  const stats = { frames: [], hold: 0 }
  window.__replay = { camera, S, actors, THREE, beats, composer, world, sun, hud, scout, draw, cpu: [], stats, renderer, R, seek: t => { S.t = t; S.jump = true }, get scale() { return scale } }
  let last = performance.now(), slow = 0, easy = 0, age = 0, noRaiseUntil = 0, patience = 15000
  function frame(now) {
    requestAnimationFrame(frame)
    const began = performance.now()
    const real = Math.min(.1, (now - last) / 1000); stats.frames.push(now - last); if (stats.frames.length > 60000) stats.frames.shift(); last = now
    // Slow down around the moments that moved the round.
    const b = beats.find(e => Math.abs(e.t - S.t - .05) < .5 && Math.abs(e.d) > .1)
    const want = S.mode === 'director' && b ? .32 : 1
    S.rate += (want - S.rate) * Math.min(1, real * 9)
    const dt = S.play ? real * S.rate * S.speed : 0
    S.t = THREE.MathUtils.clamp((S.t || 0) + dt, 0, END) // a time from a link or a script may be anything
    if (S.intro && S.t >= END - .1) { S.t = S.from; S.jump = true }
    if (S.t >= END && S.play) { S.play = false; $('#play').textContent = 'Replay' }
    else if (!S.play && S.t < END && $('#play').textContent === 'Replay') $('#play').textContent = 'Play' // moved back from the end
    const t = S.t
    const povSelf = S.mode === 'pov' && !S.intro ? S.who : null
    syncLens()
    for (const a of actors.values()) a.update(t, S.jump ? 9 : dt, a.pos.distanceToSquared(camera.position) < 1600)
    view.setFromProjectionMatrix(mview.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    for (const a of actors.values()) { ball.center.copy(a.pos); ball.center.y += 1; a.root.visible = !(a.id === povSelf && !a.dead) && (S.jump || view.intersectsSphere(ball)) } // margin covers the shadow
    const sp = shot(t), k = S.jump || S.cut || calm.matches && look.distanceTo(goalLook) > 2 ? 1 : 1 - Math.exp(-real * sp)
    S.cut = false; look.lerp(goalLook, k); eye.lerp(goalEye, k)
    camera.position.copy(eye); camera.lookAt(look)
    if (povHud) {
      const showPov = Boolean(povSelf && actors.has(povSelf))
      povHud.hidden = !showPov
      if (showPov) {
        const a = actors.get(povSelf), p = a.info
        povHud.style.setProperty('--c', HEX[p.team])
        povHud.classList.toggle('dead', a.dead)
        const nameTxt = p.name, metaTxt = a.dead ? 'ELIMINATED · Press 1–0 to switch' : `${nice(p.agent)} · ${p.items?.length ? nice(p.items[0]) : p.role}`
        if (povName.textContent !== nameTxt) povName.textContent = nameTxt
        if (povMeta.textContent !== metaTxt) povMeta.textContent = metaTxt
      }
    }
    const sunFocus = S.mode === 'map' ? world.group.position : look
    sun.target.position.copy(sunFocus); sun.position.copy(sunFocus).addScaledVector(world.sun, 72 * mapScale); sun.target.updateMatrixWorld()
    effects(t); abilities.draw(t, camera); paths(t, povSelf); scout.draw(t, camera, THREE.MathUtils.clamp(camera.position.distanceTo(look) * .022, 1, 3.4)); world.time(t)
    hud.draw(t, camera, S.mode === 'map', povSelf)
    composer.render(real)
    S.jump = false
    const c = window.__replay.cpu; c.push(performance.now() - began); if (c.length > 600) c.shift()
    // Resolution gives way before smoothness does.
    age += real
    if (age < 1.5 || q.has('fixed')) return // loading hiccups say nothing about the machine
    slow = real > 1 / 54 ? slow + 1 : Math.max(0, slow - .25); pace = pace ? pace + (real - pace) * .04 : real
    easy = performance.now() - began < 8 && real < 1 / 54 ? easy + real : 0
    if (easy > 2.5 && scale < 1 && now > noRaiseUntil) { scale = Math.min(1, scale + .1); easy = 0; noRaiseUntil = now + 2500; fit() }
    if (slow > 30 && !light && document.visibilityState === 'visible') { setLight(true); slow = 0 }
    // A browser saving battery holds 30 frames a second whatever we draw: if fewer pixels bought nothing, give the sharpness back.
    if (floorAt && now > floorAt + 2500) { if (scale < .65 && pace > full * .85) { scale = 1; keepUntil = now + 60000; noRaiseUntil = 0; fit() } floorAt = 0 }
    if (slow > 30 && scale > .6 && now > keepUntil && document.visibilityState === 'visible') { if (scale === 1) full = pace; if (scale < .75) floorAt = now; scale = Math.max(.6, scale - .1); slow = 0; noRaiseUntil = now + patience; patience *= 3; fit() }
  }
  S.t = THREE.MathUtils.clamp(S.t || 0, 0, END)
  for (const a of actors.values()) a.update(S.t, 9, true)
  if (S.mode === 'pov' && !q.has('who')) { S.who = pickLiving(S.who); mark() }
  progress('Drawing the first frame', 1); await breathe()
  await renderer.compileAsync(scene, camera)
  await new Promise(done => requestAnimationFrame(n => { last = n; frame(n); done() }))
  window.__ready = true
  return { watch }
}
