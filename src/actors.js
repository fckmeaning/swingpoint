// Ten operators driven by recorded positions. Everything is a pure function of replay time, so scrubbing just works.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const lower = /^(root|pelvis|thigh|calf|foot|ball)/
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3()
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m1 = new THREE.Matrix4()

const LONG = /vandal|phantom|spectre|stinger|bulldog|guardian|operator|marshal|outlaw|judge|bucky|ares|odin/i

let contactGeo, contactMat
function getContactShadow() {
  if (!contactGeo) {
    contactGeo = new THREE.CircleGeometry(.48, 20).rotateX(-Math.PI / 2)
    const c = document.createElement('canvas'); c.width = c.height = 64
    const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 2, 32, 32, 31)
    r.addColorStop(0, 'rgba(8,12,14,0.48)')
    r.addColorStop(.52, 'rgba(8,12,14,0.22)')
    r.addColorStop(1, 'rgba(8,12,14,0)')
    g.fillStyle = r; g.fillRect(0, 0, 64, 64)
    const tex = new THREE.CanvasTexture(c)
    contactMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -16 })
  }
  const m = new THREE.Mesh(contactGeo, contactMat)
  m.position.y = .025; m.renderOrder = 0
  return m
}
const part = (clip, name, test) => new THREE.AnimationClip(name, clip.duration, clip.tracks.filter(t => test(t.name)))
export const at = (track, t) => { // last index with track[i][0] <= t
  let lo = 0, hi = track.length - 1
  if (hi < 0 || t < track[0][0]) return -1
  while (lo < hi) { const m = (lo + hi + 1) >> 1; track[m][0] <= t ? lo = m : hi = m - 1 }
  return lo
}

// The file holds one skinned mesh per part and material, each with its own copy of the skeleton, and every copy is
// uploaded to the GPU every frame. One mesh, one skeleton: one upload per person.
const SLOTS = ['Paint', 'Metal', 'Team', 'Glow'], slot = m => Math.max(0, SLOTS.indexOf(m.name.replace(/[._]\d+$/, '')))
function fuse(scene) {
  const skins = []
  scene.updateMatrixWorld(true)
  scene.traverse(o => { if (o.isSkinnedMesh) skins.push(o) })
  const first = skins[0], bones = first.skeleton.bones, piles = SLOTS.map(() => [])
  for (const s of skins) {
    const map = s.skeleton.bones.map(b => bones.indexOf(b))
    s.skeleton.boneInverses.forEach((m, i) => { if (map[i] < 0 || m.elements.some((v, k) => Math.abs(v - first.skeleton.boneInverses[map[i]].elements[k]) > 1e-3)) throw new Error('parts do not share a rest pose: ' + s.name) })
    const g = s.geometry.clone()
    if (g.attributes.color_1) g.setAttribute('color', g.attributes.color_1) // the exporter puts an empty white set first
    for (const k of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'color', 'skinIndex', 'skinWeight'].includes(k)) { g.deleteAttribute(k); continue }
      const a = g.attributes[k]
      if (a.isInterleavedBufferAttribute) {
        const out = new a.data.array.constructor(a.count * a.itemSize)
        for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.data.array[i * a.data.stride + a.offset + c]
        g.setAttribute(k, new THREE.BufferAttribute(out, a.itemSize, a.normalized))
      }
    }
    const si = g.attributes.skinIndex, n = si.count, ix = new Uint16Array(n * 4), w = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) { ix[i * 4 + c] = map[si.getComponent(i, c)]; w[i * 4 + c] = g.attributes.skinWeight.getComponent(i, c) }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(ix, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4))
    piles[slot(s.material)].push(g)
  }
  const used = piles.map((p, i) => [p, i]).filter(([p]) => p.length)
  const body = new THREE.SkinnedMesh(mergeGeometries(used.map(([p]) => mergeGeometries(p)), true), used.map(([, i]) => Object.assign(new THREE.MeshStandardMaterial(), { name: SLOTS[i] })))
  first.parent.add(body)
  body.bind(first.skeleton, first.bindMatrix)
  for (const s of skins) s.removeFromParent()
}

