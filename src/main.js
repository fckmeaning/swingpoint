import '@fontsource/barlow-condensed/600.css'
import '@fontsource/barlow-condensed/700.css'
import '@fontsource/barlow/500.css'
import '@fontsource/barlow/600.css'
import './style.css'
import * as THREE from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { EffectComposer, RenderPass, EffectPass, BloomEffect, SMAAEffect, FXAAEffect, VignetteEffect, HueSaturationEffect, BrightnessContrastEffect, ToneMappingEffect, ToneMappingMode } from 'postprocessing'
import { loadWorld } from './world.js'
import { turn } from './actors.js'
import { loadBodies, Actor, at, cast } from './actors.js'
import { makeAbilities } from './abilities.js'
import { portraits } from './portraits.js'
import { makeHud } from './hud.js'

const $ = s => document.querySelector(s)
const q = new URLSearchParams(location.search), asked = /^\w+$/.test(q.get('round') ?? '') ? `/data/rounds/${q.get('round')}.json` : '/data/round.json'
const R = await fetch(asked).then(r => r.json()).catch(() => { $('#load').replaceChildren(Object.assign(document.createElement('b'), { textContent: 'This round is not available in 3D' }), Object.assign(document.createElement('a'), { href: '/coach.html', textContent: 'Back to review' })); throw new Error('round not found') })
$('#back').href = /^[\w-]+$/.test(q.get('match') ?? '') ? `/match.html?id=${q.get('match')}` : '/coach.html#' + (q.get('back') ?? '')
const canvas = $('#view')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false })
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
renderer.toneMapping = THREE.NoToneMapping
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x10181d)
scene.fog = new THREE.Fog(0x10181d, 70, 210)
const camera = new THREE.PerspectiveCamera(38, 1, .3, 400)

const heroes = cast(R.players)
const [world, bodies, sky] = await Promise.all([loadWorld(R.map, renderer), loadBodies(Object.values(heroes)), new HDRLoader().loadAsync('/tex/sky.hdr')])
sky.mapping = THREE.EquirectangularReflectionMapping
scene.environment = new THREE.PMREMGenerator(renderer).fromEquirectangular(sky).texture
scene.environmentIntensity = 1.5
sky.dispose()
scene.add(world.group)
const sun = new THREE.DirectionalLight(0xffd9a3, 7.5)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 120 })
sun.shadow.bias = -.0006; sun.shadow.normalBias = .03
scene.add(sun, sun.target)

// The home team of this build is always teal, whichever side it plays.
const us = R.teams['79'] ? '79' : R.teams['3429'] ? '3429' : R.att
const them = us === R.att ? R.def : R.att
const HEX = { [us]: '#2fd3e6', [them]: '#ff6a3d' }
const tone = { [us]: new THREE.Color(0x12a3b8), [them]: new THREE.Color(0xe2451a) }
const usAtt = us === R.att
const actors = new Map(Object.entries(R.players).sort((a, b) => a[1].team.localeCompare(b[1].team)).map(([id, p]) =>
  [id, new Actor(bodies[heroes[id]], id, p, tone[p.team], R.tracks[id], R.events)]))
for (const a of actors.values()) scene.add(a.root)

