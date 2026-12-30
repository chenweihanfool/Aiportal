// 海面測試用的靜態伺服器與假 API（全虛構資料）；sea*.e2e.mjs 都用這份
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist/public')
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }
const server = http.createServer((rq, res) => {
  if (/^\/sample-\d\.svg$/.test(rq.url)) { res.writeHead(200, { 'content-type': 'image/svg+xml' }); return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="800" height="500" fill="#7a4a2a"/><circle cx="400" cy="270" r="150" fill="#f3e3c8"/></svg>') }
  let p = path.join(DIST, new URL(rq.url, 'http://x').pathname)
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, 'index.html')
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' })
  res.end(fs.readFileSync(p))
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`

const TODAY = '2026-12-23'
const at = (n) => new Date(Date.parse(`${TODAY}T00:00:00Z`) - n * 86400000).toISOString().slice(0, 10)
const KEYS = ['lifeFreedom', 'fitness', 'calm', 'mind', 'social', 'travel']
const HISTORY = Array.from({ length: 200 }, (_, j) => 199 - j).filter((n) => n < 18 || n > 21).map((n) => ({
  date: at(n), displayedScore: Math.round(70 + 6 * Math.sin(n / 9)), formula: 'v4',
  components: Object.fromEntries(KEYS.map((k, i) => [k, Math.round(66 + i * 3 + 9 * Math.sin(n / (7 + i) + i * 2) + 4 * Math.sin(n * 1.7 + i))])),
}))
const person = (name, daysSince, gapDays, state, o = {}) => ({ name, score: 9, lastDate: at(daysSince), daysSince, gapDays, care: state === 'daily' ? null : state === 'ok' ? 1 : state === 'due' ? 0.6 : 0.1, state, pinned: false, daily: state === 'daily', outDays: 0, ...o })
const relation = { score: 70, careScore: 78, goodTimeScore: 64, breadthScore: 40, retired: false, joined: ['阿明'], left: [], reconnected: [], others: ['小美'], core: [person('老婆', 0, 7, 'daily', { pinned: true }), person('女兒', 0, 7, 'daily'), person('爸爸', 4, 7, 'ok'), person('媽媽', 6, 7, 'ok'), person('阿明', 12, 9, 'due'), person('大學同學志偉', 58, 14, 'overdue', { outDays: 20 })] }
const ev = (d, kind, title, points, remain, o = {}) => ({ date: at(d), kind, title, points, halfLife: 5, remain, ...o })
const play = { score: 74, pool: 7.4, anticipation: 5, hasUpcomingTrip: true, upcomingWishes: ['虛構新作 II'], today: { without: 70, events: [] }, rest: { today: null, remain: 1.2 }, events: [ev(1, 'work', '星海旅人', 4, 3.7, { workKind: 'game', stars: 5 }), ev(3, 'food', '巷口牛肉麵', 1, 0.7), ev(6, 'work', '雨夜咖啡館', 2, 0.9, { workKind: 'movie', stars: 4 }), ev(12, 'trip', '南投兩日', 4, 1.7), ev(13, 'trip', '南投兩日', 4, 1.6)] }
const sum = (subsystemId, data) => ({ subsystemId, name: subsystemId, status: 'ok', fetchedAt: `${TODAY}T00:50:00Z`, data })
const muscles = [['胸', 110], ['背', 95], ['腿', 60], ['肩', 88], ['二头肌', 72], ['核心', 40], ['臀', 66], ['三头肌', 80], ['有氧', 120]].map(([name, composite]) => ({ name, composite }))
const summaries = [
  sum('hhi', { displayedScore: 78, happinessIndex: 78, lifeFreedomScore: 81, fitnessHabitScore: 76, calmScore: 68, mindScore: 84, socialScore: 70, travelScore: 74, weights: { lifeFreedomWeight: 0.172, fitnessWeight: 0.124, calmWeight: 0.104, mindWeight: 0.214, socialWeight: 0.172, travelWeight: 0.214 }, mindCombined: { score: 84, pool: 31.7, ideas: 82.4, halfLife: 3, halfPool: 12, counts: { ideasNew: 2, ideasDone: 1, insights: 1, tasks: 3 }, items: [['ideasNew', '把舊窗簾改成桌布'], ['ideasNew', '陽台種九層塔'], ['ideasDone', '書櫃換到走廊'], ['insights', '先量再剪，比剪了再補快'], ['tasks', '交虛構報告'], ['tasks', '繳水費'], ['tasks', '修腳踏車']].map(([kind, text]) => ({ kind, text })) } }),
  sum('pf-cwh', { lifeFreedomIndex: 81, totalAssetsTWD: 12345678, twrr: 0.182, mwrr: 0.143, pacingIndex: 0.92 }),
  sum('fitnessforge', { habitIndex: 76, weeklyScore: 1840, trendPct: 6.2, balanceScore: 33, coverageScore: 71, activityBonusPoints: 4, muscleComposites: muscles, weeklyReport: { weekStart: at(15), weekEnd: at(9), totalScore: 2010, scoreChangePct: 8, stars: 4, rank: 3, totalWeeks: 40, trainingDays: 4, strengthSets: 52, cardioMinutes: 95, dailySteps: 8420, acwr: 1.1, streak: 6, records: [], observations: [{ tone: 'good', text: '有氧連續三週達標' }, { tone: 'warn', text: '核心兩週沒有練到' }], focus: ['核心', '腿'] } }),
  sum('vikunja', { busyIndex: 32, overdueScore: 28, loadScore: 41, stagnationScore: 22, completionScore: 35, taskActions: { overdue: 2, dueToday: 1, dueNext7: 5, doneWeek: 11 } }),
  sum('social-index', { socialScore: 70, relation }),
  sum('travel', { travelScore: 74, play }),
]
const task = (id, title, projectId, start, due, o = {}) => ({ id, title, projectId, start: start === null ? null : at(-start), end: null, due: at(-due), done: false, doneAt: null, priority: 0, percentDone: 0, ...o })
const idea = (i, category, born, status) => ({ id: `IDEA-${String(i).padStart(4, '0')}`, title: IDEA_T[i % 17][0] + (i > 16 ? '（二）' : ''), category, dimension: null, source: null, why: IDEA_T[i % 17][1], value: 1 + i % 5, effort: 1 + (i * 3) % 5, status, bornAt: at(born), lastMentioned: at(Math.max(0, born - 5)), mentions: 2, backfill: false, days: [at(born), at(Math.max(0, born - 5))], history: status === 'new' ? [] : [{ status: 'doing', at: at(Math.max(0, born - 4)) }, ...(status === 'done' ? [{ status: 'done', at: at(Math.max(0, born - 9)) }] : [])], score: 3, scoreWhy: [], weakBoost: false })
const CATS = ['系統', '投資', '健身', '旅遊', '家庭', '工作', '人生']
const IDEA_T = [['把陽台改成小菜園','上次吃到自己種的羅勒，想天天有'],['每週一晚不看手機','滑手機的晚上隔天都累'],['自動整理發票照片','月底對帳花掉一整晚'],['陪孩子做一本相簿','照片都躺在手機裡'],['學會做一道拿手湯','冬天全家都愛喝湯'],['環島改成分段騎','一次請不到十天假'],['用圖卡記老街故事','走過就忘，想留下來'],['早上先運動再看信','看完信就不想動了'],['把書房燈換成暖光','晚上看書眼睛酸'],['每月約一位老朋友','半年沒見的人越來越多'],['旅行預算表做成範本','每次出門都重算一遍'],['週報改成一張圖','文字太長沒人看完'],['露營裝備清單','每次都忘記帶燈'],['家裡電費看得見','夏天帳單嚇一跳'],['練習說三分鐘故事','開會常常講太久'],['把舊電腦變相框','丟掉可惜'],['存一筆旅行基金','想去就能去']]
const ideas = Array.from({ length: 34 }, (_, i) => idea(i, CATS[i % 7], 2 + (i * 7) % 80, i % 6 === 0 ? 'done' : i % 11 === 1 ? 'doing' : i % 9 === 4 ? 'shelved' : 'new'))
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
  '/api/feed/idea-collisions': { available: true, payload: { cards: [{ id: 'X-0a1b2c3d', title: '把菜園收成寫進相簿', why: '兩件事都想留住日常', idea: '每次收成拍一張，年底就是一本', step: '先拍一張', risk: '', since: at(3), accepted: false, source: 'IDEA-0001', insight: { id: 'INS-1', date: at(5), quote: '日常最容易忘', verbatim: true }, kb: { name: '生活', quote: '', gap: false, topic: null, excerpt: null }, ideaId: null, resurfaced: null }] } },
  '/api/feed/idea-map': { available: true, payload: { threads: [{ id: 'life', name: '生活' }], places: [], links: [[1, 7, 'grow', '少看手機，早上就起得來'], [1, 8, 'echo', '都是讓晚上慢下來'], [12, 5, 'fork', '分段騎也能露營'], [10, 16, 'grow', '有預算表才存得到'], [3, 15, 'grow', '相簿的照片直接輪播'], [2, 13, 'echo', '都是把帳變成看得見']].map(([a, b, kind, text], i) => ({ id: `R-${i}`, a: `IDEA-${String(a).padStart(4, '0')}`, b: `IDEA-${String(b).padStart(4, '0')}`, kind, text, src: 'ai', status: 'proposed' })) } },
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
responses['/api/hermes-trips'].trips[0].days = [{ date: at(13), title: '清境看羊', placeIds: [], entries: [{ time: '10:00', text: '風很大，羊跑過來要吃的', photos: [], photosPending: 0 }] }, { date: at(12), title: null, placeIds: [], entries: [{ time: '08:00', text: '早上去爬山，看到雲海', photos: [0, 1, 2].map((n) => ({ url: `/sample-${n}.svg`, thumb: null, w: null, h: null, takenAt: null, caption: n ? null : '雲海' })), photosPending: 0 }] }]
play.events.push(ev(20, 'work', '山裡的圖書館', 2, 0.1, { workKind: 'book', stars: 4 }), ev(31, 'work', '夜市偵探', 0.5, 0, { workKind: 'series', stars: 3 }), ev(9, 'food', '海邊小館', 2, 0.6))

export { responses, at, TODAY, server, BASE }
const EV = [[1, '定版會議', '阿明,小芳', 'calm'], [4, '跟廠商確認圖層欄位對照，決定舊欄位保留到明年三月再移除', '小芳', 'mind'], [9, '收到第二版圖資', '老陳', ''], [15, '現場抽查兩個地段', '阿明,老陳', 'fitness'], [22, '第一版退回，坐標系統不一致', '小芳', 'calm'], [30, '跟阿明吃飯時談到交件順序', '阿明', 'social'], [41, '收到第一版圖資', '老陳', ''], [52, '簽約', '老陳,小芳', 'finance'], [60, '議價', '老陳', 'finance'], [73, '寫完需求單', '', 'mind'], [88, '第一次開會', '阿明', '']]
const C = '圖資系統更新', names = ['阿明', '小芳', '老陳']
responses['/api/hermes-graph'] = { available: true, computedAt: `${TODAY}T00:00:00Z`, graph: {
  people: names.map((name) => ({ name, eventCount: EV.filter((e) => e[2].includes(name)).length })), cases: [{ name: C, eventCount: EV.length, status: null, taskState: '進行中' }], objects: [],
  events: EV.map(([d, title], i) => ({ id: `E${i}`, date: at(d), title, status: null, tags: [], case: C, domain: 'life' })),
  edges: EV.flatMap((e, i) => e[2].split(',').filter(Boolean).map((person) => ({ person, eventId: `E${i}`, role: '同行' }))), caseEdges: EV.map((_, i) => ({ eventId: `E${i}`, case: C })), objectEdges: [], personRelations: [], hubNarratives: [],
  hubAssessments: [{ kind: 'case', hub: C, text: '從第一次開會到定版走了三個月，中間卡在坐標系統不一致，退回一次；[[2026-12-18_欄位對照]] 之後就順了。舊欄位保留到明年三月，還要排移除的時間。' }] } }
responses['/api/feed/thing-dims'] = { available: true, payload: { generatedAt: `${TODAY}T00:00:00Z`, things: EV.map((e, i) => ({ kind: 'event', id: `E${i}`, dims: e[3] ? [e[3]] : [], why: '' })).filter((x) => x.dims.length) } }
const PL = [['巷口牛肉麵', 'food', '台北 大安', 25.033, 121.543, 'visited', 3, '湯很清'], ['海邊小館', 'food', '花蓮 市區', 23.977, 121.606, 'favorite', 9, '老闆記得我們'], ['想吃的拉麵', 'food', '台中 西區', 24.142, 120.663, 'want', 30, '朋友說湯頭是雞白湯'], ['瀑布步道', 'sight', '南投 埔里', 23.965, 120.967, 'want', 40, '想在早上去'], ['早餐蛋餅', 'food', '台北 中山', 25.053, 121.526, 'favorite', 15, null], ['河岸咖啡', 'food', '台北 淡水', 25.169, 121.44, 'visited', 33, '看得到夕陽'], ['深夜豆漿', 'food', '台北 永和', 25.008, 121.515, 'visited', 50, null], ['甜點櫃', 'food', '台北 信義', 25.036, 121.567, 'want', 12, '草莓季才開'], ['虱目魚粥', 'food', '台南 中西區', 22.992, 120.197, 'favorite', 60, '早上六點就要排隊'], ['冰果室', 'food', '台南 安平', 23.0, 120.165, 'visited', 61, null], ['港邊海產', 'food', '高雄 旗津', 22.612, 120.268, 'want', 20, null], ['清水斷崖', 'sight', '花蓮 秀林', 24.22, 121.69, 'visited', 97, '風大到站不穩'], ['溫泉旅宿', 'stay', '台東 知本', 22.692, 121.02, 'want', 8, '跨年想住這裡'], ['苗栗客家菜', 'food', '苗栗 三義', 24.38, 120.77, 'visited', 45, null], ['蔥油餅攤', 'food', '宜蘭 三星', 24.67, 121.66, 'visited', 72, null]]
responses['/api/hermes-places'].places = PL.map(([name, kind, area, lat, lng, status, d, why], i) => ({ id: `F${i + 1}`, name, kind, area, address: null, lat, lng, cuisine: '小吃', tags: [], status, priceLevel: 1, why, source: i % 3 ? null : '阿明', mustTry: status === 'favorite' ? ['招牌'] : [], rating: status === 'favorite' ? 5 : null, addedAt: at(d), visitedAt: status === 'want' ? null : at(d), days: [], mapUrl: null, photos: [] }))
// 事件與日記的原文（虛構）：給「讀這件」用
const BODY = (t, d) => `早上先把上次留下的問題重新看過一遍，才開始處理「${t}」。\n\n原本以為半天能結束，結果中間卡了一段：兩邊對同一個欄位的理解不一樣，各自都沒有錯，只是沒有人把它寫下來。\n\n**後來怎麼解的**\n\n- 把兩邊的說法並排寫在同一頁\n- 挑三筆實際的資料走一遍\n- 說好以後改欄位要先留紀錄\n\n下午收尾時天已經暗了，走回去的路上覺得這種事急不得。${d % 2 ? '晚上早點睡。' : '明天再確認一次結果。'}`
EV.forEach(([d, title], i) => { responses[`/api/search/preview?kind=event&id=E${i}`] = { item: null, kind: 'event', id: `E${i}`, title, one: title, points: [], related: [], source: '', bodyMd: BODY(title, d) } })
for (let d = 0; d < 90; d++) responses[`/api/search/preview?kind=diary&id=${at(d)}`] = { kind: 'diary', id: at(d), title: at(d), one: '', points: [], related: [], source: '日記', bodyMd: '早上天氣很好，出門前先把陽台的花澆了。\n\n白天事情多，但一件一件做完。晚上一起吃飯，聊到過年要去哪裡。' }
// ── 6.4.0 其他舊頁的資料，全部虛構 ──
const feed = (k, payload) => { responses[`/api/feed/${k}`] = { available: true, payload } }
const insOf = (g) => INS.filter((x) => x.cluster === TH[g][0]).map((x) => x.id)
const rd = (n, text, why, ev, act = 'edit') => ({ date: at(n), act, text, why, ev, by: 'ai' })
const face = (id, name, sub, claim, rounds, ev, o = {}) => ({ id, name, sub, state: 'ok', claim, rounds, ev, tension: { title: '', text: '', ev: [] }, principles: [], proposal: null, ...o })
const v1 = insOf(0), v2 = insOf(1), v3 = insOf(2)
feed('insight-views', { generatedAt: `${TODAY}T00:00:00Z`, insights: INS.length, used: 12, notView: [], unassigned: [], lastRun: null, thin: [{ name: '信仰', note: '只有兩則心得提到，還看不出你怎麼想。', ev: [] }], faces: [
  face('V1', '時間', '時間該怎麼花', '時間是用來換安靜的，不是用來塞滿的', [rd(80, '時間要排滿才不浪費', '一開始的想法', v1.slice(-1), 'new'), rd(44, '早上留給重要的事，下午再處理別人的事', '連續三則心得都在講早上', v1.slice(1, 3)), rd(8, '時間是用來換安靜的，不是用來塞滿的', '你說「早起不是目的，安靜才是」', v1.slice(0, 2))], v1, { tension: { title: '安靜和陪伴搶同一段時間', text: '早上想安靜，但孩子也是早上最有精神', ev: v1.slice(0, 1) }, principles: [{ id: 'P1', name: '先保住早上', text: '會議一律排下午' }] }),
  face('V2', '帶人', '怎麼跟人一起做事', '交出去就要忍得住，錯了一起收', [rd(66, '交代清楚就好', '最早的說法', v2.slice(-1), 'new'), rd(20, '交出去就要忍得住，錯了一起收', '你說授權之後要忍住不插手', v2.slice(0, 2))], v2, { principles: [{ id: 'P2', name: '先講為什麼', text: '交代事情先講原因，再講做法' }], proposal: { id: 'PR1', ...rd(2, '交出去之後，只在他開口時才幫', '最近兩則心得都提到等對方開口', v2.slice(0, 1)), tension: null } }),
  face('V3', '錢', '錢是拿來做什麼的', '錢夠用以後，要換成選擇的自由', [rd(74, '錢夠用以後，要換成選擇的自由', '一直沒變過', v3, 'new')], [...v3, v1[0]], { tension: { title: '夠用是多少', text: '說夠用，但數字一直往上改', ev: v3.slice(0, 1) } }),
  face('V4', '家人', '什麼算陪伴', '陪伴是在場，不是安排活動', [rd(35, '週末要帶家人出去玩', '最早的說法', [v2[0]], 'new'), rd(5, '陪伴是在場，不是安排活動', '在家包水餃那天的心得', [v1[2], v2[0]])], [v1[2], v2[0], v1[0]]),
  face('V5', '身體', '身體跟其他事的關係', '身體是其他事的地基，累的時候什麼都不準', [rd(50, '身體是其他事的地基，累的時候什麼都不準', '睡飽那幾天的心得', [v1[2]], 'new')], [v1[2], v1[3]]),
] })
const pr = (id, name, text, use, rounds, o = {}) => ({ id, name, state: 'ok', text, use, rounds, bridge: { text: '', ev: [] }, tension: { text: '', ev: [] }, ...o })
feed('insight-principles', { generatedAt: `${TODAY}T00:00:00Z`, insights: INS.length, used: 10, changed: [], pending: [], lastRun: null, dormant: [{ id: 'P8', name: '先求有再求好', text: '以前常用，最近三個月沒提到' }], items: [
  pr('P1', '先保住早上', '會議一律排下午，早上只做一件要動腦的事', '有人約早上開會時，先問能不能改下午', [rd(78, '早上不看信', '', v1.slice(-1), 'new'), rd(40, '早上先做重要的，再看信', '', v1.slice(2, 3)), rd(9, '會議一律排下午，早上只做一件要動腦的事', '', v1.slice(0, 2))], { bridge: { text: '運動也排早上，下午常常被臨時的事吃掉', ev: v1.slice(3, 4) }, tension: { text: '主管只有早上有空的時候', ev: v1.slice(0, 1) } }),
  pr('P2', '先講為什麼', '交代事情先講原因，再講做法', '交辦前先寫一句「為了什麼」', [rd(60, '交代事情先講原因，再講做法', '', v2, 'new')]),
  pr('P3', '賣出要先寫好理由', '買之前就寫好什麼情況要賣', '下單前先填賣出條件', [rd(70, '跌兩成就賣', '', v3.slice(-1), 'new'), rd(30, '買之前就寫好什麼情況要賣', '', v3.slice(0, 2))]),
  pr('P4', '累了不做決定', '睡不到六小時的那天，大事延一天', '看一下昨晚睡多久', [rd(48, '睡不到六小時的那天，大事延一天', '', [v1[2]], 'new')]),
  pr('P5', '改之前先留舊的', '動手改之前先留一份能還原的', '備份完才開始', [rd(25, '動手改之前先留一份能還原的', '', [v2[1], v1[1], v3[0]], 'new')]),
  pr('P6', '一次只推一件', '同一天只推進一件大事', '早上寫下那一件', [rd(16, '同一天只推進一件大事', '', [v1[4] ?? v1[0]], 'new')]),
] })
const OR = [['A', '工作上卡住', '做事卡關時冒出來的'], ['B', '家裡的事', '跟家人生活時想到的'], ['C', '看到別人做的', '文章、影片、別人的作品'], ['D', '自己用得不順', '自己做的工具不好用'], ['E', '聊天聊出來的', '跟人講話時想到的'], ['F', '突然想到', '散步、洗澡的時候']]
const OUTC = { A: 'llldlo', B: 'lolodl', C: 'ddodld', D: 'lllllo', E: 'dolddo', F: 'dddood' }
const TI = OR.flatMap(([k], g) => Array.from({ length: 5 + ((g * 3) % 7) }, (_, i) => { const x = IDEA_T[(g * 5 + i) % 17], o = OUTC[k][i % 6]; return { id: `IDEA-${String((g * 5 + i) % 34).padStart(4, '0')}`, t: x[0], w: x[1], o: k, b: o === 'l' ? 'land' : o === 'd' ? 'drop' : 'open', born: at(3 + g * 2 + i * 8), e: 1 + ((i + g) % 5), s: o === 'l' ? 'done' : o === 'd' ? 'dropped' : 'new', ...(g === 0 && i === 0 ? { f: ['IDEA-0001'] } : {}) } }))
const cnt = (l) => { const land = l.filter((x) => x.b === 'land').length, drop = l.filter((x) => x.b === 'drop').length; return { total: l.length, land, drop, open: l.length - land - drop, rate: land / Math.max(1, land + drop) } }
feed('thought-context', { generatedAt: `${TODAY}T00:00:00Z`, updatedAt: TODAY, trackSince: at(89), sources: OR.map(([k, name, d]) => ({ k, name, d })), kpi: { ideas: TI.length, land: 18, medianDays: 2, sameDay: 6, within5Pct: 70 },
  byOrigin: OR.map(([k]) => ({ k, ...cnt(TI.filter((x) => x.o === k)) })), byEffort: [1, 2, 3, 4, 5].map((e) => ({ e, ...cnt(TI.filter((x) => x.e === e)) })), months: [], returns: [{ name: '同一件事想了又想', note: '第二次才想通', chain: ['IDEA-0003', 'IDEA-0002'] }], ideas: TI,
  moves: [['先問為什麼要做', '動手前先弄清楚是誰要用', ['這個做出來誰會打開？', '先不要做，先問他每天怎麼弄']], ['換成自己的話', '看不懂的先改寫成白話', ['你講的跟我講的是同一件事嗎']], ['拿實際的例子試', '找一筆真的資料走一遍', ['不要用假的，拿上禮拜那筆', '走一遍就知道哪裡卡']], ['想三個月後', '現在省事，以後會不會麻煩', ['三個月後我還看得懂嗎']], ['砍到剩一個', '功能越少越會用', ['只留一個按鈕就好', '其他的先拿掉看看']]].map(([k, d, q]) => ({ k, d, q: q.map((text, i) => ({ date: at(10 + i * 14), text })) })),
  repos: [['field-notes', 5, '外業紀錄自動整理', '同行'], ['tile-check', 20, '圖磚檢查', '同行'], ['coord-helper', 41, '坐標換算小工具', '同行'], ['meeting-digest', 12, '會議重點整理', '同事'], ['form-filler', 33, '表單自動填', '同事'], ['menu-today', 9, '今天吃什麼', '任何人'], ['garden-log', 3, '陽台菜園日記', '自己'], ['money-river', 15, '看錢流去哪', '自己'], ['book-shelf', 52, '讀過的書', '自己'], ['run-map', 70, '跑過的路', '自己']].map(([name, n, d, to]) => ({ name, date: at(n), d, to })),
  claims: ['做工具是為了把時間還給人', '慢慢來的東西留得比較久', '先讓一個人好用，再想給大家用', '記下來的事才會長大', '簡單不是少做，是想清楚才做', '麻煩的事做一次就好，之後交給機器'].map((text, i) => ({ id: `c0000000${i + 1}`, text, ev: ['從七個自己用的小工具看出來的', '從菜園和相簿兩件事看出來的', '每次都先給家人試用', '心得和日記一直沒有斷', '每次改版都在拿掉東西', '備份、對帳、整理照片都是這樣'][i], link: 's1' })) })
responses['/api/thought/claims/verdicts'] = { verdicts: [{ id: 1, claimId: 'c00000001', verdict: 'yes' }, { id: 2, claimId: 'c00000004', verdict: 'yes' }] }
const xc = (i, title, idea, why, step, risk, d, src, ins, kb, o = {}) => ({ id: `X-0a1b2c${String(i).padStart(2, '0')}`, title, idea, why, step, risk, since: at(d), accepted: false, source: `IDEA-${String(src).padStart(4, '0')}`, insight: { id: ins, date: INS.find((x) => x.id === ins)?.date ?? at(9), quote: INS.find((x) => x.id === ins)?.text ?? '', verbatim: true }, kb: { name: kb, quote: '先挑一件最常做的，做完再加', excerpt: i === 1 ? '每次出遊挑五張印出來，比整理一整年容易。' : null, gap: false, topic: i === 1 ? 't-home-3' : null }, ideaId: null, resurfaced: i === 1 ? { at: at(1), reason: '昨天的日記又提到相簿。' } : null, ...o })
if (INS[0]) INS[0].links = { people: [], ideas: [{ id: 'IDEA-0001', title: ideas[1]?.title ?? '每週一晚不看手機', mentioned: true }], topics: [] }
const v4 = insOf(3)
feed('insight-weave', {
  generatedAt: `${TODAY}T00:00:00Z`,
  lighthouses: [],
  insufficient: [],
  bridges: [
    { id: 'B-1', confidence: 'high', status: 'proposed', since: at(12), title: '早上跟陪伴都要留白', text: '把會議移到下午、陪家人時放下手機，本質都是把整塊時間還給重要的事。', ends: [{ cluster: 'c1', evidence: [v1[0]] }, { cluster: 'c4', evidence: [v4[0]] }], note: '' },
  ],
  tensions: [
    { id: 'T-1', confidence: 'mid', status: 'proposed', since: at(15), text: '交代清楚跟忍住不插手，在趕進度時會互相拉扯。', members: [v2[0], v2[2]], clusters: ['c2'] },
  ],
  kbLinks: [],
  kbSteps: [],
  stepBridges: [],
})
responses['/api/insights/weave/verdicts'] = { verdicts: [] }
responses['/api/insights/views/verdicts'] = { verdicts: [] }
feed('topic-nudges', {
  computedAt: `${TODAY}T00:50:00Z`,
  date: TODAY,
  matches: [
    { forDate: TODAY, topicId: 't-survey-0', name: '控制點怎麼挑', path: ['測量', '控制測量'], published: true, point: '先繞一圈看天空與地面，不要急著架儀器。', triggers: [{ kind: 'task', title: '第二版驗收', due: at(-4) }], score: 0.9, why: '近期外業與圖資驗收會用到', at: '10:00', matchedBy: 'terms', caseName: null },
  ],
  recall: [
    { topicId: 't-survey-2', name: '外業收工檢查', path: ['測量', '外業'], published: true, point: '離開現場前花五分鐘照單子唸一遍。', reason: '去年同月記過兩次', lastMonth: '2025-12', years: [2025] },
  ],
  resumes: [],
})
feed('hermes-reports', {
  reports: [
    {
      key: 'tomorrow',
      title: '明日報告',
      date: at(-1),
      createdAt: `${TODAY}T13:00:00Z`,
      bodyMd: [
        '📋 明天優先事項',
        '1. 整理欄位對照表｜圖資系統｜到期 12/25',
        '- 為什麼優先：廠商等這份確認才能進下一版',
        '- 下一步建議：上午先核對舊欄位清單',
        '2. 換冷氣濾網｜家裡｜到期 12/24',
        '- 為什麼優先：明天下午有空檔可以順手完成',
        '',
        '📊 專案進度分析',
        '圖資系統（60%）進度穩定，建議明天先把對照表送出。',
        '',
        '⚠️ 系統狀態',
        '所有排程正常，無異常。',
      ].join('\n'),
    },
  ],
})
feed('idea-collisions', { cards: [
  xc(1, '把菜園收成寫進相簿', '每次收成拍一張，年底就是一本', '兩件事都想留住日常', '先拍一張', '拍了沒整理就跟以前一樣', 3, 0, v1[0], '家庭相簿怎麼做'), xc(2, '早上運動前先寫一句話', '把運動和寫心得綁在一起', '兩件事都靠早上那段安靜', '明天鬧鐘旁放一張紙', '會變成又一件要做的事', 1, 7, v1[1], '習慣怎麼養'),
  xc(3, '拿手湯變成朋友聚會', '每月煮一次，找人來喝', '湯和人都在冬天需要', '先問一個人', '準備起來很累', 9, 4, v2[2], '聚會備料'), xc(4, '分段環島順便記老街', '每段騎完記一條街', '兩個想法都怕忘記', '下個月先騎一段', '天氣不好就卡住', 15, 5, v1[3], '分段騎行'),
  xc(5, '發票照片自動算進家用', '照片丟進去就分好類', '你說麻煩的事做一次就好', '先拿十張試', '字看不清楚會分錯', 22, 2, v3[0], '發票辨識', { accepted: true, ideaId: 'IDEA-0002' }), xc(6, '相簿掃描找同事一起', '他家也有一堆照片', '都卡在沒空掃', '問他要不要一起', '', 60, 3, v2[1], '掃描流程'),
] })
// 案件與人：再補幾件，忙的、放著的、結案的
const gg = responses['/api/hermes-graph'].graph
const CS = [['陽台菜園', 'life', '', ['老婆', '女兒'], [[2, '種下第二批羅勒'], [18, '換了大一點的盆子'], [40, '第一次收成'], [66, '買土和種子']]], ['新人帶教', 'work', '', ['小芳', '小傑'], [[6, '陪小傑看第一份圖'], [13, '說明檢查流程'], [27, '第一次見面談期待']]], ['年底盤點', 'work', '', ['老陳'], [[3, '清點儀器'], [10, '列出要報廢的'], [35, '開盤點會議']]], ['浴室漏水', 'life', '', ['水電行阿水'], [[26, '師傅來看漏水點'], [33, '發現牆壁有水痕']]], ['舊系統搬家', 'work', '', ['小芳', '廠商林小姐'], [[72, '約廠商談時程'], [84, '列出要搬的資料']]], ['車子保養', 'life', '', ['阿明'], [[47, '換機油和煞車皮'], [70, '聽到異音']]], ['教材改版', 'work', '結案', ['小芳'], [[38, '新教材上架'], [55, '試教一次'], [78, '收集大家的意見']]], ['春季健檢', 'life', '結案', ['老婆'], [[61, '拿到報告，都正常'], [80, '預約健檢']]]]
CS.forEach(([name, domain, status, who, l], c) => { gg.cases.push({ name, eventCount: l.length, status: status || null, taskState: status ? '已完成' : '進行中' }); l.forEach(([d, title], i) => { const id = `K${c}${i}`; gg.events.push({ id, date: at(d), title, status: null, tags: [], case: name, domain }); gg.caseEdges.push({ eventId: id, case: name }); who.forEach((person) => gg.edges.push({ person, eventId: id, role: '一起' })); responses[`/api/search/preview?kind=event&id=${id}`] = { item: null, kind: 'event', id, title, one: title, points: [], related: [], source: '', bodyMd: BODY(title, d) } }) })
for (const n of new Set(gg.edges.map((e) => e.person))) if (!gg.people.some((p) => p.name === n)) gg.people.push({ name: n, eventCount: gg.edges.filter((e) => e.person === n).length })
responses['/api/case-status'] = { latest: [{ id: 1, caseName: '教材改版', status: 'closed', createdAt: `${at(37)}T00:00:00Z` }, { id: 2, caseName: '春季健檢', status: 'closed', createdAt: `${at(60)}T00:00:00Z` }] }
// 知識
const KD = [['survey', '測量', ['控制測量', '外業']], ['tool', '做工具', ['程式', '自動化']], ['home', '家裡', ['修繕', '種植']], ['money', '錢', ['記帳', '投資']], ['work', '帶人做事', ['溝通', '開會']]]
const KN = { survey: ['控制點怎麼挑', '儀器校正', '外業收工檢查', '坐標系統怎麼換', '雨天能不能測', '手簿欄位', '閉合差超過怎麼辦', '點位遺失處理'], tool: ['自動備份怎麼做', '排程失敗怎麼查', '改版怎麼還原', '介面字要多大', '資料欄位改名', '測試資料怎麼生'], home: ['浴室漏水怎麼查', '羅勒種植', '冷氣濾網', '家庭相簿怎麼做'], money: ['賣出條件怎麼寫', '家用怎麼分帳', '匯率怎麼記', '發票辨識', '再平衡'], work: ['會議怎麼開短', '交辦怎麼講', '新人第一週'] }
const ks = []
KD.forEach(([dom, dn, brs], g) => KN[dom].forEach((name, i) => ks.push({ id: `t-${dom}-${i}`, name, kind: i % 3 === 2 ? 'concept' : 'method', why: `下次遇到「${name}」不用從頭想。`, firstSeen: at(8 + ((g * 17 + i * 23) % 130)), lastSeen: at((g * 5 + i * 9) % 60), updated: at((g * 5 + i * 9) % 60), revision: i === KN[dom].length - 1 && g < 3 ? 0 : 2, docs: 3 + i * 2, newDocs: i % 3, monthsSpan: 3, firstMonth: '2026-09', lastMonth: '2026-12', body: null, growth: [{ date: at((g * 5 + i * 9) % 60), text: '多了 2 個判斷點' }], sources: [{ id: `d${g}${i}`, title: `${name}的紀錄`, month: '2026-12', date: at(20) }], related: KN[dom].slice(0, i).slice(-1).map((n, _, a) => ({ id: `t-${dom}-${i - 1}`, name: n, sharedDocs: 3, sharedCases: 0 })), branch: `${dom}-${i % 2}`, path: [dn, brs[i % 2]], monthCounts: [], diagram: null })))
const T1 = ks[0]
T1.why = '點挑錯，後面全部要重來。'; T1.docs = 14
T1.body = `## 一句話
- 控制點要挑看得遠、踩得穩、三年後還在的地方⟦1⟧⟦2⟧

## 開工前準備
- 前一天先看空照圖，圈出十個可能的地方⟦2⟧
- 帶紅漆、鋼釘、備用電池⟦3⟧

## 步驟
- 先繞一圈，不急著架儀器⟦1⟧
- 看天空：抬頭要有一半以上沒有遮蔽⟦2⟧
- 踩地面：會晃的、會積水的都不要⟦1⟧
- 問一下附近的人，這裡最近會不會施工⟦4⟧
- 釘下去，馬上拍四個方向的照片⟦3⟧
- 測兩次，時間隔開，差太多就換一個點⟦2⟧
- 回來當天把點位圖畫好⟦3⟧

## 判斷點
- 如果：旁邊有高樓 → 就：往路口移二十公尺，不要硬測⟦2⟧
- 如果：找不到第三個點 → 就：先借用舊的圖根點⟦1⟧
- 如果：地主不同意 → 就：改到公有地邊緣⟦4⟧

## 踩過的坑
- 釘在人孔蓋旁邊：半年後會被挖掉，離管線至少兩公尺⟦1⟧
- 只拍一張照片：回來認不出來，四個方向都要拍、帶一個地標⟦3⟧
- 下過雨馬上測：點會沉一公分，等地乾一天⟦2⟧

## 要注意什麼
- 夏天中午不要測，熱氣會讓讀數飄⟦2⟧

## 實例
- 老街那次挑在廟埕，三年後還在⟦1⟧
- 河堤那次挑在水泥座上，隔年被沖掉⟦4⟧

## 還不知道什麼
- 新的衛星訊號在巷子裡準不準，還沒試過⟦2⟧
`
T1.sources = [['d1', '老街外業紀錄', 40, '圖資系統更新'], ['d2', '收訊測試筆記', 21], ['d3', '點位照片整理', 12], ['d4', '河堤勘查', 70]].map(([id, title, n, c]) => ({ id, title, month: at(n).slice(0, 7), date: at(n), type: 'event', ...(c ? { case: c } : {}) }))
T1.claims = T1.body.split('\n## ').flatMap((sec, g) => { const [h, ...l] = sec.replace(/^## /, '').split('\n'); return l.filter((x) => x.startsWith('- ')).map((text, i) => ({ id: `k${g}-${i}`, section: h, status: 'active', origin: 'model', pinned: false, firstSeen: at(Math.max(2, 84 - g * 9 - i * 7)), lastChanged: at(2), text })) })
T1.growth = [{ date: at(12), text: '多了 2 個踩過的坑' }, { date: at(30), text: '多了 1 個判斷點' }]
const T2 = ks[2]
T2.body = '## 一句話\n- 收工檢查是在離開現場前，把會後悔的事先找出來\n\n## 為什麼存在\n- 回到辦公室才發現漏測，要多跑一趟\n- 隔天天氣不一定好\n\n## 常見誤解\n- 以為：儀器有存檔就沒問題 → 其實：存檔了也可能點名打錯\n- 以為：很熟了可以跳過 → 其實：漏測都發生在熟的時候\n\n## 實例\n- 上個月在橋頭發現少一個點，五分鐘補回來\n\n## 還不知道什麼\n- 能不能請手簿自動提醒\n'
feed('topics', { computedAt: `${TODAY}T00:00:00Z`, total: ks.length, published: ks.filter((t) => t.revision > 0).length, topics: ks, tree: { domains: KD.map(([id, name, brs]) => ({ id, name, branches: brs.map((b, k) => ({ id: `${id}-${k}`, name: b, topics: ks.filter((t) => t.branch === `${id}-${k}`).map((t) => t.id) })) })) } })
// 報告、倉庫、時間軸
const RP = [['老街外業成果說明', 2, '測量', '三天外業的結果，附點位圖'], ['入口網改版比較', 5, '入口網', '三種首頁的差別'], ['家用三個月回顧', 9, '家裡', '哪些錢可以不花'], ['備份流程簡報', 14, '做工具', '五分鐘看懂備份怎麼跑'], ['坐標換算誤差分析', 19, '測量', '兩種換算法差多少'], ['會議縮短實驗', 27, '帶人', '從一小時改成二十五分鐘'], ['冷氣用電比較', 33, '家裡', '開 26 度和 28 度差多少'], ['圖磚檢查工具說明', 41, '做工具', '怎麼找出缺的圖磚'], ['控制點巡查', 52, '測量', '十二個點還在幾個'], ['新人第一週安排', 63, '帶人', '每天做什麼'], ['入口網效能紀錄', 75, '入口網', '慢在哪裡'], ['河堤勘查報告', 86, '測量', '能不能設點']]
responses['/api/reports/catalog'] = { available: true, count: 31, generatedAt: `${TODAY}T00:00:00Z`, latest: RP.map(([title, n, project, summary], i) => ({ path: `2026/r${i}.html`, title, date: at(n), project, tags: [], status: '定稿', summary })) }
const RT = [['field', '外業', '現場的事怎麼少跑一趟', [['log', '紀錄'], ['check', '檢查']]], ['life', '生活', '日常瑣事怎麼不用記', [['home', '家裡'], ['self', '自己']]], ['base', '地基', '其他工具靠什麼站著', [['infra', '主機'], ['data', '資料']]], ['share', '給別人', '怎麼讓別人也用得到', [['web', '網頁']]]]
const RR = [['field-notes', 'field', 'log', '外業紀錄自動整理'], ['tile-check', 'field', 'check', '找出缺的圖磚'], ['coord-helper', 'field', 'check', '坐標換算'], ['photo-pin', 'field', 'log', '照片對到點位'], ['garden-log', 'life', 'home', '陽台菜園日記'], ['money-river', 'life', 'self', '看錢流去哪'], ['menu-today', 'life', 'home', '今天吃什麼'], ['run-map', 'life', 'self', '跑過的路'], ['book-shelf', 'life', 'self', '讀過的書'], ['home-base', 'base', 'infra', '所有服務的主機設定'], ['nightly-copy', 'base', 'infra', '每晚自動備份'], ['data-lake', 'base', 'data', '資料放在一起'], ['meeting-digest', 'share', 'web', '會議重點整理'], ['form-filler', 'share', 'web', '表單自動填'], ['demo-page', 'share', 'web', '給別人看的示範']]
responses['/api/github/repos'] = { status: 'ok', privateIncluded: true, fetchedAt: `${TODAY}T00:00:00Z`, owner: 'example', ageSec: 0, stale: false, repos: RR.map(([name, , , description], i) => ({ name, fullName: `example/${name}`, description, url: `https://example.test/${name}`, homepage: i % 4 === 0 ? `https://example.test/site/${name}` : null, private: i % 2 === 0, fork: false, archived: false, language: 'TypeScript', topics: [], pushedAt: `${at((i * 7) % 80)}T03:00:00Z`, stars: 0, openIssues: 0, defaultBranch: 'main' })) }
responses['/api/github/repo-tree'] = { available: true, generatedAt: null, receivedAt: null, overrides: [], ai: [], tree: { domains: RT.map(([id, name, problem, subs]) => ({ id, name, problem, color: '#7a9', subs: subs.map(([i, n]) => ({ id: i, name: n })) })), repos: RR.map(([name, domain, sub, why]) => ({ name, domain, sub, why })), deps: [['data-lake', 'field-notes', 'data'], ['data-lake', 'money-river', 'data'], ['home-base', 'garden-log', 'deploy'], ['home-base', 'meeting-digest', 'deploy'], ['coord-helper', 'tile-check', 'api'], ['field-notes', 'photo-pin', 'data']].map(([from, to, type]) => ({ from, to, type, label: '', sure: true })), autoCommit: ['nightly-copy'] } }
responses['/api/github/repos/activity'] = { status: 'ok', pending: [], fetchedAt: `${TODAY}T00:00:00Z`, weeks: Object.fromEntries(RR.map(([name], i) => [name, Array.from({ length: 12 }, (_, w) => Math.max(0, Math.round(9 * Math.sin((w + i * 2.3) / 2.1) - (i % 4))))])) }
const DAYT = ['把陽台的花都澆了，下午開會', '跑外業，回來累但踏實', '在家整理照片', '陪孩子去公園', '寫完一份報告', '早上運動，晚上看電影', '跟廠商談到很晚']
const DAY_MOCK = (d, n) => {
  const hi = d === '2026-12-20' || n % 4 === 3
  const lo = d === '2026-12-23'
  const score = hi ? 80 : lo ? 60 : [60, 75, 70, 80, 65, 85, 55][n % 7]
  const pts = hi
    ? [['推進', 4, '外業補測與腳本上線都在天黑前完成'], ['決策', 3, '會議上直接拍板欄位規格'], ['卡點', 4, '整天沒有反覆重工'], ['覺察', 2, '收工略忙少停下來記筆記'], ['能量', 3, '精神穩定到晚上仍清爽']]
    : lo
      ? [['推進', 2, '上午報差拖久，只完成一半原定工作'], ['決策', 2, '被臨時插單拉著走'], ['卡點', 1, '欄位格式對不齊卡了一整個下午'], ['覺察', 3, '察覺自己在救火並記下來'], ['能量', 2, '傍晚明顯覺得累']]
      : [['推進', 3, '照計畫往前推了一段'], ['決策', 3, '有做出取捨'], ['卡點', 3, '小卡關但當天解掉'], ['覺察', 2, '晚上有回頭看一眼'], ['能量', 3, '體力維持在水準上']]
  const slots = hi
    ? [
        '清晨｜生活｜保修場換煞車皮與輪胎檢查',
        '上午｜外業｜南郊圖根外業補測 18 個控制點',
        '下午｜會議｜圖層欄位定版會議與廠商確認',
        '晚上｜系統｜檢核腳本部署上線並跑完驗收',
      ]
    : lo
      ? [
          '早上｜生活｜陽台澆花與修剪羅勒',
          '上午｜公務｜核對報差與補件進度表',
          '下午｜會議｜圖資欄位不一致協調會議',
          '晚上｜系統｜修正欄位轉換腳本重跑匯入',
        ]
      : [
          '上午｜外業｜河堤控制點複測與拍照存檔',
          '下午｜公務｜整理外業手簿與送審報告',
          '晚上｜家庭｜陪家人散步順便買晚餐',
        ]
  const summary = hi
    ? '清晨先開車去保修場換煞車皮，上午到南郊做圖根外業補測 18 個控制點。下午開定版會議把圖層欄位敲定，晚上順手把檢核腳本部署上線。'
    : lo
      ? '早上出門前先把陽台的花澆了，上午核對報差與補件表花比預期久。下午開協調會議卡在欄位對不齊，晚上重跑欄位轉換腳本才收尾。'
      : '上午去河堤複測控制點，下午把外業手簿整理成報告，晚上陪家人散步收工。'
  const echo1 = at(n + 3), echo2 = at(n + 14)
  const chain = hi ? '■□■■□□■■□■■■' : lo ? '■□□■□■■□□□■□' : '■■□■□■■□■□■□'
  const bodyMd = [
    `🌙 每日精煉洞察 ${d}`,
    '',
    `📝 當日總結：${summary}`,
    ...slots.map((s) => `  - ${s}`),
    '',
    `⚡ 狀態與決策：${hi ? '敢在現場直接定案，不再留尾巴。' : '容易被突發電話打斷原本的節奏。'}`,
    hi ? '  - 一次到位↔分批驗證｜4｜先上小批次跑通再擴大範圍' : '  - 守住主線↔臨時救火｜2｜上午接完兩通電話就改做別的',
    '',
    `🔦 盲點與懸浮：${hi ? '舊檔案整理往後挪了。' : '重複對表還沒做成自動檢查。'}`,
    hi ? '  - 4 天｜舊點位照片還沒補拍地標' : '  - 14 天｜欄位對照表仍靠人工核對',
    hi ? '  - 9 天｜備份還原演練待排時間' : '  - 5 天｜補件通知範本尚未統一',
    '',
    `🎯 高槓桿行動：${hi ? '把明天會卡住的兩關先打通。' : '先修掉會讓明天重工的那一步。'}`,
    `  - ${at(Math.max(0, n - 1))}｜寄出定版欄位規格與檢核清單`,
    `  - ${at(Math.max(0, n - 3))}｜補跑舊主機備份還原測試`,
    '',
    `🕰️ 歷史共鳴：${hi ? '同一條外業路線，今年比去年穩很多。' : '同一個欄位問題隔了兩週又冒出來。'}`,
    `  - [[${echo1}]]（3 天前）那天清點儀器差點漏掉電池 → 今天出門前先照清單核過`,
    `  - [[${echo2}]]（14 天前）兩週前協調欄位沒有留紀錄 → 今天改把規格寫成固定格式`,
    `  - 〔圖資整理〕${chain}（近 12 週出現 ${[...chain].filter((c) => c === '■').length} 週）逢交件週就會密集浮現`,
    '',
    // 2026-12-25 起的日報：靈魂一問換成靈光一閃，另有一句原話；較早的日子照舊格式
    ...(n === 0 ? ['💬 留下的一句：「欄位先講清楚，後面才不會一直重來」', '✨ 靈光一閃：把河堤複測走過的路線和當天的照片疊在一起，一年後就是一張看得到河在變的地圖。', '  - 第一步｜先挑三張同角度的照片'] : [`💭 靈魂一問：${hi ? '如果明天完全不用補救舊洞，你最想把時間花在哪裡？' : '今天被插單吃掉的那兩小時，其實有哪件事可以不用立刻接？'}`]),
    '',
    `😄 當日段子：${hi ? '保修場師傅說你的煞車皮比你的排程表還準時見底。' : '欄位對照表長得像迷宮，連寫它的人都要帶手電筒。'}`,
    '',
    `📊 今日評分：${score}`,
    ...pts.map(([l, v, note]) => `- ${l} ${v}：${note}`),
  ].join('\n')
  return { score, pts, bodyMd }
}
const tl = (level, periodKey, a, b, title, o = {}) => ({ level, periodKey, startDate: a, endDate: b, title, summary: title, hasReport: true, rangeInferred: false, periodNote: null, generation: 1, eventCount: 0, events: [], reportScore: null, ...o })
const TLI = {
  day: Array.from({ length: 60 }, (_, n) => {
    const d = at(n), evs = gg.events.filter((e) => e.date === d), noRep = n === 5
    const mk = DAY_MOCK(d, n)
    return tl('day', d, d, d, DAYT[n % 7], {
      eventCount: evs.length, events: evs.map((e) => ({ id: e.id, title: e.title, createdAt: null })), hasReport: !noRep,
      reportScore: noRep ? null : { total: Math.round(mk.score / 5), parts: mk.pts.map(([label, value, note]) => ({ key: label, label, value, note })) },
    })
  }),
  week: Array.from({ length: 12 }, (_, n) => tl('week', `2026-W${52 - n}`, at(n * 7 + 6), at(n * 7), ['慢下來的一週', '外業跑得最多', '家裡的事擺前面', '會議太多的一週'][n % 4])),
  month: ['2026-12', '2026-11', '2026-10', '2026-09'].map((m, n) => tl('month', m, `${m}-01`, `${m}-28`, ['開始留時間給自己', '工作最滿的一個月', '菜園開始', '系統搬完'][n])),
  quarter: [['2026-Q4', '2026-10-01', '2026-12-31', '把步調放慢的一季'], ['2026-Q3', '2026-07-01', '2026-09-30', '忙著搬系統的一季']].map(([k, a, b, t]) => tl('quarter', k, a, b, t)),
  year: [tl('year', '2025', '2025-01-01', '2025-12-31', '開始寫日記的一年')],
}
const PERIOD_MOCK = (level, it, n) => {
  if (level === 'week') {
    const turnD = at(n * 7 + 3)
    return [
      `# 📅 週報 ${it.startDate} ~ ${it.endDate}（${it.periodKey}）`,
      '### 📊 本週概覽',
      `${it.title}，北段測繪定版收尾，這週把整塊早上重新留給自己。`,
      '### 🔄 模式辨識',
      '有對口的人當天收掉，多餘的自動化排程開始做減法。',
      '  - 延續｜有名字在等的當天收束',
      '  - 斷裂｜連續三週的臨時加班中斷',
      '  - 新出現｜開會前先準備單頁對照表',
      `  - 〔圖資系統更新〕${n % 2 === 0 ? '■■■■□■□' : '■■□■■■■'}（7 天中 5 天）`,
      '### 🧭 階段性轉折',
      `轉折發生在 ${turnD}：把重複工單交回窗口，只保留最終覆核。`,
      `  - [[${turnD}]] 交回重複工單，把時間留給現場與覆核`,
      '### 📋 任務進度',
      `- 寄出欄位規格書（逾期 ${at(n * 7 + 4)}）`,
      `- 整理儀器清點表（到期 ${at(Math.max(0, n * 7 - 1))}）`,
      '### 👥 人事協同與業務畫像',
      `- **[[小芳]]**（系統窗口，${turnD.slice(5)} 同場）：`,
      '  - 協同觀察：同場對過三筆實測資料後，規格一次定案。',
      '  - 業務指南：欄位有歧義時先拉同場對齊，比來回傳訊快。',
      '### 🗂️ 專案脈絡與轉折提煉',
      `- **[[圖資系統更新]]**（本週 8 個新節點，首節 ${it.startDate}）：`,
      '  - 進展摘要：完成第二版匯入驗證與點位對照。',
      '  - 卡關點：舊系統歷史欄位尚未確認封存期限。',
      '  - 下一步：下週二與廠商敲定封存日並出檢核清單。',
      '### 💡 下週觀察重點',
      '觀察交出重複工單之後，早上整塊時間能不能穩定維持。',
    ].join('\n')
  }
  if (level === 'month') {
    return [
      `📅 月報 ${it.periodKey}`,
      '### 📊 月度主題',
      `${it.title}，這個月從堆功能轉成把既有流程走順。`,
      '### 📈 趨勢分析',
      '四週一步一步把舊排程收斂成單一路徑。',
      '  - 第1週｜清點所有重複提醒與舊報表',
      '  - 第2週｜先驗資料品質再動手改版',
      '  - 第3週｜合併三支推送腳本成單一排程',
      '  - 第4週｜依實際使用紀錄收掉閒置項目',
      '### 🎯 目標進度回顧',
      '  - 推進｜圖資系統第二版穩定上線',
      '  - 停滯｜老照片整理三度順延尚未開工',
      '### 🔮 長期模式浮現',
      '  - 〔先驗再做〕■■■■（近 4 個月出現 4 月）遇不確定先拿小樣本實測',
      '### 💡 下月觀察方向',
      '看收斂之後多出來的時間，會不會自然流回運動與閱讀。',
    ].join('\n')
  }
  if (level === 'quarter') {
    return [
      `🗓️ 季報｜${it.periodKey}`,
      '### 📊 季度主題',
      `${it.title}，三個月裡把工具鏈收攏，家裡照顧節奏也站穩了。`,
      '### 🧭 成長軌跡',
      '  - 進步｜家庭回診與用藥排程完整落地',
      '  - 退步｜舊案歸檔跨兩個月仍未清零',
      '### 🎭 價值觀變化',
      '  - 強化｜即時回饋的事特別容易搶走注意力',
      '  - 鬆動｜以為靠自我提醒就能控制支線',
      '  - 新浮現｜陪伴不需要安排滿檔行程',
      '### 🔍 核心矛盾',
      '  - 建造工具↔回到現場｜2→4→2｜中月偏向現場，季末又拉回建造',
      '### 💡 下季策略方向',
      '先訂每週工具建造上限，把帶他人期限的事排在最前面。',
    ].join('\n')
  }
  return [
    `# 🎊 年報｜${it.periodKey} 年度總結`,
    '## 💎 年度終極濃縮一句話',
    `${it.title}，把零散的工具與日常收成一條清楚的流。`,
    '## 🟣 年度代表詞語',
    '**中文**：定錨與留白',
    '**英文**：Anchor & Margin',
    '## 🚀 職業成長',
    '- 全年完成北段與南段圖資欄位統一',
    '## 🏆 年度十大事件',
    `- ${it.periodKey}-06-19 個人系統架構大改造落地`,
    '## 🎭 身份變化',
    '  - 開始認同｜守住節奏的系統維護者',
    '  - 不再認同｜凡事親力親為的救火隊',
    '## 🔭 明年展望',
    '### 三大核心目標',
    '1. 維持每週三天穩定運動與睡眠紀錄',
  ].join('\n')
}
for (const [l, items] of Object.entries(TLI)) {
  if (l === 'week') for (const it of items) it.periodKey = it.periodKey.replace('-W', '-第') + (/-W/.test(it.periodKey) ? '週' : '') // 跟正式站一樣：週報編號是檔名那種
  responses[`/api/hermes-timeline?level=${l}&limit=100`] = { level: l, items, nextCursor: null }
  items.forEach((it, n) => {
    const bodyMd = l === 'day'
      ? (it.hasReport ? DAY_MOCK(it.periodKey, n).bodyMd : '')
      : PERIOD_MOCK(l, it, n)
    responses[`/api/hermes-timeline/${l}/${encodeURIComponent(it.periodKey)}`] = { ...it, children: [], bodyMd }
  })
}

// ── 年度回顧、架構、附近（全虛構） ──
{
  const base = responses['/api/happiness/history'].history, have = new Set(base.map((h) => h.date)), keys = Object.keys(base.find((h) => h.components)?.components ?? {})
  const mood = [66, 61, 70, 74, 79, 72, 64, 69]
  const extra = []
  for (let n = 364; n > 0; n--) { const d = at(n); if (have.has(d) || n < 200 || d.slice(0, 7) === '2026-02') continue; const m = Number(d.slice(5, 7)) - 1, v = (mood[m % 8]) + Math.round(6 * Math.sin(n * 1.7)); extra.push({ date: d, displayedScore: v, formula: 'v4', components: Object.fromEntries(keys.map((k, i) => [k, Math.max(20, Math.min(98, v + Math.round(14 * Math.sin(i * 2 + m)))) ])) }) }
  responses['/api/happiness/history'].history = [...extra, ...base].sort((a, b) => a.date.localeCompare(b.date))
  const pic = (a, b, c) => `/api/media/sample/${a}.svg`
  const trip = (id, name, start, end, area, summary) => ({ id, name, start, end, status: 'done', area, summary, cover: null, placeIds: [], days: [] })
  responses['/api/hermes-trips'].trips.push(trip('TY1', '墾丁過年', '2026-02-15', '2026-02-18', '屏東', '海邊走了三天，風很大'), trip('TY2', '阿里山看日出', '2026-04-11', '2026-04-12', '嘉義', '四點起床，雲海剛好'), trip('TY3', '澎湖花火', '2026-05-22', '2026-05-25', '澎湖', '第一次看海上煙火'), trip('TY4', '京都十日', '2025-11-03', '2025-11-12', '日本', '楓葉最紅的那週'), trip('TY5', '合歡山露營', '2026-07-18', '2026-07-19', '南投', '夜裡九度，星星很多'))
  const NEAR = [['巷口豆花', 25.0341, 121.5441, 'want', '花生很綿', '甜點'], ['轉角咖啡', 25.0312, 121.5419, 'favorite', '靠窗那桌可以坐一下午', '咖啡'], ['夜貓燒烤', 25.0368, 121.5472, 'visited', null, '燒烤'], ['牛肉湯本店', 25.0285, 121.5503, 'want', '小傑說早上去才有', '牛肉湯'], ['老麵攤', 25.0402, 121.5398, 'want', '寬麵', '麵'], ['山邊茶屋', 25.0189, 121.5561, 'want', '下雨天去', '茶'], ['港式點心', 25.0451, 121.5302, 'visited', '蝦餃皮很薄', '港點'], ['海鮮熱炒', 25.0555, 121.5622, 'want', null, '熱炒'], ['早市飯糰', 25.0336, 121.5402, 'favorite', '老闆記得不要酸菜', '早餐']]
  NEAR.forEach(([name, lat, lng, status, why, cuisine], i) => responses['/api/hermes-places'].places.push({ id: `N${i}`, name, kind: 'food', area: '台北 大安', address: null, lat, lng, cuisine, tags: [], status, priceLevel: 1 + (i % 3), why, source: i % 2 ? '小傑' : null, mustTry: i % 2 ? ['招牌'] : [], rating: status === 'favorite' ? 5 : null, addedAt: at(20 + i * 9), visitedAt: status === 'want' ? null : at(35 + i * 31), days: [], mapUrl: null, photos: i < 4 ? [{ url: PIC(i), thumb: null, w: 800, h: 500, takenAt: null, caption: null }] : [] }))
  responses['/api/hermes-places'].places.push({ ...responses['/api/hermes-places'].places[0], id: 'NX', name: '沒有座標的店', lat: null, lng: null })
  function PIC(i) { return `/sample-${i}.svg` }
  const L = (health, n, schedule, errorSummary = null) => ({ status: health === 'ok' ? 'success' : 'failed', lastRun: `${at(health === 'ok' ? 0 : 1)}T0${n % 2}:10:00Z`, lastRunTs: null, processed: n, committed: n, failed: 0, backlog: 0, errorSummary, durationSeconds: 90, schedule, health })
  responses['/api/hermes-pipeline'] = { available: true, computedAt: `${TODAY}T00:50:00Z`, layers: { L1: L('ok', 4, ['30 10,20 * * *']), L2: L('ok', 4, ['0 21 * * *']), L3: L('ok', 6, ['30 21 * * *']), L4: L('crit', 0, ['0 3 * * *'], '有兩份掃描檔打不開'), L5: L('ok', 3, ['0 4 * * *']) } }
  const M = (...l) => ({ metrics: l.map(([label, value, hint]) => ({ label, value, ...(hint ? { hint } : {}) })), error: null })
  responses['/api/feed/kb-arch-stats'] = { available: true, payload: { computedAt: `${TODAY}T00:52:00Z`, nodes: { diary: M(['日記', 412], ['今天新增', 3]), raw: M(['待處理', 2]), L1: M(['今天候選', 4]), L2: M(['佇列', 0]), L3: M(['累計寫入', 2318]), vault: M(['事件', 2318], ['人物', 142], ['案件', 57]), ledger: M(['邊', 9120]), kbindex: M(['文件', 3904]), pushers: M(['今天推送', 288]) } } }
}

// ── 6.5.0：圖解三種、步驟範本、美食標籤與其他地區（全虛構） ──
{
  const n = (id, label, src, o = {}) => ({ id, label, src, ...o }), st = (id, label, lane, phase, src, o = {}) => n(id, label, src, { lane, phase, shape: 'step', ...o })
  T1.diagram = { type: 'flow', version: 1, lanes: ['測量員', '現場夥伴', '辦公室'], phases: ['出發前', '到現場', '選點', '測量', '回來整理'], nodes: [
    st('n1', '看空照圖', 0, 0, [2], { note: '先圈出十個可能的地方，現場只剩三四個能用。' }), st('n2', '借儀器', 2, 0, [3]), st('n3', '繞一圈', 0, 1, [1, 2]), st('n4', '問附近的人', 1, 1, [4], { sub: '最近會不會施工' }),
    st('n5', '看得到天空嗎', 0, 2, [1, 2], { shape: 'decision', note: '抬頭要有一半以上沒有遮蔽，不夠就往路口移。' }), st('n6', '取得同意', 1, 2, [4], { shape: 'decision' }), st('n7', '釘點、拍照', 0, 3, [1, 3], { pitfall: true, note: '釘在人孔蓋旁邊半年後就被挖掉，離管線至少兩公尺。' }), st('n8', '測兩次', 1, 3, [2]), st('n9', '畫點位圖', 0, 4, [3]), st('n10', '歸檔', 2, 4, [3]), st('n11', '巷子裡收得到嗎', 1, 4, [2], { unknown: true, ai: true }),
  ], edges: [['n1', 'n3'], ['n2', 'n3'], ['n3', 'n5'], ['n3', 'n4'], ['n4', 'n6'], ['n5', 'n7', '夠'], ['n5', 'n3', '不夠', true], ['n6', 'n7', '同意'], ['n7', 'n8'], ['n8', 'n9'], ['n8', 'n5', '差太多', true], ['n9', 'n10']].map(([from, to, label, back]) => ({ from, to, ...(label ? { label } : {}), ...(back ? { back } : {}) })) }
  const doc = (k, family, docType, others = 0) => ({ templateId: `tpl_00000000a${k}`, family, docType, role: docType === '表單' ? '表單' : docType === '圖表' ? '圖表' : '公文', score: 0.9, others, evidence: [] })
  T1.business = '控制測量'
  T1.steps = [['先繞一圈', 'n3', []], ['看天空', 'n5', []], ['踩地面', null, []], ['問附近的人', 'n4', [doc(1, '借用土地同意書', '表單', 2)]], ['釘點拍四個方向', 'n7', [doc(2, '點位照片黏貼表', '表單')]], ['測兩次', 'n8', [doc(3, '外業觀測手簿', '表單', 1)]], ['畫點位圖', 'n9', [doc(4, '點位圖', '圖表', 3), doc(5, '成果送件函', '函')]]].map(([title, node, docs], i) => ({ id: `s${i + 1}`, title, claim: `c00${i + 1}`, node, docs, why: { rules: [], insights: [], pitfalls: [] }, cases: i === 0 ? [{ case: '圖資系統更新', date: at(40) }] : [] }))
  for (let k = 1; k < 6; k++) responses[`/api/templates/tpl_00000000a${k}/file`] = { sample: true }
  const src = (id, l) => l.map(([title, d], i) => ({ id: `${id}${i}`, title, month: at(d).slice(0, 7), date: at(d), type: 'event' }))
  T2.sources = src('m', [['橋頭收工紀錄', 30], ['漏測補測', 44], ['新人陪測', 51], ['手簿檢討', 63]])
  T2.diagram = { type: 'map', version: 1, core: '為什麼收工前要再看一次', observations: [n('o1', '漏測多在熟的時候', [1, 2]), n('o2', '補測要多跑半天', [2]), n('o3', '回辦公室才發現', [1, 4]), n('o4', '點名會打錯', [4]), n('o5', '新人反而少漏', [3])], frameworks: [n('f1', '熟了就會跳過', [1, 3]), n('f2', '越早發現越便宜', [2, 4]), n('f3', '記憶不可靠', [4], { ai: true })], judgments: [n('j1', '離開前花五分鐘', [1, 2], { note: '在現場多五分鐘，省下隔天半天。' }), n('j2', '照單子唸一遍', [3, 4]), n('j3', '讓新人來唸', [3]), n('j4', '手簿自動提醒', [4], { ai: true, unknown: true })], links: [['o1', 'f1'], ['o5', 'f1'], ['o2', 'f2'], ['o3', 'f2'], ['o3', 'f3'], ['o4', 'f3'], ['f1', 'j2'], ['f1', 'j3'], ['f2', 'j1'], ['f3', 'j2'], ['f3', 'j4']].map(([from, to]) => ({ from, to })) }
  const T3 = ks.find((t) => t.name === '冷氣濾網'); T3.sources = src('c', [['冷氣保養紀錄', 200], ['電費單', 60], ['濾網清洗', 20]])
  T3.body = '## 一句話\n- 濾網髒了就會變耗電\n\n## 為什麼存在\n- 不清洗，同樣的溫度要多花兩成電\n'
  const it = (track, d, label, s = [1], o = {}) => ({ track, date: at(d), label, src: s, ...o })
  T3.diagram = { type: 'timeline', version: 1, tracks: [{ id: 'a', label: '洗濾網' }, { id: 'b', label: '請人保養' }, { id: 'c', label: '出狀況' }], items: [it('a', 330, '第一次自己洗', [3]), it('a', 262, '洗濾網', [3]), it('a', 205, '洗濾網', [1, 3]), it('a', 140, '夏天前先洗', [1, 3], { note: '洗完那個月電費少了三百多。' }), it('a', 84, '洗濾網', [3]), it('a', 22, '洗濾網', [3]), it('b', 300, '師傅來洗內機', [1]), it('b', 118, '師傅來洗內機', [1], { end: at(117) }), it('c', 170, '有霉味', [1], { note: '兩個月沒洗，開機就有味道。' }), it('c', 131, '滴水', [1], { end: at(118) })], metrics: [{ label: '電費', unit: '元', points: [[340, 1320], [280, 1180], [220, 1460], [160, 2380], [100, 2050], [40, 1240]].map(([d, value]) => ({ date: at(d), value, src: [2] })) }] }
  const P = responses['/api/hermes-places'].places, TAG = [['小吃', '一個人吃'], ['適合小孩'], ['老店'], ['適合小孩', '停車方便'], ['一個人吃'], ['老店', '停車方便']]
  P.forEach((p, i) => { p.tags = TAG[i % TAG.length] })
  const far = (id, name, area, lat, lng, status, cuisine, why, tags, d, kind = 'food') => ({ ...P[0], id, name, kind, area, address: null, lat, lng, status, cuisine, why, tags, source: '老陳', mustTry: [], rating: null, addedAt: at(d), visitedAt: status === 'want' ? null : at(d), photos: [], mapUrl: null, priceLevel: 2 })
  P.push(far('Z1', '海線牛肉湯', '苗栗 通霄', 24.4895, 120.6781, 'want', '牛肉湯', '老陳說凌晨四點就開', ['老店'], 210), far('Z2', '鐵道旁碗粿', '苗栗 通霄', 24.4911, 120.6802, 'visited', '碗粿', '甜的那種', ['小吃', '老店'], 90), far('Z3', '海邊沙灘車', '苗栗 通霄', 24.4992, 120.6704, 'want', null, '孩子想玩', ['適合小孩'], 45, 'sight'), far('Z4', '神社步道', '苗栗 通霄', 24.4938, 120.6839, 'visited', null, '樓梯不多', ['適合小孩', '停車方便'], 130, 'sight'), far('Z5', '虎頭山麵店', '苗栗 通霄', 24.4925, 120.6821, 'skip', '麵', '等了一小時，湯是冷的', ['小吃'], 300), far('Z6', '小傑說的牛肉湯', null, null, null, 'want', '牛肉湯', '只記得在南部', ['老店'], 33))
  // 人多事多的一件：看關係與每週節奏
  const big = '老街重測', gang = ['老陳', '小芳', '阿明', '小傑', '廠商林小姐', '里長', '地主王太太', '小美'], what = ['架儀器測三角點', '跟里長說明', '補測廟口', '開會對圖', '會勘界址', '整理觀測手簿', '算坐標', '送初稿']
  gg.cases.push({ name: big, eventCount: 34, status: null, taskState: '進行中' }); gg.objects.push({ name: '全站儀', type: '儀器', eventCount: 9 }, { name: '舊地籍圖', type: '文件', eventCount: 5 })
  for (let i = 0; i < 34; i++) { const id = `B${i}`, d = Math.round(1 + i * 3.1 + 14 * Math.sin(i / 3) ** 2), title = what[i % 8]; gg.events.push({ id, date: at(d), title, status: null, tags: [], case: big, domain: 'work' }); gg.caseEdges.push({ eventId: id, case: big }); gang.filter((_, p) => (i * 7 + p * 5) % (p + 2) === 0 || (p === 5 && i % 9 === 2)).forEach((person) => gg.edges.push({ person, eventId: id, role: '一起' })); if (i % 4 === 0) gg.objectEdges.push({ eventId: id, object: '全站儀' }); if (i % 7 === 0) gg.objectEdges.push({ eventId: id, object: '舊地籍圖' }) }
  for (const p of gang) if (!gg.people.some((x) => x.name === p)) gg.people.push({ name: p, eventCount: 3 })
  T1.sources.push({ id: 'd5', title: '老街重測檢討', month: at(9).slice(0, 7), date: at(9), type: 'event', case: big }); T3.sources[0].case = big
}
