// Judge walkthrough (A6): drives SwingPoint as a first-time hackathon judge with zero instructions,
// checking every page (/, /brief.html, /coach.html, /match.html), saving screenshots and printing a structured audit.
// Usage: node scripts/judge.mjs [--url=http://127.0.0.1:5190] [--demo-dir=...] [--dir=docs/submission/assets]
import { mkdirSync } from 'node:fs'
import { arg, detectDemoDir, ensureServer, launchBrowser, routeDemoData } from './browser.mjs'

const outDir = arg('dir', 'docs/submission/assets')
mkdirSync(outDir, { recursive: true })

const server = await ensureServer({ port: Number(arg('port', '5190')) })
const browser = await launchBrowser()
const demoDir = detectDemoDir()
const findings = []

async function visit(name, path, viewport = { width: 1440, height: 900 }, after = null) {
  const page = await browser.newPage({ viewport })
  if (demoDir) await routeDemoData(page, demoDir)
  const errors = []
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`))
  page.on('console', m => m.type() === 'error' && errors.push(`console.error: ${m.text().slice(0, 220)}`))
  const res = await page.goto(`${server.url}${path}`, { waitUntil: 'domcontentloaded' })
  if (!res || res.status() >= 400) {
    findings.push({ page: name, severity: 'skip', detail: `HTTP ${res?.status() ?? 'err'} on ${path}` })
    await page.close()
    return null
  }
  const extra = after ? await after(page) : {}
  const audit = await page.evaluate(() => ({
    title: document.title,
    demoBanner: Boolean(document.querySelector('#demo')),
    overflow: document.documentElement.scrollWidth - innerWidth,
    h1: (document.querySelector('h1')?.textContent || '').trim(),
    brokenImgs: [...document.querySelectorAll('img')].filter(i => i.complete && i.naturalWidth === 0 && i.getAttribute('src')).map(i => i.getAttribute('src')),
  }))
  const shot = `${outDir}/judge_${name}_${viewport.width}.png`
  await page.screenshot({ path: shot, fullPage: path !== '/' && !path.startsWith('/?') })
  findings.push({ page: name, path, width: viewport.width, errors, ...audit, ...extra, shot })
  await page.close()
  return audit
}

await visit('intro', '/', { width: 1440, height: 900 }, async p => {
  await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 })
  await p.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector('#load')).opacity) < 0.02, null, { timeout: 5000 }).catch(() => {})
  await p.waitForTimeout(200)
  return { introVisible: await p.evaluate(() => !document.querySelector('#intro').hidden) }
})

await visit('3d_active', '/?t=24&mode=director', { width: 1440, height: 900 }, async p => {
  await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 })
  await p.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector('#load')).opacity) < 0.02, null, { timeout: 5000 }).catch(() => {})
  await p.evaluate(() => { window.__replay.S.play = false; window.__replay.seek(24) })
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))))
  await p.waitForTimeout(250)
  return {
    actors: await p.evaluate(() => window.__replay.actors.size),
    map: await p.evaluate(() => window.__replay.R.map),
    badgeOverlaps: await p.evaluate(() => {
      const vis = s => [...document.querySelectorAll(s)].filter(e => e.style.display !== 'none' && !e.hidden && getComputedStyle(e).display !== 'none').map(e => e.getBoundingClientRect()).filter(r => r.width > 1 && r.height > 1)
      const badges = vis('[data-util-badge]'), others = vis('.tag, .call, .pop, #demo, #top > *, #foot > *, #story, #card, #impact, #about')
      const cross = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2
      let n = 0
      badges.forEach((b, i) => { for (const o of [...badges.slice(i + 1), ...others]) if (cross(b, o)) n++ })
      return n
    }),
  }
})

await visit('3d_map', '/?t=24&mode=map', { width: 1440, height: 900 }, async p => {
  await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 })
  await p.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector('#load')).opacity) < 0.02, null, { timeout: 5000 }).catch(() => {})
  await p.evaluate(() => { window.__replay.S.play = false; window.__replay.seek(24) })
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))))
  await p.waitForTimeout(250)
  return {
    badgeOverlaps: await p.evaluate(() => {
      const vis = s => [...document.querySelectorAll(s)].filter(e => e.style.display !== 'none' && !e.hidden && getComputedStyle(e).display !== 'none').map(e => e.getBoundingClientRect()).filter(r => r.width > 1 && r.height > 1)
      const badges = vis('[data-util-badge]'), others = vis('.tag, .call, .pop, #demo, #top > *, #foot > *, #story, #card, #impact, #about')
      const cross = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2
      let n = 0
      badges.forEach((b, i) => { for (const o of [...badges.slice(i + 1), ...others]) if (cross(b, o)) n++ })
      return n
    }),
    tagOverlaps: await p.evaluate(() => {
      const tags = [...document.querySelectorAll('.tag')].filter(e => e.style.display !== 'none').map(e => e.getBoundingClientRect())
      const cross = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2
      let n = 0
      tags.forEach((a, i) => { for (const b of tags.slice(i + 1)) if (cross(a, b)) n++ })
      return n
    }),
  }
})

await visit('brief', '/brief.html', { width: 1440, height: 900 }, async p => {
  await p.waitForTimeout(800)
  return { sections: await p.locator('main section, article').count(), linksTo3D: await p.locator('a[href*="/?round="]').count() }
})

await visit('coach', '/coach.html', { width: 1440, height: 900 }, async p => {
  await p.waitForFunction(() => Boolean(window.__coach), null, { timeout: 15000 })
  await p.waitForTimeout(400)
  return {
    findings: await p.locator('#list .f').count(),
    tabs: await p.locator('#evidence [role="tab"]').allTextContents(),
    rounds: await p.evaluate(() => window.__coach.G.rounds.length),
  }
})

await visit('match', '/match.html', { width: 1440, height: 900 }, async p => {
  await p.waitForFunction(() => Boolean(window.__match) || document.querySelectorAll('#old a.old').length > 0, null, { timeout: 15000 })
  if (!(await p.evaluate(() => Boolean(window.__match)))) {
    await p.locator('#old a.old').first().click()
    await p.waitForFunction(() => Boolean(window.__match), null, { timeout: 15000 })
  }
  await p.waitForTimeout(300)
  return {
    rounds: await p.locator('#strip .cols button').count(),
    tabs: await p.locator('#evidence [role="tab"]').allTextContents(),
  }
})

await visit('coach_mobile', '/coach.html', { width: 390, height: 844 }, async p => {
  await p.waitForFunction(() => Boolean(window.__coach), null, { timeout: 15000 })
  await p.waitForTimeout(300)
  return {}
})

await visit('brief_mobile', '/brief.html', { width: 390, height: 844 }, async p => {
  await p.waitForTimeout(600)
  return {}
})

console.log(JSON.stringify(findings, null, 2))
await browser.close()
await server.stop()

const hardFails = findings.filter(f => (f.errors?.length || 0) > 0 || (f.overflow || 0) > 1 || (f.brokenImgs?.length || 0) > 0 || (f.badgeOverlaps || 0) > 0 || (f.tagOverlaps || 0) > 0)
if (hardFails.length) {
  console.error('JUDGE AUDIT FAILURES:', hardFails.length)
  process.exit(1)
}