// ---- effects: pooled, and placed from replay time alone
const additive = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }
const beam = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, .5)
const pool = (n, make) => Array.from({ length: n }, () => { const o = make(); o.visible = false; o.frustumCulled = false; scene.add(o); return o })
const tracers = pool(16, () => new THREE.Mesh(beam, new THREE.MeshBasicMaterial({ ...additive })))
const pillars = pool(10, () => new THREE.Mesh(new THREE.CylinderGeometry(.3, .45, 1, 24, 1, true).translate(0, .5, 0), new THREE.ShaderMaterial({
  ...additive, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color() }, k: { value: 0 } },
  vertexShader: 'varying float h; void main(){ h = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: 'varying float h; uniform vec3 c; uniform float k; void main(){ gl_FragColor = vec4(c * pow(1. - h, 2.5) * k * .8, 1.); }'
})))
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
const feet = [...actors.values()].map(a => { const m = new THREE.Mesh(new THREE.RingGeometry(.4, .47, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ ...additive, color: a.color.clone().multiplyScalar(1.6) })); scene.add(m); return m })
const TRAIL = 36
const trails = [...actors.values()].map(a => {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3))
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3))
  const idx = []; for (let i = 0; i < TRAIL - 1; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2)
  g.setIndex(idx)
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ ...additive, vertexColors: true, side: THREE.DoubleSide })); m.frustumCulled = false; scene.add(m); return m
})
const spike = new THREE.Group()
{
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: .4, metalness: .6 }), hot = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffc23a, emissiveIntensity: 6 })
  const core = new THREE.Mesh(new THREE.CylinderGeometry(.13, .19, .62, 8).translate(0, .31, 0), dark), eye = new THREE.Mesh(new THREE.CylinderGeometry(.145, .145, .09, 8).translate(0, .46, 0), hot)
  for (let i = 0; i < 3; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(.07, .34, .2).translate(0, .17, .2), dark); f.rotation.y = i * Math.PI * 2 / 3; spike.add(f) }
  spike.add(core, eye); spike.traverse(o => { o.castShadow = true }); spike.visible = false; scene.add(spike)
}

const kills = R.events.filter(e => e.kind === 'kill'), plant = R.events.find(e => e.kind === 'plant'), defuse = R.events.find(e => e.kind === 'defuse')
const beats = R.events.filter(e => ['kill', 'plant', 'defuse', 'explode'].includes(e.kind) && (e.apos || e.bpos))
const acts = R.events.filter(e => beats.includes(e) || e.kind === 'ability' && e.cast)
const shots = R.events.filter(e => (e.kind === 'damage' || e.kind === 'kill') && e.apos && e.bpos)
const V = (a, y = 0) => new THREE.Vector3(a[0], a[1] + y, a[2])

const abilities = makeAbilities(scene, R, HEX)
const hud = makeHud({ R, casts: abilities.casts, faces: portraits(renderer, scene.environment, actors), us, them, usAtt, HEX, actors, beats, seek: t => { S.t = t; S.jump = true }, follow: id => { S.mode = 'follow'; S.who = id; S.jump = true; mark() } })
const END = R.end + 2.5
const S = { t: 0, play: true, mode: 'director', who: kills[0]?.actor ?? [...actors.keys()][0], jump: true, orbit: 0, zoom: 1, rate: 1 }
if (q.has('t')) { S.t = +q.get('t') || 0; S.play = q.has('round') }
if (q.has('mode')) S.mode = q.get('mode')
if (q.has('who')) S.who = Object.keys(R.players).find(id => R.players[id].name === q.get('who')) ?? S.who
const mark = () => { document.querySelectorAll('#modes [data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === S.mode)); hud.profile(S.mode === 'follow' ? S.who : null) }
document.querySelectorAll('#modes [data-m]').forEach(b => b.onclick = () => { S.mode = b.dataset.m; S.jump = true; mark() })
$('#heat').onclick = e => { world.heat(world.heatOn ? 0 : 1); e.target.classList.toggle('on', !!world.heatOn) }
const toggle = () => { if (S.t >= END) { S.t = 0; S.jump = true } S.play = !S.play; $('#play').textContent = S.play ? 'Pause' : 'Play' }
$('#play').onclick = toggle
addEventListener('keydown', e => {
  if (e.target.tagName === 'BUTTON' && e.code === 'Space') return
  if (e.code === 'Space') { e.preventDefault(); toggle() }
  if (e.code === 'ArrowRight') { S.t = Math.min(END, S.t + 5); S.jump = true }
  if (e.code === 'ArrowLeft') { S.t = Math.max(0, S.t - 5); S.jump = true }
})
let drag = null
canvas.onpointerdown = e => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId) }
canvas.onpointermove = e => { if (!drag) return; S.orbit -= (e.clientX - drag[0]) * .005; drag = [e.clientX, e.clientY] }
canvas.onpointerup = canvas.onpointercancel = () => { drag = null }
canvas.onwheel = e => { S.zoom = THREE.MathUtils.clamp(S.zoom * Math.exp(e.deltaY * .001), .45, 2) }
mark(); $('#play').textContent = S.play ? 'Pause' : 'Play'

