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
/** E2E_ONLY=look,haul,head,taps,rest 只跑其中幾段（可分開並行）；不給就全跑 */
const part = (n) => !process.env.E2E_ONLY || process.env.E2E_ONLY.split(',').includes(n)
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
// ── 6.3.0 場景要的內容：做了什麼、練了什麼、想了什麼，全部虛構 ──
const MET = {
  老婆: [[0, '一起吃晚餐', ['女兒']], [1, '散步買冰', ['女兒']], [3, null, [], 'intimate'], [6, '窩著看電影'], [13, '逛街買外套']],
  女兒: [[0, '一起吃晚餐', ['老婆']], [1, '散步買冰', ['老婆']], [4, '陪她畫畫'], [9, '去公園玩球']],
  爸爸: [[4, '陪他去醫院拿藥'], [11, '一起吃晚餐', ['媽媽']], [19, null, [], 'none', 'call'], [40, '幫他修水龍頭'], [60, '回家過節', ['媽媽', '姊姊']], [86, '去菜市場']],
  媽媽: [[6, '一起包水餃'], [11, '一起吃晚餐', ['爸爸']], [24, '聊過年要買什麼', [], 'none', 'call'], [31, '陪她買外套'], [60, '回家過節', ['爸爸', '姊姊']]],
  阿明: [[12, '騎車去北海岸'], [21, '傳訊息聊新車', [], 'none', 'text'], [29, '吃熱炒', ['阿德']], [50, '騎車去烏來'], [62, '吃熱炒']],
  大學同學志偉: [[58, '吃火鍋，聊到半夜'], [71, '看他新家'], [84, null, [], 'none', 'call']],
  姊姊: [[17, '帶小孩去公園'], [43, null, [], 'none', 'call'], [60, '回家過節', ['爸爸', '媽媽']]],
  阿德: [[29, '吃熱炒', ['阿明']], [44, '打球'], [59, '打球'], [76, '打球']],
  雅婷: [[36, '喝咖啡'], [66, '傳訊息', [], 'none', 'text'], [88, '交換了一本舊相簿']],
}
relation.core.push(person('姊姊', 17, 20, 'ok'), person('阿德', 29, 16, 'due'), person('雅婷', 36, 25, 'ok'))
responses['/api/feed/companion'].payload.relationSince = at(88)
responses['/api/feed/companion'].payload.relationDays = Object.entries(MET).flatMap(([name, l]) => l.map(([n, what, mates = [], quality = 'together', type = 'face_to_face']) => ({ date: at(n), name, type, nature: 'social', quality, category: 'other', ...(what ? { what } : {}), ...(mates.length ? { with: mates } : {}) })))
const GYM = [['深蹲', '腿推'], ['槓鈴臥推', '啞鈴飛鳥', '三頭下壓'], ['跑步'], ['硬舉', '引體向上', '啞鈴彎舉'], ['肩推', '側平舉', '平板支撐'], ['飛輪'], ['臀推', '保加利亞分腿蹲']]
const LIFE = Array.from({ length: 90 }, (_, n) => n).filter((n) => n % 9 !== 4 && n % 3 !== 1 && !(n < 16 && [4, 6].includes(n % 7))).map((n) => ({ date: at(n), socialPeople: 0, socialNames: [], newPlaces: [], trip: null, workouts: GYM[n % 7], works: [], insights: [], coreNames: [], reconnected: [] }))
responses['/api/daily-life'] = { days: LIFE }
const G = responses['/api/feed/vikunja-gantt'].payload
G.tasks.push(task(20, '繳牌照稅', 2, null, 3), task(21, '備份舊照片', 2, null, 16), task(22, '打電話給保險業務', 2, null, 6), task(23, '測試新版匯入', 1, -2, 1), task(24, '跟廠商開會', 1, 0, 12), task(25, '寫教學文件', 1, 4, 24), task(26, '整理工具箱', 2, null, -9), task(27, '訂年度體檢', 2, null, 35), task(28, '修後陽台紗窗', 2, null, 2, { done: true, doneAt: at(2) }), task(29, '交圖資清單', 1, -8, -3, { done: true, doneAt: at(4) }))
const TH = [['c1', '時間節奏', ['節奏', '早晨'], ['先保住早上，再談效率', '會議排在下午，早上才有整塊時間', '忙的時候更要睡飽', '早起不是目的，安靜才是', '一天只要真的推進一件事']], ['c2', '帶人', ['授權', '回饋'], ['交代事情先講為什麼', '等對方說完再給意見', '授權之後要忍住不插手', '稱讚要講具體做了什麼']], ['c3', '投資紀律', ['紀律'], ['下跌時先看現金流', '加碼前先寫下理由', '不懂的東西不要因為便宜就買']], ['c4', '家庭', ['陪伴', '爸媽'], ['陪女兒的時候手機放遠一點', '爸爸要的不是答案，是有人聽', '吵架先抱抱再講道理']]]
const RELS = ['new', 'reinforce', 'refine', 'reinforce', 'overturn']
const INS = TH.flatMap(([c, , th, l], g) => l.map((text, i) => ({ id: `INS-${at(2 + g * 3 + i * 13)}-a1b2c3${g}${i}`, date: at(2 + g * 3 + i * 13), time: '09:00', text, provenance: 'quote', cluster: c, thread: th[i % th.length], relation: RELS[(i + g) % 5], parent: null, links: { people: [], ideas: [], topics: [] } })))
responses['/api/insights'] = { total: INS.length, thisMonth: 6, clusters: TH.map(([id, name, , l]) => ({ id, name, count: l.length })), insights: INS }
responses['/api/hermes-trips'].trips[0].days = [{ date: at(13), title: '清境看羊', placeIds: [], entries: [{ time: '10:00', text: '風很大，羊跑過來要吃的', photos: [], photosPending: 0 }] }, { date: at(12), title: null, placeIds: [], entries: [{ time: '08:00', text: '早上去爬山，看到雲海', photos: [], photosPending: 0 }] }]
play.events.push(ev(20, 'work', '山裡的圖書館', 2, 0.1, { workKind: 'book', stars: 4 }), ev(31, 'work', '夜市偵探', 0.5, 0, { workKind: 'series', stars: 3 }), ev(9, 'food', '海邊小館', 2, 0.6))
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

