// brief.ts 單元測試（全虛構資料）：驗證標題 <=14、一句話 <=36、總字數 <=60、去括號與但書／統計口徑、無「…」。
import { describe, expect, it } from 'vitest'
import { buildBriefCard, countChars, pickOneSentence, shortTitle, splitStepSentences } from './brief'

describe('時間軸精煉一句話（brief.ts）', () => {
  it('有場景行一句話時直接採用，不硬切也不加省略號', () => {
    const line = pickOneSentence('這是一段非常長而且含括號補充的原文。', { hintLine: '初版成果包已送出，待兩點補測。' })
    expect(line).toBe('初版成果包已送出，待兩點補測。')
    expect(countChars(line)).toBeLessThanOrEqual(36)
  })

  it('去掉括號補充、說明行、統計口徑與「惟」等但書，挑最具體完整子句', () => {
    const raw = `**年度案件總量**：上修至約 40 件以上（原六月估算為 20 件；因補進五月份月報後上修，惟仍非正式統計）

> 說明：此數字依日記中可辨識的案件標籤粗略加總而得，計算口徑前後不完全一致，故僅供參考，正式案件量請以機關業務統計表為準。`
    const line = pickOneSentence(raw, { title: '職業成長' })
    expect(line).toContain('40 件')
    expect(line).not.toMatch(/說明|口徑|僅供參考|惟|（|）|…/)
    expect(countChars(line)).toBeLessThanOrEqual(36)
  })

  it('找不到完整短句時回空字串，只留標題，絕不硬切也不用省略號', () => {
    const metaOnly = '> 說明：此數字僅供參考，資料不足且計算口徑前後不完全一致。'
    expect(pickOneSentence(metaOnly)).toBe('')
    const impossibleLong = '這是一段刻意寫成超過四十個字而且中間完全沒有任何標點符號用來測試絕不硬切與絕不加省略號的單一連續字串'
    const res = pickOneSentence(impossibleLong)
    expect(res).toBe('')
    expect(res).not.toContain('…')
  })

  it('多句段落可拆成可步進的多句，且每步 <= 36 字', () => {
    const prose = '四件交付全停在已部署待試用，尚未實機確認。另一件是保證金 120,000 元是否已繳仍查無紀錄。'
    const steps = splitStepSentences(prose)
    expect(steps.length).toBeGreaterThanOrEqual(2)
    for (const s of steps) {
      expect(countChars(s.text)).toBeLessThanOrEqual(36)
      expect(s.text).not.toContain('…')
    }
  })

  it('buildBriefCard 嚴格保證標題 <=14、一句話 <=36、整張不含按鈕 <=60、無清單與第二段', () => {
    const c = buildBriefCard({
      title: '北段農地重劃區逕為分割協調專案',
      state: '2026-12-18・日報 80 分',
      rawLine: '12/18 與窗口同場定案，把兩筆爭議地號拆成不同批次排程處理。',
      stepIndex: 1,
      stepTotal: 3,
      stepLabel: '卡關點',
      rawQuery: '爭議地號拆成不同批次',
    })
    expect(countChars(c.title)).toBeLessThanOrEqual(14)
    expect(countChars(c.state)).toBeLessThanOrEqual(14)
    expect(countChars(c.now ?? '')).toBeLessThanOrEqual(36)
    expect(countChars(c.title) + countChars(c.state) + countChars(c.now ?? '')).toBeLessThanOrEqual(60)
    expect(c.rows).toEqual([])
    expect(c.say).toBeUndefined()
    expect(c.nowSub).toBeUndefined()
    expect(c.facts).toBeUndefined()
    expect(c.turn).toEqual(['下一句', '上一句'])
    expect(c.links?.some((l) => l.label === '讀原文' && l.rawQuery)).toBe(true)
    expect(JSON.stringify(c)).not.toContain('…')
  })

  it('shortTitle 確保 <= 14 字且不含省略號', () => {
    const t = shortTitle('自主開發地籍圖整合工具系統（跨機關版）')
    expect(countChars(t)).toBeLessThanOrEqual(14)
    expect(t).not.toContain('…')
  })
})
