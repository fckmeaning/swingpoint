// The words of the opening note, written from the season's own finding. Nothing here adds a number of its own.
import { drill } from './advice.js'
import { nice, side } from './util.js'
import { name } from './words.js'

const points = x => (Math.round(x * 100) < 0 ? '−' : '+') + Math.abs(Math.round(x * 100))
// One sentence per situation; m is "more" or "fewer", s is "attack" or "defence".
const SAY = {
  pistol: (m, s) => `win ${m} pistol rounds than expected on ${s}`,
  eco: (m, s) => `win ${m} eco rounds than expected on ${s}`,
  versus_eco: (m, s) => `win ${m} ${s} rounds than expected against an eco`,
  full_buy: (m, s) => `win ${m} full-buy rounds than expected on ${s}`,
  up_first: (m, s) => `win ${m} ${s} rounds than expected after getting the first kill`,
  down_first: (m, s) => `win ${m} ${s} rounds than expected after losing the first player`,
  after_plant: m => `win ${m} rounds than expected after planting the spike`,
  retake: m => `win ${m} rounds than expected after the enemy plants`,
  clutch: (m, s) => `win ${m} ${s} rounds than expected with one player left`
}
// The same situations when the 95% range includes no difference at all.
const EVEN = {
  pistol: s => `win pistol rounds on ${s}`, eco: s => `win eco rounds on ${s}`, versus_eco: s => `win ${s} rounds against an eco`, full_buy: s => `win full-buy rounds on ${s}`,
  up_first: s => `win ${s} rounds after getting the first kill`, down_first: s => `win ${s} rounds after losing the first player`, after_plant: () => 'win rounds after planting the spike', retake: () => 'win rounds after the enemy plants', clutch: s => `win ${s} rounds with one player left`
}

export function finding(H) {
  if (!H?.team || !H.what || ![H.won, H.odds, H.gain, H.half, H.rounds, H.matches].every(Number.isFinite)) return null
  const s = side(H.side), m = H.gain > 0 ? 'more' : 'fewer', map = H.what.startsWith('map:') && nice(H.what.slice(4)), clear = Math.abs(H.gain) > H.half
  const said = map ? `win ${m} ${s} rounds than expected on ${map}` : SAY[H.what]?.(m, s) ?? `win ${m} ${s} rounds than expected: ${name(H.what).toLowerCase()}`
  const even = map ? `win ${s} rounds on ${map}` : EVEN[H.what]?.(s) ?? `win ${s} rounds (${name(H.what).toLowerCase()})`
  return {
    drill: clear ? drill(H.what, H.gain) : null,
    title: clear ? `${H.team} ${said}` : `${H.team} ${even} about as often as expected`,
    won: Math.round(H.won * 100) + '%', odds: Math.round(H.odds * 100) + '%',
    proof: [`${points(H.gain)} wins per 100 rounds, 95% range ${points(H.gain - H.half)} to ${points(H.gain + H.half)}`, `${H.rounds.toLocaleString('en')} rounds, ${H.matches} matches`]
  }
}

// What happened in the round on screen, for its winner.
export function roundLine(R, one = 'this') {
  const low = Math.round(100 * Math.min(...R.curve.map(([, p]) => R.winner === R.att ? p : 1 - p))), team = R.teams[R.winner]
  return low >= 50 ? `${team} win ${one} round without falling behind` : `${team} win ${one} round from ${Math.max(1, low)}%`
}
