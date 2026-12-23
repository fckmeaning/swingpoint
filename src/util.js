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
