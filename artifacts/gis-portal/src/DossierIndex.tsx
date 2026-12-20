// 卷宗首頁「案件桌」（#dossier）：自上次來、這週在動的案子、系統摺疊、冷掉了、搜尋。
// 純呈現；資料由 DossierView 傳入，排序與統計都在 dossierDeskModel.ts。
import { useEffect, useMemo, useState } from 'react'
import type { GraphIndex } from './graphInsights'
import type { Topic } from './knowledgeViewModel'
import { DOSSIER_KIND_LABEL, dossierHref } from './dossier'
import { buildDesk, searchDesk, type CaseDomain, type DeskCard, type StatusOverrides } from './dossierDeskModel'
import { knowledgeHref } from './topicNudges'

const LAST_VISIT_KEY = 'dz.lastVisit'
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const STAY_WRITE_MS = 30_000

function readLastVisit(): string | null {
  try {
    const v = window.localStorage.getItem(LAST_VISIT_KEY)
    return v && DATE_RE.test(v) ? v : null
  } catch { return null }
}
function writeLastVisit(day: string) {
  try { window.localStorage.setItem(LAST_VISIT_KEY, day) } catch { /* 無痕模式：不記 */ }
}

const DOMAIN_LABEL: Record<CaseDomain, string> = { work: '公務', life: '生活', system: '系統' }
const mmdd = (d: string) => d.slice(5)
const agoText = (n: number) => (n <= 0 ? '今天' : `${n} 天前`)

function Spark({ weeks }: { weeks: number[] }) {
  const max = Math.max(...weeks, 1)
  return (
    <span className="dz-spark" aria-hidden>
      {weeks.map((n, i) => (
        <i key={i} className={i >= weeks.length - 3 ? 'dz-h' : undefined} style={{ height: `${Math.round((n / max) * 100)}%` }} />
      ))}
    </span>
  )
}

function CaseCard({ c, reopened }: { c: DeskCard; reopened?: boolean }) {
  return (
    <article className={`dz-case${c.domain === 'life' ? ' dz-life' : ''}`}>
      {reopened
        ? <span className="dz-stamp dz-warn">已結案但又有動靜</span>
        : c.newCount > 0 ? <span className="dz-stamp">{c.newCount} 件新</span> : <span className="dz-stamp dz-g">追蹤中</span>}
      <div className="dz-case-top">
        <h3><a className="dz-case-link" href={dossierHref('case', c.name)}>{c.name}</a></h3>
        {c.domain && <span className={`dz-chip${c.domain === 'life' ? ' dz-chip-life' : ''}`}>{DOMAIN_LABEL[c.domain]}</span>}
      </div>
      <p className="dz-now">{c.now}</p>
      <div className="dz-meta">
        <span className="dz-muted"><span className="dz-dot" aria-hidden />{agoText(c.daysAgo)}　共 {c.total} 件</span>
        <Spark weeks={c.weeks} />
      </div>
      {c.topics.length > 0 && (
        <div className="dz-use">用得到的知識{c.topics.map(t => <a key={t.id} href={knowledgeHref(t.id)}>{t.name}</a>)}</div>
      )}
    </article>
  )
}

type ColdRowData = { name: string; lastDate: string; total: number }
type Pending = 'closed' | 'active' | null

function ColdRow({ row, canAct, final, onAct }: {
  row: ColdRowData; canAct: boolean; final: Pending
  onAct: (status: 'closed' | 'active') => Promise<void>
}) {
  const [pending, setPending] = useState<Pending>(null)
  const [err, setErr] = useState(false)
  const shown = final ?? pending
  const act = (status: 'closed' | 'active') => {
    if (shown) return
    setErr(false)
    setPending(status)
    onAct(status).catch(() => { setPending(null); setErr(true) })
  }
  return (
    <div className="dz-cold" style={shown ? { opacity: 0.25 } : undefined}>
      <span className="dz-cold-nm">
        <a className="dz-link" href={dossierHref('case', row.name)}>{row.name}</a>
        <span className="dz-muted"> · 最後 {row.lastDate} · {row.total} 件</span>
        {err && <span className="dz-cold-err" role="alert">　沒存到，再試一次</span>}
      </span>
      {canAct && (
        <>
          <button type="button" className={`dz-sbtn${shown === 'closed' ? ' dz-ok' : ''}`} disabled={!!shown} onClick={() => act('closed')}>
            {shown === 'closed' ? '已結案 ✓' : '結案'}
          </button>
          <button type="button" className={`dz-sbtn${shown === 'active' ? ' dz-ok' : ''}`} disabled={!!shown} onClick={() => act('active')}>
            {shown === 'active' ? '保留 ✓' : '還在跑'}
          </button>
        </>
      )}
    </div>
  )
}

