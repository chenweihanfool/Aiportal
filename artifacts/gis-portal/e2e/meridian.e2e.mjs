// MERIDIAN v5.0 改版＋目標頁真實瀏覽器驗證（手動執行；不在 CI 內，同 thought.e2e.mjs 做法）。
// 假 API、全虛構資料，不碰任何真實服務。
//
// 驗證項目（對應 spec C9）：
//   1. 桌機 1440 首頁三欄（過去人生觀＋判準／此刻幸福指數＋六面向／未來目標＋小羅盤）與「今天該看的」≤ 3 則
//   2. 跨時態光束：點「⟡ 檢視跨時態關聯」出現 SVG path；再按一次解除
//   3. 鍵盤 `[` / `]` 依序切換四個地方（今天 → 過得怎樣 → 記得什麼 → 往哪裡走）
//   4. 目標新增 → 進入目標頁 → 選根據；畫面上沒有檢查點
//   5. 回程（<BackToOrigin>）：從首頁進目標頁，點「‹ 回到 今天」回到首頁
//   6. 手機 390：底部四個地方可見、無橫向溢出、主控台無 pageerror；桌機 1440 與手機 390 截圖
//
// 執行：
//   BASE_PATH=/ PORT=5174 pnpm --filter @workspace/gis-portal run build
//   PLAYWRIGHT_MODULE_DIR=/path/to/node_modules CHROMIUM_PATH=/path/to/chrome node artifacts/gis-portal/e2e/meridian.e2e.mjs
// 截圖輸出到 E2E_SHOTS_DIR（預設 /tmp/meridian-e2e-shots）。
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
const SHOTS = process.env.E2E_SHOTS_DIR || path.join(os.tmpdir(), 'meridian-e2e-shots')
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
const PWD = 'tok-meridian-test'
const results = []
const check = (name, ok, extra = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`)
}

// ── 虛構假資料 ──
const TODAY = '2026-12-14'
const HHI_SUMMARY = {
  subsystemId: 'hhi',
  status: 'ok',
  fetchedAt: `${TODAY}T08:00:00Z`,
  data: {
    displayedScore: 78,
    happinessIndex: 78,
    lifeFreedomScore: 81,
    fitnessHabitScore: 76,
    calmScore: 68,
    mindScore: 84,
    socialScore: 70,
    travelScore: 74,
    weights: {
      lifeFreedomWeight: 0.172,
      fitnessWeight: 0.124,
      calmWeight: 0.104,
      mindWeight: 0.214,
      socialWeight: 0.172,
      travelWeight: 0.214,
    },
  },
}
const HHI_HISTORY = Array.from({ length: 14 }, (_, i) => ({
  date: `2026-12-${String(i + 1).padStart(2, '0')}`,
  displayedScore: 70 + Math.round(i * 0.6),
  formula: 'v4',
  components: { lifeFreedom: 80, fitness: 72 + (i % 5), calm: 66, mind: 82, social: 69, travel: 73 },
}))

const LIFE_VIEWS = {
  generatedAt: `${TODAY}T00:00:00Z`,
  basis: { insights: 12, used: 10 },
  faces: [
    {
      id: 'V1', name: '時間觀', sub: '自主節奏', state: '成熟',
      claim: '把最清醒的時段留給能累積的作品，而不是被雜訊切割。',
      rounds: [{ date: '2026-11-01', act: '立', text: '把最清醒的時段留給能累積的作品。', why: '', ev: [], by: '' }],
      tension: { title: '', text: '', ev: [] },
      principles: [],
      ev: [],
      proposal: { id: 'lvp001', date: TODAY, act: '改寫', text: '每天保底 90 分鐘主場時間。', why: '近三則心得都指向主場時間', ev: [], by: 'ai', tension: null },
    },
    {
      id: 'V2', name: '身體觀', sub: '長期續航', state: '成熟',
      claim: '穩定訓練比偶爾衝刺更能支撐專注力。',
      rounds: [{ date: '2026-10-15', act: '立', text: '穩定訓練比偶爾衝刺更能支撐專注力。', why: '', ev: [], by: '' }],
      tension: { title: '', text: '', ev: [] },
      principles: [],
      ev: [],
      proposal: null,
    },
  ],
  thin: [], notView: [], unassigned: [], lastRun: null,
}

const PRINCIPLES = {
  generatedAt: `${TODAY}T00:00:00Z`,
  basis: { insights: 12, used: 10 },
  items: [
    {
      id: 'P1', name: '先小後大', state: '穩定', text: '先把最小可用版本跑通，再談擴充。',
      rounds: [{ date: '2026-11-10', act: '立', text: '先把最小可用版本跑通，再談擴充。', why: '', ev: [], by: '' }],
      bridge: { text: '', ev: [] }, tension: { text: '', ev: [] }, use: '做專案前檢視',
    },
  ],
  changed: [], pending: [], dormant: [], lastRun: null,
}

// 戰情室四格（5.1.0）用的假圖譜：E3、E4 沒人物也沒案件＝待認領；進行中案件「冷案」最後事件 2026-10-01
const HERMES_GRAPH = {
  available: true,
  computedAt: `${TODAY}T08:50:00Z`,
  metrics: {
    peopleCount: 3, eventsCount: 5, casesCount: 3, objectsCount: 0, avgParticipantsPerEvent: 0.6, orphanEventRatioPct: 60, trueOrphanEventRatioPct: 40,
    newEventsThisWeek: 2, newPeopleThisWeek: 1, mostActivePerson: { name: '阿明', eventCount: 2 }, activeCasesCount: 2, personRelationsCount: 2,
    conceptsCount: 4, methodsCount: 2, candidateConceptsCount: 7, candidateMethodsCount: 3,
  },
  graph: {
    people: [{ name: '阿明', eventCount: 2 }, { name: '小華', eventCount: 1 }, { name: '阿珍', eventCount: 0 }],
    events: [
      { id: 'E1', date: '2026-10-01', title: '冷案啟動會議', status: null, tags: [], case: '冷案' },
      { id: 'E2', date: '2026-12-13', title: '熱案追蹤', status: null, tags: [], case: '熱案' },
      { id: 'E3', date: '2026-12-12', title: '一則沒歸屬的筆記', status: null, tags: [], case: null },
      { id: 'E4', date: '2026-12-01', title: '另一則沒歸屬的筆記', status: null, tags: [], case: null },
      { id: 'E5', date: '2026-12-10', title: '跟阿明吃飯', status: null, tags: [], case: null },
    ],
    cases: [{ name: '冷案', eventCount: 1, status: null }, { name: '熱案', eventCount: 1, status: null }, { name: '舊案', eventCount: 0, status: null, taskState: '已結案' }],
    objects: [],
    edges: [{ person: '阿明', eventId: 'E5', role: '參與' }, { person: '阿明', eventId: 'E1', role: '參與' }, { person: '小華', eventId: 'E2', role: '參與' }],
    caseEdges: [{ eventId: 'E1', case: '冷案' }, { eventId: 'E2', case: '熱案' }],
    objectEdges: [],
    personRelations: [{ from: '阿明', to: '小華', description: '同事' }, { from: '小華', to: '阿珍', description: '朋友' }],
    hubNarratives: [], hubAssessments: [],
  },
}

function makeInitialGoals() {
  const g1 = {
    id: 1,
    code: 'G-01',
    title: '把時間自主權拉回自己手上',
    detail: '減少無意義的臨時插單，留出固定創作與運動時段。',
    status: 'active',
    dims: ['lifeFreedom', 'calm'],
    createdAt: '2026-11-20T00:00:00Z',
    updatedAt: `${TODAY}T00:00:00Z`,
    checkpoints: [
      { id: 101, goalId: 1, text: '建立每日 90 分鐘免打擾時段', due: '2026-12-20', doneAt: null, sort: 0, createdAt: '2026-11-20T00:00:00Z' },
    ],
    links: [
      { id: 201, goalId: 1, kind: 'view', ref: 'V1', source: 'user', createdAt: '2026-11-20T00:00:00Z' },
      { id: 202, goalId: 1, kind: 'principle', ref: 'P1', source: 'user', createdAt: '2026-11-20T00:00:00Z' },
    ],
    titleHistory: [{ id: 1, goalId: 1, title: '把時間自主權拉回自己手上', source: 'user', createdAt: '2026-11-20T00:00:00Z' }],
    alignment: { angle: -18, band: 'drift', parts: { dims: -0.2, ideas: null, checkpoints: -0.5, evidence: -0.1 }, note: '近期從容分數略低' },
  }
  return [g1]
}

const GOAL_AI = {
  generatedAt: `${TODAY}T00:00:00Z`,
  goals: [
    {
      code: 'G-01',
      proposals: [
        { id: 'gp0001aa', type: 'root', kind: 'view', ref: 'V2', why: '穩定體力支撐時間自主' },
      ],
      evidence: [
        { date: '2026-12-13', stance: 'aligned', dim: 'mind', text: '早上連續完成核心原型', source: 'diary' },
        { date: '2026-12-11', stance: 'drift', dim: 'calm', text: '臨時會議打斷下午節奏', source: 'diary' },
      ],
    },
  ],
}

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  channel: process.env.CHROMIUM_PATH ? undefined : 'chrome',
  args: ['--no-sandbox'],
})

async function openApp(viewport, goalsState) {
  const ctx = await browser.newContext({ viewport, colorScheme: 'dark' })
  await ctx.addInitScript((x) => { localStorage.setItem('portal_unlocked', x); localStorage.setItem('home-style', 'classic') }, PWD)
  const page = await ctx.newPage()
  // 假資料的時間戳都寫在 TODAY 早上；固定瀏覽器時鐘，免得晚上跑時各區塊被判「資料過期」而整塊隱藏
  await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00Z`))
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.stack || e).slice(0, 400)))

  let nextId = 500
  const verdicts = []
  const linkPosts = []

  await page.route('**/api/**', async (route) => {
    const u = new URL(route.request().url())
    const p = u.pathname
    const method = route.request().method()
    const authed = route.request().headers()['x-admin-password'] === PWD
    const json = (o, code = 200) => route.fulfill({ status: code, contentType: 'application/json', body: JSON.stringify(o) })

    if (p === '/api/sites') return json({ sites: [] })
    if (p === '/api/dashboard') return json({ summaries: [HHI_SUMMARY], unlocked: authed })
    if (p === '/api/auth/status') return json({ authenticated: true, email: 'test@example.com' })
    if (!authed) return json({ error: 'unauthorized' }, 401)

    if (p === '/api/happiness/history') return json({ history: HHI_HISTORY })
    if (p === '/api/feed/insight-views') return json({ available: true, payload: LIFE_VIEWS })
    if (p === '/api/feed/insight-principles') return json({ available: true, payload: PRINCIPLES })
    if (p === '/api/feed/goal-ai') return json({ available: true, payload: GOAL_AI })
    if (p === '/api/insights') {
      return json({
        total: 1, thisMonth: 1, clusters: [{ id: 'c1', name: '節奏', count: 1 }],
        insights: [{
          id: 'INS-2026-12-10-a1b2c3d4', date: '2026-12-10', time: '09:00',
          text: '每天先處理最重要的一件事，整體焦慮感會明顯下降。',
          provenance: 'quote', cluster: 'c1', thread: '時間主控', relation: 'new', parent: null,
          links: { people: [], ideas: [], topics: [] },
        }],
      })
    }
    if (p === '/api/feed/hermes-reports') {
      return json({
        available: true,
        payload: {
          reports: [{
            key: 'tomorrow', title: '明日報告', date: '2026-12-15',
            bodyMd: '📋 優先任務\n1. 完成 MERIDIAN 驗收｜入口網｜到期 12/15\n- 為什麼優先：確認所有入口與抽屜可用\n- 下一步建議：跑完 e2e 確認截圖\n\n📊 分析\n建議把雜訊會議集中到下午。',
            createdAt: `${TODAY}T13:00:00Z`,
          }],
        },
      })
    }
    if (p === '/api/feed/vikunja-gantt') return json({ available: false })
    if (p === '/api/feed/daily-life') return json({ available: false })
    if (p === '/api/search') {
      return json({
        q: '驗收', total: 2, tookMs: 3,
        groups: [
          { kind: 'insight', count: 1, items: [{ kind: 'insight', id: 'I-1', title: '以後驗收文件要一併發給主計處', snippet: '下次驗收要發給主計處', date: '2026-10-28' }] },
          { kind: 'case', count: 1, items: [{ kind: 'case', id: 'C-1', title: '115 非都二圖委外', snippet: '案件', date: '2026-12-07' }] },
        ],
      })
    }
    if (p === '/api/search/preview') return json({ kind: 'insight', id: 'I-1', title: '以後驗收文件要一併發給主計處', one: '地政業務判斷', points: ['下次驗收要發給主計處'], related: [], source: '日記/2026-10-28.md', bodyMd: '下次驗收要發給主計處' })
    if (p === '/api/feed/companion') {
      return json({
        available: true,
        payload: {
          computedAt: `${TODAY}T08:58:00Z`, // 陪伴資料每 10 分鐘一班，要貼近固定時鐘 09:00Z
          date: TODAY,
          onThisDay: [],
          quietPeople: [{ name: '阿明', lastDate: '2026-10-01', daysQuiet: 74, events: 3, lastEvent: '一起吃拉麵' }],
          socialDays: [],
        },
      })
    }
    if (p === '/api/companion/person-actions') return json({ actions: [] })
    if (p === '/api/hermes-places') {
      return json({
        available: true,
        receivedAt: `${TODAY}T08:00:00Z`,
        places: [
          { id: 'pl-1', name: '無名乾麵', kind: 'food', status: 'want', area: '台中', addedAt: '2026-11-01', lat: 24.15, lng: 120.67 },
          { id: 'pl-2', name: '合歡山步道', kind: 'spot', status: 'want', area: '南投', addedAt: '2026-10-15', lat: 24.14, lng: 121.27 },
        ],
      })
    }
    if (p === '/api/hermes-trips') return json({ trips: [] })
    if (p === '/api/reports/catalog') {
      return json({
        available: true, count: 2, generatedAt: `${TODAY}T00:00:00Z`,
        latest: [
          { path: 'weekly-2026-12-14.html', title: '每週進度報告', date: TODAY, project: '入口網', tags: [], status: 'ok', summary: '本週完成 MERIDIAN 改版' },
          { path: '2026/11/kc-review.html', title: '十一月成果說明', date: '2026-11-20', project: '地政', tags: [], status: 'ok', summary: '' },
        ],
      })
    }
    if (p === '/api/hermes-ideas') return json({ available: true, ideas: [{ id: 'IDEA-0001', title: '虛構聚焦想法', status: 'doing', category: '工具', bornAt: TODAY, lastMentioned: TODAY, mentions: 1 }], top: [] })
    if (p === '/api/hermes-graph') return json(HERMES_GRAPH)
    if (p === '/api/board/pipeline') return json({ stages: [] })
    if (p === '/api/board/status') return json({ pushers: [] })
    if (p === '/api/hermes-status') {
      return json({
        available: true,
        cpuPercent: 24,
        memPercent: 48,
        disks: [{ drive: '/', percentUsed: 42, freeGb: 120, totalGb: 200 }],
        containers: [{ name: 'portal', status: 'running', health: 'healthy' }],
        scheduledTasks: [],
        storage: [],
        stale: false,
        computedAt: `${TODAY}T08:58:00Z`,
        pushers: [
          {
            feed: 'feed-sea-world',
            label: '海圖',
            page: '一片海',
            path: '/api/admin/feed/sea-world',
            lastOk: `${TODAY}T08:58:00Z`,
            lastFail: null,
            lastError: null,
            ageMin: 2,
            expectedEveryMin: 10,
            bytes: 24000,
            okCount: 20,
            failCount: 0,
            level: 'warn',
            lastChange: `${TODAY}T08:50:00Z`,
            lastSent: `${TODAY}T08:58:00Z`,
            items: 412,
            reason: '昨晚還有 8 則事件沒判讀完',
          },
          {
            feed: 'feed-topics',
            label: '主題頁',
            page: '知識',
            path: '/api/admin/feed/topics',
            lastOk: `${TODAY}T06:00:00Z`,
            lastFail: `${TODAY}T08:55:00Z`,
            lastError: 'HTTP 400 Bad Request',
            ageMin: 180,
            expectedEveryMin: 60,
            bytes: 18000,
            okCount: 5,
            failCount: 2,
            level: 'crit',
            lastChange: `${TODAY}T06:00:00Z`,
            lastSent: `${TODAY}T06:00:00Z`,
            items: 86,
            reason: null,
          },
          {
            feed: 'hermes-status',
            label: '主機狀態',
            page: '系統',
            path: '/api/admin/hermes-status',
            lastOk: `${TODAY}T08:58:00Z`,
            lastFail: null,
            lastError: null,
            ageMin: 2,
            expectedEveryMin: 10,
            bytes: 4096,
            okCount: 100,
            failCount: 0,
            level: 'ok',
            lastChange: null,
            lastSent: `${TODAY}T08:50:00Z`,
            items: null,
            reason: null,
          },
        ],
      })
    }
    if (p === '/api/hermes-usage') return json({ models: [], balance: null })

    // Goals CRUD mock
    if (p === '/api/goals' && method === 'GET') return json({ goals: goalsState })
    if (p === '/api/goals' && method === 'POST') {
      const b = JSON.parse(route.request().postData() || '{}')
      const code = `G-${String(goalsState.length + 1).padStart(2, '0')}`
      const created = {
        id: ++nextId, code, title: b.title, detail: b.detail || '', status: 'active', dims: b.dims || [],
        createdAt: `${TODAY}T00:00:00Z`, updatedAt: `${TODAY}T00:00:00Z`,
        checkpoints: [], links: [],
        titleHistory: [{ id: ++nextId, goalId: nextId, title: b.title, source: 'user', createdAt: `${TODAY}T00:00:00Z` }],
        alignment: { angle: -18, band: 'drift', parts: { dims: null, ideas: null, checkpoints: 0, evidence: null }, note: '新建立目標' },
      }
      goalsState.push(created)
      return json(created, 201)
    }
    if (p === '/api/goals/verdicts' && method === 'GET') return json({ verdicts })
    if (p === '/api/goals/verdicts' && method === 'POST') {
      const b = JSON.parse(route.request().postData() || '{}')
      verdicts.push({ id: verdicts.length + 1, ...b, createdAt: `${TODAY}T00:00:00Z` })
      return json({ ok: true }, 201)
    }
    const linkAdd = /^\/api\/goals\/([^/]+)\/links$/.exec(p)
    if (linkAdd && method === 'POST') {
      const g = goalsState.find((x) => x.code === decodeURIComponent(linkAdd[1]))
      if (!g) return json({ error: 'not found' }, 404)
      const b = JSON.parse(route.request().postData() || '{}')
      linkPosts.push(b)
      const lnk = { id: ++nextId, goalId: g.id, kind: b.kind, ref: b.ref, source: 'user', createdAt: `${TODAY}T00:00:00Z` }
      g.links.push(lnk)
      return json(lnk, 201)
    }
    return json({}, 404)
  })

  await page.goto(BASE + '/')
  await page.waitForSelector('[data-testid="meridian-home"]', { timeout: 15000 })
  return { ctx, page, errors, linkPosts }
}

