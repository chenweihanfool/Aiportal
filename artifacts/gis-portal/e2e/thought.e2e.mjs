// 思想脈絡（#thought，4.12.0）真實瀏覽器驗證（手動執行；不在 CI 內）。假 API、全虛構資料，不碰任何真實服務。
//
// 執行：
//   BASE_PATH=/ PORT=5174 pnpm --filter @workspace/gis-portal run build
//   PLAYWRIGHT_MODULE_DIR=/path/to/node_modules CHROMIUM_PATH=/path/to/chrome node artifacts/gis-portal/e2e/thought.e2e.mjs
// 截圖輸出到 E2E_SHOTS_DIR（預設 /tmp/thought-e2e-shots）。
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
const req = createRequire((process.env.PLAYWRIGHT_MODULE_DIR || '/opt/node22/lib/node_modules') + '/')
let chromium
try { ({ chromium } = req('playwright')) } catch { ({ chromium } = req('playwright-core')) }

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist/public')
const SHOTS = process.env.E2E_SHOTS_DIR || path.join(os.tmpdir(), 'thought-e2e-shots')
fs.mkdirSync(SHOTS, { recursive: true })
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }
const server = http.createServer((rq, res) => {
  const u = new URL(rq.url, 'http://x')
  let p = path.join(DIST, u.pathname === '/' ? 'index.html' : u.pathname)
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, 'index.html')
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(fs.readFileSync(p))
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`
const PWD = 'tok-test'
const results = []
const check = (name, ok, extra = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`) }

