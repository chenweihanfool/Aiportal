// 開銷（7.12.0）：今年的貨船、去年那艘、夢想清單、重算上限，用後端格式的虛構資料走一遍。手動執行，不在 CI：
//   PORT=5000 BASE_PATH=/ pnpm --filter @workspace/gis-portal run build
//   PLAYWRIGHT_MODULE_DIR=… [SHOTS=資料夾] node artifacts/gis-portal/e2e/sea-spend.e2e.mjs
import { open, ready, text, shot, hashOf, go, note, seen, keys, clean, check, run, finish } from './fixtures/sea-page.mjs'

const it = (id, d, t, price, o = {}) => ({ id, d, t, price, own: price, share: null, parts: null, keep: false, use: null, q: `${t}下訂了`, joy: [], ...o })
const FEED = {
  generatedAt: '2027-03-10T08:00:00+08:00', now: '2027-03-10', redo: ['2027-02-01 09:00'],
  items: [
    it('b20260510-1', '2026-05-10', '虛構冰箱', 40000, { joy: [{ d: '2026-06-01', q: '冰箱夠大真的方便' }] }), it('b20261220-1', '2026-12-20', '虛構機票', 30000, { use: '2027-02-05', joy: [{ d: '2027-02-05', q: '飛機上看到雪山' }] }),
    it('b20270108-1', '2027-01-08', '虛構洗衣機', 30000, { own: 18000, share: '家人分擔 12,000', parts: 12, joy: [{ d: '2027-01-20', q: '這台真的安靜' }, { d: '2027-02-02', q: '晚上洗也不吵' }] }),
    it('b20270115-1', '2027-01-15', '虛構修車', 22000, { keep: true }), it('b20270120-1', '2027-01-20', '虛構沙發', null), it('b20270122-1', '2027-01-22', '虛構小風扇', 6000),
  ],
  wish: [{ id: 'w20270210-1', t: '虛構相機', price: 45000, said: [{ d: '2027-02-10', q: '好想換相機' }, { d: '2027-03-01', q: '又想到相機' }] }, { id: 'w20270301-c1', t: '虛構健身椅', price: null, said: [{ d: '2027-03-01', q: '記進夢想清單' }] }],
}
const RULES = { years: [{ year: 2026, min: 10000, cap: 100000, at: '2026-12-31' }, { year: 2027, min: 10000, cap: 120000, at: '2027-02-01', redo: '2027-02-01', was: 100000 }] }
const WRITE = '\n（請把這句照原文寫進今天的日記）'
const SAID = [{ event: 'message.delta', delta: '記下了，' }, { event: 'run.completed', output: '記下了，會寫進今天的日記。' }].map((x) => `data: ${JSON.stringify(x)}\n\n`).join('')
const over = { '/api/feed/big-spend': { available: true, payload: FEED }, '/api/spend-rule': RULES,
  'POST /api/hermes-chat/messages': { runId: 'r1' }, '/api/hermes-chat/runs/r1/events': null }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const talk = (p) => p.route('**/api/hermes-chat/runs/*/events*', (r) => r.fulfill({ contentType: 'text/event-stream', body: SAID }))
const sent = (p) => p.posts.filter((x) => x.startsWith('/api/hermes-chat/messages ')).map((x) => JSON.parse(x.slice(x.indexOf(' ') + 1)).message)

