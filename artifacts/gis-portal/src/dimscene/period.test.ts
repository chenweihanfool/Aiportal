// 週／月／季／年報場景（dimscene/period.ts）純函式測試：全虛構資料，覆蓋四級層級、鏡頭高度遞增、里程碑浮物、下鑽連結與舊格式相容。
import { describe, expect, it } from 'vitest'
import { buildMilestones } from '../milestones'
import type { TimelineDetail } from '../timelineApi'
import { countChars } from './brief'
import { DAY_FORM } from './sceneHints'
import { extractPeriodTitle, parsePeriod, periodStory, plainPeriodLabel, type PeriodChildInfo } from './period'
import type { Ctx, Story } from './types'

const C = (o: Partial<Ctx> = {}): Ctx => ({ day: 0, narrow: false, chip: null, sel: null, at: 0, pull: null, ...o })

const mkDetail = (level: TimelineDetail['level'], periodKey: string, startDate: string, endDate: string, bodyMd: string): TimelineDetail => ({
  level, periodKey, startDate, endDate, title: periodKey, summary: '',
  hasReport: true, rangeInferred: false, periodNote: null, generation: 2,
  eventCount: 0, events: [], reportScore: null, children: [], bodyMd,
})

const WEEK_MD = `# 📅 週報 2026-12-15 ~ 2026-12-21（第52週）
### 📊 本週概覽
北段測繪案完成定版，本週把時間節奏重新握回自己手裡。
### 🔄 模式辨識
有對口的事當天收掉，多出來的重複流程一次砍半。
  - 延續｜有對口的事當天收尾
  - 斷裂｜連續三週的加班習慣中斷
  - 新出現｜會議改用單頁對照表
  - 〔北段測繪案〕■■■■□■□（7 天中 5 天）
  - 〔系統改版〕■□□■■■□（7 天中 4 天）
### 🧭 階段性轉折
轉折在週四早上決定把外包介面交回窗口，下午順利收掉舊工單。
  - [[2026-12-18]] 決定只留核心審核，交回重複工單
### 📋 任務進度
- 寄出北段確認函（逾期 2026-12-17）
- 整理器材清點表（到期 2026-12-22）
### 👥 人事協同與業務畫像
- **[[陳承辦]]**（北段窗口，12/18 同場）：
  - 協同觀察：現場一起對圖面比函文往返快兩倍。
  - 業務指南：有爭議地號先拉他同場講定。
### 🗂️ 專案脈絡與轉折提煉
- **[[北段測繪案]]**（本週 12 個新節點）：
  - 進展摘要：12/15 交出初版成果包。
  - 卡關點：兩個超限點尚未補測。
  - 下一步：12/22 安排外業補測收尾。
### 💡 下週觀察重點
觀察把重複工單交出後，早上的整塊時間有沒有守住。

<!-- scene v1
物｜12/15 交出初版成果包｜測量儀｜北段成果包｜初版成果包已送出，待兩點補測。｜[[北段測繪案]]
-->`

const MONTH_MD = `📅 月報 2026-11
### 📊 月度主題
十一月把舊系統併成單一流程，減法開始見效。
### 📈 趨勢分析
整月從收斂走向輕量化。
  - 第45週｜整理舊排程並關掉重複提醒
  - 第46週｜先驗資料再上線
  - 第47週｜合併三支推送腳本
  - 第48週｜依實際使用率砍掉舊報表
### 🎯 目標進度回顧
  - 推進｜北段測繪系統完成上線
  - 停滯｜老照片歸檔延後三次未動
### 🔮 長期模式浮現
  - 〔先驗再做〕■■■■（近 4 個月出現 4 月）遇不確定先跑小樣本
### 💡 下月觀察方向
看減法後的空檔能不能長出新的深思考。`

