import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAsync } from './homeHooks'
import { BackToOrigin } from './BackToOrigin'
import { goBack, useRestorable, useScrollRestore } from './navBack'
import { useLifeViews } from './LifeViews'
import { apiFetchClaimVerdicts, apiFetchThought, apiPostClaimVerdict } from './thoughtApi'
import {
  AUDIENCES, AUDIENCE_LABEL, OUTCOME_LABEL, barWidths, claimStates, effortFinding, ideasOfOrigin, monthBars, originFinding, repoFindings,
  type ClaimVerdict, type OriginKey, type ThoughtPayload, type ThoughtStat,
} from './thoughtModel'

// 思想脈絡（#thought，4.12.0）：想法從哪來、哪些會落地、怎麼思考、對外留下什麼、傳遞出的思想。資料由 kb-pipeline 每週整理（feed thought-context）。
// 統計全來自 payload，前端不重算。只有 ⑤ 的候選句能 ✓／✕，存到 API（只新增，同一句以最後一筆為準）。樣式 th- 前綴在 portal.css。

const SECS = [
  { id: 's1', label: '① 想法從哪來' }, { id: 's2', label: '② 哪些會落地' }, { id: 's3', label: '③ 怎麼思考' },
  { id: 's4', label: '④ 對外留下什麼' }, { id: 's5', label: '⑤ 傳遞出的思想' },
] as const

// useAsync 把 null 當「還在讀」，所以包一層：{ p: null } 才是「讀完了、沒有資料」
const fetchThought = (pw: string) => apiFetchThought(pw).then((p) => ({ p }))

const colorOf = (k: OriginKey): string => `var(--th-${k === '?' ? 'u' : k})`
const pctOf = (a: number, b: number): number => (b > 0 ? Math.round((a * 100) / b) : 0)

function Bar({ st, h }: { st: Pick<ThoughtStat, 'total' | 'land' | 'drop' | 'open'>; h?: number }) {
  const w = barWidths(st)
  return (
    <span className="th-bar" style={h ? { height: h } : undefined} aria-hidden>
      <i style={{ width: `${w.land}%`, background: 'var(--th-land)' }} /><i style={{ width: `${w.open}%`, background: 'var(--th-open)' }} /><i style={{ width: `${w.drop}%`, background: 'var(--th-drop)' }} />
    </span>
  )
}

function Sec({ id, title, ai, desc, children }: { id: string; title: string; ai?: string; desc: string; children: React.ReactNode }) {
  return (
    <section id={`th-${id}`} className="th-sec" data-testid={`th-sec-${id}`} aria-labelledby={`th-h-${id}`}>
      <h2 id={`th-h-${id}`} className="th-h2">{title}{ai && <span className="th-ai">{ai}</span>}</h2>
      <p className="th-d">{desc}</p>
      {children}
    </section>
  )
}

