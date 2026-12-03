// 4.5.0 抽屜內容：「那天」（一年前今天卡的「看那天」、月度精華點某一天）與「月度精華」。
// 規格：~/.claude/pm/runs/onthisday-monthly/spec.md。
import { useEffect, useMemo, useState } from 'react'
import type { HhiHistoryPoint, IdeaItem } from './boardApi'
import type { CompanionData } from './companion'
import { SCALE_SINCE, prevMonth } from './companion'
import { dimensionOf } from './dimensions'
import { digestDiary, md, shiftDate, type DiaryDigest } from './diaryDigest'
import type { FoodPlace } from './foodMap'
import { betterDates, buildDigest, diaryDatesFor, recentBetter, type DayScore, type DigestJump, type DigestStreak, type MonthlyDigest } from './monthlyDigest'
import type { Principle } from './principleModel'
import { apiFetchDiary, comparableScore, eventsOn, peopleOn } from './yearAgo'

type Load<T> = { state: 'loading' } | { state: 'error' } | { state: 'ok'; data: T }

const nextMonth = (ym: string): string => {
  const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7))
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}

function Empty({ children }: { children: string }) {
  return <p className="od-empty">{children}</p>
}

// ── 那天 ──
export function DayPanel({ pw, date, today, companion, history, onGo, onBack, backLabel = '← 回精華' }: {
  pw: string
  date: string
  today: string
  companion: CompanionData | null
  history: readonly HhiHistoryPoint[]
  onGo: (date: string) => void
  /** 從月度精華或幸福指數抽屜點進來時才有 */
  onBack?: () => void
  backLabel?: string
}) {
  const [doc, setDoc] = useState<Load<DiaryDigest | null>>({ state: 'loading' })
  useEffect(() => {
    const ac = new AbortController()
    setDoc({ state: 'loading' })
    apiFetchDiary(pw, date, ac.signal)
      .then((b) => setDoc({ state: 'ok', data: b === null ? null : digestDiary(b) }))
      .catch(() => { if (!ac.signal.aborted) setDoc({ state: 'error' }) })
    return () => ac.abort()
  }, [pw, date])
  const events = eventsOn(companion, date)
  const people = peopleOn(companion, date)
  const then = comparableScore(history, date)
  const now = comparableScore(history, today)
  const prev = shiftDate(date, -1)
  const next = shiftDate(date, 1)
  return (
    <div className="od-panel" data-testid="day-panel" data-date={date}>
      {onBack && <button type="button" className="od-link" onClick={onBack} data-testid="day-back">{backLabel}</button>}
      <section className="od-sec">
        <h3 className="od-h">那天的日記</h3>
        {doc.state === 'loading' ? <Empty>讀取中…</Empty>
          : doc.state === 'error' ? <Empty>日記讀不到，稍後再試。</Empty>
          : !doc.data ? <Empty>那天的日記還沒同步進入口網。</Empty>
          : doc.data.items.length === 0 ? <Empty>那天的日記裡看不出記了什麼事。</Empty>
          : <ul className="od-notes" data-testid="day-items">{doc.data.items.map((x, i) => <li key={i}>{x}</li>)}</ul>}
        {doc.state === 'ok' && doc.data?.highlight && <p className="od-hl">當晚摘要：{doc.data.highlight}</p>}
      </section>
      {events.length > 0 && (
        <section className="od-sec"><h3 className="od-h">當天事件</h3><ul className="od-list">{events.map((e, i) => <li key={i}>{e}</li>)}</ul></section>
      )}
      {people.length > 0 && (
        <section className="od-sec"><h3 className="od-h">見了誰</h3><div className="od-chips">{people.map((p) => <span key={p} className="od-chip">{p}</span>)}</div></section>
      )}
      {then !== null && (
        <section className="od-sec"><h3 className="od-h">幸福指數</h3><p className="od-cmp">那天 <b>{then}</b>{now !== null && <> → 今天 <b>{now}</b></>}</p></section>
      )}
      <nav className="od-nav">
        <button type="button" className="od-link" onClick={() => onGo(prev)} data-testid="day-prev">← {md(prev)}</button>
        {next < today && <button type="button" className="od-link" onClick={() => onGo(next)} data-testid="day-next">{md(next)} →</button>}
      </nav>
    </div>
  )
}

