// 日報場景（dimscene/day.ts）純函式測試：全虛構資料，覆蓋 3D 立體形體、評分五項環境化、平時靜音標籤、水面倒影與 12 週斷鏈、詞語平衡斷行與舊格式相容。
import { describe, expect, it } from 'vitest'
import type { TimelineDetail } from '../timelineApi'
import { countChars, splitAsk } from './brief'
import { balanceTitle, DAY_FORM, dayFormFor, dayIconFor, dayStory, DEEP_NIGHT, matchSummarySentences, parseDay } from './day'
import type { Ctx, Story } from './types'

const C = (o: Partial<Ctx> = {}): Ctx => ({ day: 6, narrow: false, chip: null, sel: null, at: 0, pull: null, ...o })

const makeDetail = (date: string, bodyMd: string, o: Partial<TimelineDetail> = {}): TimelineDetail => ({
  level: 'day', periodKey: date, startDate: date, endDate: date, title: date, summary: '',
  hasReport: true, rangeInferred: false, periodNote: null, generation: 2,
  eventCount: 0, events: [], reportScore: null, children: [], bodyMd, ...o,
})

const FULL_DAY = `🌙 每日精煉洞察 2026-12-20

📝 當日總結：清晨先開車去保修場換煞車皮，上午到南郊做圖根外業補測 18 個點，下午開定版會議把圖層欄位敲定，晚上順手把檢核腳本部署上線。
  - 清晨｜生活｜保修場換煞車皮與輪胎對調
  - 上午｜外業｜南郊圖根外業補測 18 點
  - 下午｜會議｜圖層欄位定版會議
  - 晚上｜系統｜檢核腳本部署上線

⚡ 狀態與決策：今天敢在會議上直接拍板。
  - 一次到位↔分批驗證｜4｜先上線小批次再逐步擴充

🔦 盲點與懸浮：舊點位照片還沒整理完。
  - 3 天｜外業手簿匯出格式待補
  - 16 天｜舊主機備份排程未驗證

🎯 高槓桿行動：先把明天會卡住的兩件清掉。
  - 2026-12-24｜補齊備份還原測試
  - 2026-12-21｜寄出定版欄位規格書

🕰️ 歷史共鳴：去年的今天也在趕外業，但今年先把流程定住了。
  - [[2025-12-20]]（365 天前）去年去餐廳吃牛排慶祝收工 → 今天提早出門做圖根外業
  - [[2026-11-10]]（40 天前）上次開欄位會議沒結論 → 今天直接定版上線
  - 〔圖根補測〕■□■■□□■□■■□■（近 12 週出現 7 週）每隔一週推進一次

💭 靈魂一問：如果明天完全不用補救舊洞，你最想把時間花在哪？

😄 當日段子：保修場師傅說你的煞車皮比你的排程表還準時見底。

📊 今日評分：80
- 推進 4：外業補測與腳本上線都完成
- 決策 4：會議上果斷拍板欄位
- 卡點 4：流程順暢沒有卡關
- 覺察 2：晚間略忙少停下來反思
- 能量 2：普通水準`

const LOW_DAY = `🌙 每日精煉洞察 2026-12-23

📝 當日總結：上午整理報差拖太久，下午修錯欄位重跑兩次，晚上只把陽台澆了花。
  - 上午｜公務｜核對報差與補件清單
  - 下午｜系統｜修正欄位重跑匯入腳本

⚡ 狀態與決策：一直被臨時插單拉著走。
  - 守住主線↔救火回應｜2｜上午一接電話就偏離原計畫

🔦 盲點與懸浮：
  - 沒寫天數的卡點事項

🎯 高槓桿行動：
  - 2026-12-25｜重寫欄位驗證腳本

📊 今日評分：60
- 推進 4：兩件插單都有收尾
- 決策 2：被插單分散注意力
- 卡點 2：欄位格式反覆出錯卡整下午
- 覺察 2：察覺自己在救火
- 能量 2：普通水準`

