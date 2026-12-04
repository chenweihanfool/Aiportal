// 想法庫頁（#ideas，4.1.0 想法地圖；4.4.0 改版）：第一屏只有進行中的想法與新碰撞卡，來龍去脈（時間軸＋關聯圖）在下，
// 已完成／封存收在「翻舊的」、儀表與公式收在「統計與說明」。每一段、每一列都能收合，跳走再按上一頁回原樣。
// 週 → 則用 goto（可回上一頁），則 → 則、週 → 週用 gotoLateral（不堆歷史，「‹ 回到」仍回最初的來源）。
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { apiFetchIdeas } from './boardApi'
import { useAsync, useNow } from './homeHooks'
import { fetchHhiHistoryStrict } from './homeApi'
import { scoreByDate } from './hhiBorn'
import { apiFetchInsights } from './insightApi'
import { taipeiDateOf } from './companion'
import { IdeaDetailBody } from './DesktopBoard'
import { ChatDock } from './ChatPanel'
import { BackToOrigin } from './BackToOrigin'
import { aiFromOf, goBack, goto, gotoLateral, navRestored, setNavNames, useRestorable, useScrollRestore, type AiNavState } from './navBack'
import { buildGraph, ideaHash, pickWeek, weekHash, type IdeasRoute } from './ideaMap'
import { useIdeaMap } from './ideaMapApi'
import { IdeaTimelineMap } from './IdeaTimelineMap'
import { CollisionList, useCxBoard } from './CollisionCards'
import { ActiveSection, ArchiveSection, SearchResults, Section, StatsSection, type RowState } from './IdeasSections'
import { useCollisions } from './collideApi'
import { isAccepted, isRetired, maybeHash } from './collide'
import { useLifeFaces } from './LifeViews'
import { facesOfIdea } from './lifeViewModel'
import './ideaMap.css'

const fetchHistory365 = (pw: string) => fetchHhiHistoryStrict(pw, 365)