const T = (page, id) => page.locator(`[data-testid="${id}"]`)
const seen = (page) => page.locator('.ds-tag').evaluateAll((l) => l.map((e, i) => { const q = e.getBoundingClientRect(); return { i, on: getComputedStyle(e).opacity > 0.9 && e.style.pointerEvents !== 'none', name: e.querySelector('b')?.textContent ?? '', x: q.x, y: q.y, w: q.width, h: q.height } }).filter((x) => x.on))
/** 場景裡真的動手玩一輪：點、翻、鍵盤、篩選、拖時間、重播、換面向 */
async function hands(page, at, k, phone, writes) {
  const title = async () => (await T(page, 'life-title').innerText()).replace(/\u2060/g, '')
  const tags = await seen(page), first = await title()
  check(`${at}：場景起得來，東西有名字、有標題`, await page.locator('.hsk-gl canvas, .ds-layer canvas').count() >= 1 && tags.length >= 3 && first.length > 3, `${tags.length} 個名字；${first}`)
  check(`${at}：名字不互相疊到`, !tags.some((a, i) => tags.some((b, j) => j > i && a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1)))
  const fit = await page.evaluate(() => {
    const hero = document.querySelector('.ds-hero'), rail = document.querySelector('.mobile-rail')?.getBoundingClientRect(), floor = rail && rail.height ? rail.top : innerHeight
    const text = [...hero.querySelectorAll('*'), ...document.querySelectorAll('.ds-tag *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && e.getClientRects().length)
    return { out: text.filter((e) => { const q = e.getBoundingClientRect(); return q.left < -1 || q.right > innerWidth + 1 || q.bottom > floor + 1 }).map((e) => e.textContent.trim().slice(0, 16)), small: text.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 14).map((e) => e.textContent.trim().slice(0, 16)), fields: [...hero.querySelectorAll('input, textarea, select, form')].map((e) => e.id) }
  })
  check(`${at}：第一屏的字都在畫面內、不小於 14px，只有時間軸能拖`, fit.out.length === 0 && fit.small.length === 0 && fit.fields.join() === 'hsk-day', JSON.stringify(fit))
  // 每個看得到名字的東西都點得開，內容有字
  let bad = []
  for (const t of tags.slice(0, 5)) {
    await page.locator('.ds-tag').nth(t.i).evaluate((e) => e.click())
    const ok = await T(page, 'ds-card').waitFor({ timeout: 2500 }).then(() => true, () => false)
    if (!ok || !(await T(page, 'ds-card').locator('h2').innerText()).trim() || /undefined|NaN|null/.test(await T(page, 'ds-card').innerText())) bad.push(t.name)
    await page.keyboard.press('Escape'); await page.waitForTimeout(150)
  }
  check(`${at}：點得開，Esc 退回全景`, bad.length === 0 && await T(page, 'ds-card').count() === 0 && (await page.evaluate(() => location.hash)) === `#dim/${k}`, bad.join('、'))
  // 打開卡片時，時間軸和底下的按鈕不能被壓住（矮螢幕也是）
  if (!phone) {
    const old = page.viewportSize(), over = []
    for (const size of [{ width: 1280, height: 600 }, { width: 1366, height: 657 }, old]) {
      await page.setViewportSize(size); await page.waitForTimeout(500)
      for (const t of tags.slice(0, 6)) {
        await page.locator('.ds-tag').nth(t.i).evaluate((e) => e.click()); await T(page, 'ds-card').waitFor(); await page.waitForTimeout(500)
        const r = await page.evaluate(() => { const c = document.querySelector('.ds-card').getBoundingClientRect(), b = document.querySelector('.ds-bar').getBoundingClientRect(), k = document.querySelector('[data-testid="ds-back"]').getBoundingClientRect(); return c.bottom <= b.top + 1 && k.bottom <= c.bottom + 1 })
        if (!r) over.push(`${size.width}×${size.height} ${t.name}`)
        await page.keyboard.press('Escape'); await page.waitForTimeout(80)
      }
    }
    await page.waitForTimeout(300)
    check(`${at}：卡片不壓時間軸`, over.length === 0, over.join('、'))
  }
  // 有很多筆的那個：按鈕、左右鍵都翻得動
  let turned = null
  for (const t of tags) {
    await page.locator('.ds-tag').nth(t.i).evaluate((e) => e.click()); await T(page, 'ds-card').waitFor()
    const older = T(page, 'ds-older')
    if (await older.count() && await older.isEnabled()) {
      const read = async () => (await T(page, 'ds-card').locator('h2, .ds-now, .ds-sub').allInnerTexts()).join('|')
      const a = await read(); await older.click(); await page.waitForTimeout(150); const b = await read()
      await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150); const c = await read()
      turned = [a, b, c]
    }
    await T(page, 'ds-back').click(); await page.waitForTimeout(100)
    if (turned) break
  }
  if (k !== 'lifeFreedom' || turned) check(`${at}：翻得到別筆，右鍵翻回來`, !!turned && turned[0] !== turned[1] && turned[2] === turned[0], JSON.stringify(turned))
  // 篩選
  const chips = page.locator('[data-testid^="ds-chip-"]')
  if (await chips.count()) {
    await chips.first().click(); const on = await chips.first().getAttribute('aria-pressed')
    await page.keyboard.press('Escape'); await page.waitForTimeout(100)
    check(`${at}：只點亮一類，Esc 取消`, on === 'true' && await chips.first().getAttribute('aria-pressed') === 'false')
  } else check(`${at}：有分類可以點亮`, false)
  // 拖時間、重播
  await T(page, 'hsk-day').fill('40'); await page.waitForTimeout(400)
  const past = await title(), out = await T(page, 'hsk-out').innerText()
  check(`${at}：拖到過去，日期跟著變`, !/^今天/.test(out) && past.length > 2, `${out}｜${past}`)
  await T(page, 'hsk-today').click(); await page.waitForTimeout(200)
  check(`${at}：回到今天，標題還原`, await T(page, 'hsk-day').inputValue() === '89' && await title() === first, await title())
  await T(page, 'ds-play').click(); await page.waitForTimeout(1500)
  const mid = Number(await T(page, 'hsk-day').inputValue()); await T(page, 'ds-play').click(); await page.waitForTimeout(400)
  const stop = Number(await T(page, 'hsk-day').inputValue()); await page.waitForTimeout(400)
  check(`${at}：重播會走、按了會停`, mid > 2 && mid < 60 && Number(await T(page, 'hsk-day').inputValue()) === stop, `${mid} ${stop}`)
  await T(page, 'hsk-today').click(); await page.waitForTimeout(200)
  check(`${at}：玩一輪沒有寫入任何東西`, writes.length === 0, writes.join('、'))
}
/** 真的用滑鼠把東西拉過來 */
/** 分數在頁首底下、標題一個字都沒被截掉、面向按鈕還在第一屏；空字串＝沒問題 */
const fitsHead = (page) => page.evaluate(() => {
  const q = (id) => document.querySelector(`[data-testid="${id}"]`), n = q('life-score').getBoundingClientRect(), h = q('life-title'), six = document.querySelector('.ds-six').getBoundingClientRect(), chips = document.querySelector('.ds-chips')?.getBoundingClientRect(), more = q('ds-more').getBoundingClientRect()
  return [n.top < 56 ? `分數上緣 ${Math.round(n.top)}` : '', h.scrollHeight > h.clientHeight + 3 ? `標題被截：${h.innerText}` : '', six.bottom > innerHeight + 1 ? `面向按鈕底 ${Math.round(six.bottom)}` : '', chips && more.bottom > chips.top + 1 ? '說明壓到分類' : ''].filter(Boolean).join('；')
})
/** 名字與標題全部變得很長 */
const stretch = (x) => Array.isArray(x) ? x.map(stretch) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, ['name', 'title', 'summary'].includes(k) && typeof v === 'string' ? `${v}這是一個故意寫得非常非常長的名稱用來看版面會不會壞掉` : stretch(v)])) : x
async function head(k, long) {
  await one(`標題與分數 ${k}`, WIDE, `#dim/${k}`, long ? stretch(responses) : {}, async (page) => {
    await page.waitForSelector(READY, { timeout: 30000 }); const bad = new Set()
    for (const size of [{ width: 1280, height: 600 }, { width: 1366, height: 657 }, WIDE, PHONE]) {
      await page.setViewportSize(size); await page.waitForTimeout(250)
      const look = async (what) => { const b = await fitsHead(page); if (b) bad.add(`${size.width}×${size.height} ${what}：${b}`) }
      for (let d = 1; d <= 89; d += 4) { await T(page, 'hsk-day').fill(String(d)); await page.waitForTimeout(20); await look(`第 ${d} 天`) }
      for (const c of await page.locator('.ds-chips button').all()) { await c.click(); await page.waitForTimeout(30); await look(await c.innerText()); await c.click() }
    }
    check(`${k}：${long ? '名字極長' : '平常的資料'}，每一天、每一類的分數與標題都看得完整`, bad.size === 0, [...bad].slice(0, 6).join(' | '))
  })
}
/** 手機：手指壓在星旁的字上，直滑要捲頁、橫滑要翻、輕點要換到那則 */
async function fingers() {
  await one('手指壓在字上', PHONE, '#dim/mind', {}, async (page) => {
    await page.waitForSelector(READY, { timeout: 30000 }); await page.waitForTimeout(1200)
    const cdp = await page.context().newCDPSession(page), touch = async (from, to) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] }); for (let i = 1; i <= 10 && to; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + (to.x - from.x) * i / 10, y: from.y + (to.y - from.y) * i / 10 }] }); await page.waitForTimeout(16) } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(700) }
    const spot = (sel) => page.locator(sel).evaluateAll((l) => l.filter((e) => e.style.opacity === '1' && e.style.pointerEvents !== 'none').map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, t: e.textContent } }))
    const top = () => page.evaluate(() => document.getElementById('meridian-scroll').scrollTop), now = () => T(page, 'ds-now').innerText()
    const tag = (await spot('.ds-tag'))[0]; await touch(tag)
    check('手機：輕點名字會靠近看', await T(page, 'ds-card').count() === 1, tag.t)
    await page.waitForTimeout(1200)
    const a = await now(), n = (await spot('.ds-note'))[0]
    await touch(n, { x: n.x > 195 ? n.x - 150 : n.x + 150, y: n.y }); const b = await now()
    const back = (await spot('.ds-note')); if (n.x <= 195 && a === b) await touch(back[0], { x: back[0].x - 100, y: back[0].y })
    check('手機：手指壓在星旁的字上橫滑，會翻', await now() !== a, `${n.t}：${a} → ${await now()}`)
    await page.waitForTimeout(900); let hit = null
    for (const m of await spot('.ds-note')) { const was = await now(); await touch(m); if (await now() !== was) { hit = m.t; break } }
    check('手機：輕點星旁的字會換到那則', hit !== null && await T(page, 'ds-card').count() === 1, hit ?? '')
    const m = (await spot('.ds-note'))[0]; await touch(m, { x: m.x, y: Math.max(40, m.y - 220) })
    check('手機：手指壓在星旁的字上直滑，會捲頁', await top() > 60, String(await top()))
  })
}
/** 每個名字都真的點一次（手指、滑鼠），卡片要開對、而且留著 */
async function taps(k, mouse) {
  await one(`輕點名字 ${k}`, PHONE, `#dim/${k}`, {}, async (page) => {
    await page.waitForSelector(READY, { timeout: 30000 }); await page.waitForTimeout(1200)
    const names = (await seen(page)).map((x) => x.i), bad = []; let n = 0
    for (const i of names) {
      // 鏡頭還在飛回去時名字也在動：等它停下來再點
      let t = null
      for (let k = 0; k < 20; k++) { const u = (await seen(page)).find((x) => x.i === i); if (t && u && Math.hypot(u.x - t.x, u.y - t.y) < 2) { t = u; break } t = u ?? null; await page.waitForTimeout(150) }
      if (!t) continue
      n++; const x = t.x + t.w / 2, y = t.y + t.h / 2
      if (mouse) await page.mouse.click(x, y); else await page.touchscreen.tap(x, y)
      await T(page, 'ds-card').waitFor({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(450) // 開了還要留得住
      const got = (await T(page, 'ds-card').locator('h2').allInnerTexts())[0] ?? '沒有卡片', on = await page.locator('.ds-tag').nth(i).getAttribute('aria-pressed')
      if (on !== 'true' || (await page.evaluate(() => location.hash)) !== `#dim/${k}`) bad.push(`${t.name}→${got}`)
      await page.keyboard.press('Escape'); await page.waitForTimeout(700)
    }
    check(`${k}：${mouse ? '觸控裝置接滑鼠點' : '手指輕點'}每個名字，卡片都打開並留著`, n >= 2 && bad.length === 0, `${n} 個；${bad.join('、')}`)
  })
}
async function haul(k, want, no) {
  await one(`拉過來 ${k}`, WIDE, `#dim/${k}`, {}, async (page) => {
    await page.waitForSelector(READY, { timeout: 30000 }); await page.waitForTimeout(2500)
    const before = await T(page, 'life-title').innerText(); let said = '', whole = ''
    for (const t of await seen(page)) {
      if (no.includes(t.name)) continue
      const x = t.x + t.w / 2, y = t.y + t.h + 22
      await page.mouse.move(x, y); await page.mouse.down()
      for (let i = 1; i <= 10; i++) { await page.mouse.move(x + (k === 'fitness' ? i * 42 : 0), y + (k === 'fitness' ? 0 : i * (560 - y) / 10)); await page.waitForTimeout(35) }
      said = (await T(page, 'life-title').innerText()).replace(/\u2060/g, ''); whole = await fitsHead(page); await page.screenshot({ path: path.join(SHOTS, `pull-${k}.png`) }); await page.mouse.up(); await page.waitForTimeout(400)
      if (await T(page, 'ds-back').count()) await T(page, 'ds-back').click()
      if (want.test(said)) break
    }
    check(`拉過來 ${k}：標題說會怎樣，不改任何紀錄`, want.test(said) && whole === '', `${before} → ${said} ${whole}`)
  })
}
/** 石像：按在身上任何地方拖都會轉身，前後跟著對調 */
async function spin() {
  await one('轉石像', WIDE, '#dim/fitness', {}, async (page) => {
    await page.waitForSelector(READY, { timeout: 30000 }); await page.waitForTimeout(3000)
    const behind = () => page.locator('.is-behind').count()
    const before = await behind()
    await page.mouse.move(930, 290); await page.mouse.down(); for (let i = 1; i <= 12; i++) { await page.mouse.move(930 - i * 60, 290); await page.waitForTimeout(30) } await page.mouse.up(); await page.waitForTimeout(1500)
    const after = await behind()
    check('轉石像：按在身上拖也轉得動，沒有打開卡片', after !== before && await T(page, 'ds-card').count() === 0, `在背面的從 ${before} 個變 ${after} 個`)
  })
}
async function look(name, viewport, k) {
  const { ctx, page, errors, writes } = await open(viewport, `#dim/${k}`)
  const at = `${name} ${k}`
  await page.waitForSelector(READY, { timeout: 30000 })
  await page.waitForTimeout(1500)
  if (!SHOTS_ONLY) await hands(page, at, k, viewport === PHONE, writes)
  await T(page, 'ds-list-toggle').click()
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
        emoji: (body.innerText.match(/\p{Extended_Pictographic}/gu) ?? []).filter((c) => !'↗◆◀▶'.includes(c)),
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
async function openList(page) { if (await T(page, 'ds-list').getAttribute('open') === null) await T(page, 'ds-list-toggle').click() }
async function one(title, viewport, hash, over, fn) {
  const { ctx, page, errors } = await open(viewport, hash, over)
  await fn(page).catch((e) => check(title, false, e.message.split('\n')[0]))
  if (errors.length) check(`${title}：沒有錯誤`, false, errors.join('、'))
  await ctx.close()
}
try {
  if (part('look')) for (const [name, vp] of [['pc', WIDE], ['phone', PHONE]]) await Promise.all([KEYS.slice(0, 3), KEYS.slice(3)].map(async (ks) => { for (const k of ks) await look(name, vp, k) }))
  if (!SHOTS_ONLY && part('haul')) await Promise.all([spin(), haul('social', /見一面/, ['老婆', '女兒']), haul('calm', /逾期 \d+ 件變 \d+ 件|三天內要交的 \d+ 件變 \d+ 件/, [])])
  if (!SHOTS_ONLY && part('head')) { await fingers(); for (const l of [false, true]) await Promise.all([KEYS.slice(0, 3), KEYS.slice(3)].map(async (ks) => { for (const k of ks) await head(k, l) })) }
  if (!SHOTS_ONLY && part('taps')) await Promise.all([KEYS.slice(0, 3), KEYS.slice(3)].map(async (ks) => { for (const k of ks) await taps(k, false); await taps(ks[1], true) }))
  if (!SHOTS_ONLY && part('rest')) await Promise.all([
    one('換面向', WIDE, '#dim/social', {}, async (page) => {
      await page.waitForSelector(READY, { timeout: 30000 })
      for (const k of ['calm', 'mind', 'fitness', 'travel', 'lifeFreedom', 'social']) { await T(page, `life-dim-${k}`).click(); await page.waitForFunction((x) => location.hash === `#dim/${x}`, k); await page.waitForSelector(READY, { timeout: 15000 }); await page.waitForTimeout(300) }
      check('六面輪一圈，場景不會越疊越多', await page.locator('.ds-layer').count() === 1 && await page.locator('.ds-layer canvas').count() === 1)
      await page.keyboard.press('Escape'); await page.waitForSelector('[data-testid="horizon-home"]', { timeout: 5000 })
      check('全景按 Esc 回首頁，場景收掉', await page.locator('.ds-layer').count() === 0)
    }),
    one('減少動態', PHONE, '#dim/calm', {}, async (page) => {
      await page.emulateMedia({ reducedMotion: 'reduce' }); await page.reload(); await page.waitForSelector(READY, { timeout: 30000 }); await page.waitForTimeout(800)
      check('減少動態：場景靜止、沒有重播，照樣點得開', await T(page, 'ds-play').count() === 0 && (await seen(page)).length > 2)
      await page.locator('.ds-tag').nth((await seen(page))[0].i).evaluate((e) => e.click())
      check('減少動態：卡片打得開', await T(page, 'ds-card').waitFor({ timeout: 3000 }).then(() => true, () => false))
    }),
    one('沒有 WebGL', PHONE, '#dim/social', {}, async (page) => {
      await page.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return k === 'webgl2' ? null : g.call(this, k, ...a) } })
      await page.reload(); await page.waitForSelector('[data-testid="life-score"]', { timeout: 30000 }); await page.waitForSelector('[data-testid="core-circle"]', { timeout: 15000 })
      check('沒有 WebGL：清單直接打開，分數和核心圈都在', await page.locator('.ds-layer canvas').count() === 0 && await T(page, 'life-score').isVisible())
    }),
    one('來源全壞', WIDE, '#dim/social', { '/api/feed/companion': null, '/api/companion/person-actions': null, '/api/relation/marks': null, '/api/settings/retired': null, '/api/daily-life': null }, async (page) => {
      await page.waitForSelector(READY, { timeout: 30000 }); await openList(page); await page.waitForSelector('[data-testid="core-person"]', { timeout: 8000 }).catch(() => {})
      check('陪伴來源壞掉，核心圈照樣看得到', await page.locator('[data-testid="core-person"]').count() === relation.core.filter((c) => c.state !== 'daily').length)
    }),
    one('提醒設定讀不到', PHONE, '#dim/social', { '/api/companion/person-actions': null }, async (page) => {
      await page.waitForSelector(READY, { timeout: 30000 })
      check('提醒設定讀不到：海上也不放很久沒聯絡的人', !(await page.locator('.ds-tags').innerText()).includes('小江'))
      await openList(page); await page.waitForSelector('[data-testid="quiet-people"]', { timeout: 30000 }); await page.waitForTimeout(500)
      const t = await page.locator('[data-testid="quiet-people"]').innerText()
      check('提醒設定讀不到就不列名單', t.includes('暫時讀不到') && !t.includes('小江'), t)
    }),
    ...[['不再提醒', { '/api/companion/person-actions': { actions: [{ name: '已故長輩', action: 'never', until: null }] } }], ['已移出', { '/api/relation/marks': { marks: [{ name: '已故長輩', pinned: false, daily: false, removed: true }] } }], ['設定讀不到', { '/api/companion/person-actions': null }], ['已聯絡', { '/api/companion/person-actions': { actions: [{ name: '已故長輩', action: 'contacted', until: null, reason: null, updatedAt: `${at(3)}T03:00:00Z` }] } }], ['沒有設定', {}]].flatMap(([why, over]) => [[why, over, false], [`${why}（也在很久沒聯絡名單）`, over, true]]).map(([why, over, listed]) => one(`圈外的人 ${why}`, WIDE, '#dim/social', { '/api/feed/companion': (() => { const f = structuredClone(responses['/api/feed/companion']); f.payload.relationDays.push({ date: at(45), name: '已故長輩', type: 'face_to_face', nature: 'social', quality: 'together', category: 'other', what: '去醫院看他' }); if (listed) f.payload.quietPeople.unshift({ name: '已故長輩', lastDate: at(45), daysQuiet: 45, events: 2, lastEvent: '去醫院看他', usualGapDays: 10, overdue: 3 }); return f })(), ...over }, async (page) => {
      await page.waitForSelector(READY, { timeout: 30000 }); await page.waitForTimeout(600)
      const has = (await page.locator('.ds-tags').innerHTML()).includes('已故長輩')
      const want = /^(沒有設定|已聯絡)/.test(why)
      check(`圈外的人：${why}${want ? '看得到' : '不出現'}`, has === want)
      if (listed && !want) { await openList(page); await page.waitForSelector('[data-testid="quiet-people"]', { timeout: 30000 }); await page.waitForTimeout(500); check(`清單：${why}不列`, !(await page.locator('[data-testid="quiet-people"]').innerText()).includes('已故長輩')) }
    })),
    one('舊後端', PHONE, '#dim/travel', { '/api/dashboard': { summaries: [summaries[0]], unlocked: true }, '/api/play/wishes': null, '/api/happiness/history': { history: [] } }, async (page) => {
      await page.waitForSelector(READY, { timeout: 30000 }); await openList(page); await page.waitForTimeout(500)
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
