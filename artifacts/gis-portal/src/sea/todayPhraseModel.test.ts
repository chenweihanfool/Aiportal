import { describe, expect, it } from 'vitest'
import type { SeaPeriodStop } from './seaData'
import { canonicalSeaTimeHash, isSeaHash } from './seaRoute'
import { extractStopUnits, matchTodayPhraseToStops, splitStopSentences } from './todayPhraseModel'

const SAMPLE_STOPS: SeaPeriodStop[] = [
  {
    id: 'slot-0',
    chapter: '這一天',
    title: '早上・文書',
    d: '2026-08-10',
    say: ['月度報表整理並寄出'],
  },
  {
    id: 'slot-1',
    chapter: '這一天',
    title: '上午・系統',
    d: '2026-08-10',
    say: ['地圖模組改成向量圖層、上線'],
  },
  {
    id: 'slot-2',
    chapter: '這一天',
    title: '晚上・生活',
    d: '2026-08-10',
    say: ['和朋友去夜市吃蚵仔煎'],
  },
  {
    id: 'trade-0',
    chapter: '取捨',
    title: '全用BETA模型 ↔ 恢復一般排程',
    d: '2026-08-10',
    say: ['「把原本限定用BETA模型的規則改掉，恢復平常排程」'],
  },
  {
    id: 'spark',
    chapter: '靈光',
    title: '靈光一閃',
    d: '2026-08-10',
    say: [
      '家電採購清單多加一欄，記錄這筆預算換掉了哪些日常開銷。',
      '「畫面要跟資料融在一起才算完成」',
    ],
  },
  {
    id: 'raw-0',
    chapter: '讀原文',
    title: '當日總結',
    d: '2026-08-10',
    say: [
      '早上先把月度報表寄出，接著把限定用 BETA 模型的規定取消。上午星象儀面板定案上線，十點半提出家電採購清單的新想法。中午去河濱步道慢跑半小時。晚上和朋友去夜市吃蚵仔煎；工程腳本順手把氣象站 3.2.0 上線。',
      '早上｜文書｜月度報表整理並寄出',
      '上午｜系統｜地圖模組改成向量圖層、上線',
      '晚上｜生活｜和朋友去夜市吃蚵仔煎',
    ],
  },
]

describe('todayPhraseModel', () => {
  it('資料有明確對應（explicitStopId）時優先使用，忽略文字比對', () => {
    const res = matchTodayPhraseToStops('隨便一段摘要', SAMPLE_STOPS, 'slot-2')
    expect(res.matched).toBe(true)
    expect(res.reason).toBe('explicit')
    expect(res.stopId).toBe('slot-2')
    expect(res.stopIndex).toBe(2)
  })

  it('explicitStopId 找不到時自動退回文字比對', () => {
    const res = matchTodayPhraseToStops('和朋友吃蚵仔煎', SAMPLE_STOPS, 'nonexistent-stop')
    expect(res.matched).toBe(true)
    expect(res.reason).toBe('text')
    expect(res.stopId).toBe('slot-2')
  })

  it('濃縮改寫帶版本號時能精準對到含該版本號的段落', () => {
    const res = matchTodayPhraseToStops('腳本推至3.2.0', SAMPLE_STOPS)
    expect(res.matched).toBe(true)
    expect(res.stopId).toBe('raw-0')
    expect(res.multiItem).toBe(true)
    expect(res.matchedSentence).toContain('3.2.0')
  })

  it('專有英文詞濃縮改寫優先落在對應結構化站點', () => {
    const res = matchTodayPhraseToStops('取消BETA規定', SAMPLE_STOPS)
    expect(res.matched).toBe(true)
    expect(res.stopId).toBe('trade-0')
    expect(res.multiItem).toBe(false)
  })

  it('結構化站點與原文站點都講同一件事時優先選結構化站，並標出多件事站內對應句', () => {
    const res = matchTodayPhraseToStops('家電採購頁提想法', SAMPLE_STOPS)
    expect(res.matched).toBe(true)
    expect(res.stopId).toBe('spark')
    expect(res.multiItem).toBe(true)
    expect(res.sayIndex).toBe(0)
    expect(res.matchedSentence).toContain('家電採購清單')
  })

  it('結構化站僅沾到泛用詞（「上線」）時不誤配，正確落到原文總結並標出該句', () => {
    const res = matchTodayPhraseToStops('星象儀面板上線', SAMPLE_STOPS)
    expect(res.matched).toBe(true)
    expect(res.stopId).toBe('raw-0')
    expect(res.multiItem).toBe(true)
    expect(res.matchedSentence).toContain('星象儀面板定案上線')
  })

  it('結構化站沒收錄的事件能落在原文總結並指出具體句子', () => {
    const res = matchTodayPhraseToStops('去河濱步道慢跑', SAMPLE_STOPS)
    expect(res.matched).toBe(true)
    expect(res.stopId).toBe('raw-0')
    expect(res.multiItem).toBe(true)
    expect(res.matchedSentence).toContain('河濱步道慢跑')
  })

  it('比對不到時誠實回報 unmatched，不假裝對到任何一站', () => {
    const res = matchTodayPhraseToStops('去海邊看日出吃早餐', SAMPLE_STOPS)
    expect(res.matched).toBe(false)
    expect(res.reason).toBe('none')
    expect(res.stopIndex).toBe(0)
    expect(res.stopId).toBeNull()
    expect(res.matchedSentence).toBeNull()
  })

  it('多件事站點不會把不同句子的零散字拼在一起假匹配', () => {
    // 「月度」「夜市」分別在 raw-0 的不同句裡，不可拼在一起當命中
    const res = matchTodayPhraseToStops('月度夜市音樂會', SAMPLE_STOPS)
    expect(res.matched).toBe(false)
  })

  it('空短句或空站點清單安全回傳 unmatched', () => {
    expect(matchTodayPhraseToStops('', SAMPLE_STOPS).matched).toBe(false)
    expect(matchTodayPhraseToStops('和朋友吃蚵仔煎', []).matched).toBe(false)
  })

  it('splitStopSentences 與 extractStopUnits 正確拆出多句單元', () => {
    expect(splitStopSentences('第一件事。第二件事；第三件事！')).toEqual([
      '第一件事。',
      '第二件事；',
      '第三件事！',
    ])
    const units = extractStopUnits(SAMPLE_STOPS[4]!)
    expect(units).toHaveLength(2)
    expect(units[0]?.sayIndex).toBe(0)
    expect(units[1]?.sayIndex).toBe(1)
  })

  it('canonicalSeaTimeHash 與 isSeaHash 正確保留今日短句參數 ?ph=', () => {
    const withStop = '#time/day/2026-08-10/raw-0?ph=' + encodeURIComponent('腳本推至3.2.0')
    expect(canonicalSeaTimeHash(withStop)).toBe(withStop)
    expect(isSeaHash(withStop)).toBe(true)

    const withoutStop = '#time/day/2026-08-10?ph=' + encodeURIComponent('星象儀面板上線')
    expect(canonicalSeaTimeHash(withoutStop)).toBe(withoutStop)
    expect(isSeaHash(withoutStop)).toBe(true)
  })
})
