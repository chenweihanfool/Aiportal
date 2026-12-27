import { describe, expect, it } from 'vitest'
import { canonicalSeaPlaceHash, isSeaHash, legacyOfSeaHash } from './seaRoute'
import { parseStage } from '../timeRulerModel'

describe('canonicalSeaPlaceHash（念頭與舊頁轉址）', () => {
  const cases: ReadonlyArray<readonly [string, string]> = [
    ['#ideas', '#sea/ideas'],
    ['#future/ideas', '#sea/ideas'],
    ['#ideas/all', '#sea/ideas'],
    ['#ideas/w/2026-12-21', '#sea/ideas'],
    ['#ideas/IDEA-0001', '#sea/ideas/IDEA-0001'],
    ['#ideas/X-0a1b2c01', '#sea/ideas/X-0a1b2c01'],
    ['#future/maybe', '#sea/ideas/maybe'],
    ['#ideas/maybe', '#sea/ideas/maybe'],
    ['#ideas/maybe/X-0a1b2c01', '#sea/ideas/X-0a1b2c01'],
    ['#thought', '#sea/ideas/how'],
    ['#past/thought', '#sea/ideas/how'],
    ['#past/views', '#sea/heart'],
    ['#past/islands', '#sea/heart'],
    ['#past/principles', '#sea/heart'],
    ['#past/principles/P1', '#sea/heart/P1'],
    ['#view/V1', '#sea/heart/V1'],
    ['#insight/INS-2026-12-20-a1b2c300', '#sea/heart/INS-2026-12-20-a1b2c300'],
    ['#food', '#sea/trips'],
    ['#food/nearby', '#sea/trips/nearby'],
    ['#trips/T1', '#sea/trips/trip-T1'],
    ['#dim/calm', '#sea/dims/calm'],
    ['#isle/aa/pier', '#isle/aa'],
  ]

  it('所有舊網址都能轉到海上的標準位置，且 isSeaHash 自動涵蓋', () => {
    for (const [from, to] of cases) {
      expect(canonicalSeaPlaceHash(from), from).toBe(to)
      expect(isSeaHash(from), `isSeaHash(${from})`).toBe(true)
      expect(isSeaHash(to), `isSeaHash(${to})`).toBe(true)
    }
  })

  it('不屬於海上的其他頁不誤轉', () => {
    for (const h of ['#dossier', '#knowledge/t1', '#repos', '#architecture', '#year/2026']) {
      expect(canonicalSeaPlaceHash(h), h).toBeNull()
      expect(isSeaHash(h), h).toBe(false)
    }
  })
})

describe('legacyOfSeaHash（反向退路且不無窮迴圈）', () => {
  const fallbacks: ReadonlyArray<readonly [string, string]> = [
    ['#sea/ideas', '#ideas'],
    ['#sea/ideas/open', '#ideas'],
    ['#sea/ideas/back', '#ideas'],
    ['#sea/ideas/maybe', '#future/maybe'],
    ['#sea/ideas/how', '#past/thought'],
    ['#sea/ideas/IDEA-0001', '#ideas/IDEA-0001'],
    ['#sea/ideas/X-0a1b2c01', '#ideas/maybe/X-0a1b2c01'],
    ['#sea/heart', '#past/islands'],
    ['#sea/heart/new', '#past/islands'],
    ['#sea/heart/bridge', '#past/islands'],
    ['#sea/heart/pull', '#past/islands'],
    ['#sea/heart/loose', '#past/islands'],
    ['#sea/heart/V1', '#view/V1'],
    ['#sea/heart/P1', '#past/principles/P1'],
    ['#sea/heart/INS-2026-12-20-a1b2c300', '#insight/INS-2026-12-20-a1b2c300'],
    ['#sea/heart/B-1', '#past/islands'],
    ['#sea/trips', '#dim/travel?map='],
    ['#sea/body', '#dim/fitness'],
  ]

  it('海開不了時落回對應舊頁，且舊頁可被 parseStage 接住、不會再次觸發 legacyOfSeaHash', () => {
    for (const [seaHash, oldHash] of fallbacks) {
      expect(legacyOfSeaHash(seaHash), seaHash).toBe(oldHash)
      expect(legacyOfSeaHash(oldHash), `no loop on ${oldHash}`).toBeNull()
      expect(parseStage(oldHash), `parseStage(${oldHash})`).not.toBeNull()
    }
  })
})
