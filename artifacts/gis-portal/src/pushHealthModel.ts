// 入口網推送健康的純計算模組（給 PushHealthPanel、MeridianShell、DesktopBoard 共用）。
// 名稱與頁面分組的唯一來源在後端（GET /api/hermes-status 補上 label／page）；
// 這裡只留舊回應的保底對照，不在前端自己維護資料清單。
import type { PusherHealth } from './boardApi'

/** 頁面分組順序（對齊樣品 G，「其他」放最後）。 */
export const PAGE_ORDER = ['一片海', '知識', '想法', '心得', '時間', '生活', '工作', '系統', '其他'] as const

/** 每種資料真正看得到的地方：[按鈕上的頁名, 網址]。依資料、不依群組；沒有單一頁面看得到的不列，畫面只寫影響哪一頁。 */
export const FEED_DEST: Readonly<Record<string, readonly [string, string]>> = {
  'feed-sea-world': ['一片海', '#'], 'feed-case-judgments': ['業務', '#isles'],
  'hermes-trips': ['台灣', '#sea/trips'], 'hermes-places': ['台灣', '#sea/trips'],
  'feed-topics': ['做法', '#isles'], 'feed-way-steps': ['業務', '#isles'], 'feed-idea-ties': ['想法', '#sea/ideas'], 'feed-kb-arch-stats': ['知識怎麼流', '#sea/tower/~flow'],
  'hermes-ideas': ['想法', '#sea/ideas'], 'feed-idea-map': ['想法', '#sea/ideas'],
  'feed-idea-collisions': ['想法', '#sea/ideas'], 'feed-thought-context': ['想法', '#sea/ideas'],
  'feed-insight-principles': ['心得', '#sea/heart'], 'feed-insight-views': ['心得', '#sea/heart'], 'feed-insight-weave': ['心得', '#sea/heart'], 'feed-insight-ties': ['心得', '#sea/heart'],
  'feed-hermes-reports': ['往前', '#sea/ahead/report'], 'feed-topic-nudges': ['今天', '#'],
  'hermes-timeline': ['日子', '#time/day'],
  'feed-works': ['台灣', '#sea/trips'], 'feed-goal-ai': ['目標', '#sea/sun'], 'feed-big-spend': ['開銷', '#sea/spend'],
  'feed-vikunja-gantt': ['往前', '#sea/ahead'], 'feed-calendar-today': ['往前', '#sea/ahead'], 'feed-tasks-done': ['日子', '#time/week'], 'feed-companion': ['人', '#sea/people'], 'feed-repo-tree': ['倉庫', '#sea/tower/~repos'], 'feed-gemini-usage': ['燈油', '#sea/tower/~oil'],
}

/** 舊版後端還沒補 label 時的保底對照（新版一律優先用後端回傳的 row.label）。 */
export const FEED_LABEL: Record<string, string> = {
  'hermes-graph': '關係圖',
  'hermes-doc': '事件內文',
  'hermes-status': '主機狀態',
  'hermes-activity': '近期活動',
  'hermes-pipeline': '管線狀態',
  'social-index': '關係分數',
  'mind-engagement': '心智紀錄',
  'hermes-timeline': '日週月報',
  'hermes-trips': '遊記',
  'hermes-places': '地點',
  'hermes-usage': '模型用量',
  'ollama-balance': '餘額',
  'hermes-ideas': '想法庫',
  'life-score': '知識庫健康',
}

/** 建立名稱查詢函式：優先用後端補上的 row.label，沒有才退回 FEED_LABEL 或代號原文。 */
export function feedLabelOf(rows: PusherHealth[] | null | undefined): (feed: string) => string {
  const byFeed = new Map<string, string>()
  for (const r of rows ?? []) {
    if (r.label) byFeed.set(r.feed, r.label)
  }
  return (feed: string) => byFeed.get(feed) ?? FEED_LABEL[feed] ?? feed
}

export function pusherSummary(
  rows: PusherHealth[] | null | undefined,
): { bad: number; total: number; level: 'ok' | 'warn' | 'crit' } | null {
  if (!rows || rows.length === 0) return null
  const bad = rows.filter((r) => r.level !== 'ok').length
  return { bad, total: rows.length, level: rows.some((r) => r.level === 'crit') ? 'crit' : bad ? 'warn' : 'ok' }
}

/** 相對時間（台灣白話），跟首頁 ageText 同門檻。 */
export function formatRelativeTime(tsMs: number, nowMs: number): string {
  const m = Math.max(0, Math.round((nowMs - tsMs) / 60_000))
  if (m < 1) return '剛剛'
  if (m < 60) return `${m} 分鐘前`
  if (m < 60 * 36) return `${Math.round(m / 60)} 小時前`
  return `${Math.round(m / 1440)} 天前`
}

function formatAgeMin(ageMin: number | null): string | null {
  if (ageMin === null || !Number.isFinite(ageMin)) return null
  const m = Math.max(0, Math.round(ageMin))
  if (m < 1) return '剛剛'
  if (m < 60) return `${m} 分鐘前`
  if (m < 60 * 36) return `${Math.round(m / 60)} 小時前`
  return `${Math.round(m / 1440)} 天前`
}

