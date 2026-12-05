// 倉庫問題樹（#repos，4.8.0）：GitHub 倉庫依「要解決什麼問題」排成樹（根→領域→子問題→倉庫）。
// 依賴不畫跨畫面長線：滑過倉庫時有關聯的卡片就地亮框、第二行改寫成關係；點開側欄有關聯小圖，點方塊跳過去。
// 另有「最近更新／熱度」兩種平面排列；熱度＝近 12 週 commit 數。純邏輯在 repoTreeModel.ts。
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { apiFetchRepos, type ReposData } from './repoApi'
import { apiFetchRepoActivity, apiFetchRepoTree, apiRunRepoTreeAi, apiSaveRepoOverride } from './repoTreeApi'
import { useAsync, useNow } from './homeHooks'
import { BackToOrigin } from './BackToOrigin'
import { goBack, useRestorable, useScrollRestore } from './navBack'
import { pushedLabel } from './repoView'
import {
  DEP_TYPE_LABEL, LAYOUT, UNSORTED, WEEKS, buildTree, insightsOf, layoutTree, listRepos, moveTargets, oldRepos, relationsOf, totalOf,
  type Relation, type TreeView, type VRepo,
} from './repoTreeModel'
import './repoTree.css'

type ViewMode = 'tree' | 'recent' | 'heat'
const VIEW_LABEL: Record<ViewMode, string> = { tree: '依問題分類', recent: '最近更新', heat: '熱度' }

function useNarrow(): boolean {
  const q = '(max-width: 899px)'
  const [n, setN] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(q).matches)
  useEffect(() => {
    const m = window.matchMedia?.(q)
    if (!m) return
    const f = () => setN(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return n
}

function Spark({ weeks }: { weeks: number[] | undefined }) {
  const w = weeks ?? Array.from({ length: WEEKS }, () => 0)
  const W = 84, H = 22, bw = W / w.length, mx = Math.max(4, ...w)
  return (
    <svg className="rt-spark" width={W} height={H} aria-hidden="true">
      {w.map((c, i) => {
        const h = c ? Math.max(2, (c / mx) * H) : 1
        return <rect key={i} x={i * bw + 0.5} y={H - h} width={bw - 1.5} height={h} rx={1} className={c ? 'on' : 'off'} style={c ? { opacity: 0.35 + 0.65 * (i / (w.length - 1)) } : undefined} />
      })}
    </svg>
  )
}

interface CardCtx {
  weeks: Record<string, number[]> | null
  auto: Set<string>
  now: Date
  focus: string | null
  rel: Map<string, Relation>
  query: string
  selected: string | null
  onHover: (name: string | null) => void
  onOpen: (name: string) => void
  degree: (name: string) => number
  domainTag?: (v: VRepo) => { name: string; color: string } | null
}

function matches(v: VRepo, q: string): boolean {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean)
  if (!terms.length) return true
  const hay = [v.repo.name, v.why, v.repo.description ?? ''].join('\n').toLowerCase()
  return terms.every((t) => hay.includes(t))
}

function RepoCard({ v, ctx, style, rank }: { v: VRepo; ctx: CardCtx; style?: CSSProperties; rank?: number }) {
  const name = v.repo.name
  const r = ctx.rel.get(name)
  const dim = ctx.focus ? name !== ctx.focus && !r : !matches(v, ctx.query)
  const n = ctx.degree(name)
  const tag = ctx.domainTag?.(v)
  const w = ctx.weeks?.[name]
  return (
    <div className={`rt-card${dim ? ' dim' : ''}${r ? ' rel' : ''}${ctx.selected === name ? ' sel' : ''}`} style={{ ...style, ...(r ? { ['--rel' as string]: `var(--rt-${r.dep.type})` } : {}) }}
      data-repo={name} role="button" tabIndex={0} data-testid="rt-card"
      onMouseEnter={() => ctx.onHover(name)} onMouseLeave={() => ctx.onHover(null)} onFocus={() => ctx.onHover(name)} onBlur={() => ctx.onHover(null)}
      onClick={() => ctx.onOpen(name)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ctx.onOpen(name) } }}>
      {rank !== undefined && <span className="rt-rank">{rank}</span>}
      <div className="rt-txt">
        <div className="rt-name">
          {tag && <span className="rt-dtag" style={{ background: tag.color }}>{tag.name}</span>}
          {name}
          {v.repo.private && <span className="rt-tag">私有</span>}
          {v.source === 'ai' && !v.confirmed && v.domain !== UNSORTED && <span className="rt-tag ai" title="新倉庫，AI 自動分類；按 ✓ 定案">AI 自動</span>}
          {v.unsure && !v.confirmed && <span className="rt-tag warn">AI 拿不準</span>}
          {v.confirmed && <span className="rt-tag ok">✓</span>}
          {n > 0 && <span className="rt-tag">關聯 {n}</span>}
        </div>
        <div className="rt-why">
          {r
            ? <><b>{r.dir === 'in' ? '→ 供給' : '← 接收'}・{DEP_TYPE_LABEL[r.dep.type]}</b>　{r.dep.label}{r.dep.sure ? '' : '（待確認）'}</>
            : (v.domain === UNSORTED && v.source === 'ai' ? `AI：放不進既有領域${v.why ? `（${v.why}）` : ''}` : (v.why || v.repo.description || (v.domain === UNSORTED ? '還沒分類' : '（沒有說明）')))}
        </div>
      </div>
      <div className="rt-side">
        {ctx.weeks && <Spark weeks={w} />}
        <span>{ctx.weeks ? (ctx.auto.has(name) ? '自動提交' : `${totalOf(w)} 次`) + '・' : ''}{pushedLabel(v.repo.pushedAt, ctx.now)}</span>
      </div>
    </div>
  )
}

