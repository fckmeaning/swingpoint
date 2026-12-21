import { spawn } from 'node:child_process'
import { createReadStream, statSync } from 'node:fs'
import { join, normalize, sep } from 'node:path'

// The match intake runs next to the dev server, on this computer only.
const intake = { name: 'intake', apply: 'serve', configureServer(server) {
  // Built data is read from disk on every request: the dev server lists public files once, so a match analysed later would be missing.
  const root = join(server.config.root, 'public', 'data')
  server.middlewares.use('/data', (q, s, next) => {
    let f; try { f = normalize(join(root, decodeURIComponent(q.url.split('?')[0]))); if (!f.startsWith(root + sep) || !statSync(f).isFile()) throw 0 } catch { s.statusCode = 404; return s.end() }
    s.setHeader('Content-Type', f.endsWith('.json') ? 'application/json' : f.endsWith('.png') ? 'image/png' : 'application/octet-stream'); s.setHeader('Cache-Control', 'no-cache'); createReadStream(f).on('error', () => s.destroy()).pipe(s)
  })
  const win = process.platform === 'win32'
  const p = spawn(win ? '.venv/Scripts/python.exe' : '.venv/bin/python', ['pipeline/intake.py', 'serve'], { cwd: server.config.root, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, PYTHONUTF8: '1' } })
  p.on('error', e => server.config.logger.error(`Match intake did not start: ${e.message}`))
  const stop = () => p.kill()
  server.httpServer?.on('close', stop); process.on('exit', stop)
} }

export default {
  plugins: [intake],
  server: { proxy: { '/api': 'http://127.0.0.1:5191' }, watch: { ignored: ['**/.derived/**', '**/.venv/**', '**/public/data/**', '**/pipeline/**'] } },
  build: { target: 'esnext', rolldownOptions: { input: ['index.html', 'coach.html', 'match.html'] } }
}
