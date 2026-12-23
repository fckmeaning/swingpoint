// Pass/fail browser test suite for SwingPoint (A1 baseline).
// Runs in Chromium, Chrome or Edge on demo data AND tests empty/error states.
// Usage: node scripts/test.mjs [--url=http://127.0.0.1:5190] [--demo-dir=../repo-codex/demo] [--browser=chromium|chrome|msedge] [--headed]
import { arg, detectDemoDir, ensureServer, flag, launchBrowser, routeDemoData, routeEmptyData } from './browser.mjs'

const VIEWPORTS = [
  [1440, 900],
  [1024, 768],
  [390, 844],
]

const results = []
function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}

async function test(name, fn) {
  const t0 = Date.now()
  try {
    await fn()
    const ms = Date.now() - t0
    results.push({ name, ok: true, ms })
    console.log(`PASS  ${name} (${ms} ms)`)
  } catch (e) {
    const ms = Date.now() - t0
    results.push({ name, ok: false, ms, error: e.message })
    console.error(`FAIL  ${name} (${ms} ms)\n      ${e.message}`)
  }
}

function watchErrors(page, { allow = [] } = {}) {
  const errors = []
  page.on('pageerror', e => {
    if (allow.some(re => re.test(e.message))) return
    errors.push(`pageerror: ${e.message}`)
  })
  page.on('console', m => {
    if (m.type() !== 'error') return
    const txt = m.text()
    if (allow.some(re => re.test(txt))) return
    errors.push(`console.error: ${txt.slice(0, 240)}`)
  })
  return errors
}

const layoutAudit = () => {
  const out = []
  const overflow = document.documentElement.scrollWidth - innerWidth
  if (overflow > 1) out.push(`horizontal overflow ${overflow}px`)
  const ids = ['#top', '#card', '#story', '#impact', '#about', '#foot']
  const parts = (s, e) => (s === '#top' || s === '#foot' ? [...e.children] : [e])
  const boxes = ids
    .map(s => [s, document.querySelector(s)])
    .filter(([, e]) => e && !e.hidden && getComputedStyle(e).display !== 'none')
    .flatMap(([s, e]) => parts(s, e).map(x => [s, x.getBoundingClientRect()]))
    .filter(([, q]) => q.width > 1 && q.height > 1)
  const cross = (q, w) => [
    Math.min(q.right, w.right) - Math.max(q.left, w.left),
    Math.min(q.bottom, w.bottom) - Math.max(q.top, w.top),
  ]
  boxes.forEach(([s, q], i) => {
    if (q.left < -2 || q.top < -2 || q.right > innerWidth + 2 || q.bottom > innerHeight + 2) {
      out.push(`${s} leaves viewport (${Math.round(q.left)},${Math.round(q.top)},${Math.round(q.right)},${Math.round(q.bottom)} vs ${innerWidth}x${innerHeight})`)
    }
    for (const [s2, w] of boxes.slice(i + 1)) {
      const [x, y] = cross(q, w)
      const meant = innerWidth <= 800 && ['#impact', '#about'].includes(s2) && ['#story', '#card'].includes(s)
      if (s !== s2 && !meant && x > 3 && y > 3) out.push(`${s}+${s2} overlap ${x | 0}x${y | 0}`)
    }
  })
  const tags = [...document.querySelectorAll('.tag')]
    .filter(e => e.style.display !== 'none')
    .map(e => e.getBoundingClientRect())
  let tagOverlaps = 0
  tags.forEach((q, i) => tags.slice(i + 1).forEach(w => {
    const [x, y] = cross(q, w)
    if (x > 2 && y > 2) tagOverlaps++
  }))
  if (tagOverlaps) out.push(`${tagOverlaps} player name labels overlap`)
  const badges = [...document.querySelectorAll('[data-util-badge]')]
    .filter(e => e.style.display !== 'none')
    .map(e => e.getBoundingClientRect())
    .filter(r => r.width > 1 && r.height > 1)
  const calls = [...document.querySelectorAll('.call, .pop')]
    .filter(e => e.style.display !== 'none')
    .map(e => e.getBoundingClientRect())
    .filter(r => r.width > 1 && r.height > 1)
  const demo = [...document.querySelectorAll('#demo')]
    .filter(e => !e.hidden && getComputedStyle(e).display !== 'none')
    .map(e => e.getBoundingClientRect())
    .filter(r => r.width > 1 && r.height > 1)
  let badgeOverlaps = 0
  badges.forEach((q, i) => {
    if (q.left < -2 || q.top < -2 || q.right > innerWidth + 2 || q.bottom > innerHeight + 2) badgeOverlaps++
    for (const w of [...badges.slice(i + 1), ...tags, ...calls, ...demo, ...boxes.map(([, r]) => r)]) {
      const [x, y] = cross(q, w)
      if (x > 2 && y > 2) badgeOverlaps++
    }
  })
  if (badgeOverlaps) out.push(`${badgeOverlaps} utility badge overlaps`)
  return out
}