function OldToggle({ count, open, onToggle }: { count: number; open: boolean; onToggle: () => void }) {
  return <button type="button" className="rt-toggle" onClick={onToggle} aria-expanded={open}>{open ? '收起 ▲' : `展開看全部 ${count} 個 ▼`}</button>
}

function TreeCanvas({ view, ctx, showOld, onToggleOld }: { view: TreeView; ctx: CardCtx; showOld: boolean; onToggleOld: () => void }) {
  const lay = useMemo(() => layoutTree(view, showOld), [view, showOld])
  const L = LAYOUT
  const link = (x1: number, y1: number, x2: number, y2: number, k: string) => {
    const m = (x1 + x2) / 2
    return <path key={k} d={`M${x1} ${y1}C${m} ${y1},${m} ${y2},${x2} ${y2}`} />
  }
  const links: ReactNode[] = []
  const nodes: ReactNode[] = []
  nodes.push(<div key="root" className="rt-node rt-root" style={{ left: 0, top: lay.rootY - 22, width: L.rootW }}>我要解決的問題</div>)
  lay.domains.forEach((ld) => {
    const d = view.domains.find((x) => x.id === ld.id)!
    links.push(link(L.rootW, lay.rootY, L.domX, ld.y, `r-${ld.id}`))
    const all = d.subs.flatMap((s) => s.repos)
    const sum = ctx.weeks ? all.filter((v) => !ctx.auto.has(v.repo.name)).reduce((a, v) => a + totalOf(ctx.weeks![v.repo.name]), 0) : null
    nodes.push(
      <div key={`d-${d.id}`} className="rt-node rt-dom" style={{ left: L.domX, top: ld.y - 40, width: L.domW, ['--dc' as string]: d.color }}>
        <div className="rt-dn">{d.name}</div>
        <div className="rt-dp">{d.problem}</div>
        {!d.old && <div className="rt-dh">{all.length} 個倉庫{sum !== null ? `・12 週 ${sum} 次 commit` : ''}</div>}
      </div>,
    )
    ld.subs.forEach((ls) => {
      links.push(link(L.domX + L.domW, ld.y, L.subX, ls.y, `d-${ld.id}-${ls.id}`))
      const count = d.subs.find((s) => s.id === ls.id)?.repos.length ?? 0
      nodes.push(
        <div key={`s-${ld.id}-${ls.id}`} className="rt-node rt-sub" style={{ left: L.subX, top: ls.y - (d.old ? 26 : 18), width: L.subW }}>
          <div className="rt-sn">{ls.name}</div>
          {d.old && <OldToggle count={count} open={showOld} onToggle={onToggleOld} />}
        </div>,
      )
      ls.repos.forEach((lr) => {
        links.push(link(L.subX + L.subW, ls.y, L.repoX, lr.y, `s-${lr.name}`))
        const v = view.byName.get(lr.name)!
        const style = { left: L.repoX, top: lr.y - lr.h / 2, width: L.repoW, height: lr.h }
        nodes.push(lr.mini
          ? <div key={lr.name} className="rt-node rt-mini" style={style}>{lr.name}<span>{pushedLabel(v.repo.pushedAt, ctx.now)}</span></div>
          : <RepoCard key={lr.name} v={v} ctx={ctx} style={{ ...style, position: 'absolute' }} />)
      })
    })
  })
  return (
    <div className="rt-tree" style={{ width: L.width, height: lay.height }} data-testid="rt-tree">
      <svg className="rt-links" width={L.width} height={lay.height} aria-hidden="true">{links}</svg>
      {nodes}
    </div>
  )
}

