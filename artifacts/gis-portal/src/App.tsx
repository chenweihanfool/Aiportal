// 翰翰儀表板入口：解鎖狀態、全站外殼、路由。6.0.0 起四個地方與事情頁走 parseStage（MeridianHome 的山海舞台），完整內容頁與舊深連結照舊。
import { Component, useCallback, useEffect, useState, type ReactNode } from 'react'
import { FoodMapView } from './FoodMapView'
import { ArchitectureView } from './ArchitectureView'
import { parseKnowledgeHash } from './knowledgeRoute'
import { KnowledgeView } from './KnowledgeView'
import { TimelineView } from './TimelineView'
import { parseTimelineHash } from './timelineLink'
import { TripsView } from './TripsView'
import { DossierView } from './DossierView'
import { dossierFromHash } from './dossier'
import { IdeasPage } from './IdeasPage'
import { ThoughtPage } from './ThoughtPage'
import { RepoTreePage } from './RepoTreePage'
import { parseIdeasHash } from './ideaMap'
import { YearReview } from './YearReview'
import { yearFromHash } from './yearReviewModel'
import { AdminPanel } from './Dialogs'
import { loginHref } from './authView'
import { hhiTone } from './format'
import { apiFetchDashboard, apiFetchSites, clearUnlock, readUnlock, type DashboardSummary, type SiteData } from './portalApi'
import { goBack, goto, installLinkInterceptor, restoreWindowScroll, useWindowScrollRegistration } from './navBack'
import { MeridianShell } from './MeridianShell'
import { MeridianHome } from './MeridianHome'
import { TensePage } from './TensePage'
import { parseStage, parseTenseRoute } from './timeRulerModel'
import { clearTimelineCache } from './timelineCache'
import { isSeaHash, legacyOfSeaHash } from './sea/seaRoute'
import { SeaWorld } from './sea/SeaWorld'
import { AheadFlat, parseAheadFlatTarget } from './AheadFlat'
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

/** 一頁的資料壞掉只影響那一頁，不讓整站空白 */
class PageBoundary extends Component<{ at: string; children: ReactNode }, { broken: boolean }> {
  state = { broken: false }
  // 山海頁共用同一個 key（換頁不重建場景），所以換了地方要自己清掉錯誤，不然四個地方會一起卡住
  componentDidUpdate(prev: { at: string }) { if (this.state.broken && prev.at !== this.props.at) this.setState({ broken: false }) }
  static getDerivedStateFromError() { return { broken: true } }
  componentDidCatch(e: unknown) { console.error('這一頁顯示失敗', e) }
  render() {
    if (!this.state.broken) return this.props.children
    return (
      <div className="hsk-oops" role="alert" data-testid="page-broken">
        <h1>這一頁暫時打不開</h1>
        <p>有一筆資料的格式不對，其他頁不受影響。</p>
        <button type="button" className="hair-btn" onClick={() => this.setState({ broken: false })}>再試一次</button>{' '}
        <button type="button" className="hair-btn" onClick={() => { if (!goto('')) window.location.reload() }}>回到今天</button>
      </div>
    )
  }
}

function LostPage({ hash }: { hash: string }) {
  return <div className="hsk-oops"><h1>沒有這一頁</h1><p>{hash}</p><button type="button" className="hair-btn" onClick={() => goto('')}>回到今天</button></div>
}

export default function App() {
  const [sites, setSites] = useState<SiteData[]>([])
  const [dashboard, setDashboard] = useState<DashboardSummary[]>([])
  const [unlockedPassword, setUnlockedPassword] = useState<string | null>(() => readUnlock())
  const unlocked = !!unlockedPassword
  const [adminOpen, setAdminOpen] = useState(false)
  const [seaDown, setSeaDown] = useState(false)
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
    if (!unlockedPassword) { setSeaDown(false); clearTimelineCache(); setSites([]); return }
    apiFetchSites(unlockedPassword)
      .then((data) => { setSites(data) })
      .catch(() => { /* keep empty sites on error */ })
  }, [unlockedPassword])

  useEffect(() => {
    apiFetchDashboard(unlockedPassword)
      .then(({ summaries, unlocked: ok }) => {
        setDashboard(summaries)
        if (unlockedPassword && !ok) {
          clearTimelineCache()
          clearUnlock()
          setUnlockedPassword(null)
        }
      })
      .catch(() => { /* keep whatever we have */ })
  }, [unlockedPassword])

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

  // ── 依路由決定主畫面（全部包在 MeridianShell 內，維持頂欄與工具層一致） ──
  // 一片海（7.0.0）：今天與 #sea／#isles／#isle／#case 都在同一片海上，只移動鏡頭；沒解鎖或拿不到海圖時退回原本的首頁
  const sea = !!unlockedPassword && !seaDown && isSeaHash(hashRoute)
  // 海開不了時，海上的網址改走對應的舊頁（海回來後，舊網址會再落回海上）
  const legacy = sea ? null : legacyOfSeaHash(hashRoute)
  useEffect(() => {
    if (!legacy) return
    window.history.replaceState(window.history.state, '', legacy)
    setHashRoute(legacy)
  }, [legacy])
  const stage = parseStage(sea ? '' : hashRoute)
  const { content, embed } = ((): { content: ReactNode; embed: boolean } => {
    if (sea) return { embed: false, content: null }
    if (hashRoute === '#sea/ahead' || hashRoute.startsWith('#sea/ahead/')) {
      return {
        embed: true,
        content: (
          <AheadFlat
            pw={unlockedPassword}
            target={parseAheadFlatTarget(hashRoute)}
            onRequestUnlock={handleRequestUnlock}
          />
        ),
      }
    }
    // 山海頁：今天、過得怎樣、記得什麼、往哪裡走、事情頁，共用同一個元件與場景
    if (stage !== null) {
      return {
        embed: false,
        content: (
          <MeridianHome
            stage={stage}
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

    // 完整內容分頁：#past/<tab>、#present/<tab>、#future/<tab>、#view/…、#insight/…
    const tenseRoute = parseTenseRoute(hashRoute)
    if (tenseRoute !== null) {
      return {
        embed: false,
        content: (
          <TensePage
            route={tenseRoute}
            unlocked={unlocked}
            unlockedPassword={unlockedPassword}
            onRequestUnlock={handleRequestUnlock}
          />
        ),
      }
    }

    // 既有深連結全部保留可用，並在頂欄亮所屬的地方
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

    return { embed: false, content: <LostPage hash={hashRoute} /> }
  })()

  return (
    <>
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
        stage={stage !== null}
        sea={sea}
      >
        <PageBoundary key={stage ? 'stage' : hashRoute} at={hashRoute}>{content}</PageBoundary>
      </MeridianShell>
      {unlockedPassword && !seaDown && <SeaWorld pw={unlockedPassword} on={sea} dashboard={dashboard} onFail={() => { setHashRoute(window.location.hash); setSeaDown(true) }} />}
      {adminOpen && unlockedPassword && (
        <AdminPanel adminPassword={unlockedPassword} onClose={() => setAdminOpen(false)} />
      )}
    </>
  )
}
