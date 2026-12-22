// MERIDIAN 全站外殼（5.0.0）：頂欄（品牌、⌘K 知識搜尋、系統一顆燈、HERMES）＋36px 連續時間刻度尺（[ / ] 平移）＋手機底欄＋工具層（OmniSearch 浮層、系統戰情抽屜、HERMES 浮動對話）。
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AccountBadge } from './AuthGate'
import { ChatDock } from './ChatPanel'
import { OMNI_OPEN, SEA_OPEN } from './HorizonHome'
import { OmniSearch } from './OmniSearch'
import { VersionHistory } from './VersionHistory'
import { prefillHermesChat } from './chatView'
import { FEED_LABEL, PusherHealthPanel, pusherSummary } from './DesktopBoard'
import { PaidServicesPanel } from './PaidServices'
import { ReposSection } from './RepoSection'
import { HermesWarRoomSection } from './WarRoom'
import { CorrectionsPanel, KnowledgeWeekPanel } from './KnowledgeWeekPanel'
import { PushStatsPanel, SearchStatsPanel } from './StatsDrawers'
import { apiFetchBoardPipeline, apiFetchBoardStatus, apiFetchPaidServices, apiFetchUsage } from './boardApi'
import { apiFetchRepos } from './repoApi'
import { apiFetchTopicsData, fetchReportCatalog } from './statsApi'
import { knowledgeWeek, knowledgeWeekText, reportDateText, reportFileHref, userCorrections } from './statusAsideModel'
import { useAsync, useNow } from './homeHooks'
import { badFeedNames, blockState, systemLight, taipeiDate } from './homeView'
import { goto } from './navBack'
import type { DashboardSummary, SiteData } from './portalApi'
import {
  axisKeyDirection, stepZone, TENSE_META, transitionKind, zoneOfHash, zoneToHash, type TenseZone,
} from './timeRulerModel'

type SysTab = 'ops' | 'svc' | 'repos' | 'kb' | 'links'

