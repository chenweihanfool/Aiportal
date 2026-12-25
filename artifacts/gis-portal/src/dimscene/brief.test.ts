// brief.ts 單元測試（全虛構資料）：驗證標題 <=14、一句話 <=36、總字數 <=60、去括號與但書／統計口徑、無「…」。
import { describe, expect, it } from 'vitest'
import { buildBriefCard, countChars, isPlaceholderOrNote, pickOneSentence, shortTitle, splitStepSentences } from './brief'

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

  it('buildBriefCard 空白後備濾掉說明行、統計口徑與無／資料不足，濾完沒東西就維持空白', () => {
    for (const rawLine of [
      '> 說明：此數字僅供參考，計算口徑前後不完全一致。',
      '統計口徑：粗略加總結果，待正式結算校正',
      '僅供參考，請以機關業務統計表為準',
      '資料不足',
      '無',
      '暫無',
      'N/A',
      '無明顯異狀。',
    ]) {
      const c = buildBriefCard({ title: '年度紀錄', state: '2026 年', rawLine })
      expect(c.now, rawLine).toBeUndefined()
    }
  })

  it('buildBriefCard 對正常原句（含人工核對、改做別的、或三字短句）仍照放', () => {
    expect(buildBriefCard({ title: '待辦', state: '懸著', rawLine: '欄位對照表仍靠人工核對' }).now).toContain('人工核對')
    expect(buildBriefCard({ title: '節奏', state: '依據', rawLine: '上午接完兩通電話就改做別的' }).now).toContain('改做別的')
    expect(buildBriefCard({ title: '進度', state: '本日', rawLine: '已送件\n> 說明：僅供參考' }).now).toBe('已送件')
  })

  it('isPlaceholderOrNote 正反例：只在整行／整格為佔位或註記時回 true，絕不依句中關鍵詞誤擋', () => {
    for (const bad of [
      '無',
      '無。',
      '- 無',
      '**無**',
      '沒有',
      '暫無',
      '暫無資料',
      '無明顯異狀。',
      '無明顯變化',
      '未提及',
      '無資料',
      '資料不足',
      '（資料不足）',
      '資料不足，無法判斷。',
      '不適用',
      'N/A',
      'n/a',
      '說明：此數字僅供參考',
      '說明: 以登打日為準',
      '說明｜本期只列已結件',
      '**說明**：本期數字只算有登打的部分',
      '> 註：僅列已結案件',
      '備註：尚待核對',
      '統計口徑：粗略加總',
      '統計口徑｜以登打日為準',
      '計算口徑：不含補登件',
      '⚠️ 資料範圍：僅含上半月',
      '〔先驗再做〕說明：本期數字只算有登打的部分',
      '〔先驗再做〕無',
      '僅供參考，請以正式表單為準',
      '資料不足\n> 說明：僅供參考',
    ]) {
      expect(isPlaceholderOrNote(bad), bad).toBe(true)
    }

    for (const good of [
      '仍需以現場量測覆核邊界',
      '資料不足的兩筆地號已補測完成',
      '正式統計系統上線前先手動彙整',
      '說明書已寄出',
      '無人機航拍完成',
      '無法進場改約週四',
      '統計口徑統一後報表少一半',
      '口徑不一致的欄位要先統一',
      '已送件\n> 說明：僅供參考',
    ]) {
      expect(isPlaceholderOrNote(good), good).toBe(false)
    }
  })

  it('需求 C 六句正常業務句子照常顯示；原句混有註記行時只去掉註記行', () => {
    const six = [
      '仍需以現場量測覆核邊界',
      '資料不足的兩筆地號已補測完成',
      '正式統計系統上線前先手動彙整',
      '說明書已寄出',
      '無人機航拍完成',
      '無法進場改約週四',
    ]
    for (const s of six) {
      const c = buildBriefCard({ title: '專案紀錄', state: '本週', rawLine: s })
      expect(c.now, s).toContain(s)
    }

    const mixed = '資料不足的兩筆地號已補測完成。\n> 說明：此數字僅供參考\n統計口徑：粗略加總'
    const c = buildBriefCard({ title: '補測進度', state: '本週', rawLine: mixed })
    expect(c.now).toContain('資料不足的兩筆地號已補測完成')
    expect(c.now).not.toMatch(/說明：|統計口徑|僅供參考/)
  })

  it('有實質句子時，仍優先避開但書', () => {
    expect(buildBriefCard({ title: '案件', state: '本週', rawLine: '本週結案三件，正式統計請以機關報表為準。' }).now).toMatch(/^本週結案三件。?$/)
  })
})
