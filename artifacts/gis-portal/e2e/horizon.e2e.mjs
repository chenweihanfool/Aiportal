// 山海舞台（5.6.0 首頁；6.0.0 起四個地方＋事情頁）真實瀏覽器驗證（手動執行，不在 CI）。假 API、全虛構資料。
//   BASE_PATH=/ pnpm --filter @workspace/gis-portal run build
//   PLAYWRIGHT_MODULE_DIR=… CHROMIUM_PATH=… node artifacts/gis-portal/e2e/horizon.e2e.mjs
// 要有顯示卡加速（預設參數走 EGL）；純軟體繪圖時本來就會退回文字版面，只剩 E2E_ONLY=software 那組能跑。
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
  '/api/hermes-graph': { available: true, computedAt: `${TODAY}T00:00:00Z`, graph: { people: [{ name: '阿明', eventCount: 2 }], events: [['E1', '2026-11-11', '跟阿明走山', null], ['E2', '2026-12-16', '定版會議', '圖資系統更新'], ['E3', '2026-12-02', '收到第二版', '圖資系統更新'], ['E4', '2026-10-18', '啟動', '圖資系統更新']].map(([id, date, title, c]) => ({ id, date, title, status: null, tags: [], case: c, domain: 'life' })), cases: [{ name: '圖資系統更新', eventCount: 3, status: null, taskState: '進行中' }], objects: [], edges: [{ person: '阿明', eventId: 'E1', role: '同行' }, { person: '阿明', eventId: 'E2', role: '主持' }], caseEdges: ['E2', 'E3', 'E4'].map((eventId) => ({ eventId, case: '圖資系統更新' })), objectEdges: [], personRelations: [], hubNarratives: [], hubAssessments: [] } },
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
const AT = (n) => `[data-testid="horizon-${n}"][data-ready="true"]`
const HOME = AT('home')
const go = (page, hash) => page.evaluate((h) => { location.hash = h }, hash)
/** 換頁不重建場景：在畫布上留記號 */
const mark = (page) => page.evaluate(() => { document.querySelector('.hsk-gl').dataset.mark = '1' })
const same = (page) => page.evaluate(() => document.querySelectorAll('.hsk-gl').length === 1 && document.querySelector('.hsk-gl').dataset.mark === '1')
async function open(viewport, { init, over = {}, media, on = browser, hash = '' } = {}) {
  const ctx = await on.newContext({ viewport, ...(media ?? {}), hasTouch: viewport.width < 700 })
  await ctx.addInitScript(() => localStorage.setItem('portal_unlocked', 'tok-test'))
  if (init) await ctx.addInitScript(init)
  const page = await ctx.newPage(), errors = [], seen = [], posts = []
  live = page
  page.on('pageerror', (e) => errors.push(e.message))
  await page.clock.setFixedTime(new Date(`${TODAY}T01:00:00Z`))
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url()), p = u.pathname
    if (u.origin !== BASE) return process.env.E2E_FONTS ? route.continue() : route.abort()
    if (!p.startsWith('/api/')) return route.continue()
    const json = (b, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) })
    seen.push(p + u.search)
    if (route.request().method() === 'POST') { posts.push({ p, body: route.request().postDataJSON() }); if (p === '/api/goals/verdicts') return json({ ok: true }, 201) }
    if (p === '/api/goals/verdicts' && posts.length) return json({ verdicts: posts.filter((x) => x.p === p).map((x, i) => ({ id: i + 1, createdAt: TODAY, ...x.body })) })
    if (p in over) return over[p] === null ? json({ error: 'boom' }, 500) : json(typeof over[p] === 'function' ? over[p](u) : over[p])
    if (p === '/api/search') {
      const q = u.searchParams.get('q')
      if (q === '壞掉') return json({}, 500)
      const list = q === '早上' ? hits : []
      return json({ q, total: list.length, tookMs: 2, groups: list.map((h) => ({ kind: h.kind, count: 1, items: [h] })), best: list[0] ?? null, facets: { months: [] } })
    }
    return p in responses ? json(responses[p]) : json({}, 404)
  })
  await page.goto(BASE + '/' + hash)
  return { ctx, page, errors, seen, posts }
}
const ready = (page) => page.waitForSelector(HOME, { timeout: 30000 })
const setDay = (page, v) => page.locator('[data-testid="hsk-day"]').evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })) }, v)
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 || document.getElementById('meridian-scroll').scrollWidth > innerWidth + 1)
const only = process.env.E2E_ONLY?.split(',')
const part = async (name, fn) => { if (!only || only.includes(name)) { try { await fn() } catch (e) { await live?.screenshot({ path: path.join(SHOTS, `fail-${name}.png`) }).catch(() => {}); console.log(await live?.evaluate(() => [location.hash, document.getElementById('meridian-scroll')?.scrollTop, document.querySelector('.hsk-tags')?.style.cssText, document.querySelector('.hsk-disc')?.style.cssText].join(' ; ')).catch(() => '')); check(`${name} 跑完`, false, e.message.split('\n')[0]) } } }