export function DossierIndex({ index, topics, overrides, keptAt, today, onSetStatus }: {
  index: GraphIndex
  topics: Topic[]
  overrides: StatusOverrides
  /** 案名 → 最近按「還在跑」的日期（冷掉從它起算） */
  keptAt?: ReadonlyMap<string, string>
  /** 台北今天 YYYY-MM-DD */
  today: string
  /** 案件狀態 API 可用時才給；失敗要 throw */
  onSetStatus?: (caseName: string, status: 'closed' | 'active') => Promise<void>
}) {
  // 進頁讀一次，固定當 baseline；離開首頁或停留滿 30 秒才寫入 today，避免一進來就歸零
  const [lastVisit] = useState<string | null>(() => readLastVisit())
  useEffect(() => {
    const write = () => writeLastVisit(today)
    const t = window.setTimeout(write, STAY_WRITE_MS)
    window.addEventListener('pagehide', write)
    return () => { window.clearTimeout(t); window.removeEventListener('pagehide', write); write() }
  }, [today])

  const desk = useMemo(() => buildDesk(index, topics, { today, lastVisit, overrides, keptAt }), [index, topics, today, lastVisit, overrides, keptAt])
  const [q, setQ] = useState('')
  const found = useMemo(() => searchDesk(index, q), [index, q])
  const searching = q.trim() !== ''

  // 按過結案／還在跑的列留在原位淡出（不因覆寫更新而消失）
  const [done, setDone] = useState<Map<string, { row: ColdRowData; status: 'closed' | 'active' }>>(new Map())
  const coldRows = useMemo(() => {
    const names = new Set(desk.cold.map(r => r.name))
    const extra = [...done.values()].map(d => d.row).filter(r => !names.has(r.name))
    return [...desk.cold, ...extra].sort((a, b) => b.lastDate.localeCompare(a.lastDate) || a.name.localeCompare(b.name))
  }, [desk.cold, done])

  const s = desk.since
  const empty = desk.moving.length === 0 && desk.system.length === 0 && desk.reopened.length === 0
  if (index.caseEvents.size === 0 && index.personEvents.size === 0) return <p className="dz-note">圖譜裡還沒有可看的卷宗。</p>

  return (
    <div className="dz-desk">
      <h1 className="dz-h1">案件桌</h1>
      <div className="dz-since">
        <span className="dz-big">{s.activeCases}</span>
        <span>
          {s.firstVisit ? '這是第一次，以近 14 天計：' : `你上次來（${mmdd(s.baseline)}）之後：`}
          {s.activeCases} 個案子有新動靜，共 <b>{s.newEvents}</b> 件新事件
          {s.coldCount > 0 && <>；<b>{s.coldCount}</b> 個案子冷掉超過 60 天{onSetStatus ? '，要不要結案？' : ''}</>}
        </span>
      </div>

      <input className="dz-search" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="搜尋案件或人名" aria-label="搜尋案件或人名" />

      {searching ? (
        <section aria-label="搜尋結果">
          {found.length === 0 ? <p className="dz-note">找不到符合「{q.trim()}」的案件或人物。</p> : (
            <ul className="dz-found">
              {found.map(r => (
                <li key={`${r.kind}:${r.name}`}>
                  <a className="dz-row" href={dossierHref(r.kind, r.name)}>
                    <span className="dz-row-name">{r.name}<small>{DOSSIER_KIND_LABEL[r.kind]}</small></span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <>
          {desk.reopened.length > 0 && (
            <section aria-label="已結案但又有動靜">
              <h2 className="dz-h2">已結案但又有動靜</h2>
              <div className="dz-grid">{desk.reopened.map(c => <CaseCard key={c.name} c={c} reopened />)}</div>
            </section>
          )}
          {desk.moving.length > 0 && (
            <section aria-label="這週在動的">
              <h2 className="dz-h2">這週在動的</h2>
              <div className="dz-grid">{desk.moving.map(c => <CaseCard key={c.name} c={c} />)}</div>
            </section>
          )}
          {desk.system.length > 0 && (
            <details className="dz-sys">
              <summary>系統（{desk.system.length}）</summary>
              <div className="dz-grid">{desk.system.map(c => <CaseCard key={c.name} c={c} />)}</div>
            </details>
          )}
          {empty && desk.fallback.length > 0 && (
            <section aria-label="最近有紀錄的案件">
              <p className="dz-note">最近 30 天沒有案件在動，這是最近有紀錄的 5 個：</p>
              <div className="dz-grid">{desk.fallback.map(c => <CaseCard key={c.name} c={c} />)}</div>
            </section>
          )}
          {empty && desk.fallback.length === 0 && <p className="dz-note">還沒有帶日期的案件事件。</p>}
          {coldRows.length > 0 && (
            <section aria-label="冷掉了">
              <h2 className="dz-h2">冷掉了（還標進行中，但超過 60 天沒動）</h2>
              <div className="dz-card dz-coldbox">
                {coldRows.map(r => (
                  <ColdRow key={r.name} row={r} canAct={!!onSetStatus} final={done.get(r.name)?.status ?? null}
                    onAct={async status => {
                      await onSetStatus!(r.name, status)
                      setDone(m => new Map(m).set(r.name, { row: r, status }))
                    }} />
                ))}
              </div>
              {desk.coldAll > desk.cold.length && <p className="dz-note">共 {desk.coldAll} 個，這裡先列最近的 {desk.cold.length} 個。</p>}
              {onSetStatus && <p className="dz-note">按一下就有反應：結案的案子不再列在「這週在動的」，卷宗與搜尋照常看得到。</p>}
            </section>
          )}
        </>
      )}
    </div>
  )
}
