// One small portrait per player, taken once from the same hero that runs on the map.
import * as THREE from 'three'

export function portraits(renderer, env, actors) {
  const N = 112, scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, .1, 20), out = {}
  scene.environment = env; scene.environmentIntensity = .55
  const key = new THREE.DirectionalLight(0xffe2bd, 1.9), rim = new THREE.DirectionalLight(0x9fd0ff, 1.8)
  scene.add(key, key.target, rim, rim.target)
  const target = new THREE.WebGLRenderTarget(N, N, { samples: 4, type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace }), px = new Uint8Array(N * N * 4)
  const shadows = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false
  for (const [id, a] of actors) {
    const home = a.root.parent; scene.add(a.root); a.ghost.visible = false
    a.update(a.track[0]?.[0] ?? 0, 9, true); a.ghost.visible = false; a.rifle.visible = false; if (a.contact) a.contact.visible = false
    const p = a.pos, s = Math.sin(a.yaw + .55), c = Math.cos(a.yaw + .55)
    cam.position.set(p.x + s * 2.5, p.y + 1.85, p.z + c * 2.5); cam.lookAt(p.x, p.y + 1.55, p.z)
    key.position.set(p.x + s * 3 - c, p.y + 4, p.z + c * 3 + s); key.target.position.copy(p); rim.position.set(p.x - s * 3, p.y + 3, p.z - c * 3); rim.target.position.copy(p)
    renderer.setRenderTarget(target); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(target, 0, 0, N, N, px)
    const cv = document.createElement('canvas'); cv.width = cv.height = N
    const g = cv.getContext('2d'), im = g.createImageData(N, N)
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4, o = ((N - 1 - y) * N + x) * 4; for (let k = 0; k < 3; k++) im.data[o + k] = Math.min(255, Math.max(0, Math.round(255 * (px[i + k] / 255) ** (1 / 2.2)))); im.data[o + 3] = px[i + 3] }
    g.putImageData(im, 0, 0); out[id] = cv.toDataURL()
    a.rifle.visible = true; home.add(a.root)
  }
  renderer.setRenderTarget(null); renderer.shadowMap.enabled = shadows; target.dispose()
  return out
}
