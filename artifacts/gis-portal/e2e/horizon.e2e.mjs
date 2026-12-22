// 立體首頁「山海日蝕」（5.6.0）真實瀏覽器驗證（手動執行，不在 CI）。假 API、全虛構資料。
//   BASE_PATH=/ pnpm --filter @workspace/gis-portal run build
//   PLAYWRIGHT_MODULE_DIR=… CHROMIUM_PATH=… node artifacts/gis-portal/e2e/horizon.e2e.mjs
// 要有顯示卡加速（預設參數走 EGL）；純軟體繪圖時首頁本來就會退回原本的樣子，只剩 E2E_ONLY=software 那組能跑。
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
const SHOTS = process.env.E2E_SHOTS_DIR || path.join(os.tmpdir(), 'horizon-e2e-shots')
fs.mkdirSync(SHOTS, { recursive: true })
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }
const server = http.createServer((rq, res) => {
  const u = new URL(rq.url, 'http://x')
  let p = path.join(DIST, u.pathname === '/' ? 'index.html' : u.pathname)
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, 'index.html')
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' })
  res.end(fs.readFileSync(p))
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`
const results = []
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`) }

// ── 虛構資料：108 天歷史，12/01～12/04 整段沒有紀錄；身體 10 月前沒有紀錄 ──
const TODAY = '2026-12-22'
const at = (n) => new Date(Date.parse(`${TODAY}T00:00:00Z`) - n * 86400000).toISOString().slice(0, 10)
const KEYS = ['lifeFreedom', 'fitness', 'calm', 'mind', 'social', 'travel']
const HISTORY = Array.from({ length: 108 }, (_, j) => 107 - j).filter((n) => !(at(n) >= '2026-12-01' && at(n) <= '2026-12-04')).map((n) => ({
  date: at(n), displayedScore: Math.round(70 + 6 * Math.sin(n / 9)), formula: 'v4',
  components: Object.fromEntries(KEYS.map((k, i) => [k, k === 'fitness' && at(n) < '2026-10-15' ? null : Math.round(66 + i * 3 + 9 * Math.sin(n / (7 + i) + i * 2))])),
}))
const HHI = { subsystemId: 'hhi', status: 'ok', fetchedAt: `${TODAY}T00:50:00Z`, data: { displayedScore: 78, happinessIndex: 78, lifeFreedomScore: 81, fitnessHabitScore: 76, calmScore: 68, mindScore: 84, socialScore: 70, travelScore: 74, weights: {} } }
const insight = (id, date, text) => ({ id, date, time: '09:00', text, provenance: 'quote', cluster: 'c1', thread: '節奏', relation: 'new', parent: null, links: { people: [], ideas: [{ id: 'IDEA-0001', title: '早晨保留時段', mentioned: true }], topics: [] } })
const day = (date, o) => ({ date, socialPeople: 0, socialNames: [], newPlaces: [], trip: null, workouts: [], works: [], insights: [], coreNames: [], reconnected: [], ...o })
const hits = [
  { kind: 'insight', id: 'INS-2026-12-18-a1b2c3d4', title: '先保住早上，再談效率', snippet: '早上那兩個小時沒被切開', date: '2026-12-18' },
  { kind: 'diary', id: '2026-12-12', title: '早上運動，下午精神好', snippet: '連續第三天', date: '2026-12-12' },
  { kind: 'case', id: '圖資系統更新', title: '圖資系統更新', snippet: '早上開會', date: '2026-11-20' },
  { kind: 'concept', id: '深度工作', title: '深度工作', snippet: '整段時間', date: null },
]
const responses = {
  '/api/sites': { sites: [] }, '/api/dashboard': { summaries: [HHI], unlocked: true }, '/api/auth/status': { authenticated: true, email: 'test@example.com' },
  '/api/happiness/history': { history: HISTORY },
  '/api/insights': { total: 2, thisMonth: 2, clusters: [{ id: 'c1', name: '節奏', count: 2 }], insights: [insight('INS-2026-12-18-a1b2c3d4', '2026-12-18', '先保住早上，再談效率。'), insight('INS-2026-11-10-a1b2c3d5', '2026-11-10', '<img src=x onerror=alert(1)>慢下來才看得到路')] },
  '/api/goals': { goals: [{ id: 1, code: 'G-01', title: '把時間自主權拉回自己手上', detail: '', status: 'active', dims: ['calm'], createdAt: '2026-11-20T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z', checkpoints: [], links: [], titleHistory: [], alignment: { angle: -14, band: 'drift', parts: { dims: -0.2, ideas: null, checkpoints: null, evidence: 0.3 }, note: '' } }] },
  '/api/goals/verdicts': { verdicts: [] },
  '/api/feed/goal-ai': { available: true, payload: { generatedAt: `${TODAY}T00:00:00Z`, goals: [{ code: 'G-01', proposals: [], evidence: [
    { date: '2026-12-20', stance: 'aligned', dim: 'calm', text: '例會改成隔週一次', source: 'diary' }, { date: '2026-12-08', stance: 'aligned', dim: 'calm', text: '關掉手機的工作通知', source: 'diary' }, { date: '2026-12-15', stance: 'drift', dim: 'mind', text: '臨時會議又切掉下午', source: 'diary' },
  ] }] } },
  '/api/daily-life': { days: [day('2026-12-19', { workouts: ['慢跑'] }), day('2026-12-13', { coreNames: ['阿明'], reconnected: ['阿明'] }), day('2026-12-05', { works: [{ title: '虛構電影', stars: 5 }] })] },
  '/api/feed/insight-views': { available: true, payload: { generatedAt: `${TODAY}T00:00:00Z`, basis: { insights: 2, used: 2 }, faces: [{ id: 'V1', name: '時間觀', sub: '', state: '成熟', claim: '把最清醒的時段留給能累積的作品，而不是被雜訊切割。', rounds: [{ date: '2026-11-01', act: '立', text: '留給作品', why: '', ev: [], by: '' }], tension: { title: '', text: '', ev: [] }, principles: [], ev: [], proposal: null }], thin: [], notView: [], unassigned: [], lastRun: null } },
  '/api/feed/companion': { available: true, payload: { computedAt: `${TODAY}T00:58:00Z`, date: TODAY, onThisDay: [], quietPeople: [{ name: '阿明', lastDate: '2026-10-01', daysQuiet: 82, events: 3, lastEvent: '一起吃拉麵' }], socialDays: [] } },
  '/api/feed/hermes-reports': { available: true, payload: { reports: [{ key: 'tomorrow', title: '明日報告', date: '2026-12-23', bodyMd: '📋 優先任務\n1. 整理欄位對照｜入口網｜到期 12/23', createdAt: `${TODAY}T00:30:00Z` }] } },
  '/api/hermes-trips': { available: true, receivedAt: null, trips: [] },
  '/api/hermes-ideas': { available: true, ideas: [], top: [] },
  '/api/hermes-graph': { available: true, computedAt: `${TODAY}T00:00:00Z`, graph: { people: [], events: [{ id: 'E1', date: '2026-11-11', title: '跟阿明走山', status: null, tags: [], case: null }], cases: [], objects: [], edges: [], caseEdges: [], objectEdges: [], personRelations: [], hubNarratives: [], hubAssessments: [] } },
  '/api/board/pipeline': { stages: [] }, '/api/board/status': { pushers: [] }, '/api/hermes-usage': { models: [], balance: null },
  '/api/search/preview': { kind: 'insight', id: 'x', title: '先保住早上，再談效率', one: '早上沒被切開，一整天都不一樣。', points: ['效率是後面的事'], related: [{ kind: 'topic', id: 'focus', title: '專注' }], source: '日記', bodyMd: null },
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', ...(process.env.CHROMIUM_ARGS || '--use-angle=gl-egl --ignore-gpu-blocklist --enable-gpu').split(' ')] })
let live = null // 失敗時截這一頁
/** 畫面有沒有壞掉：大片死白或天空全黑＝著色器算出無效數值（DOM 檢查看不出來） */
async function looksAlive(page) {
  const b64 = (await page.screenshot()).toString('base64')
  return page.evaluate(async (b) => {
    const img = new Image(); img.src = `data:image/png;base64,${b}`; await img.decode()
    const c = document.createElement('canvas'); c.width = 144; c.height = 90
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, 144, 90)
    const d = g.getImageData(0, 0, 144, 90).data; let white = 0, black = 0, sky = 0
    for (let y = 0; y < 90; y++) for (let x = 0; x < 144; x++) { const i = (y * 144 + x) * 4, m = Math.max(d[i], d[i + 1], d[i + 2]); if (Math.min(d[i], d[i + 1], d[i + 2]) > 215) white++; if (y > 10 && y < 38) { sky++; if (m < 4) black++ } }
    const r = { white: +(white / 12960).toFixed(3), blackSky: +(black / sky).toFixed(3) }
    return { ok: r.white < 0.12 && r.blackSky < 0.5, ...r }
  }, b64)
}
const HOME = '[data-testid="horizon-home"][data-ready="true"]'
async function open(viewport, { init, over = {}, media, on = browser } = {}) {
  const ctx = await on.newContext({ viewport, ...(media ?? {}), hasTouch: viewport.width < 700 })
  await ctx.addInitScript(() => localStorage.setItem('portal_unlocked', 'tok-test'))
  if (init) await ctx.addInitScript(init)
  const page = await ctx.newPage(), errors = [], seen = []
  live = page
  page.on('pageerror', (e) => errors.push(e.message))
  await page.clock.setFixedTime(new Date(`${TODAY}T01:00:00Z`))
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url()), p = u.pathname
    if (u.origin !== BASE) return process.env.E2E_FONTS ? route.continue() : route.abort()
    if (!p.startsWith('/api/')) return route.continue()
    seen.push(p + u.search)
    const json = (b, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) })
    if (p in over) return over[p] === null ? json({ error: 'boom' }, 500) : json(over[p])
    if (p === '/api/search') {
      const q = u.searchParams.get('q')
      if (q === '壞掉') return json({}, 500)
      const list = q === '早上' ? hits : []
      return json({ q, total: list.length, tookMs: 2, groups: list.map((h) => ({ kind: h.kind, count: 1, items: [h] })), best: list[0] ?? null, facets: { months: [] } })
    }
    return p in responses ? json(responses[p]) : json({}, 404)
  })
  await page.goto(BASE + '/')
  return { ctx, page, errors, seen }
}
const ready = (page) => page.waitForSelector(HOME, { timeout: 30000 })
const setDay = (page, v) => page.locator('[data-testid="hsk-day"]').evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })) }, v)
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 || document.getElementById('meridian-scroll').scrollWidth > innerWidth + 1)
const only = process.env.E2E_ONLY?.split(',')
const part = async (name, fn) => { if (!only || only.includes(name)) { try { await fn() } catch (e) { await live?.screenshot({ path: path.join(SHOTS, `fail-${name}.png`) }).catch(() => {}); console.log(await live?.evaluate(() => [location.hash, document.getElementById('meridian-scroll')?.scrollTop, document.querySelector('.hsk-tags')?.style.cssText, document.querySelector('.hsk-disc')?.style.cssText].join(' ; ')).catch(() => '')); check(`${name} 跑完`, false, e.message.split('\n')[0]) } } }

