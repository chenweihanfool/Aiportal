// 時態子分頁外殼（5.0.0，對應 spec C4）：
// #past（人生觀、心得島、判準、時間軸、卷宗、思想脈絡）
// #present（六面向、遊記、美食地圖、玩樂）
// #future（目標、想法庫、可能的想法）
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
import type { FutureTab, PastTab, PresentTab, TenseRoute } from './timeRulerModel'

const fetchHistory365 = (pw: string) => fetchHhiHistoryStrict(pw, 365)
const fetchHistory30 = (pw: string) => fetchHhiHistoryStrict(pw, 30)

const PAST_TAB_LIST: ReadonlyArray<{ id: PastTab; label: string }> = [
  { id: 'views', label: '人生觀' },
  { id: 'islands', label: '心得島' },
  { id: 'principles', label: '判準' },
  { id: 'timeline', label: '時間軸' },
  { id: 'dossier', label: '卷宗' },
  { id: 'thought', label: '思想脈絡' },
  { id: 'reports', label: '報告' },
]

const PRESENT_TAB_LIST: ReadonlyArray<{ id: PresentTab; label: string }> = [
  { id: 'dims', label: '六面向' },
  { id: 'trips', label: '遊記' },
  { id: 'food', label: '美食地圖' },
  { id: 'play', label: '玩樂' },
]

const FUTURE_TAB_LIST: ReadonlyArray<{ id: FutureTab; label: string }> = [
  { id: 'goals', label: '目標' },
  { id: 'ideas', label: '想法庫' },
  { id: 'maybe', label: '可能的想法' },
]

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

