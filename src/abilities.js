// Every recorded ability, drawn as a pure function of replay time.
// The data gives who, when, from where and in which direction. Where it landed is known only when it hurt someone ("hit");
// otherwise it is estimated along the view ("aim", dashed ring) or left open ("open", nothing is drawn at a target).
import * as THREE from 'three'

export const FAMILY = {
  recon: { label: 'Recon', color: 0x7ee8ff, life: 3.2 }, flash: { label: 'Flash', color: 0xfff2c4, life: 1.1 }, 'stun and pull': { label: 'Stun', color: 0xb78bff, life: 2.6 },
  smoke: { label: 'Smoke', color: 0x8f9bd8, life: 2.6 }, 'damage zone': { label: 'Damage', color: 0xff8a2a, life: 3.6 }, 'trap and turret': { label: 'Trap', color: 0x9dffb0, life: 5 },
  control: { label: 'Movement', color: 0xffffff, life: .7 }
}
const SPEED = { recon: 17, flash: 22, 'stun and pull': 18, 'damage zone': 18, 'trap and turret': 9, smoke: 20, control: 20 }
const ease = THREE.MathUtils.smoothstep, v = new THREE.Vector3(), w = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), tint = new THREE.Color()

const noise = `float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);} float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);} float fb(vec2 p){return ns(p)*.55+ns(p*2.1+3.)*.3+ns(p*4.3+9.)*.15;}`
const ground = (body, extra = {}) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  uniforms: { c: { value: new THREE.Color() }, a: { value: 0 }, k: { value: 0 }, dash: { value: 0 }, ...extra },
  vertexShader: 'varying vec2 q; void main(){ q = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec2 q; uniform vec3 c; uniform float a, k, dash; ${noise} void main(){ float r = length(q), g = atan(q.y, q.x); float o = 0.; ${body} gl_FragColor = vec4(c * o * a, 1.); }`
})

