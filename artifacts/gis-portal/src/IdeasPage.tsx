// 想法地圖頁（#ideas，4.1.0）：上方時間軸＋關聯圖，下方是原本想法庫的搜尋、篩選、儀表與清單。
// 週 → 則用 goto（可回上一頁），則 → 則、週 → 週用 gotoLateral（不堆歷史，「‹ 回到」仍回最初的來源）。
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { apiFetchIdeas } from './boardApi'
import { useAsync, useNow } from './homeHooks'
import { fetchHhiHistoryStrict } from './homeApi'
import { scoreByDate } from './hhiBorn'
import { apiFetchInsights } from './insightApi'
import { taipeiDateOf } from './companion'
import { IdeaDetailBody, IdeasPanel } from './DesktopBoard'
import { ChatDock } from './ChatPanel'
import { BackToOrigin } from './BackToOrigin'
import { goBack, goto, gotoLateral, setNavNames, useRestorable, useScrollRestore, type AiNavState } from './navBack'
import { buildGraph, ideaHash, pickWeek, weekHash, type IdeasRoute } from './ideaMap'
import { useIdeaMap } from './ideaMapApi'
import { IdeaTimelineMap } from './IdeaTimelineMap'
import { CollisionList } from './CollisionCards'
import { useCollisions } from './collideApi'
import { isAccepted, isRetired, maybeHash } from './collide'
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

