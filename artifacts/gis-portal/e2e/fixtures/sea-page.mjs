// 海面測試共用：虛構的一片海、開頁、等鏡頭停、看說明。給 sea-things、sea-tower 用。
import { createRequire } from 'node:module'
const { chromium } = createRequire((process.env.PLAYWRIGHT_MODULE_DIR || '/opt/node22/lib/node_modules').replace(/\/?$/, '/'))('playwright')
const { responses, at, TODAY, server, BASE } = await import('./scenes-mock.mjs')

const stop = (id, name, i, extra = {}) => ({ id, name, kind: 'step', x: 10 + i * 30, y: 0, ...extra })
const isle = (id, name, x, y) => ({
  id, name, area: 'work', x, y, last: TODAY, cases: [`${name}虛構案`], topics: [], shelf: [],
  route: { stops: [stop('in', '收件', 0), stop('out', '結案', 1, { kind: 'end' })], edges: [['in', 'out', '']] },
})
const H = [isle('aa', '甲業務', 47, 47), isle('bb', '乙業務', 65, 60)]
const SEA = {
  generatedAt: `${TODAY}T00:00:00Z`, today: TODAY, harbours: H, links: [['aa', 'bb']], visits: { 'aa/in': 2 },
  voyages: H.map((h) => ({ name: h.cases[0], harbour: h.id, also: [], events: 1, ref: 0, undated: 0, from: at(5), to: at(1), at: 'out', legs: [{ stop: 'out', items: [{ d: at(1), t: '虛構紀錄' }] }] })),
  stars: [{ id: 't-survey-0', t: '控制點怎麼挑', n: 5, u: TODAY, w: '', one: '先繞一圈看天空與地面', judge: [], h: 'aa' }],
  reefs: [], birds: [{ id: at(-3), t: '交成果', src: at(2) }],
  days: Array.from({ length: 10 }, (_, i) => ({ id: at(i + 1), t: `第 ${i + 1} 天去散步`, full: `第 ${i + 1} 天去散步。`, ph: [`第 ${i + 1} 天去散步`] })),
  weeks: [], months: [], people: [{ id: '阿明', t: '阿明', n: 3, last: at(4), ev: [{ d: at(4), t: '一起吃飯' }] }], goals: [],
}

const data = structuredClone(responses)
const T0 = data['/api/feed/topics'].payload.topics.find((t) => t.body && t.claims?.length && /^## 步驟/m.test(t.body)) ?? data['/api/feed/topics'].payload.topics.find((t) => t.body)
if (!T0.claims?.length) { // 有帳本的句子才有「這句不對」
  T0.body = '## 一句話\n- 先繞一圈\n\n## 步驟\n- 繞一圈看地面\n- 記下遮蔽\n\n## 踩過的坑\n- 只看地圖：到現場才發現有樹\n'
  T0.claims = [{ id: 'c1', section: '步驟', status: 'active', origin: 'model', pinned: false, firstSeen: TODAY, lastChanged: TODAY, text: '- 繞一圈看地面' }]
}
SEA.stars[0].id = T0.id
// 每晚判好的：做法的句子落在哪一步、想法怎麼來的與關聯
const WAYS = { generatedAt: `${TODAY}T00:00:00Z`, ways: [{ id: T0.id, h: 'aa', on: Object.fromEntries(T0.claims.map((c, i) => [c.id, i % 3 === 2 ? '' : i % 3 ? 'out' : 'in']).filter((x) => x[1])) }] }
const TIES = { generatedAt: `${TODAY}T00:00:00Z`, ideas: [{ id: 'IDEA-0001', at: '09:10', from: '整理照片時一直重複改檔名', quote: '又把同一批檔名改了三次', said: '這種事應該自動', to: [{ stop: 'aa/in', why: '收件時不用再改檔名' }], ins: [{ id: data['/api/insights'].insights[0].id, why: '都在說重複的事交給機器', t: data['/api/insights'].insights[0].text, d: at(9) }] }] }
data['/api/feed/way-steps'] = { available: true, payload: WAYS }; data['/api/feed/idea-ties'] = { available: true, payload: TIES }
const CASE = '圖資系統更新', COLD = '停了很久的虛構案', enc = encodeURIComponent
const g0 = data['/api/hermes-graph'].graph
g0.cases.push({ name: COLD, eventCount: 1, status: 'active', taskState: '進行中' }); g0.events.push({ id: 'COLD1', date: at(100), title: '最後一次聯絡', status: null, tags: [], case: COLD, domain: 'work' }); g0.caseEdges.push({ eventId: 'COLD1', case: COLD })
data['/api/reports/catalog?all=1'] = data['/api/reports/catalog']
const REP = data['/api/reports/catalog'].latest[0]

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--no-sandbox', ...(process.env.CHROMIUM_ARGS ?? '--use-angle=gl-egl --enable-gpu --ignore-gpu-blocklist').split(' ')],
})

