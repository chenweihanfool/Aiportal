// 時間之海開啟與切換效能基準腳本（手動執行；不在 CI 內，不動 repo 依賴）。
//
// 執行前先建置 production build：
//   PORT=5000 BASE_PATH=/ pnpm --filter @workspace/gis-portal run build
// 執行：
//   PLAYWRIGHT_MODULE_DIR=… \
//   CHROMIUM_PATH=… \
//   CHROMIUM_ARGS="--use-angle=gl-egl --enable-gpu" \
//   node artifacts/gis-portal/e2e/time-open.e2e.mjs
import { createRequire } from 'node:module'

function loadPlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_MODULE_DIR,
    '/opt/node22/lib/node_modules',
  ].filter(Boolean)
  for (const dir of candidates) {
    for (const pkg of ['playwright', 'playwright-core']) {
      try {
        return createRequire(dir.replace(/\/?$/, '/'))(pkg)
      } catch { /* try next */ }
    }
  }
  throw new Error('找不到 playwright 或 playwright-core，請設定 PLAYWRIGHT_MODULE_DIR')
}

const { chromium } = loadPlaywright()
const { responses, TODAY, server, BASE } = await import('./fixtures/scenes-mock.mjs')

const executablePath = process.env.CHROMIUM_PATH || undefined
const launchArgs = [
  '--no-sandbox',
  ...(process.env.CHROMIUM_ARGS ?? '--use-angle=gl-egl --enable-gpu').split(' ').filter(Boolean),
]
const RUNS = Math.max(1, Number(process.env.RUNS || 5))

const browser = await chromium.launch({ executablePath, args: launchArgs })

const PROBE_INIT = () => {
  const perf = performance
  const mkStats = () => ({
    t0: perf.now(),
    renderer: '',
    parallelExt: false,
    glContexts: 0,
    firstGlMs: null,
    programs: 0,
    compileMs: 0,
    compileStatusMs: 0,
    linkMs: 0,
    linkStatusMs: 0,
    texUploads: 0,
    texUploadMs: 0,
    canvas2dMs: 0,
    getImageDataMs: 0,
    fontReadyAt: null,
    glContextTimes: [],
    apiCalls: [],
  })
  const S = mkStats()
  window.__tp = {
    stats: S,
    reset() {
      const prevRenderer = S.renderer
      const prevParallel = S.parallelExt
      Object.assign(S, mkStats(), { renderer: prevRenderer, parallelExt: prevParallel })
    },
    snapshot() {
      return {
        ...S,
        shaderTotalMs: +(S.compileMs + S.compileStatusMs + S.linkMs + S.linkStatusMs).toFixed(2),
        compileMs: +S.compileMs.toFixed(2),
        compileStatusMs: +S.compileStatusMs.toFixed(2),
        linkMs: +S.linkMs.toFixed(2),
        linkStatusMs: +S.linkStatusMs.toFixed(2),
        texUploadMs: +S.texUploadMs.toFixed(2),
        canvas2dMs: +S.canvas2dMs.toFixed(2),
        getImageDataMs: +S.getImageDataMs.toFixed(2),
        glContextTimes: [...S.glContextTimes],
        apiCalls: S.apiCalls.map((a) => ({ ...a })),
      }
    },
  }

  // WebGL2 instrumentation
  const origGetContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (type, ...args) {
    const t0 = perf.now()
    const ctx = origGetContext.call(this, type, ...args)
    if (type === 'webgl2' && ctx) {
      S.glContexts++
      const rel = +(t0 - S.t0).toFixed(1)
      if (S.firstGlMs === null) S.firstGlMs = rel
      S.glContextTimes.push(rel)
      if (!S.renderer) {
        const ext = ctx.getExtension('WEBGL_debug_renderer_info')
        S.renderer = String(ctx.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : ctx.RENDERER))
        S.parallelExt = Boolean(ctx.getExtension('KHR_parallel_shader_compile'))
      }
    }
    return ctx
  }

  const GL = window.WebGL2RenderingContext?.prototype
  if (GL) {
    const wrap = (name, fn) => {
      const orig = GL[name]
      if (!orig) return
      GL[name] = function (...args) {
        const t0 = perf.now()
        const r = orig.apply(this, args)
        fn(perf.now() - t0, args)
        return r
      }
    }
    wrap('createProgram', () => { S.programs++ })
    wrap('compileShader', (dt) => { S.compileMs += dt })
    wrap('getShaderParameter', (dt, args) => { if (args[1] === 0x8B81) S.compileStatusMs += dt })
    wrap('linkProgram', (dt) => { S.linkMs += dt })
    wrap('getProgramParameter', (dt, args) => { if (args[1] === 0x8B82) S.linkStatusMs += dt })
    wrap('texImage2D', (dt) => { S.texUploads++; S.texUploadMs += dt })
    wrap('generateMipmap', (dt) => { S.texUploadMs += dt })
  }

  const C2D = window.CanvasRenderingContext2D?.prototype
  if (C2D) {
    for (const name of ['fillText', 'measureText']) {
      const orig = C2D[name]
      if (!orig) continue
      C2D[name] = function (...args) {
        const t0 = perf.now()
        const r = orig.apply(this, args)
        S.canvas2dMs += perf.now() - t0
        return r
      }
    }
    const origGetImg = C2D.getImageData
    if (origGetImg) {
      C2D.getImageData = function (...args) {
        const t0 = perf.now()
        const r = origGetImg.apply(this, args)
        const dt = perf.now() - t0
        S.canvas2dMs += dt
        S.getImageDataMs += dt
        return r
      }
    }
  }

  const origFetch = window.fetch
  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.includes('/api/')) {
      const path = new URL(url, location.origin).pathname + new URL(url, location.origin).search
      const rec = { path, startMs: +(perf.now() - S.t0).toFixed(1), endMs: null }
      S.apiCalls.push(rec)
      return origFetch.call(this, input, init).then(
        (res) => { rec.endMs = +(perf.now() - S.t0).toFixed(1); return res },
        (err) => { rec.endMs = +(perf.now() - S.t0).toFixed(1); throw err },
      )
    }
    return origFetch.call(this, input, init)
  }

  document.fonts?.ready.then(() => { S.fontReadyAt = +(perf.now() - S.t0).toFixed(1) }).catch(() => {})
}

