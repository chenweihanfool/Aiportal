// 卷宗頁（#dossier／#dossier/<kind>/<名稱>）：首頁＝案件桌（DossierIndex）；案件／人物／物件頁＝hero 現況、最近發生什麼、這案用得到的知識，
// 時間軸、相關人案物與關係圖收在下面。資料來自 /api/hermes-graph、/api/feed/topics、/api/case-status（結案覆寫，後端未上線時當作沒有）、
// /api/search/preview；純邏輯在 dossier.ts 與 dossierDeskModel.ts。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { apiFetchHermesGraph } from './hermesGraphApi'
import { buildIndex, type GraphIndex } from './graphInsights'
import { apiSearchPreview } from './omniSearchApi'
import type { SearchPreview } from './omniSearchModel'
import { MarkdownView } from './MarkdownView'
import { knowledgeHref } from './topicNudges'
import { parseTopics, type Topic } from './knowledgeViewModel'
import {
  DOSSIER_KIND_LABEL, EGO_VIEW, defaultRailEvent, dossierForEvent, dossierHref, dossierRows, dossierSummary, egoGraph,
  railItems, relatedRanked, type DossierKind, type DossierRoute, type RailItem,
} from './dossier'
import { dossierHero, diffDays, topicsForCase, topicsForPerson, type StatusOverrides } from './dossierDeskModel'
import { apiFetchCaseStatus, apiPostCaseStatus } from './caseStatusApi'
import { taipeiDate } from './pushTriggers'
import { DossierIndex } from './DossierIndex'
import { PinButton } from './PinButton'
import { apiFetchInsights } from './insightApi'
import { insightsForPerson } from './insightLinks'
import { RELATION_LABEL, type Insight } from './insightModel'
import './dossier.css'
import { goto } from './navBack'
import { BackToOrigin } from './BackToOrigin'

const go = (hash: string) => { goto(hash) }
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
const API_BASE = import.meta.env.BASE_URL ?? '/'
const agoText = (n: number) => (n <= 0 ? '今天' : `${n} 天前`)

/** feed topics（與知識頁同一支 API）；失敗就當沒有知識可連 */
async function apiFetchTopicList(pw: string): Promise<Topic[]> {
  const r = await fetch(`${API_BASE}api/feed/topics`, { headers: { 'x-admin-password': pw } })
  if (!r.ok) throw new Error('Failed to fetch topics')
  return parseTopics(await r.json())?.topics ?? []
}

type Load = { state: 'loading' } | { state: 'error' } | { state: 'empty' } | { state: 'ok'; index: GraphIndex }

function useGraph(pw: string | null): { load: Load; retry: () => void } {
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!pw) return
    let dead = false
    setLoad({ state: 'loading' })
    apiFetchHermesGraph(pw)
      .then(d => { if (!dead) setLoad(d.available && d.graph ? { state: 'ok', index: buildIndex(d.graph) } : { state: 'empty' }) })
      .catch(() => { if (!dead) setLoad({ state: 'error' }) })
    return () => { dead = true }
  }, [pw, tick])
  return { load, retry: () => setTick(n => n + 1) }
}

/** 選中事件的原文：載入／找不到／失敗的文字沿用舊時間軸 */
function EventBody({ id, pw }: { id: string; pw: string }) {
  const [prev, setPrev] = useState<{ state: 'loading' | 'ok' | 'missing' | 'error'; data: SearchPreview | null }>({ state: 'loading', data: null })
  useEffect(() => {
    const ctl = new AbortController()
    setPrev({ state: 'loading', data: null })
    apiSearchPreview(pw, 'event', id, ctl.signal)
      .then(d => { if (!ctl.signal.aborted) setPrev({ state: d ? 'ok' : 'missing', data: d }) })
      .catch(() => { if (!ctl.signal.aborted) setPrev({ state: 'error', data: null }) })
    return () => ctl.abort()
  }, [pw, id])
  return (
    <div className="dz-rail-text">
      {prev.state === 'loading' && '讀取中…'}
      {prev.state === 'missing' && '找不到這件事件的原文。'}
      {prev.state === 'error' && '原文讀取失敗。'}
      {prev.state === 'ok' && prev.data && (prev.data.bodyMd ? <MarkdownView text={prev.data.bodyMd} /> : <span>{prev.data.one || prev.data.title}</span>)}
    </div>
  )
}

