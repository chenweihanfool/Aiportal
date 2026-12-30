import { describe, expect, it } from 'vitest'
// @ts-expect-error 海面引擎是純 JS
import { blocks, headOf, wrap } from './sea/readText.js'

const w = (s: string) => [...s].reduce((a, c) => a + (c.charCodeAt(0) < 256 ? 0.55 : 1), 0)
const bare = (s: string) => s.replace(/[\s（）()、；，。：:]/g, '')
const LONG = '新增 3 個來源（甲地段圖根測量外業觀測資料表（彙整表：主站×測站縱橫坐標、PDOP）、乙鎮丙段（AB0001）圖根測量成果 V2（點位分布圖、坐標成果表）、丁地段圖根測量主站坐標表）；條目 +22'

describe('長句排成讀得下去的樣子', () => {
  it('一串來源一項一行，括號細節退到下一行，內容一個字都不少', () => {
    const b = blocks(LONG) as Array<{ k: string; t: string }>
    expect(b.map((x) => x.k)).toEqual(['p', 'li', 'sub', 'li', 'sub', 'li', 'p'])
    expect(b[3]!.t).toBe('乙鎮丙段（AB0001）圖根測量成果 V2')
    expect(bare(b.map((x) => x.t).join(''))).toBe(bare(LONG))
  })
  it('短的列舉、一般句子照原樣', () => {
    for (const s of ['欄位：點名、縱坐標、橫坐標、高程', '先核對點號、高程與坐標，再算較差；超過 2 公分就重測。']) expect(blocks(s)).toEqual([{ k: 'p', t: s }])
    expect(blocks('')).toEqual([])
  })
  it('括號沒收尾（上游截斷）也不漏字', () => {
    const s = LONG.slice(0, 60); expect(bare(blocks(s).map((x: { t: string }) => x.t).join(''))).toBe(bare(s))
  })
  it('標題：短的不動；長的停在第一個停頓；書名後的括號退到下面', () => {
    expect(headOf('標準從一萬改成兩萬')).toEqual(['標準從一萬改成兩萬', ''])
    expect(headOf(`第 1 版：${LONG}`)).toEqual(['第 1 版', LONG])
    expect(headOf('乙鎮丙段（AB0001）圖根測量成果 V2（點位分布圖、外業觀測資料表、坐標成果表）')).toEqual(['乙鎮丙段（AB0001）圖根測量成果 V2', '點位分布圖、外業觀測資料表、坐標成果表'])
  })
  it('斷行：不超寬、行首沒有標點、不拆數字與單位、不留孤字', () => {
    const s = '出坐標成果表，備註欄標「較差>=2cm」或單次觀測；第 12 個點要在 30 天內重測，超過就記下來，不要自己平均掉。'
    for (let m = 8; m < 30; m++) {
      const L = wrap(s, m, w) as string[]
      expect(L.join('').replace(/\s/g, '')).toBe(s.replace(/\s/g, ''))
      for (const l of L) { expect(w(l)).toBeLessThanOrEqual(m); expect(l).not.toMatch(/^[，。、；：」）]/) }
      if (m > 12) expect(L.some((l) => /12$|30$|>=$/.test(l))).toBe(false)
    }
  })
  it('比一行還長的英文字會硬切，不會卡住', () => { expect((wrap('a'.repeat(80), 10, w) as string[]).join('')).toBe('a'.repeat(80)) })
})
