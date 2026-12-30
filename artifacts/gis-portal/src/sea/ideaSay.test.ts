import { describe, expect, it } from 'vitest'
import { ideaPending, ideaSays } from './ideaSay.js'

const says = (st: string | undefined, b = 'open') => ideaSays({ id: 'IDEA-0001', t: '把陽台改成小菜園', st, b })

describe('想法狀態：點了填進 HERMES 輸入框的話', () => {
  it('還沒做的：做完了排最前，句子是知識庫認得的那種', () => {
    expect(says('new').map((x) => x.label)).toEqual(['做完了', '開始做', '先擱著'])
    expect(says('new')[0]!.text).toBe('💡✅ IDEA-0001「把陽台改成小菜園」已完成\n（請照想法庫格式寫進今天的日記）')
    expect(says('new').map((x) => x.text.split(' ')[0])).toEqual(['💡✅', '💡🚀', '💡🗄️'])
  })
  it('正在做的可以退回，做成、擱著、放下的只能重新拿出來', () => {
    expect(says('doing').map((x) => x.label)).toEqual(['做完了', '先不急', '先擱著'])
    for (const st of ['done', 'shelved', 'dropped', 'absorbed']) expect(says(st).map((x) => x.label)).toEqual(['重新拿出來'])
  })
  it('清單旁要不要放按鈕看真正的狀態，不看大概結果', () => {
    expect(ideaPending({ id: 'a', t: 'a', st: 'new', b: 'land' })).toBe(true)
    expect(ideaPending({ id: 'a', t: 'a', st: 'done', b: 'open' })).toBe(false)
  })
  it('想法庫讀不到、只有大概結果時照結果猜', () => {
    expect(says(undefined, 'land').map((x) => x.k)).toEqual(['reopen'])
    expect(says(undefined).map((x) => x.k)).toEqual(['done', 'focus', 'archive'])
  })
})