// Two heroes per role, so two players of one role in a team never look the same.
export function cast(players) {
  const seen = {}, out = {}
  for (const [id, p] of Object.entries(players)) { const k = p.team + p.role, n = seen[k] = (seen[k] ?? -1) + 1; out[id] = `${p.role.toLowerCase()}_${n % 2 ? 'female' : 'male'}` }
  // Both teams otherwise send the same five: give the second team the other build where a role appears once.
  const first = Object.values(players)[0]?.team
  if (!first) return out
  for (const [id, p] of Object.entries(players)) if (p.team !== first && seen[p.team + p.role] === 0) out[id] = `${p.role.toLowerCase()}_female`
  return out
}

export async function loadBodies(names) {
  const loader = new GLTFLoader()
  const unique = [...new Set(names)]
  const genders = [...new Set(unique.map(k => k.endsWith('_female') ? 'female' : 'male'))]
  const [banks, models] = await Promise.all([
    Promise.all(genders.map(async g => [g, (await loader.loadAsync(`/models/clips_${g}.glb`).catch(() => ({ animations: [] }))).animations])),
    Promise.all(unique.map(async k => [k, await loader.loadAsync(`/models/${k}.glb`)])),
  ])
  const bank = Object.fromEntries(banks)
  return Object.fromEntries(models.map(([k, g]) => {
    const anims = g.animations?.length ? g.animations : bank[k.endsWith('_female') ? 'female' : 'male'] ?? []
    const clip = n => anims.find(a => a.name === n)
    const isLow = n => lower.test(n), isUp = n => !lower.test(n)
    const clips = {
      aimUp: part(clip('Pistol_Aim_Neutral'), 'aimUp', isUp), idleLow: part(clip('Pistol_Idle_Loop'), 'idleLow', isLow),
      jog: part(clip('Jog_Fwd_Loop'), 'jog', isLow), walk: part(clip('Walk_Loop'), 'walk', isLow),
      shoot: part(clip('Pistol_Shoot'), 'shoot', isUp), cast: part(clip('Spell_Simple_Shoot'), 'cast', isUp), death: clip('Death01'), kneel: clip('Fixing_Kneeling')
    }
    let rifle
    g.scene.traverse(o => { if (o.name === 'Rifle') rifle = o })
    if (rifle) rifle.removeFromParent()
    fuse(g.scene)
    return [k, { scene: g.scene, clips, rifle }]
  }))
}

