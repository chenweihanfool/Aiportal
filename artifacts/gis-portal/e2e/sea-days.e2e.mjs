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
  check('文字版：題名、評論、時刻都讀得到', ['陽台第一次收成番茄', '候熟', '番茄紅了'].every((x) => t.includes(x)), t.slice(0, 300))
  const l = await p.locator('a', { hasText: '虛構農書' }).evaluateAll((a) => a.map((x) => `${x.href} ${x.target}`))
  check('文字版：出處連到站外', l.length === 1 && l[0] === 'https://example.com/tomato _blank', l.join())
  check('文字版：沒有評分', !/今日評分/.test(t)); await clean(p, '日子（文字版）')
}

const week = async () => {
  const R = data['/api/hermes-timeline?level=week&limit=100'].items.find((x) => x.hasReport), id = R.periodKey.replace('第', 'W').replace('週', '')
  const p = await open(`#time/week/${id}`, {}); await ready(p); await p.waitForTimeout(1800); const n = +(/共 (\d+) 段/.exec(await note(p))?.[1] ?? 0)
  check('週報：點進去讀得到內容', /^\d{4}-第\d\d週$/.test(R.periodKey) && n >= 3 && (await chapters(p)).length > 4, `${R.periodKey} ${await note(p)}`); await shot(p, 'week'); await clean(p, '週報')
  const q = await open(`#time/week/${id}`, { nogl: true }); await q.waitForTimeout(2500); const t = await text(q); check('文字版：週報讀得到內容', !/這一期沒有報告|暫時讀不到/.test(t) && t.length > 200, t.slice(0, 200)); check('文字版：週報不露出後端編號', !/\d{4}-第\d+週/.test(t), /.{0,12}\d{4}-第\d+週.{0,12}/.exec(t)?.[0]); await clean(q, '週報（文字版）')
}

const PHONE = { viewport: { width: 412, height: 915 }, deviceScaleFactor: 1.5, hasTouch: true, isMobile: true }
await Promise.all([run('桌機', day('桌機')), run('手機', day('手機', PHONE)), run('文字版', textDay), run('週報', week)])
await finish()