const ERROR_TRANSLATIONS: Array<[RegExp, string]> = [
  [/\bHTTP\s*400\b|\b400\s+Bad\s+Request\b/i, '入口網拒收：內容格式不符'],
  [/\bHTTP\s*40[13]\b|\b40[13]\s+(Unauthorized|Forbidden)\b/i, '入口網拒絕存取：驗證沒有通過'],
  [/\bHTTP\s*404\b|\b404\s+Not\s+Found\b/i, '入口網找不到對應的接收位置'],
  [/\bHTTP\s*409\b|\b409\s+Conflict\b/i, '資料版本和入口網目前的不一致'],
  [/\bHTTP\s*413\b/i, '資料太大，超過入口網接收上限'],
  [/\bHTTP\s*5\d\d\b/i, '入口網伺服器發生錯誤'],
  [/connection\s*refused|econnrefused/i, '連不上入口網伺服器'],
  [/timed?\s*out|timeout|etimedout/i, '送出資料時逾時，沒有收到回應'],
  [/connection\s*reset|econnreset|remotedisconnected/i, '傳送途中連線中斷'],
  [/\bHTTP\s*429\b/i, '入口網說送得太頻繁'],
  [/\bHTTP\s*4\d\d\b/i, '入口網沒有收下'],
  [/name or service not known|name resolution|enotfound|getaddrinfo|gaierror|errno -[235]\b/i, '找不到入口網位址，請檢查網路連線'],
]

/** 把英文技術錯誤翻成白話，並保留原文放 title；沒有訊息時給預設說明。 */
export function translateReason(
  reason: string | null | undefined,
  lastError: string | null | undefined,
): { text: string; raw: string | null } {
  const src = reason?.trim() || lastError?.trim() || ''
  if (!src) return { text: '超過預期時間沒有送達', raw: null }
  for (const [re, plain] of ERROR_TRANSLATIONS) {
    if (re.test(src)) return { text: plain, raw: src }
  }
  return { text: src, raw: null }
}

/** 只寫程式能確定的「該怎麼辦」：會自動重試／畫面仍是上次成功那份（附多久前）；不能確定就回 null。 */
export function buildActionHint(row: PusherHealth, nowMs: number): string | null {
  const okMs = row.lastOk ? Date.parse(row.lastOk) : NaN
  const failMs = row.lastFail ? Date.parse(row.lastFail) : NaN
  const failed = failMs > okMs || !Number.isFinite(okMs)
  const overdue = row.expectedEveryMin != null && nowMs - okMs > row.expectedEveryMin * 2 * 60_000
  // 準時送達：問題在內容（太久沒變、還沒判讀完…），重試幫不上忙，不寫
  if (!failed && !overdue) return null
  const ago = Number.isFinite(okMs)
    ? formatRelativeTime(okMs, nowMs)
    : row.lastOk
      ? formatAgeMin(row.ageMin)
      : null
  const willRetry = failed && row.expectedEveryMin != null && row.expectedEveryMin > 0
  if (ago && willRetry) return `會自動重試；畫面仍是上次成功那份（${ago}）`
  if (ago) return `畫面仍是上次成功那份（${ago}）`
  if (willRetry) return '尚未成功送達過，會自動重試'
  return null
}

/**
 * 這一輪有幾種內容更新：lastSent === lastOk 且 lastChange 在參考時間最後 15 分鐘內。
 * 舊版 pusher 沒帶 lastChange／lastSent，或沒有參考時間時回 null（呼叫端省略那半句，不編數字）。
 */
export function countUpdatedThisRound(rows: PusherHealth[], refMs: number | null): number | null {
  if (refMs === null || !Number.isFinite(refMs)) return null
  const hasNewFields = rows.some((r) => r.lastChange !== undefined || r.lastSent !== undefined)
  if (!hasNewFields) return null
  const WINDOW_MS = 15 * 60_000
  let count = 0
  for (const r of rows) {
    if (!r.lastSent || !r.lastOk || r.lastSent !== r.lastOk) continue
    if (!r.lastChange) continue
    const changeMs = Date.parse(r.lastChange)
    if (!Number.isFinite(changeMs)) continue
    if (refMs - changeMs <= WINDOW_MS && changeMs <= refMs + 60_000) count++
  }
  return count
}

export interface PushHealthIssue {
  feed: string
  label: string
  page: string
  /** 按了看得到這份資料的地方；沒有就 null */
  dest: { label: string; hash: string } | null
  level: 'warn' | 'crit'
  levelText: '異常' | '注意'
  reasonText: string
  reasonRaw: string | null
  actionHint: string | null
}

export interface PushHealthRowView {
  feed: string
  label: string
  level: 'ok' | 'warn' | 'crit'
  levelText: '正常' | '注意' | '異常'
  itemsText: string | null
  changeText: string
  checkedText: string
}

