import { describe, expect, it } from 'vitest'
import type { PusherHealth } from './boardApi'
import { routeLabel } from './navBack'
import { isSeaHash } from './sea/seaRoute'
import { parseStage } from './timeRulerModel'
import {
  buildActionHint,
  FEED_DEST,
  buildPushHealthView,
  countUpdatedThisRound,
  feedLabelOf,
  pusherSummary,
  translateReason,
} from './pushHealthModel'

const NOW = Date.parse('2026-12-25T10:02:00+08:00')
const COMPUTED = '2026-12-25T10:00:00+08:00'

function mkRow(over: Partial<PusherHealth> & { feed: string }): PusherHealth {
  return {
    path: '/api/feed/x',
    lastOk: '2026-12-25T10:00:00+08:00',
    lastFail: null,
    lastError: null,
    ageMin: 2,
    expectedEveryMin: 10,
    bytes: 1024,
    okCount: 10,
    failCount: 0,
    level: 'ok',
    ...over,
  }
}

describe('pusherSummary / feedLabelOf', () => {
  it('空或 null 回 null；有 crit 優先 crit、否則 warn、否則 ok', () => {
    expect(pusherSummary(null)).toBeNull()
    expect(pusherSummary([])).toBeNull()
    expect(pusherSummary([mkRow({ feed: 'a', level: 'ok' })])).toEqual({ bad: 0, total: 1, level: 'ok' })
    expect(pusherSummary([mkRow({ feed: 'a', level: 'ok' }), mkRow({ feed: 'b', level: 'warn' })])).toEqual({
      bad: 1,
      total: 2,
      level: 'warn',
    })
    expect(pusherSummary([mkRow({ feed: 'a', level: 'warn' }), mkRow({ feed: 'b', level: 'crit' })])).toEqual({
      bad: 2,
      total: 2,
      level: 'crit',
    })
  })

  it('feedLabelOf 優先使用後端補上的 label，沒有才退回預設或原代號', () => {
    const labelOf = feedLabelOf([
      mkRow({ feed: 'feed-topics', label: '主題頁' }),
      mkRow({ feed: 'hermes-graph' }),
      mkRow({ feed: 'unknown-feed' }),
    ])
    expect(labelOf('feed-topics')).toBe('主題頁')
    expect(labelOf('hermes-graph')).toBe('關係圖')
    expect(labelOf('unknown-feed')).toBe('unknown-feed')
  })
})

describe('translateReason', () => {
  it('沒有 reason 與 lastError 時給預設白話', () => {
    expect(translateReason(null, null)).toEqual({ text: '超過預期時間沒有送達', raw: null })
  })

  it('英文技術錯誤翻成白話，原文保留在 raw', () => {
    expect(translateReason(null, 'HTTP 400 Bad Request: schema mismatch')).toEqual({
      text: '入口網拒收：內容格式不符',
      raw: 'HTTP 400 Bad Request: schema mismatch',
    })
    expect(translateReason(null, 'HTTP 403 Forbidden').text).toBe('入口網拒絕存取：驗證沒有通過')
    expect(translateReason(null, 'HTTP 502 Bad Gateway').text).toBe('入口網伺服器發生錯誤')
    expect(translateReason(null, 'Connection refused').text).toBe('連不上入口網伺服器')
    expect(translateReason(null, 'Read timeout after 15s').text).toBe('送出資料時逾時，沒有收到回應')
  })

  it('reason 優先於 lastError；中文白話原樣呈現', () => {
    expect(translateReason('昨晚還有 8 則事件沒判讀完', 'HTTP 500')).toEqual({
      text: '昨晚還有 8 則事件沒判讀完',
      raw: null,
    })
  })
})

describe('buildActionHint', () => {
  it('只寫程式能確定的事實', () => {
    const withSchedule = mkRow({ feed: 'a', lastOk: '2026-12-25T07:02:00+08:00', expectedEveryMin: 10 })
    expect(buildActionHint(withSchedule, NOW)).toBe('畫面仍是上次成功那份（3 小時前）') // 停推：不知道會不會再跑，不寫會重試

    const onChangeOnly = mkRow({ feed: 'b', lastOk: '2026-12-25T07:02:00+08:00', expectedEveryMin: null })
    expect(buildActionHint(onChangeOnly, NOW)).toBeNull() // 有變動才送的資料，最後一次有送達就沒事可做
    expect(buildActionHint({ ...onChangeOnly, lastFail: '2026-12-25T08:00:00+08:00' }, NOW)).toBe('畫面仍是上次成功那份（3 小時前）')

    const neverOkNoSchedule = mkRow({ feed: 'c', lastOk: null, ageMin: null, expectedEveryMin: null })
    expect(buildActionHint(neverOkNoSchedule, NOW)).toBeNull()
  })
})

