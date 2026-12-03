// 一年前今天（4.5.0）：升級原本的「歷年今天」卡。找一年前那天（±3 天）的日記，卡上放一句摘錄、那天的事件與見過的人，
// 兩邊都有同一把尺的幸福指數時再加「當時 → 今天」。「看那天」開抽屜（DayPanel）。規格：~/.claude/pm/runs/onthisday-monthly/spec.md A。
import type { HhiHistoryPoint } from './boardApi'
import type { CompanionData } from './companion'
import { SCALE_SINCE } from './companion'
import { YEAR_AGO_OFFSETS, digestDiary, shiftDate, snippetOf, yearAgoDate, type DiaryDigest } from './diaryDigest'
import { RANK, cardKeyOf, type NowCard } from './nowCards'

const API_BASE = import.meta.env.BASE_URL ?? '/'

/** 那天的日記全文；404（沒有日記或還沒同步）回 null，其他失敗丟例外 */
export async function apiFetchDiary(pw: string, date: string, signal?: AbortSignal): Promise<string | null> {
  const r = await fetch(`${API_BASE}api/hermes-doc/diary/${encodeURIComponent(date)}`, { headers: { 'x-admin-password': pw }, signal })
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`Failed to fetch diary (${r.status})`)
  const j = (await r.json()) as { bodyMd?: unknown } | null
  return typeof j?.bodyMd === 'string' ? j.bodyMd : null
}

export interface YearAgoHit { date: string; offset: number; digest: DiaryDigest }

/** 依 YEAR_AGO_OFFSETS 順序找第一篇看得出事情的日記；都沒有回 null */
export async function findYearAgo(today: string, fetchDiary: (date: string) => Promise<string | null>): Promise<YearAgoHit | null> {
  const base = yearAgoDate(today)
  for (const offset of YEAR_AGO_OFFSETS) {
    const date = shiftDate(base, offset)
    const digest = digestDiary(await fetchDiary(date))
    if (digest.items.length > 0) return { date, offset, digest }
  }
  return null
}

/** 首頁用：今天的日期在 fetcher 外面綁好 */
export function yearAgoFetcher(today: string) {
  return (pw: string) => findYearAgo(today, (d) => apiFetchDiary(pw, d))
}

/** 同一把尺（SCALE_SINCE 之後、不是 legacy）的分數；沒有回 null */
export function comparableScore(history: readonly HhiHistoryPoint[], date: string): number | null {
  if (date < SCALE_SINCE) return null
  const h = history.find((p) => p.date.slice(0, 10) === date)
  if (!h || h.formula === 'legacy' || !Number.isFinite(h.displayedScore)) return null
  return Math.round(h.displayedScore)
}

export interface YearAgoInput {
  hit: YearAgoHit | null
  today: string
  history: readonly HhiHistoryPoint[]
  companion: CompanionData | null
}

/** 那天的事件標題（companion.onThisDay 同一天的） */
export function eventsOn(companion: CompanionData | null, date: string): string[] {
  return (companion?.onThisDay ?? []).filter((e) => e && e.date === date && typeof e.title === 'string').map((e) => e.title)
}

/** 那天互動過的人（companion.socialDays 只有近 120 天，一年前通常沒有） */
export function peopleOn(companion: CompanionData | null, date: string): string[] {
  return companion?.socialDays.find((d) => d.date === date)?.names ?? []
}

export function yearAgoCard({ hit, today, history, companion }: YearAgoInput): NowCard | null {
  if (!hit) return null
  const title = snippetOf(hit.digest.items)
  if (!title) return null
  const events = eventsOn(companion, hit.date)
  const people = peopleOn(companion, hit.date)
  const meta = [
    events.length > 0 ? `事件 ${events.length} 件` : null,
    people.length > 0 ? `見了 ${people.slice(0, 2).join('、')}${people.length > 2 ? ` 等 ${people.length} 人` : ''}` : null,
    `日記 ${hit.digest.items.length} 則`,
  ].filter((x): x is string => !!x)
  const lines = [`那天：${meta.join('・')}`]
  const then = comparableScore(history, hit.date)
  const now = comparableScore(history, today)
  if (then !== null && now !== null) {
    const d = now - then
    lines.push(`當時幸福指數 ${then} → 今天 ${now}（${d >= 0 ? '+' : ''}${d}）`)
  }
  return {
    key: cardKeyOf({ kind: 'onthisday', date: hit.date, title }),
    kind: 'onthisday', forDate: today, at: null,
    why: hit.offset === 0 ? `一年前的今天・${hit.date}` : `一年前的這幾天・${hit.date}`,
    title, lines, point: '', rank: RANK.onthisday, dayDate: hit.date,
  }
}