/** 時間軸某天的日記：點了在該處內聯展開；404 顯示「那天沒有日記」 */
function DiaryPeek({ date, pw }: { date: string; pw: string }) {
  const [open, setOpen] = useState(false)
  const [prev, setPrev] = useState<{ state: 'loading' | 'ok' | 'missing' | 'error'; data: SearchPreview | null }>({ state: 'loading', data: null })
  useEffect(() => {
    if (!open) return
    const ctl = new AbortController()
    setPrev({ state: 'loading', data: null })
    apiSearchPreview(pw, 'diary', date, ctl.signal)
      .then(d => { if (!ctl.signal.aborted) setPrev({ state: d ? 'ok' : 'missing', data: d }) })
      .catch(() => { if (!ctl.signal.aborted) setPrev({ state: 'error', data: null }) })
    return () => ctl.abort()
  }, [open, pw, date])
  return (
    <>
      <button type="button" className="dz-diary-btn" aria-expanded={open} onClick={() => setOpen(o => !o)}>看當天日記</button>
      {open && (
        <div className="dz-diary" role="status">
          {prev.state === 'loading' && '讀取中…'}
          {prev.state === 'missing' && '那天沒有日記'}
          {prev.state === 'error' && '日記讀取失敗。'}
          {prev.state === 'ok' && prev.data && (prev.data.bodyMd ? <MarkdownView text={prev.data.bodyMd} /> : <span>{prev.data.one || prev.data.title}</span>)}
        </div>
      )}
    </>
  )
}