function GroupedList({ view, ctx, showOld, onToggleOld }: { view: TreeView; ctx: CardCtx; showOld: boolean; onToggleOld: () => void }) {
  return (
    <div className="rt-groups" data-testid="rt-groups">
      {view.domains.map((d) => (
        <section key={d.id} className="rt-group" style={{ ['--dc' as string]: d.color }}>
          <h2><span>{d.name}</span><small>{d.problem}</small></h2>
          {d.subs.map((s) => (
            <div key={s.id} className="rt-gsub">
              <h3>{s.name}</h3>
              {d.old
                ? <>{showOld && s.repos.map((v) => <div key={v.repo.name} className="rt-mini rt-mini-flow">{v.repo.name}<span>{pushedLabel(v.repo.pushedAt, ctx.now)}</span></div>)}
                    <OldToggle count={s.repos.length} open={showOld} onToggle={onToggleOld} /></>
                : s.repos.map((v) => <RepoCard key={v.repo.name} v={v} ctx={ctx} />)}
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}

function FlatList({ view, mode, ctx, showOld, onToggleOld }: { view: TreeView; mode: 'recent' | 'heat'; ctx: CardCtx; showOld: boolean; onToggleOld: () => void }) {
  const list = listRepos(view, mode, ctx.weeks)
  const old = oldRepos(view)
  return (
    <div className="rt-flat" data-testid="rt-flat">
      {list.map((v, i) => <RepoCard key={v.repo.name} v={v} ctx={ctx} rank={i + 1} />)}
      {old.length > 0 && (
        <div className="rt-flat-old">
          <span>早期練習 {old.length} 個（平常不顯示）</span>
          <OldToggle count={old.length} open={showOld} onToggle={onToggleOld} />
          {showOld && old.map((v) => <div key={v.repo.name} className="rt-mini rt-mini-flow">{v.repo.name}<span>{pushedLabel(v.repo.pushedAt, ctx.now)}</span></div>)}
        </div>
      )}
    </div>
  )
}

function MiniGraph({ name, view, onGo }: { name: string; view: TreeView; onGo: (n: string) => void }) {
  const rels = relationsOf(name, view.deps)
  if (!rels.length) return <p className="rt-muted">沒有已知關聯，是獨立工具。</p>
  const ins = rels.filter((r) => r.dir === 'in'), outs = rels.filter((r) => r.dir === 'out')
  const W = 380, rowH = 56, H = Math.max(ins.length, outs.length, 1) * rowH + 8, cy = H / 2, bw = 116, bh = 34
  const short = (s: string) => (s.length > 14 ? s.slice(0, 13) + '…' : s)
  const box = (x: number, y: number, label: string, me: boolean, go?: string) => (
    <g key={`${label}-${x}-${y}`} className={me ? 'me' : 'nbr'} onClick={go ? () => onGo(go) : undefined} role={go ? 'button' : undefined} tabIndex={go ? 0 : undefined}
      aria-label={go ? `跳到 ${go}` : undefined} onKeyDown={go ? (e) => { if (e.key === 'Enter') onGo(go) } : undefined}>
      <title>{label}</title>
      <rect x={x} y={y - bh / 2} width={bw} height={bh} rx={8} />
      <text x={x + bw / 2} y={y + 4} textAnchor="middle">{short(label)}</text>
    </g>
  )
  const side = (list: Relation[], left: boolean) => list.flatMap((r, i) => {
    const y = (i + 0.5) * (H / list.length), x = left ? 0 : W - bw
    const x1 = left ? bw : W / 2 + bw / 2, x2 = left ? W / 2 - bw / 2 : W - bw, y1 = left ? y : cy, y2 = left ? cy : y
    return [
      <path key={`p-${r.other}`} d={`M${x1} ${y1}C${(x1 + x2) / 2} ${y1},${(x1 + x2) / 2} ${y2},${x2} ${y2}`} style={{ stroke: `var(--rt-${r.dep.type})` }} strokeDasharray={r.dep.sure ? undefined : '5 4'} />,
      box(x, y, r.other, false, r.other),
    ]
  })
  return (
    <>
      <svg className="rt-mg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} data-testid="rt-minigraph">
        {side(ins, true)}{side(outs, false)}{box(W / 2 - bw / 2, cy, name, true)}
      </svg>
      <ul className="rt-rels">
        {rels.map((r) => (
          <li key={`${r.dir}-${r.other}`}><b style={{ color: `var(--rt-${r.dep.type})` }}>{DEP_TYPE_LABEL[r.dep.type]}</b> {r.dir === 'out' ? `→ ${r.other}` : `${r.other} →`}：{r.dep.label}{!r.dep.sure && <span className="rt-tag warn">待確認</span>}</li>
        ))}
      </ul>
    </>
  )
}

function SidePanel({ name, view, weeks, now, targets, onClose, onGo, onSave }: {
  name: string; view: TreeView; weeks: Record<string, number[]> | null; now: Date
  targets: ReturnType<typeof moveTargets>
  onClose: () => void; onGo: (n: string) => void
  onSave: (name: string, domain: string, sub: string) => Promise<void>
}) {
  const v = view.byName.get(name)
  const [moving, setMoving] = useState(false)
  const [pick, setPick] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { setMoving(false); setPick(''); setErr(null) }, [name])
  if (!v) return null
  const d = view.domains.find((x) => x.id === v.domain)
  const s = d?.subs.find((x) => x.id === v.sub)
  const save = async (domain: string, sub: string) => {
    setBusy(true); setErr(null)
    try { await onSave(name, domain, sub); setMoving(false) } catch (e) { setErr(e instanceof Error ? e.message : '存檔失敗') } finally { setBusy(false) }
  }
  const w = weeks?.[name]
  return (
    <aside className="rt-panel" aria-label={`${name} 詳情`} data-testid="rt-panel">
      <button type="button" className="rt-x" onClick={onClose} aria-label="關閉">×</button>
      <h2>{name}</h2>
      <div className="rt-muted">{d?.name ?? ''}{s && !d?.synthetic ? ` › ${s.name}` : ''}</div>
      <dl>
        <dt>解決的問題</dt><dd>{v.why || <span className="rt-muted">（還沒判斷）</span>}{v.unsure && !v.confirmed && <span className="rt-tag warn">AI 拿不準</span>}</dd>
        <dt>分類來源</dt><dd>{v.source === 'override' ? '你歸類的' : v.source === 'feed' ? 'AI 初始分類' : v.source === 'ai' ? (v.domain === UNSORTED ? 'AI 判斷過，放不進既有領域' : 'AI 自動分類（新倉庫）') : '還沒分類'}</dd>
        <dt>GitHub 說明</dt><dd>{v.repo.description ?? <span className="rt-muted">（沒寫）</span>}</dd>
        <dt>最後推送</dt><dd>{v.repo.pushedAt ? `${v.repo.pushedAt.slice(0, 10)}（${pushedLabel(v.repo.pushedAt, now)}）` : '—'}</dd>
        {weeks && <><dt>熱度</dt><dd><Spark weeks={w} /> 近 12 週 {totalOf(w)} 次 commit{view.auto.has(name) ? '（自動提交，不算排名）' : ''}</dd></>}
        <dt>語言</dt><dd>{v.repo.language ?? '—'}・{v.repo.private ? '私有' : '公開'}</dd>
      </dl>
      <h3>關聯（點方塊跳過去）</h3>
      <MiniGraph name={name} view={view} onGo={onGo} />
      {targets.length > 0 && (
        <div className="rt-actions">
          {v.domain !== UNSORTED && (
            <button type="button" className="ok" disabled={busy || v.confirmed} onClick={() => save(v.domain, v.sub)} data-testid="rt-confirm">
              {v.confirmed ? '✓ 已確認' : '✓ 分類對'}
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => setMoving((m) => !m)} aria-expanded={moving} data-testid="rt-move">換分類…</button>
        </div>
      )}
      {moving && (
        <div className="rt-move">
          <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="新的分類">
            <option value="">選領域 › 子問題</option>
            {targets.map((t) => <option key={`${t.domain}/${t.sub}`} value={`${t.domain}/${t.sub}`}>{t.domainName} › {t.subName}</option>)}
          </select>
          <button type="button" disabled={!pick || busy} onClick={() => { const [dd, ss] = pick.split('/'); void save(dd!, ss!) }}>存</button>
        </div>
      )}
      {err && <p className="rt-err" role="alert">{err}</p>}
      <p><a href={v.repo.url} target="_blank" rel="noreferrer">開 GitHub ↗</a>{v.repo.homepage && <> ・ <a href={v.repo.homepage} target="_blank" rel="noopener noreferrer">網站 ↗</a></>}</p>
    </aside>
  )
}

export function RepoTreePage({ unlockedPassword, onRequestUnlock }: { unlockedPassword: string | null; onRequestUnlock: () => void }) {
  const pw = unlockedPassword
  const repos = useAsync<ReposData>(pw, apiFetchRepos)
  const tree = useAsync(pw, apiFetchRepoTree)
  const activity = useAsync(pw, apiFetchRepoActivity)
  const now = useNow()
  const narrow = useNarrow()
  const [mode, setMode] = useRestorable<ViewMode>('repos.mode', 'tree')
  const [query, setQuery] = useRestorable('repos.q', '')
  const [showOld, setShowOld] = useRestorable('repos.old', false)
  const [selected, setSelected] = useRestorable<string | null>('repos.sel', null)
  const [hover, setHover] = useState<string | null>(null)
  const [aiBusy, setAiBusy] = useState(false)
  const [aiMsg, setAiMsg] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const getRoot = useCallback(() => root.current, [])
  useScrollRestore('repos', getRoot)

  const view = useMemo(() => (repos.data ? buildTree(repos.data.repos, tree.data?.tree ?? null, tree.data?.overrides ?? [], tree.data?.ai ?? []) : null), [repos.data, tree.data])
  const weeks = activity.data?.status === 'ok' ? activity.data.weeks : null
  const heatOff = activity.data?.status === 'unavailable'
  const effMode: ViewMode = mode === 'heat' && !weeks ? 'recent' : mode
  const focus = hover ?? selected
  const rel = useMemo(() => new Map(focus && view ? relationsOf(focus, view.deps).map((r) => [r.other, r]) : []), [focus, view])
  const degree = useCallback((n: string) => (view ? relationsOf(n, view.deps).length : 0), [view])
  const insights = useMemo(() => (view ? insightsOf(view, weeks) : []), [view, weeks])
  const targets = useMemo(() => moveTargets(tree.data?.tree ?? null), [tree.data])

  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelected(null) }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [setSelected])

  const go = useCallback((n: string) => {
    setSelected(n)
    const target = view?.byName.get(n)
    if (target && view?.domains.find((d) => d.id === target.domain)?.old) setShowOld(true)
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-repo="${CSS.escape(n)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }))
  }, [setSelected, setShowOld, view])

  const save = useCallback(async (name: string, domain: string, sub: string) => {
    if (!pw) return
    await apiSaveRepoOverride(pw, name, { domain, sub, confirmed: true })
    tree.reload()
  }, [pw, tree])

  const runAi = useCallback(async () => {
    if (!pw) return
    setAiBusy(true); setAiMsg(null)
    try {
      const r = await apiRunRepoTreeAi(pw)
      setAiMsg(r.status === 'skipped' ? `沒有執行：${r.reason}` : r.asked === 0 ? '沒有需要 AI 判斷的新倉庫。' : `AI 判斷了 ${r.asked} 個：分好 ${r.classified} 個、放不進 ${r.unplaced} 個${r.remaining > 0 ? `，還剩 ${r.remaining} 個下一輪處理` : ''}。`)
      tree.reload()
    } catch (e) {
      setAiMsg(`AI 分類失敗：${e instanceof Error ? e.message : '未知錯誤'}`)
    } finally { setAiBusy(false) }
  }, [pw, tree])
  const unsortedNew = view ? [...view.byName.values()].filter((v) => v.domain === UNSORTED && v.source === 'none').length : 0
  const aiNew = view ? [...view.byName.values()].filter((v) => v.source === 'ai' && !v.confirmed && v.domain !== UNSORTED).length : 0

  const ctx: CardCtx | null = view ? {
    weeks, auto: view.auto, now, focus, rel, query, selected, degree,
    onHover: setHover, onOpen: (n) => setSelected((s) => (s === n ? null : n)),
    domainTag: effMode === 'tree' ? undefined : (v) => { const d = view.domains.find((x) => x.id === v.domain); return d ? { name: d.name, color: d.color } : null },
  } : null

  let body: ReactNode
  if (!pw) body = <div className="rt-note"><p>倉庫名稱含私有倉庫，登入後才看得到。</p><button type="button" onClick={onRequestUnlock}>登入解鎖</button></div>
  else if (repos.error) body = <div className="rt-note"><p>GitHub 倉庫清單讀不到。</p><button type="button" onClick={repos.reload}>重試</button></div>
  else if (!view || !ctx || tree.loading) body = <p className="rt-muted">讀取中…</p>
  else {
    const toggleOld = () => setShowOld((o) => !o)
    body = (
      <>
        {insights.length > 0 && <div className="rt-insights">{insights.map((i) => <div key={i.title} className="rt-ins"><b>{i.title}</b>{i.text}</div>)}</div>}
        {!tree.data?.available && <p className="rt-warn" role="status">分類樹還沒推送（feed repo-tree），所有倉庫先放在「待分類」。</p>}
        {tree.error && <p className="rt-warn" role="status">分類樹讀取失敗，先只顯示待分類。</p>}
        {tree.data?.available && tree.data.aiEnabled && (unsortedNew > 0 || aiNew > 0 || aiMsg) && (
          <div className="rt-aibar" role="status" data-testid="rt-aibar">
            <span>
              {aiNew > 0 && <>AI 自動分了 {aiNew} 個新倉庫（標「AI 自動」，看過按 ✓ 定案）。</>}
              {unsortedNew > 0 && <>{unsortedNew} 個新倉庫還沒輪到 AI（每 6 小時一輪）。</>}
              {aiMsg && <> {aiMsg}</>}
            </span>
            {unsortedNew > 0 && <button type="button" onClick={() => void runAi()} disabled={aiBusy} data-testid="rt-ai-run">{aiBusy ? 'AI 判斷中…' : '現在請 AI 分類'}</button>}
          </div>
        )}
        {heatOff && <p className="rt-warn" role="status">熱度需要 GitHub token 加 Contents 讀取權限；目前「熱度」排列改用最近更新。</p>}
        {activity.data?.status === 'ok' && activity.data.pending.length > 0 && <p className="rt-muted">GitHub 還在計算 {activity.data.pending.length} 個倉庫的統計，稍後重新整理就會出現。</p>}
        <div className="rt-tools">
          <span className="rt-seg" role="group" aria-label="排列方式">
            {(Object.keys(VIEW_LABEL) as ViewMode[]).map((m) => (
              <button key={m} type="button" aria-pressed={effMode === m} disabled={m === 'heat' && !weeks} onClick={() => setMode(m)} data-testid={`rt-mode-${m}`}>{VIEW_LABEL[m]}</button>
            ))}
          </span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜尋倉庫或問題…" aria-label="搜尋倉庫" />
          <span className="rt-legend">
            {(Object.keys(DEP_TYPE_LABEL) as Array<keyof typeof DEP_TYPE_LABEL>).map((t) => <span key={t}><i style={{ background: `var(--rt-${t})` }} />{DEP_TYPE_LABEL[t]}</span>)}
          </span>
        </div>
        <p className="rt-hint">滑過倉庫：有關聯的倉庫亮框、第二行寫出關係，其他變淡。點倉庫：右側有關聯小圖，點方塊直接跳過去；也能按 ✓ 或換分類。</p>
        <div className="rt-wrap">
          {effMode === 'tree'
            ? (narrow ? <GroupedList view={view} ctx={ctx} showOld={showOld} onToggleOld={toggleOld} /> : <TreeCanvas view={view} ctx={ctx} showOld={showOld} onToggleOld={toggleOld} />)
            : <FlatList view={view} mode={effMode} ctx={ctx} showOld={showOld} onToggleOld={toggleOld} />}
        </div>
      </>
    )
  }

  return (
    <div className="rt-page" ref={root} data-testid="repo-tree-page">
      <div className="rt-head">
        <BackToOrigin fallback={<button type="button" className="nav-back" onClick={() => goBack('')}>← 首頁</button>} />
        <h1>倉庫問題樹</h1>
        <span className="rt-muted">GitHub 倉庫依「要解決什麼問題」分類{repos.data ? `・${repos.data.repos.length} 個` : ''}{tree.data?.generatedAt ? `・分類 ${tree.data.generatedAt}` : ''}</span>
      </div>
      {body}
      {selected && view && (
        <SidePanel name={selected} view={view} weeks={weeks} now={now} targets={targets}
          onClose={() => setSelected(null)} onGo={go} onSave={save} />
      )}
    </div>
  )
}
