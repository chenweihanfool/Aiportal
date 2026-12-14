// 過去 → 報告（#past/reports，5.2.0）：報告庫的正式入口。
// 使用者 2026-12-14「我怎麼找不到報告庫了」——改版後只剩系統抽屜深處一個連結；報告是定稿的成果，歸在「過去」。
// 資料：GET /api/reports/catalog（latest 由新到舊）；檔案一律新分頁開。
import { useMemo } from 'react'
import { useAsync } from './homeHooks'
import { fetchReportCatalog } from './statsApi'
import { reportDateText, reportFileHref } from './statusAsideModel'
import { groupByMonth } from './reportsShelfModel'

const BASE = import.meta.env.BASE_URL ?? '/'

export function ReportsShelf({ pw, onRequestUnlock }: { pw: string | null; onRequestUnlock: () => void }) {
  const res = useAsync(pw, fetchReportCatalog)
  const rc = res.data?.value ?? null
  const groups = useMemo(() => (rc && rc.available ? groupByMonth(rc.latest) : []), [rc])
  const allHref = reportFileHref(BASE, 'index.html')

  return (
    <section className="m-present-panel" data-testid="past-reports" aria-label="報告庫">
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <div>
          <div className="m-kicker m-kicker-past">ARCHIVE // 報告庫</div>
          <div className="m-muted" style={{ fontSize: '0.82rem', marginTop: 4 }}>
            {rc && rc.available ? `定稿的報告共 ${rc.count} 份，以下是最近 ${rc.latest.length} 份` : '定稿的 HTML 報告（簡報、分析、成果說明）'}
          </div>
        </div>
        <a href={allHref} target="_blank" rel="noopener noreferrer" className="hair-btn sm accent" data-testid="past-reports-all">
          全部報告{rc && rc.available ? `（${rc.count} 份）` : ''} ↗
        </a>
      </div>

      {!pw ? (
        <button type="button" className="hair-btn sm" onClick={onRequestUnlock}>🔒 解鎖後顯示報告清單</button>
      ) : res.error ? (
        <p className="m-muted" style={{ margin: 0 }}>報告目錄暫時讀不到 <button type="button" className="hair-btn sm" onClick={res.reload}>重試</button></p>
      ) : res.data === null ? (
        <p className="m-muted" style={{ margin: 0 }}>載入報告目錄中…</p>
      ) : rc === null ? (
        <p className="m-muted" style={{ margin: 0 }}>報告庫服務還沒上線</p>
      ) : !rc.available ? (
        <p className="m-muted" style={{ margin: 0 }}>{rc.reason}</p>
      ) : rc.latest.length === 0 ? (
        <p className="m-muted" style={{ margin: 0 }}>還沒有報告</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {groups.map((g) => (
            <div key={g.ym || 'unknown'}>
              <div className="m-kicker m-dim" style={{ marginBottom: 6 }}>{g.ym ? g.ym.replace('-', ' / ') : '日期不明'}</div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {g.items.map((r) => (
                  <a key={r.path} href={reportFileHref(BASE, r.path)} target="_blank" rel="noopener noreferrer"
                    data-testid="past-report-item" className="m-report-row">
                    <span className="m-mono m-dim m-report-date">{r.date ? reportDateText(r.date) : '—'}</span>
                    <span className="m-report-main">
                      <span className="m-report-title">{r.title}</span>
                      {r.summary && <span className="m-report-sum">{r.summary}</span>}
                    </span>
                    <span className="m-report-meta">
                      {r.project && <span className="m-report-tag">{r.project}</span>}
                      <span aria-hidden="true">↗</span>
                    </span>
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
