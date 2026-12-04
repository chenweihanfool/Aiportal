// 想法庫頁（4.4.0）的各段：進行中、翻舊的、搜尋結果、統計與說明。資料由 IdeasPage 給，這裡不發請求。
// 三態只在顯示層推導（ideasView.stageOf／isFocus），不改 raw status。
import { useMemo, useState, type ReactNode } from 'react'
import type { IdeaItem, IdeasData } from './boardApi'
import { useRestorable } from './navBack'
import { mdText } from './ideaMap'
import {
  FOCUS_ICON, FOCUS_LABEL, FOCUS_LIMIT, STAGE_ICON, STAGE_LABEL, absorbBadges, actionMessage, categoryCounts, filterByStage, hasMerge, ideaDashboard, isFocus,
  matchesQuery, pips, sortForList, sortMergedGroups, stageCounts, stageOf, type StageFilter,
} from './ideasView'
import { CatBadge, IdeasMindSection, StageBadge, minutesAgo, sendToHermes } from './DesktopBoard'
import { IdeaDashboard } from './IdeaDashboard'
import { IdeaLifeSummary, IdeaScatter } from './IdeaViz'
import { CollisionCard, type CxBoard } from './CollisionCards'
import { listOrder } from './collide'
import { ViewTags } from './LifeViews'
import type { FaceRef } from './lifeViewModel'

/** 可收合的一段 */
export function Section({ id, title, note, tools, open, onToggle, className = '', children }: {
  id: string; title: string; note?: ReactNode; tools?: ReactNode; open: boolean; onToggle: () => void; className?: string; children: ReactNode
}) {
  return (
    <section className={`is-sec ${className}`} aria-label={title} data-testid={`is-${id}`}>
      <div className="is-head">
        <h2><button type="button" className="is-tg" aria-expanded={open} onClick={onToggle}><i className="is-ch" aria-hidden />{title}{note && <span className="im-mut">{note}</span>}</button></h2>
        {tools}
      </div>
      {open && <div className="is-body">{children}</div>}
    </section>
  )
}

/** 哪些想法展開著：進行中、翻舊的、搜尋結果共用一份 */
export interface RowState {
  open: ReadonlySet<string>; toggle: (id: string) => void; top: ReadonlySet<string>; detail: (id: string) => ReactNode; onMap: (id: string) => void
  /** 4.7.0：想法相關的人生觀面向（經由它撞出的可能的想法卡） */
  views?: (id: string) => FaceRef[]
}

function IdeaRow({ it, rows }: { it: IdeaItem; rows: RowState }) {
  const on = rows.open.has(it.id), ended = stageOf(it.status) !== 'candidate'
  const ab = absorbBadges(it)
  return (
    <div className="is-idea" data-idea={it.id}>
      <button type="button" className="is-row" aria-expanded={on} onClick={() => rows.toggle(it.id)}>
        <i className="is-ch" aria-hidden />
        <span className="is-row-t">
          <b>{rows.top.has(it.id) && <span className="is-star" title="最值得先做的前三名">★ </span>}{it.title}</b>
          <small>{it.category ?? '未分類'}・{it.id}・最後提到 {mdText(it.lastMentioned.slice(0, 10))}{ab.mergedInto ? <span data-testid="idea-merged-into">・{ab.mergedInto}</span> : null}{ab.absorbed ? <span data-testid="idea-absorbed">・{ab.absorbed}</span> : null}</small>
        </span>
        {(ended || isFocus(it.status)) && <span className="is-badge"><StageBadge status={it.status} /></span>}
        {!ended && <span className="is-score" title="優先分">{it.score !== null ? it.score.toFixed(1) : '—'}</span>}
      </button>
      {on && (
        <div className="bd-idea-detail is-detail">
          {it.why && <p><b>為什麼想做：</b>{it.why}</p>}
          <p className="bd-idea-meta">
            <CatBadge category={it.category} /><StageBadge status={it.status} />
            <span>價值 <b>{pips(it.value)}</b></span><span>難度 <b>{pips(it.effort)}</b></span>
            {ended && it.score !== null && <span>優先分 {it.score.toFixed(1)}</span>}
            {it.mentions > 1 && <span>想起 {it.mentions} 次</span>}{it.source && <span>來源 {it.source}</span>}{it.backfill && <span>舊日記回補</span>}
          </p>
          <ViewTags refs={rows.views?.(it.id) ?? []} />
          <p><button type="button" className="cx-btn" data-testid="idea-on-map" onClick={() => rows.onMap(it.id)}>看來龍去脈</button></p>
          {rows.detail(it.id)}
        </div>
      )}
    </div>
  )
}

