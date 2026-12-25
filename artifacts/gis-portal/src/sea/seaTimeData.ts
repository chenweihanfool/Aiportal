// 一片海第 1 批（時間）：把真實推送與時間軸 API（hermes-timeline、tasks-done、vikunja-gantt、calendar-today）
// 組裝成引擎要的 life.periods 與 life.plan。全部純函式，沿用 day.ts、period.ts、taskGanttModel.ts、pushTriggers.ts 解析。
import { parseDay } from '../dimscene/day'
import { parsePeriod, plainPeriodLabel, type PeriodChildInfo, type PeriodLevel } from '../dimscene/period'
import type { TasksDone } from '../milestones'
import { eachDay } from '../periodStats'
import { taipeiDate, taipeiHm, type CalendarFeed } from '../pushTriggers'
import { parseReportSections } from '../reportSections'
import { isSelf } from '../selfModel'
import { normalizeTaskDates, taskUrl, type GanttData } from '../taskGanttModel'
import type { TimelineDetail, TimelineItem, TimelineLevel } from '../timelineApi'
import type { SeaDoneToday, SeaLife, SeaPeriodItem, SeaPeriodStop, SeaPeriods, SeaPlan, SeaPlanEvent, SeaPlanTask, SeaVoyage, TimeLevel } from './seaData'
import { normalizePeriodKey } from './seaRoute'

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 86_400_000

/** 台北時區今天（YYYY-MM-DD） */
export function taipeiToday(nowMs = Date.now()): string {
  return taipeiDate(nowMs)
}

/** ISO 8601 週鍵（YYYY-Www）→ [週一, 週日]（正確處理跨年 ISO 週） */
export function isoWeekRange(weekKey: string): [string, string] | null {
  const m = /^(\d{4})-W(\d{2})$/i.exec(weekKey)
  if (!m) return null
  const year = Number(m[1]), week = Number(m[2])
  if (week < 1 || week > 53) return null
  // ISO 週 1 必含 1 月 4 日
  const jan4 = new Date(Date.UTC(year, 0, 4))
  const jan4Dow = jan4.getUTCDay() || 7 // 1=Mon..7=Sun
  const mon1 = jan4.getTime() - (jan4Dow - 1) * DAY_MS
  const startMs = mon1 + (week - 1) * 7 * DAY_MS
  const endMs = startMs + 6 * DAY_MS
  const start = new Date(startMs).toISOString().slice(0, 10)
  const end = new Date(endMs).toISOString().slice(0, 10)
  return [start, end]
}

