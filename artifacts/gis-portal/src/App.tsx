// 翰翰儀表板入口（5.0.0 MERIDIAN）：解鎖狀態、全站 MERIDIAN 外殼、三時態路由（#past／#present／#future／#goal/<code>）與所有既有深連結。
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { HhiChangedContext } from './HhiChanged'
import { DimensionPage } from './DimensionPage'
import { FoodMapView } from './FoodMapView'
import { ArchitectureView } from './ArchitectureView'
import { parseKnowledgeHash } from './knowledgeRoute'
import { KnowledgeView } from './KnowledgeView'
import { TimelineView } from './TimelineView'
import { parseTimelineHash } from './timelineLink'
import { TripsView } from './TripsView'
import { DossierView } from './DossierView'
import { dossierFromHash } from './dossier'
import { dimKeyFromHash } from './dimensionPageModel'
import { IdeasPage } from './IdeasPage'
import { ThoughtPage } from './ThoughtPage'
import { RepoTreePage } from './RepoTreePage'
import { parseIdeasHash } from './ideaMap'
import { YearReview } from './YearReview'
import { yearFromHash } from './yearReviewModel'
import { AdminPanel } from './Dialogs'
import { loginHref } from './authView'
import { DimensionDetail, DimensionPanel, dimensionLinks } from './DimensionDetail'
import { hhiTone } from './format'
import { apiFetchDashboard, apiFetchSites, clearUnlock, readUnlock, type DashboardSummary, type SiteData } from './portalApi'
import { goBack, installLinkInterceptor, restoreWindowScroll, useWindowScrollRegistration } from './navBack'
import { MeridianShell } from './MeridianShell'
import { MeridianHome } from './MeridianHome'
import { TensePage } from './TensePage'
import { GoalPage } from './GoalPage'
import { parseGoalCode, parseTenseRoute } from './timeRulerModel'
import './portal.css'
import './meridian.css'

/** #trips/<id> 的 id（網址編碼還原；格式壞掉就當作找不到） */
function tripIdFromHash(hash: string): string {
  try { return decodeURIComponent(hash.slice('#trips/'.length)) } catch { return hash.slice('#trips/'.length) }
}

const readHash = () => {
  const h = window.location.hash
  // #home 與退場的 #legacy 一律正規化回首頁
  if (h === '#home' || h === '#legacy') {
    try { window.history.replaceState(null, '', window.location.pathname + window.location.search) } catch { /* ignore */ }
    return ''
  }
  if (h === '#graph' || h === '#relations' || h === '#relations/prep') {
    try { window.history.replaceState(null, '', window.location.pathname + window.location.search + '#dossier') } catch { /* ignore */ }
    return '#dossier'
  }
  return h
}