// ── 假資料（全部虛構）──
const I = (n) => `IDEA-${String(n).padStart(4, '0')}`
const KEYS = ['A', 'B', 'C', 'D', 'E', 'F']
const SOURCES = KEYS.map((k, i) => ({ k, name: `虛構來源${i + 1}`, d: `虛構的來源說明 ${k}` }))
const OUT = ['land', 'drop', 'open', 'land', 'land']
const IDEAS = Array.from({ length: 24 }, (_, i) => ({
  id: I(i + 1), t: `虛構想法第 ${i + 1} 則`, w: `虛構原因 ${i + 1}`, o: i === 23 ? '?' : KEYS[i % 6], b: OUT[i % 5],
  born: `2026-${String(9 + Math.floor(i / 8)).padStart(2, '0')}-${String(1 + (i % 8) * 3).padStart(2, '0')}`, e: i % 7 === 6 ? null : (i % 5) + 1,
}))
const stat = (xs) => { const land = xs.filter((x) => x.b === 'land').length, drop = xs.filter((x) => x.b === 'drop').length, open = xs.length - land - drop; return { total: xs.length, land, drop, open, rate: land + drop ? Math.round((land * 100) / (land + drop)) : 0 } }
const monthsOf = [...new Set(IDEAS.map((x) => x.born.slice(0, 7)))].sort()
const PAYLOAD = {
  generatedAt: '2026-12-10', updatedAt: '2026-12-09', trackSince: '2026-10-10', sources: SOURCES,
  kpi: { ideas: 24, land: 14, medianDays: 3, sameDay: 4, within5Pct: 80 },
  byOrigin: [...KEYS, '?'].map((k) => ({ k, ...stat(IDEAS.filter((x) => x.o === k)) })),
  byEffort: [1, 2, 3, 4, 5].map((e) => ({ e, ...stat(IDEAS.filter((x) => x.e === e)) })),
  months: monthsOf.map((m) => { const counts = {}; for (const x of IDEAS.filter((y) => y.born.startsWith(m))) counts[x.o] = (counts[x.o] || 0) + 1; return { m, counts } }),
  ideas: IDEAS,
  returns: [{ name: '虛構反覆的念頭', note: '虛構的備註，說明最後是什麼讓它動起來。', chain: [I(1), I(8), I(15)] }],
  moves: [{ k: '追問依據', d: '虛構的動作說明', q: [{ date: '2026-11-02', text: '虛構的第一句原話，沒有任何真實內容。' }, { date: '2026-11-20', text: '虛構的第二句原話。' }] },
    { k: '先小後大', d: '另一個虛構動作', q: [{ date: '2026-11-25', text: '虛構的第三句原話。' }] }],
  repos: [{ name: 'fake-offline-tool', date: '2026-05-18', d: '虛構的單一檔案離線工具', to: '同行' }, { name: 'fake-helper', date: '2026-07-01', d: '虛構的小工具', to: '任何人' }, { name: 'fake-private', date: '2026-08-09', d: '虛構的自用工具', to: '自己' }],
  claims: [{ id: 'c0a1b2c3d', text: '虛構候選句一：先做能自己用的。', ev: '虛構依據一', link: 's4' }, { id: 'cffffffff', text: '虛構候選句二：先問為什麼。', ev: '虛構依據二', link: 's3' },
    { id: 'c11111111', text: '虛構候選句三：重的事要等理由。', ev: '虛構依據三', link: 's2' }],
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, channel: process.env.CHROMIUM_PATH ? undefined : 'chrome', args: ['--no-sandbox'] })
async function open(viewport, { hash = '#thought', feed = { available: true, payload: PAYLOAD }, feedCode = 200, rows = [], failNext = false, wait = '[data-testid="thought-page"]', colorScheme = 'dark' } = {}) {
  const ctx = await browser.newContext({ viewport, colorScheme })
  await ctx.addInitScript((x) => { localStorage.setItem('portal_unlocked', x); localStorage.setItem('home-style', 'classic') }, PWD)
  await ctx.addInitScript(() => { try { localStorage.setItem('hm-layout', 'v3') } catch { /* 略過 */ } })
  const page = await ctx.newPage()
  const errors = [], st = { rows: [...rows], posts: [], failNext }
  page.on('pageerror', (e) => errors.push(String(e.stack || e).slice(0, 500)))
  await page.route('**/api/**', async (route) => {
    const p = new URL(route.request().url()).pathname
    const authed = route.request().headers()['x-admin-password'] === PWD
    const json = (o, code = 200) => route.fulfill({ status: code, contentType: 'application/json', body: JSON.stringify(o) })
    if (p === '/api/sites') return json({ sites: [] })
    if (p === '/api/dashboard') return json({ summaries: [], unlocked: authed })
    if (!authed) return json({ message: 'no' }, 403)
    if (p === '/api/feed/thought-context') return feedCode !== 200 ? json({ message: 'x' }, feedCode) : json(feed)
    if (p === '/api/thought/claims/verdicts') {
      if (route.request().method() === 'POST') {
        const b = JSON.parse(route.request().postData() || '{}')
        st.posts.push(b)
        if (st.failNext) { st.failNext = false; return json({ message: 'boom' }, 500) }
        st.rows.push({ id: st.rows.length + 1, ...b, createdAt: new Date().toISOString() })
        return json({ id: st.rows.length }, 201)
      }
      return json({ verdicts: st.rows })
    }
    return json({}, 404)
  })
  await page.goto(BASE + '/' + hash)
  if (wait) await page.waitForSelector(wait, { timeout: 15000 })
  return { ctx, page, errors, st }
}
const noHScroll = (page) => page.evaluate(() => { const r = document.querySelector('.th-page'); return document.documentElement.scrollWidth <= innerWidth + 1 && (!r || r.scrollWidth <= r.clientWidth + 1) })

