import { describe, expect, it } from 'vitest'
import { canonicalSeaPlaceHash, isSeaHash } from './seaRoute'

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

  it('以前的每一頁都有海上的位置，帶 ?full 也一樣', () => {
    const e = encodeURIComponent
    for (const [from, to] of [
      ['#repos', '#sea/tower/~repos'], ['#architecture', '#sea/tower/~flow'], ['#dossier/event/E1', '#sea/event/E1'], ['#thing/event/E1', '#sea/event/E1'],
      ['#thing/diary/2026-12-01', '#time/day/2026-12-01'], ['#dossier/object/測站', `#sea/find/${e('測站')}`], ['#crew/object/x', '#sea/find/x'], ['#thing/concept/c1', '#sea/find/c1'],
      ['#thing/idea/IDEA-0001', '#sea/ideas/IDEA-0001'], ['#thing/insight/INS-1', '#sea/heart/INS-1'], ['#thing/trip/T1', '#sea/trips/trip-T1'], ['#thing/topic/t1', '#sea/stars/t1'],
      ['#knowledge/t1?full', '#sea/stars/t1'], ['#dossier/case/a?full', '#sea/cases/a'], ['#dossier/person/a?full', '#sea/people/a'], ['#goal/G-01?full', '#sea/sun/G-01'], ['#future?full', '#sea/sun'],
      ['#home', '#'], ['#legacy', '#'], ['#present', '#sea/dims'], ['#present/play', '#sea/trips'], ['#present/whatever', '#sea/dims'], ['#dim', '#sea/dims'], ['#past', '#time/day'], ['#past/whatever', '#time/day'], ['#graph', '#sea/cases'], ['#relations/x', '#sea/cases'], ['#crew', '#sea/cases'],
    ] as const) {
      expect(canonicalSeaPlaceHash(from), from).toBe(to)
      expect(isSeaHash(from), from).toBe(true)
      expect(to === '#' || isSeaHash(to), to).toBe(true)
    }
  })
  it('真的不認得的不收，由入口帶回今天', () => {
    for (const h of ['#year/1999', '#nope', '#repository']) { expect(canonicalSeaPlaceHash(h), h).toBeNull(); expect(isSeaHash(h), h).toBe(false) }
  })
})