try {
  // 1. 桌機 1440 首頁三欄、FAB 不存在、明日報告入口、HHI 抽屜、光束、`[` `]` 切換、目標新增→根據挑選→勾檢查點→角度變、回程
  const goals = makeInitialGoals()
  const { ctx, page, errors, linkPosts } = await openApp({ width: 1440, height: 900 }, goals)

  const has3Cols = (await page.locator('[data-testid="zone-past"]').isVisible()) &&
    (await page.locator('[data-testid="zone-now"]').isVisible()) &&
    (await page.locator('[data-testid="zone-future"]').isVisible())
  check('桌機 1440 首頁三欄渲染', has3Cols)

  const fabCount = await page.locator('.hm-chat-fab').count()
  check('浮動 💬 FAB (.hm-chat-fab) 不存在', fabCount === 0, `count=${fabCount}`)

  const briefBtnVisible = await page.locator('[data-testid="home-brief-open"]').isVisible()
  check('首頁明日報告入口存在', briefBtnVisible)
  await page.locator('[data-testid="home-brief-open"]').click()
  await page.waitForSelector('[data-testid="brief-body"]', { timeout: 5000 })
  check('明日報告抽屜打得開', await page.locator('[data-testid="brief-body"]').isVisible())
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)

  // 點首頁中欄大數字開 HHI 明細抽屜，確認內容與月度精華入口可見
  await page.locator('[data-testid="home-hhi-open"]').click()
  await page.waitForSelector('[data-testid="hhi-drawer-content"]', { timeout: 5000 })
  const hhiDigestVisible = await page.locator('[data-testid="hhi-open-digest"]').isVisible()
  check('HHI 抽屜打得開且含月度精華入口', hhiDigestVisible)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)

  const signalCount = await page.locator('[data-testid="today-signal-item"]').count()
  check('今天該看的上限 3 則', signalCount >= 1 && signalCount <= 3, `count=${signalCount}`)

  // 光束出現與解除
  await page.locator('[data-testid="beam-toggle-G-01"]').click()
  await page.waitForTimeout(200)
  const beamsOn = await page.locator('[data-testid="cross-beam-path"]').count()
  check('點「⟡ 檢視跨時態關聯」出現 SVG 光束', beamsOn > 0, `paths=${beamsOn}`)
  await page.screenshot({ path: path.join(SHOTS, 'desktop-1440-beams.png') })

  await page.locator('[data-testid="beam-toggle-G-01"]').click()
  await page.waitForTimeout(150)
  const beamsOff = await page.locator('[data-testid="cross-beam-path"]').count()
  check('再按一次解除光束', beamsOff === 0, `paths=${beamsOff}`)

  // `[` / `]` 鍵盤切四個地方
  await page.keyboard.press(']')
  await page.waitForSelector('[data-testid="horizon-life"]', { timeout: 5000 })
  check('按 ] 從今天切到過得怎樣 (#present)', true)
  await page.waitForSelector('[data-testid="dim-page"]', { timeout: 5000 })
  check('過得怎樣只顯示一個面向，沒有登記欄位', await page.locator('[data-testid="dim-page"]').count() === 1 && await page.locator('.hsk-body :is(input, textarea, select)').count() === 0)
  await page.keyboard.press(']')
  await page.waitForSelector('[data-testid="horizon-find"]', { timeout: 5000 })
  await page.keyboard.press(']')
  await page.waitForSelector('[data-testid="horizon-way"]', { timeout: 5000 })
  check('按 ] 依序到記得什麼、往哪裡走', true)
  for (const id of ['horizon-find', 'horizon-life', 'meridian-home']) {
    await page.keyboard.press('[')
    await page.waitForSelector(`[data-testid="${id}"]`, { timeout: 5000 })
  }
  check('按 [ 一路回到今天', true)

  // 往哪裡走 → 新增目標 → 直接到那個目標
  await page.locator('[data-testid="m-places"] [data-zone="future"]').click()
  await page.locator('[data-testid="way-manage"] > summary').click()
  await page.locator('[data-testid="goal-new-toggle"]').click()
  await page.locator('[data-testid="goal-title-input"]').fill('每週穩定完成三次重訓與散步')
  await page.locator('[data-testid="goal-create-submit"]').click()
  await page.waitForSelector('[data-testid="goal-page"][data-goal="G-02"]', { timeout: 5000 })
  check('新增目標並自動進入 #goal/G-02', true)
  check('目標頁沒有檢查點', !/檢查點/.test(await page.locator('[data-testid="horizon-way"]').innerText()))

  // 根據挑選器：搜尋並選取人生觀 V2（身體觀）後送出 {kind, ref}
  await page.locator('[data-testid="past-link-open"]').click()
  await page.locator('[data-testid="past-link-search"]').fill('身體')
  await page.locator('[data-testid="link-option-view-V2"]').click()
  await page.locator('[data-testid="past-link-submit"]').click()
  await page.waitForTimeout(250)
  const pickedSent = linkPosts.some((x) => x.kind === 'view' && x.ref === 'V2')
  const linkVisible = await page.locator('[data-testid="goal-col-past"]').innerText()
  check('根據挑選器能選到一筆並送出 {kind, ref}', pickedSent && linkVisible.includes('穩定訓練比偶爾衝刺'), JSON.stringify(linkPosts))
  await page.screenshot({ path: path.join(SHOTS, 'desktop-1440-goal.png') })

  // 回程：<BackToOrigin>
  await page.locator('[data-testid="m-places"] [data-zone="home"]').click()
  await page.waitForSelector('[data-testid="meridian-home"]', { timeout: 5000 })
  await page.locator('[data-testid="home-goal-G-01"] button', { hasText: '鎖定目標導航' }).click()
  await page.waitForSelector('[data-testid="goal-page"][data-goal="G-01"]', { timeout: 5000 })
  const backLabel = await page.locator('[data-testid="back-origin"]').innerText()
  check('目標頁左上角顯示 ‹ 回到 今天', backLabel.includes('今天'), backLabel)
  await page.locator('[data-testid="back-origin"]').click()
  await page.waitForSelector('[data-testid="meridian-home"]', { timeout: 5000 })
  check('點 ‹ 回到 今天 成功返回首頁', true)
  // 5.0.1：版本歷程對話框不可被頂欄（backdrop-filter → fixed 的包含區塊）困住、切掉上緣
  await page.locator('.tb-ver').first().click()
  const vh = await page.locator('.vh-dialog').boundingBox()
  const vhInBody = await page.evaluate(() => !document.querySelector('.chrome-top .vh-dialog'))
  check('版本歷程對話框完整落在視窗內、不在頂欄裡', !!vh && vh.y >= 0 && vh.y + vh.height <= 900 && vh.height > 300 && vhInBody, JSON.stringify(vh))
  await page.keyboard.press('Escape')
  // 5.1.0：戰情室補四格；空位不再露出線色方塊
  await page.locator('[data-testid="m-btn-sys"]').click()
  await page.waitForSelector('[data-testid="m-sys-drawer"]', { timeout: 5000 })
  const opsTab = page.locator('[data-testid="m-sys-drawer"] [role="tab"]', { hasText: '戰情室' })
  if (await opsTab.count()) await opsTab.first().click()
  await page.waitForSelector('[data-testid="cell-stale-case"]', { timeout: 8000 })
  await page.waitForSelector('[data-testid="cell-orphans"]', { timeout: 8000 })
  // 7.1.0：推送健康改版——上方摘要、有事清單（crit 在前、英文錯誤轉白話）、依頁面收合
  await page.waitForSelector('[data-testid="push-health-panel"]', { timeout: 5000 })
  const phCheck = await page.evaluate(() => {
    const headline = document.querySelector('[data-testid="push-health-headline"]')?.textContent ?? ''
    const sub = document.querySelector('[data-testid="push-health-sub"]')?.textContent ?? ''
    const issues = [...document.querySelectorAll('[data-testid^="push-issue-"]')].map((el) => ({
      id: el.getAttribute('data-testid'),
      text: el.textContent ?? '',
      whyTitle: el.querySelector('.ph-why')?.getAttribute('title') ?? '',
    }))
    return { headline, sub, issues }
  })
  check(
    '推送健康顯示摘要、有事清單（異常在注意前、英文錯誤翻白話並保留原文 title）',
    phCheck.headline === '2 件事要看一下' &&
      phCheck.sub.includes('3 種資料') &&
      phCheck.sub.includes('2 分鐘前全部檢查過') &&
      phCheck.sub.includes('這一輪有 1 種內容更新') &&
      phCheck.issues.length === 2 &&
      phCheck.issues[0].id === 'push-issue-feed-topics' &&
      phCheck.issues[0].text.includes('入口網拒收：內容格式不符') &&
      phCheck.issues[0].whyTitle === 'HTTP 400 Bad Request' &&
      phCheck.issues[1].id === 'push-issue-feed-sea-world',
    JSON.stringify(phCheck),
  )
  await page.locator('[data-testid="push-group-一片海"] > summary').click()
  const seaRowTxt = await page.locator('[data-testid="push-row-feed-sea-world"]').innerText()
  await page.locator('[data-testid="push-group-系統"] > summary').click()
  const sysRowTxt = await page.locator('[data-testid="push-row-hermes-status"]').innerText()
  check(
    '展開頁面群組顯示筆數、內容變動與確認時間（無變動紀錄不寫剛變）',
    seaRowTxt.includes('海圖') && seaRowTxt.includes('412 筆') && seaRowTxt.includes('確認過') && sysRowTxt.includes('沒有變動紀錄'),
    JSON.stringify({ seaRowTxt, sysRowTxt }),
  )
  await page.locator('[data-testid="push-health-panel"]').screenshot({ path: path.join(SHOTS, 'push-health-1440.png') })
  const cellsTxt = await page.evaluate(() => Object.fromEntries(['cell-abstractions', 'cell-orphans', 'cell-relations', 'cell-stale-case'].map(k => [k, document.querySelector(`[data-testid="${k}"]`)?.textContent ?? null])))
  check('戰情室四格都出現且數值正確', cellsTxt['cell-abstractions']?.includes('6') && cellsTxt['cell-abstractions']?.includes('候選 10') && cellsTxt['cell-orphans']?.includes('2')
    && cellsTxt['cell-relations']?.includes('牽涉 3 人') && cellsTxt['cell-stale-case']?.includes('74 天') && cellsTxt['cell-stale-case']?.includes('冷案'), JSON.stringify(cellsTxt))
  const gridBg = await page.evaluate(() => ['kb-health', 'net-grid'].map(k => getComputedStyle(document.querySelector(`[data-testid="${k}"]`)).backgroundColor))
  check('格線容器不再塗線色底（空位是面板底色）', gridBg.every(b => b === 'rgba(0, 0, 0, 0)' || b === 'transparent'), JSON.stringify(gridBg))
  await page.locator('[data-testid="cell-orphans"]').click()
  const orphanRows = await page.locator('[data-testid="orphan-list"] a').allInnerTexts()
  check('點待認領事件展開清單（新的在前）', orphanRows.length === 2 && orphanRows[0].includes('2026-12-12'), JSON.stringify(orphanRows))
  await page.screenshot({ path: path.join(SHOTS, 'warroom-1440.png') })
  await page.locator('[data-testid="orphan-list"] a').first().click()
  await page.waitForFunction(() => location.hash.startsWith('#dossier/event/E3'), null, { timeout: 5000 })
  check('點清單一列跳到該事件卷宗', true)
  await page.goBack()
  await page.locator('[data-testid="m-btn-sys"]').click().catch(() => {})
  if (await opsTab.count()) await opsTab.first().click().catch(() => {})
  await page.waitForSelector('[data-testid="cell-stale-case"]', { timeout: 8000 })
  await page.locator('[data-testid="cell-stale-case"]').click()
  await page.waitForFunction(() => location.hash === '#dossier/case/' + encodeURIComponent('冷案'), null, { timeout: 5000 })
  check('點最冷案件跳到該案件卷宗', true)
  // 5.2.0：報告庫回到看得見的地方——記得什麼 → 報告、Ctrl+K「報告」捷徑
  await page.evaluate(() => { location.hash = '#past' })
  await page.waitForSelector('[data-testid="mem-report"]', { timeout: 5000 })
  await page.locator('[data-testid="mem-report"]').click()
  await page.evaluate(() => { location.hash = '#past/reports' })
  await page.waitForSelector('[data-testid="past-report-item"]', { timeout: 5000 })
  const rep = await page.evaluate(() => ({
    hash: location.hash,
    items: [...document.querySelectorAll('[data-testid="past-report-item"]')].map(a => ({ href: a.getAttribute('href'), target: a.getAttribute('target') })),
    all: document.querySelector('[data-testid="past-reports-all"]')?.textContent,
  }))
  check('過去 → 報告列出報告、新分頁開、附全部報告', rep.hash === '#past/reports' && rep.items.length === 2 && rep.items.every(i => i.target === '_blank')
    && rep.items[1].href.endsWith('/api/reports/file/2026/11/kc-review.html') && rep.all?.includes('2 份'), JSON.stringify(rep))
  const activeTabs = await page.locator('.submode-tab.active').allInnerTexts()
  check('過去分頁只有「報告」是選取中', activeTabs.length === 1 && activeTabs[0] === '報告', JSON.stringify(activeTabs))
  await page.waitForTimeout(300)
  await page.screenshot({ path: path.join(SHOTS, 'reports-1440.png') })
  await page.evaluate(() => { location.hash = '#reports' })
  await page.waitForFunction(() => document.querySelector('[data-testid="tense-page-past"]')?.getAttribute('data-tab') === 'reports', null, { timeout: 5000 })
  check('#reports 捷徑落到過去 → 報告', true)
  await page.evaluate(() => { location.hash = '#home' })
  await page.waitForSelector('[data-testid="meridian-home"]', { timeout: 5000 })
  await page.locator('[data-testid="m-btn-omni"]').click()
  await page.locator('[data-testid="m-omni-modal"] input').first().fill('報告')
  await page.locator('[data-testid="om-shortcut"] button').click()
  await page.waitForFunction(() => location.hash === '#past/reports', null, { timeout: 5000 })
  check('Ctrl+K 輸入「報告」出現捷徑並跳到報告庫', true)
  check('桌機主控台無 pageerror', errors.length === 0, errors.join(' | '))
  await ctx.close()

  // 5.0.2：寬螢幕 1920 的 ⌘K 知識搜尋不再卡 760px
  {
    const w = await openApp({ width: 1920, height: 1080 }, makeInitialGoals())
    await w.page.locator('[data-testid="m-btn-omni"]').click()
    await w.page.locator('[data-testid="m-omni-modal"] input').first().fill('驗收')
    await w.page.waitForSelector('[data-testid="m-omni-modal"] .om-reader', { timeout: 8000 })
    await w.page.waitForTimeout(400)
    const m = await w.page.evaluate(() => {
      const r = (sel) => document.querySelector(sel)?.getBoundingClientRect()
      const sheet = r('.m-omni-sheet'), rs = r('.om-rs'), rd = r('.om-reader'), ask = r('.om-ask')
      return { sheet: sheet?.width, rs: rs?.width, rd: rd?.width, ask: ask?.width, right: sheet?.right, vw: innerWidth, scrollX: document.documentElement.scrollWidth > innerWidth }
    })
    await w.page.screenshot({ path: path.join(SHOTS, 'omni-1920.png') })
    check('1920 寬知識搜尋視窗 ≥ 1600px、閱讀面板比列表寬、無橫向溢出', m.sheet >= 1600 && m.rd > m.rs && m.right <= m.vw && !m.scrollX && m.ask > 1400, JSON.stringify(m))
    w.errors.length && check('1920 搜尋無 pageerror', false, w.errors.join(' | '))
    await w.ctx.close()
  }

  // 2. 手機 390：底部四鍵時態列、無橫向溢出
  const mob = await openApp({ width: 390, height: 844 }, makeInitialGoals())
  const railVisible = await mob.page.locator('[data-testid="mobile-rail"]').isVisible()
  const overflowX = await mob.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  check('手機 390 顯示底部四個地方', railVisible)
  check('手機 390 首頁無橫向溢出', !overflowX)
  await mob.page.screenshot({ path: path.join(SHOTS, 'mobile-390-home.png') })

  // 手機 390 目標頁：捲到底部後，最底按鈕不被手機底欄遮擋
  await mob.page.locator('[data-testid="home-goal-G-01"] button', { hasText: '鎖定目標導航' }).click()
  await mob.page.waitForSelector('[data-testid="way-manage"]', { timeout: 5000 })
  const goalBottomClear = await mob.page.evaluate(() => {
    const sc = document.getElementById('meridian-scroll')
    if (sc) sc.scrollTop = sc.scrollHeight
    const rail = document.querySelector('[data-testid="mobile-rail"]')
    const btn = document.querySelector('[data-testid="way-manage"] > summary')
    if (!rail || !btn) return false
    return btn.getBoundingClientRect().bottom <= rail.getBoundingClientRect().top + 1
  })
  check('手機 390 目標頁底部不被底欄遮擋', goalBottomClear)
  await mob.page.screenshot({ path: path.join(SHOTS, 'mobile-390-goal.png') })
  check('手機主控台無 pageerror', mob.errors.length === 0, mob.errors.join(' | '))
  await mob.ctx.close()
} finally {
  await browser.close()
  server.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\nMERIDIAN E2E: ${results.length - failed.length}/${results.length} passed`)
if (failed.length > 0) process.exit(1)