const sound = (s: Story) => {
  for (const day of [0, 3, 6, DEEP_NIGHT]) for (const narrow of [false, true]) for (const sel of [null, ...s.things.map((_, i) => i)]) {
    const c = C({ day, narrow, sel })
    const sky = s.sky?.(c)
    for (const st of sky?.stars ?? []) for (const v of [st.x, st.y, st.z, st.size, st.lit]) expect(Number.isFinite(v)).toBe(true)
    for (const [a, b] of sky?.lines ?? []) { expect(sky!.stars[a]).toBeDefined(); expect(sky!.stars[b]).toBeDefined() }
    s.things.forEach((t, i) => {
      const p = s.put(i, c)
      if (!p) return
      for (const v of [p.x, p.y, p.z, p.s, p.lit, p.n, p.first]) expect(Number.isFinite(v)).toBe(true)
      expect(p.form).toBeGreaterThanOrEqual(1) // 日報場景一律用 3D 立體形體，不留圖示木桶
      expect(p.first + p.n).toBeLessThanOrEqual(t.cells.length)
      for (let k = 0; k < p.n; k++) {
        const cv = s.card(i, k, day)
        expect(cv.title).toBeTruthy()
        expect(countChars(cv.title)).toBeLessThanOrEqual(14)
        expect(countChars(cv.now ?? '')).toBeLessThanOrEqual(36)
        expect(countChars(cv.title) + countChars(cv.state) + countChars(cv.now ?? '')).toBeLessThanOrEqual(60)
        expect(cv.rows).toEqual([])
        expect(cv.say).toBeUndefined()
        expect(cv.nowSub).toBeUndefined()
        expect(JSON.stringify(cv)).not.toMatch(/undefined|NaN|…/)
      }
    })
    const say = s.say(c)
    expect(countChars(say.p)).toBeLessThanOrEqual(36)
    expect(JSON.stringify(say)).not.toMatch(/undefined|NaN|…/)
  }
}