/** #present/dims 六面向總覽光譜表（點擊展開詳細或跳進 #dim/<key>） */
function PresentDimsOverview({
  unlocked,
  unlockedPassword,
  dashboard,
  onRequestUnlock,
}: {
  unlocked: boolean
  unlockedPassword: string | null
  dashboard: DashboardSummary[]
  onRequestUnlock: () => void
}) {
  const pw = unlocked && unlockedPassword ? unlockedPassword : null
  const now = useNow()
  const nowMs = now.getTime()
  const todayIso = taipeiDate(now)
  const history30 = useAsync(pw, fetchHistory30)
  const history365 = useAsync(pw, fetchHistory365)
  const food = useAsync(pw, apiFetchFood)
  const companion = useAsync(pw, apiFetchCompanion)
  const personActions = useAsync(pw, apiFetchPersonActions)
  const dailyLife = useAsync(pw, apiFetchDailyLife)
  const hhiSummary = useMemo(() => dashboard.find((d) => d.subsystemId === 'hhi'), [dashboard])
  const breakdown = useMemo(() => buildHhiBreakdown(hhiSummary?.data ?? undefined), [hhiSummary])

  const hhiSt = blockState({
    unlocked: !!pw,
    loading: !hhiSummary?.data && hhiSummary?.status !== 'error',
    error: hhiSummary?.status === 'error',
    hasData: !!breakdown,
    nowMs,
    updatedAtMs: hhiSummary?.fetchedAt ? Date.parse(hhiSummary.fetchedAt) : null,
    expectedEveryMin: EXPECTED_EVERY_MIN.hhi,
  })
  const places = food.data?.places ?? []
  const wantEat = useMemo(() => oldestWantPlace(places, now, 'eat'), [places, now])
  const wantGo = useMemo(() => oldestWantPlace(places, now, 'go'), [places, now])
  const foodSt = blockState({
    unlocked: !!pw,
    loading: food.loading,
    error: food.error,
    hasData: !!food.data,
    empty: !!food.data && places.length === 0,
    nowMs,
    expectedEveryMin: EXPECTED_EVERY_MIN.food,
  })
  const companionSt = blockState({
    unlocked: !!pw,
    loading: companion.loading,
    error: companion.error,
    hasData: !!companion.data,
    nowMs,
    updatedAtMs: companion.data ? Date.parse(companion.data.computedAt) : null,
    expectedEveryMin: 10,
  })
  const actInsight = useMemo(() => activityInsight(history365.data ?? [], dailyLife.data), [history365.data, dailyLife.data])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, padding: '18px 0 32px' }}>
      <StateFrame status={hhiSt} source="幸福指數與六面向" onRequestUnlock={onRequestUnlock}>
        <div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 18, paddingBottom: 18, borderBottom: '1px solid var(--hair)', flexWrap: 'wrap' }}>
            <span className="hhi-huge m-tnum">{breakdown ? Math.round(breakdown.displayed) : '—'}</span>
            <div>
              <div className="m-kicker m-kicker-now">HHI // 今日幸福指數</div>
              <p className="m-muted" style={{ margin: '4px 0 0', fontSize: '0.82rem' }}>點任一面向進入詳細走勢、構成與子系統明細。</p>
            </div>
          </div>

          <div className="dim-spectrum" style={{ marginTop: 12 }}>
            {(breakdown?.rows ?? []).map((row) => {
              const def = dimensionOf(row.key)
              const color = def?.color ?? '#83949c'
              const val = row.value !== null ? Math.round(row.value) : null
              const ser = history30.data ? dimensionSeries(history30.data, row.key, todayIso) : null
              const delta = ser?.delta ?? null
              return (
                <div key={row.key} style={{ borderBottom: '1px solid var(--hair)', padding: '14px 4px' }}>
                  <button
                    type="button"
                    className="dim-line-row"
                    style={{ borderBottom: 'none', padding: '4px 0' }}
                    onClick={() => goto(dimHash(row.key))}
                  >
                    <span className="dim-swatch" style={{ background: color }} />
                    <span className="dim-name">{def?.icon} {def?.label ?? row.label}</span>
                    <span className="dim-val m-tnum">{val ?? '—'}</span>
                    <span className="dim-bar-track">
                      <span
                        className="dim-bar-fill"
                        style={{ width: '100%', transform: `scaleX(${val !== null ? val / 100 : 0})`, background: color }}
                      />
                    </span>
                    <span className={`dim-delta ${delta === null ? 'm-dim' : delta >= 0 ? 'hhi-delta-up' : 'hhi-delta-dn'}`}>
                      {delta === null ? '—' : `${delta >= 0 ? '▲' : '▼'}${Math.abs(delta)}`}
                    </span>
                  </button>
                  {def && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', marginTop: 6, paddingLeft: 18, flexWrap: 'wrap' }}>
                      <span className="m-muted" style={{ fontSize: '0.78rem' }}>{def.about.measures}</span>
                      <button type="button" className="hair-btn sm accent" onClick={() => goto(dimHash(row.key))}>
                        進入 {def.label} 頁 ▸
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {/* 面向快捷入口（含所有 6 面向確保沒分數時也點得到） */}
          {(!breakdown || breakdown.rows.length === 0) && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
              {DIMENSIONS.map((d) => (
                <button key={d.key} type="button" className="hair-btn sm" onClick={() => goto(dimHash(d.key))}>
                  {d.icon} {d.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </StateFrame>

      {/* 想吃／想去最久沒去小盒＋想玩清單（對應舊 StatusAside st-fun-eat／st-fun-go 與 WishList） */}
      <section className="m-present-panel" data-testid="present-fun-box" aria-label="想吃想去與想玩清單">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
          <span className="m-kicker m-kicker-now">FUN // 想吃・想去・想玩清單</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="hair-btn sm" onClick={() => goto('#present/food')}>開美食地圖 →</button>
            <button type="button" className="hair-btn sm" onClick={() => goto('#present/play')}>開玩樂面向 →</button>
          </div>
        </div>
        <StateFrame
          status={foodSt}
          source="想吃／想去地點"
          onRequestUnlock={onRequestUnlock}
          onRetry={food.reload}
          empty={<p className="m-muted" style={{ margin: 0, fontSize: '0.82rem' }}>還沒有想吃或想去的地點紀錄。</p>}
        >
          <div className="present-want-grid">
            <button
              type="button"
              className="present-want-card"
              data-testid="st-fun-eat"
              onClick={() => goto('#present/food')}
            >
              <span className="m-kicker">{KIND_ICON.food} 最久沒去的想吃</span>
              {wantEat ? (
                <>
                  <strong>{wantEat.place.name}</strong>
                  <span className="m-muted">
                    {wantEat.place.area ? `${wantEat.place.area}・` : ''}{statusLabelFor(wantEat.place.kind, 'want')} {wantEat.days} 天了
                  </span>
                </>
              ) : (
                <span className="m-muted">目前沒有待吃的店</span>
              )}
            </button>
            <button
              type="button"
              className="present-want-card"
              data-testid="st-fun-go"
              onClick={() => goto('#present/food')}
            >
              <span className="m-kicker">📍 最久沒去的想去</span>
              {wantGo ? (
                <>
                  <strong>{wantGo.place.name}</strong>
                  <span className="m-muted">
                    {wantGo.place.area ? `${wantGo.place.area}・` : ''}{statusLabelFor(wantGo.place.kind, 'want')} {wantGo.days} 天了
                  </span>
                </>
              ) : (
                <span className="m-muted">目前沒有待去的景點</span>
              )}
            </button>
          </div>
        </StateFrame>
        <WishList pw={pw} />
      </section>

      {/* 陪伴人物行動（歷年今天、很久沒聯絡＋已聯絡／暫緩 30 天／不再提醒、什麼事讓你變好） */}
      <section className="m-present-panel" data-testid="present-companion-box" aria-label="陪伴與聯絡提醒">
        <div className="m-kicker m-kicker-now" style={{ marginBottom: 10 }}>COMPANION // 陪伴與聯絡提醒</div>
        <CompanionSection
          st={companionSt}
          data={companion.data}
          insight={actInsight}
          onRequestUnlock={onRequestUnlock}
          onRetry={companion.reload}
          pw={pw}
          today={todayIso}
          actions={personActions.data ?? undefined}
          onActionsChange={personActions.reload}
          actionsReady={personActions.data !== null}
        />
      </section>
    </div>
  )
}

export function TensePage({
  route,
  unlocked,
  unlockedPassword,
  sites,
  dashboard,
  onSiteSelect,
  onRequestUnlock,
}: {
  route: TenseRoute
  unlocked: boolean
  unlockedPassword: string | null
  sites: SiteData[]
  dashboard: DashboardSummary[]
  onSiteSelect: (site: SiteData) => void
  onRequestUnlock: () => void
}) {
  const pw = unlocked && unlockedPassword ? unlockedPassword : null
  const now = useNow()

  useScrollRestore(`tense-${route.tense}-${route.tab}`, () => document.getElementById('meridian-scroll'))

  const needIslandsData = route.tense === 'past' && (route.tab === 'views' || route.tab === 'islands')
  const ideasRes = useAsync(needIslandsData ? pw : null, apiFetchIdeas)
  const historyRes = useAsync(needIslandsData ? pw : null, fetchHistory365)
  const hhiScores = useMemo(() => scoreByDate(historyRes.data ?? []), [historyRes.data])
  const hhiSummary = useMemo(() => dashboard.find((d) => d.subsystemId === 'hhi'), [dashboard])

  const tabs = route.tense === 'past' ? PAST_TAB_LIST : route.tense === 'present' ? PRESENT_TAB_LIST : FUTURE_TAB_LIST
  const kickerCls = route.tense === 'past' ? 'm-kicker-past' : route.tense === 'future' ? 'm-kicker-future' : 'm-kicker-now'
  const kickerText = route.tense === 'past'
    ? 'PAST // 過去沉澱與演變'
    : route.tense === 'present'
      ? 'PRESENT // 此刻遙測與體驗'
      : 'FUTURE // 總體目標與想法軌道'
  const tabTone = route.tense === 'past' ? 'past' : route.tense === 'future' ? 'future' : ''

  return (
    <div data-testid={`tense-page-${route.tense}`} data-tab={route.tab}>
      <div className="context-bar">
        <div className="context-bar-left">
          <BackToOrigin
            fallback={
              <button type="button" className="nav-back" data-testid="back-origin" onClick={() => goBack('')}>
                ‹ 回到 首頁
              </button>
            }
          />
          <span className={`m-kicker ${kickerCls}`}>{kickerText}</span>
        </div>

        <nav className="submode-tabs" aria-label={`${route.tense} 子分頁`}>
          {tabs.map((t) => {
            const active = route.tab === t.id
            const defaultTab = tabs[0]!.id
            const targetHash = t.id === defaultTab ? `#${route.tense}` : `#${route.tense}/${t.id}`
            return (
              <button
                key={t.id}
                type="button"
                className={`submode-tab ${tabTone}${active ? ' active' : ''}`}
                aria-current={active ? 'page' : undefined}
                data-testid={`tense-tab-${t.id}`}
                onClick={() => gotoLateral(targetHash)}
              >
                {t.label}
              </button>
            )
          })}
        </nav>
      </div>

      <div className="m-tense-embed">
        {route.tense === 'past' && (route.tab === 'views' || route.tab === 'islands') && (
          <InsightIslands
            pw={pw}
            now={now}
            onRequestUnlock={onRequestUnlock}
            ideas={ideasRes.data?.ideas ?? null}
            onOpenIdea={(id) => goto(`#ideas/${encodeURIComponent(id)}`)}
            hhiScores={hhiScores}
          />
        )}
        {route.tense === 'past' && route.tab === 'principles' && (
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
        {route.tense === 'past' && route.tab === 'thought' && (
          <ThoughtPage unlockedPassword={pw} onRequestUnlock={onRequestUnlock} />
        )}

        {route.tense === 'present' && route.tab === 'dims' && (
          <PresentDimsOverview
            unlocked={unlocked}
            unlockedPassword={pw}
            dashboard={dashboard}
            onRequestUnlock={onRequestUnlock}
          />
        )}
        {route.tense === 'present' && route.tab === 'trips' && (
          <TripsView tripId={null} unlockedPassword={pw} />
        )}
        {route.tense === 'present' && route.tab === 'food' && (
          <FoodMapView onBack={() => goBack('')} unlockedPassword={pw} />
        )}
        {route.tense === 'present' && route.tab === 'play' && (
          <DimensionPage
            dimKey="travel"
            hhiData={hhiSummary?.data ?? undefined}
            hhiFetchedAt={hhiSummary?.fetchedAt ?? null}
            hhiError={hhiSummary?.status === 'error'}
            unlocked={unlocked}
            unlockedPassword={pw}
            toneOf={hhiTone}
            onRequestUnlock={onRequestUnlock}
            panel={<DimensionPanel dimKey="travel" dashboard={dashboard} pw={pw} />}
            detail={<DimensionDetail dimKey="travel" dashboard={dashboard} pw={pw} />}
            links={dimensionLinks('travel', sites, onSiteSelect)}
          />
        )}

        {route.tense === 'future' && route.tab === 'goals' && (
          <GoalsPanel pw={pw} onRequestUnlock={onRequestUnlock} />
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
