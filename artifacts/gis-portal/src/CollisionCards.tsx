// 可能的想法（4.2.0）：想法×心得×知識撞出來的卡片。首頁一次一張、想法庫頁全部（4.4.0 起平常一列、點開才看全文）。
// 只有「收下」（可取消），刻意沒有否決、略過、關閉鈕；太久沒收下會自動下架（收在清單最下面，仍可收下）。邏輯在 collide.ts。
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import {
  EMPTY_MARKS, SHELF_DAYS, freshOf, groupOf, isAccepted, listOrder, markOpened, markSeen, maybeHash, nextCard, parseMarks, parseSeen, todayCard, withBase,
  type Collision, type CxGroup, type NewMarks, type Seen,
} from './collide'
import { useCollisions, type CollisionState } from './collideApi'
import { ideaHash, mdText } from './ideaMap'
import { knowledgeHref } from './topicNudges'
import { goto, navRestored, useRestorable } from './navBack'
import { ViewTags, useLifeFaces } from './LifeViews'
import { facesOfInsights, type FaceRef, type LifeFace } from './lifeViewModel'
import './collide.css'

type Acts = Pick<CollisionState, 'accepts' | 'unsent' | 'accept'>

function Sources({ c, titleOf }: { c: Collision; titleOf: (id: string) => string | undefined }) {
  return (
    <ul className="cx-src" aria-label="由這三項撞出來">
      <li data-k="idea"><b>想法 {c.source}</b><a href={ideaHash(c.source)}>{titleOf(c.source) ?? c.source}</a></li>
      <li data-k="insight"><b>心得 {mdText(c.insight.date)} {c.insight.verbatim ? '原話' : '轉述'}</b><a href={'#insight/' + encodeURIComponent(c.insight.id)}>「{c.insight.quote}」</a></li>
      <li data-k="kb">
        <b>知識：{c.kb.name}{c.kb.gap ? '（還不知道的）' : ''}</b>
        {c.kb.topic ? <a href={knowledgeHref(c.kb.topic)}>{c.kb.quote}</a> : <span>{c.kb.quote}</span>}
        {!c.kb.topic && c.kb.excerpt && <details><summary>看這一頁的摘錄</summary><p>{c.kb.excerpt}</p></details>}
      </li>
    </ul>
  )
}

function Body({ c, titleOf }: { c: Collision; titleOf: (id: string) => string | undefined }) {
  return (
    <>
      <Sources c={c} titleOf={titleOf} />
      <p className="cx-why">{c.why}</p>
      <dl className="cx-dl"><dt>最小一步</dt><dd>{c.step}</dd><dt>可能的問題</dt><dd>{c.risk}</dd></dl>
    </>
  )
}

function Accept({ c, acts }: { c: Collision; acts: Acts }) {
  const on = isAccepted(acts.accepts, c)
  const bad = acts.unsent.get(c.id)
  return (
    <>
      {on
        ? <>
            <span className="cx-done" role="status">✓ 已收下{c.ideaId ? '' : '，十分鐘內會進想法庫'}</span>
            {c.ideaId && <a className="cx-link" href={ideaHash(c.ideaId)}>看這則想法</a>}
            <button type="button" className="cx-btn" data-act="undo" onClick={() => acts.accept(c, false)}>取消收下</button>
          </>
        : <button type="button" className="cx-btn cx-btn--go" data-act="accept" onClick={() => acts.accept(c, true)}>收下</button>}
      {bad !== undefined && <button type="button" className="cx-btn cx-retry" onClick={() => acts.accept(c, bad)}>沒送出，重試</button>}
    </>
  )
}

// ── 新卡標記（各裝置 localStorage）──
const MARK_KEY = 'collide-new'
const loadMarks = (): NewMarks => { try { return parseMarks(window.localStorage.getItem(MARK_KEY)) } catch { return EMPTY_MARKS } }
const saveMarks = (m: NewMarks): void => { try { window.localStorage.setItem(MARK_KEY, JSON.stringify(m)) } catch { /* 存不了就只在這次有效 */ } }
// 別的分頁可能也點開過：先併入再存
const mergeMarks = (m: NewMarks): NewMarks => { const l = loadMarks(); return { base: l.base ?? m.base, opened: { ...m.opened, ...l.opened } } }