await part('home', async () => {
  const { ctx, page, errors } = await open({ width: 1440, height: 900 })
  await ready(page)
  const T = (id) => page.locator(`[data-testid="${id}"]`)
  await page.waitForFunction(() => [...document.querySelectorAll('.hsk-word')].some((e) => e.style.visibility !== 'hidden'), null, { timeout: 30000 })
  await page.waitForTimeout(2500)
  await page.screenshot({ path: path.join(SHOTS, 'home-1440.png') })
  check('大數字＝今天的幸福指數', (await T('home-hhi-score').textContent()) === '78')
  const nWords = await page.locator('.hsk-word').count()
  check('海面有今天的事（1～3 則）', nWords >= 1 && nWords <= 3, String(nWords))
  check('六個面向標籤都有分數', (await page.locator('.hsk-dim b').allTextContents()).join() === '81,76,68,84,70,74')
  check('日蝕寫著目標與遠近', /時間自主權.*偏了一點/.test((await T('hsk-disc').textContent()) ?? ''), await T('hsk-disc').textContent())
  check('無橫向溢出', !(await wide(page)))

  await page.locator('.hsk-word').first().click()
  check('點海面文字開卡片', await T('hsk-card').isVisible())
  await page.keyboard.press('Escape')
  check('Esc 關卡片', (await T('hsk-card').count()) === 0)

  // 沒有紀錄的那幾天（12/02 是第 69 天）
  await setDay(page, 69)
  await page.waitForTimeout(300)
  check('沒有紀錄的日子不寫分數', (await T('home-hhi-score').textContent()) === '' && /沒有分數/.test((await T('home-hhi-open').textContent()) ?? '') && /沒有紀錄/.test((await T('hsk-out').textContent()) ?? ''))
  check('面向標籤也是空的', (await page.locator('.hsk-dim b').allTextContents()).every((x) => x === '—'))
  check('過去的日子不寫目標遠近', /只有今天/.test((await T('hsk-disc').textContent()) ?? '') || !(await T('hsk-disc').isVisible()))
  await setDay(page, 47) // 11/10
  await page.waitForFunction(() => [...document.querySelectorAll('.hsk-word')].some((e) => e.textContent.includes('走山') && e.style.visibility !== 'hidden'), null, { timeout: 15000 })
  await page.waitForTimeout(1200)
  await page.screenshot({ path: path.join(SHOTS, 'past-1440.png') })
  check('拖到過去浮出那幾天的事', (await page.locator('.hsk-word').count()) === 2)
  await page.locator('.hsk-word', { hasText: '<img' }).click()
  check('卡片把資料當純文字（不執行標籤）', (await T('hsk-card').locator('img').count()) === 0 && ((await T('hsk-card').textContent()) ?? '').includes('<img'))
  await page.keyboard.press('Escape')
  await page.locator('.hsk-link', { hasText: '翻開' }).click()
  await page.waitForSelector('.bd-drawer', { timeout: 5000 })
  check('翻開那一天', ((await page.locator('.bd-drawer-title').textContent()) ?? '').includes('2026-11-10'))
  await page.keyboard.press('Escape')
  await setDay(page, 89)

  // 爬山
  await page.locator('.hsk-dim', { hasText: '從容' }).click()
  await page.waitForTimeout(2500)
  await page.screenshot({ path: path.join(SHOTS, 'climb-1440.png') })
  const climb = (await T('hsk-card').textContent()) ?? ''
  check('爬山卡：最高最低、有紀錄天數、光點', /從容/.test(climb) && /最高在/.test(climb) && /86 天/.test(climb) && /例會改成隔週一次/.test(climb), climb.slice(0, 90))
  await T('hsk-card').locator('button', { hasText: '例會改成隔週一次' }).click()
  check('走到那一天', /12 月 20 日/.test((await T('hsk-out').textContent()) ?? ''), await T('hsk-out').textContent())
  await page.keyboard.press('Escape')
  check('Esc 下山', (await page.locator('.hsk-climbing').count()) === 0)
  // 直接點山（畫面左側的稜線）
  await setDay(page, 89); await page.waitForTimeout(2500)
  let hitRidge = false
  for (const [x, y] of [[620, 470], [560, 480], [700, 440], [640, 520], [500, 500], [760, 420], [820, 400]]) {
    await page.mouse.move(x, y); await page.waitForTimeout(200); await page.mouse.click(x, y)
    if (await page.locator('.hsk-climbing').count()) { hitRidge = true; break }
  }
  check('直接點山脊也能爬', hitRidge)
  await page.keyboard.press('Escape')

  // 抽屜與下方
  await T('home-hhi-open').click()
  await page.waitForSelector('.bd-drawer', { timeout: 5000 })
  check('點數字開幸福指數明細，標籤層收起', await page.evaluate(() => getComputedStyle(document.querySelector('.hsk-tags')).display === 'none'))
  await page.keyboard.press('Control+k')
  await page.waitForTimeout(600)
  check('抽屜開著按 Ctrl+K：開疊在上面的完整搜尋，海不在後面偷開', (await page.locator('.hsk-at-sea').count()) === 0 && await page.evaluate(() => [...document.querySelectorAll('input[placeholder^="找人"]')].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === e })))
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  if (await page.locator('.bd-drawer').count()) await page.keyboard.press('Escape')
  await page.evaluate(() => { const s = document.getElementById('meridian-scroll'); s.scrollTop = s.scrollHeight })
  await page.waitForTimeout(1200)
  await page.screenshot({ path: path.join(SHOTS, 'body-1440.png') })
  await T('home-brief-open').click()
  await page.waitForSelector('.bd-drawer', { timeout: 5000 })
  check('明日報告打得開', ((await page.locator('.bd-drawer').textContent()) ?? '').includes('整理欄位對照'))
  await page.keyboard.press('Escape')
  await T('hsk-save').check()
  check('省電記在這台裝置', (await page.evaluate(() => localStorage.getItem('horizon-power'))) === 'save')
  await T('hsk-classic').click()
  await page.waitForSelector('[data-testid="meridian-home"]', { timeout: 5000 })
  check('換回原本的首頁，3D 拆乾淨', (await page.locator('.hsk-gl').count()) === 0 && (await page.evaluate(() => localStorage.getItem('home-style'))) === 'classic')
  await T('home-to-horizon').click(); await ready(page)
  check('再換成立體首頁', true)
  // 日蝕會跟著鏡頭微微飄，不等它靜止，直接用滑鼠點它的中心
  await page.waitForFunction(() => { const e = document.querySelector('.hsk-disc'); return e && e.style.visibility !== 'hidden' && e.offsetWidth > 100 && e.parentElement.style.opacity === '1' }, null, { timeout: 20000 })
  const disc = await T('hsk-disc').boundingBox()
  await page.mouse.move(disc.x + disc.width / 2, disc.y + disc.height / 2); await page.waitForTimeout(1500)
  await page.screenshot({ path: path.join(SHOTS, 'disc-1440.png') })
  const now = await T('hsk-disc').boundingBox()
  await page.mouse.click(now.x + now.width / 2, now.y + now.height / 2)
  await page.waitForFunction(() => location.hash === '#goal/G-01', null, { timeout: 5000 })
  await page.waitForTimeout(500)
  check('日蝕進目標頁，畫布跟著離開', (await page.locator('.hsk-gl').count()) === 0)
  await page.goBack(); await ready(page)
  check('上一頁回到立體首頁', true)
  check('無 JS 錯誤', errors.length === 0, errors.join(' | '))
  await ctx.close()
})

