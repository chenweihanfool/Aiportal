// 想法地圖（#ideas，4.1.0）真實瀏覽器驗證（手動執行；不在 CI 內）。假 API、假資料，不碰任何真實服務。
//
// 執行：
//   BASE_PATH=/ PORT=5174 pnpm --filter @workspace/gis-portal run build
//   PLAYWRIGHT_MODULE_DIR=/path/to/node_modules CHROMIUM_PATH=/path/to/chrome node artifacts/gis-portal/e2e/ideas.e2e.mjs
// 截圖輸出到 E2E_SHOTS_DIR（預設 /tmp/ideas-e2e-shots）。
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
const { chromium } = createRequire((process.env.PLAYWRIGHT_MODULE_DIR || '/opt/node22/lib/node_modules') + '/')('playwright')

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist/public')
const SHOTS = process.env.E2E_SHOTS_DIR || '/tmp/ideas-e2e-shots'
fs.mkdirSync(SHOTS, { recursive: true })
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x')
  let p = path.join(DIST, u.pathname === '/' ? 'index.html' : u.pathname)
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, 'index.html')
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(fs.readFileSync(p))
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`
const PWD = 'tok-test'
const results = []
const check = (name, ok, extra = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`) }

// ── 假資料：3 條脈絡、40 則、主線一條 8 步的鏈＋跳欄＋呼應＋否決 ──
const I = (n) => `IDEA-${String(n).padStart(4, '0')}`
const DAYS = ['2026-01-05', '2026-01-12', '2026-03-02', '2026-06-22', '2026-10-05', '2026-10-06', '2026-10-12', '2026-10-19', '2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23']
const STATUS = ['done', 'done', 'new', 'shelved', 'done']
const IDEAS = Array.from({ length: 40 }, (_, i) => {
  const day = DAYS[Math.min(DAYS.length - 1, Math.floor(i / 3.2))], n = i + 1
  return { id: I(n), title: `虛構想法第 ${n} 則：把一件事講清楚再往下做`, category: '系統', dimension: null, source: '我', why: `虛構原因 ${n}，用來看版面換行會不會壞。`, value: 3, effort: 2, status: STATUS[i % 5],
    bornAt: `${day}T${String(8 + (i % 10)).padStart(2, '0')}:00:00+08:00`, lastMentioned: `${day}T08:00:00+08:00`, mentions: 1, backfill: false, days: [day],
    history: [{ status: 'new', at: `${day}T08:00:00+08:00` }], score: STATUS[i % 5] === 'new' ? 9 : null, scoreWhy: [], weakBoost: false }
})
const IDEAS_BODY = { available: true, generatedAt: '2026-11-29', receivedAt: new Date().toISOString(), weakest: null, ideas: IDEAS, top: [I(3)], weeks: [], mind: null, mindCombined: null, mindShadow: [] }
let k = 0
const L = (a, b, kind = 'grow', over = {}) => ({ id: `R-${(++k).toString(16).padStart(8, '0')}`, a: I(a), b: I(b), kind, text: `虛構理由 ${a} 到 ${b}`, src: 'ai', status: 'proposed', since: '2026-11-29', ...over })
const MAP = {
  generatedAt: '2026-11-29', threads: [{ id: 'kb', name: '知識庫' }, { id: 'fit', name: '運動' }, { id: 'life', name: '人生' }],
  places: IDEAS.slice(0, 38).map((x, i) => ({ idea: x.id, thread: ['kb', 'fit', 'life'][i % 3] })),
  links: [L(1, 5), L(5, 9), L(9, 14), L(14, 20), L(20, 26), L(26, 32), L(32, 37), L(9, 20, 'fork', { src: 'rec' }), L(20, 38), L(20, 22, 'replace'), L(20, 31, 'echo'), L(20, 11, 'echo'), L(18, 20, 'grow', { status: 'rejected' }), L(25, 33), L(33, 34), L(25, 34)],
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, channel: process.env.CHROMIUM_PATH ? undefined : 'chrome', args: ['--no-sandbox'] })
async function open(viewport, { hash = '#ideas', unlocked = true, colorScheme = 'dark', map = MAP, ideas = IDEAS_BODY, mapCode = 200, latest = false, wait = '[data-testid="idea-map"]' } = {}) {
  const ctx = await browser.newContext({ viewport, colorScheme })
  if (unlocked) await ctx.addInitScript((x) => { localStorage.setItem('portal_unlocked', x); localStorage.setItem('home-style', 'classic') }, PWD)
  await ctx.addInitScript(() => { try { localStorage.setItem('hm-layout', 'v3') } catch { /* 略過 */ } })
  const page = await ctx.newPage()
  const errors = [], st = { rows: [], posts: [], failNext: false }
  page.on('pageerror', (e) => errors.push(String(e.stack || e).slice(0, 500)))
  await page.route('**/api/**', async (route) => {
    const p = new URL(route.request().url()).pathname
    const authed = route.request().headers()['x-admin-password'] === PWD
    const json = (o, code = 200) => route.fulfill({ status: code, contentType: 'application/json', body: JSON.stringify(o) })
    if (p === '/api/sites') return json({ sites: [] })
    if (p === '/api/dashboard') return json({ summaries: [], unlocked: authed })
    if (!authed) return json({ message: 'no' }, 403)
    if (p === '/api/hermes-ideas') return ideas ? json(ideas) : json({ message: 'boom' }, 500)
    if (p === '/api/feed/idea-map') return mapCode !== 200 ? json({ message: 'x' }, mapCode) : json({ available: true, payload: map })
    if (p === '/api/insights/weave/verdicts') {
      if (route.request().method() === 'POST') {
        const b = JSON.parse(route.request().postData() || '{}')
        st.posts.push(b)
        if (st.failNext) { st.failNext = false; return json({ message: 'boom' }, 500) }
        st.rows.push({ id: st.rows.length + 1, ...b, createdAt: new Date().toISOString() })
        return json({ id: st.rows.length }, 201)
      }
      return json({ verdicts: st.rows })
    }
    if (p === '/api/insights') return json({ total: 0, thisMonth: 0, clusters: [], insights: [] })
    if (p === '/api/happiness/history') return json({ history: [] })
    return json({}, 404)
  })
  await page.goto(BASE + '/' + hash)
  if (wait) await page.waitForSelector(wait, { timeout: 15000 })
  if (latest) await page.locator('[data-testid="im-latest"]').click()
  return { ctx, page, errors, st }
}
const noHScroll = (page) => page.evaluate(() => { const r = document.querySelector('.im-page'); return document.documentElement.scrollWidth <= innerWidth + 1 && (!r || r.scrollWidth <= r.clientWidth + 1) })
const hashOf = (page) => page.evaluate(() => location.hash)
/** 每條線取樣點，不得落在「不是兩端」的卡片裡（線不可藏在卡片後面） */
const wiresThroughCards = (page) => page.evaluate(() => {
  let bad = 0
  for (const svg of document.querySelectorAll('.im-wires')) {
    const o = svg.getBoundingClientRect()
    const cards = [...svg.parentElement.querySelectorAll('[data-card]')].map((e) => e.getBoundingClientRect())
    for (const p of svg.querySelectorAll('path')) {
      const n = p.getTotalLength()
      const hit = new Set()
      for (let i = 1; i < 60; i++) {
        const q = p.getPointAtLength((n * i) / 60), x = q.x + o.left, y = q.y + o.top
        cards.forEach((c, j) => { if (x > c.left + 4 && x < c.right - 4 && y > c.top + 3 && y < c.bottom - 3) hit.add(j) })
      }
      if (hit.size > 0) bad++
    }
  }
  return bad
})