const server = await ensureServer()
const browser = await launchBrowser()
const demoDir = detectDemoDir()
console.log(`SwingPoint browser tests | url=${server.url} | browser=${browser.launchChannel} | demoRoute=${demoDir ?? 'server'}`)

async function openPage(viewport = { width: 1440, height: 900 }, { empty = false, allow = [] } = {}) {
  const page = await browser.newPage({ viewport })
  const errors = watchErrors(page, { allow })
  if (empty) await routeEmptyData(page)
  else if (demoDir) await routeDemoData(page, demoDir)
  return { page, errors }
}

// 1. Empty & error states (work even without demo data)
await test('empty state: 3D round shows fallback when data missing', async () => {
  const { page, errors } = await openPage({ width: 1440, height: 900 }, {
    empty: true,
    allow: [/round not found/i, /Failed to load resource.*404/i],
  })
  try {
    await page.goto(`${server.url}/`, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => /not available|no .*round|error/i.test(document.querySelector('#load')?.textContent || ''), null, { timeout: 10000 })
    const href = await page.getAttribute('#load a', 'href')
    assert(href && href.includes('coach.html'), `expected link to coach.html, got ${href}`)
    assert(errors.length === 0, errors.join('; '))
  } finally {
    await page.close()
  }
})

await test('empty state: coach page shows clean message when data missing', async () => {
  const { page, errors } = await openPage({ width: 1440, height: 900 }, {
    empty: true,
    allow: [/No coach data/i, /Failed to load resource.*404/i],
  })
  try {
    await page.goto(`${server.url}/coach.html`, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => (document.querySelector('#title')?.textContent || '').trim().length > 0, null, { timeout: 10000 })
    const hidden = await page.evaluate(() => document.querySelector('main').hidden)
    assert(hidden, 'expected <main> to be hidden when coach data is missing')
    assert(errors.length === 0, errors.join('; '))
  } finally {
    await page.close()
  }
})

await test('error state: match page handles unknown match id cleanly', async () => {
  const { page, errors } = await openPage({ width: 1440, height: 900 }, {
    empty: true,
    allow: [/Failed to load resource.*404/i],
  })
  try {
    await page.goto(`${server.url}/match.html?id=nonexistent_match_999`, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => !document.querySelector('#start').hidden, null, { timeout: 10000 })
    const scope = await page.textContent('#scope')
    assert(scope && scope.trim().length > 0, 'expected helpful #scope message for missing match')
    assert(errors.length === 0, errors.join('; '))
  } finally {
    await page.close()
  }
})

// Check whether demo data is actually available (either via server or demoDir)
let hasDemo = false
{
  const { page } = await openPage()
  try {
    const ok = await page.evaluate(async url => {
      const r = await fetch(url + '/data/coach.json')
      return r.ok
    }, server.url).catch(() => false)
    if (ok) hasDemo = true
    else {
      await page.goto(`${server.url}/coach.html`, { waitUntil: 'domcontentloaded' })
      hasDemo = await page.waitForFunction(() => Boolean(window.__coach), null, { timeout: 4000 }).then(() => true).catch(() => false)
    }
  } finally {
    await page.close()
  }
}