export class Actor {
  constructor(body, id, info, color, track, events) {
    Object.assign(this, { id, info, color, track })
    this.root = new THREE.Group()
    this.model = clone(body.scene)
    this.contact = getContactShadow()
    this.root.add(this.contact, this.model)
    const addRim = (mat, rimCol) => {
      mat.onBeforeCompile = s => {
        s.uniforms.uRim = { value: rimCol }
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec3 uRim;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uRim * pow(1. - saturate(dot(normalize(normal), normalize(vViewPosition))), 3.) * .55;')
      }
      mat.customProgramCacheKey = () => 'heroRim'
      return mat
    }
    const rimCol = color.clone().multiplyScalar(.6)
    const team = addRim(new THREE.MeshStandardMaterial({ color, roughness: .48, metalness: .1, vertexColors: true }), rimCol), shiny = addRim(new THREE.MeshStandardMaterial({ color, roughness: .42, metalness: .1 }), rimCol)
    this.glow = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: 5 })
    const paint = addRim(new THREE.MeshStandardMaterial({ roughness: .8, vertexColors: true }), rimCol), metal = addRim(new THREE.MeshStandardMaterial({ roughness: .4, metalness: .55, vertexColors: true }), rimCol), gear = new THREE.MeshStandardMaterial({ color: 0x1d2126, roughness: .5, metalness: .3 })
    const dress = o => {
      if (!o.isMesh) return
      const pick = m => ({ Paint: paint, Metal: metal, MetalDark: gear, Team: team, Glow: this.glow })[m.name.replace(/[._]\d+$/, '')] || paint
      o.material = Array.isArray(o.material) ? o.material.map(pick) : pick(o.material)
      o.castShadow = o.receiveShadow = true
      o.frustumCulled = false
    }
    this.model.traverse(dress)
    // Seen through walls: the same body drawn once more, only where the map hides it, as a flat team-coloured shape.
    let skin; this.model.traverse(o => { if (o.isSkinnedMesh) skin = o })
    const through = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(.85), fog: false, depthWrite: false, depthFunc: THREE.GreaterDepth, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -600 })
    through.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n if (mod(gl_FragCoord.x + gl_FragCoord.y, 5.) < 2.) discard;') }
    this.ghost = new THREE.SkinnedMesh(skin.geometry, skin.geometry.groups.map(() => through)); this.ghost.bind(skin.skeleton, skin.bindMatrix); this.ghost.frustumCulled = false
    skin.parent.add(this.ghost); this.ghost.position.copy(skin.position); this.ghost.quaternion.copy(skin.quaternion); this.ghost.scale.copy(skin.scale)
    this.ghost.renderOrder = 1; skin.renderOrder = 2
    this.rifle = body.rifle.clone()
    this.rifle.traverse(dress)
    this.side = !(info.items || []).some(i => LONG.test(i))
    this.operator = (info.items || []).some(i => /operator/i.test(i))
    if (this.side) { // sidearm: same grip and muzzle line, short body
      this.rifle.clear(); this.rifle.geometry &&= new THREE.BufferGeometry()
      const add = (w, h, d, y, z, m, tilt = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(0, y, z); b.rotation.x = tilt; b.castShadow = true; this.rifle.add(b) }
      add(.034, .12, .052, -.02, -.01, gear, .2); add(.036, .046, .21, .062, .07, gear); add(.038, .016, .12, .09, .06, shiny); add(.018, .018, .05, .064, .195, gear)
    } else if (this.operator) { // sniper silhouette: extended heavy barrel, muzzle brake and scope so Operator holders read at action-camera distance
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(.016, .021, .48, 8).rotateX(Math.PI / 2), gear)
      barrel.position.set(0, .078, .94); barrel.castShadow = true
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(.024, .024, .04, 8).rotateX(Math.PI / 2), shiny)
      collar.position.set(0, .078, 1.13); collar.castShadow = true
      const brake = new THREE.Mesh(new THREE.BoxGeometry(.038, .034, .09), gear)
      brake.position.set(0, .078, 1.195); brake.castShadow = true
      const mount = new THREE.Mesh(new THREE.BoxGeometry(.024, .034, .18), gear)
      mount.position.set(0, .118, .15); mount.castShadow = true
      const scope = new THREE.Mesh(new THREE.CylinderGeometry(.022, .020, .28, 8).rotateX(Math.PI / 2), gear)
      scope.position.set(0, .152, .15); scope.castShadow = true
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(.032, .023, .10, 8).rotateX(Math.PI / 2), shiny)
      bell.position.set(0, .152, .31); bell.castShadow = true
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(.024, .024, .018, 8).rotateX(Math.PI / 2), this.glow)
      lens.position.set(0, .152, .365)
      this.rifle.add(barrel, collar, brake, mount, scope, bell, lens)
    }
    this.bone = n => this.model.getObjectByName(n)
    this.mixer = new THREE.AnimationMixer(this.model)
    this.act = {}
    for (const [k, c] of Object.entries(body.clips)) {
      const a = this.act[k] = this.mixer.clipAction(c)
      a.play(); a.weight = 0; a.paused = true
    }
    // Seat the rifle once in the aiming pose; after that it simply follows the right hand.
    this.act.aimUp.weight = this.act.idleLow.weight = 1
    this.mixer.update(0)
    this.root.updateMatrixWorld(true)
    const hand = this.bone('hand_r')
    this.rifle.position.copy(hand.getWorldPosition(v1)).add(v2.set(0, 0, .07))
    this.rifle.quaternion.identity(); this.rifle.scale.setScalar(1)
    this.rifle.updateMatrix()
    m1.copy(hand.matrixWorld).invert().multiply(this.rifle.matrix).decompose(this.rifle.position, this.rifle.quaternion, this.rifle.scale)
    hand.add(this.rifle)
    this.arm = ['upperarm_l', 'lowerarm_l', 'hand_l'].map(this.bone)

    this.busy = []; let from = null
    for (const e of events) { if (e.actor !== id) continue; if (e.kind === 'defuse_start') from = e.t; if (['defuse', 'defuse_stop'].includes(e.kind) && from !== null) { this.busy.push([from, e.t]); from = null } if (e.kind === 'plant') this.busy.push([e.t - 4, e.t]) }
    this.died = []; this.looks = []; this.shots = []; this.casts = []
    for (const e of events) {
      if (['kill', 'selfkill', 'teamkill'].includes(e.kind) && e.target === id) this.died.push([e.t, 1])
      if (e.kind === 'revive' && (e.target || e.actor) === id) this.died.push([e.t, 0])
      if ((e.kind === 'damage' || e.kind === 'kill') && e.actor === id && e.apos && e.bpos) {
        this.looks.push([e.t, Math.atan2(e.bpos[0] - e.apos[0], e.bpos[2] - e.apos[2]), Math.atan2(e.bpos[1] - e.apos[1] - .15, Math.hypot(e.bpos[0] - e.apos[0], e.bpos[2] - e.apos[2]))]); this.shots.push([e.t])
      }
      if (e.kind === 'ability' && e.actor === id) { if (e.view) this.looks.push([e.t, Math.atan2(e.view[0], e.view[2]), 0]); this.casts.push([e.t, e.ability]) }
    }
    this.pos = new THREE.Vector3(); this.yaw = 0; this.gait = 0; this.dead = false; this.age = 0
    this.heads = this.headings()
  }

  // Facing at each sample: walking direction, smoothed, replaced by the true view around casts and hits.
  headings() {
    const T = this.track, out = []
    let yaw = this.looks.length ? this.looks[0][1] : 0
    for (let i = 0; i < T.length; i++) {
      let j = i; while (j < T.length - 1 && Math.hypot(T[j][1] - T[i][1], T[j][3] - T[i][3]) < .8 && T[j][0] - T[i][0] < 2) j++
      const dx = T[j][1] - T[i][1], dz = T[j][3] - T[i][3]
      if (Math.hypot(dx, dz) > .4) yaw = Math.atan2(dx, dz)
      else { const k = at(this.looks, T[i][0]); if (k >= 0 && i && Math.hypot(T[i][1] - T[i - 1][1], T[i][3] - T[i - 1][3]) < .3) yaw = this.looks[k][1] }
      out.push(yaw)
    }
    return out
  }

  sample(t) {
    const T = this.track
    if (!T?.length) return 0
    const i = Math.max(0, at(T, t)), a = T[i], b = T[Math.min(i + 1, T.length - 1)], span = b[0] - a[0]
    const f = span > 0 ? THREE.MathUtils.clamp((t - a[0]) / span, 0, 1) : 0
    this.pos.set(a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f)
    this.age = Math.max(a[4] ?? 0, b[4] ?? 0, span) * 1 // seconds of silence this position sits in
    this.speed = span > 0 ? Math.hypot(b[1] - a[1], b[3] - a[3]) / span : 0
    const h0 = this.heads[i], h1 = this.heads[Math.min(i + 1, T.length - 1)]
    let yaw = h0 + turn(h1 - h0) * f
    this.pitch = 0
    for (const [lt, ly, lp] of this.looks) {
      const w = THREE.MathUtils.smoothstep(t, lt - .35, lt - .05) * (1 - THREE.MathUtils.smoothstep(t, lt + .45, lt + .9))
      if (w > 0) { yaw += turn(ly - yaw) * w; this.pitch += (lp - this.pitch) * w }
    }
    const k = at(this.died, t)
    this.dead = k >= 0 && this.died[k][1] === 1
    this.since = k >= 0 ? t - this.died[k][0] : 0
    return yaw
  }

  update(t, dt, near) {
    const yaw = this.sample(t)
    this.yaw += turn(yaw - this.yaw) * (dt > .5 || dt === 0 ? 1 : 1 - Math.exp(-dt * 12))
    this.root.position.copy(this.pos); this.root.rotation.y = this.yaw
    const A = this.act, jumped = dt > .5 || dt < 0
    for (const k in A) A[k].weight = 0
    this.ghost.visible = !this.dead
    if (this.contact) this.contact.visible = !this.dead
    const job = !this.dead && this.busy.find(([a, b]) => t > a && t < b + .3)
    this.kneel = job ? THREE.MathUtils.smoothstep(t, job[0], job[0] + .35) * (1 - THREE.MathUtils.smoothstep(t, job[1], job[1] + .3)) * (1 - THREE.MathUtils.smoothstep(this.speed, .4, 1.2)) : 0
    if (this.dead) {
      A.death.weight = 1
      A.death.time = Math.min(this.since, A.death.getClip().duration - .02)
      this.glow.emissiveIntensity = Math.max(.15, 5 * (1 - this.since))
    } else {
      this.glow.emissiveIntensity = 5
      const go = THREE.MathUtils.smoothstep(this.speed, .25, 1.4), run = THREE.MathUtils.smoothstep(this.speed, 2.4, 4)
      this.move = jumped || this.move === undefined ? go : this.move + (go - this.move) * Math.min(1, dt * 9)
      this.run = jumped || this.run === undefined ? run : this.run + (run - this.run) * Math.min(1, dt * 7)
      this.gait += Math.max(0, Math.min(dt, .1)) * this.speed
      A.idleLow.weight = 1 - this.move; A.idleLow.time = t % A.idleLow.getClip().duration
      A.walk.weight = this.move * (1 - this.run); A.jog.weight = this.move * this.run
      A.walk.time = (this.gait / 1.5 % 1) * A.walk.getClip().duration
      A.jog.time = (this.gait / 3.1 % 1) * A.jog.getClip().duration
      const s = at(this.shots, t), c = at(this.casts, t)
      const ds = s >= 0 ? t - this.shots[s][0] : 9, dc = c >= 0 ? t - this.casts[c][0] : 9
      const ws = ds < .3 ? .3 * (1 - ds / .3) : 0, wc = dc < .55 && !ws ? Math.sin(Math.PI * dc / .55) : 0
      A.shoot.weight = ws; A.shoot.time = Math.min(ds, A.shoot.getClip().duration - .01)
      A.cast.weight = wc; A.cast.time = Math.min(dc, A.cast.getClip().duration - .01)
      A.aimUp.weight = 1 - ws - wc; A.aimUp.time = 0
      if (this.kneel) { for (const k in A) A[k].weight *= 1 - this.kneel; A.kneel.weight = this.kneel; A.kneel.time = (t - job[0]) % A.kneel.getClip().duration }
      this.casting = wc
    }
    this.mixer.update(0)
    this.rifle.visible = (!this.dead || this.since < .25) && this.kneel < .5
    if (near && !this.dead) { this.root.updateMatrixWorld(true); const w = (1 - (this.casting || 0)) * (1 - this.kneel); this.point(w); this.hold(w) }
  }

  // Running swings the hips; turn the chest back so the barrel stays on the recorded line.
  point(w) {
    const from = this.rifle.localToWorld(v1.set(0, 0, 1)).sub(this.rifle.localToWorld(v2.set(0, 0, 0))).clone()
    const c = Math.cos(this.pitch), to = new THREE.Vector3(Math.sin(this.yaw) * c, Math.sin(this.pitch), Math.cos(this.yaw) * c)
    const chest = this.chest ??= this.bone('spine_02')
    aim(chest, from, to, w)
    chest.updateMatrixWorld(true)
  }

  // Two-bone reach: the left hand goes to the fore-end of the rifle.
  hold(w) {
    const [up, low, hand] = this.arm
    const goal = this.rifle.localToWorld(this.side ? v1.set(.02, .0, .035) : v1.set(0, .03, .33))
    const a = up.getWorldPosition(v2), b = low.getWorldPosition(v3), c = hand.getWorldPosition(v4)
    const l1 = a.distanceTo(b), l2 = b.distanceTo(c), dir = goal.clone().sub(a), d = Math.min(dir.length(), (l1 + l2) * .985)
    dir.normalize()
    const bend = new THREE.Vector3(0, -1, 0).addScaledVector(dir, dir.y).normalize()
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), y = Math.sqrt(Math.max(0, l1 * l1 - x * x))
    const elbow = a.clone().addScaledVector(dir, x).addScaledVector(bend, y), end = a.clone().addScaledVector(dir, d)
    aim(up, b.clone().sub(a), elbow.clone().sub(a), w)
    up.updateMatrixWorld(true)
    const b2 = low.getWorldPosition(new THREE.Vector3())
    aim(low, hand.getWorldPosition(new THREE.Vector3()).sub(b2), end.sub(b2), w)
  }

  muzzle(out) { return this.rifle.localToWorld(out.set(0, .078, this.side ? .23 : this.operator ? 1.24 : .78)) }
}

export const turn = d => Math.atan2(Math.sin(d), Math.cos(d))
function aim(bone, from, to, w) { // rotate a bone in world space so that `from` points along `to`
  q1.setFromUnitVectors(from.normalize(), to.normalize())
  if (w < 1) q1.slerp(q2.identity(), 1 - w)
  const world = bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(q1)
  bone.quaternion.copy(bone.parent.getWorldQuaternion(q2).invert().multiply(world))
}

