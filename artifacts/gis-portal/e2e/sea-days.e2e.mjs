// 「日子」一天一道浪與日記新結構（7.6.0）：虛構資料。手動執行，不在 CI，跑法同 sea-things.e2e.mjs
import { at, data, open, ready, text, shot, hashOf, note, clean, check, run, finish } from './fixtures/sea-page.mjs'

const D = at(1), PREV = at(2), key = (d) => `/api/hermes-timeline/day/${d}`
const body = `🌙 每日精煉洞察 ${D}
- 🏷️ 這一天：陽台第一次收成番茄
- 💬 留下的一句：「再等三天」——在澆花時
- 🖋️ 史家評：晚三天採的番茄
  - 評｜你等到全紅才摘，古人把這叫候熟。
  - 評｜若問種菜的人，會說你其實晚了一天。
  - 評｜我的判斷：值得記下的是你肯等。
  - 舊｜${PREV}｜今天先不摘
  - 舊｜2024-02-03｜想種一點能吃的
  - 據｜虛構農書｜https://example.com/tomato
- 🌊 時刻：
  - 早上｜家庭｜2｜澆花｜他先把陽台的花澆完。
  - 下午｜家庭｜5｜番茄紅了｜他摘下第一顆，切開分給大家。
  - 晚上｜閱讀｜1｜翻食譜｜他翻了兩頁食譜就睡了。
- ✨ 靈光一閃：把每一次收成的日期刻在花盆上。
- 🪨 還掛著：
  - 花架還沒鎖緊｜3 天
- 😄 當日段子：番茄說它不急。
`
const base = data[key(D)] ?? data[Object.keys(data).find((k) => k.startsWith('/api/hermes-timeline/day/'))]
const over = {
  [key(D)]: { ...base, periodKey: D, startDate: D, endDate: D, children: [], bodyMd: body },
  [key(PREV)]: { ...base, periodKey: PREV, startDate: PREV, endDate: PREV, children: [], bodyMd: `🌙 每日精煉洞察 ${PREV}\n- 📝 當日總結：舊格式的一天，他把流程重新走了一遍。\n- 📊 今日評分\n  - 推進：3/4｜虛構依據\n  - 能量：2/4｜虛構依據\n` },
}
const chapters = (p) => p.locator('#time-chapters').innerText()

const day = (label, view) => async () => {
  const p = await open(`#time/day/${D}`, { over, ...(view ? { view } : {}) }); await ready(p); await p.waitForTimeout(1800)
  const c = await chapters(p)
  check(`${label}：章節有史家評與時刻，沒有評分`, /史家評/.test(c) && !/評分|史官/.test(c), c); await shot(p, `day-${label}`)
  await p.locator('#time-chapters').getByText('史家評', { exact: true }).click(); await p.waitForTimeout(1900)
  check(`${label}：跳到史家評`, /verdict-0$/.test(hashOf(p)), hashOf(p))
  const l = await p.locator('#thing-note a[target=_blank]').evaluateAll((a) => a.map((x) => [x.href, x.rel].join(' ')))
  check(`${label}：出處連到站外、不帶來源`, l.length === 1 && l[0].startsWith('https://example.com/tomato') && /noopener/.test(l[0]), l.join()); await shot(p, `verdict-${label}`)
  const o = await p.locator('#thing-note button', { hasText: /^回到 \d{4}/ }).allInnerTexts()
  check(`${label}：舊日記只連到海上有的那天`, o.length === 1 && o[0].includes(`${+PREV.slice(5, 7)} 月 ${+PREV.slice(8)} 日`), o.join())
  await p.getByRole('button', { name: /前一天/ }).click(); await p.waitForTimeout(2600)
  check(`${label}：前一天`, hashOf(p).includes(PREV), hashOf(p)); const old = await chapters(p)
  check(`${label}：舊日報不顯示評分`, !/評分/.test(old) && !/推進|今日評分/.test(await text(p)), old)
  await p.getByRole('button', { name: /後一天/ }).click(); await p.waitForTimeout(2600)
  check(`${label}：後一天回來`, hashOf(p).includes(D), hashOf(p))
  await clean(p, `日子（${label}）`)
}