try {
  // 桌機：五段渲染與互動
  for (const [w, h, scheme] of [[1280, 900, 'dark'], [1280, 900, 'light']]) {
    const T = `${w} ${scheme}`
    const { ctx, page, errors, st } = await open({ width: w, height: h }, { colorScheme: scheme, rows: [{ id: 1, claimId: 'c0a1b2c3d', verdict: 'no' }, { id: 2, claimId: 'c0a1b2c3d', verdict: 'yes' }, { id: 3, claimId: 'cffffffff', verdict: 'no' }] })
    await page.waitForSelector('[data-testid="th-claim"]')
    const secs = await page.locator('[data-testid^="th-sec-"]').count()
    check(`${T}：五段都渲染`, secs === 5, String(secs))
    check(`${T}：月份長條、6 張來源卡`, (await page.locator('[data-testid="th-months"] .th-mcol').count()) === monthsOf.length && (await page.locator('[data-testid="th-src-card"]').count()) === 6)
    check(`${T}：KPI 四格、依來源 7 列、依費力度 5 列`, (await page.locator('[data-testid="th-kpi"] .th-kpi').count()) === 4 && (await page.locator('[data-testid="th-by-origin"] .th-row').count()) === 7 && (await page.locator('[data-testid="th-by-effort"] .th-row').count()) === 5)
    check(`${T}：KPI 直接顯示 payload 的數字`, /^14/.test(await page.locator('[data-testid="th-kpi"] .th-kpi').nth(1).innerText()) && /3 天/.test(await page.locator('[data-testid="th-kpi"]').innerText()))
    check(`${T}：反覆回來、思考動作、公開作品都有`, (await page.locator('[data-testid="th-returns"] .th-n').count()) === 3 && (await page.locator('[data-testid="th-move"]').count()) === 2 && (await page.locator('[data-testid="th-repo"]').count()) === 3)
    check(`${T}：④ 看得出來的事由 repos 計數組句`, /公開 3 個專案，2 個是給別人用的，其中 1 個是地政／測量同行/.test(await page.locator('[data-testid="th-repo-finds"]').innerText()))
    // 點來源卡出清單
    check(`${T}：來源清單一開始收著`, (await page.locator('[data-testid="th-src-list"]').count()) === 0)
    await page.locator('[data-testid="th-src-card"][data-k="A"]').click()
    const nA = IDEAS.filter((x) => x.o === 'A').length
    check(`${T}：點來源卡出清單（${nA} 則）`, (await page.locator('[data-testid="th-src-item"]').count()) === nA && /虛構想法第/.test(await page.locator('[data-testid="th-src-list"]').innerText()))
    await page.locator('[data-testid="th-src-card"][data-k="A"]').click()
    check(`${T}：再點一次收起`, (await page.locator('[data-testid="th-src-list"]').count()) === 0)
    // 已判的候選句：以最後一筆為準
    const c1 = page.locator('[data-testid="th-claim"][data-id="c0a1b2c3d"]'), c2 = page.locator('[data-testid="th-claim"][data-id="cffffffff"]'), c3 = page.locator('[data-testid="th-claim"][data-id="c11111111"]')
    check(`${T}：載入時用 GET 判決決定狀態（同一句取最後一筆）`, (await c1.getAttribute('data-state')) === 'yes' && (await c2.getAttribute('data-state')) === 'no' && (await c3.getAttribute('data-state')) === 'pending')
    check(`${T}：已判的顯示已收下／已退回且按鈕停用`, /已收下/.test(await c1.innerText()) && /已退回/.test(await c2.innerText()) && (await c1.locator('[data-testid="th-yes"]').isDisabled()) && (await c2.locator('[data-testid="th-no"]').isDisabled()))
    check(`${T}：未判的按鈕可按`, (await c3.locator('[data-testid="th-yes"]').isEnabled()) && (await c3.locator('[data-testid="th-no"]').isEnabled()))
    // 按 ✓
    await c3.locator('[data-testid="th-yes"]').click()
    await page.waitForFunction(() => document.querySelector('[data-id="c11111111"]')?.getAttribute('data-state') === 'yes')
    check(`${T}：按 ✓ 送出正確 body、按鈕停用、顯示已收下`, st.posts.length === 1 && JSON.stringify(st.posts[0]) === JSON.stringify({ claimId: 'c11111111', verdict: 'yes' })
      && (await c3.locator('[data-testid="th-yes"]').isDisabled()) && (await c3.locator('[data-testid="th-no"]').isDisabled()) && /已收下/.test(await c3.innerText()), JSON.stringify(st.posts))
    await page.screenshot({ path: path.join(SHOTS, `thought-${w}-${scheme}.png`), fullPage: false })
    check(`${T}：沒有頁面錯誤`, errors.length === 0, errors.join(' | '))
    await ctx.close()
  }

  // 送出失敗：可再按
  {
    const { ctx, page, st } = await open({ width: 1280, height: 900 }, { failNext: true })
    const c = page.locator('[data-testid="th-claim"][data-id="cffffffff"]')
    await c.locator('[data-testid="th-no"]').click()
    await page.waitForSelector('[data-id="cffffffff"] .th-fail')
    check('送出失敗：顯示提示、狀態仍是未判、按鈕可再按', (await c.getAttribute('data-state')) === 'pending' && (await c.locator('[data-testid="th-no"]').isEnabled()))
    await c.locator('[data-testid="th-no"]').click()
    await page.waitForFunction(() => document.querySelector('[data-id="cffffffff"]')?.getAttribute('data-state') === 'no')
    check('送出失敗：再按一次成功，共送 2 次、body 正確', st.posts.length === 2 && st.posts.every((b) => b.claimId === 'cffffffff' && b.verdict === 'no'))
    await ctx.close()
  }

  // 手機寬度：無橫捲
  for (const scheme of ['dark', 'light']) {
    const { ctx, page, errors } = await open({ width: 375, height: 800 }, { colorScheme: scheme })
    await page.waitForSelector('[data-testid="th-claim"]')
    check(`375 ${scheme}：無橫向捲軸`, await noHScroll(page))
    await page.locator('[data-testid="th-src-card"][data-k="B"]').click()
    check(`375 ${scheme}：展開來源清單後仍無橫向捲軸`, await noHScroll(page))
    await page.screenshot({ path: path.join(SHOTS, `thought-375-${scheme}.png`), fullPage: false })
    check(`375 ${scheme}：沒有頁面錯誤`, errors.length === 0, errors.join(' | '))
    await ctx.close()
  }

  // 沒有資料：available:false／404／500 都只顯示一行「還沒有資料」
  for (const [label, o] of [['available:false', { feed: { available: false, payload: null } }], ['404', { feedCode: 404 }], ['500', { feedCode: 500 }], ['payload 壞掉', { feed: { available: true, payload: { hello: 1 } } }]]) {
    const { ctx, page, errors } = await open({ width: 1280, height: 800 }, { ...o, wait: '[data-testid="th-empty"]' })
    check(`沒有資料（${label}）：顯示「還沒有資料」、沒有五段、沒有錯誤`, /還沒有資料/.test(await page.locator('[data-testid="th-empty"]').innerText()) && (await page.locator('[data-testid^="th-sec-"]').count()) === 0 && errors.length === 0, errors.join(' | '))
    await ctx.close()
  }

  // 回到原頁：從首頁帶 aiFrom 進來，左上角出現「‹ 回到 首頁」，按了回到首頁
  {
    const { ctx, page } = await open({ width: 1280, height: 800 }, { hash: '', wait: null })
    await page.waitForTimeout(800)
    await page.evaluate(() => { const a = document.createElement('a'); a.href = '#thought'; a.id = 'x-to-thought'; a.textContent = 'go'; a.style.cssText = 'position:fixed;top:0;left:0;z-index:9999'; document.body.appendChild(a) })
    await page.locator('#x-to-thought').click()
    await page.waitForSelector('[data-testid="thought-page"]')
    const back = page.locator('[data-testid="back-origin"]')
    check('站內跳進 #thought：有「‹ 回到 首頁」', (await back.count()) === 1 && /回到 首頁/.test(await back.innerText()))
    await back.click()
    await page.waitForFunction(() => location.hash === '' || location.hash === '#')
    check('按「回到」回到首頁（#thought 頁消失）', (await page.locator('[data-testid="thought-page"]').count()) === 0)
    await ctx.close()
  }
} finally {
  await browser.close()
  server.close()
}
const bad = results.filter((r) => !r.ok)
console.log(`\n${results.length - bad.length}/${results.length} 通過${bad.length ? `；失敗：${bad.map((b) => b.name).join('、')}` : ''}`)
process.exit(bad.length ? 1 : 0)
