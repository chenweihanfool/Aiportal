// 往前的文字版（無 WebGL 時 #sea/ahead 與 #sea/ahead/<任務> 的退回頁）。
// 沿用既有文字版樣式（hsk-in / ds-day-flat）與 TaskGantt，不另做新頁風格。
import { useEffect, useMemo, useRef } from 'react'
import { useAsync, useNow } from './homeHooks'
import { goto } from './navBack'
import { apiFetchCalendarToday } from './pushTriggersApi'
import { groupAheadForText, taipeiToday, type AheadFlatTask } from './sea/seaTimeData'
import { TaskGantt } from './TaskGantt'
import { apiFetchGantt } from './taskGanttModel'

function decodeSeg(raw: string): string {
  try { return decodeURIComponent(raw) } catch { return raw }
}

/** 從 #sea/ahead/<id> 取出目標任務或行程 id；裸 #sea/ahead 回 null */
export function parseAheadFlatTarget(hash: string): string | null {
  const clean = hash.replace(/^#/, '').split('?')[0]!.split('#')[0]!.replace(/\/+$/, '')
  if (clean === 'sea/ahead') return null
  if (!clean.startsWith('sea/ahead/')) return null
  const rest = decodeSeg(clean.slice('sea/ahead/'.length)).trim()
  return rest || null
}

function isTargetTask(t: AheadFlatTask, target: string | null): boolean {
  if (!target) return false
  return t.id === target || String(t.taskId) === target
}

function isTargetEvent(evId: string, target: string | null): boolean {
  if (!target) return false
  return evId === target || evId === `ev-${target}` || `ev-${evId}` === target
}

export function AheadFlat({
  pw,
  target,
  onRequestUnlock,
}: {
  pw: string | null
  target: string | null
  onRequestUnlock: () => void
}) {
  const now = useNow()
  const today = taipeiToday(now.getTime())
  const ganttRes = useAsync(pw, apiFetchGantt)
  const calRes = useAsync(pw, apiFetchCalendarToday)
  const targetRef = useRef<HTMLLIElement | null>(null)

  const groups = useMemo(
    () => groupAheadForText({
      gantt: ganttRes.data,
      calendar: calRes.data,
      today,
      ganttError: !!ganttRes.error,
      calendarError: !!calRes.error,
    }),
    [ganttRes.data, ganttRes.error, calRes.data, calRes.error, today],
  )

  useEffect(() => {
    if (target && targetRef.current) {
      targetRef.current.scrollIntoView({ block: 'center' })
    }
  }, [target, groups])

  const renderTaskItem = (t: AheadFlatTask) => {
    const hit = isTargetTask(t, target)
    const range = t.start ? `${t.start.slice(5)} ～ ${t.due.slice(5)}` : t.due.slice(5)
    const status = t.dueDelta < 0
      ? `晚了 ${Math.abs(t.dueDelta)} 天`
      : t.dueDelta === 0
        ? '今天到期'
        : `還有 ${t.dueDelta} 天`
    return (
      <li
        key={t.id}
        ref={hit ? targetRef : undefined}
        aria-current={hit ? 'true' : undefined}
        data-ahead-id={t.id}
        data-ahead-target={hit ? 'true' : undefined}
        style={hit ? { outline: '1.5px solid #52c4b0', borderRadius: 6, padding: '4px 8px', background: 'rgba(82, 196, 176, 0.12)' } : undefined}
      >
        {t.href ? (
          <a className="hsk-link" href={t.href} target="_blank" rel="noopener noreferrer">{t.title} ↗</a>
        ) : (
          <span>{t.title}</span>
        )}
        <span className="hsk-src">　{t.project}・{range}・{status}{t.pct > 0 ? `・完成 ${Math.round(t.pct)}%` : ''}</span>
      </li>
    )
  }

  const loading = ganttRes.loading && !ganttRes.data && !ganttRes.error

  return (
    <div className="hsk-in ds-day-flat ds-ahead-flat" data-testid="ahead-flat">
      <div className="ds-day-flat-bar">
        <div className="ds-day-nav">
          <span className="ds-day-flat-date">往前・{today}</span>
          <button type="button" onClick={() => goto('#time/day')}>看日子</button>
        </div>
      </div>

      {loading ? (
        <p className="hsk-src">正在讀取任務與行程…</p>
      ) : groups.loadError ? (
        <p className="hsk-src" role="alert" data-testid="ahead-flat-error">{groups.loadError}</p>
      ) : (
        <>
          <section className="ds-raw-events" data-testid="ahead-overdue">
            <h3>逾期（{groups.overdue.length}）</h3>
            {groups.overdue.length > 0 ? (
              <ul>{groups.overdue.map(renderTaskItem)}</ul>
            ) : (
              <p className="hsk-src">沒有逾期任務。</p>
            )}
          </section>

          <section className="ds-raw-events" data-testid="ahead-events">
            <h3>今天行程（{groups.todayEvents.length}）</h3>
            {groups.calendarNote ? (
              <p className="hsk-src">{groups.calendarNote}</p>
            ) : groups.todayEvents.length > 0 ? (
              <ul>
                {groups.todayEvents.map((ev) => {
                  const hit = isTargetEvent(ev.id, target)
                  return (
                    <li
                      key={ev.id}
                      ref={hit ? targetRef : undefined}
                      aria-current={hit ? 'true' : undefined}
                      data-ahead-id={ev.id}
                      data-ahead-target={hit ? 'true' : undefined}
                      style={hit ? { outline: '1.5px solid #52c4b0', borderRadius: 6, padding: '4px 8px', background: 'rgba(82, 196, 176, 0.12)' } : undefined}
                    >
                      <strong>{ev.time}</strong> {ev.title}
                      {ev.place ? <span className="hsk-src">・{ev.place}</span> : null}
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="hsk-src">今天沒有行程。</p>
            )}
          </section>

          <section className="ds-raw-events" data-testid="ahead-within7">
            <h3>7 天內（{groups.within7.length}）</h3>
            {groups.within7.length > 0 ? (
              <ul>{groups.within7.map(renderTaskItem)}</ul>
            ) : (
              <p className="hsk-src">7 天內沒有到期任務。</p>
            )}
          </section>

          <section className="ds-raw-events" data-testid="ahead-later">
            <h3>之後（{groups.later.length}）</h3>
            {groups.later.length > 0 ? (
              <ul>{groups.later.map(renderTaskItem)}</ul>
            ) : (
              <p className="hsk-src">更後面沒有排定日期的任務。</p>
            )}
          </section>

          <section className="ds-raw-events" data-testid="ahead-undated">
            <h3>沒排日期（{groups.undatedCount}）</h3>
            <p className="hsk-src">
              {groups.undatedCount > 0 ? `還有 ${groups.undatedCount} 件未設定日期的任務。` : '所有進行中任務都已排定日期。'}
              {groups.truncated > 0 ? ` 另有 ${groups.truncated} 件超出上限未顯示。` : ''}
            </p>
          </section>
        </>
      )}

      <TaskGantt pw={pw} now={now} color="#52c4b0" onRequestUnlock={onRequestUnlock} />
    </div>
  )
}