function Origins({ p }: { p: ThoughtPayload }) {
  const [open, setOpen] = useState<OriginKey | null>(null)
  const { bars, max } = useMemo(() => monthBars(p.months), [p.months])
  const nameOf = (k: OriginKey) => (k === '?' ? '未歸類' : p.sources.find((x) => x.k === k)?.name ?? k)
  const cards = p.sources.map((s) => ({ s, st: p.byOrigin.find((r) => r.k === s.k) ?? { total: 0, land: 0, drop: 0, open: 0, rate: 0 } }))
  const listed = open ? ideasOfOrigin(p.ideas, open) : []
  return (
    <>
      <div className="th-card">
        <div className="th-months" data-testid="th-months">
          {bars.map((b) => (
            <div key={b.m} className="th-mcol" data-m={b.m}>
              {b.segs.map((g) => <i key={g.k} style={{ height: `${(g.n * 100) / max}%`, background: colorOf(g.k) }} title={`${nameOf(g.k)} ${g.n}`} />)}
              <b>{b.total}</b>
            </div>
          ))}
        </div>
        <div className="th-mlab">{bars.map((b) => <span key={b.m}>{b.label}</span>)}</div>
        <div className="th-leg">{p.sources.map((s) => <span key={s.k} style={{ ['--c' as string]: colorOf(s.k) }}>{s.name}</span>)}</div>
      </div>
      <div className="th-grid th-g3" style={{ marginTop: 14 }}>
        {cards.map(({ s, st }) => (
          <button key={s.k} type="button" className={`th-card th-src${open === s.k ? ' th-on' : ''}`} style={{ ['--c' as string]: colorOf(s.k) }}
            aria-expanded={open === s.k} data-testid="th-src-card" data-k={s.k} onClick={() => setOpen(open === s.k ? null : s.k)}>
            <span className="th-src-h"><b>{s.name}</b><small>{st.total} 則・落地 {st.rate}%</small></span>
            <span className="th-dd">{s.d}</span>
            <Bar st={st} />
          </button>
        ))}
      </div>
      {open && (
        <div className="th-card th-list" data-testid="th-src-list" data-k={open}>
          <p className="th-list-h"><b>{nameOf(open)}</b>・{listed.length} 則（新到舊）</p>
          {listed.length === 0 && <p className="th-note">這一類目前沒有想法。</p>}
          {listed.map((i) => (
            <div key={i.id} className="th-it" data-testid="th-src-item">
              <time>{i.born}</time><span>{i.t}</span><span className={`th-pill th-${i.b}`}>{OUTCOME_LABEL[i.b]}</span>
              {i.w && <span className="th-w">{i.w}</span>}
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function Lands({ p }: { p: ThoughtPayload }) {
  const k = p.kpi
  const f1 = originFinding(p), f2 = effortFinding(p)
  const nameOf = (x: OriginKey) => (x === '?' ? '未歸類' : p.sources.find((s) => s.k === x)?.name ?? x)
  const origins = [...p.byOrigin].sort((a, b) => b.rate - a.rate)
  const ideaById = new Map(p.ideas.map((i) => [i.id, i]))
  return (
    <>
      <div className="th-kpis" data-testid="th-kpi">
        <div className="th-card th-kpi"><b>{k.ideas}</b><span>{p.trackSince.slice(5).replace('-', '/')} 之後的新想法</span></div>
        <div className="th-card th-kpi"><b>{k.land}</b><span>已落地（{pctOf(k.land, k.ideas)}%）</span></div>
        <div className="th-card th-kpi"><b>{k.medianDays} 天</b><span>從冒出到落地的中位數</span></div>
        <div className="th-card th-kpi"><b>{k.sameDay}</b><span>當天就做完（5 天內 {k.within5Pct}%）</span></div>
      </div>
      <div className="th-grid th-g2">
        <div className="th-card"><b>依來源：落地／放下</b>
          <div data-testid="th-by-origin">{origins.map((r) => (
            <div key={r.k} className="th-row"><span>{nameOf(r.k)}</span><Bar st={r} h={14} /><em>{r.land}／{r.drop}</em></div>
          ))}</div>
          {f1 && <p className="th-find">{f1}</p>}
        </div>
        <div className="th-card"><b>依你自己估的費力度（1 輕～5 重）</b>
          <div data-testid="th-by-effort">{[...p.byEffort].sort((a, b) => a.e - b.e).map((r) => (
            <div key={r.e} className="th-row"><span>費力 {r.e}</span><Bar st={r} h={14} /><em>{r.land}／{r.drop}</em></div>
          ))}</div>
          {f2 && <p className="th-find">{f2}</p>}
        </div>
      </div>
      {p.returns.length > 0 && (
        <div className="th-card" style={{ marginTop: 14 }} data-testid="th-returns">
          <b>反覆回來的想法</b>
          <p className="th-note">同一個念頭換了說法再出現，看得出哪些放不下，以及最後是什麼讓它動起來。</p>
          {p.returns.map((r) => (
            <div key={r.name} className="th-ret">
              <b>{r.name}</b>
              <div className="th-chain">
                {r.chain.map((id, i) => { const it = ideaById.get(id); return it ? (
                  <span key={id} className="th-chain-i">{i > 0 && <span className="th-ar">→</span>}<span className={`th-n th-${it.b}`}><time>{it.born}・{OUTCOME_LABEL[it.b]}</time>{it.t}</span></span>
                ) : null })}
              </div>
              <p className="th-note">{r.note}</p>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function Moves({ p }: { p: ThoughtPayload }) {
  if (p.moves.length === 0) return <p className="th-note" data-testid="th-moves-empty">這一段還沒有整理出來。</p>
  return (
    <div className="th-grid th-g2" data-testid="th-moves">
      {p.moves.map((m) => (
        <div key={m.k} className="th-card th-mv" data-testid="th-move">
          <h3>{m.k}</h3><p>{m.d}</p>
          {m.q.map((q, i) => <q key={i}><time>{q.date}</time>「{q.text}」</q>)}
        </div>
      ))}
    </div>
  )
}

function Outside({ p }: { p: ThoughtPayload }) {
  const repos = [...p.repos].sort((a, b) => (a.date < b.date ? -1 : 1))
  const finds = repoFindings(p.repos)
  return (
    <div className="th-grid th-g2">
      <div className="th-card">
        <div className="th-leg">{AUDIENCES.map((a) => <span key={a} style={{ ['--c' as string]: `var(--th-to-${a})` }}>{AUDIENCE_LABEL[a]}</span>)}</div>
        <div className="th-tl" data-testid="th-repos">
          {repos.length === 0 && <p className="th-note">還沒有公開作品。</p>}
          {repos.map((r) => (
            <div key={r.name} className="th-rp" data-testid="th-repo" style={{ ['--c' as string]: `var(--th-to-${r.to})` }}>
              <time>{r.date}</time><code>{r.name}</code><br /><span>{r.d}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="th-card" data-testid="th-repo-finds">
        <b>看得出來的事</b>
        {finds.length === 0 ? <p className="th-note">還沒有可以歸納的公開作品。</p> : finds.map((f) => <p key={f} className="th-find">{f}</p>)}
      </div>
    </div>
  )
}

type Sent = 'sending' | 'fail'

function Message({ p, pw, onJump }: { p: ThoughtPayload; pw: string; onJump: (id: string) => void }) {
  const lv = useLifeViews(pw)
  const verdicts = useAsync(pw, apiFetchClaimVerdicts)
  const [local, setLocal] = useState<ReadonlyMap<string, ClaimVerdict>>(new Map())
  const [sent, setSent] = useState<Readonly<Record<string, Sent>>>({})
  const server = useMemo(() => claimStates(verdicts.data ?? []), [verdicts.data])
  const stateOf = (id: string): ClaimVerdict | undefined => local.get(id) ?? server.get(id)
  const vote = (id: string, verdict: ClaimVerdict) => {
    if (sent[id] === 'sending' || stateOf(id)) return
    setSent((m) => ({ ...m, [id]: 'sending' }))
    apiPostClaimVerdict(pw, id, verdict)
      .then(() => { setLocal((m) => new Map(m).set(id, verdict)); setSent((m) => { const { [id]: _drop, ...rest } = m; return rest }) })
      .catch(() => setSent((m) => ({ ...m, [id]: 'fail' })))
  }
  const faces = lv?.faces ?? []
  return (
    <div className="th-card">
      {faces.length > 0 && (
        <div className="th-views" data-testid="th-views">{faces.map((f) => <div key={f.id}><b>{f.name}</b>{f.claim}</div>)}</div>
      )}
      <div data-testid="th-claims">
        {p.claims.length === 0 && <p className="th-note">這一輪還沒有候選句。</p>}
        {p.claims.map((c) => {
          const st = stateOf(c.id)
          const busy = sent[c.id] === 'sending'
          return (
            <div key={c.id} className={`th-claim${st === 'yes' ? ' th-ok' : st === 'no' ? ' th-no-st' : ''}`} data-testid="th-claim" data-id={c.id} data-state={st ?? 'pending'}>
              <div className="th-claim-t">
                <p>{c.text}</p>
                <small>依據：{c.ev}・<button type="button" className="th-link" onClick={() => onJump(c.link)}>看資料</button></small>
                {sent[c.id] === 'fail' && <small className="th-fail" role="status">沒送出，再按一次。</small>}
              </div>
              <div className="th-btns">
                <button type="button" data-testid="th-yes" aria-label={`收下：${c.text}`} disabled={busy || !!st} onClick={() => vote(c.id, 'yes')}>✓</button>
                <button type="button" data-testid="th-no" aria-label={`退回：${c.text}`} disabled={busy || !!st} onClick={() => vote(c.id, 'no')}>✕</button>
                {st && <span className="th-done" role="status" data-testid="th-done">{st === 'yes' ? '已收下' : '已退回'}</span>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function ThoughtPage({ unlockedPassword, onRequestUnlock }: { unlockedPassword: string | null; onRequestUnlock: () => void }) {
  const pw = unlockedPassword
  const res = useAsync(pw, fetchThought)
  const root = useRef<HTMLDivElement>(null)
  const getRoot = useCallback(() => root.current, [])
  useScrollRestore('thought', getRoot)
  const [cur, setCur] = useRestorable<string>('thought.sec', 's1')
  useEffect(() => { document.title = '思想脈絡' }, [])
  const jump = useCallback((id: string) => {
    setCur(id)
    root.current?.querySelector<HTMLElement>(`#th-${id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [setCur])
  const p = res.data?.p ?? null

  let body: React.ReactNode
  if (!pw) body = <p className="th-empty" data-testid="th-locked"><button type="button" className="th-lock" onClick={onRequestUnlock}>🔒 解鎖後顯示</button></p>
  else if (res.loading && !res.error) body = <p className="th-empty" data-testid="th-loading" aria-busy="true">載入中…</p>
  else if (!p) body = <p className="th-empty" data-testid="th-empty">還沒有資料</p>
  else body = (
    <>
      <nav className="th-nav" aria-label="五段">
        {SECS.map((x) => <button key={x.id} type="button" aria-current={cur === x.id ? 'true' : undefined} onClick={() => jump(x.id)}>{x.label}</button>)}
      </nav>
      <Sec id="s1" title="① 想法從哪來" ai="AI 推測來源" desc="每則想法依「為什麼想做」歸到 6 種起點。長條是每月新想法的來源組成；點下面的卡片看這一類有哪些想法。"><Origins p={p} /></Sec>
      <Sec id="s2" title="② 哪些會落地" desc={`「落地」＝標了已完成；「放下」＝封存、放棄或併入別則。${p.trackSince.slice(5).replace('-', '/')} 以前的想法是一次補標完成的，所以數字只算那之後出生的想法。`}><Lands p={p} /></Sec>
      <Sec id="s3" title="③ 怎麼思考" ai="AI 從對話歸納" desc="從 Claude 對話裡你退件、定案、追問的原話，歸成幾種反覆出現的判斷動作。每種只放原話，不打分數。"><Moves p={p} /></Sec>
      <Sec id="s4" title="④ 對外留下什麼" desc="別人從你身上拿到的東西：公開的 GitHub 專案，依「給誰用」上色。"><Outside p={p} /></Sec>
      <Sec id="s5" title="⑤ 傳遞出的思想" desc="上面是你已經 ✓ 過的人生觀（每個面向最新一句）；下面是把 ①～④ 收在一起的候選句，由你 ✓ 才算數。判過就不能改，要改請跟 Claude 說。"><Message p={p} pw={pw} onJump={jump} /></Sec>
      <footer className="th-foot">{p.generatedAt} 推送・AI 整理於 {p.updatedAt}・想法 {p.ideas.length} 則、公開作品 {p.repos.length} 個</footer>
    </>
  )

  return (
    <div className="th-page" ref={root} data-testid="thought-page">
      <div className="th-head">
        <BackToOrigin fallback={<button type="button" className="nav-back" onClick={() => goBack('')}>← 首頁</button>} />
        <h1>我的思想脈絡</h1>
      </div>
      <p className="th-lead">從想法庫、Claude 對話裡你說過的話、公開作品、已確認的人生觀組起來，回答：想法從哪來、總是選哪個落地、平常怎麼思考、整個人傳遞出什麼。標「AI」的部分是推測。</p>
      {body}
    </div>
  )
}