function CatPills({ ideas, value, onChange }: { ideas: IdeaItem[]; value: string | null; onChange: (c: string | null) => void }) {
  return (
    <div className="is-pills" role="group" aria-label="類別">
      <button type="button" aria-pressed={value === null} onClick={() => onChange(null)}>全部類別</button>
      {categoryCounts(ideas).map(([c, n]) => <button key={c} type="button" aria-pressed={value === c} onClick={() => onChange(value === c ? null : c)}>{c} {n}</button>)}
    </div>
  )
}

/** 進行中：只有候選與聚焦，聚焦排最前 */
export function ActiveSection({ ideas, nowMs, rows, open, onToggle }: { ideas: IdeaItem[]; nowMs: number; rows: RowState; open: boolean; onToggle: () => void }) {
  const [cat, setCat] = useRestorable<string | null>('ideas.catA', null)
  const [pick, setPick] = useRestorable('ideas.catOpen', false)
  const all = useMemo(() => sortForList(ideas.filter((i) => stageOf(i.status) === 'candidate')).sort((a, b) => Number(isFocus(b.status)) - Number(isFocus(a.status))), [ideas])
  const focus = all.filter((i) => isFocus(i.status)).length
  const dash = useMemo(() => ideaDashboard(ideas, nowMs), [ideas, nowMs])
  // 選過的類別已經沒有進行中的想法：當作沒選，否則清單會空著又看不出原因
  const cur = cat !== null && all.some((i) => (i.category ?? '未分類') === cat) ? cat : null
  const list = all.filter((i) => cur === null || (i.category ?? '未分類') === cur)
  return (
    <Section id="active" title="進行中" note={`${all.length} 則・${FOCUS_LABEL} ${focus}/${FOCUS_LIMIT}`} open={open} onToggle={onToggle}
      tools={open && all.length > 0 && <button type="button" className="is-lk" aria-expanded={pick} onClick={() => setPick((p) => !p)}>{cur ?? '類別'} {pick ? '▴' : '▾'}</button>}>
      {dash.focusOver && <p className="cx-re" role="status">{FOCUS_LABEL}太多，先收一張？</p>}
      {dash.staleFocus.map((s) => <p key={s.id} className="cx-re">久沒動的{FOCUS_LABEL}：{s.title}（{s.days} 天沒提）</p>)}
      {pick && <CatPills ideas={all} value={cur} onChange={setCat} />}
      {list.length === 0 ? <p className="im-mut">目前沒有進行中的想法。</p> : list.map((it) => <IdeaRow key={it.id} it={it} rows={rows} />)}
    </Section>
  )
}

const PAGE = 20
/** 翻舊的：已完成、封存、有合併過、全部 */
export function ArchiveSection({ ideas, rows, open, onToggle }: { ideas: IdeaItem[]; rows: RowState; open: boolean; onToggle: () => void }) {
  const [tab, setTab] = useRestorable<StageFilter>('ideas.tab', 'done')
  const [cat, setCat] = useRestorable<string | null>('ideas.cat', null)
  const [n, setN] = useRestorable('ideas.n', PAGE)
  const c = useMemo(() => stageCounts(ideas), [ideas])
  const base = useMemo(() => filterByStage(ideas, null, tab), [ideas, tab])
  const list = useMemo(() => { const f = filterByStage(ideas, cat, tab); return tab === 'merged' ? sortMergedGroups(f) : sortForList(f) }, [ideas, cat, tab])
  const tabs: Array<[StageFilter, string]> = [['done', `${STAGE_ICON.done} ${STAGE_LABEL.done} ${c.done}`], ['archived', `${STAGE_ICON.archived} ${STAGE_LABEL.archived} ${c.archived}`], ['merged', `🔀 有合併過 ${ideas.filter(hasMerge).length}`], ['all', `全部 ${c.total}`]]
  return (
    <Section id="archive" title="翻舊的" note={`${STAGE_LABEL.done} ${c.done}・${STAGE_LABEL.archived} ${c.archived}`} open={open} onToggle={onToggle}>
      <div className="is-pills" role="group" aria-label="階段">
        {tabs.map(([k, l]) => <button key={k} type="button" data-tab={k} aria-pressed={tab === k} onClick={() => { setTab(k); setCat(null); setN(PAGE) }}>{l}</button>)}
      </div>
      <CatPills ideas={base} value={cat} onChange={(v) => { setCat(v); setN(PAGE) }} />
      {list.length === 0 && <p className="im-mut">沒有符合的想法。</p>}
      {list.slice(0, n).map((it) => <IdeaRow key={it.id} it={it} rows={rows} />)}
      {list.length > n && <button type="button" className="cx-btn is-more" data-testid="is-more" onClick={() => setN((x) => x + PAGE)}>再看 {Math.min(PAGE, list.length - n)} 則（還有 {list.length - n} 則）</button>}
    </Section>
  )
}

