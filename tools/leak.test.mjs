// The leak guard against copies of made-up "real" data, each hidden in a different way: node --test tools/leak.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { inBuild, inDemo, inGit, sends } from './leak.mjs'

const season = { teams: { 1: 'Real Team' }, rounds: Array.from({ length: 12 }, (_, i) => ({ sid: 'abc' + i, map: 'Ascent' })) }, demo = { teams: { 1: 'Demo Ember' }, rounds: [{ sid: 'demo0000', map: 'relay' }] }
function place(t, given) {
  const root = mkdtempSync(join(tmpdir(), 'leak-')); t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const [p, x] of Object.entries({ 'demo/coach.json': demo, 'dist/data/coach.json': demo, 'dist/index.html': '<!doctype html>', 'dist/assets/a-1.js': 'export const curve=x=>x.sid', ...given })) { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), typeof x === 'string' ? x : JSON.stringify(x)) }
  return root
}
test('a clean demo passes', t => { const r = place(t, {}); assert.deepEqual([inBuild(r), inDemo(r)], [[], []]) })
for (const p of ['dist/backup/m1.json', 'dist/backup/coach-old.json', 'dist/season.json.gz', 'dist/data/extra.json']) test(`build: ${p}`, t => assert.deepEqual(inBuild(place(t, { [p]: season })), [p]))
for (const [how, text] of [['as JSON text', `const a=JSON.parse('${JSON.stringify(season)}')`], ['as an object', 'const a={rounds:[' + '{map:`ascent`,sid:`abc123`},'.repeat(12) + ']}']]) test(`build: imported into a script ${how}`, t => assert.deepEqual(inBuild(place(t, { 'dist/assets/b-1.js': text })), ['dist/assets/b-1.js']))
test('build: inline in a page, or named as a picture', t => assert.deepEqual(inBuild(place(t, { 'dist/index.html': `<script>${JSON.stringify(season)}</script>`, 'dist/tex/a.jpg': season })).sort(), ['dist/index.html', 'dist/tex/a.jpg']))
test('build: a round by its curve', t => assert.deepEqual(inBuild(place(t, { 'dist/assets/b-1.js': `x={curve:${JSON.stringify(Array.from({ length: 12 }, (_, i) => [i, .5]))}}` })), ['dist/assets/b-1.js']))
test('demo: another file type, a real headline', t => assert.deepEqual(inDemo(place(t, { 'demo/a.txt': season, 'demo/headline.json': { home: '1', team: 'Real Team' } })).sort(), ['demo/a.txt', 'demo/headline.json']))
test('demo: rewritten season, without the original at hand', t => assert.deepEqual(inDemo(place(t, { 'demo/coach.json': JSON.stringify(season, null, 2) })), ['demo/coach.json']))
test('demo: real map files', t => assert.deepEqual(inDemo(place(t, { 'demo/ascent.mesh.bin': 'x', 'demo/utility.json': { groups: [{ map: 'bind' }] } })).sort(), ['demo/ascent.mesh.bin', 'demo/utility.json']))
test('git: a season under another name', t => { const r = place(t, { 'notes/season.json': season, 'notes/season.md': season, 'package.json': { name: 'x' } }); execFileSync('git', ['init', '-q'], { cwd: r }); execFileSync('git', ['add', '-A', '-f', 'notes', 'package.json', 'demo'], { cwd: r }); assert.deepEqual(inGit(r), ['notes/season.json', 'notes/season.md']) })
test('git: a practice packet', t => { const r = place(t, { 'plan.swingpoint.json': { swingpoint: 1 } }); execFileSync('git', ['init', '-q'], { cwd: r }); execFileSync('git', ['add', '-f', 'plan.swingpoint.json'], { cwd: r }); assert.deepEqual(inGit(r), ['plan.swingpoint.json']) })
test('pages: nothing is sent anywhere', t => { assert.deepEqual(sends(place(t, { 'src/a.js': "fetch('/data/a.json')" })), []); for (const bad of ["navigator.sendBeacon('/x')", "fetch('https://a.example/x')", 'new WebSocket(u)']) assert.deepEqual(sends(place(t, { 'src/a.js': bad })), ['src/a.js']) })
