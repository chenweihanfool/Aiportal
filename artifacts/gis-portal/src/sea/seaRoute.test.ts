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

  it('東西與地方（第四批）', () => {
    for (const [from, to] of [
      ['#dossier', '#sea/cases'], ['#past/dossier', '#sea/cases'], ['#dossier/case/%E7%94%B2%E6%A1%88', '#sea/cases/%E7%94%B2%E6%A1%88'], ['#crew/person/阿明', `#sea/people/${encodeURIComponent('阿明')}`],
      ['#thing/case/a%20b', '#sea/cases/a%20b'], ['#knowledge', '#sea/stars'], ['#knowledge/t1', '#sea/stars/t1'], ['#reports', '#sea/reports'], ['#past/reports', '#sea/reports'],
      ['#year', '#sea/year'], ['#year/2026', '#sea/year/2026'], ['#future', '#sea/sun'], ['#goal/G-01', '#sea/sun/G-01'],
    ] as const) {
      expect(canonicalSeaPlaceHash(from), from).toBe(to)
      expect(isSeaHash(from), from).toBe(true)
      expect(canonicalSeaPlaceHash(to), to).toBeNull()
    }
  })

  it('不屬於海上的其他頁不誤轉', () => {
    for (const h of ['#repos', '#architecture', '#dossier/event/E1', '#dossier/object/x', '#knowledge/t1?full', '#dossier/case/a?full', '#goal/G-01?full', '#year/1999']) {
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
    ['#sea/people', '#dim/social'],
    ['#sea/people/%E9%98%BF%E6%98%8E%2FE1', '#dossier/person/%E9%98%BF%E6%98%8E'],
    ['#sea/cases', '#dossier'],
    ['#sea/cases/%E7%94%B2%E6%A1%88%2FE1', '#dossier/case/%E7%94%B2%E6%A1%88'],
    ['#sea/stars', '#knowledge'],
    ['#sea/stars/t1%2Fstep-0', '#knowledge/t1'],
    ['#sea/reports', '#past/reports'],
    ['#sea/reports/2026%2Fa.html', '#past/reports'],
    ['#sea/year', '#year'],
    ['#sea/year/2026-03', '#year/2026'],
    ['#sea/sun', '#goal'],
    ['#sea/sun/G-01%2Fev1', '#goal/G-01'],
  ]

  it('海開不了時落回對應舊頁，且舊頁可被 parseStage 接住、不會再次觸發 legacyOfSeaHash', () => {
    for (const [seaHash, oldHash] of fallbacks) {
      expect(legacyOfSeaHash(seaHash), seaHash).toBe(oldHash)
      expect(legacyOfSeaHash(oldHash), `no loop on ${oldHash}`).toBeNull()
      expect(parseStage(oldHash), `parseStage(${oldHash})`).not.toBeNull()
    }
  })
})
