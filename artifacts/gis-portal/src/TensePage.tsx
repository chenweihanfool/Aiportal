// 完整內容頁的外殼（5.0.0 起；6.0.0 起分頁歸屬見 timeRulerModel 的 TAB_LIST，沿用舊網址）：
// 記得什麼（心得、時間軸、案件與人、報告）／過得怎樣（遊記、美食地圖）／往哪裡走（人生觀、判準、思想脈絡、想法庫、可能的想法）
// 子分頁直接嵌既有元件，不重寫既有內部版面，並完整保留 <BackToOrigin> 與捲動還原。
import { useMemo, useState } from 'react'
import { BackToOrigin } from './BackToOrigin'
import { DimensionDetail, DimensionPanel, dimensionLinks } from './DimensionDetail'
import { DimensionPage } from './DimensionPage'
import { DossierView } from './DossierView'
import { FoodMapView } from './FoodMapView'
import { GoalsPanel } from './GoalsPanel'
import { WishList } from './HhiV4Panels'
import { CompanionSection } from './HomeSections'
import { IdeasPage } from './IdeasPage'
import { InsightIslands } from './InsightIslands'
import { StateFrame } from './StateFrame'
import { ThoughtPage } from './ThoughtPage'
import { TimelineView } from './TimelineView'
import { TripsView } from './TripsView'
import { apiFetchIdeas } from './boardApi'
import { buildHhiBreakdown } from './boardView'
import { activityInsight, apiFetchCompanion, apiFetchPersonActions } from './companion'
import { DIMENSIONS, dimensionOf } from './dimensions'
import { dimHash } from './dimensionPageModel'
import { apiFetchFood } from './foodApi'
import { KIND_ICON, statusLabelFor } from './foodMap'
import { hhiTone } from './format'
import { scoreByDate } from './hhiBorn'
import { fetchHhiHistoryStrict } from './homeApi'
import { ReportsShelf } from './ReportsShelf'
import { useAsync, useNow } from './homeHooks'
import { blockState, dimensionSeries, EXPECTED_EVERY_MIN, oldestWantPlace, taipeiDate } from './homeView'
import { apiFetchDailyLife } from './milestones'
import { goBack, goto, gotoLateral, useScrollRestore } from './navBack'
import type { DashboardSummary, SiteData } from './portalApi'
import { apiFetchPrinciples, apiPostPrincipleNote } from './principleApi'
import { TAB_LIST, TENSE_META, type TenseRoute } from './timeRulerModel'

const fetchHistory365 = (pw: string) => fetchHhiHistoryStrict(pw, 365)
const fetchHistory30 = (pw: string) => fetchHhiHistoryStrict(pw, 30)

