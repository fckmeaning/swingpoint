import { spawn } from 'node:child_process'
import { cpSync, createReadStream, existsSync, statSync } from 'node:fs'
import { join, normalize, resolve, sep } from 'node:path'
import { files, inBuild, inDemo } from './tools/leak.mjs'

const TYPES = { '.json': 'application/json', '.png': 'image/png' }

// Serves /data and, outside the demo, runs the match intake next to the dev server, on this computer only.
const local = demo => ({ name: 'local', apply: 'serve', configureServer(server) {
  // Built data is read from disk on every request: the dev server lists public files once, so a match analysed later would be missing.
  const home = server.config.root, root = demo ? join(home, 'demo') : join(home, 'public', 'data')
  if (demo && !existsSync(root)) throw new Error('The demo data is missing. Build it with: python pipeline/demo.py')
  server.middlewares.use('/data', (q, s) => {
    let f; try { f = normalize(join(root, decodeURIComponent(q.url.split('?')[0]))); if (!f.startsWith(root + sep) || !statSync(f).isFile()) throw 0 } catch { s.statusCode = 404; return s.end() }
    s.setHeader('Content-Type', TYPES[f.slice(f.lastIndexOf('.'))] ?? 'application/octet-stream'); s.setHeader('Cache-Control', 'no-cache'); createReadStream(f).on('error', () => s.destroy()).pipe(s)
  })
  if (demo) return
  const win = process.platform === 'win32'
  const p = spawn(win ? '.venv/Scripts/python.exe' : '.venv/bin/python', ['pipeline/intake.py', 'serve'], { cwd: home, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, PYTHONUTF8: '1' } })
  p.on('error', e => server.config.logger.error(`Match intake did not start: ${e.message}`))
  const stop = () => p.kill()
  server.httpServer?.on('close', stop); process.on('exit', stop)
} })

// public/data holds licensed match data, so Vite's own copy of public/ is off and this one leaves that folder out.
const publish = demo => { let c; return { name: 'publish', apply: 'build', configResolved(x) { c = x }, buildStart() {
  if (!demo) return
  if (!existsSync(join(c.root, 'demo', 'coach.json'))) this.error('The demo data is missing. Build it with: python pipeline/demo.py')
  const real = inDemo(c.root); if (real.length) this.error(`These demo files are copies of real match data: ${real.join(', ')}`)
}, writeBundle() {
  const from = join(c.root, 'public'), data = join(from, 'data'), out = resolve(c.root, c.build.outDir)
  cpSync(from, out, { recursive: true, filter: f => f !== data })
  const kept = files(data).length; if (kept) c.logger.warn(`Left ${kept} match data files in public/data out of the build.`)
  if (demo) cpSync(join(c.root, 'demo'), join(out, 'data'), { recursive: true })
  const bad = inBuild(c.root, out); if (bad.length) this.error(`Match data in the build, do not publish it: ${bad.slice(0, 5).join(', ')}`)
} } }

// Text that is only true of the real data, or only of the demo, is marked in the HTML and the other kind is removed.
const words = demo => ({ name: 'words', transformIndexHtml: html => {
  html = html.replace(demo ? /<(\w+) data-real>.*?<\/\1>/gs : /<(\w+) data-demo>.*?<\/\1>/gs, '')
  return demo ? html.replace(/<body([^>]*)>/, '<body$1>\n<p id="demo" role="note"><b>Demo</b> Invented teams, players and matches</p>') : html
} })

export default ({ mode }) => { const demo = mode === 'demo'; return {
  plugins: [local(demo), publish(demo), words(demo)],
  server: { proxy: demo ? {} : { '/api': 'http://127.0.0.1:5191' }, watch: { ignored: ['**/.derived/**', '**/.venv/**', '**/public/data/**', '**/pipeline/**'] } },
  build: { target: 'esnext', copyPublicDir: false, rolldownOptions: { input: ['index.html', 'coach.html', 'brief.html', 'match.html'] } }
} }