export function makeAbilities(scene, R, HEX) {
  const casts = R.events.filter(e => e.kind === 'ability' && e.cast).map(e => {
    const path = e.path?.length ? e.path.map(p => new THREE.Vector3(...p)) : null, f = FAMILY[e.family] ?? FAMILY.control
    const length = path ? path.reduce((s, p, i) => i ? s + p.distanceTo(path[i - 1]) : 0, 0) : 0
    const fly = path ? Math.min(1.9, Math.max(.18, length / (SPEED[e.family] ?? 18))) : .25
    return { e, f, path, length, fly, team: R.players[e.actor]?.team ?? R.att, end: e.t + fly + f.life, from: new THREE.Vector3(...e.cast), to: e.to ? new THREE.Vector3(...e.to) : null }
  })
  const add = o => { o.visible = false; o.frustumCulled = false; scene.add(o); return o }
  const pool = (n, make) => Array.from({ length: n }, () => add(make()))
  const disc = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2)
  const basic = o => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, ...o })

  // a sigil under the caster, a ring at the target (dashed when estimated), burning ground
  const sigils = pool(6, () => new THREE.Mesh(disc, ground(`o = smoothstep(.04,.0,abs(r-.92)) + .6*smoothstep(.03,.0,abs(r-.66)) + step(.66,r)*step(r,.92)*step(.72,fract(g*2.5465+k*.6))*.8; o *= step(r, 1.);`)))
  const marks = pool(6, () => new THREE.Mesh(disc, ground(`float cut = mix(1., step(.5, fract(g * 2.5465 + k * .3)), dash); o = smoothstep(.045,.0,abs(r-.93)) * cut + (1.-r)*.10*step(r,.93) + smoothstep(.10,.0,abs(r-fract(k*.8)))*.5*(1.-r);`)))
  const fires = pool(4, () => new THREE.Mesh(disc, ground(`float n = fb(vec2(g*1.2, r*3.-k*1.6)+q*2.); o = smoothstep(1.,.35,r+n*.5-.18)*(.35+1.8*pow(n,2.2)); `)))
  const orbs = pool(8, () => new THREE.Mesh(new THREE.IcosahedronGeometry(.13, 2), basic({ color: 0xffffff })))
  const halo = pool(8, () => new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })))
  const N = 24, trails = pool(8, () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 6), 3))
    const ix = []; for (let i = 0; i < N - 1; i++) ix.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2); g.setIndex(ix); return new THREE.Mesh(g, basic({ vertexColors: true, side: THREE.DoubleSide })) })
  // recon: a watching eye and the shells it sends out; flash: a star; stun: ring of spikes; smoke: dark rising puffs; trap: a node
  const shells = pool(4, () => new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color() }, a: { value: 0 } },
    vertexShader: 'varying vec3 n, e; varying float y; void main(){ vec4 m = modelViewMatrix * vec4(position,1.); n = normalize(normalMatrix * normal); e = normalize(-m.xyz); y = position.y; gl_Position = projectionMatrix * m; }',
    fragmentShader: 'varying vec3 n, e; varying float y; uniform vec3 c; uniform float a; void main(){ float f = pow(1. - abs(dot(n, e)), 3.); gl_FragColor = vec4(c * a * (f + .10 * step(.93, fract(y * 14.))), 1.); }' })))
  const spikes = pool(3, () => { const g = new THREE.InstancedMesh(new THREE.ConeGeometry(.10, 1, 5).translate(0, .5, 0), new THREE.MeshStandardMaterial({ color: 0x17131f, emissive: 0xffffff, emissiveIntensity: 1.4, roughness: .4, transparent: true }), 14); return g })
  const puffs = pool(24, () => new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), new THREE.MeshStandardMaterial({ color: 0x20223a, roughness: 1, transparent: true, depthWrite: false })))
  const nodes = pool(5, () => { const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x1b2024, metalness: .5, roughness: .4 }), l = new THREE.MeshBasicMaterial({ fog: false })
    g.add(new THREE.Mesh(new THREE.OctahedronGeometry(.17), l)); for (let i = 0; i < 4; i++) { const p = new THREE.Mesh(new THREE.ConeGeometry(.06, .38, 4).translate(0, .30, 0), m); p.rotation.set(0, 0, 1.15); const a = new THREE.Group(); a.rotation.y = i * Math.PI / 2; a.add(p); g.add(a) } g.userData.l = l; return g })
  const waves = pool(2, () => new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), basic({ side: THREE.DoubleSide, opacity: .5 })))

  const along = (c, u, out) => { // position after the fraction u of the flight
    if (!c.path?.length) return out.copy(c.from)
    if (c.path.length === 1) return out.copy(c.path[0])
    const x = THREE.MathUtils.clamp(u, 0, 1) * (c.path.length - 1), i = Math.min(c.path.length - 2, Math.floor(x))
    return i < 0 ? out.copy(c.path[0]) : out.lerpVectors(c.path[i], c.path[i + 1], x - i)
  }

  return {
    casts,
    draw(t, camera) {
      const n = { sigils: 0, marks: 0, fires: 0, orbs: 0, trails: 0, shells: 0, spikes: 0, puffs: 0, nodes: 0, waves: 0 }
      const take = (k, list) => n[k] < list.length ? (list[n[k]].visible = true, list[n[k]++]) : null
      for (const c of casts) {
        const a = t - c.e.t
        if (a < 0 || t > c.end) continue
        const fam = c.e.family, b = a - c.fly, team = HEX[c.team], left = 1 - ease(t, c.end - .7, c.end)
        if (a < 1.1) { const m = take('sigils', sigils); if (m) { m.position.copy(c.from); m.position.y += .07; m.scale.setScalar(.5 + .75 * ease(a, 0, .25)); m.material.uniforms.c.value.set(team); m.material.uniforms.a.value = 2.2 * (1 - ease(a, .5, 1.1)); m.material.uniforms.k.value = a * 4 } }
        if (c.path && b < .25) { // in flight
          const wave = c.e.ability === 'paranoia' || fam === 'stun and pull' && c.length > 23
          along(c, a / c.fly, v)
          if (b < 0) {
            const o = take('orbs', orbs), s = halo[n.orbs - 1]
            if (o) { o.position.copy(v); o.scale.setScalar(wave ? 1.8 : 1); o.material.color.set(c.f.color).multiplyScalar(2.2); s.visible = true; s.position.copy(v); s.scale.setScalar(wave ? 3.4 : 1.5); s.material.color.set(team).multiplyScalar(1.1) }
            if (wave) { const m = take('waves', waves); if (m) { along(c, a / c.fly - .04, w); m.position.copy(v); m.quaternion.setFromUnitVectors(up, w.subVectors(v, w).normalize()); m.scale.set(2.3, 1.1, 2.3); m.material.color.set(team).multiplyScalar(.5) } }
          }
          const m = take('trails', trails)
          if (m) { const p = m.geometry.attributes.position, q = m.geometry.attributes.color; tint.set(team)
            for (let i = 0; i < N; i++) { const u = a / c.fly - i / N * Math.min(.55, 5 / Math.max(5, c.length)); along(c, u, v); const z = .07 * (1 - i / N); w.subVectors(camera.position, v).normalize().cross(up).normalize().multiplyScalar(z)
              p.setXYZ(2 * i, v.x - w.x, v.y + z * .5, v.z - w.z); p.setXYZ(2 * i + 1, v.x + w.x, v.y - z * .5, v.z + w.z)
              const k = (1 - i / N) ** 1.5 * 1.5 * (1 - ease(b, 0, .25)) * +(u >= 0); for (const j of [0, 1]) q.setXYZ(2 * i + j, tint.r * k, tint.g * k, tint.b * k) }
            p.needsUpdate = q.needsUpdate = true }
        }
        if (fam === 'smoke') { // sent from the hand; the place is not in the data
          for (let i = 0; i < 4; i++) { const m = take('puffs', puffs); if (!m) break; const u = ease(a - i * .12, 0, 2.2); m.position.copy(c.from); m.position.y += .9 + u * 3.1; m.position.x += Math.sin(i * 2.1 + a * 1.6) * .35 * (1 + u); m.position.z += Math.cos(i * 2.1 + a * 1.6) * .35 * (1 + u)
            m.scale.setScalar(.10 + .42 * u); m.material.emissive.set(team).multiplyScalar(.16); m.material.opacity = .75 * ease(a - i * .12, 0, .2) * (1 - ease(a, 1.5, 2.8)) }
          continue
        }
        if (b < 0 || !c.to) continue
        const size = { recon: 1.9, flash: 1.2, 'stun and pull': 2.3, 'damage zone': 2.1, 'trap and turret': .8 }[fam] ?? 1
        const pop = ease(b, 0, .22)
        if (fam !== 'control') { const m = take('marks', marks); if (m) { m.position.copy(c.to); m.position.y += .08; m.scale.setScalar(size * pop); const u = m.material.uniforms; u.c.value.set(team); u.a.value = 1.3 * left; u.k.value = b; u.dash.value = c.e.how === 'hit' ? 0 : 1 } }
        if (fam === 'recon') {
          const m = take('orbs', orbs), s = halo[n.orbs - 1]
          if (m) { m.position.copy(c.to); m.position.y += 1.5 * pop; m.scale.setScalar(1.3); m.material.color.set(c.f.color).multiplyScalar(2.4 * left); s.visible = true; s.position.copy(m.position); s.scale.setScalar(1.7); s.material.color.set(team).multiplyScalar(left) }
          const h = take('shells', shells); if (h) { const u = b * .9 % 1; h.position.copy(c.to); h.position.y += 1.4; h.scale.setScalar(.4 + u * 5.2); h.material.uniforms.c.value.set(team); h.material.uniforms.a.value = 1.1 * (1 - u) ** 1.5 * left }
        } else if (fam === 'flash') {
          const m = take('orbs', orbs), s = halo[n.orbs - 1]
          if (m) { m.position.copy(c.to); m.position.y += 1.2; const u = Math.exp(-b * 5); m.scale.setScalar(.8 + 2 * u); m.material.color.set(0xffffff).multiplyScalar(3 * u); s.visible = true; s.position.copy(m.position); s.scale.setScalar(1 + 9 * u); s.material.color.set(c.f.color).multiplyScalar(1.6 * u) }
        } else if (fam === 'stun and pull') {
          const m = take('spikes', spikes)
          if (m) { m.position.copy(c.to); const g = ease(b, 0, .3) * left; for (let i = 0; i < 14; i++) { const q = i / 14 * Math.PI * 2, r = 1.3 + .75 * ((i * 7) % 5) / 5; D.position.set(Math.cos(q) * r, 0, Math.sin(q) * r); D.rotation.set(-Math.sin(q) * .45, 0, Math.cos(q) * .45); D.scale.set(1, Math.max(.01, g * (.5 + .7 * ((i * 3) % 4) / 4)), 1); D.updateMatrix(); m.setMatrixAt(i, D.matrix) }
            m.instanceMatrix.needsUpdate = true; m.material.emissive.set(team); m.material.emissiveIntensity = .9 * left; m.material.opacity = left }
        } else if (fam === 'damage zone') {
          const m = take('fires', fires); if (m) { m.position.copy(c.to); m.position.y += .11; m.scale.setScalar(size * pop); const u = m.material.uniforms; u.c.value.set(c.f.color); u.a.value = 2 * left; u.k.value = b }
          const s = take('orbs', orbs), g = halo[n.orbs - 1]; if (s) { const u = Math.exp(-b * 4); s.position.copy(c.to); s.position.y += .7; s.scale.setScalar(1 + 5 * (1 - u)); s.material.color.set(c.f.color).multiplyScalar(3 * u); g.visible = true; g.position.copy(s.position); g.scale.setScalar(2 + 5 * u); g.material.color.set(c.f.color).multiplyScalar(1.5 * u) }
        } else if (fam === 'trap and turret') {
          const m = take('nodes', nodes); if (m) { m.position.copy(c.to); m.position.y += .22; m.rotation.y = b * .8; m.scale.setScalar(Math.max(.01, pop * left)); m.userData.l.color.set(team).multiplyScalar(1.6 + .8 * Math.sin(b * 6)) }
        }
      }
      for (const [k, list] of [['sigils', sigils], ['marks', marks], ['fires', fires], ['trails', trails], ['shells', shells], ['spikes', spikes], ['puffs', puffs], ['nodes', nodes], ['waves', waves]]) for (let i = n[k]; i < list.length; i++) list[i].visible = false
      for (let i = n.orbs; i < orbs.length; i++) orbs[i].visible = halo[i].visible = false
    }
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