export function IdeasPage({ route, unlockedPassword, onRequestUnlock }: { route: IdeasRoute; unlockedPassword: string | null; onRequestUnlock: () => void }) {
  const pw = unlockedPassword
  const ideas = useAsync(pw, apiFetchIdeas)
  const insights = useAsync(pw, apiFetchInsights)
  const history = useAsync(pw, fetchHistory365)
  const links = useIdeaMap(pw)
  const collide = useCollisions(pw)
  const now = useNow()
  const [threadRaw, setThread] = useRestorable<string | null>('ideas.thread', null)
  const root = useRef<HTMLDivElement>(null)
  const getRoot = useCallback(() => root.current, [])
  useScrollRestore('ideas', getRoot)
  usePopScroll(getRoot)

  const list = ideas.data?.ideas ?? null
  const g = useMemo(() => (list ? buildGraph(list, links.map, links.verdicts) : null), [list, links.map, links.verdicts])
  const thread = g && threadRaw !== null && g.threads.some((t) => t.id === threadRaw) ? threadRaw : null
  const scores = useMemo(() => scoreByDate(history.data ?? []), [history.data])
  // 從這頁跳出去時，「‹ 回到 想法：<標題>」顯示標題而不是編號
  useEffect(() => {
    setNavNames(() => ({ idea: (id) => g?.byId.get(id)?.idea.title }))
    return () => setNavNames(() => ({}))
  }, [g])

  const toTop = useCallback(() => {
    const el = root.current
    const map = el?.querySelector<HTMLElement>('[data-testid="idea-map"]')
    if (el && map && el.scrollTop > map.offsetTop + 40) el.scrollTop = Math.max(0, map.offsetTop - 8)
  }, [])
  const onWeek = useCallback((w: string) => { gotoLateral(weekHash(w)); toTop() }, [toTop])
  const onIdea = useCallback((id: string) => {
    if (window.location.hash.startsWith('#ideas/IDEA-')) gotoLateral(ideaHash(id)); else goto(ideaHash(id))
    toTop()
  }, [toTop])
  // 從清單點「在地圖看」一律進歷史，按上一頁才回得到清單原位
  const onMap = useCallback((id: string) => { goto(ideaHash(id)); toTop() }, [toTop])
  const onThread = useCallback((t: string | null) => {
    setThread(t)
    // 正在看某一則時換脈絡：回到週檢視（那條脈絡最近有內容的一週）
    if (g && route.kind === 'idea') { const w = pickWeek(g, null, t); if (w) gotoLateral(weekHash(w)) }
  }, [g, route.kind, setThread])

  // #ideas/maybe[/X-…]：捲到可能的想法；按上一頁回來的由 useScrollRestore 還原，不搶
  const focusCard = route.kind === 'maybe' ? route.card : null
  const ready = !!g && collide.loaded && !(links.loading && !links.map)
  useEffect(() => {
    if (route.kind !== 'maybe' || !ready) return
    let back: number | undefined
    try { back = (window.history.state as { aiNav?: AiNavState } | null)?.aiNav?.scroll?.ideas } catch { back = undefined }
    if (typeof back === 'number') return
    // 等一幀：指到下架的卡時，下架區要先展開才捲得到
    const raf = requestAnimationFrame(() => {
      const el = root.current?.querySelector<HTMLElement>(focusCard ? `[id="${focusCard}"]` : '[data-testid="cx-list"]') ?? root.current?.querySelector<HTMLElement>('[data-testid="cx-list"]')
      el?.scrollIntoView({ block: 'start' })
    })
    return () => cancelAnimationFrame(raf)
  }, [route.kind, focusCard, ready])
  const titleOf = useCallback((id: string) => g?.byId.get(id)?.idea.title, [g])
  const today = taipeiDateOf(now.toISOString())
  // 還在架上、還沒收下的卡片，掛在來源想法的「往後」
  const maybe = useCallback((id: string) => collide.cards.filter((c) => c.source === id && !isAccepted(collide.accepts, c) && !isRetired(c, today)), [collide.cards, collide.accepts, today])
  const onMaybe = useCallback((id: string) => goto(maybeHash(id)), [])

  const detail = (id: string) => {
    const it = g?.byId.get(id)?.idea
    return it ? <IdeaDetailBody key={id} it={it} ideas={list ?? []} nowMs={now.getTime()} bornScore={scores.get(taipeiDateOf(it.bornAt))} insights={insights.data ?? null} /> : null
  }

  let body
  if (!pw) body = <div className="im-note-box"><p>想法地圖是私人內容，登入後才看得到。</p><button type="button" onClick={onRequestUnlock}>登入解鎖</button></div>
  else if (!list && ideas.error) body = <div className="im-note-box"><p>想法庫暫時無法取得。</p><button type="button" onClick={ideas.reload}>重試</button></div>
  else if (!list || !g || (links.loading && !links.map)) body = <p className="im-mut">讀取中…</p>
  else if (list.length === 0) body = <p className="im-mut">還沒有想法。HERMES 在日記寫下 💡 標題後，會出現在這裡。</p>
  else {
    body = (
      <>
        {links.failed && <p className="im-mut" role="status">想法之間的關聯暫時讀不到，先照時間列出。</p>}
        <IdeaTimelineMap g={g} route={route} thread={thread} onThread={onThread} onWeek={onWeek} onIdea={onIdea} votes={links} detail={detail} maybe={maybe} onMaybe={onMaybe} />
        <CollisionList state={collide} titleOf={titleOf} focus={focusCard} today={today} />
        <section className="im-list" aria-label="想法庫清單" data-testid="ideas-list">
          <h2 className="im-h">想法庫：全部想法・類別・狀態・優先分</h2>
          <IdeasPanel pw={pw} hhiScores={scores} onMap={onMap} />
        </section>
      </>
    )
  }
  return (
    <div className="im-page" ref={root}>
      <div className="im-wrap">
      <header className="im-head">
        <BackToOrigin fallback={<button type="button" className="nav-back" onClick={() => goBack('')}>← 首頁</button>} />
        <h1>💡 想法地圖</h1>
        {g && <span className="im-mut" data-testid="im-count">{g.nodes.length} 則・{g.linkCount} 條關聯</span>}
      </header>
      {body}
      </div>
      {pw && <ChatDock pw={pw} />}
    </div>
  )
}