function calcWaves(calls, onlyTimeline = false) {
  const list = calls
    .filter((c) => c.endMs !== null && (!onlyTimeline || /hermes-timeline|search\/preview|hermes-ideas|tasks-done|daily-life|hermes-trips/.test(c.path)))
    .sort((a, b) => a.startMs - b.startMs)
  if (list.length === 0) return { count: 0, spanMs: 0, waves: 0 }
  const firstStart = list[0].startMs
  const lastEnd = Math.max(...list.map((c) => c.endMs))
  // 貪婪分波：如果一筆請求的 startMs >= 目前這一波最早完成的 endMs - 5，代表它至少等前面某筆回來才發出
  let waves = 1
  let waveMinEnd = list[0].endMs
  for (let i = 1; i < list.length; i++) {
    const c = list[i]
    if (c.startMs >= waveMinEnd - 5) {
      waves++
      waveMinEnd = c.endMs
    } else {
      waveMinEnd = Math.min(waveMinEnd, c.endMs)
    }
  }
  return { count: list.length, spanMs: +(lastEnd - firstStart).toFixed(1), waves }
}

const median = (arr) => {
  const s = [...arr].filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b)
  if (s.length === 0) return null
  const m = Math.floor(s.length / 2)
  return +(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2).toFixed(1)
}

async function setupPage(apiDelayMs, dpr = 1) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: dpr })
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)
  await page.addInitScript(PROBE_INIT)
  await page.addInitScript(() => localStorage.setItem('portal_unlocked', 'tok'))
  await page.addInitScript((to) => {
    const R = Date, off = to - R.now()
    window.Date = class extends R {
      constructor(...a) { if (a.length) super(...a); else super(R.now() + off) }
      static now() { return R.now() + off }
    }
  }, Date.parse(`${TODAY}T01:00:00Z`))

  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    if (u.origin !== BASE) return route.abort()
    if (!u.pathname.startsWith('/api/')) return route.continue()
    if (apiDelayMs > 0) await new Promise((r) => setTimeout(r, apiDelayMs))
    const x = responses[u.pathname] ?? responses[u.pathname + u.search]
    return route.fulfill({
      status: x === undefined ? 404 : 200,
      contentType: 'application/json',
      body: JSON.stringify(x ?? {}),
    })
  })
  return { ctx, page }
}