let failed = 0
const check = (name, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : `　${more}`}`) }
const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 }

// 同時最多開 4 頁：開太多畫面會慢到等不及，測試就時好時壞
let slots = 4
const queue = []
const take = () => (slots > 0 ? (slots--, Promise.resolve()) : new Promise((r) => queue.push(r)))
const give = () => { const n = queue.shift(); if (n) n(); else slots++ }

async function open(hash, { hang = null, slow = 0, view = DESK, nogl = false, sea = true, late = 0, fail = 0, over = {} } = {}) {
  await take()
  const ctx = await browser.newContext(view)
  ctx.on('close', give)
  const page = await ctx.newPage()
  page.errors = []
  page.posts = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  await page.addInitScript((g) => {
    try { localStorage.setItem('portal_unlocked', 'pw') } catch { return } // 報告在隔離的框裡，沒有儲存空間
    if (g) {
      const c = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : c.call(this, k, ...a) }
    }
  }, nogl)
  const gate = new Promise((ok) => { page.release = ok })
  await page.route('**/api/**', async (r) => {
    const req = r.request()
    const u = new URL(req.url())
    if (slow && u.pathname === '/api/hermes-activity') await gate // 燈塔的資料等 page.release() 才到
    if (hang?.test(u.pathname)) return // 一直不回
    if (req.method() !== 'GET') page.posts.push(`${u.pathname} ${req.postData()}`)
    const own = over[`${req.method()} ${u.pathname}`]; if (own !== undefined) return typeof own === 'number' ? r.fulfill({ status: own, json: {} }) : r.fulfill(typeof own === 'function' ? await own(req) : { json: own })
    if (req.method() === 'PATCH') return r.fulfill(fail ? { status: fail, json: {} } : { json: { ...data['/api/goals'].goals[0], ...JSON.parse(req.postData() || '{}') } })
    if (/^\/api\/reports\/file\//.test(u.pathname)) return r.fulfill({ contentType: 'text/html', body: '<h1>老街外業成果</h1><p>第一段在說怎麼量的。</p><h2>怎麼查的</h2><p>第二段在說怎麼核對。</p>' })
    if (req.method() === 'POST') return fail ? r.fulfill({ status: fail, json: {} }) : r.fulfill({ status: 201, json: { ok: true, id: 9, kind: 'wrong', section: '步驟', text: null, correction: { id: 9, kind: 'wrong', section: '步驟', text: null } } })
    if (u.pathname === '/api/feed/sea-world') return sea ? r.fulfill({ json: { available: true, payload: SEA } }) : r.fulfill({ status: 404, json: {} })
    if (late && /hermes-graph|feed\/topics/.test(u.pathname)) await new Promise((ok) => setTimeout(ok, late))
    if (u.pathname in over) return typeof over[u.pathname] === 'number' ? r.fulfill({ status: over[u.pathname], json: {} }) : r.fulfill({ json: over[u.pathname] })
    const body = data[u.pathname + u.search] ?? data[u.pathname]
    return body === undefined ? r.fulfill({ status: 404, json: {} }) : r.fulfill({ json: body })
  })
  page.setDefaultTimeout(8000)
  await page.goto(`${BASE}/${hash}`)
  return page
}

const ready = async (p) => {
  await p.waitForSelector('[data-testid=sea-world][data-ready]', { timeout: 20000 })
  await p.waitForFunction(() => window.__chart && !window.__chart.flying(), null, { timeout: 15000 })
  await p.waitForTimeout(900)
}
const text = (p) => p.locator('.sea-root').innerText()
const shot = async (p, name) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) }

const hashOf = (p) => decodeURIComponent(new URL(p.url()).hash)
const go = async (p, h, ms = 1500) => { await p.evaluate((x) => { location.hash = x }, h); await p.waitForTimeout(ms) }
const note = (p) => p.locator('#thing-note').innerText()
const tab = (p, t) => p.locator('#thing-note .tn-tabs button', { hasText: t }).click()
const seen = (p, key) => p.evaluate((k) => __chart.things().some((t) => t.key === k), key)
const keys = (p, pre) => p.evaluate((k) => __chart.things().map((t) => t.key).filter((x) => x.startsWith(k)), pre)
const clean = async (p, name) => { check(`${name}：沒有程式錯誤`, p.errors.length === 0, p.errors.join('|')); await p.context().close() }

export { at, TODAY, SEA, data, T0, CASE, COLD, enc, REP, DESK, open, ready, text, shot, hashOf, go, note, tab, seen, keys, clean, check }
export const run = (n, f) => f().catch((e) => check(`${n} 跑完`, false, e.message.slice(0, 300)))
export async function finish() { await browser.close(); server.close(); console.log(failed ? `${failed} 項沒過` : '全部通過'); process.exit(failed ? 1 : 0) }
