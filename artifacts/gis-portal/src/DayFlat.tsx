// 日／週／月／季／年報的文字版（無 WebGL／慢機器自動退回）與頁底收合的「讀原文」。
// 這條路徑不放圖表版／里程碑數字格牆面板，也不露出尾端 scene v1 註解行，但保留完整文字、子期導覽與非零成果敘述。
import { MarkdownView } from './MarkdownView'
import { normalizeScoreTotal } from './dimscene/day'
import { plainPeriodLabel } from './dimscene/period'
import { stripSceneComments } from './dimscene/sceneHints'
import { md, sayMd } from './dimscene/types'
import { PARTS, UNIT_WORD, type Milestones } from './milestones'
import { goto, gotoLateral } from './navBack'
import { LEVELS } from './timelineLogic'
import { thingHash } from './timeRulerModel'
import type { DaySceneState } from './useDayScene'
import type { PeriodSceneState } from './usePeriodScene'

function milestoneProse(m: Milestones | null): string | null {
  if (!m) return null
  const c = m.current
  const nonZero = PARTS
    .filter((p) => !(p.key === 'tasks' && c.noTasks) && c[p.key] > 0)
    .map((p) => `${p.label} ${c[p.key]} ${p.unit}`)
  if (nonZero.length === 0) return null
  const diff = m.avg !== null ? Math.round((c.total - m.avg) * 10) / 10 : null
  const cmp = diff === null
    ? ''
    : diff === 0
      ? `（與近 ${m.trend.length - 1} ${UNIT_WORD[m.level]}平均持平）`
      : `（比近 ${m.trend.length - 1} ${UNIT_WORD[m.level]}平均${diff > 0 ? '多' : '少'} ${Math.abs(diff)}）`
  return `本期成果合計 ${c.total}${cmp}：${nonZero.join('、')}。`
}

