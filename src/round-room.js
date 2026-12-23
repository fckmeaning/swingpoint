// How much of the window the header and the controls take, for every panel that has to fit between them (--head and --foot in style.css).
export function measure() {
  const edge = (s, side, pick) => { const v = [...document.querySelector(s).children].filter(e => e.offsetHeight).map(e => e.getBoundingClientRect()[side]); return v.length ? pick(...v) : null }
  const head = edge('#top', 'bottom', Math.max), foot = edge('#foot', 'top', Math.min), set = (k, v) => document.documentElement.style.setProperty(k, Math.round(v) + 'px')
  if (head) set('--head', head)
  if (foot) set('--foot', innerHeight - foot)
}
