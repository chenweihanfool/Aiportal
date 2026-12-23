// 六個面向頁（#dim/<key>）的畫面與「不需要登記」驗證（手動執行，不在 CI）。假 API、全虛構資料。
//   BASE_PATH=/ pnpm --filter @workspace/gis-portal run build
//   PLAYWRIGHT_MODULE_DIR=… CHROMIUM_PATH=… E2E_SHOTS_DIR=… node artifacts/gis-portal/e2e/life.e2e.mjs
// E2E_SHOTS_ONLY=1 只截圖不檢查。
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
const SHOTS = process.env.E2E_SHOTS_DIR || path.join(os.tmpdir(), 'life-e2e-shots')
const SHOTS_ONLY = !!process.env.E2E_SHOTS_ONLY
fs.mkdirSync(SHOTS, { recursive: true })
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }
const server = http.createServer((rq, res) => {
  let p = path.join(DIST, new URL(rq.url, 'http://x').pathname)
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, 'index.html')
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' })
  res.end(fs.readFileSync(p))
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`
const results = []
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`) }

const TODAY = '2026-12-22'
const at = (n) => new Date(Date.parse(`${TODAY}T00:00:00Z`) - n * 86400000).toISOString().slice(0, 10)
const KEYS = ['lifeFreedom', 'fitness', 'calm', 'mind', 'social', 'travel']
const HISTORY = Array.from({ length: 200 }, (_, j) => 199 - j).filter((n) => n < 18 || n > 21).map((n) => ({
  date: at(n), displayedScore: Math.round(70 + 6 * Math.sin(n / 9)), formula: 'v4',
  components: Object.fromEntries(KEYS.map((k, i) => [k, Math.round(66 + i * 3 + 9 * Math.sin(n / (7 + i) + i * 2) + 4 * Math.sin(n * 1.7 + i))])),
}))
const person = (name, daysSince, gapDays, state, o = {}) => ({ name, score: 9, lastDate: at(daysSince), daysSince, gapDays, care: state === 'daily' ? null : state === 'ok' ? 1 : state === 'due' ? 0.6 : 0.1, state, pinned: false, daily: state === 'daily', outDays: 0, ...o })
const relation = { score: 70, careScore: 78, goodTimeScore: 64, breadthScore: 40, retired: false, joined: ['阿明'], left: [], reconnected: [], others: ['小美'], core: [person('老婆', 0, 7, 'daily', { pinned: true }), person('女兒', 0, 7, 'daily'), person('爸爸', 4, 7, 'ok'), person('媽媽', 6, 7, 'ok'), person('阿明', 12, 9, 'due'), person('大學同學志偉', 58, 14, 'overdue', { outDays: 20 })] }
const ev = (d, kind, title, points, remain, o = {}) => ({ date: at(d), kind, title, points, halfLife: 5, remain, ...o })
const play = { score: 74, pool: 7.4, anticipation: 5, hasUpcomingTrip: true, upcomingWishes: ['虛構新作 II'], today: { without: 70, events: [] }, events: [ev(1, 'work', '星海旅人', 4, 3.7, { workKind: 'game', stars: 5 }), ev(3, 'food', '巷口牛肉麵', 1, 0.7), ev(6, 'work', '雨夜咖啡館', 2, 0.9, { workKind: 'movie', stars: 4 }), ev(12, 'trip', '南投兩日', 4, 1.7), ev(13, 'trip', '南投兩日', 4, 1.6)] }
const sum = (subsystemId, data) => ({ subsystemId, name: subsystemId, status: 'ok', fetchedAt: `${TODAY}T00:50:00Z`, data })
const muscles = [['胸', 110], ['背', 95], ['腿', 60], ['肩', 88], ['二头肌', 72], ['核心', 40], ['臀', 66], ['三头肌', 80], ['有氧', 120]].map(([name, composite]) => ({ name, composite }))
const summaries = [
  sum('hhi', { displayedScore: 78, happinessIndex: 78, lifeFreedomScore: 81, fitnessHabitScore: 76, calmScore: 68, mindScore: 84, socialScore: 70, travelScore: 74, weights: { lifeFreedomWeight: 0.172, fitnessWeight: 0.124, calmWeight: 0.104, mindWeight: 0.214, socialWeight: 0.172, travelWeight: 0.214 }, mindCombined: { score: 84, ideas: 82.4, insights: { score: 88, count: 9, points: 14 }, report: { date: at(1), total: 75, parts: [{ label: '推進', value: 4, note: '' }, { label: '決策', value: 3, note: '' }, { label: '卡點', value: 2, note: '' }, { label: '覺察', value: 3, note: '' }, { label: '能量', value: 3, note: '' }] } } }),
  sum('pf-cwh', { lifeFreedomIndex: 81, totalAssetsTWD: 12345678, twrr: 0.182, mwrr: 0.143, pacingIndex: 0.92 }),
  sum('fitnessforge', { habitIndex: 76, weeklyScore: 1840, trendPct: 6.2, balanceScore: 33, coverageScore: 71, activityBonusPoints: 4, muscleComposites: muscles, weeklyReport: { weekStart: at(15), weekEnd: at(9), totalScore: 2010, scoreChangePct: 8, stars: 4, rank: 3, totalWeeks: 40, trainingDays: 4, strengthSets: 52, cardioMinutes: 95, dailySteps: 8420, acwr: 1.1, streak: 6, records: [], observations: [{ tone: 'good', text: '有氧連續三週達標' }, { tone: 'warn', text: '核心兩週沒有練到' }], focus: ['核心', '腿'] } }),
  sum('vikunja', { busyIndex: 32, overdueScore: 28, loadScore: 41, stagnationScore: 22, completionScore: 35, taskActions: { overdue: 2, dueToday: 1, dueNext7: 5, doneWeek: 11 } }),
  sum('social-index', { socialScore: 70, relation }),
  sum('travel', { travelScore: 74, play }),
]
const task = (id, title, projectId, start, due, o = {}) => ({ id, title, projectId, start: start === null ? null : at(-start), end: null, due: at(-due), done: false, doneAt: null, priority: 0, percentDone: 0, ...o })
const idea = (i, category, born, status) => ({ id: `IDEA-${i}`, title: `虛構想法 ${i}`, category, dimension: null, source: null, why: null, value: 3, effort: 2, status, bornAt: at(born), lastMentioned: at(Math.max(0, born - 5)), mentions: 2, backfill: false, days: [at(born), at(Math.max(0, born - 5))], history: status === 'new' ? [] : [{ status: 'doing', at: at(Math.max(0, born - 4)) }, ...(status === 'done' ? [{ status: 'done', at: at(Math.max(0, born - 9)) }] : [])], score: 3, scoreWhy: [], weakBoost: false })
const CATS = ['系統', '投資', '健身', '旅遊', '家庭', '工作', '人生']
const ideas = Array.from({ length: 34 }, (_, i) => idea(i, CATS[i % 7], 2 + (i * 7) % 80, i % 6 === 0 ? 'done' : i % 3 === 0 ? 'doing' : 'new'))
const place = (id, name, area, status, o = {}) => ({ id, name, kind: 'food', area, address: null, lat: 24, lng: 121, cuisine: '小吃', tags: [], status, priceLevel: 1, why: null, source: null, mustTry: [], rating: null, addedAt: at(90), visitedAt: status === 'want' ? null : at(20), days: [], mapUrl: null, photos: [], ...o })
const trip = (id, name, from, to, status, area) => ({ id, name, start: at(from), end: at(to), status, area, summary: null, cover: null, placeIds: [], days: [] })
const responses = {
  '/api/sites': { sites: [] }, '/api/dashboard': { summaries, unlocked: true }, '/api/auth/status': { authenticated: true, email: 'test@example.com' },
  '/api/happiness/history': { history: HISTORY },
  '/api/insights': { total: 2, thisMonth: 2, clusters: [{ id: 'c1', name: '時間節奏', count: 2 }], insights: [3, 10, 25, 40].map((n, i) => ({ id: `INS-${at(n)}-a1b2c3d${i}`, date: at(n), time: '09:00', text: '先保住早上，再談效率。', provenance: 'quote', cluster: 'c1', thread: '節奏', relation: 'new', parent: null, links: { people: [], ideas: [], topics: [] } })) },
  '/api/goals': { goals: [{ id: 1, code: 'G-01', title: '把時間自主權拉回自己手上', detail: '', status: 'active', dims: KEYS, createdAt: `${at(30)}T00:00:00Z`, updatedAt: `${at(30)}T00:00:00Z`, checkpoints: [], links: [], titleHistory: [], alignment: { angle: -14, band: 'drift', parts: { dims: -0.2, ideas: null, checkpoints: null, evidence: 0.3 }, note: '' } }] },
  '/api/goals/verdicts': { verdicts: [] },
  '/api/feed/goal-ai': { available: true, payload: { generatedAt: `${TODAY}T00:00:00Z`, goals: [{ code: 'G-01', proposals: [], evidence: KEYS.map((dim, i) => ({ date: at(2 + i * 3), stance: i % 2 ? 'drift' : 'aligned', dim, text: `虛構的一件事 ${i + 1}`, source: 'diary' })) }] } },
  '/api/feed/companion': { available: true, payload: { computedAt: `${TODAY}T00:58:00Z`, date: TODAY, onThisDay: [{ date: '2024-12-22', kind: 'event', title: '全家去看海' }], quietPeople: [{ name: '國中同學小江', lastDate: at(82), daysQuiet: 82, events: 3, lastEvent: '一起吃拉麵', usualGapDays: 20, overdue: 4.1 }], socialDays: [] } },
  '/api/companion/person-actions': { actions: [] },
  '/api/feed/vikunja-gantt': { available: true, payload: { computedAt: `${TODAY}T00:55:00Z`, baseUrl: 'https://example.test', doneDays: 30, projects: [{ id: 1, title: '圖資系統', color: '#5f9bf0' }, { id: 2, title: '家裡', color: '#f29e4c' }], tasks: [task(1, '整理欄位對照表', 1, -6, -2, { priority: 4 }), task(2, '第二版驗收', 1, -3, 4, { percentDone: 40 }), task(3, '年度報告', 1, 0, 9), task(4, '換冷氣濾網', 2, null, 1), task(5, '訂年夜飯', 2, null, 12), task(6, '跨年行程', 2, 6, 10)], undatedOpen: 3, truncated: 0 } },
  '/api/hermes-trips': { available: true, receivedAt: null, trips: [trip('T1', '南投兩日', 13, 12, 'done', '南投'), trip('T2', '花蓮', 100, 97, 'done', '花蓮'), trip('T3', '跨年走走', -9, -11, 'planned', '台東')] },
  '/api/hermes-places': { available: true, receivedAt: null, generatedAt: TODAY, places: [place('F1', '巷口牛肉麵', '台北 大安', 'visited'), place('F2', '海邊小館', '花蓮 市區', 'favorite'), place('F3', '想吃的拉麵', '台中 西區', 'want'), place('F4', '瀑布步道', '南投 埔里', 'want', { kind: 'spot' })] },
  '/api/hermes-ideas': { available: true, generatedAt: TODAY, receivedAt: null, weakest: null, ideas, top: [], weeks: [], mind: null, mindShadow: [] },
  '/api/daily-life': { days: [] },
  '/api/play/works': { works: [] },
  '/api/play/wishes': { wishes: [{ id: null, title: '虛構新作 II', kind: 'game', releaseDate: at(-14), since: at(5) }, { id: 2, title: '想看的紀錄片', kind: 'movie', releaseDate: null, since: at(9) }] },
  '/api/relation/marks': { marks: [{ name: '老同事', pinned: false, daily: false, removed: true }] }, '/api/relation/near': { days: [] }, '/api/settings/retired': { on: false, since: null, log: [] },
  '/api/hermes-graph': { available: true, computedAt: `${TODAY}T00:00:00Z`, graph: { people: [], events: [], cases: [], objects: [], edges: [], caseEdges: [], objectEdges: [], personRelations: [], hubNarratives: [], hubAssessments: [] } },
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', ...(process.env.CHROMIUM_ARGS || '--use-angle=gl-egl --ignore-gpu-blocklist --enable-gpu').split(' ')] })

async function open(viewport, hash, over = {}) {
  const ctx = await browser.newContext({ viewport, hasTouch: viewport.width < 700 })
  await ctx.addInitScript(() => localStorage.setItem('portal_unlocked', 'tok-test'))
  const page = await ctx.newPage(), errors = [], writes = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.clock.setFixedTime(new Date(`${TODAY}T01:00:00Z`))
  await page.route('**/*', async (route) => {
    const r = route.request(), u = new URL(r.url()), p = u.pathname
    if (u.origin !== BASE) return process.env.E2E_FONTS ? route.continue() : route.abort()
    if (!p.startsWith('/api/')) return route.continue()
    if (r.method() !== 'GET') writes.push(`${r.method()} ${p}`)
    const src = p in over ? over[p] : responses[p]
    return route.fulfill({ status: src === undefined ? 404 : src === null ? 500 : 200, contentType: 'application/json', body: JSON.stringify(src ?? {}) })
  })
  await page.goto(`${BASE}/${hash}`)
  return { ctx, page, errors, writes }
}
/** 整頁長圖：把捲動容器攤開再截 */
async function long(page, file) {
  const h = await page.evaluate(() => document.getElementById('meridian-scroll').scrollHeight)
  const { width, height } = page.viewportSize()
  await page.evaluate(() => { document.querySelector('.hsk-hero').style.height = `${innerHeight - 56}px` })
  await page.setViewportSize({ width, height: Math.min(h + 60, 7000) })
  await page.waitForTimeout(900)
  await page.screenshot({ path: path.join(SHOTS, file) })
  await page.setViewportSize({ width, height })
}
const READY = '[data-testid="horizon-life"][data-ready="true"]'
const WIDE = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 }
const OWN = { lifeFreedom: ['story-finance'], fitness: ['story-body', 'story-muscles', 'fitness-weekly-report'], calm: ['story-calm', 'dp-gantt'], mind: ['mc-funnel', 'mc-map', 'story-mind'], social: ['core-circle', 'quiet-people', 'on-this-day'], travel: ['play-events', 'wish-list', 'play-wants', 'tc-cal', 'tc-foot'] }
// 使用者 2026-12-22：「我不要這種模式」：頁面上不能有任何要他自己登記的東西
const INPUTS = '.hsk-body :is(input, textarea, select, form)'
const WRITE_WORDS = /登記|新增|刪除|已聯絡|暫緩|不再提醒$|釘選|移出$|今天親近|存檔|送出/