/** 等到時間之海的首個完整畫面（.ds-gl 且有可見水上字，且可選地比對標題文字） */
async function waitFirstFullFrame(page, expectNameRe = null) {
  return page.evaluate((reSrc) => new Promise((resolve, reject) => {
    const re = reSrc ? new RegExp(reSrc) : null
    const deadline = performance.now() + 18000
    const check = () => {
      const cv = document.querySelector('.ds-gl')
      const words = cv?.__waterWords?.() ?? []
      const hasWords = words.some((w) => w.kind === 'overview' && w.alpha > 0.4)
      const nameText = (document.querySelector('.ds-name')?.textContent ?? '').replace(/\u2060/g, '')
      const nameOk = !re || re.test(nameText)
      if (cv && hasWords && nameOk) {
        resolve({
          firstFrameMs: +(performance.now() - window.__tp.stats.t0).toFixed(1),
          wordCount: words.filter((w) => w.kind === 'overview' && w.alpha > 0.4).length,
          nameText,
        })
        return
      }
      if (performance.now() > deadline) {
        reject(new Error(`timeout waiting first frame (name=${nameText}, words=${words.length})`))
        return
      }
      requestAnimationFrame(check)
    }
    requestAnimationFrame(check)
  }), expectNameRe ? expectNameRe.source : null)
}

async function getChunkInfo(page) {
  return page.evaluate(() => {
    const entries = performance.getEntriesByType('resource')
    const scene = entries.find((e) => /\/scene-[^/]+\.js/.test(e.name))
    const idx = entries.find((e) => /\/index-[^/]+\.js/.test(e.name))
    return {
      sceneChunkMs: scene ? +(scene.responseEnd - scene.startTime).toFixed(1) : null,
      sceneStartMs: scene ? +scene.startTime.toFixed(1) : null,
      sceneEndMs: scene ? +scene.responseEnd.toFixed(1) : null,
      indexChunkMs: idx ? +(idx.responseEnd - idx.startTime).toFixed(1) : null,
    }
  })
}

async function measureColdOpen(hash, expectRe, apiDelayMs) {
  const { ctx, page } = await setupPage(apiDelayMs)
  try {
    await page.goto(`${BASE}/${hash}`, { waitUntil: 'domcontentloaded' })
    const ff = await waitFirstFullFrame(page, expectRe)
    const snapAtFirst = await page.evaluate(() => window.__tp.snapshot())
    // 再等 900ms 觀察有沒有後續重建 WebGL context 或二次 API 瀑布
    await page.waitForTimeout(900)
    const snapSettled = await page.evaluate(() => window.__tp.snapshot())
    const chunk = await getChunkInfo(page)
    const tlApi = calcWaves(snapSettled.apiCalls, true)
    const allApi = calcWaves(snapSettled.apiCalls, false)
    return {
      renderer: snapSettled.renderer,
      parallelExt: snapSettled.parallelExt,
      firstFrameMs: ff.firstFrameMs,
      firstGlMs: snapAtFirst.firstGlMs,
      chunkMs: chunk.sceneChunkMs,
      apiCount: tlApi.count,
      allApiCount: allApi.count,
      apiSpanMs: tlApi.spanMs,
      waves: tlApi.waves,
      glAtFirst: snapAtFirst.glContexts,
      glSettled: snapSettled.glContexts,
      programs: snapSettled.programs,
      shaderTotalMs: snapSettled.shaderTotalMs,
      compileMs: snapSettled.compileMs,
      compileStatusMs: snapSettled.compileStatusMs,
      linkMs: snapSettled.linkMs,
      linkStatusMs: snapSettled.linkStatusMs,
      texUploads: snapSettled.texUploads,
      texUploadMs: snapSettled.texUploadMs,
      canvas2dMs: snapSettled.canvas2dMs,
      getImageDataMs: snapSettled.getImageDataMs,
    }
  } finally {
    await ctx.close()
  }
}

