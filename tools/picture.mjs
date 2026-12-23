// Retakes docs/brief.png from the demo, for the README: node tools/picture.mjs
import { build, preview } from 'vite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchBrowser } from '../scripts/browser.mjs'

const root = join(import.meta.dirname, '..'), out = mkdtempSync(join(tmpdir(), 'swingpoint-')), where = { port: 5371, host: '127.0.0.1', strictPort: true }
await build({ root, mode: 'demo', logLevel: 'error', build: { outDir: out, emptyOutDir: true } })
const server = await preview({ root, mode: 'demo', logLevel: 'error', build: { outDir: out }, preview: where }), browser = await launchBrowser()
try {
  const p = await browser.newPage({ viewport: { width: 1200, height: 1700 }, deviceScaleFactor: 1.5 })
  await p.goto(`http://127.0.0.1:${where.port}/brief.html`); await p.waitForSelector('.points'); await p.waitForLoadState('networkidle')
  await p.locator('#sheet').screenshot({ path: join(root, 'docs', 'brief.png') })
} finally { await browser.close(); server.httpServer.close(); rmSync(out, { recursive: true, force: true }) }
process.exit()
