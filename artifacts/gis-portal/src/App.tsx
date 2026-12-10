// 翰翰儀表板入口：解鎖狀態、網址路由（#dossier／#food／#trips／#dim／#legacy）與全站搜尋（首頁 HomeBoard 的 OmniSearch）。
import { useCallback, useEffect, useState } from 'react'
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
import { CV } from './theme'
import { AdminPanel } from './Dialogs'
import { loginHref } from './authView'
import { DimensionDetail, DimensionPanel, dimensionLinks } from './DimensionDetail'
import { InstrumentPanelView } from './InstrumentPanelView'
import { hhiTone } from './format'
import { apiFetchDashboard, apiFetchSites, clearUnlock, readUnlock, type DashboardSummary, type SiteData } from './portalApi'
import './portal.css'
import { goBack, installLinkInterceptor, restoreWindowScroll, useWindowScrollRegistration } from './navBack'

/** #trips/<id> 的 id（網址編碼還原；格式壞掉就當作找不到） */
function tripIdFromHash(hash: string): string {
  try { return decodeURIComponent(hash.slice('#trips/'.length)) } catch { return hash.slice('#trips/'.length) }
}
// ─────────────────────────────────────────────
// App
// ─────────────────────────────────────────────
export default function App() {
  const [sites, setSites] = useState<SiteData[]>([])
  const [dashboard, setDashboard] = useState<DashboardSummary[]>([])
  // 快速登記、想玩清單、核心圈動作成功後呼叫：重抓 /api/dashboard（後端寫入時已清快取），首頁幸福值當次更新
  const [dashTick, setDashTick] = useState(0)
  const reloadDashboard = useCallback(() => { setDashTick((t) => t + 1); window.dispatchEvent(new Event('hhi-changed')) }, [])
  const [unlockedPassword, setUnlockedPassword] = useState<string | null>(() => readUnlock())
  const unlocked = !!unlockedPassword
  const [adminOpen, setAdminOpen] = useState(false)
  // 全頁頁面走 hash route（#dossier 等），不是路徑 route——這個 SPA 沒
  // 有接路由庫，路徑 route 在 refresh/直接貼網址時需要伺服端 SPA fallback
  // 設定，hash 則完全是前端狀態，不需要動部署那端的反向代理規則。
  // #home（新首頁預覽時期分享出去的網址）已等同預設首頁：直接把網址的 hash 清掉，免得停在一個沒有意義的路由上
  // 2.93.0 3D 關係圖退場：舊書籤 #graph、#relations、#relations/prep 一律改寫成卷宗索引 #dossier。
  const readHash = () => {
    const h = window.location.hash
    if (h === '#home') {
      try { window.history.replaceState(null, '', window.location.pathname + window.location.search) } catch { /* 取不到 history 就維持原網址 */ }
      return ''
    }
    if (h === '#graph' || h === '#relations' || h === '#relations/prep') {
      try { window.history.replaceState(null, '', window.location.pathname + window.location.search + '#dossier') } catch { /* 取不到 history 就維持原網址 */ }
      return '#dossier'
    }
    return h
  }
  const [hashRoute, setHashRoute] = useState(readHash)
  useEffect(() => {
    const onHashChange = () => setHashRoute(readHash())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])
  // 3.27.0 全站「回到原頁」：站內 <a href="#…"> 走 goto()（記來源與捲動）；視窗捲動登記並在換頁（含上一頁）後還原
  useEffect(() => installLinkInterceptor(), [])
  useWindowScrollRegistration()
  useEffect(() => { restoreWindowScroll() }, [hashRoute])

  // 面向對應的子系統連結（人生進度、健身追蹤、任務追蹤）：要解鎖才給；未解鎖或抓失敗就是空清單
  useEffect(() => {
    if (!unlockedPassword) { setSites([]); return }
    apiFetchSites(unlockedPassword)
      .then(data => { setSites(data) })
      .catch(() => { /* keep empty sites on error */ })
  }, [unlockedPassword])

  useEffect(() => {
    apiFetchDashboard(unlockedPassword)
      .then(({ summaries, unlocked }) => {
        setDashboard(summaries)
        if (unlockedPassword && !unlocked) {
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

  // 解鎖一律走 Google 登入：不再有密碼框，直接導去登入流程。
  const handleRequestUnlock = useCallback(() => {
    window.location.assign(loginHref(import.meta.env.BASE_URL ?? '/'))
  }, [])

  // 年度回顧（P2-1）：#year＝今年，#year/<年>＝指定的年；年份不合理就當首頁
  const reviewYear = yearFromHash(hashRoute, Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric' }).format(new Date())))
  if (reviewYear !== null) {
    return <YearReview year={reviewYear} unlocked={unlocked} unlockedPassword={unlockedPassword} toneOf={hhiTone} onRequestUnlock={handleRequestUnlock} />
  }
  // 卷宗頁（2026-11-14）：#dossier＝索引、#dossier/<kind>/<名稱>＝單一案件／人／物
  const dossierRoute = dossierFromHash(hashRoute)
  if (dossierRoute !== null) {
    return <DossierView unlockedPassword={unlockedPassword} route={dossierRoute} onRequestUnlock={handleRequestUnlock} />
  }
  // 知識庫架構頁（2026-10-22）：分層架構圖＋L1～L5 即時狀態；入口在首頁「成長軌跡」與戰情室旁
  if (hashRoute === '#architecture') {
    return <ArchitectureView unlockedPassword={unlockedPassword} onBack={() => goBack('')} onRequestUnlock={handleRequestUnlock} />
  }
  // 知識頁（2026-11-05）：#knowledge＝題目牆、#knowledge/<id>＝單題頁；id 經 decodeURIComponent
  // 3.21.0：只有島嶼畫面；進島與網址的對應在 knowledgeRoute.ts／KnowledgeIslands.tsx（島內自己讀 location.hash 並監聽 hashchange）
  if (parseKnowledgeHash(hashRoute) !== null) {
    return <KnowledgeView unlockedPassword={unlockedPassword} onRequestUnlock={handleRequestUnlock} />
  }
  // 倉庫問題樹（4.8.0）：GitHub 倉庫依「要解決什麼問題」分類
  if (hashRoute === '#repos') {
    return <RepoTreePage unlockedPassword={unlockedPassword} onRequestUnlock={handleRequestUnlock} />
  }
  // 思想脈絡（4.12.0）：想法從哪來、哪些會落地、怎麼思考、對外留下什麼、傳遞出的思想；入口在首頁「我的人生觀」與心智面向頁
  if (hashRoute === '#thought') {
    return <ThoughtPage unlockedPassword={unlockedPassword} onRequestUnlock={handleRequestUnlock} />
  }
  // 想法庫（4.1.0；4.4.0 改版）：#ideas＝總覽、#ideas/w/<週一>＝某週、#ideas/IDEA-xxxx＝某則、#ideas/maybe[/X-…]＝碰撞卡
  const ideasRoute = parseIdeasHash(hashRoute)
  if (ideasRoute !== null) {
    return <IdeasPage route={ideasRoute} unlockedPassword={unlockedPassword} onRequestUnlock={handleRequestUnlock} />
  }
  const timelineRoute = parseTimelineHash(hashRoute)
  if (timelineRoute !== null) {
    return <TimelineView unlockedPassword={unlockedPassword} onBack={() => goBack('')} initialDay={timelineRoute.day} from={timelineRoute.from} />
  }
  // 美食地圖（2026-10-15）：解鎖後讀知識庫的地點（/api/hermes-places），沒有資料才退回示範資料；入口見首頁按鈕與全站搜尋輸入 >美食。
  // #food/nearby（3.16.0）：頂欄「📍 附近」直接開美食地圖的「附近・由近到遠」
  if (hashRoute === '#food' || hashRoute === '#food/nearby') {
    return <FoodMapView onBack={() => goBack('')} unlockedPassword={unlockedPassword} autoNearby={hashRoute === '#food/nearby'} />
  }
  // 遊記（2026-10-15）：#trips 列表、#trips/<id> 單趟；兩者同一個元件，切換時不重抓資料
  if (hashRoute === '#trips') {
    return <TripsView tripId={null} unlockedPassword={unlockedPassword} />
  }
  if (hashRoute.startsWith('#trips/')) {
    return <TripsView tripId={tripIdFromHash(hashRoute)} unlockedPassword={unlockedPassword} />
  }

  return (
    <HhiChangedContext.Provider value={reloadDashboard}>
    <div style={{ width: '100vw', height: '100vh', background: CV.panelDeep, position: 'relative', overflow: 'hidden' }}>
      <InstrumentPanelView
        sites={sites}
        dashboard={dashboard}
        unlocked={unlocked}
        unlockedPassword={unlockedPassword}
        onSiteSelect={handleSiteClick}
        onRequestUnlock={handleRequestUnlock}
        legacy={hashRoute === '#legacy'}
        onOpenAdmin={() => { if (unlockedPassword) setAdminOpen(true); else handleRequestUnlock() }}
      />


      {(() => {
        const dimKey = dimKeyFromHash(hashRoute)
        if (!dimKey) return null
        const hhi = dashboard.find(d => d.subsystemId === 'hhi')
        return (
          <DimensionPage
            dimKey={dimKey} hhiData={hhi?.data ?? undefined} hhiFetchedAt={hhi?.fetchedAt ?? null} hhiError={hhi?.status === 'error'}
            unlocked={unlocked} unlockedPassword={unlockedPassword} toneOf={hhiTone} onRequestUnlock={handleRequestUnlock}
            panel={<DimensionPanel dimKey={dimKey} dashboard={dashboard} pw={unlockedPassword} />} detail={<DimensionDetail dimKey={dimKey} dashboard={dashboard} pw={unlockedPassword} />} links={dimensionLinks(dimKey, sites, handleSiteClick)}
          />
        )
      })()}

      {adminOpen && unlockedPassword && <AdminPanel adminPassword={unlockedPassword} onClose={() => setAdminOpen(false)} />}
    </div>
    </HhiChangedContext.Provider>
  )
}