function useMarks(cards: readonly Collision[], today: string): { marks: NewMarks; opened: (ids: readonly string[]) => void } {
  const [raw, setRaw] = useState<NewMarks>(loadMarks)
  const marks = useMemo(() => withBase(raw, cards, today), [raw, cards, today])
  useEffect(() => { if (raw.base !== marks.base) { const n = { ...mergeMarks(marks), base: marks.base }; saveMarks(n); setRaw(n) } }, [raw, marks])
  const opened = useCallback((ids: readonly string[]) => {
    if (ids.length === 0) return
    setRaw((r) => { const n = markOpened(mergeMarks(withBase(r, cards, today)), ids, today); saveMarks(n); return n })
  }, [cards, today])
  return { marks, opened }
}

const FRESH_LABEL = { new: '新', again: '又想起' } as const

export interface CxBoard {
  state: CollisionState
  titleOf: (id: string) => string | undefined
  /** 進頁時的分組（凍結）；還沒載完是 null */
  groups: ReadonlyMap<string, CxGroup> | null
  fresh: (c: Collision) => 'new' | 'again' | null
  open: ReadonlySet<string>
  toggle: (c: Collision) => void
  show: (id: string) => void
  seenAll: () => void
  acts: Acts
  /** 4.7.0：這張卡的心得撐住哪些人生觀面向（沒有人生觀資料是空陣列） */
  facesOf: (c: Collision) => FaceRef[]
}

/** 想法庫頁的碰撞卡狀態：分組凍結、點開與退標記。清單與搜尋結果共用 */
export function useCxBoard(state: CollisionState, today: string, titleOf: (id: string) => string | undefined, faces: readonly LifeFace[] = []): CxBoard {
  const { cards, loaded, accepts, unsent, accept } = state
  const { marks, opened } = useMarks(cards, today)
  // 展開的卡與進頁時的分組：跳去看來源再按上一頁要還原，否則卡片換了位置、捲動也跑掉
  const [openIds, setOpenIds] = useRestorable<string[]>('ideas.cxOpen', [])
  const [snap, setSnap] = useRestorable<{ day: string; of: Record<string, CxGroup> } | null>('ideas.cxSnap', null)
  const groups = useMemo(() => {
    if (!loaded) return null
    const keep = snap && snap.day === today ? snap.of : {}
    return new Map(cards.map((c) => [c.id, keep[c.id] ?? groupOf(c, marks, accepts, today)] as const))
  }, [loaded, cards, snap, marks, accepts, today])
  useEffect(() => { if (groups && groups.size > 0 && snap?.day !== today) setSnap({ day: today, of: Object.fromEntries(groups) }) }, [groups, snap, today, setSnap])
  const fresh = useCallback((c: Collision) => freshOf(c, marks, accepts, today), [marks, accepts, today])
  const open = useMemo(() => new Set(openIds), [openIds])
  const toggle = useCallback((c: Collision) => {
    if (!open.has(c.id) && freshOf(c, marks, accepts, today)) opened([c.id])
    setOpenIds((x) => (x.includes(c.id) ? x.filter((i) => i !== c.id) : [...x, c.id]))
  }, [open, marks, accepts, today, opened, setOpenIds])
  const show = useCallback((id: string) => { opened([id]); setOpenIds((x) => (x.includes(id) ? x : [...x, id])) }, [opened, setOpenIds])
  const seenAll = useCallback(() => opened(cards.filter((c) => freshOf(c, marks, accepts, today)).map((c) => c.id)), [cards, marks, accepts, today, opened])
  const acts = useMemo<Acts>(() => ({ accepts, unsent, accept: (c, on) => { if (on) opened([c.id]); accept(c, on) } }), [accepts, unsent, accept, opened])
  const facesOf = useCallback((c: Collision) => facesOfInsights([c.insight.id], faces), [faces])
  return { state, titleOf, groups, fresh, open, toggle, show, seenAll, acts, facesOf }
}