const textDay = async () => {
  const p = await open(`#time/day/${D}/verdict-0`, { over, nogl: true }); await p.waitForTimeout(2500)
  const t = await text(p)
  check('文字版：題名、評論、時刻都讀得到', ['陽台第一次收成番茄', '候熟', '番茄紅了', '2024 年 2 月 3 日，你寫過：「想種一點能吃的」'].every((x) => t.includes(x)), t.slice(0, 300))
  const l = await p.locator('a', { hasText: '虛構農書' }).evaluateAll((a) => a.map((x) => `${x.href} ${x.target}`))
  check('文字版：出處連到站外', l.length === 1 && l[0] === 'https://example.com/tomato _blank', l.join())
  check('文字版：舊日記只連到海上有的那天', await p.locator('a', { hasText: /^回到 \d{4}/ }).count() === 1)
  check('文字版：沒有評分', !/今日評分/.test(t)); await clean(p, '日子（文字版）')
}

const week = async () => {
  const R = data['/api/hermes-timeline?level=week&limit=100'].items.find((x) => x.hasReport), id = R.periodKey.replace('第', 'W').replace('週', '')
  const p = await open(`#time/week/${id}`, {}); await ready(p); await p.waitForTimeout(1800); const n = +(/共 (\d+) 段/.exec(await note(p))?.[1] ?? 0)
  check('週報：點進去讀得到內容', /^\d{4}-第\d\d週$/.test(R.periodKey) && n >= 3 && (await chapters(p)).length > 4, `${R.periodKey} ${await note(p)}`); await shot(p, 'week'); await clean(p, '週報')
  const q = await open(`#time/week/${id}`, { nogl: true }); await q.waitForTimeout(2500); const t = await text(q); check('文字版：週報讀得到內容', !/這一期沒有報告|暫時讀不到/.test(t) && t.length > 200, t.slice(0, 200)); check('文字版：週報不露出後端編號', !/\d{4}-第\d+週/.test(t), /.{0,12}\d{4}-第\d+週.{0,12}/.exec(t)?.[0]); await clean(q, '週報（文字版）')
}

