// Drawing on the table: arrows, areas and short notes that sit on the floor, so they stay put while the view turns.
import * as THREE from 'three'
import { DEMO } from './home.js'
import { keep, keepMarks, kept, marksOf } from './packet.js'
import { el, nice } from './util.js'

const INK = 0xffd35a, TOOLS = [['arrow', 'Arrow'], ['zone', 'Area'], ['pin', 'Note']]

export function makeDraw({ scene, world, camera, canvas, renderer, R, id, bar, begin, frame }) {
  const S = { on: false, tool: 'arrow', marks: marksOf(id), busy: false }, root = new THREE.Group(), made = new THREE.Group(), ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); root.add(made); scene.add(root)
  // Drawn over walls, as on a tactics board: an arrow that vanished behind a box would be read wrong.
  const ink = more => new THREE.MeshBasicMaterial({ color: INK, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false, ...more })
  const V = a => new THREE.Vector3(...a), at = p => [p.x, p.y, p.z].map(v => +v.toFixed(2))
  const cursor = new THREE.Mesh(new THREE.RingGeometry(.35, .6, 24).rotateX(-Math.PI / 2), ink({ opacity: .9 })); cursor.visible = false; cursor.renderOrder = 12; root.add(cursor); let from = null, ghost = null

  function shape(m) {
    if (m.k === 'pin') {
      const c = document.createElement('canvas'), g = c.getContext('2d'), font = '700 56px "Overpass Variable", sans-serif'; g.font = font; c.width = Math.ceil(g.measureText(m.text).width) + 56; c.height = 116
      g.font = font; g.fillStyle = '#182123'; g.beginPath(); g.roundRect(0, 0, c.width, 88, 12); g.fill(); g.beginPath(); g.moveTo(c.width / 2 - 18, 86); g.lineTo(c.width / 2 + 18, 86); g.lineTo(c.width / 2, 116); g.fill(); g.fillStyle = '#ffd35a'; g.textBaseline = 'middle'; g.fillText(m.text, 28, 47)
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true, sizeAttenuation: false, toneMapped: false })); s.center.set(.5, 0); s.scale.set(.032 * c.width / c.height, .032, 1); s.position.copy(V(m.a)); s.renderOrder = 14; return s }
    if (m.k === 'zone') { const o = new THREE.Group(), a = new THREE.Mesh(new THREE.CircleGeometry(m.r, 64).rotateX(-Math.PI / 2), ink({ opacity: .16 })), b = new THREE.Mesh(new THREE.RingGeometry(Math.max(.05, m.r - .28), m.r, 64).rotateX(-Math.PI / 2), ink({ opacity: .95 })); a.renderOrder = 10; b.renderOrder = 11; o.add(a, b); o.position.copy(V(m.a)); o.position.y += .12; return o }
    const a = V(m.a), b = V(m.b), L = Math.max(.6, Math.hypot(b.x - a.x, b.z - a.z)), w = .2, h = Math.min(1.8, L * .45), s = new THREE.Shape([[-w, 0], [w, 0], [w, L - h], [.85, L - h], [0, L], [-.85, L - h], [-w, L - h]].map(q => new THREE.Vector2(...q)))
    const o = new THREE.Mesh(new THREE.ShapeGeometry(s).rotateX(Math.PI / 2), ink({ opacity: .95 })); o.position.copy(a); o.position.y += .15; o.rotation.set(-Math.atan2(b.y - a.y, L), Math.atan2(b.x - a.x, b.z - a.z), 0, 'YXZ'); o.renderOrder = 11; return o
  }
  const drop = o => { o.traverse(x => { x.geometry?.dispose?.(); x.material?.map?.dispose(); x.material?.dispose?.() }); o.removeFromParent() }
  function show() { for (const o of [...made.children]) drop(o); if (S.marks.length) made.add(...S.marks.map(shape)); say() }
  function save(note) { const ok = keepMarks(id, S.marks); if (S.marks.length) keep(id, true); show(); if (note || !ok) status.textContent = ok ? note : 'This browser does not let the page keep drawings.' }

  // ----- the bar -----
  const status = el('p', 'told'), tools = TOOLS.map(([k, t]) => { const b = el('button', '', t); b.type = 'button'; b.dataset.tool = k; b.onclick = () => { S.tool = k; from = null; say() }; return b }), make = (t, f, k) => { const b = el('button', '', t); b.type = 'button'; b.dataset.do = k; b.onclick = f; return b }
  const undo = make('Undo', () => { S.marks.pop(); save('Last mark removed.') }, 'undo'), clear = make('Clear', () => { S.marks = []; save('All marks removed.') }, 'clear'), shoot = make('Save picture', picture, 'picture'), keepIt = el('label', 'keep'), box = el('input')
  const write = el('form', 'write'), field = el('input'); field.maxLength = 40; field.setAttribute('aria-label', 'Note'); field.placeholder = 'Short note'; write.hidden = true; const ok = el('button', '', 'Place'); write.append(field, ok)
  status.setAttribute('role', 'status'); box.type = 'checkbox'; box.onchange = () => { status.textContent = keep(id, box.checked) ? box.checked ? 'Kept for the practice packet on the scouting brief.' : 'No longer kept.' : 'This browser does not let the page keep rounds.' }; keepIt.append(box, 'Keep this round for practice')
  const line = el('div', 'tools'); line.append(...tools, undo, clear, shoot); bar.append(line, write, keepIt, status)
  write.onsubmit = e => { e.preventDefault(); const text = field.value.trim(); if (text && from) { S.marks.push({ k: 'pin', a: at(from), text }); save('Note placed.') } from = null; write.hidden = true; canvas.focus({ preventScroll: true }) }
  write.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); from = null; write.hidden = true; canvas.focus({ preventScroll: true }) } }
  function say() {
    for (const b of tools) b.setAttribute('aria-pressed', b.dataset.tool === S.tool); undo.disabled = clear.disabled = !S.marks.length; box.checked = kept().includes(id)
    status.textContent = S.tool === 'pin' ? 'Click the floor where the note belongs.' : `Drag on the floor to draw ${S.tool === 'zone' ? 'an area from its middle' : 'an arrow'}. Arrow keys and Enter work too.`
  }

  // ----- pointing at the floor -----
  function floor(e) { const b = canvas.getBoundingClientRect(); mouse.set((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2); ray.setFromCamera(mouse, camera); return ray.intersectObject(world.ground)[0]?.point.clone() ?? null }
  const mark = (a, b) => S.tool === 'zone' ? { k: 'zone', a: at(a), r: +Math.min(60, Math.hypot(b.x - a.x, b.z - a.z)).toFixed(2) } : { k: 'arrow', a: at(a), b: at(b) }
  function sketch(p) { if (ghost) drop(ghost); ghost = null; if (from && p && from.distanceTo(p) > .5) root.add(ghost = shape(mark(from, p))) }
  function finish(p) { if (ghost) drop(ghost); ghost = null; if (from && p && from.distanceTo(p) > .5) { S.marks.push(mark(from, p)); if (S.marks.length > 60) S.marks.shift(); save(S.tool === 'zone' ? 'Area drawn.' : 'Arrow drawn.') } from = null; S.busy = false }
  function note(p) { from = p; write.hidden = false; field.value = ''; field.focus() }
  function picture() {
    frame() // the drawing buffer is only readable in the same task as the frame
    const c = document.createElement('canvas'), s = renderer.domElement, g = c.getContext('2d'), k = s.width / 1280, foot = Math.round(44 * k); c.width = s.width; c.height = s.height + foot; g.drawImage(s, 0, 0)
    g.fillStyle = DEMO ? '#ffd35a' : '#182123'; g.fillRect(0, s.height, c.width, foot); g.fillStyle = DEMO ? '#182123' : '#f4efe2'; g.textBaseline = 'middle'; g.font = `700 ${Math.round(18 * k)}px "Overpass Variable", sans-serif`
    g.fillText(`${DEMO ? 'Demo, invented teams and matches. ' : ''}${Object.values(R.teams).join(' against ')}, ${nice(R.map)}, round ${R.round}`, 16 * k, s.height + foot / 2, c.width - 32 * k)
    c.toBlob(b => { if (!b) { status.textContent = 'The picture could not be made.'; return } const a = el('a'); a.href = URL.createObjectURL(b); a.download = `swingpoint-${id}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); status.textContent = 'Picture saved.' }, 'image/png')
  }
  show()
  return {
    state: S,
    set(on) { S.on = on; from = null; S.busy = false; if (ghost) drop(ghost); ghost = null; write.hidden = true; cursor.visible = false; canvas.tabIndex = on ? 0 : -1; canvas.classList.toggle('drawing', on); if (on) { begin(); say(); canvas.focus({ preventScroll: true }) } },
    // Each returns true when the drawing used the event, so the camera leaves it alone.
    down(e) { if (!S.on || e.button) return false; const p = floor(e); cursor.visible = false; if (!p) return false; if (S.tool === 'pin') { e.preventDefault(); note(p) } else { from = p; S.busy = true } return true },
    move(e) { if (!S.busy) return false; sketch(floor(e)); return true },
    up(e) { if (!S.busy) return false; finish(e.type === 'pointercancel' ? null : floor(e)); return true },
    key(e) {
      if (!S.on || document.activeElement !== canvas) return false
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
      if (step) { const n = e.shiftKey ? 5 : 1, p = cursor.position, x = THREE.MathUtils.clamp(p.x + step[0] * n, -world.spec.size[0] / 2, world.spec.size[0] / 2), z = THREE.MathUtils.clamp(p.z + step[1] * n, -world.spec.size[1] / 2, world.spec.size[1] / 2), h = world.topAt(x, z); p.set(x, h < -50 ? p.y : h + .1, z); cursor.visible = true; sketch(p.clone()); return true }
      if (e.key === 'Enter') { if (!cursor.visible) { cursor.visible = true; cursor.position.y = Math.max(-20, world.topAt(0, 0)) + .1; return true } const p = cursor.position.clone(); if (S.tool === 'pin') note(p); else if (from) finish(p); else from = p; e.preventDefault(); return true }
      if (e.key === 'Escape' && from) { from = null; sketch(null); return true }
      return false
    }
  }
}
