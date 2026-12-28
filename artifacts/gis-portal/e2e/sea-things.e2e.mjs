// 一片海第四批（7.5.0）：東西與地方（案件、做法的內容、人的往來、報告、年輪、目標），用後端格式的虛構資料走一遍。手動執行，不在 CI：
//   PORT=5000 BASE_PATH=/ pnpm --filter @workspace/gis-portal run build
//   PLAYWRIGHT_MODULE_DIR=… [SHOTS=資料夾] node artifacts/gis-portal/e2e/sea-things.e2e.mjs
import { createRequire } from 'node:module'
const { chromium } = createRequire((process.env.PLAYWRIGHT_MODULE_DIR || '/opt/node22/lib/node_modules').replace(/\/?$/, '/'))('playwright')
const { responses, at, TODAY, server, BASE } = await import('./fixtures/scenes-mock.mjs')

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

async function open(hash, { view = DESK, nogl = false, sea = true, late = 0, fail = 0, over = {} } = {}) {
  await take()
  const ctx = await browser.newContext(view)
  ctx.on('close', give)
  const page = await ctx.newPage()
  page.errors = []
  page.posts = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  await page.addInitScript((g) => {
    localStorage.setItem('portal_unlocked', 'pw')
    if (g) {
      const c = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : c.call(this, k, ...a) }
    }
  }, nogl)
  await page.route('**/api/**', async (r) => {
    const req = r.request()
    const u = new URL(req.url())
    if (req.method() === 'POST') page.posts.push(`${u.pathname} ${req.postData()}`)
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

const testCases = async () => {
  const p = await open('#dossier'); await ready(p)
  check('舊的卷宗網址進到案件', hashOf(p) === '#sea/cases', hashOf(p)); await shot(p, 'cases')
  await p.locator('#wake-bars button, #mind-bars button', { hasText: '停很久了' }).first().click(); await p.waitForTimeout(900)
  check('篩「停很久了」：船名只剩那幾艘', await seen(p, `cases/${COLD}`) && !(await seen(p, `cases/${CASE}`)))
  await go(p, `#sea/cases/${enc(CASE)}`)
  const s = await note(p)
  check('點開案件：走到哪、跟誰、全部幾件', s.includes(CASE) && /走到哪/.test(s) && /跟誰/.test(s) && /全部 \d+ 件/.test(s), s.slice(0, 200)); await shot(p, 'case')
  check('在動的案件不問結案了沒', !/還在跑/.test(s))
  await tab(p, '全部'); await p.waitForTimeout(200)
  check('全部：列得出每一件', /定版會議/.test(await note(p)) && /簽約/.test(await note(p)))
  await p.locator('#thing-note a, #thing-note button', { hasText: '看完整卷宗' }).click(); await p.waitForTimeout(1200)
  check('完整卷宗開得了', hashOf(p) === `#dossier/case/${CASE}?full` && !(await p.locator('.sea-root:visible').count()), hashOf(p))
  await p.goBack(); await p.waitForTimeout(1800)
  check('上一頁回到海上同一件', hashOf(p) === `#sea/cases/${CASE}` && (await note(p)).includes(CASE), hashOf(p))
  await go(p, `#sea/cases/${enc(`${CASE}/E0`)}`)
  check('點航跡上的一件事', /定版會議/.test(await note(p)), (await note(p)).slice(0, 120))
  await go(p, `#sea/cases/${enc(COLD)}`)
  await p.locator('#thing-note button', { hasText: '還在跑' }).click(); await p.waitForTimeout(500)
  check('停很久的案件可以說還在跑，有送出去', p.posts.some((x) => /case-status/.test(x) && x.includes(COLD) && x.includes('active')) && /已記下還在跑/.test(await note(p)), p.posts.join('|'))
  await clean(p, '案件')
}

const testKnowPeople = async () => {
  const p = await open(`#knowledge/${T0.id}`); await ready(p)
  check('舊的知識頁網址進到那顆星', hashOf(p) === `#sea/stars/${T0.id}`, hashOf(p))
  check('做法打開看得到分頁', (await p.locator('#thing-note .tn-tabs button').count()) >= 2, await note(p)); await shot(p, 'star')
  const part = (await keys(p, `stars/${T0.id}/step-0`))[0]
  check('做法裡有帳本的句子放上天', !!part)
  if (part) {
    await go(p, `#sea/${part.split('/')[0]}/${enc(part.slice(part.indexOf('/') + 1))}`)
    await p.locator('#thing-note button', { hasText: '這句不對' }).click(); await p.waitForTimeout(500)
    check('這句不對：送出並記著', p.posts.some((x) => /knowledge|correction/.test(x) && x.includes('wrong')) && /已記下這句不對/.test(await note(p)), p.posts.join('|') + (await note(p)))
  }
  await go(p, `#sea/stars/${T0.id}`); await tab(p, '步驟').catch(() => tab(p, '怎麼做')); await p.waitForTimeout(200)
  check('剛說不對的那句，在清單裡也劃掉', (await p.locator('#thing-note .is-wrong').count()) === 1)
  await go(p, `#knowledge/${T0.id}?full`)
  check('?full 開原本的知識頁', !(await p.locator('.sea-root:visible').count()) && hashOf(p).endsWith('?full'))
  await go(p, `#dossier/person/${enc('阿明')}`, 2500)
  const s = await note(p)
  check('人的往來：最近幾次、常常還有誰', hashOf(p) === '#sea/people/阿明' && /最近/.test(s) && /常常還有誰/.test(s), `${hashOf(p)} ${s.slice(0, 200)}`); await shot(p, 'person')
  await go(p, `#sea/people/${enc('小傑')}`, 2500)
  check('海上沒有燈的人改開完整頁', hashOf(p) === '#dossier/person/小傑?full', hashOf(p))
  await clean(p, '做法與人')
}

const testReportsYearSun = async () => {
  const p = await open('#past/reports'); await ready(p)
  check('報告在海上', hashOf(p) === '#sea/reports' && (await keys(p, 'reports/')).length >= 5, hashOf(p)); await shot(p, 'reports')
  await go(p, `#sea/reports/${enc(REP.path)}`)
  const href = await p.locator('#thing-note a[target=_blank]').first().getAttribute('href')
  check('報告點開連到檔案', href === `/api/reports/file/${REP.path}`, href)
  await go(p, '#year')
  check('年輪', hashOf(p) === '#sea/year' && (await p.locator('[data-level=ring]').count()) === 1, hashOf(p)); await shot(p, 'year')
  await go(p, `#sea/year/${TODAY.slice(0, 7)}`)
  check('點一個月有說明', (await note(p)).length > 10, await note(p))
  await go(p, '#future', 2200)
  const s = await note(p)
  check('目標以日蝕呈現，講得出幾件往這裡走', hashOf(p) === '#sea/sun' && /把時間自主權拉回自己手上/.test(s) && /最近 6 件事裡，3 件往這裡走/.test(s), s.slice(0, 200)); await shot(p, 'sun')
  const way = (await keys(p, 'sun/G-01/')).find((k) => !k.endsWith('/core'))
  await go(p, `#sea/sun/${enc(way.slice(4))}`)
  await p.locator('#thing-note button', { hasText: '不是這樣' }).click(); await p.waitForTimeout(500)
  check('依據說「不是這樣」有送出', p.posts.some((x) => /goals\/verdicts/.test(x) && x.includes('"no"')), p.posts.join('|'))
  await go(p, '#sea/sun/G-01')
  await p.locator('#thing-note button', { hasText: '調整這個目標' }).click(); await p.waitForTimeout(1200)
  check('調整目標開原本的頁', hashOf(p) === '#goal/G-01?full' && !(await p.locator('.sea-root:visible').count()), hashOf(p))
  await clean(p, '報告、年輪、目標')
}

const testLate = async () => {
  const p = await open(`#sea/cases/${enc(CASE)}`, { late: 2500 }); await ready(p)
  await p.waitForFunction((n) => document.querySelector('#thing-note')?.innerText.includes(n), CASE, { timeout: 9000 }).catch(() => {})
  check('資料晚到：接回原本要看的那一件', hashOf(p) === `#sea/cases/${CASE}` && (await note(p)).includes(CASE), hashOf(p))
  await clean(p, '資料晚到')
  const q = await open(`#sea/cases/${enc(CASE)}`, { late: 2500 }); await ready(q)
  await q.locator('#places button[data-place=ideas]').click(); await q.waitForTimeout(3500)
  check('等的時候自己走開了：不拉回來', hashOf(q) === '#sea/ideas', hashOf(q)); await clean(q, '走開')
  const f = await open(`#sea/cases/${enc(COLD)}`, { fail: 500 }); await ready(f)
  await f.locator('#thing-note button', { hasText: '結案了' }).click(); await f.waitForTimeout(600)
  check('送不出去要說，不能假裝成功', !/已記成結案/.test(await note(f)) && (await f.locator('#thing-note button', { hasText: '結案了' }).count()) > 0, await note(f)); await clean(f, '送出失敗')
}

const testGoals = async () => {
  const p = await open('#future', { over: { '/api/goals': { goals: [] } } }); await ready(p); await p.waitForTimeout(1200)
  check('沒有目標：說得出來，也有地方寫', /現在沒有進行中的目標/.test(await note(p)), await note(p)); await shot(p, 'sun-none')
  await p.locator('#thing-note button', { hasText: '寫下一個目標' }).click(); await p.waitForTimeout(1200)
  check('寫下一個目標開原本的頁', hashOf(p) === '#future?full' && !(await p.locator('.sea-root:visible').count()), hashOf(p)); await clean(p, '沒有目標')
  const q = await open('#future', { over: { '/api/goals': 500 } }); await ready(q); await q.waitForTimeout(1200)
  check('目標讀不到：不叫人寫第一個', !/寫下一個目標/.test(await note(q)) && /暫時讀不到/.test(await note(q)), await note(q)); await clean(q, '目標讀不到')
  const e = await open(`#sea/cases/${enc(`${CASE}/E0`)}`, { over: { '/api/hermes-doc/event/E0': 500 } }); await ready(e); await e.waitForTimeout(1200)
  check('原文讀不到：當下就說', /原文暫時讀不到/.test(await note(e)), await note(e)); await clean(e, '原文讀不到')
}

const testPhoneText = async () => {
  const p = await open('#sea/year', { view: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 1.5 } }); await ready(p); await shot(p, 'm-year')
  check('手機：年輪十二個月不被裁掉', await p.evaluate(() => { const L = __chart.things().filter((t) => /^year\/\d{4}-\d\d$/.test(t.key)); return L.length >= 3 && L.every((t) => t.box.left >= 0 && t.box.right <= innerWidth) }))
  for (const h of ['#sea/cases', '#sea/reports', '#sea/sun', `#sea/cases/${enc(CASE)}`]) { await go(p, h, 1300); check(`手機 ${decodeURIComponent(h)}：不會左右捲`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)) }
  await clean(p, '手機')
  const q = await open('#sea/cases'); await ready(q)
  await q.locator('button', { hasText: '用文字看' }).click(); await q.waitForTimeout(500)
  for (const [h, re] of [['#sea/cases', /圖資系統更新/], ['#sea/reports', new RegExp(REP.title.slice(0, 5))], ['#sea/year', /平均/], ['#sea/sun', /虛構的一件事 1/], ['#sea/stars', /控制點怎麼挑/]]) { await go(q, h, 700); check(`文字版 ${h}`, re.test(await text(q)), (await text(q)).slice(0, 160)) }
  await clean(q, '文字版')
}

const testFallback = async () => {
  await Promise.all([['#sea/cases', '#dossier'], ['#dossier/case/甲', '#dossier/case/甲'], ['#knowledge', '#knowledge'], ['#past/reports', '#past/reports'], ['#year', '#year'], ['#goal/G-01', '#goal/G-01']].map(async ([from, to], i) => {
    const p = await open(from, i % 2 ? { nogl: true } : { sea: false }); await p.waitForTimeout(1800)
    check(`海開不了：${from} → ${to}`, hashOf(p).replace('?full', '') === to && !(await p.locator('.sea-root:visible').count()) && !p.errors.length, `${hashOf(p)} ${p.errors.join('|')}`); await p.context().close()
  }))
}

const run = (n, f) => f().catch((e) => check(`${n} 跑完`, false, e.message.slice(0, 300)))
await Promise.all([run('案件', testCases), run('做法與人', testKnowPeople), run('報告年輪目標', testReportsYearSun), run('晚到', testLate), run('手機文字', testPhoneText), run('目標空的', testGoals), run('退路', testFallback)])
await browser.close()
server.close()
console.log(failed ? `${failed} 項沒過` : '全部通過')
process.exit(failed ? 1 : 0)