/** 一張卡：平常一列，點開才有全文與「收下」 */
export function CollisionCard({ c, board, focus = false }: { c: Collision; board: CxBoard; focus?: boolean }) {
  const { state, groups, titleOf } = board
  const on = isAccepted(state.accepts, c), isOpen = board.open.has(c.id), f = board.fresh(c), g = groups?.get(c.id)
  // 進頁時是新的、剛剛點開過：留在原位，改標「剛看過」
  const tag = f ? <span className="cx-tag" data-k={f}>{FRESH_LABEL[f]}</span> : (g === 'new' || g === 'again') && !on ? <span className="cx-tag" data-k="seen">剛看過</span> : null
  return (
    <article id={c.id} className="cx-card" data-on={on} data-focus={focus} data-fresh={f ?? ''} tabIndex={-1}>
      <h3>
        <button type="button" className="is-row" aria-expanded={isOpen} onClick={() => board.toggle(c)}>
          <i className="is-ch" aria-hidden />
          <span className="is-row-t"><b>{c.title}</b><small>{mdText(c.since)} 撞出・來自「{titleOf(c.source) ?? c.source}」</small></span>
          {tag}{on && <span className="cx-tag" data-k="ok">✓ 已收下</span>}
        </button>
      </h3>
      {isOpen && (
        <div className="cx-body">
          {c.resurfaced && <p className="cx-re">又想起它：{c.resurfaced.reason}（{mdText(c.resurfaced.at)}）</p>}
          <p className="cx-idea">{c.idea}</p>
          <ViewTags refs={board.facesOf(c)} />
          <Body c={c} titleOf={titleOf} />
          <div className="cx-act"><Accept c={c} acts={board.acts} /></div>
        </div>
      )}
      {!isOpen && state.unsent.has(c.id) && <p className="cx-re">剛才沒送出，點開可重試。</p>}
    </article>
  )
}

/** 想法庫頁：可能的想法。新的直接列出，之前的／已收下／已下架各自折疊 */
export function CollisionList({ board, focus, open, onToggle }: { board: CxBoard; focus: string | null; open: boolean; onToggle: () => void }) {
  const { state, groups } = board
  const cards = useMemo(() => listOrder(state.cards), [state.cards])
  const [folds, setFolds] = useRestorable<string[]>('ideas.cxFolds', [])
  // 網址指到某一張：展開它與它所在的折疊（IdeasPage 等一幀才捲）；按上一頁回來的照離開時的樣子，不再展開
  const focusG = focus !== null ? groups?.get(focus) ?? null : null
  const { show } = board
  useLayoutEffect(() => {
    if (focus === null || focusG === null || navRestored()) return
    show(focus)
    if (focusG === 'rest' || focusG === 'acc' || focusG === 'off') setFolds((x) => (x.includes(focusG) ? x : [...x, focusG]))
  }, [focus, focusG, show, setFolds])
  if (state.loaded && cards.length === 0) return null
  const of = (g: CxGroup) => cards.filter((c) => groups?.get(c.id) === g)
  const list = (xs: readonly Collision[]) => xs.map((c) => <CollisionCard key={c.id} c={c} board={board} focus={focus === c.id} />)
  const top = [...of('new'), ...of('again')]
  const n = cards.filter((c) => board.fresh(c) === 'new').length, again = cards.filter((c) => board.fresh(c) === 'again').length
  const fold = (g: 'rest' | 'acc' | 'off', label: string, note?: string) => {
    const xs = of(g)
    if (xs.length === 0) return null
    const on = folds.includes(g)
    return (
      <div className="is-fold" data-testid={`cx-${g}`}>
        <button type="button" className="is-fold-b" aria-expanded={on} onClick={() => setFolds((x) => (on ? x.filter((i) => i !== g) : [...x, g]))}><i className="is-ch" aria-hidden />{label} {xs.length} 張</button>
        {on && <>{note && <p className="im-mut">{note}</p>}{list(xs)}</>}
      </div>
    )
  }
  return (
    <section className="is-sec is-cx" aria-label="可能的想法" data-testid="cx-list">
      <div className="is-head">
        <h2><button type="button" className="is-tg" aria-expanded={open} onClick={onToggle}>
          <i className="is-ch" aria-hidden />可能的想法
          {n > 0 && <span className="cx-tag" data-k="new" data-testid="cx-new-count">新 {n} 張</span>}
          {again > 0 && <span className="cx-tag" data-k="again">又想起 {again} 張</span>}
        </button></h2>
        {n + again > 0 && <button type="button" className="is-lk" data-testid="cx-seen-all" title="只退掉標記，卡片都還在" onClick={board.seenAll}>都看過了</button>}
      </div>
      {open && (
        <div className="is-body">
          {!groups ? <p className="im-mut">讀取中…</p> : (
            <>
              {top.length > 0 ? list(top) : <p className="im-mut">目前沒有新卡，有新撞出來的會列在這裡。</p>}
              {fold('rest', '之前的')}
              {fold('acc', '已收下')}
              {fold('off', '已下架', `放了 ${SHELF_DAYS} 天沒收下，不再推，仍可收下；來源有新動靜會再上架。`)}
            </>
          )}
        </div>
      )}
    </section>
  )
}