describe('日報解析與立體場景映射', () => {
  it('至少 12 種立體形體加上通用浮標，涵蓋生活、外業、會議、改版、飲食、醫療等內容', () => {
    const samples: Array<[string, string]> = [
      ['陪家人去保修場定保', 'car'],
      ['南郊圖根外業補測 18 點', 'survey'],
      ['圖層欄位定版會議', 'meeting'],
      ['檢核腳本部署上線', 'scaffold'],
      ['書桌大螢幕整理內業系統', 'desk'],
      ['回家整理家事洗廁所', 'house'],
      ['中午全家吃石鍋聚餐', 'bowl'],
      ['核對報差公文清單', 'book'],
      ['清晨去小公園散步', 'tree'],
      ['牙醫洗牙與下午病假回診', 'care'],
      ['晚間試玩電玩與遊戲玩法', 'gamepad'],
      ['搭船出海遠行', 'sail'],
      ['完全抽象辨識不出的冷門詞', 'buoy'],
    ]
    for (const [txt, want] of samples) expect(dayFormFor(txt).form).toBe(want)
    expect(new Set(samples.map(([, w]) => w)).size).toBeGreaterThanOrEqual(13)
  })

  it('標題依詞語平衡斷行，不會斷在「不一致」「保修場」等詞中間', () => {
    const t1 = balanceTitle('圖資欄位不一致協調會議')
    expect(t1).toContain('\n')
    expect(t1).not.toMatch(/不\n一致/)
    expect(t1).not.toMatch(/協\n調|會\n議/)

    const t2 = balanceTitle('陪家人去保修場定保，T #102 勾完成')
    expect(t2).not.toMatch(/保修\n場|保\n修場|T\n#102/)
  })

  it('完整日報：每段子項不漏，全部使用立體形體，評分五項、總分與靈魂一問收進日蝕', () => {
    const p = parseDay({ date: '2026-12-20', today: '2026-12-24', detail: makeDetail('2026-12-20', FULL_DAY), diaryBody: null })
    expect(p.slots.map((s) => s.form)).toEqual(['car', 'survey', 'meeting', 'scaffold'])
    expect(p.stucks.map((s) => s.days)).toEqual([3, 16])
    expect(p.actions.map((a) => a.date)).toEqual(['2026-12-21', '2026-12-24'])
    expect(p.echoDays).toHaveLength(2)
    expect(p.score.total).toBe(80)
    expect(p.score.parts).toHaveLength(5)

    const s = dayStory({ date: '2026-12-20', today: '2026-12-24', detail: makeDetail('2026-12-20', FULL_DAY), diaryBody: null })
    expect(s.things.some((t) => t.id.startsWith('score:'))).toBe(false)
    const sun = s.things.findIndex((t) => t.id === 'eclipse')
    expect(s.put(sun, C())!.n).toBe(1) // 只有一個畫面，不翻頁
    expect(s.put(sun, C())!.form).toBe(DAY_FORM.envCorona)
    expect(s.put(sun, C())!.rays).toEqual(p.score.parts.map((x) => x.value / 4))
    const end = s.card(sun, 0, DEEP_NIGHT)
    expect(end).toMatchObject({ title: '靈魂一問', solo: true, state: '', now: '如果明天完全不用補救舊洞，你最想把時間花在哪？' })
    for (const x of p.score.parts) expect(end.aside).toContain(`${x.label} ${x.value}`)
    expect(s.chapters!.at(-1)).toMatchObject({ label: '靈魂一問', items: [sun] })
    expect(s.say(C({ day: 4 })).h).not.toContain('…')
    expect(s.things.every((t) => !t.name.includes('…'))).toBe(true)
    sound(s)
  })

  it('平時只顯示此刻這一件的標籤，其餘 quiet 收起；整片海打開就看得到每個時段', () => {
    const s = dayStory({ date: '2026-12-20', today: '2026-12-24', detail: makeDetail('2026-12-20', FULL_DAY), diaryBody: null })
    for (const t of [0, 2, 4, 6]) {
      const puts = s.things.map((_, i) => s.put(i, C({ day: t }))!)
      expect(puts.every((p) => p.quiet === true)).toBe(true)
      expect(puts.filter((p) => p.focus).length).toBeLessThanOrEqual(1)
    }
    const home = s.things.map((_, i) => s.put(i, C({ day: s.axis!.home }))!)
    expect(home.filter((p) => p.station).length).toBe(4)
  })

  it('長問句拆成前情和要問的那句，不刪字、不改字', () => {
    const q = '今天花圃、書架都有人接著弄，但有幾件事是「畫完草圖就沒人排」——你放下筆的時候，其實是放到下一張清單上？'
    const [before, ask] = splitAsk(q)
    expect(`${before}——${ask}`).toBe(q)
    expect(ask).toBe('你放下筆的時候，其實是放到下一張清單上？')
    expect(splitAsk('明天想做什麼？')).toEqual(['', '明天想做什麼？'])
  })

  it('總結句匹配：對得到的回那一兩句，對不到的回 null 不亂猜', () => {
    const lead = '清晨先開車去保修場換煞車皮，上午到南郊做圖根外業補測 18 個點。晚上順手把檢核腳本部署上線。'
    expect(matchSummarySentences(lead, { slot: '上午', tag: '外業', text: '南郊圖根外業補測 18 點' })).toContain('圖根外業')
    expect(matchSummarySentences(lead, { slot: '中午', tag: '其他', text: '完全沒寫進總結的一件事' })).toBeNull()
  })

  it('懸浮浮木天數越久沉越深、越暗；沒天數就不編天數', () => {
    const s = dayStory({ date: '2026-12-20', today: '2026-12-24', detail: makeDetail('2026-12-20', FULL_DAY), diaryBody: null })
    const s3 = s.things.findIndex((t) => t.id === 'stuck:5')
    const s16 = s.things.findIndex((t) => t.id === 'stuck:6')
    const p3 = s.put(s3, C())!, p16 = s.put(s16, C())!
    expect(p3.form).toBe(DAY_FORM.driftwood)
    expect(p16.y).toBeLessThan(p3.y)
    expect(p16.lit).toBeLessThan(p3.lit)

    const low = dayStory({ date: '2026-12-23', today: '2026-12-24', detail: makeDetail('2026-12-23', LOW_DAY), diaryBody: null })
    const noDayIdx = low.things.findIndex((t) => t.id.startsWith('stuck:'))
    expect(low.put(noDayIdx, C())!.sub).toBe('懸著')
    expect(low.card(noDayIdx, 0, 6).title).not.toMatch(/\d+\s*天/)
  })

  it('80 分日與 60 分日（即使能量同為 2 分）的浪、霧、光環大小與清澈度一眼拉開', () => {
    const hi = dayStory({ date: '2026-12-20', today: '2026-12-24', detail: makeDetail('2026-12-20', FULL_DAY), diaryBody: null })
    const lo = dayStory({ date: '2026-12-23', today: '2026-12-24', detail: makeDetail('2026-12-23', LOW_DAY), diaryBody: null })
    const aHi = hi.atmo!(C({ day: 4 })), aLo = lo.atmo!(C({ day: 4 }))
    expect(aHi.aura).toBeGreaterThan(aLo.aura + 0.30)
    expect(aLo.fog).toBeGreaterThan(aHi.fog + 0.40)
    expect(lo.rough!(C({ day: 4 }))).toBeGreaterThan(hi.rough!(C({ day: 4 })) + 0.35)
    expect(aHi.clarity).toBeGreaterThan(aLo.clarity + 0.20)
  })

  it('歷史共鳴翻面：上下相對雙形體（上今下昔）＋ 12 週錨鏈帶出正確斷口遮罩', () => {
    const s = dayStory({ date: '2026-12-20', today: '2026-12-24', detail: makeDetail('2026-12-20', FULL_DAY), diaryBody: null })
    const mirror = s.views![1]!.story
    const p0 = mirror.put(0, C())!
    expect(p0.form).toBe(DAY_FORM.mirrorpair)
    expect(p0.tall).toBe(DAY_FORM.survey) // 今天：圖根外業
    expect(p0.aux).toBe(DAY_FORM.bowl) // 當年：吃牛排
    const c0 = mirror.card(0, 0, 6)
    const c1 = mirror.card(0, 1, 6)
    expect(c0.now).toContain('當年：')
    expect(c1.now).toContain('今天：')
    expect(c0.links?.some((l) => l.hash === '#past/timeline/day/2025-12-20')).toBe(true)

    const chIdx = mirror.things.findIndex((t) => t.id.startsWith('thread:'))
    const pch = mirror.put(chIdx, C())!
    expect(pch.form).toBe(DAY_FORM.chain12)
    expect(pch.sub).toContain('斷開')
    // ■□■■□□■□■■□■ → bits 0,2,3,6,8,9,11 = 1 + 4 + 8 + 64 + 256 + 512 + 2048 = 2893
    expect(pch.aux).toBe(2893)
    sound(mirror)
  })

  it('舊格式、缺段落、只有日記、完全沒寫、讀不到都成立不拋錯', () => {
    const oldFmt = dayStory({ date: '2026-12-12', today: '2026-12-24', detail: makeDetail('2026-12-12', '## 這一天\n\n早上整理文件，下午開會。'), diaryBody: null })
    expect(oldFmt.things.length).toBeGreaterThan(0); sound(oldFmt)

    const diaryOnly = dayStory({ date: '2026-12-11', today: '2026-12-24', detail: null, diaryBody: '### 09:00 📥 去公園散步\n### 15:00 📥 整理工具箱' })
    expect(diaryOnly.things.length).toBe(2); sound(diaryOnly)

    const empty = dayStory({ date: '2026-12-10', today: '2026-12-24', detail: null, diaryBody: null })
    expect(empty.things).toEqual([]); expect(empty.empty).toBe('那天沒寫到。')

    const err = dayStory({ date: '2026-12-10', today: '2026-12-24', detail: null, diaryBody: null, loadError: true })
    expect(err.empty).toContain('讀不到')

    expect(dayIconFor('完全辨識不出的冷門詞').icon).toBeNull()
  })

  it('場景行覆寫形體與短標題，且不露出任何註解文字', () => {
    const withHints = `${FULL_DAY}\n\n<!-- scene v1\n物｜檢核腳本部署上線｜信｜腳本上線通知｜完成部署並送出上線確認信。｜\n-->`
    const p = parseDay({ date: '2026-12-20', today: '2026-12-24', detail: makeDetail('2026-12-20', withHints), diaryBody: null })
    const evening = p.slots.find((sl) => sl.slot === '晚上')!
    expect(evening.form).toBe('letter')
    expect(evening.short).toBe('腳本上線通知')
    expect(JSON.stringify(p)).not.toContain('scene v1')
  })
})

describe('日蝕結尾留哪一句', () => {
  const spark = '- ✨ 靈光一閃：把散步路線和當天聊到的事一起存，一年後就是一張走過的路地圖。\n  - 第一步｜先加一顆散步按鈕'
  const kept = '- 💬 留下的一句：「我想做十年後還看得下去的東西」'
  const end = (md: string) => { const s = dayStory({ date: '2026-12-25', today: '2026-12-25', detail: makeDetail('2026-12-25', md), diaryBody: null }), i = s.things.findIndex((t) => t.id === 'eclipse'); return { s, i, c: s.card(i, 0, DEEP_NIGHT) } }
  const swap = (...lines: string[]) => FULL_DAY.replace(/💭 靈魂一問.*/, lines.join('\n'))

  it('新日報留靈光一閃，不把第一步混進去', () => {
    const { s, c } = end(swap(kept, spark))
    expect(c.title).toBe('靈光一閃')
    expect(`${c.state}${c.now}`).toContain('走過的路地圖')
    expect(JSON.stringify(c)).not.toContain('第一步')
    expect(s.chapters!.at(-1)!.label).toBe('靈光一閃')
    sound(s)
  })
  it('沒有點子就留他自己說的那句；都沒有才留總結', () => {
    expect(end(swap(kept)).c.now).toContain('十年後還看得下去')
    expect(end(swap('')).c.title).toBe('這一天')
  })
  it('第一步換寫法也不混進去；兩種都有時留靈光一閃', () => {
    for (const l of ['  - **第一步**：先加按鈕', '**第一步**｜先加按鈕', '• 第一步｜先加按鈕', '1. 第一步：先加按鈕']) {
      expect(JSON.stringify(end(swap('✨ 靈光一閃：把路線存成地圖。', l)).c), l).not.toContain('第一步')
    }
    expect(end(swap('✨ 靈光一閃：把路線存成地圖。', '💭 靈魂一問：你想去哪？')).c.title).toBe('靈光一閃')
  })
  it('只有分數、什麼都沒寫的日子不會空白', () => {
    expect(end('🎯 高槓桿行動：\n  - 2026-12-26｜寄信\n\n🔦 盲點與懸浮：\n  - 3 天｜備份沒驗\n\n📊 今日評分：50\n- 推進 2：普通').c.now).toBeTruthy()
  })
  it('每一站都有正文，原句以「別的」「核對」收尾也不會空著', () => {
    const s = dayStory({ date: '2026-12-25', today: '2026-12-25', detail: makeDetail('2026-12-25', FULL_DAY.replace('外業手簿匯出格式待補', '欄位對照表仍靠人工核對').replace('先上線小批次再逐步擴充', '上午接完兩通電話就改做別的')), diaryBody: null })
    const all = s.things.flatMap((t, i) => t.cells.map((_, k) => ({ id: t.id, c: s.card(i, k, 6) })))
    expect(all.filter((x) => /^(spec|stuck|eclipse)/.test(x.id) && !x.c.now)).toEqual([])
    expect(all.some((x) => /人工核對/.test(x.c.now ?? ''))).toBe(true)
    expect(all.some((x) => /改做別的/.test(x.c.now ?? ''))).toBe(true)
  })
  it('寫成條列或引言時，不露出記號', () => {
    expect(end(swap('✨ 靈光一閃：', '- 把路線存成地圖。', '- 第一步：先加按鈕')).c.now).toMatch(/^把路線存成地圖/)
    expect(end(swap('💬 留下的一句：', '> 「慢慢來比較快」')).c.now).toMatch(/^「慢慢來/)
    expect(end(swap('💭 靈魂一問：', '> 如果明天不用救火，你想先做哪一件？')).c.now).toBe('如果明天不用救火，你想先做哪一件？')
    expect(end(swap('💭 靈魂一問：', '- 今天哪個決定最值得留著？')).c.now).toBe('今天哪個決定最值得留著？')
  })
  it('靈光一閃寫在引言裡的第一步也不會混進點子', () => {
    for (const l of ['> 第一步：先加按鈕', '> - 第一步｜先加按鈕', '> **第一步**：先加按鈕']) {
      const { c } = end(swap('✨ 靈光一閃：', '> 把路線存成地圖。', l))
      expect(c.now, l).toBe('把路線存成地圖。')
      expect(JSON.stringify(c), l).not.toContain('第一步')
    }
  })
  it('舊日報照舊留靈魂一問', () => expect(end(FULL_DAY).c.title).toBe('靈魂一問'))
  it('點子和原話不會被當成當天做的事', () => {
    const d = parseDay({ date: '2026-12-25', today: '2026-12-25', detail: makeDetail('2026-12-25', swap(kept, spark)), diaryBody: null })
    expect(d.extraSections).toEqual([])
    expect(d.slots.some((x) => /散步|十年後/.test(x.text))).toBe(false)
  })

  it('日報各段填佔位或註記時不產生物件，左上標題退回日期且不報錯', () => {
    const md = `🌙 每日精煉洞察 2026-12-25

📝 當日總結：資料不足
  - 上午｜外業｜無

⚡ 狀態與決策：說明：此數字僅供參考

🔦 盲點與懸浮：
  - 3 天｜統計口徑：粗略加總
  - 無

🎯 高槓桿行動：
  - 2026-12-26｜資料不足

💭 靈魂一問：暫無`
    const s = dayStory({ date: '2026-12-25', today: '2026-12-25', detail: makeDetail('2026-12-25', md), diaryBody: null })
    expect(s.things).toEqual([])
    const say = s.say(C())
    expect(say.h).toContain('12')
    expect(say.h).not.toMatch(/資料不足|說明：|統計口徑|^無$/)
    expect(say.p).toBe('')
    sound(s)
  })

  it('段落前的內文照樣是當天的事與大標題，報頭那行不算', () => {
    const md = '🌙 每日精煉洞察 2026-12-25\n\n下午把圖根點位重新整理成一張表。\n\n### ✨ 靈光一閃\n把路線存成地圖。'
    const s = dayStory({ date: '2026-12-25', today: '2026-12-25', detail: makeDetail('2026-12-25', md), diaryBody: '晚上散步。' })
    const all = JSON.stringify(s.things)
    expect(all).toContain('圖根')
    expect(all).not.toMatch(/每日精煉洞察|散步/)
  })

  it('整行是報頭才略過，日報開頭的正常句子留著', () => {
    const things = (line: string) => JSON.stringify(parseDay({ date: '2026-12-25', today: '2026-12-25', detail: makeDetail('2026-12-25', `${line}\n\n### ✨ 靈光一閃\n把路線存成地圖。`), diaryBody: null }).slots)
    for (const l of ['日報 12 月起改成晚上寫，早上只看重點。', '日報：3/5 漏掉的那篇已經補上。', '日報（12/18）漏寫的部分今天補完了。']) expect(things(l), l).toMatch(/晚上寫|補上|補完/)
    for (const l of ['🌙 每日精煉洞察 2026-12-25', '日報｜12 月 25 日（五）', '每日洞察（2026/12/25）星期五', '日報']) expect(things(l), l).not.toMatch(/日報|洞察/)
  })
})
