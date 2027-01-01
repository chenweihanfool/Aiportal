import { describe, expect, it } from 'vitest'
import { dayProfile, momentsAt } from './dayWaves.js'
import { dayMoments, diaryStops, parseDiaryDay } from './diaryDay'
import { buildDayStops } from './seaTimeData'

const MD = `- 🏷️ 這一天：陽台第一次收成番茄
- 💬 留下的一句：「原來等也是種菜的一部分」
- 📝 當日總結：他早上澆花時發現番茄紅了，下午把舊書架修好，晚上一家人吃沙拉。
- 🌊 時刻：
  - 早上｜家庭｜4｜番茄紅了｜他澆花時看到第一顆紅番茄，本來想再等一天，最後還是摘下來。
  - 下午｜生活｜2｜修好舊書架｜在買新的和修舊的之間選了修，花一小時換掉兩片層板。
  - 下午｜怎麼寫都不對的一行
- 🕰️ 歷史共鳴：從想要變成有了。
  - [[2026-01-01]]（9 天前）「想種一點能吃的」 → 今天「原來等也是種菜的一部分」
- ✨ 靈光一閃：每週同一天拍一張陽台，年底接成一支影片。
  - 第一步｜今晚在欄杆貼一個拍照記號
- 🪨 還掛著：
  - 7 天｜澆水器漏水｜2026-01-12｜下班順路買一個墊圈
- 😄 當日段子：番茄比他準時。

📊 今日評分：70
- 推進 3：收成
- 決策 3：修舊的
- 卡點 4：無`
const detail = { level: 'day', periodKey: '2026-01-10', startDate: '2026-01-10', endDate: '2026-01-10', title: 'x', summary: 'y', hasReport: true, bodyMd: MD } as never