const KEY = 'collide-seen'
const load = (): Seen => { try { return parseSeen(window.localStorage.getItem(KEY)) } catch { return parseSeen(null) } }
const save = (s: Seen): void => { try { window.localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* 存不了就只在這次有效 */ } }

/** 首頁：一天停在一張，按「換一張」才往下 */
export function CollisionHome({ pw, today, titleOf }: { pw: string | null; today: string; titleOf: (id: string) => string | undefined }) {
  const state = useCollisions(pw)
  const faces = useLifeFaces(pw)
  const { marks, opened } = useMarks(state.cards, today)
  const [seen, setSeen] = useState<Seen>(load)
  // 展開的是哪一張：跳去看來源再按上一頁要還原，否則頁面變矮、捲動位置會跑掉
  const [openId, setOpenId] = useRestorable<string | null>('home.cxOpen', null)
  const card = state.loaded ? todayCard(state.cards, state.accepts, seen, today) : null
  const put = useCallback((c: Collision) => { setSeen((s) => { const n = markSeen(s, c, today); save(n); return n }) }, [today])
  const id = card?.id ?? null
  const stuck = id !== null && seen.cur?.id === id && seen.cur.day === today
  useEffect(() => { if (card && !stuck) put(card) }, [card, stuck, put])
  if (!card) return null
  const next = nextCard(state.cards, state.accepts, seen, today, card.id)
  const isNew = freshOf(card, marks, state.accepts, today) === 'new'
  const n = state.cards.filter((c) => freshOf(c, marks, state.accepts, today) === 'new').length
  const acts: Acts = { accepts: state.accepts, unsent: state.unsent, accept: (c, on) => { if (on) opened([c.id]); state.accept(c, on) } }
  return (
    <section className="ib-root cx-home" aria-label="可能的想法" data-testid="cx-home" data-id={card.id}>
      <div className="ib-head">
        <h2 className="ib-title">可能的想法</h2>
        <button type="button" className="hm-link cx-all" onClick={() => goto(maybeHash(card.id))}>看全部 {state.cards.length} 張{n > 0 ? `・新 ${n}` : ''} →</button>
      </div>
      {card.resurfaced && <p className="cx-re">又想起它：{card.resurfaced.reason}</p>}
      <h3 className="cx-t">{isNew && <span className="cx-tag" data-k="new">新</span>}{card.title}</h3>
      <p className="cx-idea">{card.idea}</p>
      <ViewTags refs={facesOfInsights([card.insight.id], faces)} />
      <details className="cx-more" key={card.id} open={openId === card.id} onToggle={(e) => { const on = e.currentTarget.open; if (on && openId !== card.id) opened([card.id]); setOpenId((o) => (on ? card.id : o === card.id ? null : o)) }}><summary>怎麼撞出來的</summary><Body c={card} titleOf={titleOf} /></details>
      <div className="cx-act">
        <Accept c={card} acts={acts} />
        {next && <button type="button" className="cx-btn" data-act="next" onClick={() => put(next)}>換一張</button>}
      </div>
    </section>
  )
}