await part('search', async () => {
  const { ctx, page, errors, seen } = await open({ width: 1440, height: 900 })
  await ready(page)
  const T = (id) => page.locator(`[data-testid="${id}"]`)
  await page.keyboard.press('Control+k')
  await T('hsk-find').waitFor({ timeout: 5000 })
  check('Ctrl+K 打開知識海，不開浮層', (await page.locator('[data-testid="m-omni-modal"]').count()) === 0 && await T('hsk-find').evaluate((e) => e === document.activeElement))
  await T('hsk-find').fill('早上')
  await page.waitForFunction(() => document.querySelectorAll('.hsk-word').length === 4 && [...document.querySelectorAll('.hsk-word')].every((e) => e.style.visibility !== 'hidden'), null, { timeout: 20000 })
  await page.waitForTimeout(2500)
  await page.screenshot({ path: path.join(SHOTS, 'sea-1440.png') })
  check('結果浮上來 4 則、有說明', /找到 4 則/.test((await T('hsk-find-status').textContent()) ?? ''))
  await page.locator('.hsk-word', { hasText: '先保住早上' }).click()
  await page.waitForFunction(() => document.querySelector('[data-testid="hsk-card"]')?.textContent.includes('一整天都不一樣'), null, { timeout: 5000 })
  check('點結果開預覽、有關聯、記了搜尋', ((await T('hsk-card').textContent()) ?? '').includes('知識：專注') && seen.some((x) => x.startsWith('/api/search/log')))
  await page.screenshot({ path: path.join(SHOTS, 'sea-card-1440.png') })
  await page.keyboard.press('Escape')
  await T('hsk-find').focus(); await page.keyboard.press('Enter')
  await T('hsk-card').waitFor({ timeout: 5000 })
  await page.keyboard.press('Escape'); await page.waitForTimeout(200)
  check('Enter 看完結果按 Esc，焦點回到搜尋框', await T('hsk-find').evaluate((e) => e === document.activeElement))
  await T('hsk-find').fill('沒有這個')
  await page.waitForFunction(() => document.querySelector('[data-testid="hsk-find-status"]')?.textContent.includes('海裡沒有'), null, { timeout: 5000 })
  check('查無結果有說明', true)
  await T('hsk-find').fill('壞掉')
  await page.waitForFunction(() => document.querySelector('[data-testid="hsk-find-status"]')?.textContent.includes('沒有回應'), null, { timeout: 5000 })
  check('搜尋失敗有說明', true)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  check('Esc 回首頁', (await T('hsk-find').count()) === 0 && (await T('hsk-day').count()) === 1)
  await T('m-btn-omni').click()
  await T('hsk-find').fill('早上')
  await page.locator('button', { hasText: '用清單看全部' }).click()
  await page.waitForSelector('[data-testid="m-omni-modal"]', { timeout: 5000 })
  check('轉到完整搜尋並帶著詞', (await page.locator('[data-testid="m-omni-modal"] input').first().inputValue()) === '早上')
  await page.keyboard.press('Escape'); await page.waitForTimeout(200)
  await page.keyboard.press('Control+k')
  await T('hsk-find').fill('>')
  await page.waitForSelector('[data-testid="m-omni-modal"]', { timeout: 5000 })
  check('打 > 轉到指令', true)
  check('無 JS 錯誤', errors.length === 0, errors.join(' | '))
  await ctx.close()
})