await part('reading', async () => {
  const id = 'INS-2026-12-18-a1b2c3d4', ins = { ...insight(id, '2026-12-18', '先保住早上，再談效率。'), time: '09:10' }
  const diary = `# 2026-12-18\n## 🤖 AI 處理區\n### 02:00 L5 圖譜編織\n人物 3 人。\n### 09:10 早上的時段\n使用者說：先保住早上，再談效率。今天沒有被會議切開。\n### 15:00 別件事\n下午去修腳踏車。`
  const preview = (u) => ({ kind: u.searchParams.get('kind'), id: 'x', title: '先保住早上，再談效率。', one: '', points: [], related: [], source: '日記', bodyMd: u.searchParams.get('kind') === 'diary' ? diary : null })
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const { ctx, page, errors } = await open({ width: w, height: h }, { over: { '/api/insights': { total: 1, thisMonth: 1, clusters: [{ id: 'c1', name: '節奏', count: 1 }], insights: [ins] }, '/api/search/preview': preview } })
    await ready(page); const T = (x) => page.locator(`[data-testid="${x}"]`).first(), sea = () => page.locator('.hsk-word').allTextContents()
    await T('hsk-lamp').waitFor({ state: 'visible', timeout: 15000 }); await page.waitForTimeout(1500)
    const box = await T('hsk-lamp').boundingBox(), num = await page.evaluate(() => innerWidth)
    check(`${w}：首頁天上有想法庫的燈`, !!box && box.x > 0 && box.x + box.width < num && /想法庫/.test(await T('hsk-lamp').textContent()))
    await T('hsk-lamp').click(); await page.waitForFunction(() => location.hash === '#ideas'); check(`${w}：點燈一步進想法庫`, true)
    await go(page, `#thing/insight/${id}`); await page.waitForSelector(AT('thing')); await T('river-read').click()
    await page.waitForFunction(() => /第 1 句，共 2 句/.test(document.querySelector('[data-testid="river-now"]')?.textContent ?? ''), null, { timeout: 6000 }); await page.waitForTimeout(1500)
    const words = (await sea()).join('|'); await page.screenshot({ path: path.join(SHOTS, `reading-${w}.png`) })
    check(`${w}：原文只有講這件事的那一段`, words.includes('先保住早上') && words.includes('沒有被會議切開') && !/腳踏車|人物 3 人/.test(await page.locator('body').textContent()), words)
    await T('river-older').click(); await page.waitForFunction(() => /第 2 句/.test(document.querySelector('[data-testid="river-now"]').textContent), null, { timeout: 4000 }); check(`${w}：下一句`, await T('river-older').isDisabled())
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
    check(`${w}：Esc 放回水裡，還在這一頁`, /第 1 件，共 1 件/.test(await T('river-now').textContent()) && /#thing\/insight/.test(page.url()) && errors.length === 0 && !(await wide(page)), errors.join())
    await ctx.close()
  }
  const gone = await open({ width: 1440, height: 900 }, { hash: `#thing/insight/${id}`, over: { '/api/insights': { total: 1, thisMonth: 1, clusters: [{ id: 'c1', name: '節奏', count: 1 }], insights: [ins] }, '/api/search/preview': (u) => ({ ...preview(u), bodyMd: '# x\n### 15:00 別件事\n下午去修腳踏車。' }) } })
  await gone.page.waitForSelector(AT('thing')); await gone.page.locator('[data-testid="river-read"]').click(); await gone.page.waitForTimeout(800)
  const said = await gone.page.locator('body').textContent(); check('對不到就照實說，不倒出整天', said.includes('沒有單獨寫到這件事') && !said.includes('腳踏車')); await gone.ctx.close()
})