/** 「什麼事讓你變好」：連續上升逐天的事＋單日跳升（前一天＋當天的事），月度精華與幸福指數抽屜共用 */
function BetterList({ streak, jumps, itemsOf, loading, onOpenDay, emptyText }: {
  streak: DigestStreak | null
  jumps: DigestJump[]
  itemsOf: (date: string) => string[]
  loading: boolean
  onOpenDay: (date: string) => void
  emptyText: string
}) {
  const evList = (xs: string[]) => xs.length > 0 ? <ul className="od-ev">{xs.slice(0, 3).map((e, i) => <li key={i}>{e}</li>)}</ul> : <p className="od-empty">{loading ? '讀取日記中…' : '日記裡沒有記到事'}</p>
  if (!streak && jumps.length === 0) return <Empty>{emptyText}</Empty>
  return (
    <>
      {streak && (
        <div className="od-streak">
          <p className="od-meta">一連串：{md(streak.from)}～{md(streak.to)} 連續上升 <em className="od-up">+{streak.gain}</em></p>
          {streak.days.map((d) => (
            <div key={d.date} className="od-sd"><button type="button" className="od-sdd" onClick={() => onOpenDay(d.date)}>{md(d.date)}<b>{Math.round(d.v)}</b></button>{evList(itemsOf(d.date))}</div>
          ))}
        </div>
      )}
      {jumps.map((j) => (
        <div key={j.date} className="od-jump">
          <button type="button" className="od-link" onClick={() => onOpenDay(j.date)}><em className="od-tag od-tag--h">+{j.delta}</em><b>{md(j.date)}</b>　分數到 {Math.round(j.v)}</button>
          {evList([...itemsOf(j.date), ...itemsOf(shiftDate(j.date, -1))])}
        </div>
      ))}
    </>
  )
}

/** 讀一批日子的日記，回 日期→那天的事；讀不到的當空。dates 要是穩定的參照（useMemo） */
function useDiaryItems(pw: string, dates: readonly string[]): Record<string, string[]> | null {
  const [diaries, setDiaries] = useState<Record<string, string[]> | null>(null)
  useEffect(() => {
    if (dates.length === 0) { setDiaries({}); return }
    const ac = new AbortController()
    setDiaries(null)
    Promise.all(dates.map((d) => apiFetchDiary(pw, d, ac.signal).then((b) => [d, digestDiary(b).items] as const, () => [d, [] as string[]] as const)))
      .then((pairs) => { if (!ac.signal.aborted) setDiaries(Object.fromEntries(pairs)) })
    return () => ac.abort()
  }, [pw, dates])
  return diaries
}

/** 4.5.1 幸福指數抽屜：近 30 天什麼事讓你變好（取代「見人的日子隔天多幾分」那種分組平均） */
export function RecentBetter({ pw, history, today, onOpenDay }: {
  pw: string
  history: readonly HhiHistoryPoint[]
  today: string
  onOpenDay: (date: string) => void
}) {
  const r = useMemo(() => recentBetter(history, today), [history, today])
  const dates = useMemo(() => (r ? betterDates(r) : []), [r])
  const diaries = useDiaryItems(pw, dates)
  if (!r) return <p className="od-empty" data-testid="recent-better">近 30 天的幸福指數還不到 7 天，再過幾天就看得到。</p>
  return (
    <div className="od-sec" data-testid="recent-better">
      <p className="od-meta">近 30 天分數往上的那幾天發生了什麼（點日期看那天）</p>
      <BetterList streak={r.streak} jumps={r.jumps} itemsOf={(d) => diaries?.[d] ?? []} loading={diaries === null} onOpenDay={onOpenDay} emptyText="近 30 天沒有明顯往上的日子。" />
    </div>
  )
}