await part('mobile', async () => {
  const { ctx, page, errors } = await open({ width: 390, height: 844 })
  await ready(page); await page.waitForTimeout(5000)
  await page.screenshot({ path: path.join(SHOTS, 'home-390.png') })
  check('390 無橫向溢出', !(await wide(page)))
  const clear = await page.evaluate(() => document.querySelector('.hsk-scrub').getBoundingClientRect().bottom <= document.querySelector('.mobile-rail').getBoundingClientRect().top + 1)
  check('390 時間軸沒被底欄蓋住', clear)
  await page.evaluate(() => { document.getElementById('meridian-scroll').scrollTop = 800 }); await page.waitForTimeout(800)
  await page.screenshot({ path: path.join(SHOTS, 'body-390.png') })
  await page.locator('.hsk-dims button', { hasText: '從容' }).click(); await page.waitForTimeout(3000)
  await page.screenshot({ path: path.join(SHOTS, 'climb-390.png') })
  const over = await page.evaluate(() => { const a = document.querySelector('.hsk-card').getBoundingClientRect(), b = document.querySelector('.hsk-scrub').getBoundingClientRect(); return a.bottom <= b.top + 1 })
  check('390 爬山卡沒蓋住時間軸', over)
  await page.locator('[data-testid="m-btn-omni"]').click()
  await page.locator('[data-testid="hsk-find"]').fill('早上'); await page.waitForTimeout(5000)
  await page.screenshot({ path: path.join(SHOTS, 'sea-390.png') })
  check('390 搜尋浮出結果', (await page.locator('.hsk-word').count()) === 4)
  check('390 無 JS 錯誤', errors.length === 0, errors.join(' | '))
  await ctx.close()
})

