// 一片海第二批（7.3.0）：台灣、珊瑚園、山間水庫、人、步驟島上的範本，用後端格式的虛構資料走一遍。手動執行，不在 CI：
//   PORT=5000 BASE_PATH=/ pnpm --filter @workspace/gis-portal run build
//   PLAYWRIGHT_MODULE_DIR=… [SHOTS=資料夾] node artifacts/gis-portal/e2e/sea-dims.e2e.mjs
import { createRequire } from 'node:module'
const { chromium } = createRequire((process.env.PLAYWRIGHT_MODULE_DIR || '/opt/node22/lib/node_modules').replace(/\/?$/, '/'))('playwright')
const { responses, at, TODAY, server, BASE } = await import('./fixtures/scenes-mock.mjs')

const tpl = (n, extra = {}) => ({ name: `範本${n}`, kind: '範本', ext: 'docx', tpl: `tpl-${n}`, ...extra })
const stop = (id, name, i, extra = {}) => ({ id, name, kind: 'step', x: 10 + i * 30, y: 0, ...extra })
const isle = (id, name, x, y) => ({
  id, name, area: 'work', x, y, last: TODAY, cases: [`${name}虛構案`], topics: [], shelf: [tpl('甲'), tpl('乙'), tpl('丙')],
  route: { stops: [stop('in', '收件', 0, { files: [tpl('甲'), { name: '小工具', kind: '工具', href: 'https://example.test/tool' }, { name: '舊案掃描', kind: '成果', where: '櫃子裡' }] }), stop('do', '外業', 1), stop('out', '結案', 2, { kind: 'end' }),
    { ...stop('dock', '範本碼頭', 3), kind: 'pier', files: [tpl('乙'), tpl('丁')] }], edges: [['in', 'do', ''], ['do', 'out', ''], ['in', 'dock', '拿範本']] },
})
const H = [isle('aa', '甲業務', 47, 47), isle('bb', '乙業務', 65, 60), isle('cc', '丙業務', 29, 62)]
const people = [['小明', 40], ['阿華', 4], ['國中同學小江', 82], ['表姊', 12], ['老同事', 20], ['隔壁鄰居', 7]].map(([t, n]) => ({ id: t, t, n: 3, last: at(n), ev: [{ d: at(n), t: '一起吃飯' }, { d: at(n + 30), t: '去看展' }] }))
const SEA = {
  generatedAt: `${TODAY}T00:00:00Z`, today: TODAY, harbours: H, links: [['aa', 'bb']], visits: { 'aa/in': 2 },
  voyages: H.map((h) => ({ name: h.cases[0], harbour: h.id, also: [], events: 2, ref: 0, undated: 0, from: at(9), to: at(1), at: 'out', legs: [['in', 9], ['out', 1]].map(([s, n]) => ({ stop: s, items: [{ d: at(n), t: `第 ${n} 天的事` }] })) })),
  stars: H.map((h, i) => ({ id: `T-${h.id}`, t: `${h.name}做法`, n: 3 + i, u: TODAY, w: '', one: '先看再動手', judge: [], h: h.id })), reefs: [], birds: [{ id: at(-3), t: '交成果', src: at(2) }],
  days: Array.from({ length: 12 }, (_, i) => ({ id: at(i + 1), t: `第 ${i + 1} 天去了海邊`, full: `第 ${i + 1} 天去了海邊。`, ph: [] })), weeks: [], months: [], people, goals: [],
}
const data = structuredClone(responses)
const sums = data['/api/dashboard'].summaries
const put = (id, d) => { const s = sums.find((x) => x.subsystemId === id); if (s) s.data = { ...s.data, ...d }; else sums.push({ subsystemId: id, data: d, fetchedAt: `${TODAY}T00:00:00Z`, error: null }) }
const md = (muscle, l) => l.map(([n, ...exercises]) => ({ date: at(n), muscle, exercises }))
put('fitnessforge', {
  muscleDays: [...md('胸', [[2, '臥推 4×8', '上斜啞鈴'], [9, '臥推 4×8']]), ...md('背', [[14, '引體向上 4×6']]), ...md('腿', [[1, '深蹲 5×5'], [5, '分腿蹲'], [12, '深蹲 5×5']]), ...md('肩', [[6, '肩推']]), ...md('二头肌', [[14, '彎舉']]), ...md('三头肌', [[2, '下壓']]), ...md('核心', [[1, '棒式']])],
  weeklyReport: { weekStart: '2026-12-14', weekEnd: '2026-12-20', totalScore: 76, trainingDays: 3, strengthSets: 42, cardioMinutes: 95, dailySteps: 7800, observations: [{ tone: 'good', text: '步數比前一週多' }] },
})
put('pf-cwh', { pacingIndex: 1, totalAssetsTWD: 98765432 })
data['/api/feed/works'] = { available: true, payload: { works: [['虛構星艦', 'movie', 20, 5, '最後那段安靜得剛好'], ['山中來信', 'series', 34, 4, '每一集都想慢慢看'], ['小島農場', 'game', 50, 4, ''], ['燈塔之夜', 'show', 71, 3, '音樂很好'], ['慢走的人', 'book', 90, 5, '讀完想去散步']].map(([title, kind, n, stars, quote]) => ({ title, kind, date: at(n), stars, quote })) } }
data['/api/play/works'] = { works: [{ id: 9, date: at(20), title: '虛構星艦', kind: 'movie', stars: 5, note: null }] }
data['/api/hermes-places'].places.push({ ...data['/api/hermes-places'].places[0], id: 'FX', name: '北國車站', kind: 'sight', area: '北國・市中心', lat: 43.06, lng: 141.35, status: 'visited', mapUrl: null })
const seaTrip = data['/api/hermes-trips'].trips[0]
seaTrip.days[1].entries = ['早上去爬山，看到雲海', '山腰的茶很香', '下山買了一袋水蜜桃'].map((t, i) => ({ time: `1${i}:00`, text: t, photos: [{ url: `/api/media/t${i}.png`, thumb: null, w: null, h: null, takenAt: null, caption: null }], photosPending: 0 }))
seaTrip.days[1].placeIds = ['F4']
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABgAAAAgCAIAAACHPC9vAAAAPElEQVR42mOsyItiYGagHLEwMzAxUAOMGjRq0KhBowYNGoMmvjnBxMBAOWJhYGCkjotGDRo1aNQguhgEAB0FBNhgiEIbAAAAAElFTkSuQmCC', 'base64')

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', ...(process.env.CHROMIUM_ARGS ?? '--use-angle=gl-egl --enable-gpu --ignore-gpu-blocklist').split(' ')] })
let failed = 0
const check = (name, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : `　${more}`}`) }
const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 }, MOB = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }
async function open(hash, { view = DESK, geo, nogl = false, sea = true, over = {} } = {}) {
  const ctx = await browser.newContext({ ...view, ...(geo ? { geolocation: geo, permissions: ['geolocation'] } : {}) }), page = await ctx.newPage()
  page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message))
  await page.addInitScript((g) => {
    localStorage.setItem('portal_unlocked', 'pw')
    window.__geo = 0; const o = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation); navigator.geolocation.getCurrentPosition = (...a) => { window.__geo++; return o(...a) }
    if (g) { const c = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : c.call(this, k, ...a) } }
  }, nogl)
  await page.route('**/api/**', (r) => {
    const u = new URL(r.request().url())
    if (u.pathname.startsWith('/api/media/')) return r.fulfill({ body: PNG, contentType: 'image/png' })
    if (u.pathname in over) return r.fulfill({ status: over[u.pathname], json: {} })
    if (u.pathname === '/api/feed/sea-world' && !sea) return r.fulfill({ status: 404, json: {} })
    if (u.pathname === '/api/feed/sea-world') return r.fulfill({ json: { available: true, payload: SEA } })
    const body = data[u.pathname + u.search] ?? data[u.pathname]
    return body === undefined ? r.fulfill({ status: 404, json: {} }) : r.fulfill({ json: body })
  })
  await page.goto(`${BASE}/${hash}`); return page
}
const st = (p) => p.evaluate(() => { const s = window.__chart?.state(); return s ? `${s.mode}/${s.place ?? ''}/${s.thing ?? s.caseName ?? s.isleHarbourId ?? ''}` : 'none' })
const ready = async (p) => { await p.waitForSelector('[data-testid=sea-world][data-ready]', { timeout: 20000 }); await p.waitForFunction(() => window.__chart && !window.__chart.flying(), null, { timeout: 15000 }); await p.waitForTimeout(1200) }
const text = (p) => p.locator('.sea-root').innerText()
const clean = async (p, name) => {
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${name}.png` })
  const o = await p.evaluate(() => { const r = window.__chart.overlaps(); return { o: r.overlaps, v: r.outOfView, t: r.truncatedText } })
  check(`${name}：字不重疊、不出界、不截斷`, !o.o?.length && !o.v?.length && !o.t?.length, JSON.stringify(o).slice(0, 400))
  check(`${name}：沒有例外`, p.errors.length === 0, p.errors.join('|')); 
}
const run = async (view, tag) => {
  const at0 = async (hash, name, fn) => { const p = await open(hash, { view }); await ready(p); if (fn) await fn(p); await clean(p, `${tag}-${name}`); await p.context().close() }
  await Promise.all([
    (async () => {
      await at0('', '首頁'); await at0('#sea/dims', '六維'); await at0('#sea/money', '水庫', async (p) => check(`${tag} 水庫不出現金額`, !/9876|98,765/.test(await p.content())))
      await at0('#sea/dims/travel', '玩樂')
    })(),
    (async () => {
      await at0('#sea/body', '珊瑚園', async (p) => { const l = await p.evaluate(() => __chart.things().map((t) => t.text)); check(`${tag} 珊瑚天數與 60 天`, l.includes('背　14 天沒練') && l.includes('臀　超過 60 天沒練') && l.includes('上週有氧　95 分'), l.join('、')) })
      await at0(`#sea/body/${encodeURIComponent('背')}`, '背', async (p) => check(`${tag} 背的動作`, /14 天前練過/.test(await text(p)) && /引體向上/.test(await text(p))))
      await at0(`#sea/body/${encodeURIComponent('臀')}`, '臀', async (p) => check(`${tag} 臀寫超過 60 天`, /超過 60 天沒練/.test(await text(p))))
      await at0('#sea/people', '人')
    })(),
    (async () => {
      await at0('#sea/trips', '台灣', async (p) => check(`${tag} 沒按附近就不定位`, await p.evaluate(() => window.__geo) === 0))
      await at0('#sea/trips/want', '想去', async (p) => { const l = await p.evaluate(() => __chart.things().map((t) => t.text)); check(`${tag} 想去的有名字`, l.includes('港邊海產') && l.includes('溫泉旅宿') && !l.includes('巷口牛肉麵'), l.join('、')) }); await at0('#sea/trips/works', '作品')
      await at0(`#sea/trips/${encodeURIComponent('p-F1')}`, '地點', async (p) => check(`${tag} 地點有導航`, await p.locator('a', { hasText: '導航' }).count() === 1))
    })(),
    (async () => {
      await at0(`#trips/${seaTrip.id}`, '旅程', async (p) => check(`${tag} 舊旅程網址落在那趟`, /#sea\/trips\//.test(p.url()) && (await text(p)).includes(seaTrip.name), p.url()))
      await at0('#isle/aa', '業務島', async (p) => { const t = await text(p); check(`${tag} 碼頭不見、未歸位在主島`, !/碼頭/.test(t) && /還沒歸到步驟的範本（3）/.test(t) && /範本丁/.test(t)) })
      await at0('#isle/aa/in', '步驟島', async (p) => { const t = await text(p); check(`${tag} 步驟檔案分三種`, /這一步的範本（1）/.test(t) && /工具（1）/.test(t) && /做過的（1）/.test(t)) })
    })(),
  ])
}
const misc = async () => {
  const p = await open(''); await ready(p)
  // 心智：今天幾件、四項與是哪幾件；桌機全列、手機列四件
  for (const [tag, view, n] of [['桌機', DESK, 7], ['手機', MOB, 4]]) {
    const p = await open('#sea/dims/mind', { view }); await p.waitForSelector('.tn-figs', { timeout: 20000 }); await p.waitForTimeout(1200)
    const r = await p.evaluate(() => { const L = [...document.querySelectorAll('.tn-figs')].find((x) => x.offsetParent !== null || x.getClientRects().length), b = L.closest('.tn-body'), q = b.getBoundingClientRect(); return { figs: [...L.children].map((x) => x.textContent).join('|'), items: b.querySelectorAll('p .tn-d').length, text: b.textContent, in: q.left >= 0 && q.right <= innerWidth && q.top >= 0 && q.bottom <= innerHeight } })
    check(`${tag} 心智顯示今天幾件與四項`, r.figs === '今天7 件|新想法2|已實現想法1|心得1|完成任務3', r.figs)
    check(`${tag} 心智列出是哪幾件`, r.items === n && r.text.includes('新想法把舊窗簾改成桌布') && r.text.includes('另外還有') === (n < 7), JSON.stringify(r))
    check(`${tag} 心智說明沒有超出畫面、沒有錯誤`, r.in && p.errors.length === 0, JSON.stringify([r.in, p.errors]))
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/mind-${tag}.png` })
    await p.context().close()
  }
  // 玩樂：分數、體驗池、放假、期待加分四格都在
  for (const [tag, view] of [['桌機', DESK], ['手機', MOB]]) {
    const p = await open('#sea/dims/travel', { view }); await p.waitForSelector('.tn-figs', { timeout: 20000 }); await p.waitForTimeout(1200)
    const r = await p.evaluate(() => { const L = [...document.querySelectorAll('.tn-figs')].find((x) => x.getClientRects().length), q = L.getBoundingClientRect(); return { figs: [...L.children].map((x) => x.textContent).join('|'), in: q.left >= 0 && q.right <= innerWidth && q.bottom <= innerHeight } })
    check(`${tag} 玩樂列出放假與期待加分`, r.figs === '玩樂分74|體驗池7.4|放假1.2|期待加分+5' && r.in && p.errors.length === 0, JSON.stringify([r, p.errors]))
    await p.context().close()
  }
  for (const [from, to] of [['#food', '#sea/trips'], ['#food/nearby', '#sea/trips'], ['#trips', '#sea/trips'], ['#dim/calm', '#sea/dims/calm'], ['#dim/travel?map=&chip=want', '#sea/trips/want'], ['#present/food', '#sea/trips'], ['#isle/aa/pier', '#isle/aa']]) {
    await p.evaluate((h) => { location.hash = h }, from); await p.waitForTimeout(1500)
    check(`${from} → ${to}`, decodeURIComponent(new URL(p.url()).hash) === to && await p.locator('.sea-root').isVisible(), `${p.url()} ${await st(p)}`)
  }
  await p.context().close()
  const n = await open('#sea/trips', { geo: { latitude: 25.03, longitude: 121.55 } }); await ready(n); await n.locator('#taiwan-bars button', { hasText: '附近' }).click(); await n.waitForTimeout(2500)
  const near = await n.evaluate(() => __chart.things().map((t) => t.text)), first = /離你最近：(\S+) /.exec(await text(n))?.[1]
  check('附近：按了才定位，最近的店名亮在島上', await n.evaluate(() => window.__geo) === 1 && near.includes(first) && near.length >= 5, `${first}｜${near.join('、')}`)
  await n.locator('#taiwan-bars button', { hasText: '想去的' }).click(); check('篩選跟著網址走', n.url().endsWith('#sea/trips/want'), n.url()); await n.locator('#taiwan-bars button', { hasText: '附近' }).click(); await n.waitForTimeout(1500)
  await n.locator('#places button[data-place=people]').click(); await n.waitForTimeout(1500); await n.goBack(); await n.waitForTimeout(1500); check('上一頁不會再問定位', await n.evaluate(() => window.__geo) === 2)
  await n.keyboard.press('Control+k'); await n.keyboard.type('北國車站'); await n.waitForTimeout(600); check('海外地點搜得到', (await n.locator('.search-item').count()) > 0); await n.keyboard.press('Escape'); await n.locator('#taiwan-bars button', { hasText: '附近' }).click(); await n.waitForTimeout(2500)
  await clean(n, '桌機-附近'); await n.context().close()
  const f = await open('#sea/trips', { over: { '/api/hermes-places': 500, '/api/feed/works': 500, '/api/play/works': 500, '/api/play/wishes': 500, '/api/feed/companion': 500, '/api/hermes-trips': 500 } }); await ready(f)
  check('台灣相關全壞，海還在', (await st(f)) === 'place/today/' && f.errors.length === 0, `${await st(f)} ${f.errors.join('|')}`); await f.context().close()
  for (const h of ['#sea/trips', '#sea/body', '#sea/trips/nearby', '#sea/trips/trip-T1']) { const g = await open(h, { sea: false }); await g.waitForTimeout(2500); check(`沒有海圖：${h} 說清楚`, await g.getByTestId('sea-down').isVisible() && g.errors.length === 0, g.errors.join('|')); await g.context().close() }
  { const g = await open('#dim/calm', { nogl: true }); await g.waitForTimeout(2500); check('沒有立體繪圖：六維用文字讀', /最高 \d+/.test(await g.locator('#text-view').innerText()) && g.errors.length === 0, g.errors.join('|')); await g.context().close() }
  const x = await open('#isles'); await ready(x); await x.locator('#btn-toggle-text').click(); await x.locator('#text-view button', { hasText: '案件航程' }).click(); await x.waitForTimeout(300)
  check('文字版案件航程有內容', /甲業務虛構案/.test(await x.locator('#text-view').innerText()) && x.errors.length === 0, x.errors.join('|')); await x.context().close()
  const y = await open('#sea/trips', { nogl: true }); await y.waitForSelector('#text-view:visible'); await y.evaluate(() => { location.hash = '#sea/people' }); await y.waitForTimeout(500); check('文字版換網址會跟著換', /人・文字版/.test(await y.locator('#text-view').innerText())); await y.context().close()
  for (const [h, re] of [['#sea/trips', /北國車站|北國/], ['#sea/body', /超過 60 天沒練/], ['#sea/money', /水位 \d+%/], ['#sea/people', /國中同學小江/]]) {
    const g = await open(h, { nogl: true }); await g.waitForSelector('#text-view:visible', { timeout: 15000 }); await g.waitForTimeout(800); check(`文字版 ${h}`, re.test(await g.locator('#text-view').innerText())); await g.context().close()
  }
}
await Promise.all([run(DESK, '桌機').then(() => run(MOB, '手機')), misc()])
await browser.close(); server.close()
console.log(failed ? `${failed} 項沒過` : '全部通過'); process.exit(failed ? 1 : 0)