// 走得到最早：460 天分五頁，最早 2011-12-15；早年沒有日報、只有記下的事
const EV = (d, n) => Array.from({ length: n }, (_, i) => ({ id: `EV-${d}-${i}`, title: `虛構往事第${i + 1}件${d.slice(0, 4)}`, createdAt: null })), D0 = data['/api/hermes-timeline?level=day&limit=100'].items.find((x) => x.hasReport)
const ALL = Array.from({ length: 460 }, (_, i) => { const d = i < 160 ? at(i) : i === 459 ? '2011-12-15' : new Date(Date.parse(at(160)) - (i - 160) * 17 * 864e5).toISOString().slice(0, 10), rep = i < 160 && i > 0, ev = rep ? [] : EV(d, 1 + i % 3); return { ...D0, periodKey: d, startDate: d, endDate: d, title: rep ? `第${i}天的虛構標題` : d, summary: '', hasReport: rep, reportScore: null, events: ev, eventCount: ev.length } })
const LONG = { '/api/search': { q: '虛構', total: 1, tookMs: 1, best: null, facets: { months: [] }, groups: [{ kind: 'event', count: 1, items: [{ kind: 'event', id: 'EV-2011-12-15-0', title: '虛構往事第1件2011', snippet: '當時寫下的幾句', date: '2011-12-15', score: 1 }] }] }, 'GET /api/hermes-timeline': (req) => { const q = new URL(req.url()).searchParams, lv = q.get('level'), c = +(q.get('cursor') ?? 0); return { json: lv === 'day' ? { level: lv, items: ALL.slice(c, c + 100), nextCursor: c + 100 < ALL.length ? String(c + 100) : null } : data[`/api/hermes-timeline?level=${lv}&limit=100`] } } }
for (const x of ALL.filter((q) => !q.hasReport)) LONG[`/api/hermes-timeline/day/${x.periodKey}`] = { ...x, children: [], bodyMd: '' }
const far = (label, view) => async () => {
  const p = await open('#time/day', { over: LONG, ...(view ? { view } : {}) }); await ready(p); await p.waitForFunction(() => /2011 年 12 月/.test(document.querySelector('.sea-root').innerText), null, { timeout: 9000 }).catch(() => {})
  check(`${label}：說得出走得到 2011 年 12 月`, /走得到 2011 年 12 月/.test(await text(p)) || !!view, (await text(p)).slice(0, 160))
  const count = p.evaluate(() => new Promise((ok) => { let n = 0; const t0 = performance.now(), f = () => { n++; performance.now() - t0 < 2500 ? requestAnimationFrame(f) : ok(n / 2.5) }; requestAnimationFrame(f) }))
  if (!view) { await p.mouse.move(800, 480); for (let i = 0; i < 40; i++) { await p.mouse.wheel(0, 160); await p.waitForTimeout(25) } } else for (let i = 0; i < 4; i++) await p.locator('#time-chapters button').nth(i * 3).tap()
  const fps = await count; console.log(`  ${label} 460 天一路滾：每秒 ${Math.round(fps)} 格`); await p.waitForTimeout(900); await shot(p, `far-roll-${label}`)
  await p.locator('#time-chapters button', { hasText: '2015' }).click(); await p.waitForTimeout(1500); check(`${label}：點年份就到那一年`, (await p.locator('#time-chapters button[aria-current]').innerText()) === '2015'); await shot(p, `far-2015-${label}`)
  await p.evaluate(() => { location.hash = '#time/day/2011-12-15' }); await p.waitForTimeout(2600); const n = await note(p)
  check(`${label}：早年的標題有寫年份`, /2011 年 12 月 15 日/.test(n), n); check(`${label}：最早那天打得開、讀得到記下的事`, hashOf(p).startsWith('#time/day/2011-12-15') && /虛構往事|記下的事|共 \d+ 段/.test(`${n}${await text(p)}`), `${hashOf(p)} ${n}`); await shot(p, `far-first-${label}`)
  await p.getByRole('button', { name: /後一天/ }).click(); await p.waitForTimeout(2300); check(`${label}：從最早那天走到後一天`, hashOf(p).includes(ALL[458].periodKey), hashOf(p)); await clean(p, `走到最早（${label}）`)
}
const farLink = async () => {
  const p = await open('#time/day/2011-12-15', { over: LONG }); await ready(p); await p.waitForTimeout(4200); check('直接開很早以前的網址：等清單到齊就打開', hashOf(p).startsWith('#time/day/2011-12-15') && !/沒有這一期/.test(await text(p)), hashOf(p))
  await p.locator('#thing-note').getByText('看當時寫的').click(); await p.waitForTimeout(2600); check('「看當時寫的」到那件事的內容', /^#sea\/find\/.+~event\/event-EV-2011-12-15-0/.test(decodeURIComponent(hashOf(p))) && /虛構往事第1件2011/.test(await text(p)), hashOf(p)); await shot(p, 'far-event'); await clean(p, '很早的網址')
  const q = await open('#time/day/2011-12-15', { over: LONG, nogl: true }); await q.waitForTimeout(3500); const t = await text(q); check('文字版：最早那天讀得到', /虛構往事第1件2011/.test(t) && /這天沒有日報，記下了/.test(t), t.slice(0, 200)); await clean(q, '最早那天（文字版）')
}

// 2019 起的舊日記：兩千天只有原文、沒有日報（7.15.0）。圖片一張拿得到、一張拿不到
const OLD = '2019-09-02', N_OLD = 2000, OWN = (d) => ({ ...D0, periodKey: d, startDate: d, endDate: d, title: d, summary: '', hasReport: false, reportScore: null, events: [], eventCount: 0, diaryTitle: `虛構舊日記${d}` })
const LINE = `虛構的一整句沒有換行${'，又走了一段路、買了一點東西'.repeat(7)}，這是最後幾個字`
const OLDS = [...ALL.filter((x) => x.hasReport), ...Array.from({ length: N_OLD }, (_, i) => OWN(new Date(Date.parse(OLD) + (N_OLD - 1 - i) * 864e5).toISOString().slice(0, 10)))], asked = []
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#ff30b0"/><stop offset="1" stop-color="#a01060"/></linearGradient></defs><rect width="800" height="600" fill="url(#g)"/><rect width="800" height="240" fill="#fff"/><path d="M50 500L400 100L750 500" stroke="#234" stroke-width="50" fill="none"/></svg>'
const png = (p) => p.evaluate(async (s) => { const i = new Image(); i.src = `data:image/svg+xml,${encodeURIComponent(s)}`; await i.decode(); const c = document.createElement('canvas'); c.width = 800; c.height = 600; c.getContext('2d').drawImage(i, 0, 0); return c.toDataURL('image/png').split(',')[1] }, SVG)
let PNG = null
const PAST = {
  'GET /api/hermes-timeline': (req) => { const q = new URL(req.url()).searchParams, lv = q.get('level'), c = +(q.get('cursor') ?? 0), n = +q.get('limit'); if (lv === 'day') asked.push(n); return { json: lv === 'day' ? { level: lv, items: OLDS.slice(c, c + n), nextCursor: c + n < OLDS.length ? String(c + n) : null } : data[`/api/hermes-timeline?level=${lv}&limit=100`] } },
  [key(OLD)]: { ...OWN(OLD), children: [], bodyMd: '', diary: { truncated: false, parts: [
    { t: LINE, say: ['早上把陽台掃了一遍', '・同一句', '・同一句'], pics: ['附件/logseq/好 圖.png', '附件/logseq/壞圖.png'], links: [{ t: '虛構食譜', href: 'http://example.com/old' }] },
    { t: '當天 AI 寫的', say: ['虛構的一段續寫'], pics: [], links: [], ai: true }] } },
  'GET /api/hermes-attachment': (req) => (/壞圖/.test(decodeURIComponent(req.url())) || !req.headers()['x-admin-password'] ? { status: 404, json: {} } : { status: 200, contentType: 'image/png', body: PNG }),
}
const pink = async (p, sky = false) => { const b = (await p.screenshot()).toString('base64'); return p.evaluate(async ([b, sky]) => { const i = new Image(); i.src = `data:image/png;base64,${b}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; if (sky) { let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k] > 225 && d[k + 1] > 225 && d[k + 2] > 225) n++; return Math.round(n * (innerWidth / c.width) ** 2) } let lo = 1e9, hi = 0; for (let k = 0; k < d.length; k += 4) if (d[k] > 120 && d[k] > d[k + 1] * 2.2 && d[k + 2] > d[k + 1] * 1.4) { const x = (k / 4) % c.width; lo = Math.min(lo, x); hi = Math.max(hi, x) } return hi > lo ? Math.round((hi - lo) * innerWidth / c.width) : 0 }, [b, sky]) }
const past = (label, view) => async () => {
  const p = await open('#time/day', { over: PAST, ...(view ? { view } : {}) }); PNG ??= Buffer.from(await png(p), 'base64'); await ready(p); await p.waitForFunction(() => /走得到 2019 年 9 月/.test(document.querySelector('.sea-root').innerText), null, { timeout: 9000 }).catch(() => {})
  if (!view) check(`${label}：兩千多天走得到 2019 年 9 月`, /走得到 2019 年 9 月/.test(await text(p)), (await text(p)).slice(0, 160))
  const fps = p.evaluate(() => new Promise((ok) => { let n = 0; const t0 = performance.now(), f = () => { n++; performance.now() - t0 < 2500 ? requestAnimationFrame(f) : ok(n / 2.5) }; requestAnimationFrame(f) }))
  if (!view) { await p.mouse.move(800, 480); for (let i = 0; i < 40; i++) { await p.mouse.wheel(0, 160); await p.waitForTimeout(25) } }
  console.log(`  ${label} 兩千多天：每秒 ${Math.round(await fps)} 格`); await shot(p, `old-list-${label}`)
  await p.evaluate((d) => { location.hash = `#time/day/${d}` }, OLD); await p.waitForTimeout(3600)
  const n = await note(p), c = await chapters(p); check(`${label}：舊日記打得開，標出當時寫的與 AI 寫的`, /2019 年 9 月 2 日/.test(n) && /當時寫的/.test(c) && /當天 AI 寫的/.test(c), `${n} ${c}`)
  check(`${label}：貼過的網址另開分頁`, await p.locator('#thing-note a[target=_blank][href="http://example.com/old"]').count() === 1); await shot(p, `old-day-${label}`)
  // 圖真的立在水上、看得清楚：虛構圖是桃紅色，海上沒有這個顏色
  await p.mouse.move(view ? 200 : 600, 500); for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, 60); await p.waitForTimeout(80) } await p.waitForTimeout(1800)
  let wide = 0; for (let i = 0; i < 6 && wide < 300; i++) { wide = Math.max(wide, await pink(p)); await p.waitForTimeout(120) } /* NVIDIA＋gl-egl 偶爾整格漏畫，多看幾次 */ check(`${label}：附的圖立在水上，夠大`, wide > (view ? 220 : 380), `寬 ${wide} 點`); let sky = 0; for (let i = 0; i < 6 && sky < 9000; i++) { sky = Math.max(sky, await pink(p, true)); await p.waitForTimeout(120) } check(`${label}：照片照原樣，白色的天空沒被當成紙去掉`, sky > 9000, `白 ${sky} 點`); await shot(p, `old-pic-${label}`); await clean(p, `舊日記（${label}）`)
}
const pastText = async () => {
  const p = await open(`#time/day/${OLD}`, { over: PAST, nogl: true }); PNG ??= Buffer.from(await png(p), 'base64'); await p.waitForTimeout(3500); const t = await text(p)
  check('文字版：舊日記原文全在，重複的也留著', [LINE, '這天沒有日報，下面是你當時寫的日記', '早上把陽台掃了一遍', '虛構的一段續寫', '（這張圖讀不到）'].every((x) => t.includes(x)) && t.split('・同一句').length === 3, t.slice(0, 400))
  check('文字版：附的圖畫得出來', await p.locator('canvas.tv-pic').evaluateAll((c) => c.length === 1 && c[0].width === 800)); await clean(p, '舊日記（文字版）')
}

// 歷年今天（7.16.0）：四個虛構年份的同一天，最新那年的日報引到最早那年
const YD = ['2026-03-05', '2025-03-05', '2024-03-05', '2021-03-05'], rowsOf = { '2025-03-05': ['早上虛構練跑 0640 出門'], '2024-03-05': ['1044 #虛構節目'], '2021-03-05': ['早上虛構練跑 0730準時到', '中午在虛構小館吃麵', ...Array.from({ length: 9 }, (_, i) => `虛構流水第${i + 1}行`)] }
const YEARS_LIST = [...ALL.filter((x) => x.hasReport && !x.periodKey.endsWith('-03-05')), ...YD.map((d) => (rowsOf[d] ? OWN(d) : { ...D0, periodKey: d, startDate: d, endDate: d, title: '虛構的清晨練跑' }))].sort((a, b) => b.periodKey.localeCompare(a.periodKey))
const SAME = {
  'GET /api/hermes-timeline': (req) => { const lv = new URL(req.url()).searchParams.get('level'); return { json: lv === 'day' ? { level: lv, items: YEARS_LIST, nextCursor: null } : data[`/api/hermes-timeline?level=${lv}&limit=100`] } },
  [key(YD[0])]: { ...base, periodKey: YD[0], startDate: YD[0], endDate: YD[0], children: [], bodyMd: `🌙 每日精煉洞察 ${YD[0]}\n- 🏷️ 這一天：虛構的清晨練跑\n- 🖋️ 史家評：又跑了一次\n  - 評｜虛構的評論。\n  - 舊｜2021-03-05｜早上虛構練跑\n- 🌊 時刻：\n  - 清晨｜生活｜5｜虛構起床練跑｜清晨五點起床去跑。跑完回家。\n  - 早上｜家庭｜3｜虛構散步｜陪家人走了一圈。\n` },
  ...Object.fromEntries(Object.entries(rowsOf).map(([d, [t, ...say]]) => [key(d), { ...OWN(d), children: [], bodyMd: '', diary: { truncated: false, parts: [{ t, say, pics: [], links: [] }, { t: '當天 AI 寫的', say: ['虛構續寫不該出現'], pics: [], links: [], ai: true }] } }])),
}
/** 水面上現在有哪些字、各在哪裡 */
const onWater = (p) => p.evaluate(() => __chart.flowLines().map((l) => ({ t: l.t, x: Math.round(l.x), y: Math.round(l.y), r: Math.round(l.r), id: l.id })))
const years = (label, view) => async () => {
  const p = await open('#time/day/~years/03-05', { over: SAME, ...(view ? { view } : {}) }); await ready(p); await p.waitForTimeout(2200)
  const W = await onWater(p), head = W.filter((l) => /^20\d\d$/.test(l.t)), all = W.map((l) => l.t).join('\n'), lit = () => p.locator('#time-chapters button[aria-current]').allInnerTexts(); await shot(p, `years-${label}`)
  check(`${label}：底下列出四年`, (await p.locator('#time-chapters button').allInnerTexts()).join() === '2021,2024,2025,2026', (await p.locator('#time-chapters').innerText()))
  check(`${label}：說得出是哪一天、寫過幾年`, /3 月 5 日/.test(await note(p)) && /寫過 4 年/.test(await note(p)), await note(p))
  if (!view) {
    check(`${label}：三年並排，舊的在左；日報引到的 2021 年有放`, head.map((l) => l.t).join() === '2021,2025,2026' && new Set(head.map((l) => l.y)).size === 1 && head[0].x < head[1].x && head[1].x < head[2].x, JSON.stringify(head))
    check(`${label}：時間標在上面，日報用寫出來的那幾個字`, ['07:30', '06:40', '清晨五點', '早上'].every((t) => W.some((l) => l.t === t)), all)
    const col = (id) => W.filter((l) => l.id === id); check(`${label}：每一年的字不壓到隔壁`, Math.max(...col('2021-03-05').map((l) => l.r)) < head[1].x - 20 && Math.max(...col('2025-03-05').map((l) => l.r)) < head[2].x - 20 && Math.max(...W.map((l) => l.r)) < 1440 - 470, JSON.stringify(head))
    await p.locator('#time-chapters button', { hasText: '2024' }).click(); await p.waitForTimeout(1500); const S = await onWater(p), T = S.map((l) => l.t).join('\n'); check(`${label}：點年份換上來，還是三年`, S.filter((l) => /^20\d\d$/.test(l.t)).length === 3 && /2024/.test(T), T); check(`${label}：節目集數不當時間`, !S.some((l) => l.t === '10:44') && /1044/.test(T), T); await shot(p, `years-swap-${label}`)
  } else check(`${label}：上下排，新的在上面`, head[0]?.t === '2026' && new Set(W.map((l) => l.id)).size >= 2 && (await lit()).join() === '2026', JSON.stringify(head))
  if (!view) for (const [w, n] of [[1100, 2], [800, 0], [1440, 3]]) { // 視窗拉窄拉寬：放得下幾年就並排幾年
    await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(1300); const Q = await onWater(p), h = Q.filter((l) => /^20\d\d$/.test(l.t)); check(`${label}：視窗 ${w} 寬`, n ? h.length === n && new Set(h.map((l) => l.y)).size === 1 : new Set(Q.map((l) => l.x)).size <= 2 && Q.some((l) => l.t.length > 4), JSON.stringify(h))
  }
  check(`${label}：AI 續寫與評論不放`, !/續寫|虛構的評論/.test(all), all)
  await p.getByRole('button', { name: /後一天/ }).click(); await p.waitForTimeout(1500); check(`${label}：後一天`, hashOf(p) === '#time/day/~years/03-06' && /3 月 6 日/.test(await note(p)), hashOf(p))
  await p.getByRole('button', { name: /前一天/ }).click(); await p.waitForTimeout(1800); const at2 = (await onWater(p)).find((l) => /^20\d\d$/.test(l.t)); await p.mouse.click(at2.x + 20, at2.y + 20); await p.waitForTimeout(2600)
  check(`${label}：點年份就到那一天`, hashOf(p).startsWith(`#time/day/${at2.id}`), `${hashOf(p)} ${JSON.stringify(at2)}`)
  await p.locator('#thing-note button', { hasText: '歷年的 3 月 5 日' }).click(); await p.waitForTimeout(2000); check(`${label}：從那一天回得來`, hashOf(p) === '#time/day/~years/03-05', hashOf(p))
  await p.evaluate(() => { location.hash = '#time/day' }); await p.waitForTimeout(1800); await p.locator('#time-levels button', { hasText: '歷年今天' }).click(); await p.waitForTimeout(1600); check(`${label}：底下的「歷年今天」到今天`, hashOf(p) === `#time/day/~years/${new Date(Date.now() + 288e5).toISOString().slice(5, 10)}`, hashOf(p)); await shot(p, `years-today-${label}`)
  await p.getByRole('button', { name: '回到日子' }).click(); await p.waitForTimeout(1800); check(`${label}：回得到日子`, hashOf(p) === '#time/day', hashOf(p)); await clean(p, `歷年今天（${label}）`)
}
const yearsText = async () => {
  const p = await open('#time/day/~years/03-05', { over: SAME, nogl: true }); await p.waitForTimeout(3500); const t = await text(p)
  check('文字版：四年都讀得到，寫到的時間在前面', ['2021', '2024', '2025', '2026'].every((y) => t.includes(y)) && /07:30\s+早上虛構練跑/.test(t) && /還有 3 行/.test(t) && !/續寫|虛構的評論/.test(t), t.slice(0, 600)); await clean(p, '歷年今天（文字版）')
  const q = await open('#time/day/~years/99-99', { over: SAME }); await ready(q); check('壞掉的月日回到日子', hashOf(q) === '#time/day', hashOf(q)); await clean(q, '壞掉的月日')
  const w = await open('#time/week/~years/03-05', { over: SAME }); await ready(w); check('掛在週底下的歷年：換成正確的網址', hashOf(w) === '#time/day/~years/03-05' && /3 月 5 日/.test(await note(w)), hashOf(w))
  await w.locator('#time-levels button', { hasText: '一日' }).click(); await w.waitForTimeout(1500); check('點「一日」回到日子', hashOf(w) === '#time/day' && !/歷年今天/.test(await note(w).catch(() => '')), hashOf(w)); await clean(w, '週底下的歷年')
  const z = await open('#time/day/~years/03-05', { over: { ...SAME, [`GET ${key(YD[0])}`]: async () => { await new Promise((r) => setTimeout(r, 2500)); return { json: SAME[key(YD[0])] } } } })
  { await ready(z); await z.locator('#time-chapters button', { hasText: '2025' }).click(); await z.locator('#time-chapters button', { hasText: '2021' }).click(); await z.waitForTimeout(3500); check('最新那年還沒讀到就換年份：還是並排三年', (await onWater(z)).filter((l) => /^20\d\d$/.test(l.t)).map((l) => l.t).join() === '2021,2025,2026', JSON.stringify((await onWater(z)).slice(0, 6))); await clean(z, '讀取中換年份') }
  const m = await open('#time/day/~years/03-05', { over: SAME, view: PHONE }); await ready(m); await m.locator('#time-chapters button', { hasText: '2024' }).click(); await m.waitForTimeout(1500); const y4 = (await onWater(m)).find((l) => l.t === '2024'); await m.mouse.click(y4.x + 20, y4.y + 20); await m.waitForTimeout(2200); const there = hashOf(m); await m.goBack(); await m.waitForTimeout(2200)
  check('手機：從那一天按上一頁，停在原本那年', there.startsWith('#time/day/2024-03-05') && (await m.locator('#time-chapters button[aria-current]').innerText()) === '2024', there); await clean(m, '手機返回')
  const e = await open('#time/day/~years/03-05', { over: { ...SAME, [key('2025-03-05')]: 500 } }); await ready(e); await e.waitForTimeout(1800); check('有一年讀不到：照實說，其他年照看', (await onWater(e)).some((l) => /暫時讀不到/.test(l.t)) && /再試一次/.test(await note(e)), await note(e)); await clean(e, '有一年讀不到')
}

const PHONE = { viewport: { width: 412, height: 915 }, deviceScaleFactor: 1.5, hasTouch: true, isMobile: true }
await Promise.all([run('桌機', day('桌機')), run('手機', day('手機', PHONE)), run('文字版', textDay), run('週報', week)]);
await Promise.all([run('桌機走到最早', far('桌機')), run('手機走到最早', far('手機', PHONE)), run('很早的網址', farLink)])
await Promise.all([run('桌機舊日記', past('桌機')), run('手機舊日記', past('手機', PHONE)), run('舊日記文字版', pastText)])
await Promise.all([run('桌機歷年今天', years('桌機')), run('手機歷年今天', years('手機', PHONE)), run('歷年今天文字版', yearsText)])
check('其餘的天數一次拿一千', asked.includes(1000), [...new Set(asked)].join())
await finish()