export function MeridianShell({
  hashRoute,
  unlocked,
  unlockedPassword,
  sites,
  onSiteSelect,
  onRequestUnlock,
  onOpenAdmin,
  embed = false,
  children,
}: {
  hashRoute: string
  unlocked: boolean
  unlockedPassword: string | null
  sites: SiteData[]
  dashboard?: DashboardSummary[]
  onSiteSelect: (site: SiteData) => void
  onRequestUnlock: () => void
  onOpenAdmin: () => void
  /** 內嵌既有全頁子頁時去掉外層 max-width padding，讓子頁保有自己寬度 */
  embed?: boolean
  children: ReactNode
}) {
  const pw = unlocked && unlockedPassword ? unlockedPassword : null
  const now = useNow()
  const nowMs = now.getTime()
  const todayIso = taipeiDate(now)
  const mmdd = `${todayIso.slice(5, 7)}.${todayIso.slice(8, 10)}`

  const [omniOpen, setOmniOpen] = useState(false)
  const [sysOpen, setSysOpen] = useState(false)
  const [sysTab, setSysTab] = useState<SysTab>('ops')

  // 追蹤上次路由以決定相機平移／縮放方向
  const prevHashRef = useRef(hashRoute)
  const transCls = useMemo(() => transitionKind(prevHashRef.current, hashRoute), [hashRoute])
  useEffect(() => { prevHashRef.current = hashRoute }, [hashRoute])

  // 切路由時自動關閉搜尋浮層與系統抽屜
  useEffect(() => { setOmniOpen(false); setSysOpen(false) }, [hashRoute])

  const activeZone: TenseZone = zoneOfHash(hashRoute)

  // ── 系統燈號資料（輕量抓取；抽屜細項只在打開抽屜時才抓） ──
  const pipeline = useAsync(pw, apiFetchBoardPipeline)
  const status = useAsync(pw, apiFetchBoardStatus)
  const usage = useAsync(pw, apiFetchUsage)
  const paid = useAsync(sysOpen ? pw : null, apiFetchPaidServices)
  const repos = useAsync(sysOpen ? pw : null, apiFetchRepos)
  const topicsFeed = useAsync(sysOpen ? pw : null, apiFetchTopicsData)
  const reportLib = useAsync(sysOpen ? pw : null, fetchReportCatalog)

  const pusher = useMemo(() => pusherSummary(status.data?.pushers), [status.data])
  const light = useMemo(() => systemLight({
    nowMs,
    pipeline: { data: pipeline.data, error: pipeline.error },
    status: { data: status.data, error: status.error },
    usage: { data: usage.data, error: usage.error },
    pusher,
    badFeeds: badFeedNames(status.data?.pushers, (f) => FEED_LABEL[f] ?? f),
    deadBlocks: [],
  }), [nowMs, pipeline.data, pipeline.error, status.data, status.error, usage.data, usage.error, pusher])
  const alert = !!pw && (light.level === 'warn' || light.level === 'crit')

  const reposSt = useMemo(() => blockState({
    unlocked: !!pw,
    loading: repos.loading,
    error: repos.error,
    hasData: !!repos.data,
    empty: !!repos.data && repos.data.repos.length === 0,
    nowMs,
    updatedAtMs: repos.data ? Date.parse(repos.data.fetchedAt) : null,
    expectedEveryMin: 30,
  }), [pw, repos.loading, repos.error, repos.data, nowMs])

  // ── 雷射游標位置量測（useEffect + ResizeObserver，不用 useLayoutEffect） ──
  const rulerRef = useRef<HTMLDivElement>(null)
  const [laserStyle, setLaserStyle] = useState<{ transform: string; color: string; visible: boolean }>({
    transform: 'translateX(0px) scaleX(1)',
    color: 'var(--now)',
    visible: false,
  })

  useEffect(() => {
    const ruler = rulerRef.current
    if (!ruler) return
    let rafId = 0
    const measure = () => {
      cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(() => {
        const el = rulerRef.current
        if (!el) return
        const btn = el.querySelector<HTMLElement>(`.axis-stop[data-zone="${activeZone}"]`)
        if (!btn || btn.offsetWidth === 0) {
          setLaserStyle((s) => (s.visible ? { ...s, visible: false } : s))
          return
        }
        const pr = el.getBoundingClientRect()
        const br = btn.getBoundingClientRect()
        const dx = br.left - pr.left - 24
        const sx = br.width / 120
        setLaserStyle({
          transform: `translateX(${dx.toFixed(1)}px) scaleX(${sx.toFixed(3)})`,
          color: TENSE_META[activeZone].colorVar,
          visible: true,
        })
      })
    }
    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    ro?.observe(ruler)
    window.addEventListener('resize', measure, { passive: true })
    return () => {
      cancelAnimationFrame(rafId)
      ro?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [activeZone])

  // 立體首頁自己有「知識海」：先問它，沒有人接手才開浮層
  const [seed, setSeed] = useState<{ q: string; n: number } | undefined>(undefined)
  const openSearch = useCallback(() => {
    setSysOpen(false)
    if (window.dispatchEvent(new Event(SEA_OPEN, { cancelable: true }))) { setSeed(undefined); setOmniOpen(true) }
  }, [])
  useEffect(() => {
    const on = (e: Event) => {
      const q = (e as CustomEvent<string>).detail
      setSeed((s) => (q ? { q, n: (s?.n ?? 0) + 1 } : undefined))
      setSysOpen(false)
      setOmniOpen(true)
    }
    window.addEventListener(OMNI_OPEN, on)
    return () => window.removeEventListener(OMNI_OPEN, on)
  }, [])

  // ── 鍵盤快捷鍵：[ / ] 沿時間軸切換時態、⌘K／Ctrl+K 開知識搜尋、Esc 關浮層 ──
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (omniOpen) { e.preventDefault(); setOmniOpen(false); return }
        if (sysOpen) { e.preventDefault(); setSysOpen(false); return }
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSysOpen(false)
        if (omniOpen) setOmniOpen(false)
        else openSearch()
        return
      }
      if (omniOpen || sysOpen) return
      const target = e.target as HTMLElement | null
      const dir = axisKeyDirection(e, target?.tagName, !!target?.isContentEditable)
      if (dir !== 0) {
        const next = stepZone(activeZone, dir)
        if (next !== activeZone) {
          e.preventDefault()
          goto(zoneToHash(next))
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeZone, omniOpen, sysOpen, openSearch])

  const openHermes = useCallback(() => {
    if (!pw) { onRequestUnlock(); return }
    window.dispatchEvent(new Event('hermes-chat-toggle'))
  }, [pw, onRequestUnlock])

  const navToZone = useCallback((z: TenseZone) => {
    goto(zoneToHash(z))
  }, [])

  const kbTopics = topicsFeed.data?.value?.topics ?? null
  const openKbTopic = useCallback((id: string) => {
    goto(`#knowledge/${encodeURIComponent(id)}`)
    setSysOpen(false)
  }, [])

  return (
    <div className="m-shell" data-testid="meridian-shell" data-zone={activeZone}>
      <div className="chrome-top">
        {/* 超薄建築標頭（44px） */}
        <header className="m-topbar">
          <div className="m-topbar-in">
            <button
              type="button"
              className="m-brand"
              data-testid="m-brand"
              aria-label="翰翰儀表板時間總覽"
              onClick={() => goto('')}
            >
              <span className="m-brand-crosshair" aria-hidden="true"><span className="m-brand-core" /></span>
              <span className="m-brand-name">翰翰儀表板</span>
              <span className="m-brand-code">MERIDIAN // v5.0</span>
            </button>

            <div className="m-top-tools">
              <button
                type="button"
                className="m-tool-item"
                data-testid="m-btn-omni"
                aria-label="知識搜尋與指令"
                onClick={openSearch}
              >
                <span className="m-mono" style={{ color: 'var(--now)' }} aria-hidden="true">⌕</span>
                <span className="m-tool-lbl">知識搜尋</span>
                <span className="m-tool-kbd">⌘K</span>
              </button>

              <span className="m-tool-sep" aria-hidden="true" />

              <button
                type="button"
                className={`m-tool-item${alert ? ' is-alert' : ''}`}
                data-testid="m-btn-sys"
                aria-label="系統狀態與維運工具"
                aria-expanded={sysOpen}
                onClick={() => { setOmniOpen(false); setSysOpen((v) => !v) }}
              >
                <span
                  className={`m-lamp${light.level === 'crit' ? ' crit' : light.level === 'warn' ? ' warn' : ''}`}
                  aria-hidden="true"
                />
                <span className="m-tool-lbl">
                  {!pw ? '系統' : light.level === 'crit' ? '系統異常' : light.level === 'warn' ? '系統提醒' : '全綠'}
                </span>
              </button>

              <span className="m-tool-sep" aria-hidden="true" />

              <button
                type="button"
                className="m-tool-item"
                data-testid="m-btn-hermes"
                aria-label="開啟 HERMES 浮動對話"
                onClick={openHermes}
              >
                <span style={{ color: 'var(--now)' }} aria-hidden="true">◈</span>
                <span className="m-tool-lbl">HERMES</span>
              </button>

              <span className="m-tool-sep m-tool-lbl" aria-hidden="true" />
              <span className="m-tool-lbl"><VersionHistory /></span>
              <span className="m-tool-lbl"><AccountBadge /></span>
            </div>
          </div>
        </header>

        {/* 連續時間標尺（36px，桌機） */}
        <nav className="ruler-bar" aria-label="連續時間軸導覽" data-testid="time-ruler">
          <div className="ruler-in" ref={rulerRef}>
            <div className="ruler-seg">
              <button
                type="button"
                className="axis-stop"
                data-zone="past"
                aria-current={activeZone === 'past' ? 'page' : undefined}
                onClick={() => navToZone('past')}
              >
                <span className="stop-dot" aria-hidden="true" />
                <span>◂ 過去 PAST</span>
              </button>
              <span className="axis-hint">心得 · 判準 · 報告</span>
            </div>

            <div className="ruler-seg center">
              <button
                type="button"
                className="axis-stop"
                data-zone="home"
                aria-current={activeZone === 'home' ? 'page' : undefined}
                onClick={() => navToZone('home')}
              >
                <span className="stop-dot" aria-hidden="true" />
                <span>全景軸線</span>
              </button>
              <span className="m-dim m-mono" aria-hidden="true">/</span>
              <button
                type="button"
                className="axis-stop"
                data-zone="present"
                aria-current={activeZone === 'present' ? 'page' : undefined}
                onClick={() => navToZone('present')}
              >
                <span className="stop-dot" aria-hidden="true" />
                <span>● 此刻 {mmdd}</span>
              </button>
            </div>

            <div className="ruler-seg right">
              <span className="axis-hint">目標 · 想法 · [ ] 切換</span>
              <button
                type="button"
                className="axis-stop"
                data-zone="future"
                aria-current={activeZone === 'future' ? 'page' : undefined}
                onClick={() => navToZone('future')}
              >
                <span>未來 FUTURE ▸</span>
                <span className="stop-dot" aria-hidden="true" />
              </button>
            </div>

            <div className="ruler-ticks" aria-hidden="true" />
            <div
              className="ruler-laser"
              aria-hidden="true"
              style={{
                transform: laserStyle.transform,
                backgroundColor: laserStyle.color,
                boxShadow: `0 0 12px ${laserStyle.color}`,
                opacity: laserStyle.visible ? 1 : 0,
              }}
            />
          </div>
        </nav>

        {/* 系統異常浮升細條 */}
        {alert && (
          <div className="alert-ticker" data-testid="m-alert-ticker">
            <button
              type="button"
              className="alert-ticker-btn"
              onClick={() => { setSysTab('ops'); setSysOpen(true) }}
            >
              <span>⚠ <strong>系統提醒：</strong>{light.headline}</span>
              <span className="m-mono">展開戰情抽屜 →</span>
            </button>
          </div>
        )}
      </div>

      {/* 主視界 */}
      <div className="m-scroll" id="meridian-scroll">
        <main
          className={`viewport-stage m-stage-wrap${embed ? ' viewport-stage--embed' : ''} ${transCls}`}
          key={activeZone}
        >
          {children}
        </main>
      </div>

      {/* 手機底部四鍵時態列（≤760px） */}
      <nav className="mobile-rail" aria-label="手機時間軸導覽" data-testid="mobile-rail">
        <div className="mobile-rail-grid">
          <button
            type="button"
            className="mrail-btn"
            data-zone="home"
            aria-current={activeZone === 'home' ? 'page' : undefined}
            onClick={() => navToZone('home')}
          >
            <span aria-hidden="true">◎</span><span>全景</span>
          </button>
          <button
            type="button"
            className="mrail-btn"
            data-zone="past"
            aria-current={activeZone === 'past' ? 'page' : undefined}
            onClick={() => navToZone('past')}
          >
            <span style={{ color: 'var(--past)' }} aria-hidden="true">◂</span><span>過去</span>
          </button>
          <button
            type="button"
            className="mrail-btn"
            data-zone="present"
            aria-current={activeZone === 'present' ? 'page' : undefined}
            onClick={() => navToZone('present')}
          >
            <span style={{ color: 'var(--now)' }} aria-hidden="true">●</span><span>此刻</span>
          </button>
          <button
            type="button"
            className="mrail-btn"
            data-zone="future"
            aria-current={activeZone === 'future' ? 'page' : undefined}
            onClick={() => navToZone('future')}
          >
            <span style={{ color: 'var(--future)' }} aria-hidden="true">▸</span><span>未來</span>
          </button>
        </div>
      </nav>

      {/* 工具層 1：⌘K 全站知識搜尋（沿用既有 OmniSearch） */}
      {omniOpen && (
        <div
          className="m-overlay-mask"
          data-testid="m-omni-modal"
          role="dialog"
          aria-modal="true"
          aria-label="全站知識搜尋與指令"
          onClick={(e) => { if (e.target === e.currentTarget) setOmniOpen(false) }}
        >
          <div className="m-omni-sheet">
            <div className="m-omni-head">
              <span className="m-kicker m-kicker-now">OMNISEARCH // 知識搜尋與指令（輸入 &gt; 看捷徑）</span>
              <button type="button" className="hair-btn sm" onClick={() => setOmniOpen(false)}>ESC 關閉</button>
            </div>
            <OmniSearch
              pw={pw}
              seed={seed}
              sites={sites}
              onSelectSite={(site) => { setOmniOpen(false); onSiteSelect(site) }}
              onOpenIdeas={() => { setOmniOpen(false); goto('#ideas') }}
              onOpenChat={(text) => {
                setOmniOpen(false)
                if (pw) prefillHermesChat(text ?? '')
                else onRequestUnlock()
              }}
              onRequestUnlock={() => { setOmniOpen(false); onRequestUnlock() }}
            />
          </div>
        </div>
      )}

      {/* 工具層 2：單燈系統戰情與維運抽屜（收納原首頁所有工具與維運區塊） */}
      {sysOpen && (
        <div
          className="m-drawer-mask"
          data-testid="m-sys-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="系統戰情與維運工具"
          onClick={(e) => { if (e.target === e.currentTarget) setSysOpen(false) }}
        >
          <div className="m-drawer-sheet">
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <div className="m-kicker">UTILITY LAYER // 退居幕後</div>
                <h2 style={{ margin: '4px 0 0', fontSize: '1.08rem', fontWeight: 600 }}>系統戰情與維運工具</h2>
              </div>
              <button type="button" className="hair-btn sm" onClick={() => setSysOpen(false)}>關閉 ×</button>
            </div>

            <div className="m-drawer-tabs" role="tablist" aria-label="系統抽屜分頁">
              {([
                ['ops', '戰情室'],
                ['svc', '付費服務'],
                ['repos', '倉庫索引'],
                ['kb', '知識這週與統計'],
                ['links', '工具與設定'],
              ] as const).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={sysTab === k}
                  className={`hair-btn sm${sysTab === k ? ' accent' : ''}`}
                  onClick={() => setSysTab(k)}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {!pw ? (
              <div className="m-drawer-section">
                <p className="m-muted" style={{ margin: 0, fontSize: '0.84rem' }}>解鎖後可檢視管線戰情、付費服務、倉庫索引與知識統計。</p>
                <button type="button" className="hair-btn accent" onClick={onRequestUnlock}>🔒 解鎖後顯示</button>
              </div>
            ) : (
              <>
                {sysTab === 'ops' && (
                  <div className="m-drawer-section">
                    <PusherHealthPanel pw={pw} />
                    <HermesWarRoomSection unlocked={unlocked} unlockedPassword={unlockedPassword} onRequestUnlock={onRequestUnlock} />
                  </div>
                )}

                {sysTab === 'svc' && (
                  <div className="m-drawer-section">
                    <PaidServicesPanel pw={pw} usage={usage.data} paid={paid.data} />
                  </div>
                )}

                {sysTab === 'repos' && (
                  <div className="m-drawer-section">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="m-kicker">GITHUB 倉庫索引</span>
                      <button type="button" className="hair-btn sm accent" onClick={() => goto('#repos')}>開倉庫問題樹 →</button>
                    </div>
                    <ReposSection st={reposSt} data={repos.data} now={now} onRequestUnlock={onRequestUnlock} onRetry={repos.reload} />
                  </div>
                )}

                {sysTab === 'kb' && (
                  <div className="m-drawer-section">
                    {kbTopics ? (
                      <>
                        <div className="m-kicker">知識庫這週：{knowledgeWeekText(knowledgeWeek(kbTopics, now))}</div>
                        <KnowledgeWeekPanel topics={kbTopics} now={now} onOpenTopic={openKbTopic} />
                        <div className="m-kicker" style={{ marginTop: 12 }}>你的更正：{userCorrections(kbTopics)} 筆已生效</div>
                        <CorrectionsPanel topics={kbTopics} onOpenTopic={openKbTopic} />
                      </>
                    ) : (
                      <p className="m-muted" style={{ margin: 0, fontSize: '0.82rem' }}>
                        {topicsFeed.loading ? '載入知識庫摘要中…' : '尚無知識庫摘要資料'}
                      </p>
                    )}
                    <div className="m-kicker" style={{ marginTop: 12 }}>搜尋與推送統計（近 14 天）</div>
                    <SearchStatsPanel pw={pw} />
                    <PushStatsPanel pw={pw} />
                  </div>
                )}

                {sysTab === 'links' && (
                  <div className="m-drawer-section">
                    <div className="m-kicker">全站直達入口</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      <button type="button" className="hair-btn sm" onClick={() => goto('#knowledge')}>知識題目牆</button>
                      <button type="button" className="hair-btn sm" onClick={() => goto('#architecture')}>知識庫架構</button>
                      <button type="button" className="hair-btn sm" onClick={() => goto('#repos')}>倉庫問題樹</button>
                      <button type="button" className="hair-btn sm" onClick={() => goto('#year')}>年度回顧</button>
                      <button type="button" className="hair-btn sm" onClick={() => goto('#food/nearby')}>📍 附近美食</button>
                      <button type="button" className="hair-btn sm" onClick={() => { setSysOpen(false); onOpenAdmin() }}>⚙ 管理後台</button>
                    </div>

                    {(() => {
                      const base = import.meta.env.BASE_URL ?? '/'
                      const rc = reportLib.data?.value ?? null
                      return (
                        <div className="m-drawer-section" data-testid="sys-reports">
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                            <span className="m-kicker">📑 報告庫</span>
                            <a
                              href={reportFileHref(base, 'index.html')}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="hair-btn sm accent"
                              data-testid="sys-reports-all"
                            >
                              開啟全部報告{rc && rc.available ? `（${rc.count} 份）` : ''} ↗
                            </a>
                          </div>
                          {rc && !rc.available && (
                            <p className="m-muted" style={{ margin: 0, fontSize: '0.78rem' }}>{rc.reason}</p>
                          )}
                          {rc && rc.available && rc.latest.length > 0 && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              {rc.latest.slice(0, 5).map((r) => (
                                <a
                                  key={r.path}
                                  href={reportFileHref(base, r.path)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="mini-idea-row"
                                  data-testid="sys-report-item"
                                  style={{ textDecoration: 'none' }}
                                >
                                  <span>{r.title}</span>
                                  <span className="m-mono m-dim" style={{ flexShrink: 0 }}>{reportDateText(r.date)} ↗</span>
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      )
                    })()}

                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, paddingTop: 12, borderTop: '1px solid var(--hair)' }}>
                      <VersionHistory />
                      <AccountBadge />
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* 工具層 3：獨立浮動 HERMES 對話（既有 ChatDock） */}
      {pw && <ChatDock pw={pw} />}
    </div>
  )
}