export function DayRawBody({ data }: { data: DaySceneState; pw: string }) {
  const { date, detail, diaryBody, loading, loadError } = data
  if (loading) return <p className="hsk-src">正在讀取這一天…</p>
  if (loadError) return <p className="hsk-src">這天暫時讀不到，等一下再試。</p>
  const body = detail?.bodyMd ? stripSceneComments(detail.bodyMd) : ''
  if (!body && !diaryBody) return <p className="hsk-src">那天沒寫到。</p>
  return (
    <div className="ds-raw-in" data-testid="day-raw-body">
      {body ? (
        <MarkdownView text={body} fontSize="1.05rem" />
      ) : (
        <div data-testid="day-diary-only">
          <p className="hsk-src">這天沒有日報，以下為當天的日記。</p>
          <MarkdownView text={diaryBody ?? ''} fontSize="1.05rem" />
        </div>
      )}
      {body && diaryBody && (
        <details className="ds-raw-diary">
          <summary>看當天日記</summary>
          <MarkdownView text={diaryBody} fontSize="1rem" />
        </details>
      )}
      {detail && detail.events.length > 0 && (
        <section className="ds-raw-events">
          <h3>當天事件</h3>
          <ul>
            {detail.events.map((e) => (
              <li key={e.id}>
                <button type="button" className="hsk-link" onClick={() => goto(thingHash('event', e.id))}>{e.title}</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {date && <p className="hsk-src">{sayMd(date)}</p>}
    </div>
  )
}

export function DayFlat({ data, pw }: { data: DaySceneState; pw: string }) {
  const { date, prevDate, nextDate, detail } = data
  return (
    <div className="hsk-in ds-day-flat" data-testid="day-flat">
      <div className="ds-day-flat-bar">
        <div className="ds-day-nav" role="group" aria-label="切換前後一天">
          <button type="button" disabled={!prevDate} data-testid="day-flat-prev" onClick={() => prevDate && gotoLateral(`#past/timeline/day/${prevDate}`)}>
            ← {prevDate ? md(prevDate) : '沒有更早'}
          </button>
          {date && <span className="ds-day-flat-date">{sayMd(date)}{detail?.reportScore ? `・${normalizeScoreTotal(detail.reportScore.total, [])} 分` : ''}</span>}
          <button type="button" disabled={!nextDate} data-testid="day-flat-next" onClick={() => nextDate && gotoLateral(`#past/timeline/day/${nextDate}`)}>
            {nextDate ? `${md(nextDate)} →` : '已是最新'}
          </button>
        </div>
        <div className="hsk-moves" role="group" aria-label="一次走多遠">
          {LEVELS.map((x) => (
            <button key={x.level} type="button" aria-pressed={x.level === 'day'} onClick={() => gotoLateral(x.level === 'day' ? '#past/timeline' : `#past/timeline/${x.level}`)}>
              一{x.label}
            </button>
          ))}
        </div>
      </div>
      <DayRawBody data={data} pw={pw} />
    </div>
  )
}

export function PeriodRawBody({ data }: { data: PeriodSceneState }) {
  const { detail, loading, loadError } = data
  if (loading) return <p className="hsk-src">正在讀取這一期…</p>
  if (loadError) return <p className="hsk-src">這一期暫時讀不到，等一下再試。</p>
  const body = detail?.bodyMd ? stripSceneComments(detail.bodyMd) : ''
  if (!body) return <p className="hsk-src">這一期沒寫到。</p>
  return (
    <div className="ds-raw-in" data-testid="day-raw-body">
      <MarkdownView text={body} fontSize="1.05rem" />
    </div>
  )
}

export function PeriodFlat({ data }: { data: PeriodSceneState }) {
  const { level, periodKey, prevKey, nextKey, detail, children, milestones } = data
  if (!level) return null
  const msLine = milestoneProse(milestones)
  const navHash = (key: string) => `#past/timeline/${level}/${encodeURIComponent(key)}`
  return (
    <div className="hsk-in ds-day-flat" data-testid="period-flat" data-level={level}>
      <div className="ds-day-flat-bar">
        <div className="ds-day-nav" role="group" aria-label="切換前後一期">
          <button type="button" disabled={!prevKey} data-testid="period-flat-prev" onClick={() => prevKey && gotoLateral(navHash(prevKey))}>
            ← {prevKey ? plainPeriodLabel(level, prevKey) : '沒有更早'}
          </button>
          {periodKey && <span className="ds-day-flat-date">{plainPeriodLabel(level, periodKey)}{detail?.startDate && detail?.endDate ? `（${md(detail.startDate)}–${md(detail.endDate)}）` : ''}</span>}
          <button type="button" disabled={!nextKey} data-testid="period-flat-next" onClick={() => nextKey && gotoLateral(navHash(nextKey))}>
            {nextKey ? `${plainPeriodLabel(level, nextKey)} →` : '已是最新'}
          </button>
        </div>
        <div className="hsk-moves" role="group" aria-label="一次走多遠">
          {LEVELS.map((x) => (
            <button key={x.level} type="button" aria-pressed={x.level === level} onClick={() => gotoLateral(x.level === 'day' ? '#past/timeline' : `#past/timeline/${x.level}`)}>
              一{x.label}
            </button>
          ))}
        </div>
      </div>
      {msLine && <p className="hsk-src" data-testid="period-flat-ms">{msLine}</p>}
      {children.length > 0 && (
        <section className="ds-raw-events" aria-label="深入下級期間">
          <h3>深入各站</h3>
          <ul>
            {children.map((c) => (
              <li key={c.periodKey}>
                <button
                  type="button"
                  className="hsk-link"
                  onClick={() => goto(c.level === 'day' ? `#past/timeline/day/${c.periodKey}` : `#past/timeline/${c.level}/${encodeURIComponent(c.periodKey)}`)}
                >
                  {c.level === 'day' ? sayMd(c.periodKey) : c.periodKey}{c.title && c.title !== c.periodKey ? `・${c.title}` : ''}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <PeriodRawBody data={data} />
    </div>
  )
}