// ── 月度精華 ──
function Spark({ days, prevAvg, picks, onOpenDay }: { days: DayScore[]; prevAvg: number | null; picks: MonthlyDigest['picks']; onOpenDay: (d: string) => void }) {
  const W = 520, H = 130, L = 28, R = 8, T = 10, B = 22
  const vs = days.map((d) => d.v).concat(prevAvg !== null ? [prevAvg] : [])
  const lo = Math.floor(Math.min(...vs) / 5) * 5 - 5, hi = Math.ceil(Math.max(...vs) / 5) * 5 + 5
  const ym = days[0]!.date.slice(0, 7)
  const last = Number(new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate())
  const x = (iso: string) => L + ((Number(iso.slice(8, 10)) - 1) / Math.max(1, last - 1)) * (W - L - R)
  const y = (v: number) => T + ((hi - v) / (hi - lo)) * (H - T - B)
  const pick = new Map(picks.map((p) => [p.date, p.kind]))
  const ticks = [lo + (hi - lo) / 4, lo + (hi - lo) / 2, lo + (3 * (hi - lo)) / 4].map(Math.round)
  return (
    <svg className="od-spark" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${Number(ym.slice(5))} 月每天的幸福指數`} data-testid="digest-spark">
      {ticks.map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="od-grid" /><text x={2} y={y(v) + 3}>{v}</text></g>)}
      {prevAvg !== null && <g><line x1={L} x2={W - R} y1={y(prevAvg)} y2={y(prevAvg)} className="od-prev" /><text x={W - R - 70} y={y(prevAvg) - 4}>上月均 {prevAvg}</text></g>}
      <polyline points={days.map((d) => `${x(d.date).toFixed(1)},${y(d.v).toFixed(1)}`).join(' ')} className="od-line" />
      {days.map((d) => {
        const k = pick.get(d.date)
        return (
          <circle key={d.date} cx={x(d.date)} cy={y(d.v)} r={k ? 5 : 3} className={`od-pt${k ? ` od-pt--${k}` : ''}`} tabIndex={0} role="button"
            aria-label={`${md(d.date)} ${Math.round(d.v)} 分，看那天`} onClick={() => onOpenDay(d.date)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenDay(d.date) } }}>
            <title>{`${md(d.date)}：${Math.round(d.v)}`}</title>
          </circle>
        )
      })}
      {[1, 8, 15, 22, 29].filter((n) => n <= last).map((n) => <text key={n} x={x(`${ym}-${String(n).padStart(2, '0')}`) - 8} y={H - 6}>{Number(ym.slice(5))}/{n}</text>)}
    </svg>
  )
}

export interface DigestSources {
  history: readonly HhiHistoryPoint[]
  ideas: readonly IdeaItem[]
  places: readonly FoodPlace[]
  principles: readonly Principle[]
  companion: CompanionData | null
}

export function MonthDigestPanel({ pw, ym, today, sources, onOpenDay, onGo }: {
  pw: string
  ym: string
  today: string
  sources: DigestSources
  onOpenDay: (date: string) => void
  onGo: (ym: string) => void
}) {
  const digest = useMemo(() => buildDigest({
    ym, history: sources.history, ideas: sources.ideas, places: sources.places, principles: sources.principles, socialDays: sources.companion?.socialDays ?? [],
  }), [ym, sources])
  const dates = useMemo(() => (digest ? diaryDatesFor(digest) : []), [digest])
  const diaries = useDiaryItems(pw, dates)
  const itemsOf = (d: string): string[] => diaries?.[d] ?? []
  const m = Number(ym.slice(5, 7))
  const canPrev = prevMonth(`${ym}-01`) >= SCALE_SINCE.slice(0, 7)
  const canNext = nextMonth(ym) <= prevMonth(today)
  const nav = (
    <nav className="od-nav">
      {canPrev ? <button type="button" className="od-link" onClick={() => onGo(prevMonth(`${ym}-01`))} data-testid="digest-prev">← {Number(prevMonth(`${ym}-01`).slice(5))} 月</button> : <span />}
      {canNext && <button type="button" className="od-link" onClick={() => onGo(nextMonth(ym))} data-testid="digest-next">{Number(nextMonth(ym).slice(5))} 月 →</button>}
    </nav>
  )
  if (!digest) return <div className="od-panel" data-testid="digest-panel"><Empty>{`${m} 月的幸福指數不到 10 天，還整理不出精華。`}</Empty>{nav}</div>
  const diff = digest.prevAvg !== null ? Math.round((digest.avg - digest.prevAvg) * 10) / 10 : null
  const swing = digest.swing ? dimensionOf(digest.swing.key) : null
  return (
    <div className="od-panel" data-testid="digest-panel" data-ym={ym}>
      <div className="od-kpis">
        <div className="od-kpi"><b>{digest.avg}</b><span>幸福指數月均{diff !== null && <>（<em className={diff >= 0 ? 'od-up' : 'od-dn'}>{diff >= 0 ? '+' : ''}{diff}</em>）</>}</span></div>
        <div className="od-kpi"><b>{digest.ideasDone.length}</b><span>做完的想法</span></div>
        <div className="od-kpi"><b>{digest.socialDays}</b><span>有見人的天數</span></div>
      </div>
      <section className="od-sec">
        <h3 className="od-h">每天的幸福指數（綠＝最高、紅＝最低，點了看那天）</h3>
        <Spark days={digest.days} prevAvg={digest.prevAvg} picks={digest.picks} onOpenDay={onOpenDay} />
        {swing && digest.swing && <p className="od-meta">起伏最大的面向：{swing.icon} {swing.label}（最高與最低差 {digest.swing.range} 分）</p>}
      </section>
      <section className="od-sec" data-testid="digest-better">
        <h3 className="od-h">什麼事讓你變好（分數往上的那幾天發生了什麼）</h3>
        <BetterList streak={digest.streak} jumps={digest.jumps} itemsOf={itemsOf} loading={diaries === null} onOpenDay={onOpenDay} emptyText="這個月沒有明顯往上的日子。" />
      </section>
      {digest.picks.length > 0 && (
        <section className="od-sec">
          <h3 className="od-h">日記精選（最高 2 天＋最低 1 天）</h3>
          {digest.picks.map((p) => (
            <button key={p.date} type="button" className="od-pick" onClick={() => onOpenDay(p.date)}>
              <em className={`od-tag od-tag--${p.kind === 'high' ? 'h' : 'l'}`}>{p.kind === 'high' ? '高點' : '低點'} {Math.round(p.v)}</em>
              <b>{md(p.date)}</b>　{diaries === null ? '…' : (itemsOf(p.date)[0] ?? '日記裡沒有記到事')}
            </button>
          ))}
        </section>
      )}
      <section className="od-sec">
        <h3 className="od-h">做完的想法</h3>
        {digest.ideasDone.length === 0 ? <Empty>這個月沒有做完的想法。</Empty> : (
          <>
            <ul className="od-rows">{digest.ideasDone.slice(0, 6).map((x) => <li key={x.id}><span>{x.title}</span><span>{md(x.date)}</span></li>)}</ul>
            {digest.ideasDone.length > 6 && (
              <details><summary className="od-meta">其他 {digest.ideasDone.length - 6} 個</summary>
                <ul className="od-rows">{digest.ideasDone.slice(6).map((x) => <li key={x.id}><span>{x.title}</span><span>{md(x.date)}</span></li>)}</ul></details>
            )}
          </>
        )}
      </section>
      <section className="od-sec">
        <h3 className="od-h">判準改了哪幾句</h3>
        {digest.principles.length === 0 ? <Empty>這個月判準沒有改字。</Empty> : digest.principles.map((p) => (
          <div key={p.name} className="od-pc"><b>{p.name}</b> <span className="od-meta">{p.act}・{md(p.date)}</span>
            {p.before && <del>{p.before}</del>}<ins>→ {p.after}</ins>{p.why && <span className="od-meta">{p.why}</span>}</div>
        ))}
      </section>
      <section className="od-sec">
        <h3 className="od-h">常見面的人</h3>
        {digest.topPeople.length === 0 ? <Empty>這個月沒有互動紀錄。</Empty>
          : <div className="od-chips">{digest.topPeople.map((p) => <span key={p.name} className="od-chip">{p.name} ×{p.days}</span>)}</div>}
      </section>
      <section className="od-sec">
        <h3 className="od-h">新地方</h3>
        {digest.newPlaces.length === 0 ? <Empty>這個月沒有新地方。</Empty>
          : <ul className="od-rows">{digest.newPlaces.map((p) => <li key={`${p.name}-${p.date}`}><span>{p.name} <span className="od-meta">{p.area ?? ''}</span></span><span>{p.visited ? '去過' : '待去'}</span></li>)}</ul>}
      </section>
      {nav}
    </div>
  )
}