// ---- camera: every mode gives a target and an offset; one spring moves between them
const look = new THREE.Vector3(), eye = new THREE.Vector3(), goalLook = new THREE.Vector3(), goalEye = new THREE.Vector3(), off = new THREE.Vector3()
const mapSpan = Math.max(world.spec.high[0] - world.spec.low[0], world.spec.high[2] - world.spec.low[2])
const mid = new THREE.Vector3((world.spec.high[0] + world.spec.low[0]) / 2, 0, (world.spec.high[2] + world.spec.low[2]) / 2)
function centre(out) {
  let n = 0; out.set(0, 0, 0)
  for (const a of actors.values()) if (!a.dead) { out.add(a.pos); n++ }
  return n ? out.divideScalar(n) : out.copy(mid)
}
// One clear angle per key moment, found once: both people visible, walls out of the way.
const ray = new THREE.Raycaster(); world.group.updateMatrixWorld(true)
for (const e of beats) {
  const A = V(e.apos || e.bpos), B = V(e.bpos || e.apos), d = A.distanceTo(B), m = A.clone().lerp(B, .5); m.y += 1
  const yaw = d > .5 ? Math.atan2(A.x - B.x, A.z - B.z) : .6, dist = Math.max(8.5, d * 1.15 + 5)
  let best = null
  for (const pitch of [.6, .8, 1.02]) for (const turnBy of [.62, -.62, 1.15, -1.15, .2, 1.9, -1.9, 2.6, -2.6]) {
    const y = yaw + turnBy, from = new THREE.Vector3(Math.sin(y) * Math.cos(pitch), Math.sin(pitch), Math.cos(y) * Math.cos(pitch)).multiplyScalar(dist).add(m)
    let seen = 0
    for (const p of [A, B]) for (const h of [.35, 1.5]) { const to = p.clone(); to.y += h; const L = to.distanceTo(from); ray.set(from, to.sub(from).normalize()); ray.far = L - .15; if (!ray.intersectObject(world.walls).length) seen++ }
    const score = seen - Math.abs(turnBy) * .15 - pitch * .3
    if (!best || score > best.score) best = { score, seen, yaw: y, pitch, dist }
  }
  e.cam = best
}
// Follow view: stay behind the player, but swing round or climb as soon as a wall would come between.
const F = { turn: 0, pitch: .62, yaw: 0, next: 0, who: null }, from = new THREE.Vector3(), chest = new THREE.Vector3()
function behind(a, now) {
  if (F.who !== a.id || S.jump) { F.yaw = a.yaw + Math.PI; F.turn = 0; F.next = 0; F.who = a.id }
  F.yaw += turn(a.yaw + Math.PI - F.yaw) * .02
  if (now < F.next) return
  F.next = now + 180
  let best = null
  for (const pitch of [.5, .72, .95, 1.2]) for (const t of [0, .45, -.45, .9, -.9, 1.5, -1.5, 2.3, -2.3, Math.PI]) {
    const y = F.yaw + t + S.orbit; from.set(Math.sin(y) * Math.cos(pitch), Math.sin(pitch), Math.cos(y) * Math.cos(pitch)).multiplyScalar(8.5 * S.zoom).add(a.pos); from.y += 1.2
    let seen = 0
    for (const h of [.35, 1, 1.75]) { chest.copy(a.pos); chest.y += h; if (!world.hidden(from, chest)) seen++ }
    const score = seen * 1.2 - Math.abs(t) * .35 - pitch * .6 + (Math.abs(t - F.turn) < .01 && Math.abs(pitch - F.pitch) < .01 ? .5 : 0)
    if (!best || score > best.score) best = { score, t, pitch }
  }
  F.turn = best.t; F.pitch = best.pitch
}
const onSpot = (e, at) => [e.actor, e.target].some(id => { const a = actors.get(id); return a && !a.dead && a.pos.distanceTo(at) < 7 })
function shot(t) {
  const b = beats.find(e => e.t > t - 1.3)
  const set = (yaw, pitch, dist) => { yaw += S.orbit; off.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist * S.zoom) }
  let speed = 2.2
  if (S.mode === 'map') { goalLook.copy(mid); goalLook.x += innerWidth > 900 ? 7 : 0; set(.35, 1.02, mapSpan * 1.42) }
  else if (S.mode === 'follow') {
    const a = actors.get(S.who); goalLook.copy(a.pos); goalLook.y += 1.2; behind(a, performance.now()); set(F.yaw + F.turn, F.pitch, 8.5); speed = 4
  } else if (b && b.t - t < 3.2 && (b.t - t < .25 || onSpot(b, V(b.bpos || b.apos)) || onSpot(b, V(b.apos || b.bpos)))) { // not before somebody is there
    const A = V(b.apos || b.bpos), B = V(b.bpos || b.apos)
    goalLook.lerpVectors(A, B, .5); goalLook.y += 1
    set(b.cam.yaw, b.cam.pitch, b.cam.dist); speed = 3.4
  } else { // between duels: frame the people around whatever happens next, abilities included
    const n = acts.find(e => e.t > t - 1.6), p = n && V(n.bpos || n.apos || n.cast)
    if (p) { let k = 1, r = 5; goalLook.copy(p); const near = a => !a.dead && (a.pos.distanceTo(p) < 15 || a.id === n.actor && a.pos.distanceTo(p) < 45)
      for (const a of actors.values()) if (near(a)) { goalLook.add(a.pos); k++ }
      goalLook.divideScalar(k); for (const a of actors.values()) if (near(a)) r = Math.max(r, a.pos.distanceTo(goalLook))
      r = Math.max(r, p.distanceTo(goalLook)); goalLook.y += 1; set(.35 + t * .012, .86, 13 + r * 1.55) }
    else { centre(goalLook); set(.35 + t * .012, .88, 40) }
  }
  goalEye.copy(goalLook).add(off)
  if (S.mode === 'director' && look.distanceTo(goalLook) > 26) S.cut = true // too far to fly: cut, as a broadcast does
  return speed
}