const QUARTER_MD = `🗓️ 季報｜2026 年 Q3（7 月 — 9 月）
### 📊 季度主題
第三季把基礎架構收攏，家庭照護變成穩定節奏。
### 🧭 成長軌跡
  - 進步｜家庭照護排程完整落地
  - 退步｜舊報差延宕兩個月未結
### 🎭 價值觀變化
  - 強化｜即時回饋優先於長線鋪陳
  - 鬆動｜以為靠意志就能收斂
  - 新浮現｜陪伴比排滿活動更踏實
### 🔍 核心矛盾
  - 建造工具↔回到現場｜2→4→2｜八月偏向現場，九月又拉回建造
### 💡 下季策略方向
訂下每週工具開發上限，先把帶他人期限的事做完。`

const YEAR_MD = `# 🎊 年報｜2026 年度總結
## 💎 年度終極濃縮一句話
這一年把散落的工具收成一條清楚的流，也把陪伴排進日常。
## 🟣 年度代表詞語
**中文**：定錨與留白
## 🚀 職業成長
- 全年完成北段與南段測繪整合
## 🏆 年度十大事件
- 2026-06-19 系統大改版落地
## 🎭 身份變化
  - 開始認同｜穩定節奏的守門人
  - 不再認同｜凡事親力親為的救火隊
## 🔭 明年展望
### 三大核心目標
1. 守住每週三天運動`

const sound = (s: Story) => {
  const n = s.axis?.n ?? 1
  for (const day of [0, Math.floor(n / 2), n - 1]) {
    for (const narrow of [false, true]) {
      const c = C({ day, narrow })
      const say = s.say(c)
      expect(say.h).toBeTruthy()
      expect(say.h).not.toContain('…')
      expect(countChars(say.p)).toBeLessThanOrEqual(36)
      expect(say.p).not.toContain('…')
      const sky = s.sky?.(c)
      for (const st of sky?.stars ?? []) for (const v of [st.x, st.y, st.z, st.size, st.lit]) expect(Number.isFinite(v)).toBe(true)
      for (const [a, b] of sky?.lines ?? []) { expect(sky!.stars[a]).toBeDefined(); expect(sky!.stars[b]).toBeDefined() }
      s.things.forEach((t, i) => {
        expect(t.name).not.toContain('…')
        const p = s.put(i, c)
        if (!p) return
        for (const v of [p.x, p.y, p.z, p.s, p.lit]) expect(Number.isFinite(v)).toBe(true)
        expect(p.form).toBeGreaterThanOrEqual(1)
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
          expect(JSON.stringify(cv)).not.toMatch(/undefined|NaN|scene v1|…/)
        }
      })
    }
  }
}