export interface PushHealthGroup {
  page: string
  rows: PushHealthRowView[]
  badCount: number
  worstLevel: 'ok' | 'warn' | 'crit'
  summaryText: string
}

export interface PushHealthView {
  headline: string
  subtitle: string
  issues: PushHealthIssue[]
  groups: PushHealthGroup[]
}

const LEVEL_TEXT: Record<'ok' | 'warn' | 'crit', '正常' | '注意' | '異常'> = {
  ok: '正常',
  warn: '注意',
  crit: '異常',
}

const PAGE_RANK = new Map<string, number>(PAGE_ORDER.map((p, i) => [p, i]))

export function buildPushHealthView(
  rows: PusherHealth[] | null | undefined,
  computedAt: string | null | undefined,
  nowMs: number,
  stale = false,
): PushHealthView | null {
  if (!rows || rows.length === 0) return null

  const labelOf = feedLabelOf(rows)
  const parsedComputed = computedAt ? Date.parse(computedAt) : NaN
  const refMs = Number.isFinite(parsedComputed) ? parsedComputed : null

  // 有事清單：crit 在前、warn 在後
  const issues: PushHealthIssue[] = rows
    .filter((r): r is PusherHealth & { level: 'warn' | 'crit' } => r.level === 'warn' || r.level === 'crit')
    .sort((a, b) => (a.level === b.level ? 0 : a.level === 'crit' ? -1 : 1))
    .map((r) => {
      const page = r.page?.trim() || '其他'
      const reason = translateReason(r.reason, r.lastError)
      return {
        feed: r.feed,
        label: labelOf(r.feed),
        page,
        dest: FEED_DEST[r.feed] ? { label: FEED_DEST[r.feed]![0], hash: FEED_DEST[r.feed]![1] } : null,
        level: r.level,
        levelText: r.level === 'crit' ? '異常' : '注意',
        reasonText: reason.text,
        reasonRaw: reason.raw,
        actionHint: buildActionHint(r, nowMs),
      }
    })

  // 主機太久沒回報：手上這份狀況已經不能代表現在，不可說「都是最新的」
  const age = refMs !== null ? formatRelativeTime(refMs, nowMs) : null
  const headline = stale ? '主機太久沒有回報，現在的狀況不明' : issues.length > 0 ? `${issues.length} 件事要看一下` : '每一份都是最新的'

  const subParts: string[] = [`${rows.length} 種資料`]
  if (refMs !== null) subParts.push(`${formatRelativeTime(refMs, nowMs)}全部檢查過`)
  const updated = countUpdatedThisRound(rows, refMs)
  if (updated !== null) subParts.push(updated ? `這一輪有 ${updated} 種內容更新` : '這一輪內容都沒有變')
  const subtitle = stale ? `${rows.length} 種資料，下面是${age ? ` ${age}` : '上次'}的狀況` : subParts.join('，')

  // 依頁面分組
  const buckets = new Map<string, PusherHealth[]>()
  for (const r of rows) {
    const rawPage = r.page?.trim() || '其他'
    const page = PAGE_RANK.has(rawPage) ? rawPage : '其他'
    const list = buckets.get(page)
    if (list) list.push(r)
    else buckets.set(page, [r])
  }

  const groups: PushHealthGroup[] = [...buckets.entries()]
    .sort((a, b) => (PAGE_RANK.get(a[0]) ?? 99) - (PAGE_RANK.get(b[0]) ?? 99))
    .map(([page, list]) => {
      const badCount = list.filter((r) => r.level !== 'ok').length
      const worstLevel: 'ok' | 'warn' | 'crit' = list.some((r) => r.level === 'crit')
        ? 'crit'
        : badCount > 0
          ? 'warn'
          : 'ok'
      const rowViews: PushHealthRowView[] = list.map((r) => {
        const itemsText =
          r.items != null && Number.isFinite(r.items) ? `${Math.round(r.items).toLocaleString('en-US')} 筆` : null
        const changeMs = r.lastChange ? Date.parse(r.lastChange) : NaN
        const changeText = Number.isFinite(changeMs) ? `內容 ${formatRelativeTime(changeMs, nowMs)}變` : '沒有變動紀錄'
        const okMs = r.lastOk ? Date.parse(r.lastOk) : NaN
        const checkedAgo = Number.isFinite(okMs)
          ? formatRelativeTime(okMs, nowMs)
          : r.lastOk
            ? formatAgeMin(r.ageMin)
            : null
        const checkedText = checkedAgo ? `${checkedAgo}確認過` : '還沒確認過'
        return {
          feed: r.feed,
          label: labelOf(r.feed),
          level: r.level,
          levelText: LEVEL_TEXT[r.level],
          itemsText,
          changeText,
          checkedText,
        }
      })
      return {
        page,
        rows: rowViews,
        badCount,
        worstLevel,
        summaryText: badCount > 0 ? `${badCount} 項要看` : `${list.length} 項正常`,
      }
    })

  return { headline, subtitle, issues, groups }
}