await part('reading2', async () => {
  const idea = { id: 'IDEA-0007', title: '早晨保留寫作時段', why: '清醒的時候寫', status: 'doing', bornAt: '2026-12-10', lastMentioned: '2026-12-18', days: [], history: [{ status: 'doing', at: '2026-12-18' }], mentions: 2, dimension: 'mind', category: '生活', score: 5, links: [] }
  const doc = '# 深度工作\n一段開頭。\n## 怎麼做\n先把手機放到另一個房間再開始這一段。\n## 要注意什麼\n一次不要超過兩個小時。', diary = '# 日記\n### 09:00 早晨保留寫作時段\n寫了兩頁草稿。\n### 15:00 別件事\n下午去修腳踏車。'
  const over = { '/api/hermes-ideas': { available: true, ideas: [idea], top: [] }, '/api/search/preview': (u) => { const k = u.searchParams.get('kind'); return { kind: k, id: 'x', title: '深度工作', one: '', points: [], related: [], source: '', bodyMd: k === 'diary' ? diary : k === 'concept' ? doc : null } } }
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const { ctx, page, errors } = await open({ width: w, height: h }, { over, hash: '#thing/concept/x' }), T = (x) => page.locator(`[data-testid="${x}"]`).first()
    await page.waitForSelector(AT('thing')); await T('river-all').click(); await page.waitForFunction(() => /第 1 句，共 3 句/.test(document.querySelector('[data-testid="river-now"]')?.textContent ?? ''), null, { timeout: 6000 }); await page.waitForTimeout(1500)
    await page.screenshot({ path: path.join(SHOTS, `concept-${w}.png`) })
    check(`${w}：沒有經過的概念，全文也在海上、沒有長文`, (await page.locator('.hsk-rise').count()) === 0 && (await T('read-parts').locator('li').count()) === 3)
    await page.keyboard.press('Escape'); await page.waitForTimeout(400); check(`${w}：放回水裡回到概念頁`, (await T('thing-title').textContent()) === '深度工作' && (await page.locator('[data-testid="river-now"]').count()) === 0)
    await go(page, '#thing/idea/IDEA-0007'); await page.waitForFunction(() => /保留寫作/.test(document.querySelector('[data-testid="thing-title"]')?.textContent ?? '')); await T('river-read').click(); await page.waitForTimeout(1500)
    const words = (await page.locator('.hsk-word').allTextContents()).join('|'); check(`${w}：想法用自己的名字找到日記那一段`, words.includes('寫了兩頁草稿') && !words.includes('腳踏車') && errors.length === 0, words + errors.join())
    await ctx.close()
  }
  const old = await open({ width: 1440, height: 900 }, { over, init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return k === 'webgl2' ? null : g.call(this, k, ...a) } } })
  const door = old.page.locator('[data-testid="home-ideas"]'); await door.waitFor({ timeout: 10000 }); await old.page.waitForTimeout(1000)
  await old.page.screenshot({ path: path.join(SHOTS, 'classic-ideas.png') }); check('沒有立體場景的首頁也有想法庫', /想法庫.*早晨保留寫作/.test(await door.textContent())); await door.click(); await old.page.waitForFunction(() => location.hash === '#ideas'); await old.ctx.close()
})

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
  await mark(page)
  await page.locator('.hsk-word', { hasText: '<img' }).click()
  await page.waitForSelector(AT('thing'))
  check('點海面的事進事情頁，資料當純文字（不執行標籤）', (await T('horizon-thing').locator('img').count()) === 0 && ((await T('thing-title').textContent()) ?? '').includes('<img'))
  await page.goBack(); await page.waitForSelector(HOME)
  check('回來還停在那一天、場景沒重建', (await T('hsk-day').inputValue()) === '47' && await same(page))
  await page.locator('.hsk-link', { hasText: '翻開' }).click()
  await page.waitForSelector('.bd-drawer', { timeout: 5000 })
  check('翻開那一天', ((await page.locator('.bd-drawer-title').textContent()) ?? '').includes('2026-11-10'))
  await page.keyboard.press('Escape')
  await setDay(page, 89)

  // 走山
  await mark(page)
  await page.locator('.hsk-dim', { hasText: '從容' }).click()
  await page.waitForSelector(AT('life')); await page.waitForTimeout(2500)
  await page.screenshot({ path: path.join(SHOTS, 'climb-1440.png') })
  await T('ds-list-toggle').click(); await T('life-lead').waitFor()
  const life = (await T('horizon-life').textContent()) ?? ''
  check('點山的標籤走上那條稜線：分數、最高最低、發生的事、相關方向', (await page.evaluate(() => location.hash)) === '#dim/calm' && (await T('life-score').textContent()) === '68' && /最高在/.test(life) && life.includes('例會改成隔週一次') && life.includes('把時間自主權'), life.slice(0, 90))
  check('場景沒重建', await same(page))
  await T('life-dim-mind').click(); await page.waitForTimeout(300)
  check('膠囊換面向', (await page.locator('.ds-hero').getAttribute('aria-label')) === '心智' && (await T('life-score').textContent()) === '84')
  await setDay(page, 69); await page.waitForTimeout(200)
  if ((await T('ds-list').getAttribute('open')) === null) await T('ds-list-toggle').click()
  await T('life-lead').waitFor()
  check('沒有紀錄的日子照實說', (await T('life-score').textContent()) === '—' && /沒有紀錄/.test((await T('horizon-life').textContent()) ?? ''))
  await T('hsk-today').click()
  check('回到今天', (await T('hsk-day').inputValue()) === '89')
  await page.keyboard.press('Escape'); await page.waitForSelector(HOME)
  check('Esc 回到今天那頁（換面向不多一步）', true)
  // 直接點山（畫面左側的稜線）
  await page.waitForTimeout(2500)
  let hitRidge = false
  for (const [x, y] of [[620, 470], [560, 480], [700, 440], [640, 520], [500, 500], [760, 420], [820, 400]]) {
    await page.mouse.move(x, y); await page.waitForTimeout(200); await page.mouse.click(x, y); await page.waitForTimeout(150)
    if (/^#dim\//.test(await page.evaluate(() => location.hash))) { hitRidge = true; break }
  }
  check('直接點山脊也能走上去', hitRidge)
  await page.goBack(); await page.waitForSelector(HOME)

  // 抽屜與下方
  await T('home-hhi-open').click()
  await page.waitForSelector('.bd-drawer', { timeout: 5000 })
  check('點數字開幸福指數明細，標籤層收起', await page.evaluate(() => getComputedStyle(document.querySelector('.hsk-tags')).display === 'none'))
  await page.keyboard.press('Control+k')
  await page.waitForTimeout(600)
  check('抽屜開著按 Ctrl+K：收起抽屜、到「記得什麼」並聚焦', (await page.locator('.bd-drawer').count()) === 0 && await T('hsk-find').evaluate((e) => e === document.activeElement))
  await page.keyboard.press('Escape'); await page.waitForSelector(HOME)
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
  await page.waitForSelector(AT('way')); await page.waitForTimeout(500)
  check('日蝕進目標頁，同一個場景', (await page.locator('.hsk-gl').count()) === 1)
  await page.goBack(); await ready(page)
  check('上一頁回到立體首頁', true)
  check('無 JS 錯誤', errors.length === 0, errors.join(' | '))
  await ctx.close()
})