async function look(name, viewport, k) {
  const { ctx, page, errors, writes } = await open(viewport, `#dim/${k}`)
  const at = `${name} ${k}`
  await page.waitForSelector(READY, { timeout: 30000 })
  await page.waitForSelector('[data-testid="dp-chart"]', { timeout: 15000 })
  for (const id of OWN[k]) await page.waitForSelector(`[data-testid="${id}"]`, { timeout: 8000 }).catch(() => {})
  if (!SHOTS_ONLY) {
    const missing = []
    for (const id of OWN[k]) if (await page.locator(`[data-testid="${id}"]`).count() !== 1) missing.push(id)
    check(`${at}：自己的段落各出現一次`, missing.length === 0, missing.join('、'))
    const r = await page.evaluate(([inputs]) => {
      const body = document.querySelector('.hsk-body'), box = document.getElementById('meridian-scroll')
      const fits = (el) => { for (let e = el.parentElement; e && e !== body; e = e.parentElement) if (/auto|scroll/.test(getComputedStyle(e).overflowX)) return true; return false }
      const text = [...body.querySelectorAll('*')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && e.getClientRects().length)
      return {
        inputs: document.querySelectorAll(inputs).length, buttons: [...body.querySelectorAll('button')].map((b) => b.textContent.trim()),
        wide: box.scrollWidth - box.clientWidth,
        out: text.filter((e) => { const q = e.getBoundingClientRect(); return (q.right > innerWidth + 1 || q.left < -1) && !fits(e) }).map((e) => e.textContent.trim().slice(0, 20)),
        small: text.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 14).map((e) => `${e.textContent.trim().slice(0, 14)} ${getComputedStyle(e).fontSize}`),
        cards: body.querySelectorAll('.hm-card, .hm-h, .dp-kv, .dp-stats').length,
        emoji: (body.innerText.match(/\p{Extended_Pictographic}/gu) ?? []).filter((c) => !'↗◆'.includes(c)),
      }
    }, [INPUTS])
    check(`${at}：沒有輸入欄、沒有登記或操作按鈕`, r.inputs === 0 && !r.buttons.some((b) => WRITE_WORDS.test(b)), `${r.inputs} 個欄位；${r.buttons.filter((b) => WRITE_WORDS.test(b)).join('、')}`)
    check(`${at}：不往旁邊溢出`, r.wide <= 1 && r.out.length === 0, `${r.wide}；${r.out.join('、')}`)
    check(`${at}：字不小於 14px、沒有舊卡片框與表情符號`, r.small.length === 0 && r.cards === 0 && r.emoji.length === 0, [...r.small.slice(0, 5), r.cards, ...r.emoji].join('、'))
    const near = page.locator('[data-testid="dp-range-30"]'); await near.click()
    check(`${at}：走勢切到 30 天`, await near.getAttribute('aria-pressed') === 'true' && /近 30 天/.test(await page.locator('[data-testid="dp-chart"] svg').getAttribute('aria-label')))
    const ridge = await page.locator('[data-testid="dp-chart"]').boundingBox()
    await page.locator('[data-testid="dp-chart"]').hover({ position: { x: ridge.width / 2, y: ridge.height / 2 } })
    check(`${at}：移到線上看得到那天`, await page.locator('.dimp-ridge .rule').count() === 1)
    await page.locator('[data-testid="dp-detail-toggle"]').click()
    check(`${at}：分數怎麼來展得開`, await page.locator('[data-testid="dp-detail"] dl > div').count() >= 3)
    check(`${at}：沒有寫入請求、沒有錯誤`, writes.length === 0 && errors.length === 0, [...writes, ...errors].join('、'))
  } else await page.waitForTimeout(1200)
  await long(page, `${k}-${name}.png`)
  await ctx.close()
}
async function one(title, viewport, hash, over, fn) {
  const { ctx, page, errors } = await open(viewport, hash, over)
  await fn(page).catch((e) => check(title, false, e.message.split('\n')[0]))
  if (errors.length) check(`${title}：沒有錯誤`, false, errors.join('、'))
  await ctx.close()
}
try {
  for (const [name, vp] of [['pc', WIDE], ['phone', PHONE]]) await Promise.all([KEYS.slice(0, 3), KEYS.slice(3)].map(async (ks) => { for (const k of ks) await look(name, vp, k) }))
  if (!SHOTS_ONLY) await Promise.all([
    one('來源全壞', WIDE, '#dim/social', { '/api/feed/companion': null, '/api/companion/person-actions': null, '/api/relation/marks': null, '/api/settings/retired': null, '/api/daily-life': null }, async (page) => {
      await page.waitForSelector(READY, { timeout: 30000 })
      check('陪伴來源壞掉，核心圈照樣看得到', await page.locator('[data-testid="core-person"]').count() === 4)
    }),
    one('提醒設定讀不到', PHONE, '#dim/social', { '/api/companion/person-actions': null }, async (page) => {
      await page.waitForSelector('[data-testid="quiet-people"]', { timeout: 30000 }); await page.waitForTimeout(500)
      const t = await page.locator('[data-testid="quiet-people"]').innerText()
      check('提醒設定讀不到就不列名單', t.includes('暫時讀不到') && !t.includes('小江'), t)
    }),
    one('舊後端', PHONE, '#dim/travel', { '/api/dashboard': { summaries: [summaries[0]], unlocked: true }, '/api/play/wishes': null, '/api/happiness/history': { history: [] } }, async (page) => {
      await page.waitForSelector(READY, { timeout: 30000 }); await page.waitForTimeout(500)
      check('子系統沒資料也不會壞', await page.locator('[data-testid="wish-list"]').count() === 1 && await page.locator('[data-testid="page-broken"]').count() === 0)
    }),
    one('首頁', PHONE, '', {}, async (page) => {
      await page.waitForSelector('[data-testid="today-signals"]', { state: 'attached', timeout: 30000 })
      const t = await page.locator('.hsk-body').innerText()
      check('首頁沒有快速登記', !/快速登記|登記/.test(t) && await page.locator('.hsk-body :is(textarea, select, input:not([data-testid="hsk-save"]))').count() === 0)
    }),
  ])
} finally { await browser.close(); server.close() }
if (!SHOTS_ONLY) { const bad = results.filter((x) => !x).length; console.log(`\n${results.length - bad}/${results.length} 通過`); process.exitCode = bad ? 1 : 0 }