/** 同一頁內換週／換則時元件不會重新掛載：按上一頁要自己把捲動位置還原 */
function usePopScroll(get: () => HTMLElement | null): void {
  useEffect(() => {
    const onPop = () => {
      let top: number | undefined
      try { top = (window.history.state as { aiNav?: AiNavState } | null)?.aiNav?.scroll?.ideas } catch { top = undefined }
      if (typeof top !== 'number') return
      let n = 0
      const step = () => {
        const el = get()
        if (el) el.scrollTop = top!
        if (el && Math.abs(el.scrollTop - top!) >= 2 && ++n < 60) requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [get])
}

type SecId = 'active' | 'cx' | 'map' | 'archive' | 'stats'

export function IdeasPage({ route, unlockedPassword, onRequestUnlock }: { route: IdeasRoute; unlockedPassword: string | null; onRequestUnlock: () => void }) {
  const pw = unlockedPassword
  const ideas = useAsync(pw, apiFetchIdeas)
  const insights = useAsync(pw, apiFetchInsights)
  const history = useAsync(pw, fetchHistory365)
  const links = useIdeaMap(pw)
  const collide = useCollisions(pw)
  const faces = useLifeFaces(pw)
  const now = useNow()
  const [threadRaw, setThread] = useRestorable<string | null>('ideas.thread', null)
  const [chips, setChips] = useRestorable('ideas.chips', false)
  const [secs, setSecs] = useRestorable<SecId[]>('ideas.secs', ['active', 'cx', 'map'])
  const [openRows, setOpenRows] = useRestorable<string[]>('ideas.rows', [])
  const [q, setQ] = useRestorable('ideas.q', '')
  const root = useRef<HTMLDivElement>(null)
  const getRoot = useCallback(() => root.current, [])
  useScrollRestore('ideas', getRoot)
  usePopScroll(getRoot)

  const list = ideas.data?.ideas ?? null
  const g = useMemo(() => (list ? buildGraph(list, links.map, links.verdicts) : null), [list, links.map, links.verdicts])
  const thread = g && threadRaw !== null && g.threads.some((t) => t.id === threadRaw) ? threadRaw : null
  const threadName = thread ? g?.threads.find((t) => t.id === thread)?.name : null
  const scores = useMemo(() => scoreByDate(history.data ?? []), [history.data])
  // 從這頁跳出去時，「‹ 回到 想法：<標題>」顯示標題而不是編號
  useEffect(() => {
    setNavNames(() => ({ idea: (id) => g?.byId.get(id)?.idea.title }))
    return () => setNavNames(() => ({}))
  }, [g])

  const toggleSec = useCallback((k: SecId) => setSecs((x) => (x.includes(k) ? x.filter((i) => i !== k) : [...x, k])), [setSecs])
  const openSec = useCallback((k: SecId) => setSecs((x) => (x.includes(k) ? x : [...x, k])), [setSecs])
  /** 地圖沒在視野上半部才捲過去（等一幀：可能剛從搜尋結果切回來） */
  const toMap = useCallback(() => {
    requestAnimationFrame(() => {
      const el = root.current
      const map = el?.querySelector<HTMLElement>('[data-testid="is-map"]')
      if (!el || !map) return
      const d = map.offsetTop - el.scrollTop
      if (d < -40 || d > el.clientHeight * 0.35) el.scrollTop = Math.max(0, map.offsetTop - 8)
    })
  }, [])
  const onWeek = useCallback((w: string) => { gotoLateral(weekHash(w)); toMap() }, [toMap])
  const onIdea = useCallback((id: string) => {
    if (window.location.hash.startsWith('#ideas/IDEA-')) gotoLateral(ideaHash(id)); else goto(ideaHash(id))
    toMap()
  }, [toMap])
  // 從清單點「看來龍去脈」一律進歷史，按上一頁才回得到清單原位
  const onMap = useCallback((id: string) => { goto(ideaHash(id)); setQ(''); openSec('map'); toMap() }, [openSec, setQ, toMap])
  // 收起：從想法庫點進來的就回到原位，其他情況只收起
  const onFold = useCallback(() => {
    if (aiFromOf(window.history.state)?.hash === '#ideas') goBack('#ideas'); else gotoLateral('#ideas')
  }, [])
  const onThread = useCallback((t: string | null) => {
    setThread(t)
    // 正在看某一則時換脈絡：回到週檢視（那條脈絡最近有內容的一週）
    if (g && route.kind === 'idea') { const w = pickWeek(g, null, t); if (w) gotoLateral(weekHash(w)) }
  }, [g, route.kind, setThread])

  // 進到某一則、某一週、某張卡：展開那一段並捲過去；按上一頁回來的由 useScrollRestore 還原，不搶
  const focusCard = route.kind === 'maybe' ? route.card : null
  const ready = !!g && collide.loaded && !(links.loading && !links.map)
  const routeKey = route.kind === 'idea' ? route.id : route.kind === 'week' ? route.week : route.kind === 'maybe' ? `maybe:${route.card ?? ''}` : ''
  useEffect(() => {
    if (!ready || routeKey === '' || navRestored()) return
    setQ('')
    if (!routeKey.startsWith('maybe:')) { openSec('map'); toMap(); return }
    openSec('cx')
    // 等兩幀：卡片所在的段落與折疊要先展開才捲得到
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        const el = root.current?.querySelector<HTMLElement>(focusCard ? `[id="${focusCard}"]` : '[data-testid="cx-list"]') ?? root.current?.querySelector<HTMLElement>('[data-testid="cx-list"]')
        el?.scrollIntoView({ block: 'start' })
      })
    })
    return () => cancelAnimationFrame(raf)
  }, [routeKey, focusCard, ready, openSec, setQ, toMap])
  const titleOf = useCallback((id: string) => g?.byId.get(id)?.idea.title, [g])
  const today = taipeiDateOf(now.toISOString())
  const board = useCxBoard(collide, today, titleOf, faces)
  // 還在架上、還沒收下的卡片，掛在來源想法的「往後」
  const maybe = useCallback((id: string) => collide.cards.filter((c) => c.source === id && !isAccepted(collide.accepts, c) && !isRetired(c, today)), [collide.cards, collide.accepts, today])
  const onMaybe = useCallback((id: string) => goto(maybeHash(id)), [])

  const nowMs = now.getTime()
  const detail = (id: string) => {
    const it = g?.byId.get(id)?.idea
    return it ? <IdeaDetailBody key={id} it={it} ideas={list ?? []} nowMs={nowMs} bornScore={scores.get(taipeiDateOf(it.bornAt))} insights={insights.data ?? null} /> : null
  }
  const top = useMemo(() => new Set(ideas.data?.top ?? []), [ideas.data])
  const open = useMemo(() => new Set(openRows), [openRows])
  const toggleRow = useCallback((id: string) => setOpenRows((x) => (x.includes(id) ? x.filter((i) => i !== id) : [...x, id])), [setOpenRows])
  const views = useCallback((id: string) => facesOfIdea(id, collide.cards, faces), [collide.cards, faces])
  const rows: RowState = { open, toggle: toggleRow, top, detail, onMap, views }

  let body
  if (!pw) body = <div className="im-note-box"><p>想法庫是私人內容，登入後才看得到。</p><button type="button" onClick={onRequestUnlock}>登入解鎖</button></div>
  else if (!list && ideas.error) body = <div className="im-note-box"><p>想法庫暫時無法取得。</p><button type="button" onClick={ideas.reload}>重試</button></div>
  else if (!ideas.data || !list || !g || (links.loading && !links.map)) body = <p className="im-mut">讀取中…</p>
  else if (list.length === 0) body = <p className="im-mut">還沒有想法。HERMES 在日記寫下 💡 標題後，會出現在這裡。</p>
  else if (q.trim()) body = <SearchResults ideas={list} q={q} rows={rows} board={board} onClear={() => setQ('')} />
  else {
    const latest = pickWeek(g, null, thread)
    const on = (k: SecId) => secs.includes(k)
    body = (
      <>
        <div className="is-two">
          <ActiveSection ideas={list} nowMs={nowMs} rows={rows} open={on('active')} onToggle={() => toggleSec('active')} />
          <CollisionList board={board} focus={focusCard} open={on('cx')} onToggle={() => toggleSec('cx')} />
        </div>
        <Section id="map" title="來龍去脈" note={<span data-testid="im-count">{g.nodes.length} 則・{g.linkCount} 條關聯，點圓點看前後</span>} open={on('map')} onToggle={() => toggleSec('map')}
          tools={on('map') && (
            <>
              <button type="button" className="is-lk" data-testid="im-chips-open" aria-expanded={chips} onClick={() => setChips((c) => !c)}>{threadName ?? '脈絡'} {chips ? '▴' : '▾'}</button>
              {latest && <button type="button" className="is-lk" data-testid="im-latest" onClick={() => onWeek(latest)}>看最近一週</button>}
            </>
          )}>
          {links.failed && <p className="im-mut" role="status">想法之間的關聯暫時讀不到，先照時間列出。</p>}
          <IdeaTimelineMap g={g} route={route} thread={thread} chips={chips} onThread={onThread} onWeek={onWeek} onIdea={onIdea} onFold={onFold} votes={links} detail={detail} maybe={maybe} onMaybe={onMaybe} />
        </Section>
        <ArchiveSection ideas={list} rows={rows} open={on('archive')} onToggle={() => toggleSec('archive')} />
        <StatsSection data={ideas.data} nowMs={nowMs} open={on('stats')} onToggle={() => toggleSec('stats')} />
      </>
    )
  }
  return (
    <div className="im-page" ref={root}>
      <div className="im-wrap">
      <header className="im-head">
        <BackToOrigin fallback={<button type="button" className="nav-back" onClick={() => goBack('')}>← 首頁</button>} />
        <h1>💡 想法庫</h1>
        {list && list.length > 0 && <input type="search" className="is-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜尋全部想法（含已完成、封存）與碰撞卡" aria-label="搜尋全部想法" data-testid="idea-search" />}
      </header>
      {body}
      </div>
      {pw && <ChatDock pw={pw} />}
    </div>
  )
}