const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType })
composer.addPass(new RenderPass(scene, camera))
const bloom = new BloomEffect({ luminanceThreshold: 1.1, luminanceSmoothing: .25, mipmapBlur: true, intensity: .55, radius: .62 })
const grade = () => [new ToneMappingEffect({ mode: ToneMappingMode.AGX }), new HueSaturationEffect({ saturation: .18 }), new BrightnessContrastEffect({ contrast: .13, brightness: .01 }), new VignetteEffect({ offset: .28, darkness: .5 })]
const rich = new EffectPass(camera, bloom, ...grade()), plain = new EffectPass(camera, ...grade())
composer.addPass(rich); composer.addPass(plain)
const fine = new EffectPass(camera, new SMAAEffect()), quick = new EffectPass(camera, new FXAAEffect())
composer.addPass(fine); composer.addPass(quick)
// Two quality levels. Integrated GPUs start on the light one; any other machine falls to it before losing resolution.
let light = false
function setLight(v) {
  light = v; rich.enabled = !v; plain.enabled = v; fine.enabled = !v; quick.enabled = v; fine.renderToScreen = !v; quick.renderToScreen = v
  const n = v ? 1024 : 2048; sun.shadow.mapSize.set(n, n); sun.shadow.map?.dispose(); sun.shadow.map = null
  renderer.shadowMap.type = v ? THREE.BasicShadowMap : THREE.PCFShadowMap
  scene.traverse(o => { for (const m of [o.material].flat()) if (m) m.needsUpdate = true })
}
{ const g = renderer.getContext(), d = g.getExtension('WEBGL_debug_renderer_info'), name = d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : ''
  setLight(q.get('quality') ? q.get('quality') === 'light' : /Intel|UHD|Iris|Mali|Adreno|PowerVR|SwiftShader/i.test(name) && !/Arc/i.test(name)) }
