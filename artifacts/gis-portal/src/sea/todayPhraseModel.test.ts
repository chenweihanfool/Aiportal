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

  it('複合數字可拆段比對（≥2 位），版本號不可拆開，日期段不當強證據', () => {
    const stops: SeaPeriodStop[] = [
      {
        id: 'raw-0',
        chapter: '讀原文',
        title: '當日總結',
        d: '2026-08-11',
        say: [
          '下午完成步道巡檢，已檢 240/260 處標牌。',
          '晚上將觀測站推至 4.1.0，並在 11/25 預約牙醫。',
        ],
      },
    ]
    // 複合數字 240/260 的段 240 可命中「推進240處」
    const hitComposite = matchTodayPhraseToStops('步道推進240處', stops)
    expect(hitComposite.matched).toBe(true)
    expect(hitComposite.matchedSentence).toContain('240/260')

    // 版本號 4.1.0 不可拆成 4 / 1 / 0 亂配
    expect(matchTodayPhraseToStops('買4顆蘋果', stops).matched).toBe(false)
    expect(matchTodayPhraseToStops('推至4.2.0', stops).matched).toBe(false)

    // 日期 11/25 的段（11、25）不可當強證據單獨命中不相干短句
    expect(matchTodayPhraseToStops('25元買飲料', stops).matched).toBe(false)
    expect(matchTodayPhraseToStops('11點吃宵夜', stops).matched).toBe(false)
  })

  it('短英文詞或當天到處出現的詞不可單獨構成命中，且帶版本號未命中時應降權', () => {
    const stops: SeaPeriodStop[] = [
      {
        id: 'slot-0',
        chapter: '這一天',
        title: '早上・系統',
        d: '2026-08-12',
        say: ['用 AI 整理週報，交給 NOVA 排程'],
      },
      {
        id: 'slot-1',
        chapter: '這一天',
        title: '下午・系統',
        d: '2026-08-12',
        say: ['檢視 PR 並更新 APP 設定，交給 NOVA 測試'],
      },
      {
        id: 'slot-2',
        chapter: '這一天',
        title: '晚上・系統',
        d: '2026-08-12',
        say: ['由 NOVA 把氣象頁推到 5.2.0'],
      },
    ]

    // 短英文詞（AI、PR、APP）沒有其他實義字佐證不可單獨命中
    expect(matchTodayPhraseToStops('AI', stops).matched).toBe(false)
    expect(matchTodayPhraseToStops('AI畫新漫畫', stops).matched).toBe(false)
    expect(matchTodayPhraseToStops('APP閃退維修', stops).matched).toBe(false)
    expect(matchTodayPhraseToStops('PR全部退回', stops).matched).toBe(false)

    // 當天到處出現的長英文詞（NOVA 出現在全部 3 站）不可單獨命中無關短句
    expect(matchTodayPhraseToStops('NOVA訂機票', stops).matched).toBe(false)

    // 有其他實義字佐證時仍能正常命中
    const hitAi = matchTodayPhraseToStops('用AI整理週報', stops)
    expect(hitAi.matched).toBe(true)
    expect(hitAi.stopId).toBe('slot-0')

    // 短句帶版本號而候選沒有該版本號時降權，不誤配到不相干的 AI / NOVA 句子
    expect(matchTodayPhraseToStops('AI推至9.0.0', stops).matched).toBe(false)
    expect(matchTodayPhraseToStops('NOVA推至9.0.0', stops).matched).toBe(false)

    // 版本號相符時可精準命中
    const hitVer = matchTodayPhraseToStops('氣象頁推至5.2.0', stops)
    expect(hitVer.matched).toBe(true)
    expect(hitVer.stopId).toBe('slot-2')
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

  it('兩字母加三位以上數字的代號（案號）單獨也對得到', () => {
    const r = matchTodayPhraseToStops('ZX0427', [
      { ...SAMPLE_STOPS[0]!, id: 'slot-0', title: '整理書櫃', say: ['整理書櫃'] },
      { ...SAMPLE_STOPS[0]!, id: 'slot-1', title: 'ZX0427 放樣', say: ['ZX0427 現場放樣'] },
    ])
    expect(r.stopId).toBe('slot-1')
  })
})
