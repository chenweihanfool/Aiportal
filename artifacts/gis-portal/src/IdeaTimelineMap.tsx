// 想法地圖畫面（4.1.0；4.4.0 起關聯圖點了才展開）：時間軸索引（置頂）＋週檢視／想法檢視的關聯圖。純邏輯在 ideaMap.ts；路由與資料由 IdeasPage 傳進來。
// 檔名刻意不叫 IdeaMap.tsx：Windows 不分大小寫，會和 ideaMap.ts 撞名。
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import {
  KIND_LABEL, SRC_LABEL, AXIS, addDays, arcPath, axisLayout, ideaStage, isEnded, linkState, mdText, pickWeek, reach, skipLinks, threadColor, weekStage,
  type Graph, type IdeasRoute, type MapLink, type Node,
} from './ideaMap'
import type { IdeaMapState } from './ideaMapApi'
import { STATUS_LABEL, isOpen } from './ideasView'
import type { Collision } from './collide'

type Votes = Pick<IdeaMapState, 'verdicts' | 'unsent' | 'vote' | 'retry'>

// ─────────────────────────────────────────────
// 時間軸索引
// ─────────────────────────────────────────────
function useWidth(ref: RefObject<HTMLElement | null>, fallback: number): number {
  const [w, setW] = useState(fallback)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const f = () => setW(el.clientWidth || fallback)
    f()
    const ro = new ResizeObserver(f)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref, fallback])
  return w
}