let scale = 1
function fit() {
  const w = innerWidth, h = innerHeight
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5) * scale)
  composer.setSize(w, h)
  camera.aspect = w / h; camera.fov = w < h ? 58 : 38; camera.updateProjectionMatrix()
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
  for (const e of kills) { const a = t - e.t; if (a < 0 || a > 2.2 || !e.bpos || n >= pillars.length) continue
    const m = pillars[n++], k = Math.exp(-a * 1.7); m.visible = true; m.position.copy(V(e.bpos)); m.scale.set(1 + a * .5, 2.5 + Math.abs(e.d) * 26, 1 + a * .5)
    m.material.uniforms.c.value.set(HEX[R.players[e.actor].team]); m.material.uniforms.k.value = k }
  for (; n < pillars.length; n++) pillars[n].visible = false
  n = 0
  if (plant && t >= plant.t && (!defuse || t < defuse.t + .2) && n < rings.length) {
    const a = (t - plant.t) % 1, m = rings[n++]; m.visible = true; m.position.copy(V(plant.apos, .07)); m.scale.setScalar(.3 + a * 3.2); m.material.color.set(0xffc23a).multiplyScalar(1.6 * (1 - a)) }
  for (; n < rings.length; n++) rings[n].visible = false
  n = 0
  const linked = kills.findLast(e => e.setup && t >= e.t - .6 && t < e.t + 1.8)
  for (const [, , , , from] of linked?.setup ?? []) { if (n >= arcs.length) break
    const m = arcs[n++], A = V(from, 1.3), B = V(linked.bpos, 1), p = m.geometry.attributes.position, mid = A.clone().lerp(B, .5); mid.y += 1.5 + A.distanceTo(B) * .22
    const sideways = tmp2.set(B.z - A.z, 0, A.x - B.x).normalize().multiplyScalar(.05)
    for (let i = 0; i < ARC; i++) { const u = i / (ARC - 1), a = (1 - u) ** 2, b = 2 * u * (1 - u), c = u * u
      const x = A.x * a + mid.x * b + B.x * c, y = A.y * a + mid.y * b + B.y * c, z = A.z * a + mid.z * b + B.z * c; p.setXYZ(2 * i, x - sideways.x, y, z - sideways.z); p.setXYZ(2 * i + 1, x + sideways.x, y, z + sideways.z) }
    p.needsUpdate = true; m.visible = true; m.material.uniforms.c.value.set(HEX[R.players[linked.actor].team]); m.material.uniforms.head.value = THREE.MathUtils.smoothstep(t, linked.t - .6, linked.t)
    m.material.uniforms.k.value = 1 - THREE.MathUtils.smoothstep(t, linked.t + 1, linked.t + 1.8) }
  for (; n < arcs.length; n++) arcs[n].visible = false
  spike.visible = !!plant && t >= plant.t
  if (spike.visible) spike.position.copy(V(plant.apos))
  const w = at(beats.map(b => [b.t]), t)
  if (S.jump) { world.calm(); lastWave = w }
  else if (w > lastWave) { const e = beats[w], p = e.bpos || e.apos, up = e.d > 0 ? R.att : R.def
    world.wave(p[0], p[2], e.t, Math.min(1.6, .25 + Math.abs(e.d) * 3.4), new THREE.Color(HEX[up])); lastWave = w }
}
function paths(t) {
  const trailWidth = THREE.MathUtils.clamp(camera.position.distanceTo(look) * .0016, .016, .09)
  let i = 0
  for (const a of actors.values()) {
    const m = trails[i], g = m.geometry, p = g.attributes.position.array, c = g.attributes.color.array, until = a.dead ? t - a.since : t
    m.visible = t - until < 2
    if (m.visible) {
      for (let k = 0; k < TRAIL; k++) {
        const s = until - k * .16, T = a.track, j = Math.max(0, at(T, s)), A = T[j], B = T[Math.min(j + 1, T.length - 1)], f = B[0] > A[0] ? THREE.MathUtils.clamp((s - A[0]) / (B[0] - A[0]), 0, 1) : 0
        const x = A[1] + (B[1] - A[1]) * f, y = A[2] + (B[2] - A[2]) * f + .05, z = A[3] + (B[3] - A[3]) * f, dx = B[1] - A[1], dz = B[3] - A[3], L = Math.hypot(dx, dz) || 1, w = trailWidth
        p.set([x - dz / L * w, y, z + dx / L * w, x + dz / L * w, y, z - dx / L * w], k * 6)
        const sure = Math.max(A[4], B[4], B[0] - A[0]) > 1.5 ? .22 : 1, v = (1 - k / TRAIL) ** 1.6 * .9 * sure
        for (const o of [0, 3]) c.set([a.color.r * v, a.color.g * v, a.color.b * v], k * 6 + o)
      }
      g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true
    }
    const r = feet[i++]; r.visible = !a.dead; r.position.copy(a.pos); r.position.y += .04
  }
}