await part('search', async () => {
  const { ctx, page, errors, seen } = await open({ width: 1440, height: 900 })
  await ready(page)
  const T = (id) => page.locator(`[data-testid="${id}"]`)
  await mark(page)
  await page.keyboard.press('Control+k')
  await T('hsk-find').waitFor({ timeout: 5000 }); await page.waitForTimeout(200)
  check('Ctrl+K 到「記得什麼」並聚焦，不開浮層、場景沒重建', (await page.evaluate(() => location.hash)) === '#past' && (await page.locator('[data-testid="m-omni-modal"]').count()) === 0 && await T('hsk-find').evaluate((e) => e === document.activeElement) && await same(page))
  const list = () => T('mem-list').textContent()
  check('沒打字就列出各類', /圖資系統更新/.test(await list()) && /阿明/.test(await list()) && /先保住早上/.test(await list()))
  await T('mem-case').click(); await page.waitForTimeout(200)
  check('分類只留那一類', /圖資系統更新/.test(await list()) && !/先保住早上/.test(await list()))
  await setDay(page, 60); await page.waitForTimeout(200)
  check('時間軸拖到那件事以前就不列', !/圖資系統更新/.test(await list()))
  await setDay(page, 89)
  await T('hsk-find').fill('早上')
  await page.waitForFunction(() => document.querySelectorAll('.hsk-word').length === 4 && [...document.querySelectorAll('.hsk-word')].every((e) => e.style.visibility !== 'hidden'), null, { timeout: 20000 })
  await page.waitForTimeout(2500)
  await page.screenshot({ path: path.join(SHOTS, 'sea-1440.png') })
  check('打字回到全部、浮上來 4 則、有說明', (await T('mem-all').getAttribute('aria-pressed')) === 'true' && /找到 4 則/.test((await T('hsk-find-status').textContent()) ?? ''))
  await T('mem-person').click(); await page.waitForTimeout(200)
  check('搜尋中換分類沒有符合的，說得出為什麼', /不在這個分類/.test((await T('hsk-find-status').textContent()) ?? ''))
  await T('mem-all').click()
  await page.locator('.hsk-word', { hasText: '先保住早上' }).click()
  await page.waitForSelector(AT('thing'))
  await page.waitForFunction(() => document.querySelector('[data-testid="thing-title"]')?.textContent.includes('早'), null, { timeout: 5000 })
  await page.waitForTimeout(1200)
  check('點結果到事情頁、有連到的、記了搜尋', /^#thing\/insight\//.test(await page.evaluate(() => location.hash)) && (await page.locator('body').textContent()).includes('早晨保留時段') && seen.some((x) => x.startsWith('/api/search/log')))
  await page.waitForTimeout(2500)
  await page.screenshot({ path: path.join(SHOTS, 'thing-1440.png') })
  await page.keyboard.press('Escape'); await page.waitForSelector(AT('find'))
  check('Esc 回到剛才的搜尋，詞還在', (await T('hsk-find').inputValue()) === '早上')
  await page.waitForFunction(() => document.querySelectorAll('.hsk-word').length === 4, null, { timeout: 8000 })
  await T('hsk-find').focus(); await page.keyboard.press('Enter')
  await page.waitForSelector(AT('thing')); check('Enter 打開最相關的一則', true)
  await page.goBack(); await page.waitForSelector(AT('find'))
  await T('hsk-find').fill('沒有這個')
  await page.waitForFunction(() => document.querySelector('[data-testid="hsk-find-status"]')?.textContent.includes('海裡沒有'), null, { timeout: 5000 })
  check('查無結果有說明', true)
  await T('hsk-find').fill('壞掉')
  await page.waitForFunction(() => document.querySelector('[data-testid="hsk-find-status"]')?.textContent.includes('沒有回應'), null, { timeout: 5000 })
  check('搜尋失敗有說明', true)
  await T('hsk-find').fill('早上')
  await T('hsk-omni').click()
  await page.waitForSelector('[data-testid="m-omni-modal"]', { timeout: 5000 })
  check('轉到完整搜尋並帶著詞', (await page.locator('[data-testid="m-omni-modal"] input').first().inputValue()) === '早上')
  await page.keyboard.press('Escape'); await page.waitForTimeout(200)
  if (await page.locator('[data-testid="m-omni-modal"]').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(200) }
  await T('hsk-find').fill('>')
  await page.waitForSelector('[data-testid="m-omni-modal"]', { timeout: 5000 })
  check('打 > 轉到指令', true)
  check('無 JS 錯誤', errors.length === 0, errors.join(' | '))
  await ctx.close()
})

// 今天那幾行：手機上點下去，要到它標題說的那件事（6.5.2）
await part('signals', async () => {
  const topic = (id, name, o) => ({ forDate: TODAY, topicId: id, name, path: ['測試領域', '測試枝'], published: true, point: '', triggers: [{ kind: 'task', title: '測試任務', due: null }], score: 9, why: '任務', at: null, matchedBy: 'terms', caseName: null, ...o })
  const over = {
    '/api/dashboard': { summaries: [{ ...HHI, data: { ...HHI.data, travelScore: 55 } }], unlocked: true }, '/api/goals': { goals: [] }, '/api/feed/goal-ai': { available: false },
    '/api/feed/insight-views': { available: false },
    '/api/feed/topics': { available: true, payload: { computedAt: `${TODAY}T00:00:00Z`, total: 1, published: 1, topics: [{ id: 'T20261101-01', name: '虛構題目甲', kind: 'method', revision: 1, docs: 2, newDocs: 0, monthsSpan: 1, firstSeen: '2026-11-01', lastSeen: '2026-12-01', updated: '2026-12-01', why: '', body: '## 摘要\n這是摘要。\n\n## 步驟\n- 先看圖\n- 再到現場\n', growth: [], sources: [], related: [] }] } },
    '/api/hermes-places': { available: true, receivedAt: null, places: [{ tags: [], mustTry: [], days: [], id: 'p1', name: '虛構拉麵', kind: 'food', status: 'want', area: '台中市', lat: 24.15, lng: 120.67, addedAt: '2026-12-01' }, { tags: [], mustTry: [], days: [], id: 'p2', name: '虛構茶館', kind: 'food', status: 'visited', area: '台南市', lat: 23, lng: 120.2, addedAt: '2026-11-01', visitedAt: '2026-11-02' }] },
    '/api/feed/topic-nudges': { available: true, payload: { computedAt: `${TODAY}T00:58:00Z`, date: TODAY, recall: [], matches: [topic('T20261101-01', '虛構題目甲')], resumes: [{ forDate: TODAY, at: null, caseName: '圖資系統更新', quietDays: 6, why: '停了 6 天', events: [{ date: '2026-12-16', title: '定版會議' }] }] } },
  }
  const { ctx, page, errors } = await open({ width: 412, height: 800 }, { over })
  await ready(page)
  const rows = page.locator('[data-testid="today-signal-item"] button')
  for (const [name, hash, id, see] of [['小旅行', '#dim/travel?map=&chip=want', 'life', /還想去 1 個地方/], ['圖資系統更新', '#thing/case/圖資系統更新', 'thing', /圖資系統更新/], ['虛構題目甲', '#knowledge/T20261101-01', 'life', /虛構題目甲/]]) {
    await rows.filter({ hasText: name }).click(); await page.waitForSelector(AT(id), { timeout: 20000 })
    await page.waitForFunction((r) => new RegExp(r).test(document.querySelector('#meridian-scroll').innerText), see.source, { timeout: 8000 }).catch(() => {})
    await page.screenshot({ path: path.join(SHOTS, `signal-${id}-${name}.png`) })
    const at = decodeURIComponent(await page.evaluate(() => location.hash)), txt = await page.locator('#meridian-scroll').innerText()
    check(`點「${name}」到對的地方`, at === hash && see.test(txt), `${at}｜${txt.replace(/\s+/g, ' ').slice(0, 60)}`)
    await page.goBack(); await ready(page)
  }
  await page.locator('[data-testid="home-brief-open"]').click()
  await page.waitForSelector('.bd-drawer', { timeout: 5000 })
  check('點「明日報告」開報告', ((await page.locator('.bd-drawer').textContent()) ?? '').includes('整理欄位對照'))
  check('無 JS 錯誤', errors.length === 0, errors.join(' | '))
  await ctx.close()
})

// 目標頁：由知識庫判斷，不用打勾
await part('way', async () => {
  const { ctx, page, errors, posts } = await open({ width: 1440, height: 900 }, { hash: '#future' })
  await page.waitForSelector(AT('way'), { timeout: 30000 }); await page.waitForTimeout(2500)
  const T = (id) => page.locator(`[data-testid="${id}"]`)
  await page.screenshot({ path: path.join(SHOTS, 'way-1440.png') })
  const txt = (await T('horizon-way').textContent()) ?? ''
  check('有出處、沒有檢查點與度數', (await T('goal-evidence').count()) === 3 && !/檢查點|°|期限/.test(txt))
  check('光束標籤看得到', (await page.locator('.hsk-ev').evaluateAll((a) => a.filter((e) => e.style.visibility !== 'hidden').length)) >= 1)
  const gap = await page.evaluate(() => { const t = document.querySelector('[data-testid="goal-title"]'), r = document.createRange(); r.selectNodeContents(t); const d = document.querySelector('.hsk-disc').getBoundingClientRect(); return [...r.getClientRects()].every((b) => b.right < d.left || b.top > d.bottom) })
  check('標題沒壓到日蝕', gap)
  await T('evidence-wrong').first().click(); await page.waitForTimeout(300)
  const v = posts.find((x) => x.p === '/api/goals/verdicts')?.body
  check('「不對」送出 ev 編號與 no，並說記下了', /^ev[0-9a-f]{14}$/.test(v?.proposalId ?? '') && v.verdict === 'no' && v.goalCode === 'G-01' && /記下了/.test((await T('evidence-wrong').first().textContent()) ?? ''), JSON.stringify(v))
  // 記下後別處都不再用；這一頁留著，離開再回來就不見
  await page.waitForTimeout(500)
  check('說不對之後，這一頁還看得到那則', (await T('goal-evidence').count()) === 3 && await T('evidence-wrong').first().isDisabled())
  // 按 Esc 不會跳離目標頁
  await T('goal-edit-btn').click(); await page.locator('.hsk-form button').first().focus(); await page.keyboard.press('Escape'); await page.waitForTimeout(200)
  check('改寫時按 Esc 只收起改寫', (await page.locator('.hsk-form').count()) === 0 && (await page.evaluate(() => location.hash)) === '#future')
  await page.locator('[data-testid="idea-link-picker"]').evaluate((el) => { const d = el.closest('details'); if (d) d.open = true })
  await page.locator('[data-testid="idea-link-picker"] input[type="search"]').focus(); await page.keyboard.press('Escape'); await page.waitForTimeout(200)
  check('搜尋框按 Esc 不離開目標頁', (await page.evaluate(() => location.hash)) === '#future')
  await mark(page)
  await page.locator('.hsk-see .hsk-link').first().click(); await page.waitForSelector(AT('thing'))
  check('出處連到那一天', (await page.evaluate(() => location.hash)) === '#thing/diary/2026-12-20' && await same(page))
  await go(page, '#future'); await page.waitForSelector(AT('way')); await page.waitForTimeout(300)
  check('離開再回來，那則不再出現', (await T('goal-evidence').count()) === 2)
  await go(page, '#goal/G-99'); await page.waitForTimeout(1200)
  check('找不到的目標照實說', /找不到目標 G-99/.test((await T('goal-title').textContent()) ?? ''))
  await go(page, '#thing/case/' + encodeURIComponent('沒有這件')); await page.waitForTimeout(800)
  check('事情頁不崩', errors.length === 0)
  check('無 JS 錯誤', errors.length === 0, errors.join(' | '))
  await ctx.close()
})

// 舊網址都還通；一頁壞掉不拖垮整站
await part('routes', async () => {
  const { ctx, page, errors } = await open({ width: 1440, height: 900 }, { media: { reducedMotion: 'reduce' } })
  await ready(page); await mark(page)
  for (const [h, id] of [['#present', 'life'], ['#past', 'find'], ['#future', 'way'], ['#thing/case/' + encodeURIComponent('圖資系統更新'), 'thing'], ['#present/dims', 'life'], ['#future/goals', 'way'], ['#home', 'home']]) {
    await go(page, h); await page.waitForSelector(AT(id), { timeout: 5000 })
  }
  check('四個地方與事情頁來回，場景都是同一個', await same(page))
  for (const h of ['#past/islands', '#past/timeline', '#past/dossier', '#past/reports', '#past/views', '#past/principles', '#past/thought', '#present/trips', '#present/food', '#future/ideas', '#future/maybe', '#view/V1', '#insight/INS-2026-12-18-a1b2c3d4', '#dossier', '#knowledge', '#graph/timeline', '#year', '#trips', '#food', '#ideas', '#thought', '#repos', '#architecture']) {
    await go(page, h); await page.waitForTimeout(350)
    await page.waitForFunction(() => !document.querySelector('.hsk') || document.querySelector('[data-testid="life-title"], [data-testid="thing-title"], [data-testid="river-levels"]')?.textContent.trim(), null, { timeout: 8000 }).catch(() => {})
    const st = await page.evaluate(() => ({ broken: !!document.querySelector('[data-testid="page-broken"]'), stage: !!document.querySelector('.hsk'), title: document.querySelector('[data-testid="life-title"], [data-testid="thing-title"]')?.textContent.trim() ?? '', len: (document.getElementById('meridian-scroll') ?? document.body).innerText.trim().length, body: document.body.innerText.length }))
    if (st.broken || !st.stage || !st.title || st.body < 40) check(`舊網址 ${h}`, false, JSON.stringify(st))
  }
  check('23 個舊網址都是場景、有標題', true)
  await go(page, '#past'); await page.waitForSelector(AT('find'), { timeout: 20000 })
  check('走一圈回來，場景還在', (await page.locator('.hsk-gl').count()) === 1)
  check('無 JS 錯誤', errors.length === 0, errors.join(' | '))
  await ctx.close()
  const bad = await open({ width: 1440, height: 900 }, { hash: '#ideas', over: { '/api/hermes-ideas': { available: true, ideas: [{ id: 'IDEA-0001', title: '缺欄位' }], top: [] } } })
  await bad.page.waitForTimeout(2500)
  check('想法庫資料缺欄位：不會整站空白', (await bad.page.locator('.m-topbar').count()) === 1 && (await bad.page.locator('body').innerText()).length > 60)
  await go(bad.page, ''); await ready(bad.page)
  check('回到今天照常', true)
  await bad.ctx.close()
  // 山海頁自己壞掉：顯示說明，換地方就恢復
  const ai = responses['/api/feed/goal-ai'].payload
  const sea = await open({ width: 1440, height: 900 }, {
    hash: '#future',
    over: { '/api/feed/goal-ai': { available: true, payload: { ...ai, goals: [{ ...ai.goals[0], proposals: [{ id: 'boom0001', type: 'retitle', text: '改字', why: '' }] }] } } },
    // 只有目標頁會對提案做 flatMap：讓那一頁在繪製時拋錯
    init: () => { const f = Array.prototype.flatMap; Array.prototype.flatMap = function (...a) { if (this[0]?.id === 'boom0001') throw new Error('boom'); return f.apply(this, a) } },
  })
  await sea.page.waitForSelector('[data-testid="page-broken"]', { timeout: 20000 })
  check('目標頁壞掉時有說明，不是空白', true)
  await go(sea.page, '#past'); await sea.page.waitForSelector(AT('find'), { timeout: 20000 })
  await go(sea.page, ''); await ready(sea.page)
  check('換到別的地方就恢復，首頁照常', (await sea.page.locator('[data-testid="page-broken"]').count()) === 0)
  await sea.ctx.close()
  // 讀過一次之後斷線，打錯代號不會一直「正在找」
  const over = {}
  const cut = await open({ width: 1440, height: 900 }, { hash: '#future', over })
  await cut.page.waitForSelector(AT('way'), { timeout: 20000 })
  over['/api/goals'] = null
  await go(cut.page, '#goal/G-99'); await cut.page.waitForTimeout(1200)
  check('重抓失敗時說讀不到、可再試', /暫時讀不到/.test((await cut.page.locator('[data-testid="goal-title"]').textContent()) ?? ''))
  await cut.ctx.close()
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
  check('390 稜線頁無橫向溢出', !(await wide(page)) && (await page.locator('.ds-hero').getAttribute('aria-label')) === '從容')
  await page.locator('[data-testid="m-btn-omni"]').click()
  await page.locator('[data-testid="hsk-find"]').fill('早上'); await page.waitForTimeout(5000)
  await page.screenshot({ path: path.join(SHOTS, 'sea-390.png') })
  check('390 海面最多 3 則，其餘在清單', (await page.locator('.hsk-word').count()) === 3 && (await page.locator('[data-testid="mem-list"] li').count()) === 4)
  for (const [z, id] of [['future', 'way'], ['present', 'life'], ['home', 'home']]) { await page.locator(`.mobile-rail [data-zone="${z}"]`).click(); await page.waitForSelector(AT(id)); await page.waitForTimeout(1500); if (await wide(page)) check(`390 ${id} 橫向溢出`, false) }
  check('390 底欄四個地方都到得了', true)
  check('390 無 JS 錯誤', errors.length === 0, errors.join(' | '))
  await ctx.close()
})

await part('fallback', async () => {
  const noGl = await open({ width: 1440, height: 900 }, { init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return k === 'webgl2' ? null : g.call(this, k, ...a) } } })
  await noGl.page.waitForSelector('[data-testid="meridian-home"]', { timeout: 20000 })
  check('沒有 WebGL2：退回原本的首頁並說明', await noGl.page.locator('[data-testid="horizon-broken"]').isVisible() && (await noGl.page.evaluate(() => localStorage.getItem('home-style'))) === null && noGl.errors.length === 0)
  await go(noGl.page, '#dim/calm'); await noGl.page.waitForSelector('[data-testid="horizon-life"]', { timeout: 5000 }); await noGl.page.waitForTimeout(500)
  await noGl.page.screenshot({ path: path.join(SHOTS, 'flat-1440.png') })
  const flat = await noGl.page.locator('[data-testid="life-score"]').boundingBox()
  check('沒有 WebGL2：其他頁用文字版面，分數看得到', (await noGl.page.locator('.hsk-gl').count()) === 0 && !!flat && flat.height > 60)
  for (const [h, id] of [['#past', 'find'], ['#future', 'way'], ['#thing/case/' + encodeURIComponent('圖資系統更新'), 'thing']]) { await go(noGl.page, h); await noGl.page.waitForSelector(`[data-testid="horizon-${id}"]`, { timeout: 5000 }) }
  check('文字版面四頁都能用', noGl.errors.length === 0, noGl.errors.join(' | '))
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
  for (const [w, h] of (process.env.E2E_SIZES ? JSON.parse(process.env.E2E_SIZES) : [[1280, 720], [1440, 900], [1920, 1080], [1280, 600]])) {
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

await part('affects', async () => {
  const things = [{ kind: 'event', id: 'E2', dims: ['calm', 'mind'], why: '<b>會</b>後少跑一趟' }, { kind: 'event', id: 'E3', dims: ['calm'] }, { kind: 'insight', id: 'INS-2026-12-18-a1b2c3d4', dims: ['mind'], why: '想通先後' }]
  const at = async (page, hash) => { await go(page, hash); await page.waitForFunction((h) => location.hash === h, hash); await page.waitForSelector(AT('thing')); await page.waitForTimeout(400); return page.locator('[data-testid="thing-moves"]') }
  const CASE = '#thing/case/' + encodeURIComponent('圖資系統更新')
  const { ctx, page, errors } = await open({ width: 1440, height: 900 }, { over: { '/api/feed/thing-dims': { available: true, payload: { generatedAt: `${TODAY}T15:00:00Z`, things } } } })
  await ready(page)
  let m = await at(page, '#thing/event/E2'), t = await m.textContent()
  await page.screenshot({ path: path.join(SHOTS, 'affects-1440.png') })
  check('事件頁列出影響到的面向與理由（當純文字）', t.includes('從容') && t.includes('心智') && t.includes('<b>會</b>後少跑一趟') && (await m.locator('b b').count()) === 0, t)
  await m.locator('button', { hasText: '從容' }).click(); await page.waitForSelector(AT('life')); await page.locator('[data-testid="ds-list-toggle"]').click(); await page.locator('[data-testid="life-lead"]').waitFor()
  check('點面向走上那座山，那座山看得到這件事', (await page.evaluate(() => location.hash)) === '#dim/calm' && ((await page.locator('[data-testid="horizon-life"]').textContent()) ?? '').includes('定版會議'))
  t = await (await at(page, CASE)).textContent()
  check('案件統計自己的事', /從容.*其中 2 件事/.test(t) && /心智.*其中 1 件事/.test(t), t)
  t = await (await at(page, '#thing/insight/INS-2026-12-18-a1b2c3d4')).textContent()
  check('心得頁也有', t.includes('心智') && t.includes('想通先後'), t)
  t = await (await at(page, '#thing/event/E4')).textContent()
  check('沒標的照實說還沒寫明', t.includes('還沒寫明'), t)
  check('沒有執行錯誤', errors.length === 0, errors.join())
  await ctx.close()
  for (const [name, body] of [['讀取失敗', null], ['還沒推過', { available: false }], ['格式壞掉', { available: true, payload: { things: [null, 3, { kind: 'event', id: 'E2', dims: 'calm' }] } }]]) {
    const o = await open({ width: 390, height: 844 }, { over: { '/api/feed/thing-dims': body } })
    await ready(o.page); t = await (await at(o.page, '#thing/event/E2')).textContent()
    check(`面向資料${name}：其他照常`, t.includes('還沒寫明') && o.errors.length === 0 && !(await wide(o.page)), t + o.errors.join())
    await o.ctx.close()
  }
})

/** 面向標籤壓到海面文字的組合 */
const clash = (page) => page.evaluate(() => {
  const seen = (q) => [...document.querySelectorAll(q)].filter((e) => getComputedStyle(e).visibility === 'visible').map((e) => ({ t: e.textContent, b: e.getBoundingClientRect() }))
  return seen('.hsk-dim').flatMap((d) => seen('.hsk-word').filter(({ b }) => { const y = b.height * 0.16; return d.b.left < b.right && d.b.right > b.left && d.b.top < b.bottom - y && d.b.bottom > b.top + y }).map((w) => `${d.t}壓${w.t}`)).join('、')
})
await part('turn', async () => {
  // 一個面向長期很低（山幾乎是平的），前面的山很高：矮的也要點得到
  const history = HISTORY.map((h) => ({ ...h, components: { ...h.components, calm: 42, travel: 88, social: 86 } }))
  const { ctx, page, errors } = await open({ width: 1440, height: 900 }, { over: { '/api/happiness/history': { history } } })
  await ready(page); await page.waitForTimeout(2800)
  const hash = () => page.evaluate(() => location.hash)
  const shown = () => page.evaluate(() => [...document.querySelectorAll('.hsk-dim')].filter((e) => getComputedStyle(e).visibility === 'visible').length)
  const back = page.locator('[data-testid="hsk-turn"]')
  const drag = async (dx, dy) => { await page.mouse.move(760, 560); await page.mouse.down(); await page.mouse.move(760 + dx / 2, 560 + dy / 2, { steps: 4 }); await page.mouse.move(760 + dx, 560 + dy, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(900) }
  /** 掃過畫面，看滑鼠指得到哪些山 */
  const reach = async () => {
    const got = {}
    for (let y = 200; y <= 740; y += 60) for (let x = 60; x <= 1380; x += 88) {
      await page.mouse.move(x, y); await page.waitForTimeout(34)
      const t = await page.evaluate(() => { const e = document.querySelector('.hsk-tip'); return e && e.style.visibility !== 'hidden' ? e.querySelector('b').textContent.split(' ')[0] : null })
      if (t) (got[t] ??= []).push([x, y])
    }
    return got
  }
  await page.mouse.move(480, 540); await page.waitForTimeout(400)
  check('滑到山上，六個標籤還在', (await shown()) === 6 && await page.locator('.hsk-tip').isVisible(), String(await shown()))
  check('一開始沒有轉回鈕', !(await back.isVisible()))
  await page.screenshot({ path: path.join(SHOTS, 'turn-0.png') })
  for (const [dx, dy] of [[40, 0], [90, 0], [150, 0], [-90, 0], [0, 80]]) {
    await drag(dx, dy)
    const r = await page.evaluate(() => { const b = (q) => document.querySelector(q).getBoundingClientRect(), a = b('.hsk-turn'), d = b('.hsk-disc'); return { op: getComputedStyle(document.querySelector('.hsk-score b')).opacity, hit: document.querySelector('.hsk-disc').style.visibility !== 'hidden' && a.left < d.right && a.right > d.left && a.top < d.bottom && a.bottom > d.top } })
    check(`只拖一點（${dx},${dy}）：分數完整、轉回鈕不壓日蝕、標籤不壓海面的字`, r.op === '1' && !r.hit && (await clash(page)) === '', JSON.stringify(r) + await clash(page))
    if (dx === 90) await page.screenshot({ path: path.join(SHOTS, 'turn-small.png') })
    await back.click(); await page.waitForTimeout(900)
  }
  // 按住拖十幾 px：分數已經換成完整的小數字；放開後彈回正面
  await page.mouse.move(760, 560); await page.mouse.down(); await page.mouse.move(776, 560, { steps: 4 }); await page.waitForTimeout(500)
  check('拖十幾 px：分數完整', await page.locator('[data-testid="home-hhi-score"]').evaluate((e) => getComputedStyle(e).opacity === '1'))
  await page.mouse.up(); await page.waitForTimeout(700)
  check('只碰歪一點會彈回正面', !(await back.isVisible()) && (await hash()) === '')
  // 指著山、用鍵盤轉回正面、滑鼠不動就點：不可以沿用舊提示
  await drag(-300, 200); await page.mouse.move(700, 440); await page.waitForTimeout(400)
  const old = await page.locator('.hsk-tip').isVisible()
  await back.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(900)
  check('轉回正面後舊提示框收掉', old && !(await page.locator('.hsk-tip').isVisible()))
  await drag(-300, 0)
  check('拖曳轉視角：沒有順便點進去、出現轉回正面、分數還看得到', (await hash()) === '' && await back.isVisible() && await page.locator('[data-testid="home-hhi-score"]').evaluate((e) => getComputedStyle(e).opacity === '1'))
  await page.screenshot({ path: path.join(SHOTS, 'turn-side.png') })
  let a = await looksAlive(page); check('側面畫面正常', a.ok, JSON.stringify(a))
  await drag(0, 260); await page.screenshot({ path: path.join(SHOTS, 'turn-high.png') })
  a = await looksAlive(page); check('高處畫面正常', a.ok, JSON.stringify(a))
  const got = await reach()
  check('轉過視角後六座山都指得到，包括最矮的', Object.keys(got).length === 6, JSON.stringify(got))
  // 指到寫著「從容」的地方，等鏡頭飄一下再按：進的要是提示框寫的那座
  for (const [x, y] of got['從容'] ?? []) {
    await page.mouse.move(x, y); await page.waitForTimeout(700); await page.mouse.move(x + 1, y); await page.waitForTimeout(120)
    if (!((await page.locator('.hsk-tip').textContent()) ?? '').startsWith('從容')) continue
    await page.waitForTimeout(500); await page.mouse.down(); await page.mouse.up(); break
  }
  await page.waitForSelector(AT('life'), { timeout: 5000 })
  check('點矮的山走上去', (await hash()) === '#dim/calm', await hash())
  await page.waitForTimeout(2200); await drag(-260, 60); await page.screenshot({ path: path.join(SHOTS, 'turn-life.png') })
  check('面向頁的場景也能轉，拖動不會離開', (await hash()) === '#dim/calm' && (await page.locator('[data-testid="horizon-life"]').count()) === 1)
  await page.goBack(); await page.waitForSelector(HOME); await page.waitForTimeout(2500)
  check('換頁後視角歸位', !(await back.isVisible()))
  await drag(500, -200); await page.screenshot({ path: path.join(SHOTS, 'turn-other.png') })
  a = await looksAlive(page); check('另一側畫面正常', a.ok, JSON.stringify(a))
  check('沒有執行錯誤', errors.length === 0, errors.join())
  await ctx.close()
  // 手機：左右滑轉視角，上下滑照樣捲頁
  const m = await open({ width: 390, height: 844 }); await ready(m.page); await m.page.waitForTimeout(2500)
  const cdp = await m.ctx.newCDPSession(m.page)
  const swipe = async (x0, y0, x1, y1) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] })
    for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / 8, y: y0 + (y1 - y0) * i / 8 }] }); await m.page.waitForTimeout(16) }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await m.page.waitForTimeout(900)
  }
  const top = () => m.page.evaluate(() => document.getElementById('meridian-scroll').scrollTop)
  await swipe(300, 400, 120, 405)
  check('手機左右滑：轉視角、沒捲頁', await m.page.locator('[data-testid="hsk-turn"]').isVisible() && (await top()) === 0, String(await top()))
  await m.page.screenshot({ path: path.join(SHOTS, 'turn-390.png') })
  await m.page.locator('[data-testid="hsk-turn"]').click(); await m.page.waitForTimeout(500)
  await swipe(160, 420, 235, 160)
  await m.page.evaluate(() => document.getElementById('meridian-scroll').scrollTo(0, 0)); await m.page.waitForTimeout(600)
  check('手機斜著捲頁不會把視角弄歪', !(await m.page.locator('[data-testid="hsk-turn"]').isVisible()))
  await swipe(300, 460, 180, 400)
  check('手機斜著橫滑：轉視角', await m.page.locator('[data-testid="hsk-turn"]').isVisible() && (await top()) === 0, String(await top()))
  await swipe(200, 420, 205, 160)
  check('手機上下滑：照樣捲頁', (await top()) > 100 && m.errors.length === 0, String(await top()))
  await m.ctx.close()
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
