// What may come in with a practice packet, and what can be seen from a spot: node --test tools/packet.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

// The page files read import.meta.env, which only Vite fills in.
const load = async (f, swap = []) => { let s = readFileSync(new URL('../src/' + f, import.meta.url), 'utf8').replace(/import .*'\.\/(home|util)\.js'\n/g, 'const DEMO = true, el = null, json = null, nice = null\n').replace("from 'three'", `from '${import.meta.resolve('three')}'`); return import('data:text/javascript,' + encodeURIComponent(s)) }
const { clean, unpack } = await load('packet.js'), { alike, seen } = await load('scout.js'), known = new Set(['demo0001_3'])
const packet = more => JSON.stringify({ swingpoint: 1, demo: true, us: '79', team: '80', map: 'relay', notes: 'x', rounds: ['demo0001_3', 'demo9999_1'], marks: { demo0001_3: [{ k: 'zone', a: [1, 0, 2], r: 4 }] }, ...more })
test('a good packet comes in, unknown rounds are counted', () => { const p = unpack(packet(), known, true); assert.deepEqual([p.rounds, p.missing, p.marks.demo0001_3.length], [['demo0001_3'], 1, 1]) })
test('bad files are refused', () => { for (const t of ['', '[]', 'null', '{"swingpoint":2}', packet({ demo: false }), 'x'.repeat(500_000)]) assert.throws(() => unpack(t, known, true)) })
test('marks keep only what can be drawn', () => { const long = 'a'.repeat(99)
  assert.deepEqual(clean([{ k: 'pin', a: [0, 0, 0], text: long, onload: 'x' }, { k: 'pin', a: [0, 0, 0], text: ' ' }, { k: 'arrow', a: [0, 0, 0], b: [1e9, 0, 0] }, { k: 'zone', a: [0, 0], r: 1 }, { k: 'zone', a: [0, 0, 0], r: -1 }, { k: 'img', a: [0, 0, 0] }, null]), [{ k: 'pin', a: [0, 0, 0], text: long.slice(0, 40) }]) })
test('a prototype name in marks brings nothing in', () => assert.deepEqual(unpack(packet({ rounds: ['constructor'], marks: {} }), new Set(['constructor']), true).marks, {}))
test('sight stops at a wall, passes over a low box and shades the floor behind it', () => {
  const see = top => seen(top, 0, 0, 0, { rays: 4, reach: 20 })[0].map(v => v !== null) // along +x
  assert.ok(see(() => 0).every(Boolean)); const wall = see(x => x > 5 && x < 6 ? 4 : 0); assert.ok(wall.slice(0, 4).every(Boolean) && !wall.slice(5).some(Boolean))
  const box = see(x => x > 5 && x < 6 ? 1.2 : 0); assert.ok(!box[5] && !box[6] && box[19]) })
test('alike rounds: same team, map and opening, one per match first', () => {
  const r = (game, n, open, att = '1') => ({ game, n, att, map: 'm', date: game, seen: { open } }), all = [r('a', 1, 2), r('a', 2, 2), r('b', 1, 2), r('b', 2, 2), r('c', 1, 2), r('c', 2, 1), r('d', 1, 2, '9')], have = new Set(all.map(x => `${x.game}_${x.n}`))
  const { all: n, list } = alike(all, 'a_1', have, 3); assert.equal(n, 4); assert.deepEqual(list.map(x => x.game).sort(), ['a', 'b', 'c']); assert.deepEqual(alike(all, 'zz', have).list, []) })