// ---- loop
const view = new THREE.Frustum(), mview = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 4)
const stats = { frames: [], hold: 0 }
window.__replay = { camera, S, actors, THREE, beats, composer, world, sun, hud, cpu: [], stats, renderer, R, seek: t => { S.t = t; S.jump = true }, get scale() { return scale } }
let last = performance.now(), slow = 0, easy = 0, age = 0, noRaiseUntil = 0, patience = 15000
function frame(now) {
  requestAnimationFrame(frame)
  const began = performance.now()
  const real = Math.min(.1, (now - last) / 1000); stats.frames.push(now - last); if (stats.frames.length > 60000) stats.frames.shift(); last = now
  // Slow down around the moments that moved the round.
  const b = beats.find(e => Math.abs(e.t - S.t - .05) < .5 && Math.abs(e.d) > .1)
  const want = S.mode === 'director' && b ? .32 : 1
  S.rate += (want - S.rate) * Math.min(1, real * 9)
  const dt = S.play ? real * S.rate : 0
  S.t = Math.min(END, S.t + dt)
  if (S.t >= END && S.play) { S.play = false; $('#play').textContent = 'Replay' }
  const t = S.t
  for (const a of actors.values()) a.update(t, S.jump ? 9 : dt, a.pos.distanceToSquared(camera.position) < 900)
  view.setFromProjectionMatrix(mview.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
  for (const a of actors.values()) { ball.center.copy(a.pos); ball.center.y += 1; a.root.visible = S.jump || view.intersectsSphere(ball) } // margin covers the shadow
  const haze = S.mode === 'map' ? 4 : 1; scene.fog.near = 70 * haze; scene.fog.far = 210 * haze
  const sp = shot(t), k = S.jump || S.cut ? 1 : 1 - Math.exp(-real * sp)
  S.cut = false; look.lerp(goalLook, k); eye.lerp(goalEye, k)
  camera.position.copy(eye); camera.lookAt(look)
  sun.target.position.copy(look); sun.position.copy(look).addScaledVector(world.sun, 60); sun.target.updateMatrixWorld()
  effects(t); abilities.draw(t, camera); paths(t); world.time(t)
  hud.draw(t, camera)
  composer.render(real)
  S.jump = false
  const c = window.__replay.cpu; c.push(performance.now() - began); if (c.length > 600) c.shift()
  // Resolution gives way before smoothness does.
  age += real
  if (age < 1.5 || q.has('fixed')) return // loading hiccups say nothing about the machine
  slow = real > 1 / 54 ? slow + 1 : Math.max(0, slow - .25)
  easy = performance.now() - began < 8 && real < 1 / 54 ? easy + real : 0
  if (easy > 2.5 && scale < 1 && now > noRaiseUntil) { scale = Math.min(1, scale + .1); easy = 0; noRaiseUntil = now + 2500; fit() }
  if (slow > 30 && !light && document.visibilityState === 'visible') { setLight(true); slow = 0 }
  if (slow > 30 && scale > .6 && document.visibilityState === 'visible') { scale = Math.max(.6, scale - .1); slow = 0; noRaiseUntil = now + patience; patience *= 3; fit() }
}
for (const a of actors.values()) a.update(S.t, 9, true)
await renderer.compileAsync(scene, camera)
requestAnimationFrame(n => { last = n; frame(n); $('#load').classList.add('off'); window.__ready = true })