await part('fallback', async () => {
  const noGl = await open({ width: 1440, height: 900 }, { init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return k === 'webgl2' ? null : g.call(this, k, ...a) } } })
  await noGl.page.waitForSelector('[data-testid="meridian-home"]', { timeout: 20000 })
  check('沒有 WebGL2：退回原本的首頁並說明', await noGl.page.locator('[data-testid="horizon-broken"]').isVisible() && (await noGl.page.evaluate(() => localStorage.getItem('home-style'))) === null && noGl.errors.length === 0)
  await noGl.ctx.close()
  const lost = await open({ width: 1440, height: 900 })
  await ready(lost.page)
  await lost.page.evaluate(() => document.querySelector('.hsk-gl').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
  await lost.page.waitForSelector('[data-testid="meridian-home"]', { timeout: 10000 })
  check('顯示卡掉線：退回原本的首頁', lost.errors.length === 0, lost.errors.join(' | '))
  await lost.ctx.close()
  const bad = await open({ width: 1440, height: 900 }, { over: { '/api/happiness/history': null, '/api/dashboard': { summaries: [], unlocked: true } } })
  await bad.page.waitForSelector('[data-testid="meridian-home"]', { timeout: 20000 })
  check('歷史讀不到：用原本的首頁', bad.errors.length === 0)
  const half = await open({ width: 1440, height: 900 }, { over: { '/api/happiness/history': null } })
  await half.page.waitForSelector('[data-testid="meridian-home"]', { timeout: 20000 })
  check('只有歷史讀不到、今天有分數：也用原本的首頁', (await half.page.locator('.hsk').count()) === 0 && half.errors.length === 0)
  await half.ctx.close()
  await bad.ctx.close()
  const thin = await open({ width: 1440, height: 900 }, { over: { '/api/goals': { goals: [] }, '/api/feed/goal-ai': { available: false }, '/api/insights': null, '/api/hermes-graph': null, '/api/daily-life': null, '/api/happiness/history': { history: HISTORY.slice(-3) } } })
  await ready(thin.page); await thin.page.waitForTimeout(3000)
  await thin.page.screenshot({ path: path.join(SHOTS, 'thin-1440.png') })
  check('只有 3 天資料、沒目標、其他來源壞掉也不崩', /還沒有目標/.test((await thin.page.locator('[data-testid="hsk-disc"]').textContent()) ?? '') && thin.errors.length === 0, thin.errors.join(' | '))
  const alive = await looksAlive(thin.page)
  check('沒有目標時畫面正常（不死白、天空不全黑）', alive.ok, JSON.stringify(alive))
  await thin.ctx.close()
  for (const n of [0, 1, 2, 3]) {
    const feed = responses['/api/feed/goal-ai'], few = structuredClone(feed)
    few.payload.goals[0].evidence = few.payload.goals[0].evidence.slice(0, n)
    const p = await open({ width: 1440, height: 900 }, { over: { '/api/feed/goal-ai': few } })
    await ready(p.page); await p.page.waitForTimeout(3000)
    const a = await looksAlive(p.page)
    check(`目標只有 ${n} 件證據時畫面正常`, a.ok, JSON.stringify(a))
    await p.ctx.close()
  }
  const still = await open({ width: 1440, height: 900 }, { media: { reducedMotion: 'reduce' } })
  await ready(still.page); await still.page.waitForTimeout(1500)
  await still.page.screenshot({ path: path.join(SHOTS, 'still-1440.png') })
  check('減少動態：直接到位、可用', (await still.page.locator('.hsk-word').count()) >= 1 && still.errors.length === 0)
  await still.ctx.close()
})

