// npm test: builds the demo as it would be published, serves it on a port of its own and runs every browser test on it.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, preview } from 'vite'

const out = mkdtempSync(join(tmpdir(), 'swingpoint-')), root = join(import.meta.dirname, '..')
const port = await new Promise(f => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => f(port)) }) })
const run = file => new Promise(f => {
  let text = ''; const p = spawn(process.execPath, [file, `--url=http://127.0.0.1:${port}`], { cwd: root })
  for (const s of [p.stdout, p.stderr]) s.on('data', d => { text += d; process.stdout.write(d) })
  p.on('close', code => { const skipped = /^SKIP/m.test(text); if (skipped) console.log(`FAIL  ${file} skipped tests`); f(!code && !skipped) })
})
let ok = false, server
try {
  await build({ root, mode: 'demo', logLevel: 'error', build: { outDir: out, emptyOutDir: true } })
  server = await preview({ root, mode: 'demo', logLevel: 'error', build: { outDir: out }, preview: { port, host: '127.0.0.1', strictPort: true } })
  ok = await run('scripts/test.mjs') & (await Promise.all([run('tools/brief.mjs'), run('tools/pages.mjs'), run('tools/matchup.test.mjs'), run('tools/packet.test.mjs')])).every(Boolean) & await run('tools/features.mjs') // the 3D tests need the graphics card to themselves
} finally { server?.httpServer.close(); rmSync(out, { recursive: true, force: true }) }
process.exit(ok ? 0 : 1)
