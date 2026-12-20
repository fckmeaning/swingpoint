import { spawn } from 'node:child_process'

// The match intake runs next to the dev server, on this computer only.
const intake = { name: 'intake', apply: 'serve', configureServer(server) {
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
