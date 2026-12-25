// 入口網推送健康面板（7.1.0）：對齊核可樣品排法，純計算在 pushHealthModel.ts，樣式在 portal.css 的 ph-*。
import { useEffect, useMemo, useState } from 'react'
import { apiFetchBoardStatus, type BoardStatus } from './boardApi'
import { goto } from './navBack'
import { buildPushHealthView } from './pushHealthModel'
import { CV } from './theme'

export function PushHealthPanel({ pw, status, onLeave }: { pw: string; status?: BoardStatus | null; onLeave?: () => void }) {
  const [fetched, setFetched] = useState<BoardStatus | null>(null)
  const useProp = status !== undefined

  useEffect(() => {
    if (useProp || !pw) return
    let cancelled = false
    apiFetchBoardStatus(pw)
      .then((d) => { if (!cancelled) setFetched(d) })
      .catch(() => { if (!cancelled) setFetched(null) })
    return () => { cancelled = true }
  }, [pw, useProp])

  const data = useProp ? status : fetched
  const view = useMemo(
    () => buildPushHealthView(data?.pushers, data?.computedAt, Date.now(), data?.stale),
    [data?.pushers, data?.computedAt, data?.stale],
  )

  if (!view) return null

  return (
    <section className="ph-wrap" data-testid="push-health-panel" aria-label="入口網推送健康">
      <h3 className="ph-title" data-testid="push-health-headline">{view.headline}</h3>
      <p className="ph-sub" data-testid="push-health-sub">{view.subtitle}</p>

      {view.issues.length > 0 && (
        <div className="ph-issues" data-testid="push-health-issues">
          {view.issues.map((it) => (
            <div
              key={it.feed}
              className={`ph-issue${it.level === 'crit' ? ' is-crit' : ''}`}
              data-testid={`push-issue-${it.feed}`}
            >
              <span className="ph-dot" aria-hidden="true" />
              <div className="ph-name">
                <b>{it.label}</b>
                <span className={`ph-lv${it.level === 'crit' ? ' is-crit' : ' is-warn'}`}>{it.levelText}</span>
              </div>
              {it.dest ? (
                <button type="button" className="ph-pg" onClick={() => { onLeave?.(); goto(it.dest!.hash) }}>
                  看{it.dest.label}
                </button>
              ) : (
                <span className="ph-pg ph-pg-plain">影響：{it.page}</span>
              )}
              <span className="ph-why" title={it.reasonRaw ?? undefined}>{it.reasonText}</span>
              {it.actionHint && <span className="ph-do">{it.actionHint}</span>}
            </div>
          ))}
        </div>
      )}

      <p className="ph-h">依你會看到它的頁面</p>
      <div className="ph-groups" data-testid="push-health-groups">
        {view.groups.map((g) => (
          <details key={g.page} className="ph-g" data-testid={`push-group-${g.page}`}>
            <summary>
              <span className="ph-g-name">{g.page}</span>
              <span className="ph-dots" aria-hidden="true">
                {g.rows.map((r) => (
                  <i
                    key={r.feed}
                    className={r.level === 'crit' ? 'is-crit' : r.level === 'warn' ? 'is-warn' : undefined}
                    title={r.label}
                  />
                ))}
              </span>
              <span
                className="ph-n"
                style={g.badCount > 0 ? { color: g.worstLevel === 'crit' ? CV.crit : CV.warn } : undefined}
              >
                {g.summaryText}
              </span>
            </summary>
            <div className="ph-rows">
              {g.rows.map((r) => (
                <div key={r.feed} className="ph-r" data-testid={`push-row-${r.feed}`}>
                  <div className="ph-r-name">
                    <span>{r.label}</span>
                    {r.level !== 'ok' && (
                      <span className={`ph-lv${r.level === 'crit' ? ' is-crit' : ' is-warn'}`}>{r.levelText}</span>
                    )}
                  </div>
                  <span className="ph-r-items">{r.itemsText ?? ''}</span>
                  <span className="ph-r-chg">{r.changeText}</span>
                  <span className="ph-r-chk">{r.checkedText}</span>
                </div>
              ))}
            </div>
          </details>
        ))}
      </div>
    </section>
  )
}
