import { describe, expect, it } from 'vitest'
import { YEAR_AGO_OFFSETS, digestDiary, md, shiftDate, snippetOf, yearAgoDate } from './diaryDigest'

const TANA = `
- Wed, 3 Dec 2025 #day
  - [範例連結Mon, 22 Jun ](tana:ExampleNode01)
  - 今天請半天假Wed, 3 Dec 2025, 08:09:20 #note
  - 早上去公園散步 順便買了早餐Wed, 3 Dec 2025, 15:22:15 #note
  - 下午去吃拉麵 吃飽到書店逛了一個小時再看了一場電影Wed, 3 Dec 2025, 15:23:16 #note
  - 今天請半天假Wed, 3 Dec 2025, 08:09:20 #note
  - **今日亮點**:
    - 上午散步、下午休閒，節奏輕鬆。
    - 📜 範例詩
`

const NEW = `# 2026-11-15

## 🤖 AI 處理區

### 02:05 **L5 圖譜編織 2026-11-15 班完成（本地 02:00）**
需歸檔：L5 圖譜編織 2026-11-15 班執行紀錄（日誌已寫入 pipeline/logs/L5-圖譜編織/2026-11-15.md）
### 12:26 **📥 中午和朋友聚餐（甲）**
- **事件**：中午和朋友在市區用餐。
需歸檔：中午聚餐（2026-11-15・甲）
### 13:15 需歸檔：辦公室印表機換新（乙）
### 18:09 💡✅ IDEA-0122「整理書櫃」已實行
### 18:30 💡✅ IDEA-0089 規劃下一次旅行 已實行
### 19:00 📥 美食口袋名單新增：範例火鍋店（某市） ![[附件/2026-11-21_範例.jpg]]
### 20:35 **L1 快掃完成（20:30 班）**
需歸檔：[[Cases/範例案|範例案]]第二批
`

describe('digestDiary', () => {
  it('Tana 格式：#note 行去掉時間戳、去重，今日亮點下一行當摘要', () => {
    const d = digestDiary(TANA)
    expect(d.items).toEqual([
      '今天請半天假',
      '早上去公園散步 順便買了早餐',
      '下午去吃拉麵 吃飽到書店逛了一個小時再看了一場電影',
    ])
    expect(d.highlight).toBe('上午散步、下午休閒，節奏輕鬆。')
  })

  it('2026 格式：需歸檔／📥／做完想法都算，管線執行紀錄不算；去掉嵌入圖與連結語法、日期括號只留人名', () => {
    const d = digestDiary(NEW)
    expect(d.items).toEqual([
      '中午和朋友聚餐（甲）',
      '中午聚餐（甲）',
      '辦公室印表機換新（乙）',
      '做完想法：整理書櫃',
      '做完想法：規劃下一次旅行',
      '美食口袋名單新增：範例火鍋店（某市）',
      '範例案第二批',
    ])
    expect(d.highlight).toBeNull()
  })

  it('空的、null、只有管線紀錄 → items 空', () => {
    expect(digestDiary(null).items).toEqual([])
    expect(digestDiary('').items).toEqual([])
    expect(digestDiary('### 10:30 **L1 快掃完成（10:30 班）**\n需歸檔：L5 圖譜編織執行紀錄').items).toEqual([])
  })

  it('一則太長截到 80 字', () => {
    const long = `${'字'.repeat(120)}Mon, 1 Dec 2025, 08:00:00 #note`
    expect(digestDiary(long).items[0]).toHaveLength(80)
  })
})

describe('snippetOf / yearAgoDate / shiftDate / md', () => {
  it('取最長的一則，≤60 字；沒有回 null', () => {
    expect(snippetOf(['短', '比較長的一則', '中等長'])).toBe('比較長的一則')
    expect(snippetOf([])).toBeNull()
    expect(snippetOf(['字'.repeat(90)])).toHaveLength(60)
  })
  it('一年前：一般日期、2/29 → 2/28', () => {
    expect(yearAgoDate('2026-12-03')).toBe('2025-12-03')
    expect(yearAgoDate('2028-02-29')).toBe('2027-02-28')
    expect(yearAgoDate('2026-01-01')).toBe('2025-01-01')
  })
  it('前後 3 天、同一天優先', () => {
    expect(YEAR_AGO_OFFSETS[0]).toBe(0)
    expect([...YEAR_AGO_OFFSETS].sort()).toEqual([-1, -2, -3, 0, 1, 2, 3].sort())
    expect(shiftDate('2025-03-01', -1)).toBe('2025-02-28')
    expect(shiftDate('2025-12-31', 1)).toBe('2026-01-01')
    expect(md('2026-11-07')).toBe('11/7')
  })
})