describe('countUpdatedThisRound', () => {
  it('舊版 pusher 沒帶新欄位時回 null（不編數字）', () => {
    expect(countUpdatedThisRound([mkRow({ feed: 'a' })], Date.parse(COMPUTED))).toBeNull()
  })

  it('只計入 lastSent === lastOk 且 lastChange 在最後 15 分鐘內的列', () => {
    const rows = [
      // 符合：剛送且 5 分鐘前變動
      mkRow({
        feed: 'a',
        lastOk: '2026-12-25T10:00:00+08:00',
        lastSent: '2026-12-25T10:00:00+08:00',
        lastChange: '2026-12-25T09:55:00+08:00',
      }),
      // 不符：只確認沒重送（lastSent !== lastOk）
      mkRow({
        feed: 'b',
        lastOk: '2026-12-25T10:00:00+08:00',
        lastSent: '2026-12-25T09:00:00+08:00',
        lastChange: '2026-12-25T09:58:00+08:00',
      }),
      // 不符：lastChange 超過 15 分鐘前
      mkRow({
        feed: 'c',
        lastOk: '2026-12-25T10:00:00+08:00',
        lastSent: '2026-12-25T10:00:00+08:00',
        lastChange: '2026-12-25T09:30:00+08:00',
      }),
    ]
    expect(countUpdatedThisRound(rows, Date.parse(COMPUTED))).toBe(1)
  })
})

describe('buildPushHealthView', () => {
  it('pushers 為 null 或空陣列時回 null', () => {
    expect(buildPushHealthView(null, COMPUTED, NOW)).toBeNull()
    expect(buildPushHealthView([], COMPUTED, NOW)).toBeNull()
  })

  it('全正常時顯示「每一份都是最新的」並依頁面順序分組', () => {
    const rows = [
      mkRow({
        feed: 'hermes-status',
        label: '主機狀態',
        page: '系統',
        lastOk: COMPUTED,
        lastSent: COMPUTED,
        lastChange: '2026-12-25T09:59:00+08:00',
        items: null,
      }),
      mkRow({
        feed: 'feed-sea-world',
        label: '海圖',
        page: '一片海',
        lastOk: COMPUTED,
        lastSent: '2026-12-25T08:00:00+08:00',
        lastChange: '2026-12-24T22:00:00+08:00',
        items: 412,
      }),
      mkRow({
        feed: 'mystery-feed',
        label: 'mystery-feed',
        page: '其他',
        lastOk: COMPUTED,
        // 舊 pusher 沒有 lastChange
      }),
    ]
    const v = buildPushHealthView(rows, COMPUTED, NOW)!
    expect(v.headline).toBe('每一份都是最新的')
    expect(v.subtitle).toBe('3 種資料，2 分鐘前全部檢查過，這一輪有 1 種內容更新')
    expect(v.issues).toEqual([])
    expect(v.groups.map((g) => g.page)).toEqual(['一片海', '系統', '其他'])
    expect(v.groups[0]!.summaryText).toBe('1 項正常')
    expect(v.groups[0]!.rows[0]).toMatchObject({
      label: '海圖',
      itemsText: '412 筆',
      changeText: '內容 12 小時前變',
      checkedText: '2 分鐘前確認過',
    })
    // 沒有 lastChange 絕不可寫成剛變
    expect(v.groups[2]!.rows[0]!.changeText).toBe('沒有變動紀錄')
  })

  it('有事時 crit 排在 warn 前面，且舊版沒有新欄位時省略「這一輪更新」', () => {
    const rows = [
      mkRow({ feed: 'feed-sea-world', label: '海圖', page: '一片海', level: 'warn', lastError: 'Connection refused' }),
      mkRow({ feed: 'feed-topics', label: '主題頁', page: '知識', level: 'crit', lastError: 'HTTP 400 Bad Request' }),
    ]
    const v = buildPushHealthView(rows, COMPUTED, NOW)!
    expect(v.headline).toBe('2 件事要看一下')
    expect(v.subtitle).toBe('2 種資料，2 分鐘前全部檢查過')
    expect(v.issues.map((i) => [i.level, i.label, i.page, i.reasonText, i.reasonRaw])).toEqual([
      ['crit', '主題頁', '知識', '入口網拒收：內容格式不符', 'HTTP 400 Bad Request'],
      ['warn', '海圖', '一片海', '連不上入口網伺服器', 'Connection refused'],
    ])
    expect(v.groups.find((g) => g.page === '知識')?.summaryText).toBe('1 項要看')
  })
})

