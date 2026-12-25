import { describe, expect, it } from 'vitest'
import { BEAT_MAX, beatsOf, passageIn, passageOf } from './passageModel'

const DAY = `---
date: 2026-12-23
---
# 2026-12-23
## 🤖 AI 處理區
### 02:05 **L5 圖譜編織（總結班）**
人物 2 人：車子過保固後改去離家近的車廠。
### 10:45 🤖 Claude Code：入口網改版
- 換了新首頁。
### 17:17 需歸檔：小白定保（虛構保修場）
下午開小白去虛構保修場做定保，工錢只收 1000 元。

（備註：與任務 #1 相同，請勿重複建案。）
### 17:18 需歸檔：小白定保（虛構保修場）— 以後也來這家
使用者說：看來下次車子過保固後也來這家就好，離家近。（目前在保固內。）
來源：某個頻道
### 21:22 L2 事人正規化引擎完成
車子過保固後保養改去離家近的虛構保修場。
`
describe('從整天的日記取出一段', () => {
  const p = passageIn(DAY, { words: ['車子過保固後，保養改去離家近的虛構保修場。', '看來下次車子過保固後也來這家就好，離家近。'], time: '17:18' })!
  it('從對的那一段開始，後面接同一件事的另一則', () => {
    expect(p.parts).toEqual([{ label: '17:18 以後也來這家', at: 0 }, { label: '17:17 小白定保（虛構保修場）', at: 2 }])
    expect(p.beats[0]!.text).toBe('看來下次車子過保固後也來這家就好，離家近。')
  })
  it('不夾別件事、管線紀錄、寫給代理看的行', () => {
    const all = p.beats.map((b) => b.text).join('')
    for (const x of ['人物 2 人', '新首頁', '請勿重複', '來源', '使用者說']) expect(all).not.toContain(x)
  })
  it('沒有時刻也找得到；對不到回 null，不拿整天充數', () => {
    expect(passageIn(DAY, { words: ['入口網換了新首頁'] })!.beats).toHaveLength(1)
    expect(passageIn(DAY, { words: ['去海邊看夕陽吃冰'] })).toBeNull()
    expect(passageIn(DAY, { words: ['去海邊看夕陽吃冰'], time: '09:00' })).toBeNull()
    expect(passageIn('### 09:10 晚餐\n吃了一碗虛構的牛肉麵。', { words: ['先保住早上，再談效率'], time: '09:10' })).toBeNull()
    expect(passageIn('', { words: ['x'] })).toBeNull()
  })
  it('很長的一段只留最貼近的那幾句', () => {
    const md = `### 08:00 長長的紀錄\n${Array.from({ length: 40 }, (_, i) => `- 第${i}項是一件不相干的雜事需要記下來。`).join('\n')}\n- 紫色的風箏飛過了整座山頭。\n- 收工。`
    const got = passageIn(md, { words: ['紫色風箏飛過山頭'] })!.beats.map((b) => b.text)
    expect(got.length).toBeLessThanOrEqual(12)
    expect(got.join('')).toContain('紫色的風箏')
  })
})
describe('拆成一句一句', () => {
  it('每句都放得下，字一個都不少', () => {
    const s = '這是一段沒有句號但是有很多逗號的長文字，裡面寫了 https://example.com/a/b/c 這種東西，也寫了很多很多很多很多很多很多很多很多很多很多很多很多很多很多很多很多很多很多很多很多字'
    const got = beatsOf(s)
    expect(got.every((x) => [...x].length <= BEAT_MAX)).toBe(true)
    expect(got.join('').replace(/\s/g, '')).toBe(s.replace(/\s/g, ''))
  })
  it('去掉記號、程式碼與表格線', () => {
    expect(beatsOf('- [x] **重點**是[[2026-11-23_某事|這個]]\n```\ncode\n```\n| 甲 | 乙 |\n|---|---|\n> 引用了一句話在這裡')).toEqual(['重點是這個', '甲，乙', '引用了一句話在這裡'])
  })
  it('單獨的標點、空內容不會出錯', () => { expect(beatsOf('。。。\n\n---\n')).toEqual(['。。。']); expect(passageOf('')).toBeNull() })
})
it('整份文件照章節排，歸檔欄位不放', () => {
  const p = passageOf('# 標題\n\n發生了一件事。\n\n## 相關人物\n- 甲\n\n## 怎麼做\n先量一次再說。\n\n## 來源\n- 日記')!
  expect(p.parts.map((x) => x.label)).toEqual(['標題', '怎麼做'])
})