describe('週／月／季／年報場景（同一片海，愈看愈遠）', () => {
  it('四個層級的鏡頭高度逐級升高：週(1) < 月(2) < 季(3) < 年(4)', () => {
    const w = periodStory({ level: 'week', periodKey: '2026-W52', today: '2026-12-24', detail: mkDetail('week', '2026-W52', '2026-12-15', '2026-12-21', WEEK_MD), children: [], milestones: null })
    const m = periodStory({ level: 'month', periodKey: '2026-11', today: '2026-12-24', detail: mkDetail('month', '2026-11', '2026-11-01', '2026-11-30', MONTH_MD), children: [], milestones: null })
    const q = periodStory({ level: 'quarter', periodKey: '2026-Q3', today: '2026-12-24', detail: mkDetail('quarter', '2026-Q3', '2026-07-01', '2026-09-30', QUARTER_MD), children: [], milestones: null })
    const y = periodStory({ level: 'year', periodKey: '2026', today: '2026-12-24', detail: mkDetail('year', '2026', '2026-01-01', '2026-12-31', YEAR_MD), children: [], milestones: null })
    expect([w.altitude, m.altitude, q.altitude, y.altitude]).toEqual([1, 2, 3, 4])
    sound(w); sound(m); sound(q); sound(y)
  })

  it('週報完整涵蓋七天、轉折彎曲、人影、貨船、任務逾期浮標、出現格繩索與里程碑非零浮物', () => {
    const dayChild: PeriodChildInfo = {
      level: 'day', periodKey: '2026-12-18', startDate: '2026-12-18', endDate: '2026-12-18',
      title: '外業與定版', summary: '外業補測完成', hasReport: true,
      detail: mkDetail('day', '2026-12-18', '2026-12-18', '2026-12-18', '📝 當日總結：上午外業補測。\n  - 上午｜外業｜南郊圖根外業補測\n⚡ 狀態與決策：穩步推進。\n📊 今日評分：80\n- 推進 4：順\n- 決策 3：穩\n- 卡點 3：少\n- 覺察 3：高\n- 能量 3：穩'),
    }
    const ms = buildMilestones(
      [{ id: 'IDEA-1', title: '新想法一', category: '系統', dimension: null, source: null, why: '', value: 3, effort: 2, status: 'new', bornAt: '2026-12-16', lastMentioned: '2026-12-16', mentions: 1, backfill: false, days: ['2026-12-16'], history: [], score: 3, scoreWhy: [], weakBoost: false }],
      null, 'week', ['2026-12-15', '2026-12-21'], '2026-12-24',
      { '2026-12-17': { date: '2026-12-17', socialPeople: 1, socialNames: ['陳承辦'], newPlaces: [], trip: null, workouts: ['跑步', '重訓'], works: [], insights: [], coreNames: [], reconnected: [] } },
    )
    const parsed = parsePeriod({ level: 'week', periodKey: '2026-W52', today: '2026-12-24', detail: mkDetail('week', '2026-W52', '2026-12-15', '2026-12-21', WEEK_MD), children: [dayChild], milestones: ms })
    expect(parsed.phases).toHaveLength(7)
    expect(parsed.phases[3]!.score).toBe(80) // 12/18 拿到日報
    expect(parsed.phases[0]!.formId).toBeNull() // 12/15 沒拿到日報就空著
    expect(parsed.people[0]!.observe).toContain('兩倍')
    expect(parsed.people[0]!.guide).toContain('同場')
    expect(parsed.cases[0]!.formId).toBe(DAY_FORM.survey) // 場景行覆寫形體
    expect(parsed.milestones.every((m) => m.count > 0)).toBe(true) // 0 的不出現
    expect(parsed.milestones.map((m) => m.key)).toContain('workout')

    const s = periodStory({ level: 'week', periodKey: '2026-W52', today: '2026-12-24', detail: mkDetail('week', '2026-W52', '2026-12-15', '2026-12-21', WEEK_MD), children: [dayChild], milestones: ms })
    const d18Idx = s.things.findIndex((t) => t.id === 'phase:3')
    expect(s.card(d18Idx, 0, 6).links?.some((l) => l.hash === '#past/timeline/day/2026-12-18')).toBe(true)
    const pIdx = s.things.findIndex((t) => t.id === 'person:0')
    expect(s.put(pIdx, C({ day: 6 }))!.form).toBe(DAY_FORM.person)
    expect(s.put(pIdx, C({ day: 6 }))!.n).toBe(2)
    expect(s.card(pIdx, 0, 6).state).toContain('協同觀察')
    expect(s.card(pIdx, 1, 6).state).toContain('業務指南')
    const cIdx = s.things.findIndex((t) => t.id === 'case:0')
    expect(s.put(cIdx, C({ day: 6 }))!.n).toBe(3)
    expect(s.card(cIdx, 0, 6).state).toContain('進展')
    expect(s.card(cIdx, 1, 6).state).toContain('卡關點')
    expect(s.card(cIdx, 2, 6).state).toContain('下一步')
    const taskOverIdx = s.things.findIndex((t) => t.id === 'task:0')
    expect(s.put(taskOverIdx, C({ day: 6 }))!.late).toBe(true)
    const msIdx = s.things.findIndex((t) => t.id.startsWith('ms:'))
    expect(s.put(msIdx, C({ day: 6 }))!.form).toBe(DAY_FORM.tidebottle)
    sound(s)
  })

  it('季報矛盾走向隨三個月時間軸逐月改變船的偏向，進步／退步化為升起／下沉礁島', () => {
    const q = periodStory({ level: 'quarter', periodKey: '2026-Q3', today: '2026-12-24', detail: mkDetail('quarter', '2026-Q3', '2026-07-01', '2026-09-30', QUARTER_MD), children: [], milestones: null })
    const specIdx = q.things.findIndex((t) => t.id === 'spec:0')
    const m1 = q.put(specIdx, C({ day: 0 }))!.aux! // 2 → -0.5
    const m2 = q.put(specIdx, C({ day: 1 }))!.aux! // 4 → +0.5
    const m3 = q.put(specIdx, C({ day: 2 }))!.aux! // 2 → -0.5
    expect(m1).toBeLessThan(0)
    expect(m2).toBeGreaterThan(0)
    expect(m3).toBeLessThan(0)
    const upIdx = q.things.findIndex((t) => t.id === 'lane:0')
    const dnIdx = q.things.findIndex((t) => t.id === 'lane:1')
    expect(q.put(upIdx, C({ day: 2 }))!.form).toBe(DAY_FORM.reef)
    expect(q.put(upIdx, C({ day: 2 }))!.y).toBeGreaterThan(q.put(dnIdx, C({ day: 2 }))!.y)
  })

  it('年報 Q1→Q4 四片海連成一圈，且舊格式／空資料不拋錯', () => {
    const y = periodStory({ level: 'year', periodKey: '2026', today: '2026-12-24', detail: mkDetail('year', '2026', '2026-01-01', '2026-12-31', YEAR_MD), children: [], milestones: null })
    const sky = y.sky!(C({ day: 4 }))
    expect(sky.lines).toContainEqual([3, 0]) // Q4 接回 Q1 連成一圈
    const empty = periodStory({ level: 'month', periodKey: '2026-01', today: '2026-12-24', detail: null, children: [], milestones: null })
    expect(empty.things.length).toBeGreaterThanOrEqual(4) // 空月份仍顯示 4 處空水域不拋錯
    sound(empty)
  })

  it('打開先停在整期總覽（最後一站往右一格），走到單站左側保留主題不重複站字；無日報分數不放大數字、白話按鈕與完整標題', () => {
    const d1: PeriodChildInfo = {
      level: 'day', periodKey: '2026-12-15', startDate: '2026-12-15', endDate: '2026-12-15',
      title: '北段收尾', summary: '北段測繪初版完成', hasReport: true,
      detail: mkDetail('day', '2026-12-15', '2026-12-15', '2026-12-15', '📝 當日總結：上午完成北段初版。\n  - 上午｜內業｜北段初版交付\n⚡ 狀態與決策：推進順暢。\n📊 今日評分：90\n- 推進 4：順\n- 決策 4：快\n- 卡點 4：無\n- 覺察 3：明\n- 能量 3：高'),
    }
    const d2: PeriodChildInfo = {
      level: 'day', periodKey: '2026-12-16', startDate: '2026-12-16', endDate: '2026-12-16',
      title: '連環排錯', summary: '排錯拖滿整天', hasReport: true,
      detail: mkDetail('day', '2026-12-16', '2026-12-16', '2026-12-16', '📝 當日總結：下午反覆排查超限點。\n  - 下午｜外業｜排查超限點\n⚡ 狀態與決策：反覆除錯。\n📊 今日評分：50\n- 推進 2：慢\n- 決策 2：卡\n- 卡點 2：多\n- 覺察 2：淡\n- 能量 2：低'),
    }
    const ms = buildMilestones(
      [{ id: 'IDEA-1', title: '新想法一', category: '系統', dimension: null, source: null, why: '', value: 3, effort: 2, status: 'new', bornAt: '2026-12-16', lastMentioned: '2026-12-16', mentions: 1, backfill: false, days: ['2026-12-16'], history: [], score: 3, scoreWhy: [], weakBoost: false }],
      null, 'quarter', ['2026-07-01', '2026-09-30'], '2026-12-24', null,
    )
    const w = periodStory({ level: 'week', periodKey: '2026-W52', today: '2026-12-24', detail: mkDetail('week', '2026-W52', '2026-12-15', '2026-12-21', WEEK_MD), children: [d1, d2], milestones: null })
    expect(w.axis!.n).toBe(8) // 7 天＋1 格整週總覽
    expect(w.axis!.home).toBe(7) // 打開停在總覽
    expect(w.axis!.end).toBe('整週總覽')
    expect(w.count!(7)).toBe(70) // (90+50)/2
    expect(w.say(C({ day: 7 })).h).toBe(w.say(C({ day: 0 })).h) // 左側大標題保留整期主題，不重複單站字（站字已立在水上）
    expect(w.waterWords).toBe(true)
    const zs = w.zones!(C({ day: 7 }))
    expect(zs[0]!.q).toBeGreaterThan(0.9) // 90 分亮金平靜
    expect(zs[1]!.q).toBeLessThan(0.15) // 50 分灰暗起霧

    const q = periodStory({ level: 'quarter', periodKey: '2026-Q3', today: '2026-12-24', detail: mkDetail('quarter', '2026-Q3', '2026-07-01', '2026-09-30', QUARTER_MD), children: [], milestones: ms })
    expect(q.count!(3)).toBeNull() // 無日報分數絕不把里程碑總數放左上大數字

    expect(plainPeriodLabel('week', '2026-W51')).toBe('第 51 週')
    expect(plainPeriodLabel('month', '2026-09')).toBe('9 月')
    expect(plainPeriodLabel('quarter', '2026-Q2')).toBe('第 2 季')
    expect(plainPeriodLabel('year', '2026')).toBe('2026 年')
    expect(extractPeriodTitle('主戲是「把位子讓出去、把時間收回來」這句話。', null, '預設')).toBe('把位子讓出去、把時間收回來')
  })

  it('場景行逐一對回每一步：分類物件保持分類名、每步用各自場景行標題與一句話；人與案件保持人名與案名', () => {
    const md = `## 職業發展
年度專案總量約 40 件。
- 溪北段 101 號新登錄案，從現場測量到發成果完成結案
- 開發跨區格式整合腳本並實際上線

### 👥 人事協同與業務畫像
- **[[王承辦]]**（主辦，12/18 同場）：
  - 協同觀察：對資料夾結構熟悉，當場協調完交件順序。
  - 業務指南：提早一天傳清冊給他確認。

### 🗂️ 專案脈絡與轉折提煉
- **[[溪北測繪案]]**：
  - 進展摘要：十二點外業複測完成並送出成果表。
  - 卡關點：兩處界樁尚未補齊座標。
  - 下一步：下週二補測完送件。

<!-- scene v1
物｜溪北段 101 號新登錄案｜測量儀｜溪北新登錄結案｜從現場測量到發成果全程完成結案。｜
物｜開發跨區格式整合腳本並實際上線｜鷹架｜跨區腳本落地｜自寫格式整合腳本已跨區正式上線。｜
物｜王承辦（主辦，12/18 同場）｜人｜同場排好交件序｜對資料夾結構熟悉，當場就把交件順序排定。｜[[王承辦]]
物｜十二點外業複測完成並送出成果表｜測量儀｜十二點複測送表｜外業十二點複測全部過關並已送出成果表。｜[[溪北測繪案]]
物｜兩處界樁尚未補齊座標｜測量儀｜兩處界樁缺座標｜還有兩處界樁還沒補齊座標導致暫停。｜[[溪北測繪案]]
物｜下週二補測完送件｜測量儀｜週二補測完送件｜排定下週二把最後兩點補完直接送件。｜[[溪北測繪案]]
-->`
    const st = periodStory({ level: 'year', periodKey: '2026', today: '2026-12-24', detail: mkDetail('year', '2026', '2026-01-01', '2026-12-31', md), children: [], milestones: null })
    const catIdx = st.things.findIndex((t) => t.id.startsWith('topic:'))
    expect(st.things[catIdx]!.name).toBe('職業發展') // 分類名不被第一條場景行蓋掉
    // 這一段有對好的短句，就不再混進從原文硬抽的「年度專案總量約 40 件」
    expect(st.things[catIdx]!.cells).toHaveLength(2)
    expect(st.card(catIdx, 0, 4).title).toBe('溪北新登錄結案')
    expect(st.card(catIdx, 0, 4).now).toBe('從現場測量到發成果全程完成結案。')
    expect(st.card(catIdx, 1, 4).title).toBe('跨區腳本落地')
    expect(st.card(catIdx, 1, 4).now).toBe('自寫格式整合腳本已跨區正式上線。')

    const pIdx = st.things.findIndex((t) => t.id.startsWith('person:'))
    expect(st.things[pIdx]!.name).toBe('王承辦')
    expect(st.card(pIdx, 0, 4).title).toBe('王承辦')
    expect(st.card(pIdx, 0, 4).now).toBe('對資料夾結構熟悉，當場就把交件順序排定。')

    const cIdx = st.things.findIndex((t) => t.id.startsWith('case:'))
    expect(st.things[cIdx]!.name).toBe('溪北測繪案')
    expect(st.card(cIdx, 0, 4).title).toBe('溪北測繪案')
    expect(st.card(cIdx, 0, 4).now).toBe('外業十二點複測全部過關並已送出成果表。')
    expect(st.card(cIdx, 1, 4).title).toBe('溪北測繪案')
    expect(st.card(cIdx, 1, 4).now).toBe('還有兩處界樁還沒補齊座標導致暫停。')
    expect(st.card(cIdx, 2, 4).title).toBe('溪北測繪案')
    expect(st.card(cIdx, 2, 4).now).toBe('排定下週二把最後兩點補完直接送件。')
  })

  it('佔位與註記在解析源頭即被過濾：週報任務、概覽大標題、條列物件與案件空步驟皆不漏出', () => {
    const md = `# 📅 週報 2026-12-15 ~ 2026-12-21（第52週）
### 📊 本週概覽
資料不足
### 🔄 模式辨識
  - 延續｜無
  - 斷裂｜統計口徑：粗略加總
### 🧭 階段性轉折
  - [[2026-12-18]] 說明：此數字僅供參考
### 📋 任務進度
- 無
### 🗂️ 專案脈絡與轉折提煉
- **[[北段測繪案]]**（本週 4 個節點）：
  - 進展摘要：無
  - 卡關點：資料不足
  - 下一步：12/22 安排外業補測收尾。
- **[[空白案]]**：
  - 進展摘要：資料不足
  - 卡關點：無
  - 下一步：暫無
### 💡 下週觀察重點
觀察早上的整塊時間能不能穩定維持。`

    const st = periodStory({
      level: 'week',
      periodKey: '2026-W52',
      today: '2026-12-24',
      detail: mkDetail('week', '2026-W52', '2026-12-15', '2026-12-21', md),
      children: [],
      milestones: null,
    })

    // 1. 任務進度只寫「- 無」時，不產生任務物件
    expect(st.things.some((t) => t.id.startsWith('task:'))).toBe(false)
    // 2. 本週概覽只寫「資料不足」時，左上大標題退回期間名稱，不可空白也不可為「資料不足」
    const say = st.say(C({ day: 7 }))
    expect(say.h.replace(/\n/g, '')).toContain('第 52 週')
    expect(say.h).not.toContain('資料不足')
    // 3. 轉折、延續、斷裂與全佔位案件都不產生物件
    expect(st.things.some((t) => t.id.startsWith('turn:'))).toBe(false)
    expect(st.things.some((t) => t.id.startsWith('lane:'))).toBe(false)
    // 6. 案件某步只有佔位字：只留有實質句子的「下一步」1 步，不留空「進展 1/2」
    const cases = st.things.filter((t) => t.id.startsWith('case:'))
    expect(cases).toHaveLength(1)
    expect(cases[0]!.name).toBe('北段測繪案')
    expect(cases[0]!.cells).toHaveLength(1)
    const cIdx = st.things.findIndex((t) => t.id === 'case:0')
    expect(st.card(cIdx, 0, 7).state).toBe('下一步')
    expect(st.card(cIdx, 0, 7).now).toContain('補測收尾')
    sound(st)
  })

  it('月報趨勢「第45週｜資料不足」照沒有報告呈現，長期模式「〔先驗再做〕說明：…」不產生物件', () => {
    const md = `📅 月報 2026-11
### 📊 月度主題
說明：此數字僅供參考
### 📈 趨勢分析
  - 第45週｜資料不足
  - 第46週｜先驗資料再上線
### 🎯 目標進度回顧
  - 推進｜無
### 🔮 長期模式浮現
  - 〔先驗再做〕說明：此數字僅供參考
### 💡 下月觀察方向
看減法後的空檔能不能長出新的深思考。`

    const st = periodStory({
      level: 'month',
      periodKey: '2026-11',
      today: '2026-12-24',
      detail: mkDetail('month', '2026-11', '2026-11-01', '2026-11-30', md),
      children: [],
      milestones: null,
    })
    const p0Idx = st.things.findIndex((t) => t.id === 'phase:0')
    const p0Put = st.put(p0Idx, C({ day: 4 }))!
    expect(p0Put.wordTitle).toBe('第45週')
    expect(p0Put.sub).toBe('沒有報告')
    expect(st.card(p0Idx, 0, 4).title).toBe('第45週')
    expect(st.card(p0Idx, 0, 4).now).not.toContain('資料不足')
    expect(st.things.some((t) => t.id.startsWith('topic:'))).toBe(false)
    expect(st.things.some((t) => t.id.startsWith('lane:'))).toBe(false)
    expect(st.say(C({ day: 4 })).h.replace(/\n/g, '')).toContain('2026 年 11 月')
    sound(st)
  })

  it('全層級掃描：週／月／季／年各段填成佔位或註記時，場景所有物件名稱、標題、卡片文字皆不漏出且頁面正常', () => {
    const levels: Array<['week' | 'month' | 'quarter' | 'year', string, string, string, (x: string) => string]> = [
      ['week', '2026-W52', '2026-12-15', '2026-12-21', (x) => [
        '# 📅 週報 2026-12-15 ~ 2026-12-21（第52週）',
        '### 📊 本週概覽', x,
        '### 🔄 模式辨識', x, `  - 延續｜${x}`,
        '### 🧭 階段性轉折', x, `  - [[2026-12-18]] ${x}`,
        '### 📋 任務進度', `- ${x}`,
        '### 👥 人事協同與業務畫像', '- **[[林窗口]]**（窗口）：', `  - 協同觀察：${x}`, `  - 業務指南：${x}`,
        '### 🗂️ 專案脈絡與轉折提煉', '- **[[系統更新]]**（8 個節點）：', `  - 進展摘要：${x}`, `  - 卡關點：${x}`, `  - 下一步：${x}`,
        '### 💡 下週觀察重點', x,
      ].join('\n')],
      ['month', '2026-11', '2026-11-01', '2026-11-30', (x) => [
        '📅 月報 2026-11',
        '### 📊 月度主題', x,
        '### 📈 趨勢分析', x, `  - 第45週｜${x}`,
        '### 🎯 目標進度回顧', `  - 推進｜${x}`,
        '### 🔮 長期模式浮現', `  - 〔先驗再做〕${x}`,
        '### 💡 下月觀察方向', x,
      ].join('\n')],
      ['quarter', '2026-Q3', '2026-07-01', '2026-09-30', (x) => [
        '🗓️ 季報｜2026-Q3',
        '### 📊 季度主題', x,
        '### 🧭 成長軌跡', `  - 進步｜${x}`,
        '### 🎭 價值觀變化', `  - 強化｜${x}`,
        '### 🔍 核心矛盾', `  - 建造↔現場｜2→4→2｜${x}`,
        '### 💡 下季策略方向', x,
      ].join('\n')],
      ['year', '2026', '2026-01-01', '2026-12-31', (x) => [
        '# 🎊 年報｜2026 年度總結',
        '## 💎 年度終極濃縮一句話', x,
        '## 🚀 職業成長', `- ${x}`, x,
        '## 🏆 年度十大事件', `- ${x}`,
        '## 🎭 身份變化', `  - 開始認同｜${x}`,
        '## 🔭 明年展望', '### 三大核心目標', `1. ${x}`,
      ].join('\n')],
    ]

    const payloads = ['無', '資料不足', '說明：此數字僅供參考', '統計口徑：粗略加總']
    const leakRe = /說明：|統計口徑|此數字僅供參考|粗略加總|資料不足|^無[。.]?$/

    for (const [lv, key, start, end, build] of levels) {
      for (const payload of payloads) {
        const st = periodStory({
          level: lv,
          periodKey: key,
          today: '2026-12-24',
          detail: mkDetail(lv, key, start, end, build(payload)),
          children: [],
          milestones: null,
        })
        sound(st)
        const n = st.axis?.n ?? 1
        for (const day of [0, n - 1]) {
          const say = st.say(C({ day }))
          expect(say.h.replace(/\n/g, ''), `${lv}/${payload} say.h`).not.toMatch(leakRe)
          expect(say.p, `${lv}/${payload} say.p`).not.toMatch(leakRe)
          st.things.forEach((t, i) => {
            expect(t.name, `${lv}/${payload} name[${t.id}]`).not.toMatch(leakRe)
            const p = st.put(i, C({ day }))
            if (!p) return
            if (p.wordTitle) expect(p.wordTitle, `${lv}/${payload} wordTitle[${t.id}]`).not.toMatch(leakRe)
            if (p.sub) expect(p.sub, `${lv}/${payload} sub[${t.id}]`).not.toMatch(leakRe)
            for (let k = 0; k < p.n; k++) {
              const cv = st.card(i, k, day)
              expect(cv.title, `${lv}/${payload} card.title[${t.id}]`).not.toMatch(leakRe)
              expect(cv.state, `${lv}/${payload} card.state[${t.id}]`).not.toMatch(leakRe)
              expect(cv.now ?? '', `${lv}/${payload} card.now[${t.id}]`).not.toMatch(leakRe)
            }
          })
        }
      }
    }
  })

  it('季報沒有資料的月份不寫「無月報資料」，年報展望保留段名', () => {
    const parse = (level: 'quarter' | 'year', key: string, a: string, b: string, md: string) =>
      parsePeriod({ level, periodKey: key, today: '2026-12-24', detail: mkDetail(level, key, a, b, md), children: [], milestones: null })
    expect(JSON.stringify(parse('quarter', '2026-Q3', '2026-07-01', '2026-09-30', QUARTER_MD).phases.map((x) => x.text))).not.toMatch(/無月報|無資料/)
    expect(parse('year', '2026', '2026-01-01', '2026-12-31', YEAR_MD).nextTitle).toMatch(/展望/)
  })

  it('季報句子裡提到無資料、無月報時照常顯示', () => {
    const md = '🗓️ 季報｜2026-Q3\n\n### 📊 季度主題\n把底圖整理好。\n  - 7月｜把圖層裡的無資料欄位全部補齊\n  - 8月｜補寫上季缺的無月報清單\n  - 9月｜無月報資料'
    const ph = parsePeriod({ level: 'quarter', periodKey: '2026-Q3', today: '2026-12-24', detail: mkDetail('quarter', '2026-Q3', '2026-07-01', '2026-09-30', md), children: [], milestones: null }).phases.map((x) => x.text)
    expect(ph).toEqual(['把圖層裡的無資料欄位全部補齊', '補寫上季缺的無月報清單', ''])
  })
})