if (!hasDemo) {
  console.log('SKIP  Demo-data tests (no demo/ data served or found). Pass --demo-dir=<path> or run npm run demo.')
  if (!flag('allow-empty')) {
    results.push({ name: 'demo data availability', ok: false, ms: 0, error: 'Demo data missing; pass --allow-empty to allow empty-only runs' })
  }
} else {
  let firstMatchId = null
  let firstRoundHref = null

  // 2. Error state for bad round id when demo is active
  await test('error state: invalid round id shows fallback error', async () => {
    const { page, errors } = await openPage({ width: 1440, height: 900 }, {
      allow: [/round not found/i, /Failed to load resource.*404/i],
    })
    try {
      await page.goto(`${server.url}/?round=does_not_exist_999`, { waitUntil: 'domcontentloaded' })
      await page.waitForFunction(() => /not available|error/i.test(document.querySelector('#load')?.textContent || ''), null, { timeout: 10000 })
      assert(errors.length === 0, errors.join('; '))
    } finally {
      await page.close()
    }
  })

  // 3. Coach page loads, filters change results, tabs work, finding opens round in 3D
  await test('coach page: loads with no errors, filters change results, and finding opens 3D round', async () => {
    const { page, errors } = await openPage({ width: 1440, height: 900 })
    try {
      await page.goto(`${server.url}/coach.html`)
      await page.waitForFunction(() => Boolean(window.__coach), null, { timeout: 15000 })
      const initial = await page.evaluate(() => ({
        team: window.__coach.F.team,
        title: document.querySelector('#title').textContent,
        scope: document.querySelector('#scope').textContent,
        rounds: window.__coach.G.rounds.length,
        findings: document.querySelectorAll('#list .f').length,
        teams: [...document.querySelectorAll('select[name="team"] option')].map(o => o.value),
      }))
      assert(initial.rounds > 0, 'expected demo coach rounds > 0')
      assert(initial.scope.length > 0, 'expected non-empty #scope')

      // Filter by side = att
      await page.selectOption('select[name="side"]', 'att')
      const afterSide = await page.evaluate(() => ({
        scope: document.querySelector('#scope').textContent,
        rounds: window.__coach.G.rounds.length,
      }))
      assert(afterSide.rounds > 0 && afterSide.rounds < initial.rounds, `expected side filter to reduce rounds (${initial.rounds} -> ${afterSide.rounds})`)
      assert(afterSide.scope !== initial.scope, 'expected #scope to change after side filter')

      // Reset side, switch team if multiple teams exist
      await page.selectOption('select[name="side"]', '')
      if (initial.teams.length > 1) {
        const other = initial.teams.find(t => t !== initial.team)
        await page.selectOption('select[name="team"]', other)
        const afterTeam = await page.evaluate(() => document.querySelector('#title').textContent)
        assert(afterTeam !== initial.title, `expected #title to change when switching team (${initial.title} -> ${afterTeam})`)
        await page.selectOption('select[name="team"]', initial.team)
      }

      // Click through evidence tabs
      for (const tab of await page.locator('#evidence [role="tab"]').all()) {
        await tab.click()
        assert((await tab.getAttribute('aria-selected')) === 'true', 'tab did not become selected')
      }

      // Click a finding card (if present) and verify a 3D round link appears
      const cardCount = await page.locator('#list .f').count()
      if (cardCount > 0) {
        await page.locator('#list .f').first().click()
      }
      firstRoundHref = await page.locator('#rounds a.r').first().getAttribute('href')
      assert(firstRoundHref && firstRoundHref.startsWith('/?round='), `expected 3D round link, got ${firstRoundHref}`)
      assert(errors.length === 0, errors.join('; '))
    } finally {
      await page.close()
    }
  })

  // 4. Finding opens its round in 3D, with zero errors and working back link
  await test('3D round from finding: loads cleanly with back link and renders frames', async () => {
    assert(firstRoundHref, 'no round href captured from coach page')
    const { page, errors } = await openPage({ width: 1440, height: 900 })
    try {
      await page.goto(`${server.url}${firstRoundHref}`)
      await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 })
      await page.waitForTimeout(400)
      const info = await page.evaluate(() => ({
        back: document.querySelector('#back')?.getAttribute('href'),
        frames: window.__replay?.stats?.frames?.length ?? 0,
        canvasW: document.querySelector('#view').clientWidth,
        canvasH: document.querySelector('#view').clientHeight,
        actors: window.__replay?.actors?.size ?? 0,
      }))
      assert(info.back && info.back.includes('coach.html'), `expected #back to link to coach.html, got ${info.back}`)
      assert(info.frames > 0, 'expected 3D renderer to produce frames')
      assert(info.canvasW > 0 && info.canvasH > 0, 'expected non-zero 3D canvas')
      assert(info.actors >= 2, `expected actors loaded, got ${info.actors}`)
      assert(errors.length === 0, errors.join('; '))
    } finally {
      await page.close()
    }
  })

  // 5. 3D intro, play, pause, step (next/prev), modes and panels
  await test('3D controls: intro, play, pause, next/prev step, camera modes and panels work', async () => {
    const { page, errors } = await openPage({ width: 1440, height: 900 })
    try {
      await page.goto(`${server.url}/`)
      await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 })

      // Intro card is visible and fits viewport
      const introOk = await page.evaluate(() => {
        const el = document.querySelector('#intro')
        if (!el || el.hidden) return { ok: false, reason: '#intro hidden' }
        const r = el.getBoundingClientRect()
        const h1 = (document.querySelector('#intro h1')?.textContent || '').trim()
        return {
          ok: h1.length > 0 && r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1,
          reason: `h1="${h1}" rect=${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}`,
        }
      })
      assert(introOk.ok, `intro card check failed: ${introOk.reason}`)

      // Enter round via #watch
      await page.click('#watch')
      await page.waitForFunction(() => document.querySelector('#intro').hidden === true)

      // Ensure playing advances time
      const isPlaying = await page.evaluate(() => window.__replay.S.play)
      if (!isPlaying) await page.click('#play')
      const tStart = await page.evaluate(() => window.__replay.S.t)
      await page.waitForTimeout(450)
      const tAfterPlay = await page.evaluate(() => window.__replay.S.t)
      assert(tAfterPlay > tStart, `expected S.t to advance while playing (${tStart} -> ${tAfterPlay})`)

      // Pause holds time constant
      await page.click('#play')
      const pausedState = await page.evaluate(() => ({ play: window.__replay.S.play, label: document.querySelector('#play').textContent, t: window.__replay.S.t }))
      assert(pausedState.play === false, 'expected S.play to be false after clicking Pause')
      await page.waitForTimeout(350)
      const tWhilePaused = await page.evaluate(() => window.__replay.S.t)
      assert(Math.abs(tWhilePaused - pausedState.t) < 0.01, `expected S.t to stay constant when paused (${pausedState.t} -> ${tWhilePaused})`)

      // Next / Prev step through beats
      await page.evaluate(() => { window.__replay.seek(0); window.__replay.S.play = false })
      await page.click('#next')
      const tNext1 = await page.evaluate(() => window.__replay.S.t)
      await page.click('#next')
      const tNext2 = await page.evaluate(() => window.__replay.S.t)
      assert(tNext2 > tNext1, `expected #next to step forward (${tNext1} -> ${tNext2})`)
      await page.click('#prev')
      const tPrev = await page.evaluate(() => window.__replay.S.t)
      assert(tPrev < tNext2, `expected #prev to step backward (${tNext2} -> ${tPrev})`)

      // Modes & panels
      await page.click('#modes [data-m="map"]')
      assert((await page.evaluate(() => window.__replay.S.mode)) === 'map', 'expected map mode')
      await page.click('#modes [data-m="director"]')
      assert((await page.evaluate(() => window.__replay.S.mode)) === 'director', 'expected director mode')
      await page.click('#who')
      assert((await page.evaluate(() => !document.querySelector('#impact').hidden)), 'expected #impact panel to open')
      await page.click('#info')
      assert((await page.evaluate(() => !document.querySelector('#about').hidden && document.querySelector('#impact').hidden)), 'expected #about panel to replace #impact')
      assert(errors.length === 0, errors.join('; '))
    } finally {
      await page.close()
    }
  })

  // 5b. Utility in 3D (A4), Operator silhouette & Reduced Motion (A5) across maps
  await test('3D utility, Operator & reduced motion: estimated landing renders with zero overlaps', async () => {
    const { page, errors } = await openPage({ width: 1280, height: 720 })
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      // Dynamically find ability rounds across distinct maps + an Operator round
      await page.goto(`${server.url}/coach.html`, { waitUntil: 'domcontentloaded' })
      const probes = await page.evaluate(async () => {
        const ids = await fetch('/data/rounds/index.json').then(r => r.ok ? r.json() : []).catch(() => [])
        const byMap = {}
        let opRound = null
        for (const id of ids.slice(0, 120)) {
          const R = await fetch(`/data/rounds/${id}.json`).then(r => r.ok ? r.json() : null).catch(() => null)
          if (!R) continue
          if (!byMap[R.map]) {
            const ev = R.events?.find(e => e.kind === 'ability' && e.cast && e.to && e.how !== 'hit')
            if (ev) byMap[R.map] = { id, map: R.map, t: ev.t + 0.8 }
          }
          if (!opRound) {
            const op = Object.values(R.players || {}).find(p => (p.items || []).some(i => /operator/i.test(i)))
            if (op) opRound = { id, who: op.name }
          }
          if (Object.keys(byMap).length >= 3 && opRound) break
        }
        return { maps: Object.values(byMap), opRound }
      })
      const list = probes.maps.length ? probes.maps : [{ id: null, map: 'default', t: 20 }]
      let sawEst = false
      for (const probe of list) {
        const url = probe.id ? `${server.url}/?round=${probe.id}&t=${probe.t}&mode=director` : `${server.url}/?t=20&mode=director`
        await page.goto(url)
        await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 })
        await page.waitForTimeout(500)
        await page.evaluate(t => { window.__replay.S.play = false; window.__replay.seek(t) }, probe.t)
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))))
        const est = await page.evaluate(() => [...document.querySelectorAll('[data-util-badge="est"]')].filter(e => e.style.display !== 'none').map(e => e.textContent))
        if (est.some(t => /Est(imated|\.) landing/i.test(t))) sawEst = true
        const hudIssues = await page.evaluate(layoutAudit)
        assert(hudIssues.length === 0, `reduced-motion layout issues on ${probe.map}: ${hudIssues.join('; ')}`)
        // Rapid single-frame scrubbing check (catches 1-frame badge vs .tag/.call race conditions)
        if (probe === list[0]) {
          for (let step = 0; step < 12; step++) {
            const st = Math.max(0, probe.t - 1 + step * 0.4)
            await page.evaluate(t => { window.__replay.seek(t) }, st)
            await page.evaluate(() => new Promise(r => requestAnimationFrame(r)))
            const scrubIssues = await page.evaluate(layoutAudit)
            assert(scrubIssues.length === 0, `rapid-scrub layout issues on ${probe.map} at t=${st.toFixed(1)}: ${scrubIssues.join('; ')}`)
          }
        }
        // Also verify Whole map mode (leader-line .tag columns vs utility badges)
        await page.click('#modes [data-m="map"]')
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))))
        const mapIssues = await page.evaluate(layoutAudit)
        assert(mapIssues.length === 0, `Whole map layout issues on ${probe.map}: ${mapIssues.join('; ')}`)
      }
      if (probes.maps.length) assert(sawEst, 'expected visible "Est. landing" badge on at least one ability round')
      if (probes.opRound) {
        await page.goto(`${server.url}/?round=${probes.opRound.id}&t=10&mode=follow&who=${encodeURIComponent(probes.opRound.who)}`)
        await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 })
        const hasOp = await page.evaluate(() => [...window.__replay.actors.values()].some(a => a.operator && a.rifle.children.length >= 3))
        assert(hasOp, `expected Operator procedural silhouette on ${probes.opRound.id}`)
      }
      assert(errors.length === 0, errors.join('; '))
    } finally {
      await page.close()
    }
  })

  // 6. Match review page loads with no errors, switches teams and tabs
  await test('match page: loads cleanly, opens sample match, switches teams and tabs', async () => {
    const { page, errors } = await openPage({ width: 1440, height: 900 })
    try {
      await page.goto(`${server.url}/match.html`)
      await page.waitForFunction(() => Boolean(window.__match) || document.querySelectorAll('#old a.old').length > 0, null, { timeout: 15000 })
      const alreadyOpen = await page.evaluate(() => Boolean(window.__match))
      if (!alreadyOpen) {
        const href = await page.locator('#old a.old').first().getAttribute('href')
        assert(href && href.includes('id='), `expected match link in #old, got ${href}`)
        firstMatchId = new URLSearchParams(href.split('?')[1]).get('id')
        await page.locator('#old a.old').first().click()
        await page.waitForFunction(() => Boolean(window.__match), null, { timeout: 15000 })
      } else {
        firstMatchId = await page.evaluate(() => window.__match.M.id)
      }
      const cols = await page.locator('#strip .cols button').count()
      assert(cols > 0, 'expected round strip columns on match report')
      const titleBefore = await page.textContent('#title')
      const teamBtns = await page.locator('#teams button').count()
      if (teamBtns >= 2) {
        await page.locator('#teams button').nth(1).click()
        const titleAfter = await page.textContent('#title')
        assert(titleAfter !== titleBefore, 'expected switching team perspective to update #title')
      }
      for (const tab of await page.locator('#evidence [role="tab"]').all()) {
        await tab.click()
        assert((await tab.getAttribute('aria-selected')) === 'true', 'match tab did not become selected')
      }
      assert(errors.length === 0, errors.join('; '))
    } finally {
      await page.close()
    }
  })

  // 7. Layout holds at 1440, 1024 and 390 px across all 3 pages
  for (const [width, height] of VIEWPORTS) {
    await test(`layout ${width}x${height}: coach, match and 3D pages hold with no overflow or collisions`, async () => {
      const { page, errors } = await openPage({ width, height })
      try {
        // Coach page
        await page.goto(`${server.url}/coach.html`)
        await page.waitForFunction(() => Boolean(window.__coach), null, { timeout: 15000 })
        await page.waitForTimeout(200)
        const coachOver = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
        assert(coachOver <= 1, `coach.html horizontal overflow ${coachOver}px at ${width}x${height}`)

        // Match page
        await page.goto(`${server.url}/match.html${firstMatchId ? `?id=${firstMatchId}` : ''}`)
        await page.waitForFunction(() => Boolean(window.__match) || !document.querySelector('#start').hidden, null, { timeout: 15000 })
        await page.waitForTimeout(200)
        const matchOver = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
        assert(matchOver <= 1, `match.html horizontal overflow ${matchOver}px at ${width}x${height}`)

        // Scouting brief page (if present in this branch)
        const briefRes = await page.goto(`${server.url}/brief.html`).catch(() => null)
        if (briefRes && briefRes.status() === 200) {
          await page.waitForTimeout(450)
          const briefOver = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
          assert(briefOver <= 1, `brief.html horizontal overflow ${briefOver}px at ${width}x${height}`)
        }

        // 3D page (intro + active playback at key timestamp)
        await page.goto(`${server.url}/`)
        await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 })
        const introCheck = await page.evaluate(() => {
          const el = document.querySelector('#intro')
          if (!el || el.hidden) return []
          const r = el.getBoundingClientRect()
          const issues = []
          if (r.left < -2 || r.top < -2 || r.right > innerWidth + 2 || r.bottom > innerHeight + 2) {
            issues.push(`#intro leaves viewport (${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)})`)
          }
          return issues
        })
        assert(introCheck.length === 0, `intro layout at ${width}x${height}: ${introCheck.join('; ')}`)

        await page.click('#watch')
        await page.evaluate(() => {
          const { R, seek, S } = window.__replay
          S.play = false
          seek(Math.min(25, R.end * 0.5))
        })
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))))
        const hudIssues = await page.evaluate(layoutAudit)
        assert(hudIssues.length === 0, `3D HUD layout at ${width}x${height}: ${hudIssues.join('; ')}`)
        assert(errors.length === 0, errors.join('; '))
      } finally {
        await page.close()
      }
    })
  }
}

await browser.close()
await server.stop()

const passed = results.filter(r => r.ok).length
const failed = results.filter(r => !r.ok).length
console.log(`\nSummary: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