const testShip = async () => {
  const p = await open('#sea/spend', { over }); await ready(p); await talk(p)
  const s = await text(p)
  check('開銷：水位用自己出的算，門檻以下的不上船', /今年載了 33%/.test(s) && /還能載 80,000 元/.test(s) && !(await seen(p, 'spend/b20270122-1')), s.slice(0, 300)); await shot(p, 'spend')
  check('導覽上有「開銷」', /開銷/.test(s))
  check('去年的貨櫃不上今年的船', !(await seen(p, 'spend/b20260510-1')) && (await seen(p, 'spend/2026')))
  await go(p, '#sea/spend/2027', 2200); let n = await note(p)
  check('船：換到什麼、分期、沒寫金額的、重算過、往年', /換到什麼/.test(n) && /剩 10 期/.test(n) && /最晚繳到 2028 年 1 月/.test(n) && /虛構沙發/.test(n) && /2027 年 2 月 1 日重算過，原本 100,000/.test(n) && /往年/.test(n), n); await shot(p, 'spend-ship')
  await p.locator('#thing-note button', { hasText: '重算上限' }).click()
  check('重算上限：先打開輸入框，還沒送', (await p.locator('#thing-note textarea').inputValue()) === `重算開銷上限${WRITE}` && sent(p).length === 0)
  await p.locator('#thing-note button', { hasText: /^送出$/ }).click(); await p.waitForTimeout(900)
  check('按送出才送，回話寫在旁邊', sent(p).join() === `重算開銷上限${WRITE}` && /記下了/.test(await note(p)), `${sent(p)} ${await note(p)}`)
  await go(p, '#sea/spend/b20270108-1', 2200); n = await note(p)
  check('一筆：自己出多少、原價與誰分擔、換到幾天、一天多少', /18,000 元/.test(n) && /原價 30,000/.test(n) && /換到 2 天/.test(n) && /一天 9,000 元/.test(n), n); await shot(p, 'spend-item')
  await go(p, '#sea/spend/b20270120-1', 1800); check('沒寫金額：說沒算進水位', /沒算進水位/.test(await note(p)), await note(p))
  await go(p, '#sea/spend/2026', 2600); n = await note(p)
  check('去年那艘：全年明細，沒有重算鈕', /載了 70,000 元，剩 30,000 元/.test(n) && /虛構冰箱/.test(n) && /虛構機票/.test(n) && !/重算上限/.test(n), n); await shot(p, 'spend-last')
  await clean(p, '開銷')
}
const testWish = async () => {
  const p = await open('#sea/spend/w20270210-1', { over }); await ready(p); await talk(p)
  let n = await note(p)
  check('夢想：想了幾天、買下去到幾成、先看買過的（含去年）', /想要 28 天了・提過 2 天/.test(n) && /從 33% 到 71%/.test(n) && /虛構(冰箱|機票|洗衣機)/.test(n), n); await shot(p, 'wish')
  await p.locator('#thing-note button', { hasText: '買了' }).click()
  check('買了：句子先寫好', (await p.locator('#thing-note textarea').inputValue()) === `夢想清單「虛構相機」買了，花了 元${WRITE}`)
  await p.locator('#thing-note button', { hasText: '不送了' }).click()
  await go(p, '#sea/spend/add', 1800); await p.locator('#thing-note button', { hasText: '寫一樣' }).click()
  check('記一樣：三行先寫好', /^夢想清單 加一樣：\n大概多少錢：\n為什麼想要：\n（請把這句/.test(await p.locator('#thing-note textarea').inputValue()))
  await go(p, '#sea/spend/wish', 1800); n = await note(p)
  check('夢想清單：兩樣都列、沒寫價格的說沒寫', /虛構相機/.test(n) && /虛構健身椅　還沒寫價格/.test(n), n)
  check('沒有自己送出去', sent(p).length === 0); await clean(p, '夢想清單')
}
const testPhoneText = async () => {
  const p = await open('#sea/spend', { over, view: PHONE }); await ready(p); await shot(p, 'spend-phone')
  await go(p, '#sea/spend/2026', 2200); check('手機也看得到去年', /虛構冰箱/.test(await note(p)), await note(p)); await shot(p, 'spend-phone-last'); await clean(p, '手機')
  const q = await open('#sea/spend', { over, nogl: true }); await q.waitForSelector('.tv-head', { timeout: 20000 }); await q.waitForTimeout(1200); const s = await text(q)
  check('文字版：買過的、夢想清單、往年、重算過都讀得到', /虛構洗衣機/.test(s) && /換到 2 天/.test(s) && /虛構相機/.test(s) && /重算過/.test(s) && /往年/.test(s) && !/虛構小風扇/.test(s), s.slice(0, 600)); await shot(q, 'spend-text')
  await go(q, '#sea/spend/2026'); check('文字版：去年', /虛構冰箱/.test(await text(q)))
  await go(q, '#sea/spend/b20270108-1'); check('文字版：單獨一筆', /這台真的安靜/.test(await text(q))); await clean(q, '文字版')
}
const testMissing = async () => {
  for (const [name, o] of [['還沒推過', { '/api/spend-rule': RULES }], ['線還沒算好', { '/api/feed/big-spend': over['/api/feed/big-spend'], '/api/spend-rule': { years: [] } }], ['後端壞了', { '/api/feed/big-spend': 500, '/api/spend-rule': 500 }]]) {
    const p = await open('#sea/spend', { over: o }); await ready(p)
    check(`${name}：不出現開銷，回今天`, (await keys(p, 'spend/')).length === 0 && !/開銷/.test(await text(p)) && /最新一天的紀錄/.test(await text(p)), (await text(p)).slice(0, 200)); await clean(p, name)
  }
}
// 小視窗、超載、很多筆：名牌看得到、每一疊都真的點得到
const feed = (items, wish = FEED.wish) => ({ ...over, '/api/feed/big-spend': { available: true, payload: { ...FEED, items: [...FEED.items.slice(0, 2), ...items], wish } } })
const size = (w, h) => (w < 700 ? { viewport: { width: w, height: h }, isMobile: true, hasTouch: true } : { viewport: { width: w, height: h } })
const testSizes = async () => {
  for (const [w, h] of [[1280, 720], [1366, 768], [1536, 864], [360, 640], [375, 667], [360, 740]]) {
    const p = await open('#sea/spend', { over, view: size(w, h) }); await ready(p); await p.waitForTimeout(700)
    const got = await seen(p, 'spend/2027'); check(`${w}x${h}：今年的名牌看得到`, got); await shot(p, `spend-${w}x${h}`); await p.context().close()
  }
}
const testCrowd = async () => {
  const names = ['虛構超大容量除濕清淨機', '虛構雙門變頻電冰箱', '虛構人體工學辦公椅', '虛構無線吸塵器套組', '虛構沖繩四天三夜行', '虛構智慧掃拖機器人', '虛構全片幅相機鏡頭', '虛構電動升降書桌組']
  const eight = names.map((t, i) => it(`b2027010${i}-1`, `2027-0${1 + Math.floor(i / 3)}-1${i}`, t, 10000 + i * 900)), wish = Array.from({ length: 8 }, (_, i) => ({ id: `w${i}`, t: `虛構願望${i}`, price: null, said: [{ d: '2027-02-01', q: '想要' }] }))
  const big = [it('b20270108-1', '2027-01-08', '虛構車', 90000), it('b20270115-1', '2027-01-15', '虛構裝潢', 66000)]
  for (const [name, items, w, h] of [['超載', big, 1920, 1080], ['超載', big, 1280, 720], ['八筆', eight, 1920, 1080], ['八筆', eight, 390, 844]]) {
    const p = await open('#sea/spend', { over: feed(items, wish), view: size(w, h) }); await ready(p); await p.waitForTimeout(700)
    const at = await p.evaluate(() => __chart.cargo()), hit = new Set(); check(`${name} ${w}：每一疊都在畫面裡`, at.length === items.length && at.every((q) => q.top > 0), JSON.stringify(at))
    for (const q of at) hit.add(await p.evaluate(([x, y]) => __chart.cargoAt(x, y), [q.x, (q.top + q.bottom) / 2]))
    check(`${name} ${w}：每一疊都點得到`, items.every((x) => hit.has(x.id)), [...hit].join())
    const q = at[0]; if (q) { await p.mouse.click(q.x, (q.top + q.bottom) / 2); await p.waitForTimeout(1200); check(`${name} ${w}：真的點下去會打開`, /#sea\/spend\/b2027/.test(p.url()), p.url()) }
    if (name === '八筆') { await go(p, '#sea/spend/wish', 1600); await p.locator('#thing-note a', { hasText: '虛構願望6' }).click(); await p.waitForTimeout(1200); check(`${name} ${w}：碼頭放不下的也打得開、有按鈕`, /虛構願望6/.test(await note(p)) && (await p.locator('#thing-note button', { hasText: '不想要了' }).count()) === 1, await note(p)) }
    await clean(p, `${name} ${w}`); await p.context().close()
  }
  const p = await open('#sea/spend', { over, view: size(1280, 720) }); await ready(p); await p.waitForTimeout(700); await p.mouse.click(700, 437); await p.waitForTimeout(1200)
  check('點船身：打開今年的說明', /還能載 80,000/.test(await note(p)), p.url())
}
await Promise.all([run('船', testShip), run('夢想清單', testWish), run('手機與文字', testPhoneText), run('缺資料', testMissing)])
await Promise.all([run('視窗大小', testSizes), run('很多筆', testCrowd)])
await finish()
