// 海上的字不可以因為資料多就整批不見（7.5.1）：日報、週報比案件晚到，把字的貼圖塞滿之後，每一處的名字仍要看得到。手動執行，不在 CI：
//   PORT=5000 BASE_PATH=/ pnpm --filter @workspace/gis-portal run build
//   PLAYWRIGHT_MODULE_DIR=… [SHOTS=資料夾] node artifacts/gis-portal/e2e/sea-names.e2e.mjs
import { createRequire } from 'node:module'
const { chromium } = createRequire((process.env.PLAYWRIGHT_MODULE_DIR || '/opt/node22/lib/node_modules').replace(/\/?$/, '/'))('playwright')
const { responses, at, TODAY, server, BASE } = await import('./fixtures/scenes-mock.mjs')

const data = structuredClone(responses)
const SEA = {
  generatedAt: `${TODAY}T00:00:00Z`, today: TODAY, links: [], visits: {}, reefs: [], birds: [], weeks: [], months: [], goals: [],
  harbours: [{ id: 'aa', name: '甲業務', area: 'work', x: 47, y: 47, last: TODAY, cases: ['甲業務虛構案'], topics: [], shelf: [], route: { stops: [{ id: 'in', name: '收件', kind: 'step', x: 10, y: 0 }, { id: 'out', name: '結案', kind: 'end', x: 40, y: 0 }], edges: [['in', 'out', '']] } }],
  voyages: [{ name: '甲業務虛構案', harbour: 'aa', also: [], events: 1, ref: 0, undated: 0, from: at(5), to: at(1), at: 'out', legs: [{ stop: 'out', items: [{ d: at(1), t: '虛構紀錄' }] }] }],
  stars: Array.from({ length: 20 }, (_, i) => ({ id: `s${i}`, t: `第 ${i} 份虛構做法`, n: 5, u: TODAY, w: '', one: '虛構', judge: [], h: 'aa' })),
  days: Array.from({ length: 10 }, (_, i) => ({ id: at(i + 1), t: `第 ${i + 1} 天去散步`, full: `第 ${i + 1} 天去散步。`, ph: ['散步'] })),
  people: Array.from({ length: 12 }, (_, i) => ({ id: `友人${i}`, t: `友人${i}`, n: 3, last: at(4 + i * 5), ev: [{ d: at(4 + i * 5), t: '一起吃飯' }] })),
}
// 90 件案件，30 件這陣子在動
const g = data['/api/hermes-graph'].graph
for (let i = 0; i < 90; i++) {
  const name = `虛構案件第${i}號整理`, closed = i >= 30
  g.cases.push({ name, eventCount: 1, status: closed ? 'closed' : 'active', taskState: closed ? '已完成' : '進行中' })
  g.events.push({ id: `N${i}`, date: at(1 + i), title: `第 ${i} 號的虛構進展`, status: null, tags: [], case: name, domain: 'work' })
  g.caseEdges.push({ eventId: `N${i}`, case: name })
}
// 想法也是幾百則
const I = Object.entries(data).find(([k]) => k.startsWith('/api/hermes-ideas') || k.startsWith('/api/ideas'))?.[1].ideas
for (let i = 0; i < 1500; i++) I.push({ ...I[i % 34], id: `IDEA-${1000 + i}`, title: `第${i}則虛構想法各有各的說法` })
// 五層報告各補到 100 篇，標題都不同：正式站就是這個量
const back = (l, n) => {
  const d = new Date(`${TODAY}T00:00:00Z`)
  if (l === 'month' || l === 'quarter') { d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - n * (l === 'month' ? 1 : 3)) } else d.setUTCDate(d.getUTCDate() - n * (l === 'week' ? 7 : 1))
  return d
}
const isoWeek = (x) => { const d = new Date(x); d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7)); return `${d.getUTCFullYear()}-第${String(Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7)).padStart(2, '0')}週` }
const KEY = { day: (d) => d.toISOString().slice(0, 10), week: isoWeek, month: (d) => d.toISOString().slice(0, 7), quarter: (d) => `${d.getUTCFullYear()}-Q${Math.floor(d.getUTCMonth() / 3) + 1}` }
for (const [l, key] of Object.entries(KEY)) {
  const R = data[`/api/hermes-timeline?level=${l}&limit=100`], have = new Set(R.items.map((x) => x.periodKey)), base = R.items.find((x) => x.title) ?? R.items[0]
  for (let n = 0; R.items.length < 100 && n < 400; n++) {
    const k = key(back(l, n)); if (have.has(k)) continue
    have.add(k); const day = back(l, n).toISOString().slice(0, 10)
    R.items.push({ ...base, periodKey: k, title: `虛構${l}第${n}篇各不相同的標題文字`, startDate: day, endDate: day })
  }
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', ...(process.env.CHROMIUM_ARGS ?? '--use-angle=gl-egl --enable-gpu --ignore-gpu-blocklist').split(' ')] })
let failed = 0
const check = (name, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : `　${more}`}`) }
const run = async (label, view, want, ideas = 400) => {
  const p = await (await browser.newContext(view)).newPage(), errors = []
  p.setDefaultTimeout(9000); p.on('pageerror', (e) => errors.push(e.stack))
  await p.addInitScript(() => {
    localStorage.setItem('portal_unlocked', 'pw'); window.__packs = window.__frames = 0
    const a = CanvasRenderingContext2D.prototype.clearRect, b = WebGL2RenderingContext.prototype.clear
    CanvasRenderingContext2D.prototype.clearRect = function (...x) { if (x[2] === 4096) window.__packs++; return a.apply(this, x) } // 字的貼圖從頭排一次
    WebGL2RenderingContext.prototype.clear = function (...x) { window.__frames++; return b.apply(this, x) }
  })
  await p.route('**/api/**', async (r) => {
    const u = new URL(r.request().url())
    if (u.pathname === '/api/feed/sea-world') return r.fulfill({ json: { available: true, payload: SEA } })
    if (u.pathname === '/api/hermes-timeline') await new Promise((ok) => setTimeout(ok, 2500)) // 時間最後到，才會把前面的擠掉
    if (u.pathname === '/api/hermes-ideas') return r.fulfill({ json: { ...data[u.pathname], ideas: I.slice(0, ideas) } })
    const body = data[u.pathname + u.search] ?? data[u.pathname]
    return body === undefined ? r.fulfill({ status: 404, json: {} }) : r.fulfill({ json: body })
  })
  await p.goto(`${BASE}/`)
  await p.waitForSelector('[data-testid=sea-world][data-ready]', { timeout: 20000 }); await p.waitForTimeout(4500)
  await p.evaluate(() => { location.hash = '#sea/stars' }); await p.waitForTimeout(400); await p.waitForFunction(() => !__chart.flying()); await p.waitForTimeout(1300)
  const isles = await p.evaluate(() => [...document.querySelectorAll('.map-label.harbour-lbl')].filter((n) => +getComputedStyle(n).opacity > .5).length)
  check(`${label}：舊的做法網址到業務群島，島名看得到`, p.url().endsWith('#isles') && isles >= 1, `${p.url()} ${isles} 個島名`)
  for (const [place, least] of Object.entries(want)) {
    await p.evaluate((h) => { location.hash = h }, `#sea/${place}`); await p.waitForTimeout(400)
    await p.waitForFunction(() => !__chart.flying()); await p.waitForTimeout(1300)
    const n = await p.evaluate((k) => __chart.things().filter((t) => t.text && t.key.startsWith(`${k}/`) && !/\/at-\d+$/.test(t.key)).length, place)
    check(`${label} ${place}：看得到至少 ${least} 個名字`, n >= least, `只有 ${n} 個`)
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/names-${label}-${place}.png` })
  }
  if (want.cases >= 12) {
    await p.evaluate(() => { location.hash = '#sea/cases' }); await p.waitForTimeout(600); await p.waitForFunction(() => !__chart.flying())
    await p.locator('#mind-bars button, #wake-bars button', { hasText: '結案了' }).first().click(); await p.waitForTimeout(1500)
    const closed = await p.evaluate(() => __chart.things().filter((t) => /虛構案件第[3-8]\d號/.test(t.text)).length)
    check(`${label}：換篩選「結案了」後船名跟著出來`, closed >= 6, `只有 ${closed} 個`)
    await p.locator('#mind-bars button, #wake-bars button', { hasText: '全部' }).first().click(); await p.waitForTimeout(600)
    await p.locator('#search-input').fill('虛構案件第85號'); await p.waitForTimeout(1500)
    check(`${label}：搜尋很遠的那件，海上看得到名字`, await p.evaluate(() => __chart.things().some((t) => t.text.startsWith('虛構案件第85號'))))
    await p.locator('#search-input').fill(''); await p.waitForTimeout(600)
  }
  const rest = () => p.evaluate(() => { const a = [window.__packs, window.__frames]; return new Promise((r) => setTimeout(() => r([window.__packs - a[0], (window.__frames - a[1]) / 2]), 2000)) })
  await p.waitForTimeout(1200)
  const [packs, fps] = await rest()
  check(`${label}：停著不動不會一直重排、也不全速重畫`, packs === 0 && fps < 35, `重排 ${packs} 次、每秒 ${fps} 格`)
  check(`${label}：沒有程式錯誤`, !errors.length, errors.join('|')); await p.context().close()
}
const go = (label, ...a) => run(label, ...a).catch((e) => check(`${label} 跑完`, false, e.message.slice(0, 300)))
await Promise.all([
  go('桌機', { viewport: { width: 1920, height: 867 }, deviceScaleFactor: 1 }, { people: 6, ideas: 8, heart: 2, reports: 5, days: 3, cases: 12 }),
  go('手機', { viewport: { width: 412, height: 915 }, deviceScaleFactor: 1.5 }, { cases: 6, people: 4, ideas: 4, reports: 3 }),
  go('塞不下', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, { days: 3, cases: 12, ideas: 8 }, 1534),
])
await browser.close(); server.close()
console.log(failed ? `${failed} 項沒過` : '全部通過')
process.exit(failed ? 1 : 0)