function Axis({ g, week, sel, thread, onWeek, onIdea }: {
  g: Graph; week: string | null; sel: string | null; thread: string | null; onWeek: (w: string) => void; onIdea: (id: string) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const w = useWidth(box, 1200)
  const lay = useMemo(() => axisLayout(g, w), [g, w])
  const hot = useMemo(() => {
    const me = sel ? g.byId.get(sel) : undefined
    if (!me) return null
    const line = new Set([me.id, ...reach(g, me.id, 'in').keys(), ...reach(g, me.id, 'out').keys()])
    return { line, echo: new Set(me.echo.flatMap((l) => [l.a, l.b])), me }
  }, [g, sel])
  // 目前那一週（或那一則）捲進視野；第一次直接停到最新
  const cur = sel ? g.byId.get(sel)?.week ?? null : week ?? lay.cols[lay.cols.length - 1]?.week ?? null
  useEffect(() => {
    const el = box.current
    const c = lay.cols.find((x) => x.week === cur)
    if (!el || !c || el.scrollWidth <= el.clientWidth) return
    if (c.x < el.scrollLeft || c.x + c.w > el.scrollLeft + el.clientWidth) el.scrollLeft = c.x + c.w / 2 - el.clientWidth / 2
  }, [cur, lay])
  const arcs: ReactNode[] = []
  if (hot) {
    for (const id of hot.line) for (const l of g.byId.get(id)!.out) {
      if (hot.line.has(l.b)) arcs.push(<path key={l.id} className="im-arc" d={arcPath(lay.pos.get(l.a)!, lay.pos.get(l.b)!)} stroke={threadColor(hot.me.thread)} />)
    }
    for (const l of hot.me.echo) arcs.push(<path key={l.id} className="im-arc im-arc--echo" d={arcPath(lay.pos.get(l.a)!, lay.pos.get(l.b)!)} />)
  }
  return (
    <div className="im-axis" ref={box} data-testid="im-axis">
      <svg width={lay.width} height={lay.height} role="group" aria-label="時間軸索引：一欄是一週，一顆圓點是一則想法">
        {lay.cols.map((c) => {
          const on = !sel && c.week === week
          const go = () => onWeek(c.week)
          return (
            <g key={c.week} className="im-wk" data-week={c.week} data-cur={on} tabIndex={0} role="button" aria-pressed={on} aria-label={`${mdText(c.week)} 那週，${c.count} 則想法`}
              onClick={go} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go() } }}>
              <rect className="im-wk-hit" x={c.x} y={2} width={c.w} height={lay.height - 4} rx={7} />
              <text x={c.x + c.w / 2} y={lay.base + 18} textAnchor="middle" className="im-wk-t">{mdText(c.week)}</text>
              {c.month && <text x={c.x + 4} y={lay.base + 34} className="im-wk-m">{c.month}</text>}
            </g>
          )
        })}
        <line x1={12} x2={lay.width - 12} y1={lay.base + 1} y2={lay.base + 1} className="im-base" />
        {lay.breaks.map((x) => <text key={x} x={x} y={lay.base + 6} textAnchor="middle" className="im-brk"><title>這段期間沒有想法，已壓縮</title>⋯</text>)}
        {arcs}
        {g.nodes.map((nd) => {
          const p = lay.pos.get(nd.id)!
          const dim = hot ? !hot.line.has(nd.id) && !hot.echo.has(nd.id) : thread !== null && nd.thread !== thread
          const c = threadColor(nd.thread), open = isOpen(nd.idea.status), ended = isEnded(nd.idea)
          return (
            <g key={nd.id} className="im-dot" data-dim={dim} data-id={nd.id} tabIndex={-1} role="button" aria-label={`${nd.idea.title}（${STATUS_LABEL[nd.idea.status]}）`} onClick={() => onIdea(nd.id)}>
              <circle className="im-dot-r" cx={p.x} cy={p.y} r={AXIS.r / 2 - 0.4} fill={open ? 'var(--c-surface)' : ended ? 'transparent' : c}
                stroke={open ? 'var(--c-accent)' : ended ? c : 'none'} strokeWidth={open ? 2.4 : 1.3} />
              {sel === nd.id && <circle cx={p.x} cy={p.y} r={9} className="im-dot-sel" />}
              <title>{`${nd.day} ${nd.idea.title}（${STATUS_LABEL[nd.idea.status]}）`}</title>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

// ─────────────────────────────────────────────
// 連線：量卡片位置再畫（跳欄的走 gap 佔位）
// ─────────────────────────────────────────────
interface Wire { key: string; d: string; color: string; dash?: string }
const isAlt = (l: MapLink) => l.kind === 'replace' || l.kind === 'merge'

function measure(box: HTMLElement, links: readonly MapLink[], g: Graph): Wire[] {
  const r0 = box.getBoundingClientRect()
  const rect = (id: string) => box.querySelector(`[data-card="${id}"]`)?.getBoundingClientRect()
  const out: Wire[] = []
  for (const l of links) {
    const A = rect(l.a), B = rect(l.b)
    if (!A || !B || A.width === 0) continue
    let d: string
    if (B.left >= A.right - 4) {
      let x = A.right - r0.left, y = A.top + A.height / 2 - r0.top
      d = `M${x},${y}`
      const to = (x2: number, y2: number) => { const k = Math.min(60, (x2 - x) * 0.55); d += `C${x + k},${y} ${x2 - k},${y2} ${x2},${y2}` }
      const gaps = [...box.querySelectorAll(`[data-gap="${l.id}"]`)].map((e) => e.getBoundingClientRect()).sort((p, q) => p.left - q.left)
      for (const q of gaps) { to(q.left - r0.left, q.top + 5 - r0.top); x = q.right - r0.left; y = q.top + 5 - r0.top; d += `L${x},${y}` }
      to(B.left - r0.left - 2, B.top + B.height / 2 - r0.top)
    } else {
      const x = A.left + 24 - r0.left, down = A.top < B.top
      d = `M${x},${(down ? A.bottom : A.top) - r0.top}L${x},${(down ? B.top : B.bottom) - r0.top}`
    }
    out.push({ key: l.id, d, color: isAlt(l) ? 'var(--c-warn)' : threadColor(g.byId.get(l.a)!.thread), dash: isAlt(l) ? '6 3' : l.b.startsWith('X-') ? '3 5' : undefined })
  }
  return out
}

function Wires({ box, links, g }: { box: RefObject<HTMLDivElement | null>; links: readonly MapLink[]; g: Graph }) {
  const [wires, setWires] = useState<Wire[]>([])
  // 用 useEffect：box 是父層的 ref，子元件的 layout effect 比它早跑，會拿到 null 而一條線都不畫
  useEffect(() => {
    const el = box.current
    if (!el) return
    const f = () => setWires(measure(el, links, g))
    f()
    const ro = new ResizeObserver(f)
    ro.observe(el)
    let dead = false
    void document.fonts?.ready.then(() => { if (!dead) f() })   // 字型晚到會改變卡片高度
    return () => { dead = true; ro.disconnect() }
  }, [box, links, g])
  return (
    <svg className="im-wires" aria-hidden>
      {wires.map((w) => <path key={w.key} d={w.d} stroke={w.color} strokeDasharray={w.dash} />)}
    </svg>
  )
}

// ─────────────────────────────────────────────
// 卡片
// ─────────────────────────────────────────────
function LinkNote({ l, g, votes, from }: { l: MapLink; g: Graph; votes?: Votes; from?: boolean }) {
  const st = votes ? linkState(votes.verdicts, l) : null
  const bad = votes?.unsent.get(l.id)
  return (
    <div className="im-note" data-link={l.id}>
      <span className="im-note-t">↳ {from && <span className="im-note-f">「{g.byId.get(l.a)!.idea.title}」</span>}{l.text} <em>{KIND_LABEL[l.kind]}・{l.text === '碰撞收下' ? '你收下的' : SRC_LABEL[l.src]}{st === 'ok' ? '・已確認' : ''}</em></span>
      {votes && (
        <span className="im-vote">
          <button type="button" aria-label={`這條關聯對：${l.text}`} title="這條關聯對" aria-pressed={st === 'ok'} data-v="ok" onClick={() => votes.vote(l, 'ok')}>✓</button>
          <button type="button" aria-label={`這條關聯不對：${l.text}`} title="這條關聯不對（不再畫，可復原）" aria-pressed={st === 'no'} data-v="no" onClick={() => votes.vote(l, 'no')}>✕</button>
          {bad && <button type="button" className="im-retry" onClick={() => votes.retry(l.id)}>沒送出，重試</button>}
        </span>
      )}
    </div>
  )
}

function Card({ nd, g, me = false, old = false, showThread = false, notes = [], votes, multi = false, onIdea }: {
  nd: Node; g: Graph; me?: boolean; old?: boolean; showThread?: boolean; notes?: readonly MapLink[]; votes?: Votes; multi?: boolean; onIdea: (id: string) => void
}) {
  const it = nd.idea
  const state = isOpen(it.status) ? 'open' : isEnded(it) ? 'end' : 'done'
  const name = g.threads.find((t) => t.id === nd.thread)?.name
  const head = (
    <>
      <span className="im-card-m"><i aria-hidden />{nd.day}・{STATUS_LABEL[it.status]}{showThread && name ? `・${name}` : ''}</span>
      <span className="im-card-t">{it.title}</span>
    </>
  )
  return (
    <div className="im-card" data-card={nd.id} data-state={state} data-me={me} data-old={old} style={{ '--lc': threadColor(nd.thread) } as CSSProperties}>
      {me
        ? <div className="im-card-b" aria-current="true">{head}{it.why && <span className="im-card-w">{it.why}</span>}</div>
        : <button type="button" className="im-card-b" onClick={() => onIdea(nd.id)} aria-label={`看來龍去脈：${it.title}`}>{head}</button>}
      {notes.map((l) => <LinkNote key={l.id} l={l} g={g} votes={votes} from={multi} />)}
    </div>
  )
}

// ─────────────────────────────────────────────
// 週檢視
// ─────────────────────────────────────────────
const Fold = ({ onFold }: { onFold: () => void }) => <button type="button" data-testid="im-fold" onClick={onFold}>收起</button>

function WeekView({ g, week, thread, onWeek, onIdea, onFold }: { g: Graph; week: string; thread: string | null; onWeek: (w: string) => void; onIdea: (id: string) => void; onFold: () => void }) {
  const st = useMemo(() => weekStage(g, week, thread), [g, week, thread])
  const box = useRef<HTMLDivElement>(null)
  const links = useMemo(() => st.comps.flatMap((c) => c.links), [st])
  const total = (st.hasLeft ? 1 : 0) + st.midCols + (st.hasRight ? 1 : 0)
  const tpl: CSSProperties = {
    gridTemplateColumns: `${st.hasLeft ? 'minmax(0,1fr) ' : ''}minmax(0,${st.midCols === 1 ? 1.25 : st.midCols}fr)${st.hasRight ? ' minmax(0,1fr)' : ''}`,
    maxWidth: total < 3 ? 1300 : undefined,
  }
  const threadName = thread ? g.threads.find((t) => t.id === thread)?.name : null
  const shown = (id: string, set: ReadonlySet<string>) => g.byId.get(id)!.in.filter((l) => set.has(l.a))
  return (
    <div data-testid="im-week">
      <div className="im-bar">
        <h2 className="im-h">{mdText(week)}–{mdText(addDays(week, 6))} 這週長出 {st.born} 則</h2>
        <span className="im-mut">{st.connected > 0 ? `${st.connected} 則接在更早的想法上` : ''}{st.connected > 0 && st.lone.length > 0 ? '，' : ''}{st.lone.length > 0 ? `${st.lone.length} 則還沒接上` : ''}{threadName ? `（只看${threadName}）` : ''}</span>
        <span className="im-sp" />
        <button type="button" data-testid="im-prev" disabled={!st.prev} onClick={() => { if (st.prev) onWeek(st.prev) }}>← 前一週</button>
        <button type="button" data-testid="im-next" disabled={!st.next} onClick={() => { if (st.next) onWeek(st.next) }}>後一週 →</button>
        <Fold onFold={onFold} />
      </div>
      {st.comps.length > 0 && (
        <div className="im-cols im-zones" style={tpl} aria-hidden>
          {st.hasLeft && <div className="im-zone">接在誰後面</div>}
          <div className="im-zone im-zone--now">這週長出來的</div>
          {st.hasRight && <div className="im-zone">後來長成</div>}
        </div>
      )}
      <div className="im-gr" ref={box}>
        <Wires box={box} links={links} g={g} />
        {st.comps.map((c) => {
          const set = new Set([...c.left, ...c.mid.flat(), ...c.right])
          const colOf = new Map<string, number>()
          c.left.forEach((id) => colOf.set(id, -1)); c.mid.forEach((m, d) => m.forEach((id) => colOf.set(id, d))); c.right.forEach((id) => colOf.set(id, st.midCols))
          return (
            <div className="im-comp" key={c.mid.flat()[0]}>
              <div className="im-cols" style={tpl}>
                {st.hasLeft && <div className="im-col" data-z="接在誰後面">{c.left.map((id) => <Card key={id} nd={g.byId.get(id)!} g={g} old onIdea={onIdea} />)}</div>}
                <div className="im-cols im-mid" style={{ gridTemplateColumns: `repeat(${st.midCols}, minmax(0,1fr))` }}>
                  {Array.from({ length: st.midCols }, (_, d) => (
                    <div className="im-col" data-z="這週長出來的" key={d}>
                      {(c.mid[d] ?? []).map((id) => { const ns = shown(id, set); return <Card key={id} nd={g.byId.get(id)!} g={g} notes={ns} multi={ns.length > 1} onIdea={onIdea} /> })}
                      {skipLinks(c.links, (id) => colOf.get(id) ?? 0, d).map((l) => <div key={l.id} className="im-gap" data-gap={l.id} aria-hidden />)}
                    </div>
                  ))}
                </div>
                {st.hasRight && <div className="im-col" data-z="後來長成">{c.right.map((id) => <Card key={id} nd={g.byId.get(id)!} g={g} old onIdea={onIdea} />)}</div>}
              </div>
            </div>
          )
        })}
      </div>
      {st.lone.length > 0 && (
        <>
          <h3 className="im-sec">這週單獨冒出來的</h3>
          <div className="im-row" data-testid="im-lone">{st.lone.map((id) => <Card key={id} nd={g.byId.get(id)!} g={g} showThread onIdea={onIdea} />)}</div>
        </>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────
// 想法檢視
// ─────────────────────────────────────────────
const stepText = (k: number): string => (k === 0 ? '這一則' : k < 0 ? `往前 ${-k} 步` : `往後 ${k} 步`)

const MAYBE_LIMIT = 3

function IdeaStageView({ g, id, votes, onWeek, onIdea, onFold, detail, maybe, onMaybe }: {
  onFold: () => void; g: Graph; id: string; votes: Votes; onWeek: (w: string) => void; onIdea: (id: string) => void; detail: (id: string) => ReactNode
  maybe: (id: string) => readonly Collision[]; onMaybe: (id: string) => void
}) {
  const [fullFor, setFullFor] = useState<string | null>(null)
  const full = fullFor === id
  const st = useMemo(() => ideaStage(g, id, full), [g, id, full])
  const cards = maybe(id)
  const shown = useMemo(() => cards.slice(0, MAYBE_LIMIT), [cards.map((c) => c.id).join()])   // eslint-disable-line react-hooks/exhaustive-deps
  const wires = useMemo(() => [...(st?.links ?? []), ...shown.map((c): MapLink => ({ id: c.id, a: id, b: c.id, kind: 'grow', text: '', src: 'ai', status: 'proposed' }))], [st, shown, id])
  const box = useRef<HTMLDivElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const nd = g.byId.get(id)!
  const wide = full && (st?.cols.length ?? 0) > 6
  useLayoutEffect(() => {
    const el = scroll.current
    const me = el?.querySelector<HTMLElement>('[data-me="true"]')
    if (!el || !me || !wide) return
    const a = el.getBoundingClientRect(), b = me.getBoundingClientRect()
    el.scrollLeft += b.left - a.left - (a.width - b.width) / 2
  }, [id, wide])
  if (!st) return null
  const links = st.links
  const cols = shown.length > 0 && !st.cols.some((c) => c.k === 1) ? [...st.cols, { k: 1, ids: [] as string[] }] : st.cols
  const vis = new Set(st.cols.flatMap((c) => c.ids))
  const colOf = new Map(st.cols.flatMap((c) => c.ids.map((x) => [x, c.k] as const)))
  const first = st.cols[0]!.k, last = st.cols[st.cols.length - 1]!.k
  const dropped = g.rejected.filter((l) => l.a === id || l.b === id)
  const failedHere = dropped.filter((l) => votes.unsent.has(l.id))
  return (
    <div data-testid="im-idea" data-id={id}>
      <div className="im-bar">
        <button type="button" data-testid="im-to-week" onClick={() => onWeek(nd.week)}>‹ 回 {mdText(nd.week)} 那週</button>
        <h2 className="im-h">來龍去脈</h2>
        <span className="im-mut">{st.total === 1 ? '這則目前單獨一則，還沒接上其他想法' : `這一支 ${st.total} 則，做成 ${st.done} 則`}</span>
        <span className="im-sp" />
        <button type="button" data-testid="im-prev" disabled={!st.prev} onClick={() => { if (st.prev) onIdea(st.prev) }}>← 上一步</button>
        <button type="button" data-testid="im-next" disabled={!st.next} onClick={() => { if (st.next) onIdea(st.next) }}>下一步 →</button>
        {(full || st.hiddenUp + st.hiddenDown > 0) && (
          <button type="button" data-testid="im-full" aria-pressed={full} onClick={() => setFullFor(full ? null : id)}>{full ? '只看前後兩步' : `展開整支（還有 ${st.hiddenUp + st.hiddenDown} 則）`}</button>
        )}
        <Fold onFold={onFold} />
      </div>
      <div className="im-scroll" ref={scroll} data-wide={wide}>
        <div className="im-gr" ref={box} style={wide ? { minWidth: st.cols.length * 235 } : undefined}>
          <Wires box={box} links={wires} g={g} />
          <div className="im-cols" style={{
            gridTemplateColumns: cols.map((c) => (c.k === 0 ? 'minmax(260px,1.5fr)' : 'minmax(150px,1fr)')).join(' '),
            maxWidth: cols.length === 1 ? 620 : cols.length === 2 ? 1100 : undefined,
          }}>
            {cols.map((c) => (
              <div className="im-col" key={c.k} data-z={stepText(c.k)}>
                {c.k === first && st.hiddenUp > 0 && <button type="button" className="im-more" onClick={() => setFullFor(id)}>⋯ 更早還有 {st.hiddenUp} 則</button>}
                {c.ids.map((x) => {
                  const n = g.byId.get(x)!
                  const ns = n.in.filter((l) => vis.has(l.a))
                  return <Card key={x} nd={n} g={g} me={x === id} notes={ns} multi={ns.length > 1} votes={votes} onIdea={onIdea} />
                })}
                {c.k === 1 && shown.map((x) => (
                  <div key={x.id} className="im-card im-card--maybe" data-card={x.id}>
                    <button type="button" className="im-card-b" onClick={() => onMaybe(x.id)} aria-label={`可能的想法：${x.title}`}>
                      <span className="im-card-m">可能的想法</span><span className="im-card-t">{x.title}</span>
                    </button>
                  </div>
                ))}
                {c.k === 1 && cards.length > shown.length && <button type="button" className="im-more" onClick={() => onMaybe(cards[MAYBE_LIMIT]!.id)}>⋯ 還有 {cards.length - shown.length} 張可能的想法</button>}
                {skipLinks(links, (x) => colOf.get(x) ?? 0, c.k).map((l) => <div key={l.id} className="im-gap" data-gap={l.id} aria-hidden />)}
                {c.k === last && st.hiddenDown > 0 && <button type="button" className="im-more" onClick={() => setFullFor(id)}>⋯ 後面還有 {st.hiddenDown} 則</button>}
              </div>
            ))}
          </div>
        </div>
      </div>
      {nd.echo.length > 0 && (
        <>
          <h3 className="im-sec im-sec--echo">呼應（講同一個道理的其他想法）</h3>
          <div className="im-row im-row--echo" data-testid="im-echo">
            {nd.echo.map((l) => <Card key={l.id} nd={g.byId.get(l.a === id ? l.b : l.a)!} g={g} showThread notes={[l]} votes={votes} onIdea={onIdea} />)}
          </div>
        </>
      )}
      {dropped.length > 0 && (
        <details className="im-dropped" data-testid="im-dropped" open={failedHere.length > 0 ? true : undefined}>
          <summary>已否決的關聯 {dropped.length} 條</summary>
          <ul>
            {dropped.map((l) => {
              const o = g.byId.get(l.a === id ? l.b : l.a)!
              return (
                <li key={l.id}>
                  <span>「{o.idea.title}」：{l.text}（{KIND_LABEL[l.kind]}）</span>
                  <button type="button" onClick={() => votes.vote(l, 'no')}>復原</button>
                  {votes.unsent.has(l.id) && <button type="button" className="im-retry" onClick={() => votes.retry(l.id)}>沒送出，重試</button>}
                </li>
              )
            })}
          </ul>
        </details>
      )}
      <div className="im-detail bd-idea-detail" data-testid="im-detail">{detail(id)}</div>
    </div>
  )
}

// ─────────────────────────────────────────────
// 整張圖
// ─────────────────────────────────────────────
/** 鍵盤事件是不是發生在輸入區、或帶修飾鍵、或有別的對話框開著（都不攔） */
function ignoreKey(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return true
  const t = e.target as HTMLElement | null
  if (t?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return true
  // 聊天面板、版本歷程等對話框開著（含焦點掉回 body 時）一律不攔；display:none 的不算
  return [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].some((d) => d.getClientRects().length > 0)
}

export function IdeaTimelineMap({ g, route, thread, chips, onThread, onWeek, onIdea, onFold, votes, detail, maybe, onMaybe }: {
  /** 要不要列出脈絡篩選 */
  chips: boolean; onFold: () => void; g: Graph; route: IdeasRoute; thread: string | null; onThread: (t: string | null) => void
  onWeek: (w: string) => void; onIdea: (id: string) => void; votes: Votes; detail: (id: string) => ReactNode
  /** 來源是這一則、還沒收下的可能的想法 */
  maybe: (id: string) => readonly Collision[]; onMaybe: (id: string) => void
}) {
  const sel = route.kind === 'idea' && g.byId.has(route.id) ? route.id : null
  const missing = route.kind === 'idea' && sel === null ? route.id : null
  // 沒指定週或則：只有時間軸，關聯圖不展開（指到不存在的編號時看最近一週）
  const week = sel ? null : route.kind === 'week' || missing ? pickWeek(g, route.kind === 'week' ? route.week : null, thread) : null
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (ignoreKey(e)) return
      if (e.key === 'Escape' && sel) { e.preventDefault(); onWeek(g.byId.get(sel)!.week); return }
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      const b = root.current?.querySelector<HTMLButtonElement>(`[data-testid="${e.key === 'ArrowLeft' ? 'im-prev' : 'im-next'}"]`)
      if (b && !b.disabled) { e.preventDefault(); b.click() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [g, sel, onWeek])
  return (
    <div ref={root} data-testid="idea-map">
      {chips && <div className="im-chips" role="group" aria-label="脈絡" data-testid="im-chips">
        <button type="button" aria-pressed={thread === null} onClick={() => onThread(null)}>全部脈絡</button>
        {g.threads.map((t) => (
          <button key={t.id} type="button" aria-pressed={thread === t.id} data-thread={t.id} onClick={() => onThread(thread === t.id ? null : t.id)}>
            <i aria-hidden style={{ background: t.color }} />{t.name}<span className="im-mut">{t.count}</span>
          </button>
        ))}
      </div>}
      <Axis g={g} week={week} sel={sel} thread={thread} onWeek={onWeek} onIdea={onIdea} />
      {(sel || week) && <p className="im-legend" aria-hidden>
        <span><i className="im-k im-k--done" />已完成</span><span><i className="im-k im-k--open" />候選</span><span><i className="im-k im-k--end" />封存</span>
        <span><i className="im-k im-k--alt" />改走別條路／併入</span><span><i className="im-k im-k--echo" />呼應</span>
      </p>}
      {(sel || week) && <section className="im-stage" aria-label={sel ? '想法的來龍去脈' : '這一週長出來的想法'}>
        {missing && <p className="im-mut" role="status">找不到 {missing}，先看最近一週。</p>}
        {sel
          ? <IdeaStageView g={g} id={sel} votes={votes} onWeek={onWeek} onIdea={onIdea} onFold={onFold} detail={detail} maybe={maybe} onMaybe={onMaybe} />
          : week ? <WeekView g={g} week={week} thread={thread} onWeek={onWeek} onIdea={onIdea} onFold={onFold} /> : null}
      </section>}
    </div>
  )
}
