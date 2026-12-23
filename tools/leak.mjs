// Fails if licensed match data, or anything built from it, is in a build or tracked by git: node tools/leak.mjs
// Only the invented files in demo/ may be published. The build runs the same check on itself.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const RAW = /\.(zst|jsonl|pkl|parquet|sqlite|duckdb|npy|csv|part|gz|bz2|xz|7z|zip|tar|rar|swingpoint\.json)$/i
const BUILT = /(^|\/)((coach|headline|ratings|round)\.json|[\w-]+\.(mesh|map|sites)\.json|[\w-]+\.(mesh|grid|tops)\.bin|[\w-]+\.(plan|light)\.png)$/i

// All a published build may hold outside data/. Anything else is a stray copy, whatever it is called.
const SITE = /^((index|coach|brief|match)\.html|assets\/[\w.-]+\.(js|css|woff2)|models\/\w+\.glb|tex\/\w+\.(jpg|png|hdr)|licences\/overpass\.txt)$/
// What match data looks like in any file, whatever its name or quotes: many match ids, or a win-chance curve.
const looksReal = f => { const text = readFileSync(f, 'latin1'); return (text.match(/\bsid["'`]?\s*:\s*["'`][\w-]+["'`]/g)?.length ?? 0) >= 10 || /\bcurve["'`]?\s*:\s*\[(\s*\[\s*[\d.]+\s*,\s*[\d.]+\s*\]\s*,?){10}/.test(text) }
const REAL = '(ascent|bind|haven|split|icebox|breeze|fracture|pearl|lotus|sunset|abyss|corrode)'
const MAPS = new RegExp(`"map"\\s*:\\s*"${REAL}"|"maps"\\s*:\\s*\\[[^\\]]*"${REAL}"|"${REAL}"\\s*:\\s*[{\\[]`, 'i'), MAPFILE = new RegExp(`(^|[\\\\/])${REAL}\\.[^\\\\/]+$`, 'i') // a player may be called Pearl

export const files = dir => existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => !f.isDirectory()).map(f => join(f.parentPath, f.name)) : []
const same = (a, b) => existsSync(b) && statSync(a).size === statSync(b).size && readFileSync(a).equals(readFileSync(b))
// Real data lives in public/data, or in the output folder the pipeline was given.
export const realData = root => process.env.SWING_OUTPUT_DIR ? join(resolve(process.env.SWING_OUTPUT_DIR), 'public', 'data') : join(root, 'public', 'data')
const path = (root, f) => relative(root, f).split(sep).join('/')

// A build: everything under data/ must be exactly the demo file of that name, and nothing outside it may look like match data.
export function inBuild(root, dist = join(root, 'dist')) {
  return files(dist).filter(f => { const p = path(dist, f); return p.startsWith('data/') ? !same(f, join(root, 'demo', p.slice(5))) : !SITE.test(p) || looksReal(f) }).map(f => path(root, f))
}
// Real files put into the demo folder would pass the check above. Exact copies are found by content; changed or
// rewritten ones because every demo team is called "Demo ..." and no demo file names a real map.
function notInvented(f) {
  if (MAPFILE.test(f)) return true
  if (!/\.json$/i.test(f)) return !/\.(bin|png)$/i.test(f)
  const text = readFileSync(f, 'utf8'); if (MAPS.test(text)) return true
  let found = false; const names = x => { if (!x || typeof x !== 'object') return; for (const [k, v] of Object.entries(x)) if (k === 'team' && typeof v === 'string' && !/^\d*$/.test(v) && !v.startsWith('Demo ')) found = true; else if (k === 'teams' && v && typeof v === 'object') { if (Object.values(v).some(n => typeof n === 'string' && !n.startsWith('Demo '))) found = true } else if (!found) names(v) }
  names(JSON.parse(text)); return found
}
export function inDemo(root) {
  const real = new Map()
  for (const f of [...new Set([realData(root), join(root, 'public', 'data')])].flatMap(files)) { const n = statSync(f).size; if (n > 64) real.set(n, [...real.get(n) ?? [], f]) } // tiny files, such as an empty list, may match by chance
  return files(join(root, 'demo')).filter(f => real.get(statSync(f).size)?.some(r => same(f, r)) || notInvented(f)).map(f => path(root, f))
}
export function inGit(root) {
  const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean)
  return tracked.filter(p => !p.startsWith('demo/') && (/^(public\/data|\.derived|grid-data)\//.test(p) || RAW.test(p) || BUILT.test(p) || existsSync(join(root, p)) && looksReal(join(root, p))))
}

// Notes, drawings and packets stay on the computer: no page may talk to another address or report anything in the background.
const SENDS = /\bsendBeacon\b|\bXMLHttpRequest\b|\bnew\s+(WebSocket|EventSource|RTCPeerConnection)\b|\b(fetch|import|importScripts)\(\s*["'`](https?:)?\/\//
export const sends = root => [...files(join(root, 'src')), ...['index', 'coach', 'brief', 'match'].map(p => join(root, p + '.html')).filter(existsSync)].filter(f => { const t = readFileSync(f, 'utf8'); return SENDS.test(t) || /<script[^>]+src=["'](https?:)?\/\//i.test(t) }).map(f => path(root, f))

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(import.meta.dirname, '..')
  const bad = [['in the build', inBuild(root)], ['in the demo folder, copied from real data', inDemo(root)], ['tracked by git', inGit(root)], ['could leave through a page that sends data', sends(root)]].filter(([, v]) => v.length)
  for (const [where, v] of bad) console.error(`Match data ${where}:\n${v.slice(0, 20).map(f => '  ' + f).join('\n')}${v.length > 20 ? `\n  and ${v.length - 20} more` : ''}`)
  if (bad.length) process.exit(1)
  console.log('No match data in the build, the demo folder or git.')
}
