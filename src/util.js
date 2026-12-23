// Small helpers every page uses.
export const $ = s => document.querySelector(s)
export const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e }
export const svg = (t, a, x) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const k in a) e.setAttribute(k, a[k]); if (x !== undefined) e.textContent = x; return e }
export const nice = s => s ? s[0].toUpperCase() + s.slice(1).replaceAll('-', ' ') : ''
export const pct = x => Math.round(x * 100) + '%'
export const signed = (x, d = 0) => { const n = Math.abs(x * 100).toFixed(d); return (+n ? x < 0 ? '−' : '+' : '') + n } // a fraction as points per 100
export const side = s => s === 'att' ? 'attack' : 'defence'
export const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
export const json = (url, none) => fetch(url).then(r => r.ok ? r.json() : none).catch(() => none)
export const day = (d, year) => new Date(d + 'T00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year && { year: 'numeric' }), timeZone: 'UTC' })
// Redraws part of a page without losing the keyboard's place in it.
export function keepFocus(box, change) {
  const a = document.activeElement, all = () => [...box.querySelectorAll('button,select,summary')]
  if (!box.contains(a)) return change()
  const i = all().indexOf(a), same = a.name ? `[name="${CSS.escape(a.name)}"]` : a.dataset.key ? `[data-key="${CSS.escape(a.dataset.key)}"]` : null
  change(); ((same && box.querySelector(same)) ?? all()[i])?.focus({ preventScroll: true })
}
// Coming back from a 3D round lands where the reader left. Call it once the page has its full height.
export function keepPlace() {
  const key = () => 'place:' + location.pathname + location.search + location.hash; let y = null; history.scrollRestoration = 'manual'
  try { y = sessionStorage.getItem(key()) } catch { /* private window */ }
  addEventListener('pagehide', () => { try { sessionStorage.setItem(key(), scrollY) } catch { /* private window */ } })
  const back = performance.getEntriesByType('navigation')[0]?.type, from = document.referrer && new URL(document.referrer)
  if (y !== null && (back === 'back_forward' || back === 'reload' || from?.origin === location.origin && from.searchParams.has('round'))) scrollTo(0, +y)
}
// The moments a round is stepped through. A defuse counts when it starts, if that moved the odds: a quick tap does not.
export const isBeat = e => (['kill', 'plant', 'defuse', 'explode'].includes(e.kind) || e.kind === 'defuse_start' && Math.abs(e.d) >= .05) && !!(e.apos || e.bpos)
