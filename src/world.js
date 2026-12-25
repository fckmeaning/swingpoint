// The map as a stylized game-dev tactical diorama: per-biome procedural materials, instanced cover/pilaster/beacon architecture, and baked + studio light.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const WAVES = 6

// Ten bespoke tactical arena biomes (plus clean default fallback for real VCT maps).
// pattern: 0=travertine flagstones, 1=industrial ribbed steel/deck, 2=precision titanium/glass tiles, 3=bunker concrete, 4=gallery fluted stone
const BIOMES = {
  relay: {
    id: 'relay', label: 'Desert Comms Array', pattern: 0,
    floor: [0.105, 0.112, 0.108], wall: [0.46, 0.37, 0.27], lowWall: [0.33, 0.27, 0.20], tallWall: [0.39, 0.31, 0.23],
    cap: [0.032, 0.038, 0.044], rim: 0xdccbb0, crest: 0xf6e9d0, crestOpacity: 0.46,
    trimDark: 0x262d32, plinth: 0x11171c, trim: 0x2a343b, trimAccent: 0xff9448,
    table: ['#202a31', '#11181e', '#080d12'], bg: 0x0e1720,
    siteFill: 'rgba(255,148,72,0.16)', siteAccent: '#ff964a', siteRing: '#f6efe2',
    sunColor: 0xffdca6, sunIntensity: 7.4, sunDir: [0.42, 0.82, 0.38],
    rimLightColor: 0x76b8e8, rimLightIntensity: 1.85, hemiSky: 0x8db8d8, hemiGround: 0x2a2018, siteLightColor: 0xffb878,
    skyWarm: [0.96, 0.80, 0.64], skyCool: [1.14, 1.40, 1.82], gridStrength: 0.19, panelScale: 4.0,
  },
  quarry: {
    id: 'quarry', label: 'Basalt Excavation', pattern: 3,
    floor: [0.098, 0.092, 0.100], wall: [0.45, 0.28, 0.20], lowWall: [0.29, 0.22, 0.20], tallWall: [0.37, 0.22, 0.16],
    cap: [0.036, 0.028, 0.032], rim: 0xde9c74, crest: 0xf7c8a4, crestOpacity: 0.46,
    trimDark: 0x251e20, plinth: 0x151114, trim: 0x3b2a26, trimAccent: 0xf07846,
    table: ['#271b19', '#141115', '#090a0e'], bg: 0x101116,
    siteFill: 'rgba(240,124,68,0.18)', siteAccent: '#f27c44', siteRing: '#f8e9dd',
    sunColor: 0xffc68c, sunIntensity: 7.6, sunDir: [0.55, 0.74, -0.36],
    rimLightColor: 0x7ca2d6, rimLightIntensity: 1.9, hemiSky: 0x9aa8c8, hemiGround: 0x301e18, siteLightColor: 0xffa66e,
    skyWarm: [1.04, 0.74, 0.58], skyCool: [1.08, 1.30, 1.72], gridStrength: 0.18, panelScale: 3.5,
  },
  spire: {
    id: 'spire', label: 'Alpine Glass Observatory', pattern: 2,
    floor: [0.088, 0.112, 0.138], wall: [0.39, 0.45, 0.50], lowWall: [0.25, 0.32, 0.39], tallWall: [0.32, 0.38, 0.45],
    cap: [0.022, 0.038, 0.056], rim: 0xcce4f4, crest: 0xebf8ff, crestOpacity: 0.48,
    trimDark: 0x1b2b38, plinth: 0x0d1720, trim: 0x253d50, trimAccent: 0x52d1f7,
    table: ['#162c3c', '#0c1823', '#070e16'], bg: 0x0b141e,
    siteFill: 'rgba(82,209,247,0.16)', siteAccent: '#52d1f7', siteRing: '#ebf8ff',
    sunColor: 0xe0f2ff, sunIntensity: 7.3, sunDir: [-0.38, 0.85, 0.36],
    rimLightColor: 0xffcfa0, rimLightIntensity: 1.75, hemiSky: 0xa6d6f4, hemiGround: 0x1c2834, siteLightColor: 0x8ce2ff,
    skyWarm: [0.78, 0.88, 0.98], skyCool: [1.24, 1.54, 1.96], gridStrength: 0.21, panelScale: 4.5,
  },
  vault: {
    id: 'vault', label: 'Subterranean Bullion Bunker', pattern: 2,
    floor: [0.082, 0.106, 0.104], wall: [0.29, 0.34, 0.36], lowWall: [0.43, 0.36, 0.22], tallWall: [0.22, 0.28, 0.30],
    cap: [0.020, 0.032, 0.036], rim: 0xd0c190, crest: 0xf4e6b2, crestOpacity: 0.48,
    trimDark: 0x1b2426, plinth: 0x0d1519, trim: 0x333228, trimAccent: 0xf2c852,
    table: ['#172425', '#0d161a', '#070d11'], bg: 0x0b1317,
    siteFill: 'rgba(240,196,77,0.16)', siteAccent: '#f2c852', siteRing: '#f6efd8',
    sunColor: 0xffeeC2, sunIntensity: 7.2, sunDir: [0.25, 0.90, 0.35],
    rimLightColor: 0x62c4cc, rimLightIntensity: 1.95, hemiSky: 0x7cb8bc, hemiGround: 0x262216, siteLightColor: 0xffd872,
    skyWarm: [0.92, 0.86, 0.68], skyCool: [1.04, 1.42, 1.62], gridStrength: 0.22, panelScale: 3.2,
  },
  harbor: {
    id: 'harbor', label: 'Coastal Cargo Terminal', pattern: 1,
    floor: [0.084, 0.108, 0.120], wall: [0.26, 0.38, 0.41], lowWall: [0.38, 0.29, 0.23], tallWall: [0.20, 0.31, 0.35],
    cap: [0.020, 0.036, 0.044], rim: 0xa4d0d8, crest: 0xd6f2f8, crestOpacity: 0.46,
    trimDark: 0x17272e, plinth: 0x0c181e, trim: 0x203e48, trimAccent: 0x3dd5e0,
    table: ['#142a33', '#0c1920', '#070f15'], bg: 0x0a141b,
    siteFill: 'rgba(61,213,224,0.16)', siteAccent: '#3dd5e0', siteRing: '#e5f7f9',
    sunColor: 0xffe6c8, sunIntensity: 7.4, sunDir: [-0.48, 0.78, -0.38],
    rimLightColor: 0x64bfd6, rimLightIntensity: 1.9, hemiSky: 0x82c4d6, hemiGround: 0x1b2426, siteLightColor: 0x7ee6ee,
    skyWarm: [0.84, 0.86, 0.82], skyCool: [1.12, 1.54, 1.86], gridStrength: 0.20, panelScale: 5.0,
  },
  foundry: {
    id: 'foundry', label: 'Smelter & Heavy Forge', pattern: 1,
    floor: [0.090, 0.086, 0.092], wall: [0.33, 0.28, 0.27], lowWall: [0.42, 0.27, 0.18], tallWall: [0.25, 0.21, 0.21],
    cap: [0.032, 0.022, 0.022], rim: 0xe09460, crest: 0xffbc80, crestOpacity: 0.48,
    trimDark: 0x221b1c, plinth: 0x140f12, trim: 0x3c241c, trimAccent: 0xff6e32,
    table: ['#291714', '#140f13', '#09090d'], bg: 0x100d11,
    siteFill: 'rgba(255,112,56,0.18)', siteAccent: '#ff7038', siteRing: '#fae8dc',
    sunColor: 0xffb87c, sunIntensity: 7.8, sunDir: [0.50, 0.72, 0.46],
    rimLightColor: 0x7096d6, rimLightIntensity: 2.0, hemiSky: 0x8694b8, hemiGround: 0x341c14, siteLightColor: 0xff9452,
    skyWarm: [1.08, 0.72, 0.54], skyCool: [1.06, 1.22, 1.56], gridStrength: 0.20, panelScale: 3.6,
  },
  bastion: {
    id: 'bastion', label: 'Mediterranean Citadel', pattern: 0,
    floor: [0.110, 0.116, 0.104], wall: [0.46, 0.44, 0.37], lowWall: [0.34, 0.36, 0.29], tallWall: [0.39, 0.37, 0.31],
    cap: [0.036, 0.040, 0.036], rim: 0xe6e0ca, crest: 0xfaf5e4, crestOpacity: 0.45,
    trimDark: 0x262d28, plinth: 0x121817, trim: 0x354035, trimAccent: 0x94cf6e,
    table: ['#1d2925', '#11181a', '#090f12'], bg: 0x0d161a,
    siteFill: 'rgba(148,207,110,0.16)', siteAccent: '#94cf6e', siteRing: '#f4f2e6',
    sunColor: 0xffe6b6, sunIntensity: 7.5, sunDir: [-0.32, 0.84, 0.42],
    rimLightColor: 0x7cb8e4, rimLightIntensity: 1.8, hemiSky: 0x9ac8e4, hemiGround: 0x28261c, siteLightColor: 0xbce696,
    skyWarm: [0.95, 0.86, 0.72], skyCool: [1.18, 1.48, 1.90], gridStrength: 0.18, panelScale: 4.2,
  },
  viaduct: {
    id: 'viaduct', label: 'Elevated Rail Overpass', pattern: 1,
    floor: [0.088, 0.098, 0.110], wall: [0.34, 0.37, 0.41], lowWall: [0.26, 0.31, 0.35], tallWall: [0.27, 0.30, 0.35],
    cap: [0.022, 0.030, 0.040], rim: 0xbec9d6, crest: 0xe2ecf6, crestOpacity: 0.46,
    trimDark: 0x1d2530, plinth: 0x0f151d, trim: 0x2b3846, trimAccent: 0xf5c050,
    table: ['#19232f', '#0e141d', '#080c13'], bg: 0x0c121b,
    siteFill: 'rgba(245,192,80,0.16)', siteAccent: '#f5c050', siteRing: '#edf2f7',
    sunColor: 0xf6e6cc, sunIntensity: 7.3, sunDir: [0.46, 0.80, -0.38],
    rimLightColor: 0x7caad8, rimLightIntensity: 1.9, hemiSky: 0x90b2d4, hemiGround: 0x1c2028, siteLightColor: 0xffd274,
    skyWarm: [0.86, 0.84, 0.80], skyCool: [1.16, 1.42, 1.86], gridStrength: 0.21, panelScale: 4.8,
  },
  archive: {
    id: 'archive', label: 'Monolithic Botanical Library', pattern: 4,
    floor: [0.096, 0.090, 0.116], wall: [0.38, 0.35, 0.43], lowWall: [0.43, 0.38, 0.31], tallWall: [0.31, 0.28, 0.36],
    cap: [0.028, 0.024, 0.040], rim: 0xdacfe4, crest: 0xf2eaf9, crestOpacity: 0.46,
    trimDark: 0x211c2e, plinth: 0x12101c, trim: 0x352d48, trimAccent: 0xc094ff,
    table: ['#211b2f', '#12101c', '#090911'], bg: 0x0e0d18,
    siteFill: 'rgba(192,148,255,0.16)', siteAccent: '#c094ff', siteRing: '#f3eefc',
    sunColor: 0xffe2ca, sunIntensity: 7.4, sunDir: [-0.42, 0.82, -0.38],
    rimLightColor: 0x9a88e8, rimLightIntensity: 1.9, hemiSky: 0xa496d8, hemiGround: 0x241c24, siteLightColor: 0xd2b0ff,
    skyWarm: [0.92, 0.78, 0.84], skyCool: [1.20, 1.36, 1.90], gridStrength: 0.19, panelScale: 3.8,
  },
  outpost: {
    id: 'outpost', label: 'High-Altitude Radar Outpost', pattern: 3,
    floor: [0.092, 0.106, 0.098], wall: [0.33, 0.38, 0.32], lowWall: [0.39, 0.36, 0.27], tallWall: [0.25, 0.30, 0.25],
    cap: [0.024, 0.034, 0.026], rim: 0xc6d0ab, crest: 0xe6efd4, crestOpacity: 0.46,
    trimDark: 0x1c251f, plinth: 0x0f1613, trim: 0x2c3b2c, trimAccent: 0xff4655,
    table: ['#19261e', '#0e1613', '#080d0c'], bg: 0x0c1411,
    siteFill: 'rgba(255,70,85,0.17)', siteAccent: '#ff4655', siteRing: '#eef5e6',
    sunColor: 0xffe6be, sunIntensity: 7.5, sunDir: [0.35, 0.78, 0.50],
    rimLightColor: 0x76b8c4, rimLightIntensity: 1.9, hemiSky: 0x8eb8aa, hemiGround: 0x1e2218, siteLightColor: 0xff808a,
    skyWarm: [0.88, 0.84, 0.70], skyCool: [1.10, 1.46, 1.74], gridStrength: 0.20, panelScale: 4.0,
  },
}

