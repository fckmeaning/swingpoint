// The map: measured floor, inferred walls, sun and sky light baked ahead of time.
import * as THREE from 'three'

const WAVES = 6

export async function loadWorld(name, renderer) {
  const base = '/data/' + name
  const [spec, bin, tops] = await Promise.all([fetch(base + '.mesh.json').then(r => r.json()), fetch(base + '.mesh.bin').then(r => r.arrayBuffer()), fetch(base + '.tops.bin').then(r => r.arrayBuffer()).then(b => new Uint8Array(b))])
  const arr = k => { const b = spec.buffers[k]; return new (b.type === 'u' ? Uint32Array : Float32Array)(bin, b.off, b.n) }
  const tl = new THREE.TextureLoader()
  const tex = async (url, srgb) => {
    const t = await tl.loadAsync(url)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  const set = id => Promise.all([tex(`/tex/${id}_diff.jpg`, true), tex(`/tex/${id}_nor.jpg`)])
  const [light, fl, wl] = await Promise.all([tl.loadAsync(base + '.light.png'), set('concrete_floor_worn_001'), set('plastered_wall_04')])
  light.flipY = false
  light.generateMipmaps = false
  light.minFilter = light.magFilter = THREE.LinearFilter

  const waves = Array.from({ length: WAVES }, () => new THREE.Vector4(0, 0, -99, 0)) // x, z, start, strength
  const tint = Array.from({ length: WAVES }, () => new THREE.Color())
  const u = {
    uLight: { value: light }, uSize: { value: new THREE.Vector2(...spec.size) }, uTime: { value: 0 }, uHeat: { value: 0 },
    uWave: { value: waves }, uTint: { value: tint }
  }

  // Baked sun gates the direct light, baked sky gates the ambient light. Moving players still cast live shadows on top.
  const patch = (mat, floor) => {
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, u)
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec2 baked; varying vec2 vBaked; varying vec3 vW; varying vec3 vWN;`)
        .replace('#include <project_vertex>', `#include <project_vertex>
        vBaked = baked; vW = (modelMatrix * vec4(transformed, 1.)).xyz; vWN = normal;`)
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D uLight; uniform vec2 uSize; uniform float uTime, uHeat; uniform vec4 uWave[${WAVES}]; uniform vec3 uTint[${WAVES}];
        varying vec2 vBaked; varying vec3 vW; varying vec3 vWN;
        vec2 detailUv() { vec3 n = abs(vWN); return n.y > .6 ? vW.xz : (n.x > n.z ? vec2(vW.z, vW.y) : vec2(vW.x, vW.y)); }`)
        .replace('#include <map_fragment>', `vec2 duv = detailUv() * ${floor ? '.28' : '.36'};
        vec3 near = texture2D(map, duv).rgb, far = texture2D(map, duv * .23 + .37).rgb;
        diffuseColor.rgb *= near * mix(vec3(1.), far * 1.7, .6);
        ${floor ? `vec3 bake = texture2D(uLight, vec2(vW.x / uSize.x + .5, .5 - vW.z / uSize.y)).rgb;`
          : `vec3 bake = vec3(vBaked, 0.); diffuseColor.rgb *= vWN.y > .6 ? .5 : 1.25;`}`)
        .replace('#include <normal_fragment_maps>', `{ vec3 mn = texture2D(normalMap, duv).xyz * 2. - 1.; vec3 an = abs(vWN);
          vec3 T = an.y > .6 ? vec3(1.,0.,0.) : (an.x > an.z ? vec3(0.,0.,1.) : vec3(1.,0.,0.)); vec3 B = an.y > .6 ? vec3(0.,0.,1.) : vec3(0.,1.,0.);
          vec3 wn = normalize(vWN * mn.z + (T * mn.x + B * mn.y) * .8); normal = normalize((viewMatrix * vec4(wn, 0.)).xyz); }`)
        .replace('#include <aomap_fragment>', `float sky = bake.g * bake.g;
          reflectedLight.directDiffuse *= bake.r;
          vec3 up = normalize((vec4(normal, 0.) * viewMatrix).xyz); // sky above, warm ground bounce below
          reflectedLight.indirectDiffuse = diffuseColor.rgb * mix(vec3(.92, .80, .70), vec3(1.22, 1.46, 1.86), up.y * .5 + .5) * sky * 1.25;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          ${floor ? `float ht = smoothstep(.05, .9, bake.b); totalEmissiveRadiance += uHeat * mix(vec3(.02,.05,.12), vec3(1.,.5,.08), ht) * ht * 1.1;
          float ed = 1. - smoothstep(.0, .05, abs(fract(vW.x / 5. + .5) - .5) * 5.) ; ed = max(ed, 1. - smoothstep(.0, .05, abs(fract(vW.z / 5. + .5) - .5) * 5.));` : 'float ed = 0.;'}
          for (int i = 0; i < ${WAVES}; i++) {
            float age = uTime - uWave[i].z; if (age < 0. || age > 2.4) continue;
            float r = age * 13., d = distance(vW.xz, uWave[i].xy);
            float ring = exp(-pow((d - r) * 1.1, 2.)) + .35 * smoothstep(r, r * .3, d) * exp(-age * 2.5);
            totalEmissiveRadiance += uTint[i] * uWave[i].w * ring * exp(-age * 1.5) * (1. + ed * 2.);
          }`)
    }
    mat.customProgramCacheKey = () => 'world' + floor
    return mat
  }
  // Matte stone needs no reflections, and reflections were the dearest part of every map pixel.
  const std = (t, color) => new THREE.MeshLambertMaterial({ color, map: t[0], normalMap: t[1] })

  const wall = new THREE.BufferGeometry()
  wall.setAttribute('position', new THREE.BufferAttribute(arr('wallPos'), 3))
  wall.setAttribute('normal', new THREE.BufferAttribute(arr('wallNor'), 3))
  wall.setAttribute('baked', new THREE.BufferAttribute(arr('wallLight'), 2))
  wall.setIndex(new THREE.BufferAttribute(arr('wallIdx'), 1))
  const floor = new THREE.BufferGeometry()
  const fp = arr('floorPos')
  floor.setAttribute('position', new THREE.BufferAttribute(fp, 3))
  floor.setAttribute('normal', new THREE.BufferAttribute(arr('floorNor'), 3))
  floor.setAttribute('baked', new THREE.BufferAttribute(new Float32Array(fp.length / 3 * 2), 2))
  floor.setIndex(new THREE.BufferAttribute(arr('floorIdx'), 1))

  const group = new THREE.Group()
  const walls = new THREE.Mesh(wall, patch(std(wl, new THREE.Color(1.08, .98, .84)), false))
  const ground = new THREE.Mesh(floor, patch(std(fl, new THREE.Color(1.5, 1.5, 1.58)), true))
  // Geometry names the maps through uv; our shader derives its own, so a zero uv is enough.
  for (const g of [wall, floor]) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
  ground.receiveShadow = walls.receiveShadow = true
  group.add(walls, ground)

  // Height of whatever stands at a spot, and whether it hides one point from another: cheap enough to ask hundreds of times a frame.
  const H = spec.tops, topAt = (x, z) => { const i = Math.floor(H.rows / 2 - z / H.cell), j = Math.floor(x / H.cell + H.cols / 2); return i < 0 || j < 0 || i >= H.rows || j >= H.cols ? -99 : H.low + tops[i * H.cols + j] * H.step }
  const hidden = (a, b) => { const d = a.distanceTo(b), n = Math.ceil(d / .2)
    for (let k = 1; k < n; k++) { const f = k / n; if (a.y + (b.y - a.y) * f < topAt(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f)) return true } return false }

  let next = 0
  return {
    group, spec, topAt, hidden, sun: new THREE.Vector3(...spec.sun), walls, ground,
    time: t => { u.uTime.value = t }, heat: v => { u.uHeat.value = v }, get heatOn() { return u.uHeat.value },
    wave(x, z, start, strength, color) { waves[next].set(x, z, start, strength); tint[next].copy(color); next = (next + 1) % WAVES },
    calm() { for (const w of waves) w.z = -99 }
  }
}
