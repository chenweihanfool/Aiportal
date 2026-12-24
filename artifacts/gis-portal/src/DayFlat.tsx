// 日報的文字版（沒有 WebGL／慢機器自動退回）與頁底收合的「讀原文」。完整保留原本的 ReportBody、日記與事件。
import { MarkdownView } from './MarkdownView'
import { ReportBody } from './ReportBody'
import { goto, gotoLateral } from './navBack'
import { LEVELS } from './timelineLogic'
import { thingHash } from './timeRulerModel'
import { md, sayMd } from './dimscene/types'
import type { DaySceneState } from './useDayScene'

export function DayRawBody({ data, pw }: { data: DaySceneState; pw: string }) {
  const { date, detail, diaryBody, loading, loadError } = data
  if (loading) return <p className="hsk-src">正在讀取這一天…</p>
  if (loadError) return <p className="hsk-src">這天暫時讀不到，等一下再試。</p>
  if (!detail?.bodyMd && !diaryBody) return <p className="hsk-src">那天沒寫到。</p>
  return (
    <div className="ds-raw-in" data-testid="day-raw-body">
      {detail?.bodyMd ? (
        <ReportBody
          level="day"
          startDate={detail.startDate}
          endDate={detail.endDate}
          bodyMd={detail.bodyMd}
          reportScore={detail.reportScore}
          password={pw}
          onOpenDay={(d) => gotoLateral(`#past/timeline/day/${d}`)}
          md={(text, size) => <MarkdownView text={text} fontSize={size ?? '1.05rem'} />}
        />
      ) : (
        <div data-testid="day-diary-only">
          <p className="hsk-src">這天沒有日報，以下為當天的日記。</p>
          <MarkdownView text={diaryBody ?? ''} fontSize="1.05rem" />
        </div>
      )}
      {detail?.bodyMd && diaryBody && (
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
  const { date, prevDate, nextDate } = data
  return (
    <div className="hsk-in ds-day-flat" data-testid="day-flat">
      <div className="ds-day-flat-bar">
        <div className="ds-day-nav" role="group" aria-label="切換前後一天">
          <button type="button" disabled={!prevDate} data-testid="day-flat-prev" onClick={() => prevDate && gotoLateral(`#past/timeline/day/${prevDate}`)}>
            ← {prevDate ? md(prevDate) : '沒有更早'}
          </button>
          {date && <span className="ds-day-flat-date">{sayMd(date)}</span>}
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