const DEFAULT_BIOME = {
  id: 'default', label: 'Tactical Arena', pattern: 0,
  floor: [0.096, 0.112, 0.120], wall: [0.40, 0.355, 0.285], lowWall: [0.33, 0.29, 0.23], tallWall: [0.35, 0.31, 0.25],
  cap: [0.020, 0.026, 0.032], rim: 0xcfc5b0, crest: 0xe4dcc8, crestOpacity: 0.40,
  trimDark: 0x1f282e, plinth: 0x121a20, trim: 0x25323a, trimAccent: 0xff4655,
  table: ['#1d2a30', '#12191c', '#0b1013'], bg: 0x0f1923,
  siteFill: 'rgba(47,211,230,0.12)', siteAccent: '#2fd3e6', siteRing: '#f4efe2',
  sunColor: 0xffd9a3, sunIntensity: 7.5, sunDir: null,
  rimLightColor: 0x72b4d8, rimLightIntensity: 1.7, hemiSky: 0x8cb8d4, hemiGround: 0x1e2224, siteLightColor: 0x84d8e8,
  skyWarm: [0.92, 0.80, 0.70], skyCool: [1.20, 1.44, 1.84], gridStrength: 0.17, panelScale: 4.0,
}

export function getBiome(name) {
  return BIOMES[String(name || '').toLowerCase()] ?? DEFAULT_BIOME
}