try {
  for (const [w, h, scheme] of [[1920, 1000, 'dark'], [1280, 800, 'light']]) {
    const T = `${w} ${scheme}`
    const { ctx, page, errors, st } = await open({ width: w, height: h }, { colorScheme: scheme })
    const act = page.locator('[data-testid="is-active"]')
    check(`${T}：第一屏只列進行中 8 則、全部收著`, (await act.locator('[data-idea]').count()) === 8 && (await page.locator('.is-detail').count()) === 0 && /8 則/.test(await act.locator('.is-head').innerText()), await act.locator('.is-head').innerText())
    check(`${T}：已完成／封存與統計收著、關聯圖沒展開`, (await page.locator('[data-testid="is-archive"] [data-idea]').count()) === 0 && (await page.locator('[data-testid="idea-dashboard"]').count()) === 0 && (await page.locator('.im-stage').count()) === 0)
    check(`${T}：標題列寫已完成 24、封存 8`, /已完成 24・封存 8/.test(await page.locator('[data-testid="is-archive"]').innerText()), await page.locator('[data-testid="is-archive"]').innerText())
    await page.screenshot({ path: path.join(SHOTS, `home-${w}-${scheme}.png`) })
    await page.locator('[data-testid="im-latest"]').click(); await page.waitForSelector('[data-testid="im-week"]'); await page.waitForTimeout(150)
    check(`${T}：看最近一週、週欄 12 個、圓點 40 顆`, /11\/23–11\/29 這週長出 \d+ 則/.test(await page.locator('[data-testid="im-week"] h2').innerText()) && (await page.locator('.im-dot').count()) === 40, String(await page.locator('.im-wk').count()))
    check(`${T}：長空白壓縮成 ⋯`, (await page.locator('.im-brk').count()) >= 2)
    check(`${T}：沒有自動播放按鈕`, (await page.getByText('看它長出來').count()) === 0)
    await page.locator('[data-testid="im-prev"]').click()
    check(`${T}：前一週按鈕改網址`, /^#ideas\/w\/2026-11-16$/.test(await hashOf(page)), await hashOf(page))
    await page.keyboard.press('ArrowRight')
    check(`${T}：→ 鍵到後一週`, /2026-11-23/.test(await hashOf(page)))
    await page.locator('[data-week="2026-10-19"]').click()
    check(`${T}：點週欄`, /10\/19–10\/25/.test(await page.locator('[data-testid="im-week"] h2').innerText()))
    await page.waitForTimeout(150)
    check(`${T}：週檢視有畫連線且沒有穿過卡片`, (await page.locator('[data-testid="im-week"] .im-wires path').count()) > 0 && (await wiresThroughCards(page)) === 0)
    const axisH = await page.locator('.im-axis').evaluate((e) => e.clientHeight)
    await page.locator(`.im-dot[data-id="${I(20)}"]`).click()
    await page.waitForSelector('[data-testid="im-idea"]')
    check(`${T}：點圓點到想法檢視、軸高不變、有弧線`, (await hashOf(page)) === `#ideas/${I(20)}` && (await page.locator('.im-axis').evaluate((e) => e.clientHeight)) === axisH && (await page.locator('.im-arc').count()) > 3)
    check(`${T}：預設前後兩步，可展開`, /展開整支（還有 \d+ 則）/.test(await page.locator('[data-testid="im-full"]').innerText()))
    const nWires = await page.locator('[data-testid="im-idea"] .im-wires path').count()
    check(`${T}：有畫連線、線沒有穿過卡片（兩步）`, nWires >= 6 && (await wiresThroughCards(page)) === 0, `${nWires} 條`)
    await page.screenshot({ path: path.join(SHOTS, `idea-${w}-${scheme}.png`) })
    await page.locator('[data-testid="im-full"]').click(); await page.waitForTimeout(200)
    check(`${T}：展開整支後線更多、沒有穿過卡片`, (await page.locator('[data-testid="im-idea"] .im-wires path').count()) > nWires && (await wiresThroughCards(page)) === 0, String(await wiresThroughCards(page)))
    const eb = await page.locator('[data-testid="im-echo"]').boundingBox()
    await page.locator('.im-scroll').evaluate((e) => { e.scrollLeft = 0 }); await page.waitForTimeout(100)
    const eb2 = await page.locator('[data-testid="im-echo"]').boundingBox()
    check(`${T}：橫移時呼應卡不動`, Math.abs(eb.x - eb2.x) < 1 && (await page.locator('[data-testid="im-echo"] .im-card').count()) === 2)
    check(`${T}：沒有整頁橫向捲動`, await noHScroll(page))
    // 沿著走
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(100)
    const h1 = await hashOf(page)
    check(`${T}：→ 鍵到下一步`, h1 !== `#ideas/${I(20)}` && h1.startsWith('#ideas/IDEA-'), h1)
    await page.locator('[data-testid="im-detail"] input').first().focus()
    await page.keyboard.press('ArrowLeft')
    check(`${T}：輸入框裡的 ← 不攔`, (await hashOf(page)) === h1)
    await page.evaluate(() => document.activeElement.blur())
    await page.keyboard.press('Escape'); await page.waitForTimeout(100)
    check(`${T}：Esc 回週檢視`, /^#ideas\/w\//.test(await hashOf(page)))
    // ✓／✕
    await page.goto(BASE + '/#ideas/' + I(20)); await page.waitForSelector('[data-testid="im-idea"]')
    const me = page.locator('[data-me="true"]')
    const n0 = await me.locator('.im-note').count()
    await me.locator('[data-v="ok"]').first().click()
    check(`${T}：✓ 送出 ok 並標已確認`, st.posts.at(-1).verdict === 'ok' && /已確認/.test(await me.locator('.im-note').first().innerText()))
    await me.locator('[data-v="no"]').first().click(); await page.waitForTimeout(150)
    check(`${T}：✕ 後不再畫、列在已否決`, st.posts.at(-1).verdict === 'no' && (await page.locator('[data-me="true"] .im-note').count()) === n0 - 1 && /已否決的關聯 2 條/.test(await page.locator('[data-testid="im-dropped"] summary').innerText()))
    await page.locator('[data-testid="im-dropped"] summary').click()
    for (let i = 0; i < 2; i++) { await page.locator('[data-testid="im-dropped"] li button').first().click(); await page.waitForTimeout(150) }
    check(`${T}：復原兩條（含 feed 就是 rejected 的）都送 undo 並畫回來`, st.posts.slice(-2).every((p) => p.verdict === 'undo') && (await page.locator('[data-testid="im-dropped"]').count()) === 0 && (await page.locator('[data-me="true"] .im-note').count()) === n0 + 1, JSON.stringify(st.posts.slice(-2)))
    st.failNext = true
    await page.locator('[data-me="true"] [data-v="ok"]').first().click()
    await page.waitForSelector('.im-retry')
    await page.locator('.im-retry').first().click(); await page.waitForTimeout(150)
    check(`${T}：送出失敗可重試`, (await page.locator('.im-retry').count()) === 0 && st.posts.at(-1).verdict === 'ok')
    // 狀態按鈕與清單
    check(`${T}：想法檢視有狀態按鈕與生命線`, (await page.locator('[data-testid="im-detail"] .bd-idea-copy button').count()) > 0 && (await page.locator('[data-testid="im-detail"] [data-testid="idea-lifeline"]').count()) === 1)
    await page.locator('[data-testid="is-stats"] .is-tg').click()
    check(`${T}：統計與說明有儀表、散佈圖、優先分公式`, (await page.locator('[data-testid="is-stats"] [data-testid="idea-dashboard"]').count()) === 1 && (await page.locator('[data-testid="is-stats"] [data-testid="idea-scatter-box"]').count()) === 1 && /優先分＝/.test(await page.locator('[data-testid="is-stats"]').innerText()))
    await page.locator('[data-testid="is-stats"] .is-tg').click()
    await page.goto(BASE + '/#ideas'); await page.waitForSelector('[data-testid="is-archive"]')
    await page.locator('[data-testid="is-archive"] .is-tg').click()
    check(`${T}：翻舊的一次 20 則、可再看`, (await page.locator('[data-testid="is-archive"] [data-idea]').count()) === 20 && /再看 4 則/.test(await page.locator('[data-testid="is-more"]').innerText()))
    await page.locator('[data-testid="is-more"]').click(); await page.locator('[data-tab="archived"]').click()
    check(`${T}：切到封存 8 則`, (await page.locator('[data-testid="is-archive"] [data-idea]').count()) === 8)
    const row = page.locator('[data-testid="is-archive"] [data-idea]').last()
    await row.locator('.is-row').click(); await row.locator('[data-testid="idea-on-map"]').scrollIntoViewIfNeeded()
    const top0 = await page.locator('.im-page').evaluate((e) => e.scrollTop)
    await row.locator('[data-testid="idea-on-map"]').click(); await page.waitForTimeout(250)
    const mapY = await page.locator('[data-testid="is-map"]').boundingBox()
    check(`${T}：清單「看來龍去脈」捲回地圖`, mapY.y > -60 && mapY.y < h * 0.4 && top0 > 300, `${Math.round(mapY.y)} ${top0}`)
    await page.goBack(); await page.waitForTimeout(400)
    check(`${T}：上一頁回到清單原位`, Math.abs((await page.locator('.im-page').evaluate((e) => e.scrollTop)) - top0) < 30, `${top0} vs ${await page.locator('.im-page').evaluate((e) => e.scrollTop)}`)
    check(`${T}：回來後還在封存、那列還開著`, (await page.locator('[data-tab="archived"]').getAttribute('aria-pressed')) === 'true' && (await page.locator('[data-testid="is-archive"] .is-detail').count()) === 1)
    // 收起關聯圖回到原位
    await row.locator('[data-testid="idea-on-map"]').click(); await page.waitForSelector('[data-testid="im-idea"]'); await page.locator('[data-testid="im-fold"]').click(); await page.waitForTimeout(500)
    check(`${T}：收起關聯圖回到清單原位`, (await hashOf(page)) === '#ideas' && (await page.locator('.im-stage').count()) === 0 && Math.abs((await page.locator('.im-page').evaluate((e) => e.scrollTop)) - top0) < 30)
    // 搜尋查得到已完成與封存
    await page.locator('[data-testid="idea-search"]').fill('第 9 則')
    check(`${T}：搜尋查得到封存的`, (await page.locator(`[data-testid="is-search"] [data-idea="${I(9)}"]`).count()) === 1 && (await page.locator('[data-testid="idea-map"]').count()) === 0)
    await page.locator(`[data-idea="${I(9)}"] .is-row`).click(); await page.locator('[data-testid="idea-on-map"]').click(); await page.waitForSelector('[data-testid="im-idea"]')
    check(`${T}：從搜尋結果看來龍去脈，搜尋清空`, (await page.locator('[data-testid="idea-search"]').inputValue()) === '')
    await page.goBack(); await page.waitForSelector('[data-testid="is-search"]')
    check(`${T}：上一頁回到搜尋結果`, (await page.locator('[data-testid="idea-search"]').inputValue()) === '第 9 則')
    // 時間軸置頂
    await page.goto(BASE + '/#ideas/' + I(20)); await page.waitForSelector('[data-testid="im-idea"]'); await page.waitForTimeout(200)
    await page.locator('.im-page').evaluate((e) => { e.scrollTop = document.querySelector('[data-testid="idea-map"]').offsetTop + 120 }); await page.waitForTimeout(100)
    const ay = await page.locator('.im-axis').boundingBox()
    check(`${T}：捲動後時間軸仍在最上面`, ay.y >= -1 && ay.y < 10, String(ay.y))
    // 脈絡
    await page.goto(BASE + '/#ideas'); await page.waitForSelector('[data-testid="im-latest"]'); await page.locator('[data-testid="im-latest"]').click(); await page.waitForSelector('[data-testid="im-week"]')
    await page.locator('[data-testid="im-chips-open"]').click()
    await page.locator('[data-thread="life"]').click()
    check(`${T}：脈絡篩選標示、其他圓點變淡`, /只看人生/.test(await page.locator('[data-testid="im-week"]').innerText()) && (await page.locator('.im-dot[data-dim="true"]').count()) > 20)
    let clicks = 0; while (clicks < 20 && await page.locator('[data-testid="im-prev"]').isEnabled()) { await page.locator('[data-testid="im-prev"]').click(); clicks++; if (!/這週長出 [1-9]/.test(await page.locator('[data-testid="im-week"] h2').innerText())) { clicks = 99; break } }
    check(`${T}：篩選時換週不會停在空週`, clicks > 2 && clicks < 20, String(clicks))
    await page.locator('[data-testid="m-btn-hermes"]').click(); await page.waitForTimeout(150)
    const hc = await hashOf(page)
    await page.evaluate(() => document.activeElement.blur())
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft')
    check(`${T}：對話面板開著時方向鍵不切頁`, (await page.locator('[data-testid="chat-dock"]').isVisible()) && (await hashOf(page)) === hc)
    await page.locator('[aria-label="收起對話"]').click()
    await page.screenshot({ path: path.join(SHOTS, `week-${w}-${scheme}.png`) })
    check(`${T}：沒有頁面錯誤`, errors.length === 0, errors.join(' | '))
    await ctx.close()
  }

  for (const w of [390, 360]) {
    const T = `手機 ${w}`
    const { ctx, page, errors } = await open({ width: w, height: 844 })
    check(`${T}：第一屏沒有橫向捲動`, await noHScroll(page))
    await page.screenshot({ path: path.join(SHOTS, `home-${w}.png`), fullPage: true })
    await page.locator('[data-testid="im-latest"]').click(); await page.locator('[data-testid="im-chips-open"]').click(); await page.waitForTimeout(150)
    check(`${T}：週檢視沒有整頁橫向捲動、脈絡單行`, (await noHScroll(page)) && (await page.locator('.im-chips').evaluate((e) => e.clientHeight)) < 48)
    check(`${T}：時間軸停在最新一週`, await page.evaluate(() => { const b = document.querySelector('.im-axis').getBoundingClientRect(), c = document.querySelector('.im-wk[data-cur="true"]').getBoundingClientRect(); return c.left >= b.left - 2 && c.right <= b.right + 30 }))
    await page.goto(BASE + '/#ideas/' + I(20)); await page.waitForSelector('[data-testid="im-idea"]')
    await page.locator('[data-testid="im-full"]').click(); await page.waitForTimeout(150)
    check(`${T}：展開整支也沒有橫向溢出、有「往前 1 步／這一則」`, (await noHScroll(page)) && /往前 1 步/.test(await page.evaluate(() => [...document.querySelectorAll('.im-col')].map((e) => getComputedStyle(e, '::before').content).join(' '))) )
    await page.screenshot({ path: path.join(SHOTS, `mobile-${w}.png`) })
    check(`${T}：沒有頁面錯誤`, errors.length === 0, errors.join(' | '))
    await ctx.close()
  }

  // 沒有 feed、feed 失敗、想法失敗、未登入、不存在的編號
  for (const [code, name] of [[404, '沒有 feed'], [500, 'feed 失敗']]) {
    const { ctx, page, errors } = await open({ width: 1280, height: 800 }, { mapCode: code, latest: true })
    check(`${name}：時間軸與卡片照列、0 條關聯、不報錯`, (await page.locator('.im-dot').count()) === 40 && (await page.locator('[data-testid="im-lone"] .im-card').count()) > 0 && /0 條關聯/.test(await page.locator('[data-testid="im-count"]').innerText()) && errors.length === 0, errors.join(' | '))
    if (code === 500) check(`${name}：有提示一句`, (await page.getByText('關聯暫時讀不到').count()) === 1)
    await ctx.close()
  }
  {
    const { ctx, page } = await open({ width: 1280, height: 800 }, { ideas: null, wait: '.im-note-box' })
    check('想法庫讀取失敗：有重試', (await page.getByRole('button', { name: '重試' }).count()) >= 1); await ctx.close()
  }
  {
    const { ctx, page } = await open({ width: 1280, height: 800 }, { hash: '#ideas/IDEA-9999' })
    check('不存在的編號：提示並看最近一週', /找不到 IDEA-9999/.test(await page.locator('.im-stage').innerText())); await ctx.close()
  }
  // 首頁 → 想法地圖 → 回到首頁
  {
    const { ctx, page, errors } = await open({ width: 1440, height: 900 }, { hash: '', wait: '.st-home' })
    await page.locator('[data-testid="st-shortcuts"] a', { hasText: '想法庫' }).click()
    await page.waitForSelector('[data-testid="idea-map"]')
    await page.locator(`.im-dot[data-id="${I(26)}"]`).click(); await page.waitForSelector('[data-testid="im-idea"]')
    check('想法檢視的回到鈕寫「想法庫」', /回到 想法庫/.test(await page.locator('[data-testid="back-origin"]').innerText()), await page.locator('[data-testid="back-origin"]').innerText())
    await page.locator('[data-testid="back-origin"]').click(); await page.waitForSelector('[data-testid="im-idea"]', { state: 'detached' })
    check('再按回到首頁', /回到 首頁/.test(await page.locator('[data-testid="back-origin"]').innerText()))
    await page.locator('[data-testid="back-origin"]').click(); await page.waitForSelector('.st-home')
    check('首頁沒有頁面錯誤', errors.length === 0, errors.join(' | '))
    await ctx.close()
  }
} finally {
  await browser.close(); server.close()
}
const bad = results.filter((r) => !r.ok)
console.log(`\n${results.length - bad.length}/${results.length} 通過`)
if (bad.length) { console.log(bad.map((b) => '  ✗ ' + b.name).join('\n')); process.exitCode = 1 }