function Dossier({ index, kind, name, pw, topicList, overrides, today }: {
  index: GraphIndex; kind: DossierKind; name: string; pw: string; topicList: Topic[]; overrides: StatusOverrides; today: string
}) {
  const sum = useMemo(() => dossierSummary(index, kind, name), [index, kind, name])
  const hero = useMemo(() => dossierHero(index, kind, name, overrides, today), [index, kind, name, overrides, today])
  const rows = useMemo(() => dossierRows(index, kind, name), [index, kind, name])
  const items = useMemo(() => railItems(rows), [rows])
  const events = useMemo(() => items.filter((it): it is Extract<RailItem, { type: 'event' }> => it.type === 'event'), [items])
  const related = useMemo(() => relatedRanked(index, kind, name, 7), [index, kind, name])
  const ego = useMemo(() => egoGraph(index, kind, name, 12), [index, kind, name])
  const useful = useMemo(
    () => (kind === 'case' ? topicsForCase(topicList, name, 5) : kind === 'person' ? topicsForPerson(index, topicList, name, 5) : []),
    [index, topicList, kind, name],
  )
  const [selId, setSelId] = useState<string | null>(null)
  const [showRail, setShowRail] = useState(false)
  const [openRecent, setOpenRecent] = useState<string | null>(null)
  useEffect(() => { setSelId(defaultRailEvent(rows)); setShowRail(false); setOpenRecent(null) }, [rows])
  const found = events.findIndex(e => e.row.id === selId)
  const cur = found >= 0 ? found : events.length - 1
  const active = cur >= 0 ? events[cur] : null
  const railRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const rail = railRef.current
    const btn = rail?.querySelector<HTMLElement>('[aria-current="step"]')
    if (!rail || !btn) return
    const left = btn.offsetLeft - rail.clientWidth / 2 + btn.clientWidth / 2
    if (typeof rail.scrollTo === 'function') rail.scrollTo({ left, behavior: 'smooth' })
    else rail.scrollLeft = left
  }, [active?.row.id, kind, name, showRail])
  const activeId = active?.row.id ?? null
  useEffect(() => {
    if (events.length === 0 || !showRail) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      const tg = e.target as HTMLElement | null
      if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable)) return
      const i = events.findIndex(x => x.row.id === activeId)
      if (i < 0) return
      if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); setSelId(events[i - 1].row.id) }
      else if (e.key === 'ArrowRight' && i < events.length - 1) { e.preventDefault(); setSelId(events[i + 1].row.id) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [events, activeId, showRail])
  const pick = (i: number) => { const e = events[i]; if (e) setSelId(e.row.id) }
  const [learned, setLearned] = useState<Insight[]>([])
  useEffect(() => {
    setLearned([])
    if (kind !== 'person' || !pw) return
    let dead = false
    apiFetchInsights(pw).then(d => { if (!dead) setLearned(insightsForPerson(d, name)) }, () => { /* 讀不到就不顯示 */ })
    return () => { dead = true }
  }, [kind, name, pw])
  if (!sum) {
    return <p className="dz-note">找不到「{name}」的卷宗。<a className="dz-link" href="#dossier">看案件桌</a></p>
  }
  const maxShared = Math.max(...related.map(r => r.shared), 1)
  const maxW = Math.max(...ego.edges.map(e => e.weight), 1)
  const maxWeek = Math.max(...hero.weeks, 1)
  const stat = (v: string | number, label: string) => <div><b>{v}</b>{label}</div>
  const lead = hero.daysAgo === null ? '還沒有帶日期的事件' : `${agoText(hero.daysAgo)}有動靜`
  const usefulTitle = kind === 'person' ? '這人相關的知識' : '這案用得到'
  return (
    <>
      <header className="dz-hero">
        <span className="dz-chip">{kind === 'case' ? (hero.closed ? '已結案' : '進行中') : sum.kindLabel}　·　{lead}</span>
        <h1 className="dz-hero-h1">{sum.title}</h1>
        <p className="dz-say">{hero.now}</p>
        <div className="dz-hstats">
          {stat(hero.events, '事件')}{stat(hero.people, '相關人')}{stat(hero.lastDate ? hero.lastDate.slice(5) : '—', '最近')}
        </div>
        <div className="dz-pinrow">
          <PinButton pw={pw} target={{ targetKind: kind, targetId: name, title: name, href: dossierHref(kind, name) }} />
        </div>
      </header>
      <div className={`dz-two${kind === 'object' ? ' dz-one' : ''}`}>
        <section className="dz-card" aria-label="最近發生了什麼">
          <h2 className="dz-h2 dz-h2-first">最近發生了什麼</h2>
          {hero.recent.length === 0 ? <p className="dz-note">還沒有事件。</p> : (
            <ul className="dz-story">
              {hero.recent.map(r => (
                <li key={r.id}>
                  <time>{r.date ? r.date.slice(5) : '—'}</time>
                  <div>
                    <button type="button" className="dz-story-t" aria-expanded={openRecent === r.id}
                      onClick={() => setOpenRecent(o => (o === r.id ? null : r.id))}>{r.title}</button>
                    {openRecent === r.id && <div className="dz-story-body"><EventBody pw={pw} id={r.id} /></div>}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="dz-muted dz-tl-label">全程節奏（每週事件數）</p>
          <div className="dz-tl" aria-hidden>
            {hero.weeks.map((n, i) => (
              <i key={i} className={i >= hero.weeks.length - 3 ? 'dz-h' : undefined} style={{ height: `${Math.round((n / maxWeek) * 100)}%` }} />
            ))}
          </div>
          {events.length > 0 && (
            <button type="button" className="dz-btn dz-more" aria-expanded={showRail} onClick={() => setShowRail(v => !v)}>
              {showRail ? '收起完整時間軸' : `看完整時間軸（${events.length} 件）→`}
            </button>
          )}
        </section>
        {kind !== 'object' && (
          <div>
            <section className="dz-card" aria-label={usefulTitle}>
              <h2 className="dz-h2 dz-h2-first">{usefulTitle}</h2>
              {useful.length === 0 ? <p className="dz-note">{kind === 'person' ? '還沒有對到這個人的知識' : '還沒有對到這案的知識'}</p> : useful.map(({ topic: t }) => {
                const fresh = t.updated !== null && diffDays(today, t.updated) >= 0 && diffDays(today, t.updated) <= 14
                const sub = [t.why, fresh && t.updated ? `${t.updated.slice(5)} 剛更新` : ''].filter(Boolean).join(' · ')
                return (
                  <a key={t.id} className="dz-kcard" href={knowledgeHref(t.id)}>
                    <b>{t.name}</b>
                    {sub && <p>{sub}</p>}
                  </a>
                )
              })}
            </section>
            {hero.collaborators.length > 0 && (
              <section className="dz-card" aria-label="一起做事的人">
                <h2 className="dz-h2 dz-h2-first">一起做事的人</h2>
                <p className="dz-people">
                  {hero.collaborators.map((p, i) => (
                    <span key={p}>{i > 0 && ' · '}<a className="dz-link" href={dossierHref('person', p)}>{p}</a></span>
                  ))}
                </p>
              </section>
            )}
          </div>
        )}
      </div>
      {showRail && (
        <section className="dz-card" aria-label="時間軸">
          <h2>時間軸</h2>
          <div className="dz-rail" ref={railRef}>
            {items.map(it => it.type === 'month' ? (
              <span className="dz-rail-month" key={`m:${it.ym}`}>{it.ym}</span>
            ) : (
              <button key={it.row.id} type="button" className={`dz-rail-ev${it.row.id === activeId ? ' dz-cur' : ''}`}
                aria-current={it.row.id === activeId ? 'step' : undefined} title={it.row.title}
                onClick={() => setSelId(it.row.id)}>
                <span className="dz-rail-dot" aria-hidden />
                <time className="dz-rail-date">{it.row.date ? it.row.date.slice(5) : '日期不明'}</time>
                <span className="dz-rail-title">{clip(it.row.title, 14)}</span>
              </button>
            ))}
          </div>
          {active && (
            <div className="dz-rail-body">
              <div className="dz-rail-head">
                <h3 className="dz-rail-h">{active.row.date || '日期不明'}｜{active.row.title}</h3>
                <div className="dz-rail-nav">
                  <button type="button" disabled={cur <= 0} onClick={() => pick(cur - 1)}>← 上一件</button>
                  <button type="button" disabled={cur >= events.length - 1} onClick={() => pick(cur + 1)}>下一件 →</button>
                </div>
              </div>
              <EventBody pw={pw} id={active.row.id} />
              {active.diary && <DiaryPeek key={active.row.id} date={active.row.date} pw={pw} />}
            </div>
          )}
        </section>
      )}
      <details className="dz-rel">
        <summary>關係</summary>
        <div className="dz-cols">
          {kind === 'person' && learned.length > 0 && (
            <section className="dz-card" aria-label="從他身上學到的心得" data-testid="dossier-insights">
              <h2>從他身上學到的心得</h2>
              <ul className="dz-ins">
                {learned.map(i => (
                  <li key={i.id}>
                    <a className="dz-ins-row" href={'#insight/' + encodeURIComponent(i.id)}>
                      <span className="dz-ins-d">{i.date}<span className={`it-rel it-rel-${i.relation}`}>{RELATION_LABEL[i.relation]}</span></span>
                      <span className="dz-ins-t">{i.text}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="dz-card" aria-label="相關的人案物">
            <h2>相關的人／案／物</h2>
            {related.length === 0 ? <p className="dz-note">沒有共同事件的對象。</p> : (
              <ul className="dz-bars">
                {related.map(r => (
                  <li key={`${r.kind}:${r.name}`}>
                    <a className="dz-row" href={dossierHref(r.kind, r.name)}>
                      <span className="dz-row-name">{r.name}<small>{DOSSIER_KIND_LABEL[r.kind]}</small></span>
                      <span className="dz-bar" aria-hidden><i style={{ width: `${Math.round((r.shared / maxShared) * 100)}%` }} /></span>
                      <span className="dz-num">{r.shared}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="dz-card" aria-label="關係圖">
            <h2>關係圖</h2>
            {ego.nodes.length === 0 ? <p className="dz-note">沒有可畫的關係。</p> : (
              <svg className="dz-ego" viewBox={`0 0 ${EGO_VIEW.w} ${EGO_VIEW.h}`} role="group" aria-label={`${name} 的一層關係圖`}>
                {ego.edges.map(e => {
                  const n = ego.nodes[e.to]
                  const w = maxW === 1 ? 1 : 1 + ((e.weight - 1) / (maxW - 1)) * 3
                  return <line key={e.to} x1={ego.center.x} y1={ego.center.y} x2={n.x} y2={n.y} strokeWidth={w} />
                })}
                <g className="dz-node dz-center">
                  <title>{name}</title>
                  <circle cx={ego.center.x} cy={ego.center.y} r={26} />
                  <text x={ego.center.x} y={ego.center.y + 4}>{clip(name, 5)}</text>
                </g>
                {ego.nodes.map(n => (
                  <g key={`${n.kind}:${n.name}`} className="dz-node" tabIndex={0} role="link" aria-label={`${n.name}，共同事件 ${n.shared}`}
                    onClick={() => go(dossierHref(n.kind, n.name))}
                    onKeyDown={e => { if (e.key === 'Enter') go(dossierHref(n.kind, n.name)) }}>
                    <title>{`${n.name}（${DOSSIER_KIND_LABEL[n.kind]}，共同事件 ${n.shared}）`}</title>
                    <circle cx={n.x} cy={n.y} r={16} />
                    <text x={n.x} y={n.y + 30}>{clip(n.name, 7)}</text>
                  </g>
                ))}
              </svg>
            )}
          </section>
        </div>
      </details>
    </>
  )
}

export function DossierView({ unlockedPassword, route, onRequestUnlock }: {
  unlockedPassword: string | null
  route: Exclude<DossierRoute, null>
  onRequestUnlock: () => void
}) {
  const { load, retry } = useGraph(unlockedPassword)
  const today = useMemo(() => taipeiDate(Date.now()), [])
  const [topicList, setTopicList] = useState<Topic[]>([])
  const [overrides, setOverrides] = useState<StatusOverrides>(() => new Map())
  const [keptAt, setKeptAt] = useState<ReadonlyMap<string, string>>(() => new Map())
  // case-status API 還沒上線（404／網路錯）＝ off：冷掉清單照列，但不顯示結案按鈕
  const [statusApi, setStatusApi] = useState<'unknown' | 'on' | 'off'>('unknown')
  // graph、topics、case-status 各發一次，首頁與案件頁共用
  useEffect(() => {
    if (!unlockedPassword) return
    let dead = false
    apiFetchTopicList(unlockedPassword).then(t => { if (!dead) setTopicList(t) }).catch(() => { /* 沒有就不顯示用得到的知識 */ })
    apiFetchCaseStatus(unlockedPassword)
      .then(rows => {
        if (dead) return
        setOverrides(new Map(rows.map(r => [r.caseName, r.status] as const)))
        setKeptAt(new Map(rows.filter(r => r.status === 'active').map(r => [r.caseName, taipeiDate(Date.parse(r.createdAt))] as const)))
        setStatusApi('on')
      })
      .catch(() => { if (!dead) setStatusApi('off') })
    return () => { dead = true }
  }, [unlockedPassword])
  const setStatus = useCallback(async (caseName: string, status: 'closed' | 'active') => {
    if (!unlockedPassword) throw new Error('locked')
    await apiPostCaseStatus(unlockedPassword, caseName, status)
    setOverrides(m => new Map(m).set(caseName, status))
    if (status === 'active') setKeptAt(m => new Map(m).set(caseName, today))
  }, [unlockedPassword, today])
  // 事件網址：圖譜載入後換成該事件的卷宗（案件優先、其次參與者）；換不掉就退回索引。
  const resolved = useMemo(
    () => (route !== 'index' && route.kind === 'event' && load.state === 'ok' ? dossierForEvent(load.index, route.id) : null),
    [route, load],
  )
  useEffect(() => {
    if (route === 'index' || route.kind !== 'event' || load.state !== 'ok') return
    const target = resolved ? dossierHref(resolved.kind, resolved.name) : '#dossier'
    try { window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + target) } catch { /* 取不到 history 就維持原網址 */ }
  }, [route, load.state, resolved])
  const shown = route === 'index' ? 'index' : route.kind === 'event' ? resolved : route
  return (
    <div className="dz-page">
      <div className="dz-wrap">
        <nav className="dz-nav" aria-label="卷宗導覽">
          <BackToOrigin fallback={<a href="#" onClick={e => { e.preventDefault(); go('') }}>← 回首頁</a>} />
          <a href="#dossier">案件桌</a>
        </nav>
        {!unlockedPassword ? (
          <div className="dz-card">
            <p className="dz-note">需要登入才能看卷宗</p>
            <button type="button" className="dz-btn" onClick={onRequestUnlock}>登入</button>
          </div>
        ) : load.state === 'loading' ? <p className="dz-note">讀取中…</p>
        : load.state === 'error' ? (
          <div className="dz-card"><p className="dz-note">圖譜讀取失敗。</p><button type="button" className="dz-btn" onClick={retry}>重試</button></div>
        ) : load.state === 'empty' ? (
          <div className="dz-card"><p className="dz-note">圖譜還沒有資料。</p><button type="button" className="dz-btn" onClick={retry}>重試</button></div>
        ) : shown === 'index' ? (
          <DossierIndex index={load.index} topics={topicList} overrides={overrides} keptAt={keptAt} today={today}
            onSetStatus={statusApi === 'on' ? setStatus : undefined} />
        ) : shown === null ? (
          <div className="dz-card"><p className="dz-note">找不到這件事件的卷宗。<a className="dz-link" href="#dossier">看案件桌</a></p></div>
        ) : (
          <Dossier index={load.index} kind={shown.kind} name={shown.name} pw={unlockedPassword}
            topicList={topicList} overrides={overrides} today={today} />
        )}
      </div>
    </div>
  )
}
