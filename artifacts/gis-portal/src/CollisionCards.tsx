// 可能的想法（4.2.0）：想法×心得×知識撞出來的卡片。首頁一次一張、想法地圖頁全部。
// 只有「收下」（可取消），刻意沒有否決、略過、關閉鈕；太久沒收下會自動下架（收在清單最下面，仍可收下）。邏輯在 collide.ts。
import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { SHELF_DAYS, isAccepted, isRetired, listOrder, markSeen, maybeHash, nextCard, parseSeen, todayCard, type Collision, type Seen } from './collide'
import { useCollisions, type CollisionState } from './collideApi'
import { ideaHash, mdText } from './ideaMap'
import { knowledgeHref } from './topicNudges'
import { goto, useRestorable } from './navBack'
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

/** 想法地圖頁：全部卡片 */
export function CollisionList({ state, titleOf, focus, today }: { state: CollisionState; titleOf: (id: string) => string | undefined; focus: string | null; today: string }) {
  const cards = listOrder(state.cards)
  // 下架區展開狀態：跳去看來源再按上一頁要還原
  const [openOff, setOpenOff] = useRestorable('ideas.cxOff', false)
  // 這次進來時就下架的：在這一頁收下後才不會突然跳位
  const off = cards.filter((c) => isRetired(c, today) && !c.accepted)
  const on = cards.filter((c) => !off.includes(c))
  const n = cards.filter((c) => isAccepted(state.accepts, c)).length
  // 網址指到下架的卡：先展開（IdeasPage 等一幀才捲）
  const focusOff = focus !== null && off.some((c) => c.id === focus)
  useLayoutEffect(() => { if (focusOff) setOpenOff(true) }, [focusOff, focus, setOpenOff])
  if (cards.length === 0) return null
  const item = (c: Collision) => (
    <article key={c.id} id={c.id} className="cx-card" data-on={isAccepted(state.accepts, c)} data-focus={focus === c.id} tabIndex={-1}>
      <h3>{c.title}</h3>
      {c.resurfaced && <p className="cx-re">又想起它：{c.resurfaced.reason}（{mdText(c.resurfaced.at)}）</p>}
      <p className="cx-idea">{c.idea}</p>
      <Body c={c} titleOf={titleOf} />
      <div className="cx-act"><Accept c={c} acts={state} /></div>
    </article>
  )
  return (
    <section className="im-list cx-list" aria-label="可能的想法" data-testid="cx-list">
      <h2 className="im-h">可能的想法：想法、心得、知識撞出來的 <span className="im-mut">{cards.length} 張{n > 0 ? `・收下 ${n}` : ''}</span></h2>
      <div className="cx-grid">{on.map(item)}</div>
      {off.length > 0 && (
        <details className="cx-off" data-testid="cx-off" open={openOff} onToggle={(e) => setOpenOff(e.currentTarget.open)}>
          <summary>已下架 {off.length} 張：放了 {SHELF_DAYS} 天沒收下，不再推，仍可收下；來源有新動靜會再上架</summary>
          <div className="cx-grid">{off.map(item)}</div>
        </details>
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
  return (
    <section className="ib-root cx-home" aria-label="可能的想法" data-testid="cx-home" data-id={card.id}>
      <div className="ib-head">
        <h2 className="ib-title">可能的想法</h2>
        <button type="button" className="hm-link cx-all" onClick={() => goto(maybeHash(card.id))}>看全部 {state.cards.length} 張 →</button>
      </div>
      {card.resurfaced && <p className="cx-re">又想起它：{card.resurfaced.reason}</p>}
      <h3 className="cx-t">{card.title}</h3>
      <p className="cx-idea">{card.idea}</p>
      <details className="cx-more" key={card.id} open={openId === card.id} onToggle={(e) => { const on = e.currentTarget.open; setOpenId((o) => (on ? card.id : o === card.id ? null : o)) }}><summary>怎麼撞出來的</summary><Body c={card} titleOf={titleOf} /></details>
      <div className="cx-act">
        <Accept c={card} acts={state} />
        {next && <button type="button" className="cx-btn" data-act="next" onClick={() => put(next)}>換一張</button>}
      </div>
    </section>
  )
}
