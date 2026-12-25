// 一片海（7.0.0）在真瀏覽器裡走一遍，全部虛構資料。手動執行，不在 CI：
//   PORT=5000 BASE_PATH=/ pnpm --filter @workspace/gis-portal run build
//   PLAYWRIGHT_MODULE_DIR=… node artifacts/gis-portal/e2e/sea.e2e.mjs
import { createRequire } from 'node:module'
const { chromium } = createRequire((process.env.PLAYWRIGHT_MODULE_DIR || '/opt/node22/lib/node_modules').replace(/\/?$/, '/'))('playwright')
const { responses, at, TODAY, server, BASE } = await import('./fixtures/scenes-mock.mjs')

const stop = (id, name, i, extra = {}) => ({ id, name, kind: 'step', x: 10 + i * 40, y: 0, ...extra })
const harbour = (id, name, x, y) => ({
  id, name, area: 'work', x, y, last: TODAY, cases: [`${name}虛構案`], topics: [{ id: `T-${id}`, name: `${name}做法`, why: '', updated: TODAY, docs: 3 }],
  shelf: [{ name: `${name}空白表`, kind: '範本', ext: 'docx', tpl: `tpl-${id}` }],
  route: { stops: [stop('in', '收件', 0, { files: [{ name: '申請書範本', kind: '範本', ext: 'docx', tpl: `in-${id}` }, { name: '舊掃描', kind: '檔案', ext: 'pdf', where: '櫃子裡' }], how: [{ t: '先核對收件號', from: '手冊' }] }), stop('do', '外業', 1), stop('out', '結案', 2)], edges: [['in', 'do'], ['do', 'out']] },
})
const H = [harbour('aa', '甲業務', 47, 47), harbour('bb', '乙業務', 65, 60), harbour('cc', '丙業務', 29, 62)]
const SEA = {
  generatedAt: `${TODAY}T00:00:00Z`, today: TODAY, harbours: H, links: [['aa', 'bb']], visits: { 'aa/in': 2 },
  voyages: H.map((h) => ({ name: h.cases[0], harbour: h.id, also: [], events: 3, ref: 0, undated: 0, from: at(9), to: at(1), at: 'out', legs: [['in', 9], ['do', 5], ['out', 1]].map(([s, n]) => ({ stop: s, items: [{ d: at(n), t: `${h.name}第 ${n} 天的事` }] })) })),
  stars: H.map((h, i) => ({ id: `T-${h.id}`, t: `${h.name}做法`, n: 3 + i, u: TODAY, w: '一段說明', one: '先看再動手', judge: ['遇到缺件就退'], h: h.id })),
  reefs: [{ id: 'T-aa', t: '甲業務做法', h: 'aa', pits: ['漏掉附件就要重跑'] }], birds: [{ id: at(-3), t: '交成果', src: at(2) }],
  days: Array.from({ length: 12 }, (_, i) => ({ id: at(i + 1), t: `第 ${i + 1} 天去了海邊`, full: `第 ${i + 1} 天去了海邊。回家寫紀錄。`, ph: i ? [] : ['去了海邊', '寫紀錄'] })),
  weeks: [{ id: '2026-第51週', end: at(3), t: '這週很順', full: '這週很順。' }], months: [{ id: '2026-11', end: '2026-11-30', t: '十一月收尾', full: '十一月收尾。' }],
  people: [{ id: '小明', t: '小明', n: 2, last: at(2), ev: [{ d: at(2), t: '一起吃飯' }] }], goals: [{ d: at(1), g: 'G-01', t: '走了一段路' }],
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', ...(process.env.CHROMIUM_ARGS ?? '--use-angle=gl-egl --enable-gpu --ignore-gpu-blocklist').split(' ')] })
let failed = 0
const check = (name, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : `　${more}`}`) }
async function open(hash, { size = { width: 1440, height: 900 }, sea = SEA, unlocked = true, nogl = false } = {}) {
  const page = await browser.newPage({ viewport: size })
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  await page.addInitScript(([u, g]) => {
    if (u) localStorage.setItem('portal_unlocked', 'pw')
    if (g) { const o = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : o.call(this, k, ...a) } }
  }, [unlocked, nogl])
  await page.route('**/api/**', (r) => {
    const u = new URL(r.request().url())
    if (u.pathname === '/api/feed/sea-world') return sea ? r.fulfill({ json: { available: true, payload: sea } }) : r.fulfill({ status: 404, json: {} })
    if (/^\/api\/templates\/.+\/file$/.test(u.pathname)) return u.pathname.includes('/in-aa/') ? r.fulfill({ body: 'x', headers: { 'content-disposition': "attachment; filename*=UTF-8''" + encodeURIComponent('申請書.docx') } }) : r.fulfill({ status: 404, json: {} })
    const body = responses[u.pathname + u.search] ?? responses[u.pathname]
    return body === undefined ? r.fulfill({ status: 404, json: {} }) : r.fulfill({ json: body })
  })
  await page.goto(`${BASE}/${hash}`)
  return page
}
const st = (p) => p.evaluate(() => { const s = window.__chart?.state(); return s ? `${s.mode}/${s.place ?? ''}/${s.thing ?? s.caseName ?? s.isleHarbourId ?? ''}` : 'none' })
const ready = async (p) => { await p.waitForSelector('[data-testid=sea-world][data-ready]', { timeout: 15000 }); await p.waitForFunction(() => window.__chart && !window.__chart.flying(), null, { timeout: 10000 }); await p.waitForTimeout(600) }
const place = (p, k) => p.locator(`#places button[data-place=${k}]`).click()

await Promise.all([
  (async () => {
    const p = await open(''); await ready(p)
    check('首頁就是海', (await st(p)) === 'place/today/', await st(p))
    for (const k of ['ideas', 'days', 'people', 'stars']) { await place(p, k); await p.waitForTimeout(1900); check(`到${k}`, (await st(p)).startsWith(`place/${k}`) && p.url().endsWith(`#sea/${k}`), `${await st(p)} ${p.url()}`) }
    await p.goBack(); await p.waitForTimeout(400); check('上一頁回到人', p.url().endsWith('#sea/people'), p.url())
    await p.keyboard.press('Control+k'); check('快捷鍵到搜尋', (await p.evaluate(() => document.activeElement?.id)) === 'search-input')
    await p.keyboard.type('乙業務'); await p.waitForTimeout(500); check('搜得到', (await p.locator('.search-item').count()) > 2)
    check('沒有例外（桌面）', p.errors.length === 0, p.errors.join('|')); await p.close()
  })(),
  (async () => {
    const p = await open('#isle/aa/in'); await ready(p)
    const dl = p.waitForEvent('download', { timeout: 5000 }); await p.locator('#isle-float .file-link', { hasText: '申請書範本' }).click(); check('範本下載', (await dl).suggestedFilename() === '申請書.docx')
    check('拿不到的檔案不給點', await p.locator('#isle-float .file-link.is-static', { hasText: '舊掃描' }).count() === 1)
    await p.goto(`${BASE}/#isle/bb/in`); await p.waitForTimeout(1500); await p.locator('#isle-float .file-link', { hasText: '申請書範本' }).click(); await p.waitForTimeout(400); check('下載失敗有說明', (await p.locator('.file-err').count()) === 1)
    await p.goto(`${BASE}/#sea/days/${at(1)}`); await ready(p); await p.getByText('看這天的日報').click(); await p.waitForTimeout(800); check('去完整日報，海收起來', p.url().includes('#past/timeline/day/') && await p.locator('.sea-root').isHidden())
    await p.goBack(); await p.waitForTimeout(800); check('回到同一天', (await st(p)) === `place/days/days/${at(1)}` && await p.locator('.sea-root').isVisible(), await st(p))
    await p.goto(`${BASE}/#case/${encodeURIComponent('甲業務虛構案')}/0`); await ready(p); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(600); check('沿案件往下一站', p.url().endsWith('/1'), p.url())
    check('沒有例外（群島）', p.errors.length === 0, p.errors.join('|')); await p.close()
  })(),
  (async () => {
    const p = await open('', { size: { width: 390, height: 844 } }); await ready(p)
    check('手機不橫捲', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await place(p, 'isles'); await p.waitForTimeout(2000); check('手機到群島', p.url().endsWith('#isles'))
    check('沒有例外（手機）', p.errors.length === 0, p.errors.join('|')); await p.close()
    const a = await open('', { sea: null }); await a.waitForTimeout(2500); check('沒有海圖時是原首頁', (await a.locator('.sea-root').count()) === 0 && (await a.locator('.m-scroll').innerText()).length > 5); await a.close()
    const b = await open('', { unlocked: false }); await b.waitForTimeout(1500); check('沒解鎖不載海', (await b.locator('.sea-root').count()) === 0); await b.close()
    const c = await open('', { nogl: true }); await c.waitForTimeout(3000); check('沒有立體繪圖時用文字版', await c.locator('#text-view').isVisible()); await c.close()
  })(),
])
await browser.close(); server.close()
console.log(failed ? `${failed} 項沒過` : '全部通過'); process.exit(failed ? 1 : 0)