/** 清理 markdown 語法，保留報告原句（不改寫） */
function cleanVerbatim(s: string): string {
  return s
    .replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2')
    .replace(/\*\*/g, '')
    .replace(/^[-*•]\s+/, '')
    .replace(/^>\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 依句號或換行把長段拆成最多 maxLines 句原句（不截斷原意） */
function splitVerbatimLines(text: string, maxLines = 4): string[] {
  const out: string[] = []
  for (const raw of text.split('\n')) {
    const clean = cleanVerbatim(raw)
    if (!clean) continue
    out.push(clean)
    if (out.length >= maxLines) break
  }
  return out
}

/** 把報告原文拆成「讀原文」各站：每段一至四句，不建立浮在海上的長文面板 */
export function buildRawSectionStops(bodyMd: string, dateHint: string): SeaPeriodStop[] {
  const trimmed = (bodyMd || '').trim()
  if (!trimmed) return []
  const { sections } = parseReportSections(trimmed)
  const stops: SeaPeriodStop[] = []
  if (sections.length > 0) {
    sections.forEach((sec, idx) => {
      const lines = sec.body
        .split('\n')
        .map((l) => cleanVerbatim(l))
        .filter((l) => l && !/^[-*_]{3,}$/.test(l))
      if (!lines.length) return
      // 每站最多 4 行，超過就分站，避免單一浮字過長
      for (let offset = 0; offset < lines.length; offset += 4) {
        const chunk = lines.slice(offset, offset + 4)
        const part = offset === 0 ? '' : `（續 ${Math.floor(offset / 4) + 1}）`
        stops.push({
          id: `raw-${idx}-${offset}`,
          chapter: '讀原文',
          title: `${sec.title || '原文'}${part}`,
          d: dateHint,
          say: chunk,
        })
      }
    })
  }
  if (stops.length > 0) return stops
  const plain = trimmed
    .split('\n')
    .map((l) => cleanVerbatim(l))
    .filter((l) => l && !/^[-*_]{3,}$/.test(l))
  for (let offset = 0; offset < plain.length; offset += 4) {
    stops.push({
      id: `raw-p-${offset}`,
      chapter: '讀原文',
      title: offset === 0 ? '報告原文' : `報告原文（續 ${Math.floor(offset / 4) + 1}）`,
      d: dateHint,
      say: plain.slice(offset, offset + 4),
    })
  }
  return stops
}

/** 首屏立即用 sea-world 的既有欄位組出初始 periods，不擋首屏；詳情待點進再抓 */
export function initialPeriodsFromSeaWorld(
  life: Pick<SeaLife, 'now' | 'days' | 'weeks' | 'months'>,
): SeaPeriods {
  const day: SeaPeriodItem[] = life.days.map((d) => ({
    id: d.id,
    level: 'day',
    label: ISO_DAY.test(d.id) ? d.id.slice(5) : d.id,
    start: d.id,
    end: d.id,
    title: d.t || d.id,
    summary: d.full || '',
    score: null,
    missing: false,
    detailLoaded: false,
  }))
  const week: SeaPeriodItem[] = life.weeks.map((w) => {
    const id = normalizePeriodKey('week', w.id)
    const range = isoWeekRange(id)
    return {
      id,
      level: 'week',
      label: plainPeriodLabel('week', id),
      start: range?.[0] ?? w.end,
      end: range?.[1] ?? w.end,
      title: w.t || id,
      summary: w.full || '',
      score: null,
      missing: false,
      detailLoaded: false,
    }
  })
  const month: SeaPeriodItem[] = life.months.map((m) => {
    const id = normalizePeriodKey('month', m.id)
    const start = /^\d{4}-\d{2}$/.test(id) ? `${id}-01` : m.end
    return {
      id,
      level: 'month',
      label: plainPeriodLabel('month', id),
      start,
      end: m.end || start,
      title: m.t || id,
      summary: m.full || '',
      score: null,
      missing: false,
      detailLoaded: false,
    }
  })
  return {
    day,
    week,
    month,
    quarter: [],
    year: [],
    dailyScores: [],
  }
}

/** 算出某段期間 [start, end] 的真實日報平均分；沒有足夠日報分數就回 null，絕不造假 */
function avgDailyScore(
  dailyScores: ReadonlyArray<{ d: string; score: number | null }>,
  start: string,
  end: string,
  minDays: number,
): number | null {
  if (!start || !end) return null
  let sum = 0, cnt = 0
  for (const item of dailyScores) {
    if (item.score === null) continue
    if (item.d >= start && item.d <= end) {
      sum += item.score
      cnt++
    }
  }
  return cnt >= minDays ? Math.round(sum / cnt) : null
}

/** 把 /api/hermes-timeline 五層列表組成引擎的 SeaPeriods（保留已載入的單期 stops） */
export function buildSeaPeriodsFromLists(
  lists: Partial<Record<TimeLevel, readonly TimelineItem[]>>,
  fallback?: SeaPeriods | null,
): SeaPeriods {
  const prevByKey = new Map<string, SeaPeriodItem>()
  if (fallback) {
    for (const lv of ['day', 'week', 'month', 'quarter', 'year'] as const) {
      for (const item of fallback[lv] ?? []) {
        prevByKey.set(`${lv}/${item.id}`, item)
      }
    }
  }

  const rawDays = lists.day ?? []
  const dailyScores: Array<{ d: string; score: number | null }> = rawDays.map((item) => ({
    d: item.startDate,
    score: item.hasReport && item.reportScore ? item.reportScore.total : null,
  }))
  const scoresForAvg = dailyScores.length > 0 ? dailyScores : (fallback?.dailyScores ?? [])

  const mapLevel = (lv: TimeLevel, items: readonly TimelineItem[] | undefined): SeaPeriodItem[] => {
    if (!items || items.length === 0) return fallback?.[lv] ?? []
    const minAvgDays = lv === 'week' ? 1 : lv === 'month' ? 2 : 4
    return items.map((item): SeaPeriodItem => {
      const id = normalizePeriodKey(lv, item.periodKey)
      const prev = prevByKey.get(`${lv}/${id}`)
      const missing = !item.hasReport
      const score = lv === 'day'
        ? (item.hasReport && item.reportScore ? item.reportScore.total : null)
        : (missing ? null : avgDailyScore(scoresForAvg, item.startDate, item.endDate, minAvgDays))
      return {
        id,
        level: lv,
        label: lv === 'day' ? (ISO_DAY.test(id) ? id.slice(5) : id) : plainPeriodLabel(lv, id),
        start: item.startDate,
        end: item.endDate,
        title: missing ? '沒有報告' : (item.title || id),
        summary: missing ? '' : (item.summary || ''),
        score,
        missing,
        detailLoaded: prev?.detailLoaded ?? false,
        loading: prev?.loading,
        loadError: prev?.loadError,
        stops: missing ? [] : prev?.stops,
      }
    })
  }

  return {
    day: mapLevel('day', lists.day),
    week: mapLevel('week', lists.week),
    month: mapLevel('month', lists.month),
    quarter: mapLevel('quarter', lists.quarter),
    year: mapLevel('year', lists.year),
    dailyScores: scoresForAvg,
  }
}

/** 找出與文字或日期真正對應的案件（只在真資料有對應時回傳，不編連結） */
function matchRealVoyages(
  text: string,
  voyages: readonly SeaVoyage[] | undefined,
  date?: string,
): Array<{ name: string; legIdx: number }> {
  if (!voyages || voyages.length === 0) return []
  const out: Array<{ name: string; legIdx: number }> = []
  const seen = new Set<string>()
  for (const v of voyages) {
    if (v.name.length >= 2 && text.includes(v.name) && !seen.has(v.name)) {
      const legIdx = date
        ? Math.max(0, (v.legs ?? []).findIndex((lg) => (lg.items ?? []).some((it) => it.d === date)))
        : 0
      out.push({ name: v.name, legIdx })
      seen.add(v.name)
    }
  }
  return out
}

/** 單日報告 → 支流站點（逐字取自報告，無段落不造站） */
export function buildDayStops(
  detail: TimelineDetail,
  opts: {
    today: string
    tasksDone?: TasksDone | null
    voyages?: readonly SeaVoyage[]
    knownDays?: ReadonlySet<string>
  },
): SeaPeriodStop[] {
  if (!detail.hasReport) return []
  const date = detail.periodKey
  const parsed = parseDay({ date, today: opts.today, detail, diaryBody: null })
  const stops: SeaPeriodStop[] = []

  // 1. 這一天（各時段）
  parsed.slots.forEach((slot, idx) => {
    const say = [cleanVerbatim(slot.text)].filter(Boolean)
    if (!say.length) return
    const vLinks = matchRealVoyages(slot.text, opts.voyages, date)
      .slice(0, 2)
      .map((v) => ({ t: `看 ${v.name} ›`, to: `#case/${encodeURIComponent(v.name)}/${v.legIdx}` }))
    const title = slot.tag ? `${slot.slot}・${slot.tag}` : `${slot.slot}・${slot.short}`
    stops.push({
      id: `slot-${idx}`,
      chapter: '這一天',
      title,
      d: date,
      say,
      ...(vLinks.length ? { links: vLinks } : {}),
    })
  })

  // 2. 取捨（光譜）
  parsed.spectrums.forEach((sp, idx) => {
    const say = [cleanVerbatim(sp.text)].filter(Boolean)
    if (!say.length) return
    stops.push({
      id: `trade-${idx}`,
      chapter: '取捨',
      title: `${sp.left} ↔ ${sp.right}`,
      d: date,
      say,
    })
  })

  // 3. 懸著的事（盲點／卡點）
  parsed.stucks.forEach((st, idx) => {
    const say = [cleanVerbatim(st.text)].filter(Boolean)
    if (!say.length) return
    stops.push({
      id: `hang-${idx}`,
      chapter: '懸著的事',
      title: st.days ? `懸著 ${st.days} 天` : '懸著的事',
      d: date,
      say,
    })
  })

  // 4. 做完的事（tasks-done）
  const doneCount = opts.tasksDone?.byDate[date] ?? 0
  if (doneCount > 0) {
    const titles = opts.tasksDone?.titlesByDate?.[date] ?? []
    const say = titles.length > 0
      ? titles.slice(0, 4)
      : [`這天完成 ${doneCount} 件任務。`]
    if (titles.length > 4) say.push(`另有 ${titles.length - 4} 件已完成任務。`)
    stops.push({
      id: 'done',
      chapter: '做完的事',
      title: `做完 ${doneCount} 件任務`,
      d: date,
      say,
    })
  }

  // 5. 下一步
  if (parsed.actions.length > 0) {
    const say = parsed.actions.map((a) => cleanVerbatim(a.text)).filter(Boolean).slice(0, 4)
    if (say.length) {
      stops.push({
        id: 'next',
        chapter: '下一步',
        title: '下一步',
        d: date,
        say,
      })
    }
  }

  // 6. 歷史共鳴（若有）
  if (parsed.echoDays.length > 0) {
    parsed.echoDays.slice(0, 3).forEach((echo, idx) => {
      const say = [cleanVerbatim(echo.rawText)].filter(Boolean)
      if (!say.length) return
      const links = opts.knownDays?.has(echo.date)
        ? [{ t: `看 ${echo.date.slice(5)} 那天 ›`, to: `#time/day/${echo.date}` }]
        : undefined
      stops.push({
        id: `echo-${idx}`,
        chapter: '倒影',
        title: `${echo.ago || echo.date.slice(5)}`,
        d: echo.date,
        say,
        ...(links ? { links } : {}),
      })
    })
  }

  // 7. 靈光一閃／靈魂一問／留下的一句
  const insightLines = [parsed.spark, parsed.question, parsed.kept]
    .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
    .map(cleanVerbatim)
  if (insightLines.length > 0) {
    stops.push({
      id: 'spark',
      chapter: '靈光',
      title: parsed.spark ? '靈光一閃' : parsed.question ? '靈魂一問' : '留下的一句',
      d: date,
      say: insightLines,
    })
  }

  // 8. 小插曲（段子）
  if (parsed.joke) {
    stops.push({
      id: 'joke',
      chapter: '小插曲',
      title: '當日段子',
      d: date,
      say: [cleanVerbatim(parsed.joke)],
    })
  }

  // 9. 其他未分類段落
  parsed.extraSections.forEach((sec, idx) => {
    const lines = splitVerbatimLines(sec.body, 4)
    if (!lines.length) return
    stops.push({
      id: `extra-${idx}`,
      chapter: sec.title || '更多',
      title: sec.title || '其他段落',
      d: date,
      say: lines,
    })
  })

  // 10. 讀原文（分段站點，不做浮在海上的長文面板）
  stops.push(...buildRawSectionStops(detail.bodyMd, date))

  return stops
}

const PHASE_CHAPTER: Record<PeriodLevel, string> = {
  week: '每一天',
  month: '每一週',
  quarter: '每個月',
  year: '每一季',
}

/** 週／月／季／年報 → 支流站點（逐字取自報告，無段落不造站，排除使用者本人） */
export function buildPeriodStops(
  level: PeriodLevel,
  detail: TimelineDetail,
  opts: {
    today: string
    children?: readonly PeriodChildInfo[]
    tasksDone?: TasksDone | null
    voyages?: readonly SeaVoyage[]
    people?: ReadonlyArray<{ id: string }>
    knownDays?: ReadonlySet<string>
    knownPeriods?: ReadonlySet<string>
  },
): SeaPeriodStop[] {
  if (!detail.hasReport) return []
  const parsed = parsePeriod({
    level,
    periodKey: detail.periodKey,
    today: opts.today,
    detail,
    children: opts.children ?? [],
    milestones: null,
  })
  const stops: SeaPeriodStop[] = []
  const endDate = detail.endDate || detail.startDate

  // 1. 每一天／週／月／季
  const phaseChapter = PHASE_CHAPTER[level]
  parsed.phases.forEach((ph, idx) => {
    const say = [ph.text, ph.daySummary && ph.daySummary !== ph.text ? ph.daySummary : '']
      .map((x) => cleanVerbatim(x || ''))
      .filter(Boolean)
    if (!say.length && !ph.child?.hasReport) return
    const links: Array<{ t: string; to: string }> = []
    if (ph.child) {
      const ck = normalizePeriodKey(ph.child.level as TimeLevel, ph.child.periodKey)
      if (!opts.knownPeriods || opts.knownPeriods.has(`${ph.child.level}/${ck}`)) {
        links.push({ t: `看 ${ph.label} ›`, to: `#time/${ph.child.level}/${encodeURIComponent(ck)}` })
      }
    }
    stops.push({
      id: `phase-${idx}`,
      chapter: phaseChapter,
      title: ph.dayTitle ? `${ph.label}・${ph.dayTitle}` : ph.label,
      d: ph.dateEnd || ph.dateStart || endDate,
      say: say.length ? say : [ph.child?.title || ph.label],
      ...(links.length ? { links } : {}),
    })
  })

  // 2. 轉折
  parsed.turns.forEach((tr, idx) => {
    const say = [cleanVerbatim(tr.text)].filter(Boolean)
    if (!say.length) return
    const links = tr.date && opts.knownDays?.has(tr.date)
      ? [{ t: `看 ${tr.date.slice(5)} 那天 ›`, to: `#time/day/${tr.date}` }]
      : undefined
    stops.push({
      id: `turn-${idx}`,
      chapter: '轉折',
      title: tr.date ? `${tr.date.slice(5)} 轉折` : '轉折',
      d: tr.date || endDate,
      say,
      ...(links ? { links } : {}),
    })
  })

  // 3. 取捨
  parsed.spectrums.forEach((sp, idx) => {
    const say = [cleanVerbatim(sp.text)].filter(Boolean)
    if (!say.length) return
    stops.push({
      id: `trade-${idx}`,
      chapter: '取捨',
      title: `${sp.left} ↔ ${sp.right}`,
      d: endDate,
      say,
    })
  })

  // 4. 案件（只在真的對到群島案件時給連結）
  parsed.cases.forEach((c, idx) => {
    const say = [c.progress, c.blocker, c.next, c.raw]
      .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      .map(cleanVerbatim)
      .slice(0, 4)
    if (!say.length) return
    const matched = opts.voyages?.find((v) => v.name === c.name || c.name.includes(v.name) || v.name.includes(c.name))
    const links = matched ? [{ t: `看 ${matched.name} ›`, to: `#case/${encodeURIComponent(matched.name)}/0` }] : undefined
    stops.push({
      id: `case-${idx}`,
      chapter: '案件',
      title: c.name,
      d: endDate,
      say,
      ...(links ? { links } : {}),
    })
  })

  // 5. 人（排除使用者本人；只在真的對到人物時給連結）
  const peopleIds = new Set((opts.people ?? []).map((p) => p.id))
  parsed.people
    .filter((p) => !isSelf(p.name))
    .forEach((p, idx) => {
      const say = [p.observe, p.guide, p.raw]
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map(cleanVerbatim)
        .slice(0, 4)
      if (!say.length) return
      const links = peopleIds.has(p.name)
        ? [{ t: `看 ${p.name} 的往來 ›`, to: `#sea/people/${encodeURIComponent(p.name)}` }]
        : undefined
      stops.push({
        id: `person-${idx}`,
        chapter: '人',
        title: p.name,
        d: endDate,
        say,
        ...(links ? { links } : {}),
      })
    })

  // 6. 起落／脈絡
  if (parsed.lanes.length > 0) {
    const say = parsed.lanes.map((l) => `${l.lane}：${cleanVerbatim(l.text)}`).slice(0, 4)
    stops.push({ id: 'lanes', chapter: '起落', title: '各面起落', d: endDate, say })
  }
  if (parsed.threads.length > 0) {
    const say = parsed.threads.map((th) => `${th.name}：${cleanVerbatim(th.text)}`).slice(0, 4)
    stops.push({ id: 'threads', chapter: '脈絡', title: '延續脈絡', d: endDate, say })
  }

  // 7. 做完的事（tasks-done 區間合計）
  if (opts.tasksDone && ISO_DAY.test(detail.startDate) && ISO_DAY.test(detail.endDate) && detail.startDate <= detail.endDate) {
    let total = 0
    const titles: string[] = []
    for (const d of eachDay([detail.startDate, detail.endDate])) {
      const c = opts.tasksDone.byDate[d] ?? 0
      total += c
      const t = opts.tasksDone.titlesByDate?.[d]
      if (t?.length) titles.push(...t)
    }
    if (total > 0) {
      const say = titles.length > 0
        ? [...titles.slice(0, 3), ...(total > 3 ? [`這段期間共完成 ${total} 件任務。`] : [])]
        : [`這段期間共完成 ${total} 件任務。`]
      stops.push({
        id: 'done',
        chapter: '做完的事',
        title: `做完 ${total} 件任務`,
        d: endDate,
        say,
      })
    }
  }

  // 8. 任務／主題
  if (parsed.tasks.length > 0) {
    stops.push({
      id: 'tasks',
      chapter: '任務',
      title: '報告中的任務',
      d: endDate,
      say: parsed.tasks.map((t) => cleanVerbatim(t.text)).slice(0, 4),
    })
  }
  parsed.topics.forEach((tp, idx) => {
    const say = [tp.lead, ...tp.bullets].map(cleanVerbatim).filter(Boolean).slice(0, 4)
    if (!say.length) return
    stops.push({
      id: `topic-${idx}`,
      chapter: '主題',
      title: tp.title,
      d: endDate,
      say,
    })
  })

  // 9. 接下來
  const nextLines = [parsed.nextLead, ...parsed.nextBullets].map(cleanVerbatim).filter(Boolean).slice(0, 4)
  if (nextLines.length > 0) {
    stops.push({
      id: 'next',
      chapter: '接下來',
      title: parsed.nextTitle || '接下來',
      d: endDate,
      say: nextLines,
    })
  }

  // 10. 總結
  const overviewLines = splitVerbatimLines(parsed.overview, 4)
  if (overviewLines.length > 0) {
    stops.push({
      id: 'sum',
      chapter: '總結',
      title: `${plainPeriodLabel(level, detail.periodKey)}總結`,
      d: endDate,
      say: overviewLines,
    })
  }

  // 11. 讀原文
  stops.push(...buildRawSectionStops(detail.bodyMd, endDate))

  return stops
}

/** 找出與任務標題或專案名真正對應的案件（最長比對，至少 2 字，對不到回 undefined） */
function matchTaskCase(taskTitle: string, projectTitle: string, voyages: readonly SeaVoyage[] | undefined): string | undefined {
  if (!voyages || voyages.length === 0) return undefined
  const sorted = [...voyages].filter((v) => v.name.length >= 2).sort((a, b) => b.name.length - a.name.length)
  for (const v of sorted) {
    if (taskTitle.includes(v.name) || projectTitle.includes(v.name)) return v.name
  }
  return undefined
}

/** 格式化行程開始時間（台北 HH:MM 或「全天」） */
function formatEventTime(start: string, allDay: boolean): string {
  if (allDay) return '全天'
  if (/^\d{2}:\d{2}$/.test(start.trim())) return start.trim()
  const ms = Date.parse(start)
  if (Number.isFinite(ms)) return taipeiHm(ms)
  return start.slice(0, 5) || '今日'
}

/**
 * 把 vikunja-gantt、calendar-today、tasks-done 組裝成引擎的 SeaPlan。
 * - 行程只畫今天的；資料日期不是今天就不畫，並在 calendarNote 誠實說明。
 * - 甘特圖起訖顛倒自動對調、無日期不畫（由 undatedOpen 誠實計數）、truncated 誠實帶出。
 * - 任務↔案件連結只在真資料對得到時才給。
 */
export function buildSeaPlan(input: {
  gantt: GanttData | null
  calendar: CalendarFeed | null
  tasksDone: TasksDone | null
  today: string
  voyages?: readonly SeaVoyage[]
}): SeaPlan | null {
  const { gantt, calendar, tasksDone, today, voyages } = input
  if (!gantt && !calendar && !tasksDone) return null

  const projById = new Map<number, string>()
  for (const p of gantt?.projects ?? []) projById.set(p.id, p.title)

  const tasks: SeaPlanTask[] = []
  let extraUndated = 0
  for (const t of gantt?.tasks ?? []) {
    if (t.done) continue
    const norm = normalizeTaskDates(t)
    if (norm.kind === 'none' || !norm.end) {
      extraUndated++
      continue
    }
    const project = projById.get(t.projectId) ?? '其他'
    const href = gantt ? (taskUrl(gantt, t.id) ?? undefined) : undefined
    const matchedCase = matchTaskCase(t.title, project, voyages)
    tasks.push({
      id: `t-${t.id}`,
      title: t.title,
      project,
      ...(norm.kind === 'bar' && norm.start && norm.start < norm.end ? { start: norm.start } : {}),
      due: norm.end,
      pct: t.percentDone,
      ...(matchedCase ? { case: matchedCase } : {}),
      ...(href ? { href } : {}),
    })
  }

  // 行程只畫今天的；資料日期不是今天就不畫，並在副標說明
  let todayEvents: SeaPlanEvent[] = []
  let calendarNote: string | undefined
  if (calendar) {
    if (calendar.date === today) {
      todayEvents = calendar.events.map((ev, idx) => ({
        id: `cal-${idx}`,
        time: formatEventTime(ev.start, ev.allDay),
        title: ev.title,
        ...(ev.location ? { place: ev.location } : {}),
      }))
    } else if (calendar.date) {
      calendarNote = `行程資料日期為 ${calendar.date}（非今天），暫不顯示`
    }
  }

  // 今天做完的事：優先取 tasks-done 的 titlesByDate[today]，無標題則回退 gantt 今日完成任務
  const doneToday: SeaDoneToday[] = []
  const doneTitles = tasksDone?.titlesByDate?.[today] ?? []
  if (doneTitles.length > 0) {
    doneTitles.slice(0, 12).forEach((title, idx) => {
      doneToday.push({ id: `dn-${idx}`, title, stopId: 'done' })
    })
  } else if (gantt) {
    gantt.tasks
      .filter((t) => t.done && t.doneAt === today)
      .slice(0, 12)
      .forEach((t) => {
        doneToday.push({
          id: `dn-g-${t.id}`,
          title: t.title,
          taskId: `t-${t.id}`,
          project: projById.get(t.projectId),
          stopId: 'done',
        })
      })
  }

  const unscheduled = (gantt?.undatedOpen ?? 0) + (gantt?.undatedOpen ? 0 : extraUndated)
  const truncated = gantt?.truncated ?? 0

  return {
    tasks,
    todayEvents,
    doneToday,
    unscheduled,
    ...(truncated > 0 ? { truncated } : {}),
    ...(calendarNote ? { calendarNote } : {}),
  }
}