/** #past/principles 專用檢視：細線列出每條判準與演變輪次，並支援「說歪了」回饋 */
function PrinciplesLedger({ pw, onRequestUnlock }: { pw: string | null; onRequestUnlock: () => void }) {
  const now = useNow()
  const res = useAsync(pw, apiFetchPrinciples)
  const [noteFor, setNoteFor] = useState<string | null>(null)
  const [noteText, setNoteText] = useState('')
  const [sent, setSent] = useState<Record<string, string>>({})

  const st = blockState({
    unlocked: !!pw,
    loading: res.loading,
    error: res.error,
    hasData: !!res.data,
    empty: !res.loading && !res.error && !res.data,
    nowMs: now.getTime(),
  })

  const sendNote = async (pid: string) => {
    if (!pw || !noteText.trim()) return
    try {
      await apiPostPrincipleNote(pw, pid, noteText.trim())
      setSent((m) => ({ ...m, [pid]: '已送出回饋，下一輪管線會參考' }))
      setNoteFor(null)
      setNoteText('')
    } catch {
      setSent((m) => ({ ...m, [pid]: '送出失敗，請稍後再試' }))
    }
  }

  return (
    <StateFrame
      status={st}
      source="你的判準"
      onRequestUnlock={onRequestUnlock}
      onRetry={res.reload}
      empty={<p className="m-muted" style={{ padding: '20px 0' }}>還沒有整理出判準資料。</p>}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
        {(res.data?.items ?? []).map((p) => (
          <article key={p.id} style={{ padding: '18px 0', borderBottom: '1px solid var(--hair)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="m-kicker m-kicker-past">{p.id}</span>
                <strong style={{ fontSize: '0.96rem' }}>{p.name}</strong>
                {p.state && <span className="tag-line tag-past">{p.state}</span>}
              </div>
              <span className="m-mono m-dim" style={{ fontSize: '0.72rem' }}>演變 {p.rounds.length} 輪</span>
            </div>
            <p style={{ margin: '0 0 10px', fontSize: '0.96rem', color: 'var(--ink-0)', lineHeight: 1.5 }}>{p.text}</p>
            {p.use && <p className="m-muted" style={{ margin: '0 0 10px', fontSize: '0.8rem' }}>用法：{p.use}</p>}
            {p.rounds.length > 0 && (
              <details>
                <summary className="m-mono m-dim" style={{ fontSize: '0.72rem', cursor: 'pointer' }}>查看 {p.rounds.length} 輪演變歷程</summary>
                <div style={{ marginTop: 10, paddingLeft: 14, borderLeft: '1px solid var(--hair-mid)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {p.rounds.map((r, i) => (
                    <div key={i} style={{ fontSize: '0.8rem' }}>
                      <div className="m-mono m-dim" style={{ fontSize: '0.7rem' }}>{r.date} · {r.act}</div>
                      {r.text && <div style={{ color: 'var(--ink-1)', marginTop: 2 }}>{r.text}</div>}
                      {r.why && <div className="m-muted" style={{ marginTop: 2 }}>{r.why}</div>}
                    </div>
                  ))}
                </div>
              </details>
            )}
            <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="hair-btn sm"
                onClick={() => { setNoteFor(noteFor === p.id ? null : p.id); setNoteText('') }}
              >
                {noteFor === p.id ? '取消' : '說歪了？留備註'}
              </button>
              {sent[p.id] && <span className="m-mono" style={{ fontSize: '0.72rem', color: 'var(--ok)' }}>{sent[p.id]}</span>}
            </div>
            {noteFor === p.id && (
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <input
                  type="text"
                  className="line-input"
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="寫下哪裡不對或想補充的意思…"
                />
                <button type="button" className="hair-btn sm violet" onClick={() => void sendNote(p.id)}>送出</button>
              </div>
            )}
          </article>
        ))}
      </div>
    </StateFrame>
  )
}

export function TensePage({
  route,
  unlocked,
  unlockedPassword,
  onRequestUnlock,
}: {
  route: TenseRoute
  unlocked: boolean
  unlockedPassword: string | null
  onRequestUnlock: () => void
}) {
  const pw = unlocked && unlockedPassword ? unlockedPassword : null
  const now = useNow()

  useScrollRestore(`tense-${route.tense}-${route.tab}`, () => document.getElementById('meridian-scroll'))

  const needIslandsData = (route.tab === 'views' || route.tab === 'islands')
  const ideasRes = useAsync(needIslandsData ? pw : null, apiFetchIdeas)
  const historyRes = useAsync(needIslandsData ? pw : null, fetchHistory365)
  const hhiScores = useMemo(() => scoreByDate(historyRes.data ?? []), [historyRes.data])

  const tabs = TAB_LIST[route.tense]
  const home = TENSE_META[route.tense]

  return (
    <div data-testid={`tense-page-${route.tense}`} data-tab={route.tab}>
      <div className="context-bar">
        <div className="context-bar-left">
          <BackToOrigin
            fallback={
              <button type="button" className="nav-back" data-testid="back-origin" onClick={() => goBack(home.hash)}>
                ‹ 回到 {home.label}
              </button>
            }
          />
          <button type="button" className="hsk-place" onClick={() => goto(home.hash)}>{home.label}</button>
        </div>

        <nav className="submode-tabs" aria-label={`${home.label}的完整頁面`}>
          {tabs.map((t) => {
            const active = route.tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                className={`submode-tab${active ? ' active' : ''}`}
                aria-current={active ? 'page' : undefined}
                data-testid={`tense-tab-${t.id}`}
                onClick={() => gotoLateral(t.hash)}
              >
                {t.label}
              </button>
            )
          })}
        </nav>
      </div>

      <div className="m-tense-embed">
        {(route.tab === 'views' || route.tab === 'islands') && (
          <InsightIslands
            pw={pw}
            now={now}
            onRequestUnlock={onRequestUnlock}
            ideas={ideasRes.data?.ideas ?? null}
            onOpenIdea={(id) => goto(`#ideas/${encodeURIComponent(id)}`)}
            hhiScores={hhiScores}
          />
        )}
        {route.tense === 'future' && route.tab === 'principles' && (
          <PrinciplesLedger pw={pw} onRequestUnlock={onRequestUnlock} />
        )}
        {route.tense === 'past' && route.tab === 'timeline' && (
          <TimelineView unlockedPassword={pw} onBack={() => goBack('')} />
        )}
        {route.tense === 'past' && route.tab === 'dossier' && (
          <DossierView unlockedPassword={pw} route="index" onRequestUnlock={onRequestUnlock} />
        )}
        {route.tense === 'past' && route.tab === 'reports' && (
          <ReportsShelf pw={pw} onRequestUnlock={onRequestUnlock} />
        )}
        {route.tense === 'future' && route.tab === 'thought' && (
          <ThoughtPage unlockedPassword={pw} onRequestUnlock={onRequestUnlock} />
        )}

        {route.tense === 'present' && route.tab === 'trips' && (
          <TripsView tripId={null} unlockedPassword={pw} />
        )}
        {route.tense === 'present' && route.tab === 'food' && (
          <FoodMapView onBack={() => goBack('')} unlockedPassword={pw} />
        )}
        {route.tense === 'future' && route.tab === 'ideas' && (
          <IdeasPage route={{ kind: 'latest' }} unlockedPassword={pw} onRequestUnlock={onRequestUnlock} />
        )}
        {route.tense === 'future' && route.tab === 'maybe' && (
          <IdeasPage route={{ kind: 'maybe', card: null }} unlockedPassword={pw} onRequestUnlock={onRequestUnlock} />
        )}
      </div>
    </div>
  )
}