const norm = (s: string) => s.normalize('NFKC').toLowerCase()
/** 搜尋：全部想法（含已完成、封存）與碰撞卡 */
export function SearchResults({ ideas, q, rows, board, onClear }: { ideas: IdeaItem[]; q: string; rows: RowState; board: CxBoard; onClear: () => void }) {
  const hits = useMemo(() => sortForList(ideas.filter((i) => matchesQuery(i, q))), [ideas, q])
  const cards = useMemo(() => {
    const ts = norm(q).split(/\s+/).filter(Boolean)
    return listOrder(board.state.cards).filter((c) => { const hay = norm([c.id, c.title, c.idea, c.why, c.step, c.risk, c.source, c.insight.quote, c.kb.name, c.kb.quote].join('\n')); return ts.every((t) => hay.includes(t)) })
  }, [board.state.cards, q])
  const groups: Array<[string, IdeaItem[]]> = [['進行中', hits.filter((i) => stageOf(i.status) === 'candidate')], [STAGE_LABEL.done, hits.filter((i) => stageOf(i.status) === 'done')], [STAGE_LABEL.archived, hits.filter((i) => stageOf(i.status) === 'archived')]]
  return (
    <section className="is-sec" aria-label="搜尋結果" data-testid="is-search">
      <div className="is-head"><h2 role="status">找到 {hits.length + cards.length} 筆</h2><button type="button" className="is-lk" onClick={onClear}>清除搜尋</button></div>
      <div className="is-body">
        {hits.length + cards.length === 0 && <p className="im-mut">沒有符合「{q.trim()}」的想法。</p>}
        {groups.map(([name, xs]) => xs.length > 0 && <div key={name}><h3 className="im-sec">{name} {xs.length}</h3>{xs.map((it) => <IdeaRow key={it.id} it={it} rows={rows} />)}</div>)}
        {cards.length > 0 && <><h3 className="im-sec">可能的想法 {cards.length}</h3>{cards.map((c) => <CollisionCard key={c.id} c={c} board={board} />)}</>}
      </div>
    </section>
  )
}

/** 統計與說明：儀表、心智、生命線、散佈圖、優先分公式 */
export function StatsSection({ data, nowMs, open, onToggle }: { data: IdeasData; nowMs: number; open: boolean; onToggle: () => void }) {
  const [copied, setCopied] = useState<{ text: string; ok: boolean; chat: boolean } | null>(null)
  const [st, setSt] = useRestorable<StageFilter>('ideas.scatter', 'candidate')
  const list = useMemo(() => filterByStage(data.ideas, null, st), [data.ideas, st])
  return (
    <Section id="stats" title="統計與說明" note="想法儀表、生命線、價值×難度、優先分怎麼算" open={open} onToggle={onToggle}>
      <div className="is-stats">
        {data.mind && <IdeasMindSection mind={data.mind} combined={data.mindCombined ?? null} shadow={data.mindShadow ?? []} />}
        <p className="im-mut">
          優先分＝價值 ×（6−難度）× 新鮮度（45 天減半，最低 0.4）× 被想起加成 × 補短板{data.weakest ? `（目前最弱：${data.weakest} ×1.3）` : ''} × 聚焦 1.1。
          入口網只顯示；要更新進度，展開任一筆按「✅ 已完成」等按鈕，把一句話帶到 HERMES 對話框送出，由 HERMES 寫進日記（下一班 L1 後卡片更新）。
          {data.receivedAt && <> · 最後更新 {minutesAgo(Date.parse(data.receivedAt))}</>}
        </p>
        <IdeaDashboard ideas={data.ideas} nowMs={nowMs} onAction={(t, a) => { void sendToHermes(actionMessage(t, a)).then(setCopied) }} />
        {copied && (
          <div role="status" className={copied.ok ? 'im-mut' : 'cx-re'}>
            {copied.chat ? '已帶到對話框，按送出即可：' : copied.ok ? '已複製，貼給 HERMES 即可：' : '瀏覽器不允許自動複製，請手動選取下面這段：'}
            <pre className="bd-idea-copytext">{copied.text}</pre>
          </div>
        )}
        <IdeaLifeSummary ideas={data.ideas} nowMs={nowMs} />
        <details className="bd-idea-item" data-testid="idea-scatter-box">
          <summary style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}><span style={{ fontWeight: 600 }}>價值 × 難度：該先做哪個（{list.length} 個）</span></summary>
          <div className="bd-idea-detail" style={{ paddingLeft: 12 }}>
            <div className="is-pills" role="group" aria-label="散佈圖範圍">
              {([['candidate', '進行中'], ['focus', `${FOCUS_ICON} ${FOCUS_LABEL}`], ['done', STAGE_LABEL.done], ['archived', STAGE_LABEL.archived], ['all', '全部']] as Array<[StageFilter, string]>).map(([k, l]) => <button key={k} type="button" aria-pressed={st === k} onClick={() => setSt(k)}>{l}</button>)}
            </div>
            <IdeaScatter ideas={list} />
          </div>
        </details>
      </div>
    </Section>
  )
}
