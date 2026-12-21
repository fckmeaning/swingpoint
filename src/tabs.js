// One table at a time: a row of tabs over sections that used to stand under each other.
export function tabs(root) {
  const bar = root.querySelector('[role=tablist]'), panes = [...root.querySelectorAll('[role=tabpanel]')]
  const show = (id, focus) => panes.forEach((p, i) => { const on = p.id === id, b = bar.children[i]; p.hidden = !on; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus() })
  bar.replaceChildren(...panes.map((p, i) => { const b = document.createElement('button'); b.type = 'button'; b.role = 'tab'; b.id = 'tab-' + p.id; b.textContent = p.dataset.tab; b.setAttribute('aria-controls', p.id); p.setAttribute('aria-labelledby', b.id); b.onclick = () => show(p.id)
    b.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); show(panes[(i + d + panes.length) % panes.length].id, true) } }; return b }))
  show(panes[0].id); return show
}
