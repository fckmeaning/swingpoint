// The map as a model on a table: measured floor, walls cut low, sun and sky light baked ahead of time.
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
  const [light, grain, sites] = await Promise.all([tl.loadAsync(base + '.light.png'), tex('/tex/plastered_wall_04_diff.jpg', true), fetch(base + '.sites.json').then(r => r.ok ? r.json() : []).catch(() => [])])
  light.flipY = false
  light.generateMipmaps = false
  light.minFilter = light.magFilter = THREE.LinearFilter

  const waves = Array.from({ length: WAVES }, () => new THREE.Vector4(0, 0, -99, 0)) // x, z, start, strength
  const tint = Array.from({ length: WAVES }, () => new THREE.Color())
  const u = {
    uLight: { value: light }, uSize: { value: new THREE.Vector2(...spec.size) }, uTime: { value: 0 },
    uWave: { value: waves }, uTint: { value: tint }
  }

  // Baked sun gates the direct light, baked sky gates the ambient light. Moving players still cast live shadows on top.
  const patch = (mat, floor) => {
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, u)
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec2 baked; attribute float sliced; varying float vCut; varying vec2 vBaked; varying vec3 vW; varying vec3 vWN;`)
        .replace('#include <project_vertex>', `#include <project_vertex>
        vBaked = baked; vCut = sliced; vW = (modelMatrix * vec4(transformed, 1.)).xyz; vWN = normal;`)
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D uLight; uniform vec2 uSize; uniform float uTime; uniform vec4 uWave[${WAVES}]; uniform vec3 uTint[${WAVES}];
        varying vec2 vBaked; varying float vCut; varying vec3 vW; varying vec3 vWN;
        vec2 detailUv() { vec3 n = abs(vWN); return n.y > .6 ? vW.xz : (n.x > n.z ? vec2(vW.z, vW.y) : vec2(vW.x, vW.y)); }`)
        .replace('#include <map_fragment>', `float grit = texture2D(map, detailUv() * .3).g; diffuseColor.rgb *= .82 + grit * .36;
        ${floor ? `vec3 bake = texture2D(uLight, vec2(vW.x / uSize.x + .5, .5 - vW.z / uSize.y)).rgb;
          diffuseColor.rgb *= mix(.80, 1.16, smoothstep(.02, .75, bake.b)); // paths are worn lighter where professionals really walk
          vec2 cell = abs(fract(vW.xz / 5. + .5) - .5) * 5., px = fwidth(vW.xz);
          vec2 line = 1. - smoothstep(vec2(.015), vec2(.015) + px * 1.4, cell);
          diffuseColor.rgb *= 1. - .16 * max(line.x, line.y);`
          : `vec3 bake = vec3(vBaked, 0.); float slice = step(.6, vWN.y) * step(.5, vCut); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.018, .025, .028), slice); if (slice > .5) bake.rg = vec2(.75);`}`)
        .replace('#include <aomap_fragment>', `float sky = bake.g * bake.g;
          reflectedLight.directDiffuse *= bake.r;
          vec3 up = normalize((vec4(normal, 0.) * viewMatrix).xyz); // sky above, warm ground bounce below
          reflectedLight.indirectDiffuse = diffuseColor.rgb * mix(vec3(.92, .80, .70), vec3(1.22, 1.46, 1.86), up.y * .5 + .5) * sky * 1.25;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          ${floor ? `float ed = 1. - smoothstep(.0, .05, abs(fract(vW.x / 5. + .5) - .5) * 5.) ; ed = max(ed, 1. - smoothstep(.0, .05, abs(fract(vW.z / 5. + .5) - .5) * 5.));` : 'float ed = 0.;'}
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
  // Matte card needs no reflections, and reflections were the dearest part of every map pixel.
  const std = color => new THREE.MeshLambertMaterial({ color, map: grain })

  const wall = new THREE.BufferGeometry()
  wall.setAttribute('position', new THREE.BufferAttribute(arr('wallPos'), 3))
  wall.setAttribute('normal', new THREE.BufferAttribute(arr('wallNor'), 3))
  wall.setAttribute('baked', new THREE.BufferAttribute(arr('wallLight'), 2))
  wall.setAttribute('sliced', new THREE.BufferAttribute(arr('wallCut'), 1))
  wall.setIndex(new THREE.BufferAttribute(arr('wallIdx'), 1))
  const floor = new THREE.BufferGeometry()
  const fp = arr('floorPos')
  floor.setAttribute('position', new THREE.BufferAttribute(fp, 3))
  floor.setAttribute('normal', new THREE.BufferAttribute(arr('floorNor'), 3))
  floor.setAttribute('baked', new THREE.BufferAttribute(new Float32Array(fp.length / 3 * 2), 2))
  floor.setAttribute('sliced', new THREE.BufferAttribute(new Float32Array(fp.length / 3), 1))
  floor.setIndex(new THREE.BufferAttribute(arr('floorIdx'), 1))

  const group = new THREE.Group()
  const walls = new THREE.Mesh(wall, patch(std(new THREE.Color(.40, .355, .285)), false))
  const ground = new THREE.Mesh(floor, patch(std(new THREE.Color(.10, .118, .122)), true))
  // Geometry names the maps through uv; our shader derives its own, so a zero uv is enough.
  for (const g of [wall, floor]) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
  ground.receiveShadow = walls.receiveShadow = true
  group.add(walls, ground)
  const edge = new THREE.BufferGeometry()
  edge.setAttribute('position', new THREE.BufferAttribute(arr('rimPos'), 3)); edge.setIndex(new THREE.BufferAttribute(arr('rimIdx'), 1))
  group.add(new THREE.Mesh(edge, new THREE.MeshBasicMaterial({ color: 0xcfc5b0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -12 })))
  const table = new THREE.Mesh(new THREE.CircleGeometry(400, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x202c2e })); table.position.y = spec.table - .02; group.add(table)

  // Height of whatever stands at a spot, and whether it hides one point from another: cheap enough to ask hundreds of times a frame.
  const H = spec.tops, topAt = (x, z) => { const i = Math.floor(H.rows / 2 - z / H.cell), j = Math.floor(x / H.cell + H.cols / 2); return i < 0 || j < 0 || i >= H.rows || j >= H.cols ? -99 : H.low + tops[i * H.cols + j] * H.step }
  const hidden = (a, b) => { const d = a.distanceTo(b), n = Math.ceil(d / .2)
    for (let k = 1; k < n; k++) { const f = k / n; if (a.y + (b.y - a.y) * f < topAt(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f)) return true } return false }

  // Plant areas, numbered left to right as on the review page and printed flat on the floor.
  sites.forEach(([x, z], i) => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')
    g.fillStyle = 'rgba(18,25,28,0.30)'; g.beginPath(); g.arc(128, 128, 118, 0, Math.PI * 2); g.fill()
    g.strokeStyle = g.fillStyle = '#f4efe2'; g.lineWidth = 9; g.setLineDash([34, 17]); g.beginPath(); g.arc(128, 128, 118, 0, Math.PI * 2); g.stroke()
    g.font = '800 150px "Overpass Variable", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(i + 1, 128, 182)
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
    const hits = new THREE.Raycaster(new THREE.Vector3(x, 60, z), new THREE.Vector3(0, -1, 0)).intersectObject(ground)
    const m = new THREE.Mesh(new THREE.PlaneGeometry(8, 8, 1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: .72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40 }))
    m.position.set(x, (hits[0]?.point.y ?? 0) + .06, z); group.add(m)
  })

  let next = 0
  const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const rimPos = arr('rimPos'), outline = [], stride = Math.max(3, Math.floor(rimPos.length / 180) * 3)
  for (let i = 0; i < rimPos.length; i += stride) outline.push(new THREE.Vector3(rimPos[i], rimPos[i + 1], rimPos[i + 2]))
  return {
    outline, group, spec, topAt, hidden, sun: new THREE.Vector3(...spec.sun), walls, ground,
    time: t => { u.uTime.value = t },
    wave(x, z, start, strength, color) { if (reducedMotion()) return; waves[next].set(x, z, start, strength); tint[next].copy(color); next = (next + 1) % WAVES },
    calm() { for (const w of waves) w.z = -99 }
  }
}