async function measureWarmAndSwitch(apiDelayMs) {
  const { ctx, page } = await setupPage(apiDelayMs)
  try {
    // 先到 #past（記得什麼），等頁面穩定
    await page.goto(`${BASE}/#past`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1000)

    // 第一次從 #past 進入月報
    await page.evaluate(() => { window.__tp.reset(); location.hash = '#past/timeline/month' })
    const open1 = await waitFirstFullFrame(page, /2026 年 12 月/)
    await page.waitForTimeout(600)
    const snapOpen1 = await page.evaluate(() => window.__tp.snapshot())

    // 回到 #past 再開第二次月報
    await page.evaluate(() => { location.hash = '#past' })
    await page.waitForTimeout(500)
    await page.evaluate(() => { window.__tp.reset(); location.hash = '#past/timeline/month' })
    const open2 = await waitFirstFullFrame(page, /2026 年 12 月/)
    await page.waitForTimeout(600)
    const snapOpen2 = await page.evaluate(() => window.__tp.snapshot())

    // 上一期（2026-11）
    await page.evaluate(() => { window.__tp.reset() })
    await page.locator('[data-testid="day-prev"]').click()
    const prev1 = await waitFirstFullFrame(page, /2026 年 11 月/)
    await page.waitForTimeout(400)
    const snapPrev1 = await page.evaluate(() => window.__tp.snapshot())

    // 下一期（回到 2026-12，看快取效果）
    await page.evaluate(() => { window.__tp.reset() })
    await page.locator('[data-testid="day-next"]').click()
    const next1 = await waitFirstFullFrame(page, /2026 年 12 月/)
    await page.waitForTimeout(400)
    const snapNext1 = await page.evaluate(() => window.__tp.snapshot())

    // 切換層級：月 → 週 → 日 → 季 → 年
    const levelTargets = [
      ['月→週', '一週', /第 52 週/],
      ['週→日', '一日', /12 月 23 日|今天/],
      ['日→季', '一季', /2026 年 Q4/],
      ['季→年', '一年', /2025 年/],
    ]
    const switches = {}
    for (const [label, btnText, re] of levelTargets) {
      await page.evaluate(() => { window.__tp.reset() })
      await page.locator('[data-testid="day-levels"] button', { hasText: btnText }).click()
      const ff = await waitFirstFullFrame(page, re)
      await page.waitForTimeout(400)
      const snap = await page.evaluate(() => window.__tp.snapshot())
      const tlApi = calcWaves(snap.apiCalls, true)
      switches[label] = {
        firstFrameMs: ff.firstFrameMs,
        glContexts: snap.glContexts,
        programs: snap.programs,
        shaderTotalMs: snap.shaderTotalMs,
        texUploadMs: snap.texUploadMs,
        canvas2dMs: snap.canvas2dMs,
        apiCount: tlApi.count,
        apiSpanMs: tlApi.spanMs,
        waves: tlApi.waves,
      }
    }

    const pack = (ff, snap) => {
      const tlApi = calcWaves(snap.apiCalls, true)
      return {
        firstFrameMs: ff.firstFrameMs,
        glContexts: snap.glContexts,
        programs: snap.programs,
        shaderTotalMs: snap.shaderTotalMs,
        texUploadMs: snap.texUploadMs,
        canvas2dMs: snap.canvas2dMs,
        apiCount: tlApi.count,
        apiSpanMs: tlApi.spanMs,
        waves: tlApi.waves,
      }
    }

    return {
      open1: pack(open1, snapOpen1),
      open2: pack(open2, snapOpen2),
      prevMonth: pack(prev1, snapPrev1),
      nextMonth: pack(next1, snapNext1),
      switches,
    }
  } finally {
    await ctx.close()
  }
}