describe('日記新結構', () => {
  it('每一種段落都讀得到，格式不符的行也留著', () => {
    const D = parseDiaryDay(MD)!
    expect(D.name).toBe('陽台第一次收成番茄')
    expect(dayMoments(D)).toEqual([{ s: '早上', w: 4, t: '番茄紅了' }, { s: '下午', w: 2, t: '修好舊書架' }])
    expect(D.hangs).toEqual([{ since: '7 天', what: '澆水器漏水', date: '2026-01-12', next: '下班順路買一個墊圈' }])
    expect(D.rest.find((r) => r.title === '時刻')?.lines).toEqual(['下午｜怎麼寫都不對的一行'])
  })
  it('舊格式回 null，照舊解析', () => expect(parseDiaryDay('- 📝 當日總結：甲\n- ⚡ 狀態與決策：乙\n- 😄 當日段子：丙')).toBeNull())
  it('水面上的順序：這一天、時刻、倒影、靈光、還掛著、小插曲；同一段不出現兩次', () => {
    const S = buildDayStops(detail, { today: '2026-01-10', knownDays: new Set(['2026-01-01']) })
    expect(S.map((s) => s.id)).toEqual(['name', 'mo-0', 'mo-1', 'echo-0', 'spark', 'hang-0', 'joke', 'rest-0'])
    expect(JSON.stringify(S)).not.toContain('今日評分')
    expect(S[1]).toMatchObject({ cap: '早上・家庭', title: '番茄紅了' })
    expect(S[3]!.links).toEqual([{ t: '去 1 月 1 日那天 ›', to: '#time/day/2026-01-01' }])
    expect(S.flatMap((s) => s.say).join('')).toContain('第一步：今晚在欄杆貼一個拍照記號')
  })
  it('沒有內容會不見：原文每個字詞都在水面上', () => {
    const all = diaryStops(parseDiaryDay(MD)!, '2026-01-10', () => undefined).flatMap((s) => [s.title, ...s.say, s.cap ?? '']).join('')
    for (const w of ['原來等也是種菜的一部分', '舊書架修好', '兩片層板', '想種一點能吃的', '買一個墊圈', '番茄比他準時']) expect(all).toContain(w)
  })
  it('史評接在題名後面：評論分段、出處連站外；不是 https 的不當連結，原樣留著', () => {
    const md = MD.replace(/- 📝.*\n/, '- 🖋️ 史家評：番茄不是等來的\n  - 評｜他說等是種菜的一部分，我只同意一半。\n  - 評｜真正做事的是每天那一壺水。\n  - 據｜某農業手冊｜https://example.com/a\n  - 據｜壞的｜javascript:alert(1)\n')
    const S = diaryStops(parseDiaryDay(md)!, '2026-01-10', () => undefined)
    expect(S.slice(0, 3).map((s) => s.id)).toEqual(['name', 'verdict-0', 'mo-0'])
    expect(S[1]).toMatchObject({ chapter: '史家評', title: '番茄不是等來的', say: ['他說等是種菜的一部分，我只同意一半。', '真正做事的是每天那一壺水。'], links: [{ t: '查：某農業手冊 ↗', href: 'https://example.com/a' }] })
    expect(S.find((s) => s.title === '史家評')?.say.join('')).toContain('壞的')
  })
  it('史家評引到的舊日記：寫出哪天與原句，連結帶著日期讓畫面決定放不放；格式不對的原樣留著', () => {
    const md = MD.replace(/- 📝.*\n/, '- 🖋️ 史家評：番茄不是等來的\n  - 評｜你一年前也等過。\n  - 舊｜2025-01-03｜想種一點｜能吃的\n  - 舊｜2025-01-03｜先買土\n  - 舊｜去年春天｜沒有日期\n  - 據｜某農業手冊｜https://example.com/a\n')
    const S = diaryStops(parseDiaryDay(md)!, '2026-01-10', () => undefined)
    expect(S[1]!.say).toEqual(['你一年前也等過。', '2025 年 1 月 3 日，你寫過：「想種一點｜能吃的」', '2025 年 1 月 3 日，你寫過：「先買土」'])
    expect(S[1]!.links).toEqual([{ t: '回到 2025 年 1 月 3 日 ›', to: '#time/day/2025-01-03', day: '2025-01-03' }, { t: '查：某農業手冊 ↗', href: 'https://example.com/a' }])
    expect(S.find((s) => s.id.startsWith('rest') && s.title === '史家評')?.say).toEqual(['舊｜去年春天｜沒有日期'])
  })
  it('史家評沒有評、只剩舊日記與出處：原樣留著', () => {
    const S = diaryStops(parseDiaryDay('- 🏷️ 這一天：下雨\n- 🖋️ 史家評：題目\n  - 舊｜2025-01-03｜先買土\n  - 據｜某手冊｜https://example.com/a\n')!, '2026-01-10', () => undefined)
    expect(S.map((s) => s.say.join()).join()).toMatch(/題目.*先買土.*某手冊/)
  })
  it('沒有時刻、只剩一兩段也照新結構讀，不編造時段', () => {
    const S = buildDayStops({ ...(detail as object), bodyMd: '- 🏷️ 這一天：下雨\n- 🖋️ 史家評：雨天也算一天\n  - 評｜我的判斷：記下來。\n  - 據｜某氣象史｜https://example.com/r\n' } as never, { today: '2026-01-10' })
    expect(S.map((s) => s.id)).toEqual(['name', 'verdict-0'])
    expect(S[1]!.links?.[0]).toMatchObject({ href: 'https://example.com/r' })
  })
  it('舊格式日報的原文裡也不放今日評分', () => {
    const S = buildDayStops({ ...(detail as object), bodyMd: '- 📝 當日總結：他把流程重新走了一遍。\n- ⚡ 狀態與決策：先做難的。\n- 😄 當日段子：茶涼了。\n\n📊 今日評分：72\n- 推進 3：有進度\n- 決策 3：有選擇' } as never, { today: '2026-01-10' })
    expect(JSON.stringify(S)).not.toMatch(/今日評分|推進 3/)
    expect(JSON.stringify(S)).toContain('重新走了一遍')
  })
  it('峰照時段由左到右，擠在一起會讓開，份量重的比較高', () => {
    const L = momentsAt([{ s: '下午', w: 1, t: 'a' }, { s: '下午', w: 5, t: 'b' }, { s: '下午', w: 3, t: 'c' }, { s: '晚上', w: 2, t: 'd' }, { s: '深夜', w: 2, t: 'e' }])
    for (let i = 1; i < L.length; i++) expect(L[i].u - L[i - 1].u).toBeGreaterThan(.15)
    const h = dayProfile(L), at = (u: number) => h[Math.round(u * (h.length - 1))]!
    expect(at(L[1].u)).toBeGreaterThan(at(L[2].u)); expect(at(L[2].u)).toBeGreaterThan(at(L[0].u))
    expect(Math.max(...dayProfile([]))).toBe(0)
  })
})