export async function loadWorld(name, renderer) {
  const biome = getBiome(name)
  const isCustom = biome !== DEFAULT_BIOME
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
  const [light, grain, sites, kitGltf] = await Promise.all([
    tl.loadAsync(base + '.light.png'),
    tex('/tex/plastered_wall_04_diff.jpg', true),
    fetch(base + '.sites.json').then(r => r.ok ? r.json() : []).catch(() => []),
    new GLTFLoader().loadAsync('/models/kit.glb').catch(() => null),
  ])
  const KIT = kitGltf ? (() => {
    kitGltf.scene.updateMatrixWorld(true)
    const out = {}
    for (const key of ['crate', 'pillar', 'lamp', 'barrel', 'pylon']) {
      const node = kitGltf.scene.getObjectByName('kit_' + key)
      if (!node) continue
      const parts = []
      node.traverse(o => {
        if (!o.isMesh) return
        const g = o.geometry.clone()
        g.applyMatrix4(o.matrixWorld)
        const rawMat = Array.isArray(o.material) ? o.material[0] : o.material
        parts.push({ geometry: g, mat: (rawMat?.name || 'KitMetal').replace(/[._]\d+$/, '') })
      })
      if (parts.length) out[key] = parts
    }
    return Object.keys(out).length ? out : null
  })() : null
  light.flipY = false
  light.generateMipmaps = false
  light.minFilter = light.magFilter = THREE.LinearFilter

  const waves = Array.from({ length: WAVES }, () => new THREE.Vector4(0, 0, -99, 0)) // x, z, start, strength
  const tint = Array.from({ length: WAVES }, () => new THREE.Color())
  const u = {
    uLight: { value: light }, uSize: { value: new THREE.Vector2(...spec.size) }, uTime: { value: 0 },
    uWave: { value: waves }, uTint: { value: tint },
    uLowWall: { value: new THREE.Color(...biome.lowWall) },
    uTallWall: { value: new THREE.Color(...biome.tallWall) },
    uCap: { value: new THREE.Color(...biome.cap) },
    uRimTint: { value: new THREE.Color(biome.crest) },
    uSkyWarm: { value: new THREE.Vector3(...biome.skyWarm) },
    uSkyCool: { value: new THREE.Vector3(...biome.skyCool) },
    uGrid: { value: biome.gridStrength },
    uPanelScale: { value: biome.panelScale },
    uPattern: { value: biome.pattern ?? 0 },
  }

  // Baked sun + AO + per-biome procedural architectural patterns + Fresnel rim brightening.
  const patch = (mat, floor) => {
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, u)
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec2 baked; attribute float sliced; attribute float blockH; varying float vCut; varying float vBH; varying vec2 vBaked; varying vec3 vW; varying vec3 vWN;`)
        .replace('#include <project_vertex>', `#include <project_vertex>
        vBaked = baked; vCut = sliced; vBH = blockH; vW = (modelMatrix * vec4(transformed, 1.)).xyz; vWN = normal;`)
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D uLight; uniform vec2 uSize; uniform float uTime; uniform vec4 uWave[${WAVES}]; uniform vec3 uTint[${WAVES}];
        uniform vec3 uLowWall, uTallWall, uCap, uRimTint, uSkyWarm, uSkyCool; uniform float uGrid, uPanelScale, uPattern;
        varying vec2 vBaked; varying float vCut; varying float vBH; varying vec3 vW; varying vec3 vWN;
        vec2 detailUv() { vec3 n = abs(vWN); return n.y > .6 ? vW.xz : (n.x > n.z ? vec2(vW.z, vW.y) : vec2(vW.x, vW.y)); }
        float hash21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`)
        .replace('#include <map_fragment>', `vec2 duv = detailUv();
        float grit = texture2D(map, duv * .28).g;
        float fineGrit = texture2D(map, duv * .88 + vec2(.37, .19)).g;
        diffuseColor.rgb *= .78 + grit * .30 + fineGrit * .12;
        ${floor ? `vec3 bake = texture2D(uLight, vec2(vW.x / uSize.x + .5, .5 - vW.z / uSize.y)).rgb;
          diffuseColor.rgb *= mix(.70, 1.22, smoothstep(.02, .78, bake.b)); // worn tactical lanes & crisp wall-base AO
          vec2 px = max(fwidth(vW.xz), vec2(.002));
          vec2 cell5 = abs(fract(vW.xz / 5. + .5) - .5) * 5.;
          vec2 line5 = 1. - smoothstep(vec2(.018), vec2(.018) + px * 1.45, cell5);
          float subFade = 1. - smoothstep(.035, .17, max(px.x, px.y));
          float patLine = 0., patTone = 1.;
          if (uPattern < .5) { // 0: staggered travertine flagstones
            float row = floor(vW.z / 1.25);
            vec2 st = vec2(vW.x + mod(row, 2.) * 1.25, vW.z);
            vec2 fc = abs(fract(st / vec2(2.5, 1.25) + .5) - .5) * vec2(2.5, 1.25);
            vec2 fl = 1. - smoothstep(vec2(.012), vec2(.012) + px * 1.4, fc);
            patLine = max(fl.x, fl.y) * .085 * subFade;
            patTone = .955 + .09 * hash21(floor(st / vec2(2.5, 1.25)));
          } else if (uPattern < 1.5) { // 1: industrial ribbed metal & concrete decking
            vec2 fc = abs(fract(vW.xz / 2.5 + .5) - .5) * 2.5;
            vec2 fl = 1. - smoothstep(vec2(.014), vec2(.014) + px * 1.4, fc);
            float rib = (.5 + .5 * sin(vW.x * 16.)) * (1. - smoothstep(.02, .09, px.x)) * .045;
            patLine = max(fl.x, fl.y) * .11 * subFade + rib;
            patTone = .96 + .08 * hash21(floor(vW.xz / 2.5));
          } else if (uPattern < 2.5) { // 2: precision architectural titanium/glass tiles
            vec2 fc = abs(fract(vW.xz / 2.5 + .5) - .5) * 2.5;
            vec2 fl = 1. - smoothstep(vec2(.010), vec2(.010) + px * 1.35, fc);
            vec2 ic = abs(fract(vW.xz / 1.25 + .5) - .5) * 1.25;
            vec2 il = 1. - smoothstep(vec2(.006), vec2(.006) + px * 1.3, ic);
            patLine = (max(fl.x, fl.y) * .11 + max(il.x, il.y) * .045) * subFade;
            patTone = .97 + .06 * hash21(floor(vW.xz / 2.5));
          } else if (uPattern < 3.5) { // 3: heavy bunker concrete apron slabs
            vec2 fc = abs(fract(vW.xz / 2.5 + .5) - .5) * 2.5;
            vec2 fl = 1. - smoothstep(vec2(.015), vec2(.015) + px * 1.45, fc);
            patLine = max(fl.x, fl.y) * .09 * subFade;
            patTone = .95 + .10 * hash21(floor(vW.xz / 5.));
          } else { // 4: monolithic gallery stone inlay frames
            vec2 c5 = abs(fract(vW.xz / 5.) - .5) * 5.;
            vec2 inset = 1. - smoothstep(vec2(.014), vec2(.014) + px * 1.4, abs(c5 - 2.1));
            patLine = max(inset.x, inset.y) * .085 * subFade;
            patTone = .96 + .08 * hash21(floor(vW.xz / 5.));
          }
          diffuseColor.rgb *= patTone * (1. - uGrid * max(line5.x, line5.y) - patLine);`
          : `vec3 bake = vec3(vBaked, 0.);
          float isLow = 1. - smoothstep(2.35, 2.75, vBH);
          float isTall = smoothstep(3.85, 4.25, vBH);
          diffuseColor.rgb = mix(diffuseColor.rgb, uLowWall, isLow);
          diffuseColor.rgb = mix(diffuseColor.rgb, uTallWall, isTall);
          float slice = step(.6, vWN.y) * step(.5, vCut);
          float py = max(fwidth(vW.y), .002);
          float uCoord = abs(vWN.x) > abs(vWN.z) ? vW.z : vW.x;
          float pu = max(fwidth(uCoord), .002);
          if (vWN.y < .6) {
            float baseAo = mix(.66, 1.0, smoothstep(.0, .65, vW.y));
            float topGrad = mix(.92, 1.07, clamp(vW.y / max(vBH, 1.), 0., 1.));
            float baseTrim = 1. - smoothstep(.020, .020 + py * 1.4, abs(vW.y - .28));
            float courseY = mix(1.02, 1.65, 1. - isLow);
            float courseLine = 1. - smoothstep(.016, .016 + py * 1.4, abs(vW.y - courseY));
            float upperLine = (1. - isLow) * (1. - smoothstep(.015, .015 + py * 1.4, abs(vW.y - 2.75)));
            float cornice = 1. - smoothstep(.024, .024 + py * 1.5, abs(vW.y - (vBH - .22)));
            float pStep = mix(uPanelScale, 1.4, isLow);
            float seamFade = 1. - smoothstep(.07, .26, pu);
            float vSeam = (1. - smoothstep(.016, .016 + pu * 1.4, abs(fract(uCoord / pStep + .5) - .5) * pStep)) * seamFade;
            float flute = step(3.5, uPattern) * (1. - isLow) * (.5 + .5 * sin(uCoord * 7.85)) * (1. - smoothstep(.03, .14, pu)) * .065;
            float louvre = step(1.5, uPattern) * step(uPattern, 2.5) * (1. - isLow) * (.5 + .5 * sin(vW.y * 12.)) * (1. - smoothstep(.03, .12, py)) * .045;
            float blockTone = .96 + .08 * hash21(vec2(floor(uCoord / pStep), floor(vW.y / 1.6)));
            diffuseColor.rgb *= blockTone * baseAo * topGrad * (1. - .18 * baseTrim - .12 * courseLine - .09 * upperLine - .16 * cornice - .11 * vSeam - flute - louvre);
          } else {
            diffuseColor.rgb = mix(diffuseColor.rgb * .80, uCap, max(slice, .35 * isTall));
          }
          if (slice > .5) bake.rg = vec2(.75);`}`)
        .replace('#include <aomap_fragment>', `float sky = bake.g * bake.g;
          reflectedLight.directDiffuse *= bake.r;
          vec3 up = normalize((vec4(normal, 0.) * viewMatrix).xyz); // sky above, biome ground bounce below
          reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * .24 + diffuseColor.rgb * mix(uSkyWarm, uSkyCool, up.y * .5 + .5) * sky * 1.15;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          ${floor ? `float ed = 1. - smoothstep(.0, .05, abs(fract(vW.x / 5. + .5) - .5) * 5.) ; ed = max(ed, 1. - smoothstep(.0, .05, abs(fract(vW.z / 5. + .5) - .5) * 5.));
          vec3 vDir = normalize(cameraPosition - vW);
          float floorSheen = step(1.5, uPattern) * step(uPattern, 2.5) * pow(1. - clamp(abs(dot(normalize(vWN), vDir)), 0., 1.), 4.) * .035;
          totalEmissiveRadiance += uRimTint * floorSheen * bake.b;`
          : `float ed = 0.;
          vec3 vDir = normalize(cameraPosition - vW);
          float fres = pow(1. - clamp(abs(dot(normalize(vWN), vDir)), 0., 1.), 2.8);
          float bevelGlow = smoothstep(vBH - .48, vBH, vW.y);
          totalEmissiveRadiance += uRimTint * fres * (.04 + .095 * bevelGlow) * (1. - .5 * step(.6, vWN.y));`}
          for (int i = 0; i < ${WAVES}; i++) {
            float age = uTime - uWave[i].z; if (age < 0. || age > 2.4) continue;
            float r = age * 13., d = distance(vW.xz, uWave[i].xy);
            float ring = exp(-pow((d - r) * 1.1, 2.)) + .35 * smoothstep(r, r * .3, d) * exp(-age * 2.5);
            totalEmissiveRadiance += uTint[i] * uWave[i].w * ring * exp(-age * 1.5) * (1. + ed * 2.);
          }`)
    }
    mat.customProgramCacheKey = () => 'world3_' + floor
    return mat
  }
  // Matte card needs no reflections, and reflections were the dearest part of every map pixel.
  const std = color => new THREE.MeshLambertMaterial({ color, map: grain })

  const wPos = arr('wallPos'), wIdx = arr('wallIdx'), wCount = wPos.length / 3
  const wallBlockH = new Float32Array(wCount)
  for (let i = 0; i < wIdx.length; i += 3) {
    const a = wIdx[i], b = wIdx[i + 1], c = wIdx[i + 2]
    const top = Math.max(wPos[a * 3 + 1], wPos[b * 3 + 1], wPos[c * 3 + 1])
    if (top > wallBlockH[a]) wallBlockH[a] = top
    if (top > wallBlockH[b]) wallBlockH[b] = top
    if (top > wallBlockH[c]) wallBlockH[c] = top
  }

  const wall = new THREE.BufferGeometry()
  wall.setAttribute('position', new THREE.BufferAttribute(wPos, 3))
  wall.setAttribute('normal', new THREE.BufferAttribute(arr('wallNor'), 3))
  wall.setAttribute('baked', new THREE.BufferAttribute(arr('wallLight'), 2))
  wall.setAttribute('sliced', new THREE.BufferAttribute(arr('wallCut'), 1))
  wall.setAttribute('blockH', new THREE.BufferAttribute(wallBlockH, 1))
  wall.setIndex(new THREE.BufferAttribute(wIdx, 1))
  const floor = new THREE.BufferGeometry()
  const fp = arr('floorPos')
  floor.setAttribute('position', new THREE.BufferAttribute(fp, 3))
  floor.setAttribute('normal', new THREE.BufferAttribute(arr('floorNor'), 3))
  floor.setAttribute('baked', new THREE.BufferAttribute(new Float32Array(fp.length / 3 * 2), 2))
  floor.setAttribute('sliced', new THREE.BufferAttribute(new Float32Array(fp.length / 3), 1))
  floor.setAttribute('blockH', new THREE.BufferAttribute(new Float32Array(fp.length / 3), 1))
  floor.setIndex(new THREE.BufferAttribute(arr('floorIdx'), 1))

  const group = new THREE.Group()
  const walls = new THREE.Mesh(wall, patch(std(new THREE.Color(...biome.wall)), false))
  const ground = new THREE.Mesh(floor, patch(std(new THREE.Color(...biome.floor)), true))
  // Geometry names the maps through uv; our shader derives its own, so a zero uv is enough.
  for (const g of [wall, floor]) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
  ground.receiveShadow = walls.receiveShadow = true
  const wallEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(wall, 32),
    new THREE.LineBasicMaterial({ color: biome.crest, transparent: true, opacity: biome.crestOpacity, depthWrite: false })
  )
  group.add(walls, ground, wallEdges)

  // Contrasting architectural top-caps / chamfered rim coping: height-tiered so tall walls, mid walls, and low cover pop instantly.
  const rimPos = arr('rimPos')
  const edge = new THREE.BufferGeometry()
  edge.setAttribute('position', new THREE.BufferAttribute(rimPos, 3))
  edge.setIndex(new THREE.BufferAttribute(arr('rimIdx'), 1))
  const rimMat = isCustom
    ? new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -12,
        uniforms: {
          uRim: { value: new THREE.Color(biome.rim) },
          uCap: { value: new THREE.Color(...biome.cap) },
          uLow: { value: new THREE.Color(...biome.lowWall) },
        },
        vertexShader: 'varying vec3 vW; void main(){ vW = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `uniform vec3 uRim, uCap, uLow; varying vec3 vW;
          void main(){
            float isLow = 1. - smoothstep(2.35, 2.75, vW.y);
            float isTall = smoothstep(3.85, 4.25, vW.y);
            vec3 midCap = mix(uRim, uCap, .34);
            vec3 tallCap = mix(uRim, uCap, .62);
            vec3 lowCap = mix(uLow * 1.24, uRim, .42);
            vec3 col = mix(midCap, tallCap, isTall);
            col = mix(col, lowCap, isLow);
            vec2 cell = abs(fract(vW.xz / 1.5 + .5) - .5) * 1.5;
            vec2 px = max(fwidth(vW.xz), vec2(.002));
            vec2 seam = (1. - smoothstep(vec2(.012), vec2(.012) + px * 1.4, cell)) * (1. - smoothstep(.07, .22, max(px.x, px.y)));
            col *= 1. - .12 * isLow * max(seam.x, seam.y);
            gl_FragColor = vec4(col, 1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      })
    : new THREE.MeshBasicMaterial({ color: biome.rim, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -12 })
  group.add(new THREE.Mesh(edge, rimMat))

  // Bounding box of the map for the stepped diorama plinth.
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (let i = 0; i < wPos.length; i += 3) { const x = wPos[i], z = wPos[i + 2]; if (x < minX) minX = x; if (x > maxX) maxX = x; if (z < minZ) minZ = z; if (z > maxZ) maxZ = z }
  const bw = maxX - minX, bd = maxZ - minZ, cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2
  if (bw > 0 && bd > 0) {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(bw + 3.4, 1.5, bd + 3.4), new THREE.MeshStandardMaterial({ color: biome.plinth, roughness: 0.78, metalness: 0.18 }))
    plinth.position.set(cx, spec.table - .76, cz); plinth.receiveShadow = true; group.add(plinth)
    const bevel = new THREE.Mesh(new THREE.BoxGeometry(bw + 3.85, .18, bd + 3.85), new THREE.MeshStandardMaterial({ color: biome.trim, roughness: 0.52, metalness: 0.36 }))
    bevel.position.set(cx, spec.table - .12, cz); bevel.receiveShadow = true; group.add(bevel)
  }

  // Resolve site floor heights first so both site pads and beacon pylons sit flush on the floor.
  const siteCoords = sites.map(([x, z]) => {
    const hits = new THREE.Raycaster(new THREE.Vector3(x, 60, z), new THREE.Vector3(0, -1, 0)).intersectObject(ground)
    return [x, hits[0]?.point.y ?? 0, z]
  })

  // Height of whatever stands at a spot, and whether it hides one point from another: cheap enough to ask hundreds of times a frame.
  const H = spec.tops, topAt = (x, z) => { const i = Math.floor(H.rows / 2 - z / H.cell), j = Math.floor(x / H.cell + H.cols / 2); return i < 0 || j < 0 || i >= H.rows || j >= H.cols ? -99 : H.low + tops[i * H.cols + j] * H.step }
  const hidden = (a, b) => { const d = a.distanceTo(b), n = Math.ceil(d / .2)
    for (let k = 1; k < n; k++) { const f = k / n; if (a.y + (b.y - a.y) * f < topAt(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f)) return true } return false }

  const mapSpan = Math.max(spec.size?.[0] ?? 80, spec.size?.[1] ?? 80)
  const halfX = (spec.size?.[0] ?? 80) / 2, halfZ = (spec.size?.[1] ?? 80) / 2
  const hash2 = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v) }
  const kitLists = { crate: [], pillar: [], lamp: [], barrel: [], pylon: [] }
  const farFromSites = (px, pz, dist = 9) => siteCoords.every(([sx, , sz]) => Math.hypot(px - sx, pz - sz) > dist)

  // Procedural environmental architecture (3 InstancedMeshes total: dark steel/stone trim, bevel cap trim, and subtle emissive accents, plus Blender kit props when loaded).
  const darkBoxes = [], capBoxes = [], glowBoxes = []
  const pushBox = (list, x, y, z, sx, sy, sz) => list.push([x, y, z, sx, sy, sz])

  // Extract axis-aligned blocks from rimPos on custom arenas (each box's rim is 4 vertices = 12 floats).
  if (isCustom && rimPos.length % 12 === 0) {
    for (let i = 0; i < rimPos.length; i += 12) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, h = 0
      for (let k = 0; k < 4; k++) {
        const vx = rimPos[i + k * 3], vy = rimPos[i + k * 3 + 1], vz = rimPos[i + k * 3 + 2]
        if (vx < x0) x0 = vx; if (vx > x1) x1 = vx
        if (vz < z0) z0 = vz; if (vz > z1) z1 = vz
        if (vy > h) h = vy
      }
      const w = x1 - x0, d = z1 - z0
      if (w < 0.4 || d < 0.4 || h < 0.4) continue
      const bx = (x0 + x1) / 2, bz = (z0 + z1) / 2
      if (h < 2.55) {
        if (KIT?.crate) {
          // Blender kit_crate tiling wrapped slightly proud of the collision cover box so metal frames and pips are never occluded.
          const pad = 0.04
          const nx = Math.max(1, Math.round(w / 1.7)), nz = Math.max(1, Math.round(d / 1.7)), ny = h > 1.85 ? 2 : 1
          const cw = (w + pad * 2) / nx, cd = (d + pad * 2) / nz, ch = (h + 0.04) / ny
          for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) {
            const tx = x0 - pad + (ix + 0.5) * cw, tz = z0 - pad + (iz + 0.5) * cd, ty = iy * ch
            const rotY = Math.floor(hash2(tx + iy * 7.3, tz) * 4) * (Math.PI / 2)
            kitLists.crate.push([tx, ty, tz, cw - 0.015, ch - 0.005, cd - 0.015, rotY])
          }
        } else {
          // Fallback box cargo crate décor when kit.glb is unavailable.
          const post = 0.20
          for (const sx of [x0 + post * .35, x1 - post * .35]) for (const sz of [z0 + post * .35, z1 - post * .35]) {
            pushBox(darkBoxes, sx, h / 2 + 0.02, sz, post, h + 0.04, post)
          }
          pushBox(darkBoxes, bx, h * 0.54, bz, w + 0.08, 0.14, d + 0.08)
          if (w > 1.2 && d > 1.2) {
            pushBox(darkBoxes, bx, h + 0.035, bz, w - 0.34, 0.07, d - 0.34)
            const alongX = w >= d
            for (const off of [-0.26, 0.26]) {
              if (alongX) pushBox(capBoxes, bx + w * off, h + 0.065, bz, 0.16, 0.05, d - 0.52)
              else pushBox(capBoxes, bx, h + 0.065, bz + d * off, w - 0.52, 0.05, 0.16)
            }
            pushBox(glowBoxes, bx, h + 0.075, bz, 0.28, 0.035, 0.28)
          }
          pushBox(glowBoxes, bx, h * 0.54, bz, w + 0.11, 0.045, Math.min(d * 0.38, 0.64))
          pushBox(glowBoxes, bx, h * 0.54, bz, Math.min(w * 0.38, 0.64), 0.045, d + 0.11)
        }
      } else if (h < 4.0) {
        // Interior structural wall: Blender kit_pillar corners (or fallback pilaster boxes) + cornice collar.
        if (KIT?.pillar) {
          for (const sx of [x0 + 0.08, x1 - 0.08]) for (const sz of [z0 + 0.08, z1 - 0.08]) {
            kitLists.pillar.push([sx, 0, sz, 0.42, h + 0.04, 0.42, 0])
          }
        } else {
          const pil = 0.28
          for (const sx of [x0 + pil * .28, x1 - pil * .28]) for (const sz of [z0 + pil * .28, z1 - pil * .28]) {
            pushBox(darkBoxes, sx, h / 2 + 0.02, sz, pil, h + 0.05, pil)
          }
        }
        pushBox(darkBoxes, bx, h - 0.09, bz, w + 0.16, 0.18, d + 0.16)
        if (w > 0.9 && d > 0.9) pushBox(darkBoxes, bx, h + 0.025, bz, w - 0.36, 0.05, d - 0.36)
      } else {
        // Outer perimeter fortress wall: rhythmic buttress pilasters.
        const longX = w >= d
        const span = longX ? w : d
        const count = Math.max(2, Math.floor(span / 9))
        for (let k = 1; k < count; k++) {
          const f = k / count
          const px = longX ? x0 + w * f : bx
          const pz = longX ? bz : z0 + d * f
          if (KIT?.pillar) {
            kitLists.pillar.push([px, 0, pz, longX ? 0.55 : w + 0.3, h + 0.06, longX ? d + 0.3 : 0.55, 0])
          } else {
            pushBox(darkBoxes, px, h / 2 + 0.03, pz, longX ? 0.42 : w + 0.24, h + 0.06, longX ? d + 0.24 : 0.42)
          }
        }
      }

      // Wall lamps (h >= 3) & perimeter barrel clusters (h >= 4) when kit.glb is loaded.
      if (KIT && h >= 3.0) {
        const longX = w >= d
        const span = longX ? w : d
        const isPerimeter = h >= 4.0
        for (let off = 7; off <= span - 3; off += 14) {
          const faces = longX
            ? [[x0 + off, z1 + 0.02, 0, 0, 1], [x0 + off, z0 - 0.02, Math.PI, 0, -1]]
            : [[x1 + 0.02, z0 + off, Math.PI / 2, 1, 0], [x0 - 0.02, z0 + off, -Math.PI / 2, -1, 0]]
          for (const [fx, fz, rotY, nx, nz] of faces) {
            const tx = fx + nx * 0.8, tz = fz + nz * 0.8
            if (Math.abs(tx) >= halfX - 1 || Math.abs(tz) >= halfZ - 1) continue
            if (topAt(tx, tz) >= 0.35) continue
            if (KIT.lamp && kitLists.lamp.length < 90) {
              kitLists.lamp.push([fx, Math.min(h - 0.8, 3.2), fz, 1, 1, 1, rotY])
            }
            if (isPerimeter && KIT.barrel && kitLists.barrel.length + 2 <= 40 && Math.floor(hash2(fx, fz) * 1000) % 3 === 0) {
              const bxOut = fx + nx * 1.2, bzOut = fz + nz * 1.2
              if (Math.abs(bxOut) < halfX - 1 && Math.abs(bzOut) < halfZ - 1 && topAt(bxOut, bzOut) < 0.35) {
                const px = longX ? 1 : 0, pz = longX ? 0 : 1
                const c1x = fx + nx * 0.4 - px * 0.35, c1z = fz + nz * 0.4 - pz * 0.35
                const c2x = fx + nx * 0.4 + px * 0.35, c2z = fz + nz * 0.4 + pz * 0.35
                if (topAt(c1x, c1z) < 0.35 && topAt(c2x, c2z) < 0.35 && farFromSites(c1x, c1z, 9) && farFromSites(c2x, c2z, 9)) {
                  kitLists.barrel.push([c1x, 0, c1z, 1, 1, 1, hash2(c1x, c1z) * Math.PI * 2])
                  kitLists.barrel.push([c2x, 0, c2z, 1, 1, 1, hash2(c2x, c2z) * Math.PI * 2])
                }
              }
            }
          }
        }
      }
    }
  }

  // Plinth sleek recessed accent rail & corner clamps (cleanly above bevel with zero coplanar overlap or sub-pixel shimmer).
  if (bw > 0 && bd > 0) {
    const hw = (bw + 3.30) / 2, hd = (bd + 3.30) / 2, ry = spec.table + 0.015, rw = 0.24
    pushBox(glowBoxes, cx, ry, cz - hd, bw + 3.30 + rw, 0.08, rw)
    pushBox(glowBoxes, cx, ry, cz + hd, bw + 3.30 + rw, 0.08, rw)
    pushBox(glowBoxes, cx - hw, ry, cz, rw, 0.08, bd + 3.30 + rw)
    pushBox(glowBoxes, cx + hw, ry, cz, rw, 0.08, bd + 3.30 + rw)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      pushBox(darkBoxes, cx + sx * (hw + 0.14), spec.table - 0.08, cz + sz * (hd + 0.14), 0.78, 0.36, 0.78)
    }
  }

  // Low stylized Site Pylon Beacons around Plant Areas 1 & 2 (skip any corner occupied by a wall/cover crate).
  const siteScale = THREE.MathUtils.clamp(mapSpan / 80, 1, 1.22)
  for (const [sx, sy, sz] of siteCoords) {
    const r = 4.45 * siteScale
    for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const px = sx + dx * r * 0.707, pz = sz + dz * r * 0.707
      if (topAt(px, pz) > 0.35) continue
      if (KIT?.pylon) {
        kitLists.pylon.push([px, sy, pz, 1, 1, 1, 0])
      } else {
        pushBox(darkBoxes, px, sy + 0.19, pz, 0.34, 0.38, 0.34)
        pushBox(capBoxes, px, sy + 0.04, pz, 0.48, 0.08, 0.48)
        pushBox(glowBoxes, px, sy + 0.41, pz, 0.24, 0.075, 0.24)
      }
    }
  }

  const unitBox = new THREE.BoxGeometry(1, 1, 1)
  const dummy = new THREE.Object3D()
  const buildInstanced = (list, mat, receive) => {
    if (!list.length) return
    const im = new THREE.InstancedMesh(unitBox, mat, list.length)
    for (let i = 0; i < list.length; i++) {
      const [x, y, z, sx, sy, sz] = list[i]
      dummy.position.set(x, y, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(sx, sy, sz); dummy.updateMatrix()
      im.setMatrixAt(i, dummy.matrix)
    }
    im.instanceMatrix.needsUpdate = true
    im.receiveShadow = receive
    group.add(im)
  }
  buildInstanced(darkBoxes, new THREE.MeshStandardMaterial({ color: biome.trimDark, roughness: 0.44, metalness: 0.48 }), true)
  buildInstanced(capBoxes, new THREE.MeshStandardMaterial({ color: biome.rim, roughness: 0.56, metalness: 0.22 }), true)
  const glowColor = new THREE.Color(biome.trimAccent).multiplyScalar(1.38)
  buildInstanced(glowBoxes, new THREE.MeshBasicMaterial({ color: glowColor, toneMapped: false }), false)

  // Instanced Blender hard-surface prop kit (1 draw call per piece × material part).
  if (KIT) {
    const kitMats = {
      KitBody: new THREE.MeshStandardMaterial({ color: new THREE.Color(...biome.lowWall).multiplyScalar(1.35), roughness: 0.78, metalness: 0.05 }),
      KitMetal: new THREE.MeshStandardMaterial({ color: biome.trimDark, roughness: 0.42, metalness: 0.55 }),
      KitPaint: new THREE.MeshStandardMaterial({ color: new THREE.Color(biome.trimAccent).multiplyScalar(0.55), roughness: 0.60, metalness: 0.08 }),
      KitStone: new THREE.MeshStandardMaterial({ color: new THREE.Color(...biome.wall).multiplyScalar(1.1), roughness: 0.85, metalness: 0.02 }),
      KitGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color(biome.trimAccent).multiplyScalar(1.8), toneMapped: false }),
    }
    const toneColor = new THREE.Color()
    for (const [key, list] of Object.entries(kitLists)) {
      const parts = KIT[key]
      if (!parts || !list.length) continue
      const casts = key !== 'crate'
      for (const part of parts) {
        const im = new THREE.InstancedMesh(part.geometry, kitMats[part.mat] ?? kitMats.KitMetal, list.length)
        for (let i = 0; i < list.length; i++) {
          const [x, y, z, sx, sy, sz, rotY] = list[i]
          dummy.position.set(x, y, z); dummy.rotation.set(0, rotY, 0); dummy.scale.set(sx, sy, sz); dummy.updateMatrix()
          im.setMatrixAt(i, dummy.matrix)
          if (key === 'crate' && part.mat === 'KitBody') {
            toneColor.setScalar(0.86 + hash2(x * 3.1 + y * 1.7, z * 2.9) * 0.22)
            im.setColorAt(i, toneColor)
          }
        }
        im.instanceMatrix.needsUpdate = true
        if (im.instanceColor) im.instanceColor.needsUpdate = true
        im.receiveShadow = true
        im.castShadow = casts
        im.userData.kitKey = key
        group.add(im)
      }
    }
  }

  const tableTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256
    const g = c.getContext('2d'), r = g.createRadialGradient(128, 128, 8, 128, 128, 128)
    r.addColorStop(0, biome.table[0]); r.addColorStop(.45, biome.table[1]); r.addColorStop(1, biome.table[2])
    g.fillStyle = r; g.fillRect(0, 0, 256, 256)
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
  })()
  const table = new THREE.Mesh(new THREE.CircleGeometry(Math.max(400, mapSpan * 4.5), 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tableTex })); table.position.y = spec.table - .02; group.add(table)

  // Tactical site pads: accent fill, concentric glowing floor border, dashed perimeter, corner brackets, and crisp site number.
  const siteRingGeo = new THREE.RingGeometry(4.34 * siteScale, 4.50 * siteScale, 48).rotateX(-Math.PI / 2)
  const siteRingMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(biome.siteAccent).multiplyScalar(1.22), transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -36, toneMapped: false })
  siteCoords.forEach(([x, y, z], i) => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')
    g.fillStyle = biome.siteFill; g.beginPath(); g.arc(128, 128, 114, 0, Math.PI * 2); g.fill()
    g.fillStyle = 'rgba(11,17,22,0.50)'; g.beginPath(); g.arc(128, 128, 86, 0, Math.PI * 2); g.fill()
    g.strokeStyle = biome.siteAccent; g.globalAlpha = 0.62; g.lineWidth = 3.5
    g.beginPath(); g.arc(128, 128, 91, 0, Math.PI * 2); g.stroke()
    g.globalAlpha = 1; g.strokeStyle = biome.siteRing; g.lineWidth = 7; g.setLineDash([28, 16])
    g.beginPath(); g.arc(128, 128, 112, 0, Math.PI * 2); g.stroke(); g.setLineDash([])
    g.strokeStyle = biome.siteAccent; g.lineWidth = 6.5; g.lineCap = 'square'
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const ox = 128 + sx * 108, oy = 128 + sy * 108
      g.beginPath(); g.moveTo(ox - sx * 24, oy); g.lineTo(ox, oy); g.lineTo(ox, oy - sy * 24); g.stroke()
    }
    g.font = '800 132px "Overpass Variable", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'
    g.lineWidth = 10; g.strokeStyle = 'rgba(10,16,20,0.68)'; g.strokeText(String(i + 1), 128, 174)
    g.fillStyle = biome.siteRing; g.fillText(String(i + 1), 128, 174)
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
    const m = new THREE.Mesh(new THREE.PlaneGeometry(8.4 * siteScale, 8.4 * siteScale, 1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: .86, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40 }))
    m.position.set(x, y + .06, z); group.add(m)
    const glowRing = new THREE.Mesh(siteRingGeo, siteRingMat)
    glowRing.position.set(x, y + .07, z); group.add(glowRing)
  })

  let next = 0
  const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const outline = [], stride = Math.max(3, Math.floor(rimPos.length / 180) * 3)
  for (let i = 0; i < rimPos.length; i += stride) outline.push(new THREE.Vector3(rimPos[i], rimPos[i + 1], rimPos[i + 2]))
  const sunVec = biome.sunDir ? new THREE.Vector3(...biome.sunDir).normalize() : new THREE.Vector3(...spec.sun)
  return {
    biome, sites: siteCoords, outline, group, spec, topAt, hidden, sun: sunVec, walls, ground,
    time: t => { u.uTime.value = t },
    wave(x, z, start, strength, color) { if (reducedMotion()) return; waves[next].set(x, z, start, strength); tint[next].copy(color); next = (next + 1) % WAVES },
    calm() { for (const w of waves) w.z = -99 }
  }
}