export default function App() {
  const [sites, setSites] = useState<SiteData[]>([])
  const [dashboard, setDashboard] = useState<DashboardSummary[]>([])
  const [dashTick, setDashTick] = useState(0)
  const reloadDashboard = useCallback(() => {
    setDashTick((t) => t + 1)
    window.dispatchEvent(new Event('hhi-changed'))
  }, [])
  const [unlockedPassword, setUnlockedPassword] = useState<string | null>(() => readUnlock())
  const unlocked = !!unlockedPassword
  const [adminOpen, setAdminOpen] = useState(false)
  const [hashRoute, setHashRoute] = useState(readHash)

  useEffect(() => {
    const onHashChange = () => setHashRoute(readHash())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  // 3.27.0 全站「回到原頁」與捲動還原
  useEffect(() => installLinkInterceptor(), [])
  useWindowScrollRegistration()
  useEffect(() => { restoreWindowScroll() }, [hashRoute])

  useEffect(() => {
    if (!unlockedPassword) { setSites([]); return }
    apiFetchSites(unlockedPassword)
      .then((data) => { setSites(data) })
      .catch(() => { /* keep empty sites on error */ })
  }, [unlockedPassword])

  useEffect(() => {
    apiFetchDashboard(unlockedPassword)
      .then(({ summaries, unlocked: ok }) => {
        setDashboard(summaries)
        if (unlockedPassword && !ok) {
          clearUnlock()
          setUnlockedPassword(null)
        }
      })
      .catch(() => { /* keep whatever we have */ })
  }, [unlockedPassword, dashTick])

  const openUrl = useCallback((url: string, isPrivate: boolean) => {
    if (!isPrivate || unlocked) {
      window.open(url, '_blank', 'noopener,noreferrer')
    } else {
      window.location.assign(loginHref(import.meta.env.BASE_URL ?? '/'))
    }
  }, [unlocked])

  const handleSiteClick = useCallback((site: SiteData) => {
    openUrl(site.links[0]?.url ?? '', site.isPrivate)
  }, [openUrl])

  const handleRequestUnlock = useCallback(() => {
    window.location.assign(loginHref(import.meta.env.BASE_URL ?? '/'))
  }, [])

  const handleOpenAdmin = useCallback(() => {
    if (unlockedPassword) setAdminOpen(true)
    else handleRequestUnlock()
  }, [unlockedPassword, handleRequestUnlock])

  // ── 依路由決定主畫面（全部包在 MeridianShell 內，維持頂欄、刻度尺與工具層一致） ──
  const { content, embed } = ((): { content: ReactNode; embed: boolean } => {
    // 目標聚焦室：#goal/<code>
    const goalCode = parseGoalCode(hashRoute)
    if (goalCode !== null) {
      return {
        embed: false,
        content: (
          <GoalPage
            code={goalCode}
            unlocked={unlocked}
            unlockedPassword={unlockedPassword}
            dashboard={dashboard}
            onRequestUnlock={handleRequestUnlock}
          />
        ),
      }
    }

    // 三時態分頁：#past[/tab]、#present[/tab]、#future[/tab]、#view/…、#insight/…
    const tenseRoute = parseTenseRoute(hashRoute)
    if (tenseRoute !== null) {
      return {
        embed: false,
        content: (
          <TensePage
            route={tenseRoute}
            unlocked={unlocked}
            unlockedPassword={unlockedPassword}
            sites={sites}
            dashboard={dashboard}
            onSiteSelect={handleSiteClick}
            onRequestUnlock={handleRequestUnlock}
          />
        ),
      }
    }

    // 既有深連結全部保留可用，並在頂欄時間刻度尺亮對應時態
    const reviewYear = yearFromHash(
      hashRoute,
      Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric' }).format(new Date())),
    )
    if (reviewYear !== null) {
      return {
        embed: true,
        content: <YearReview year={reviewYear} unlocked={unlocked} unlockedPassword={unlockedPassword} toneOf={hhiTone} onRequestUnlock={handleRequestUnlock} />,
      }
    }

    const dossierRoute = dossierFromHash(hashRoute)
    if (dossierRoute !== null) {
      return {
        embed: true,
        content: <DossierView unlockedPassword={unlockedPassword} route={dossierRoute} onRequestUnlock={handleRequestUnlock} />,
      }
    }

    if (hashRoute === '#architecture') {
      return {
        embed: true,
        content: <ArchitectureView unlockedPassword={unlockedPassword} onBack={() => goBack('')} onRequestUnlock={handleRequestUnlock} />,
      }
    }

    if (parseKnowledgeHash(hashRoute) !== null) {
      return {
        embed: true,
        content: <KnowledgeView unlockedPassword={unlockedPassword} onRequestUnlock={handleRequestUnlock} />,
      }
    }

    if (hashRoute === '#repos') {
      return {
        embed: true,
        content: <RepoTreePage unlockedPassword={unlockedPassword} onRequestUnlock={handleRequestUnlock} />,
      }
    }

    if (hashRoute === '#thought') {
      return {
        embed: true,
        content: <ThoughtPage unlockedPassword={unlockedPassword} onRequestUnlock={handleRequestUnlock} />,
      }
    }

    const ideasRoute = parseIdeasHash(hashRoute)
    if (ideasRoute !== null) {
      return {
        embed: true,
        content: <IdeasPage route={ideasRoute} unlockedPassword={unlockedPassword} onRequestUnlock={handleRequestUnlock} />,
      }
    }

    const timelineRoute = parseTimelineHash(hashRoute)
    if (timelineRoute !== null) {
      return {
        embed: true,
        content: <TimelineView unlockedPassword={unlockedPassword} onBack={() => goBack('')} initialDay={timelineRoute.day} from={timelineRoute.from} />,
      }
    }

    if (hashRoute === '#food' || hashRoute === '#food/nearby') {
      return {
        embed: true,
        content: <FoodMapView onBack={() => goBack('')} unlockedPassword={unlockedPassword} autoNearby={hashRoute === '#food/nearby'} />,
      }
    }

    if (hashRoute === '#trips') {
      return {
        embed: true,
        content: <TripsView tripId={null} unlockedPassword={unlockedPassword} />,
      }
    }

    if (hashRoute.startsWith('#trips/')) {
      return {
        embed: true,
        content: <TripsView tripId={tripIdFromHash(hashRoute)} unlockedPassword={unlockedPassword} />,
      }
    }

    const dimKey = dimKeyFromHash(hashRoute)
    if (dimKey) {
      const hhi = dashboard.find((d) => d.subsystemId === 'hhi')
      return {
        embed: true,
        content: (
          <DimensionPage
            dimKey={dimKey}
            hhiData={hhi?.data ?? undefined}
            hhiFetchedAt={hhi?.fetchedAt ?? null}
            hhiError={hhi?.status === 'error'}
            unlocked={unlocked}
            unlockedPassword={unlockedPassword}
            toneOf={hhiTone}
            onRequestUnlock={handleRequestUnlock}
            panel={<DimensionPanel dimKey={dimKey} dashboard={dashboard} pw={unlockedPassword} />}
            detail={<DimensionDetail dimKey={dimKey} dashboard={dashboard} pw={unlockedPassword} />}
            links={dimensionLinks(dimKey, sites, handleSiteClick)}
          />
        ),
      }
    }

    // 預設首頁（# / ''）：MERIDIAN 三欄連續時間視界
    return {
      embed: false,
      content: (
        <MeridianHome
          unlocked={unlocked}
          unlockedPassword={unlockedPassword}
          sites={sites}
          dashboard={dashboard}
          onSiteSelect={handleSiteClick}
          onRequestUnlock={handleRequestUnlock}
        />
      ),
    }
  })()

  return (
    <HhiChangedContext.Provider value={reloadDashboard}>
      <MeridianShell
        hashRoute={hashRoute}
        unlocked={unlocked}
        unlockedPassword={unlockedPassword}
        sites={sites}
        dashboard={dashboard}
        onSiteSelect={handleSiteClick}
        onRequestUnlock={handleRequestUnlock}
        onOpenAdmin={handleOpenAdmin}
        embed={embed}
      >
        {content}
      </MeridianShell>
      {adminOpen && unlockedPassword && (
        <AdminPanel adminPassword={unlockedPassword} onClose={() => setAdminOpen(false)} />
      )}
    </HhiChangedContext.Provider>
  )
}
