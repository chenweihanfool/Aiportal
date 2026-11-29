// 可能的想法（4.2.0）：想法×心得×知識撞出來的卡片。首頁一次一張、想法地圖頁全部。
// 只有「收下」（可取消），刻意沒有否決、略過、關閉鈕：沒收下的永遠留著。邏輯在 collide.ts。
import { useCallback, useEffect, useState } from 'react'
import { isAccepted, listOrder, markSeen, maybeHash, nextCard, parseSeen, todayCard, type Collision, type Seen } from './collide'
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
export function CollisionList({ state, titleOf, focus }: { state: CollisionState; titleOf: (id: string) => string | undefined; focus: string | null }) {
  const cards = listOrder(state.cards)
  const n = cards.filter((c) => isAccepted(state.accepts, c)).length
  if (cards.length === 0) return null
  return (
    <section className="im-list cx-list" aria-label="可能的想法" data-testid="cx-list">
      <h2 className="im-h">可能的想法：想法、心得、知識撞出來的 <span className="im-mut">{cards.length} 張{n > 0 ? `・收下 ${n}` : ''}</span></h2>
      <div className="cx-grid">
        {cards.map((c) => (
          <article key={c.id} id={c.id} className="cx-card" data-on={isAccepted(state.accepts, c)} data-focus={focus === c.id} tabIndex={-1}>
            <h3>{c.title}</h3>
            {c.resurfaced && <p className="cx-re">又想起它：{c.resurfaced.reason}（{mdText(c.resurfaced.at)}）</p>}
            <p className="cx-idea">{c.idea}</p>
            <Body c={c} titleOf={titleOf} />
            <div className="cx-act"><Accept c={c} acts={state} /></div>
          </article>
        ))}
      </div>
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
  const put = useCallback((id: string) => { setSeen((s) => { const n = markSeen(s, id, today); save(n); return n }) }, [today])
  const id = card?.id ?? null
  const stuck = id !== null && seen.cur?.id === id && seen.cur.day === today
  useEffect(() => { if (id !== null && !stuck) put(id) }, [id, stuck, put])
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
        {next && <button type="button" className="cx-btn" data-act="next" onClick={() => put(next.id)}>換一張</button>}
      </div>
    </section>
  )
}