describe('不誤導', () => {
  const row = { feed: 'x', level: 'warn', path: null, lastOk: '2026-01-02T00:00:00Z', lastFail: null, lastError: null, ageMin: 1, expectedEveryMin: 10, bytes: null, okCount: 1, failCount: 0 } as never
  it('原因裡的筆數不會被當成錯誤碼', () => {
    expect(translateReason('筆數從 500 變 413', null).text).toBe('筆數從 500 變 413')
  })
  it('有送達、只是內容有狀況時不寫會自動重試', () => {
    expect(buildActionHint(row, Date.parse('2026-01-02T00:05:00Z'))).toBeNull()
    expect(buildActionHint({ ...(row as object), lastFail: '2026-01-02T00:30:00Z' } as never, Date.parse('2026-01-02T01:00:00Z'))).toContain('會自動重試')
  })
  it('主機停更時不說都是最新的', () => {
    const v = buildPushHealthView([{ ...(row as object), level: 'ok' } as never], '2026-01-02T00:00:00Z', Date.parse('2026-01-04T00:00:00Z'), true)
    expect(v?.headline).toContain('太久沒有回報')
    expect(v?.subtitle).toBe('1 種資料，下面是 2 天前的狀況')
  })
  it('找不到網址、被限流也翻成白話', () => {
    expect(translateReason(null, 'URLError <urlopen error [Errno -3] Temporary failure in name resolution>').text).toContain('找不到入口網位址')
    expect(translateReason(null, 'HTTP 429').text).toBe('入口網說送得太頻繁')
    expect(translateReason(null, 'HTTP 422').text).toBe('入口網沒有收下')
  })
  it('「看某頁」帶到真的存在的頁；沒有單一頁面看得到的不給按鈕', () => {
    for (const [feed, [name, hash]] of Object.entries(FEED_DEST)) {
      if (hash === '#') continue
      expect(routeLabel(hash), feed).not.toBe('上一頁')
      expect(hash === '#future' || isSeaHash(hash) || parseStage(hash)?.page === 'life', `${feed} ${name} ${hash}`).toBe(true)
    }
    expect(FEED_DEST['hermes-trips']).toEqual(['台灣', '#sea/trips'])
    expect(FEED_DEST['hermes-places']).toEqual(['台灣', '#sea/trips'])
    expect(FEED_DEST['feed-works']).toEqual(['台灣', '#sea/trips'])
    expect(FEED_DEST['feed-companion']).toEqual(['人', '#sea/people'])
    expect(FEED_DEST['hermes-ideas']).toEqual(['想法', '#sea/ideas'])
    expect(FEED_DEST['feed-idea-map']).toEqual(['想法', '#sea/ideas'])
    expect(FEED_DEST['feed-idea-collisions']).toEqual(['想法', '#sea/ideas'])
    expect(FEED_DEST['feed-thought-context']).toEqual(['想法', '#sea/ideas'])
    expect(FEED_DEST['feed-insight-principles']).toEqual(['心得', '#sea/heart'])
    expect(FEED_DEST['feed-insight-views']).toEqual(['心得', '#sea/heart'])
    expect(FEED_DEST['feed-insight-weave']).toEqual(['心得', '#sea/heart'])
    expect(FEED_DEST['feed-hermes-reports']).toEqual(['往前', '#sea/ahead/report'])
    expect(FEED_DEST['feed-topic-nudges']).toEqual(['今天', '#'])
    const v = buildPushHealthView([{ ...(row as object), feed: 'feed-templates', page: '知識' } as never, { ...(row as object), feed: 'feed-works', page: '生活' } as never], null, Date.now())
    expect(v?.issues.map((x) => x.dest?.hash ?? null)).toEqual([null, '#sea/trips'])
  })
})