await part('labels', async () => {
  for (const [w, h] of [[1280, 720], [1440, 900], [1920, 1080]]) {
    const { page, ctx } = await open({ width: w, height: h })
    await ready(page); await page.waitForTimeout(2500)
    const bad = []; let shown = 0, none = 0
    for (const d of [89, 86, 80, 75, 70, 67, 60, 49, 45, 30, 15, 0]) {
      await page.locator('[data-testid="hsk-day"]').fill(String(d)); await page.waitForTimeout(1300)
      const r = await page.evaluate(() => {
        const box = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom] }
        const text = [...document.querySelectorAll('.hsk-score > span, .hsk h1 span, .hsk-say p, .hsk-scrub output, .hsk-scrub input')].map(box)
        const dims = [...document.querySelectorAll('.hsk-dim')].filter((e) => getComputedStyle(e).visibility === 'visible' && getComputedStyle(e).display !== 'none').map((e) => ({ t: e.textContent, b: box(e) }))
        const hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] - 1 && a[3] > b[1] + 1
        return { n: dims.length, bad: dims.flatMap((x, i) => [...(text.some((q) => hit(x.b, q)) ? [`${x.t}壓到文字`] : []), ...dims.slice(i + 1).filter((y) => hit(x.b, y.b)).map((y) => `${x.t}疊${y.t}`)]) }
      })
      // 有資料的面向一個都不能少（分數以下方沒紀錄的「—」為準）
      const have = await page.evaluate(() => [...document.querySelectorAll('.hsk-dim b')].filter((e) => e.textContent !== '—').length)
      if (r.n !== have) bad.push(`第${d}天 有 ${have} 個面向只看到 ${r.n} 個`)
      if (r.n === 0) none++
      shown += r.n; bad.push(...r.bad.map((x) => `第${d}天 ${x}`))
      if (d === 80 || d === 45 || d === 15) await page.screenshot({ path: path.join(SHOTS, `label-${w}-${d}.png`) })
    }
    check(`${w} 寬：面向標籤不壓文字、不互疊、一個不少`, bad.length === 0 && shown > 40 && none <= 2, `${shown} 個標籤 ${bad.join('、')}`)
    await ctx.close()
  }
})

await part('software', async () => {
  const soft = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const { page, errors } = await open({ width: 1440, height: 900 }, { on: soft })
  await page.waitForSelector('[data-testid="meridian-home"]', { timeout: 15000 })
  check('純軟體繪圖：直接用原本的首頁，不卡死', await page.locator('[data-testid="horizon-broken"]').isVisible() && errors.length === 0)
  await soft.close()
})

await browser.close(); server.close()
const bad = results.filter((x) => !x).length
console.log(`\nHORIZON E2E: ${results.length - bad}/${results.length} passed`)
if (bad) process.exit(1)
