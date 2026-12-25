// 場景行（<!-- scene v1 ... -->）純函式解析與剝除測試：全虛構範例。
import { describe, expect, it } from 'vitest'
import { DAY_FORM, matchSceneHint, parseSceneHints, SCENE_FORM_MAP, stripSceneComments } from './sceneHints'

const SAMPLE_BODY = `### 📊 本週概覽
本週完成圖資定版並與承辦對齊欄位。

### 🗂️ 專案脈絡與轉折提煉
- **[[北段測繪案]]**：
  - 進展摘要：完成十八點複測並交出坐標成果包。
- **[[家裡旅遊規劃]]**：
  - 進展摘要：訂好車票與住宿，打包好週末出門的行李。

### 👥 人事協同與業務畫像
- **[[林承辦]]**：
  - 協同觀察：寄來確認信與附件，交代報帳與費用結算流程。

<!-- scene v1
物｜完成十八點複測並交出坐標成果包｜測量儀｜北段複測交件｜十八點複測完成並送出成果包。｜[[北段測繪案]]
物｜訂好車票與住宿，打包好週末出門｜行李｜週末行囊打包｜車票住宿定案，週末準備出發。｜
物｜寄來確認信與附件，交代報帳與費｜信｜承辦確認來信｜收到附件並核對費用結算方式。｜[[林承辦]]
物｜根本不在原文裡的捏造句子十二字以上｜車｜捏造標題｜捏造一句話。｜
物｜完成十八點複測並交出坐標成果包｜火箭｜不在表內形體｜這行應被忽略。｜
物｜完成十八點複測並交出坐標成果包｜書桌｜缺欄位測試｜
物｜完成十八點複測並交出坐標成果包｜錢｜｜空標題應忽略。｜
-->`

describe('sceneHints（報告尾端場景行解析）', () => {
  it('支援規格表全部 17 種形體，含新增的人、信、錢、行李', () => {
    expect(Object.keys(SCENE_FORM_MAP)).toEqual([
      '車', '測量儀', '會議桌', '書桌', '鷹架', '房子', '碗', '書', '樹', '醫藥', '手把', '帆船', '人', '信', '錢', '行李', '浮標',
    ])
    expect(DAY_FORM.person).toBe(25)
    expect(DAY_FORM.letter).toBe(26)
    expect(DAY_FORM.coin).toBe(27)
    expect(DAY_FORM.luggage).toBe(28)
  })

  it('正確解析有效行，並忽略對不到原文、缺欄、空欄、形體不在表內的行', () => {
    const hints = parseSceneHints(SAMPLE_BODY)
    expect(hints).toHaveLength(3)
    expect(hints[0]).toMatchObject({ form: 'survey', formId: DAY_FORM.survey, title: '北段複測交件', oneLine: '十八點複測完成並送出成果包。', link: '北段測繪案' })
    expect(hints[1]).toMatchObject({ form: 'luggage', formId: DAY_FORM.luggage, title: '週末行囊打包', link: null })
    expect(hints[2]).toMatchObject({ form: 'letter', formId: DAY_FORM.letter, title: '承辦確認來信', link: '林承辦' })
  })

  it('stripSceneComments 完全移除場景行，不留殘渣在原文中', () => {
    const stripped = stripSceneComments(SAMPLE_BODY)
    expect(stripped).not.toContain('scene v1')
    expect(stripped).not.toContain('北段複測交件')
    expect(stripped).toContain('完成十八點複測並交出坐標成果包')
  })

  it('matchSceneHint 可對回對應項目，對不到就回 null 退回關鍵字判斷', () => {
    const hints = parseSceneHints(SAMPLE_BODY)
    expect(matchSceneHint(hints, '完成十八點複測並交出坐標成果包。')?.form).toBe('survey')
    expect(matchSceneHint(hints, '寄來確認信與附件，交代報帳與費用結算流程。')?.form).toBe('letter')
    expect(matchSceneHint(hints, '另一件完全沒寫進場景行的事')).toBeNull()
  })

  it('舊報告沒有場景行時安全回傳空陣列', () => {
    expect(parseSceneHints('## 舊報告\n\n沒有任何註解。')).toEqual([])
    expect(stripSceneComments('## 舊報告\n\n沒有任何註解。')).toBe('## 舊報告\n\n沒有任何註解。')
  })
})
