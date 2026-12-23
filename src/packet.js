// What a coach adds to rounds: marks drawn in 3D, rounds kept for practice, and one file that carries both with the plan. Nothing leaves this computer by itself.
import { DEMO } from './home.js'

const PRE = 'swingpoint.' + (DEMO ? 'demo.' : ''), ROUND = /^[\w-]{1,80}$/, KINDS = ['arrow', 'zone', 'pin'], LIMIT = { marks: 60, rounds: 40, notes: 8000, text: 40, bytes: 400_000 }
const read = k => { try { return JSON.parse(localStorage.getItem(PRE + k)) } catch { return null } }
const write = (k, v) => { try { localStorage.setItem(PRE + k, JSON.stringify(v)); return true } catch { return false } } // false in a private window
const point = p => Array.isArray(p) && p.length === 3 && p.every(v => Number.isFinite(v) && Math.abs(v) < 500)
// Only what the 3D view can draw, field by field, so a file from somebody else cannot bring anything along.
export const clean = list => (Array.isArray(list) ? list : []).slice(0, LIMIT.marks).flatMap(m => !KINDS.includes(m?.k) || !point(m.a) ? [] : m.k === 'arrow' ? point(m.b) ? [{ k: 'arrow', a: [...m.a], b: [...m.b] }] : [] : m.k === 'zone' ? m.r > 0 && m.r <= 60 ? [{ k: 'zone', a: [...m.a], r: +m.r }] : [] : typeof m.text === 'string' && m.text.trim() ? [{ k: 'pin', a: [...m.a], text: m.text.trim().slice(0, LIMIT.text) }] : [])
export const marksOf = id => clean(read('marks.' + id)), keepMarks = (id, list) => write('marks.' + id, clean(list))
export const kept = () => (read('kept') ?? []).filter(x => ROUND.test(x)).slice(0, LIMIT.rounds), keep = (id, on) => write('kept', on ? [...new Set([...kept(), id])].slice(-LIMIT.rounds) : kept().filter(x => x !== id))

export const pack = ({ us, team, map, notes }) => ({ swingpoint: 1, demo: DEMO, us, team, map, notes: notes.slice(0, LIMIT.notes), rounds: kept(), marks: Object.fromEntries(kept().map(id => [id, marksOf(id)]).filter(([, m]) => m.length)) })
// Reads a packet or says why not. known.has(id) tells which rounds exist here.
export function unpack(text, known, demo = DEMO) {
  if (text.length > LIMIT.bytes) throw new Error('This file is too large to be a practice packet.')
  let p; try { p = JSON.parse(text) } catch { throw new Error('This is not a practice packet.') }
  if (p?.swingpoint !== 1) throw new Error('This is not a practice packet.')
  if (!!p.demo !== demo) throw new Error(demo ? 'This packet is about real matches and this is the demo.' : 'This packet belongs to the demo.')
  const word = v => typeof v === 'string' && ROUND.test(v) ? v : '', all = (Array.isArray(p.rounds) ? p.rounds : []).filter(x => typeof x === 'string' && ROUND.test(x)).slice(0, LIMIT.rounds), rounds = all.filter(x => known.has(x))
  return { us: word(p.us), team: word(p.team), map: word(p.map), notes: typeof p.notes === 'string' ? p.notes.slice(0, LIMIT.notes) : '', rounds, missing: all.length - rounds.length, marks: Object.fromEntries(rounds.map(id => [id, clean(p.marks && Object.hasOwn(p.marks, id) ? p.marks[id] : [])]).filter(([, m]) => m.length)) }
}
// Adds the packet's rounds to the ones kept here. Marks already drawn on a round stay, the new ones join them.
export function take(p) {
  for (const id of p.rounds) keep(id, true)
  for (const [id, m] of Object.entries(p.marks)) { const mine = marksOf(id), seen = new Set(mine.map(x => JSON.stringify(x))); keepMarks(id, [...mine, ...m.filter(x => !seen.has(JSON.stringify(x)))]) }
}