async function measureFps15x() {
  const { ctx, page } = await setupPage(0, 1.5)
  try {
    await page.goto(`${BASE}/#past/timeline/month`, { waitUntil: 'domcontentloaded' })
    await waitFirstFullFrame(page, /2026 年 12 月/)
    await page.waitForTimeout(500)
    const res = await page.evaluate(() => new Promise((resolve) => {
      const deltas = []
      let prev = performance.now()
      const start = prev
      const step = (now) => {
        deltas.push(now - prev)
        prev = now
        if (now - start >= 2000) {
          const avg = deltas.reduce((a, b) => a + b, 0) / deltas.length
          const sorted = [...deltas].sort((a, b) => a - b)
          const p95 = sorted[Math.floor(sorted.length * 0.95)]
          resolve({ fps: +(1000 / avg).toFixed(1), avgFrameMs: +avg.toFixed(2), p95FrameMs: +p95.toFixed(2), frames: deltas.length })
        } else {
          requestAnimationFrame(step)
        }
      }
      requestAnimationFrame(step)
    }))
    return res
  } finally {
    await ctx.close()
  }
}

function summarize(list, keys) {
  const out = {}
  for (const k of keys) out[k] = median(list.map((x) => x[k]))
  return out
}

const COLD_KEYS = [
  'firstFrameMs', 'firstGlMs', 'chunkMs', 'apiCount', 'apiSpanMs', 'waves',
  'glAtFirst', 'glSettled', 'programs', 'shaderTotalMs', 'compileMs',
  'compileStatusMs', 'linkMs', 'linkStatusMs', 'texUploads', 'texUploadMs', 'canvas2dMs',
]
const SW_KEYS = ['firstFrameMs', 'glContexts', 'programs', 'shaderTotalMs', 'texUploadMs', 'canvas2dMs', 'apiCount', 'apiSpanMs', 'waves']

console.log(`=== 時間之海效能基準（每項 ${RUNS} 次取中位數） ===`)
const coldMonth0 = [], coldMonth200 = [], coldDay0 = [], coldDay200 = []
const warm0 = [], warm200 = []

for (let i = 0; i < RUNS; i++) {
  coldMonth0.push(await measureColdOpen('#past/timeline/month', /2026 年 12 月/, 0))
  coldMonth200.push(await measureColdOpen('#past/timeline/month', /2026 年 12 月/, 200))
  coldDay0.push(await measureColdOpen('#past/timeline', /12 月 23 日|今天/, 0))
  coldDay200.push(await measureColdOpen('#past/timeline', /12 月 23 日|今天/, 200))
  warm0.push(await measureWarmAndSwitch(0))
  warm200.push(await measureWarmAndSwitch(200))
}

const fps15 = await measureFps15x()
const gpu = coldMonth0[0]
console.log(`繪圖器: ${gpu.renderer} | KHR_parallel_shader_compile: ${gpu.parallelExt}`)
console.log('\n[冷開月報 0ms API]', JSON.stringify(summarize(coldMonth0, COLD_KEYS)))
console.log('[冷開月報 200ms API]', JSON.stringify(summarize(coldMonth200, COLD_KEYS)))
console.log('[冷開日報 0ms API]', JSON.stringify(summarize(coldDay0, COLD_KEYS)))
console.log('[冷開日報 200ms API]', JSON.stringify(summarize(coldDay200, COLD_KEYS)))

for (const [tag, arr] of [['0ms API', warm0], ['200ms API', warm200]]) {
  console.log(`\n--- 暖開／切換 (${tag}) ---`)
  for (const k of ['open1', 'open2', 'prevMonth', 'nextMonth']) {
    console.log(`  ${k}:`, JSON.stringify(summarize(arr.map((x) => x[k]), SW_KEYS)))
  }
  for (const sw of ['月→週', '週→日', '日→季', '季→年']) {
    console.log(`  ${sw}:`, JSON.stringify(summarize(arr.map((x) => x.switches[sw]), SW_KEYS)))
  }
}
console.log('\n[1.5x 縮放流暢度 (2s)]', JSON.stringify(fps15))

await browser.close()
server.close()
