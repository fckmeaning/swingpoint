// Shared Playwright browser and server helpers for SwingPoint tests and tools.
// Works across Chromium (Playwright bundled), Chrome and Microsoft Edge, headless or headed.
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'

const MIME = {
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.bin': 'application/octet-stream',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.hdr': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
}

export function arg(name, fallback = null) {
  const pref = `--${name}=`
  const hit = process.argv.find(a => a.startsWith(pref))
  return hit ? hit.slice(pref.length) : fallback
}

export function flag(name) {
  return process.argv.includes(`--${name}`)
}

export async function launchBrowser({ headed = false, gpu = null, extraArgs = [], browser = null } = {}) {
  const pref = browser || arg('browser') || process.env.SWINGPOINT_BROWSER || 'auto'
  const headless = !(headed || flag('headed') || process.env.HEADED === '1')
  const args = [
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    ...(gpu === 'high' ? ['--force_high_performance_gpu'] : gpu === 'low' ? ['--force_low_power_gpu'] : []),
    ...extraArgs,
  ]
  if (headless) {
    args.push('--use-gl=angle', '--enable-unsafe-swiftshader')
  }

  const order = pref === 'auto'
    ? [undefined, 'chrome', 'msedge']
    : pref === 'chromium'
      ? [undefined]
      : [pref]

  const errors = []
  for (const channel of order) {
    try {
      const opts = { headless, args, ...(channel ? { channel } : {}) }
      const b = await chromium.launch(opts)
      b.launchChannel = channel || 'chromium'
      return b
    } catch (e) {
      errors.push(`${channel || 'chromium'}: ${e.message.split('\n')[0]}`)
    }
  }
  throw new Error(`Could not launch Chromium, Chrome, or Edge:\n  ${errors.join('\n  ')}`)
}

async function reachable(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(1500) })
    return r.status < 500
  } catch {
    return false
  }
}

export async function ensureServer({ url = null, port = 5190, cwd = process.cwd() } = {}) {
  const target = url || arg('url') || process.env.BASE_URL || `http://127.0.0.1:${port}`
  if (await reachable(target)) {
    return { url: target.replace(/\/$/, ''), stop: async () => {} }
  }
  const hasDemo = existsSync(join(cwd, 'demo', 'coach.json'))
  const viteBin = join(cwd, 'node_modules', 'vite', 'bin', 'vite.js')
  if (!existsSync(viteBin)) {
    throw new Error(`Server not reachable at ${target} and vite not found at ${viteBin}`)
  }
  const cliArgs = [viteBin, ...(hasDemo ? ['--mode', 'demo'] : []), '--port', String(port), '--strictPort', '--host', '127.0.0.1']
  const proc = spawn(process.execPath, cliArgs, { cwd, stdio: ['ignore', 'pipe', 'pipe'] })
  let stderr = ''
  proc.stderr.on('data', d => { stderr += d.toString() })

  const deadline = Date.now() + 20000
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`Vite exited early (${proc.exitCode}): ${stderr.slice(0, 400)}`)
    }
    if (await reachable(target)) {
      return {
        url: target.replace(/\/$/, ''),
        stop: async () => {
          if (proc.exitCode === null) {
            proc.kill()
            await new Promise(r => setTimeout(r, 300))
          }
        },
      }
    }
    await new Promise(r => setTimeout(r, 250))
  }
  proc.kill()
  throw new Error(`Timed out waiting for Vite at ${target}. stderr: ${stderr.slice(0, 400)}`)
}

export async function routeDemoData(page, demoDir) {
  if (!demoDir) return
  const root = resolve(demoDir)
  await page.route('**/data/**', async route => {
    const u = new URL(route.request().url())
    const rel = decodeURIComponent(u.pathname.replace(/^\/data\/?/, ''))
    const full = normalize(join(root, rel))
    if (!full.startsWith(root + sep) || !existsSync(full) || !statSync(full).isFile()) {
      return route.fulfill({ status: 404, contentType: 'text/plain', body: 'Not found' })
    }
    return route.fulfill({
      status: 200,
      contentType: MIME[extname(full).toLowerCase()] || 'application/octet-stream',
      body: readFileSync(full),
    })
  })
}

export async function routeEmptyData(page) {
  await page.route('**/data/**', route => route.fulfill({ status: 404, contentType: 'text/plain', body: 'No data' }))
}

export function detectDemoDir(cwd = process.cwd()) {
  const given = arg('demo-dir') || process.env.SWINGPOINT_DEMO_DIR
  if (given) return resolve(given)
  if (existsSync(join(cwd, 'demo', 'coach.json'))) return null // served directly by Vite --mode demo
  const sibling = resolve(cwd, '..', 'repo-codex', 'demo')
  if (existsSync(join(sibling, 'coach.json'))) return sibling
  return null
}
