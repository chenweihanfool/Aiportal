// 往哪裡走（#future、#goal/<code>，6.0.0；前身 GoalPage）：這個方向走得怎樣由知識庫判斷並附出處，本人不用打勾、不設期限。
// 沒寫到就說沒寫到，不扣分；出處旁的「不對」只請管線重看，不改目標。
// 本人保有的：改字、狀態、增刪根據與想法、收下或略過 AI 提案。
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { BackToOrigin } from './BackToOrigin'
import { GoalsPanel } from './GoalsPanel'
import { DimLines, Rows } from './HorizonPages'
import type { IdeaItem } from './boardApi'
import { DIMENSIONS, dimensionOf } from './dimensions'
import { apiAddGoalLink, apiDeleteGoalLink, apiPostGoalVerdict, apiUpdateGoal, GoalApiError } from './goalsApi'
import {
  activeDaysSince, compassTelemetry, evidenceForGoal, evidenceId, filterLinkCandidates, GOAL_STATUS_LABEL, goalHash, isValidLinkRef, LINK_KIND_LABEL, pendingProposalsForGoal,
  type Goal, type GoalAiFeed, type GoalDimKey, type GoalEvidence, type GoalLinkKind, type GoalStatus, type LinkCandidate,
} from './goalsModel'
import { dayIndex, sayDate, type Terrain } from './horizonModel'
import { STATUS_LABEL } from './ideasView'
import type { Insight } from './insightModel'
import { viewHash, type LifeFace } from './lifeViewModel'
import { goto, gotoLateral } from './navBack'
import type { Principle } from './principleModel'
import { TAB_LIST, thingHash } from './timeRulerModel'

export interface WayData {
  goals: readonly Goal[]
  goalsState: { loading: boolean; error: boolean; loadedAt: number | null }
  /** 已經拿掉使用者說「不對」的出處 */
  goalAi: GoalAiFeed | null
  judged: ReadonlySet<string>
  faces: readonly LifeFace[]
  principles: readonly Principle[]
  insights: readonly Insight[]
  ideas: readonly IdeaItem[]
  /** 目標或提案有變動：重抓 */
  onChanged: () => void
  onRequestUnlock: () => void
}

const EV_SOURCE_LABEL: Record<GoalEvidence['source'], string> = { diary: '日記', idea: '想法', trip: '遊記', insight: '心得' }
const LOOK: Record<string, string> = { aligned: '有在往這裡走。', drift: '大方向還在，偏了一點。', off: '最近離得有點遠。', unknown: '還看不出來：知識庫最近沒寫到夠多的事，不猜。' }

/** 出處在哪：有 id 就到那一則，日記到那一天 */
const sourceHref = (e: GoalEvidence): string => (e.ref && e.source !== 'diary' ? thingHash(e.source, e.ref) : thingHash('diary', e.date))

/** 可搜尋的目標根據／想法挑選器：列出可讀名稱與摘要，點選後送出 { kind, ref }，不讓使用者手打編號 */
function GoalLinkPicker({
  kinds,
  selectedKind,
  onKindChange,
  candidates,
  loading,
  busy,
  tone,
  placeholder,
  submitLabel,
  testIdPrefix,
  onAdd,
}: {
  kinds: readonly GoalLinkKind[]
  selectedKind: GoalLinkKind
  onKindChange?: (k: GoalLinkKind) => void
  candidates: readonly LinkCandidate[]
  loading: boolean
  busy: boolean
  tone: 'violet' | 'gold'
  placeholder: string
  submitLabel: string
  testIdPrefix: string
  onAdd: (kind: GoalLinkKind, ref: string) => Promise<boolean>
}) {
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<LinkCandidate | null>(null)

  const already = !!picked && candidates.some((c) => c.kind === picked.kind && c.ref === picked.ref && c.alreadyLinked)
  const filtered = useMemo(() => filterLinkCandidates(candidates, query, 25), [candidates, query])

  // 切換類型時清除舊選取
  useEffect(() => {
    setPicked(null)
    setQuery('')
  }, [selectedKind])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!picked || already || busy) return
    const ok = await onAdd(picked.kind, picked.ref)
    if (ok) {
      setPicked(null)
      setQuery('')
    }
  }

  return (
    <form className="link-picker" data-testid={`${testIdPrefix}-picker`} onSubmit={(e) => void submit(e)}>
      <div className="link-picker-head">
        {kinds.length > 1 && onKindChange && (
          <select
            aria-label="根據類型"
            className="line-select"
            data-testid={`${testIdPrefix}-kind`}
            value={selectedKind}
            onChange={(e) => onKindChange(e.target.value as GoalLinkKind)}
          >
            {kinds.map((k) => (
              <option key={k} value={k}>{LINK_KIND_LABEL[k]}</option>
            ))}
          </select>
        )}
        <input
          type="search"
          className="line-input"
          data-testid={`${testIdPrefix}-search`}
          aria-label={placeholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
        />
      </div>

      <div className="link-picker-list" role="listbox" aria-label={`${LINK_KIND_LABEL[selectedKind]}候選清單`} data-testid={`${testIdPrefix}-list`}>
        {loading && candidates.length === 0 ? (
          <div className="link-picker-empty">載入{LINK_KIND_LABEL[selectedKind]}清單中…</div>
        ) : filtered.length === 0 ? (
          <div className="link-picker-empty">
            {candidates.length === 0 ? `目前沒有可挑選的${LINK_KIND_LABEL[selectedKind]}` : `找不到符合「${query}」的${LINK_KIND_LABEL[selectedKind]}`}
          </div>
        ) : (
          filtered.map((c) => {
            const isSelected = picked?.kind === c.kind && picked?.ref === c.ref
            return (
              <button
                key={`${c.kind}:${c.ref}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                disabled={c.alreadyLinked || busy}
                className={`link-picker-item${isSelected ? ' is-selected' : ''}${c.alreadyLinked ? ' is-linked' : ''}`}
                data-testid={`link-option-${c.kind}-${c.ref}`}
                onClick={() => setPicked(isSelected ? null : c)}
              >
                <span className="link-picker-item-top">
                  <strong className="link-picker-item-label">{c.label}</strong>
                  <span className="m-mono m-dim" style={{ fontSize: '0.66rem', flexShrink: 0 }}>
                    {c.alreadyLinked ? '已連結' : c.ref}
                  </span>
                </span>
                {c.sub && <span className="link-picker-item-sub">{c.sub}</span>}
              </button>
            )
          })
        )}
      </div>

      <div className="link-picker-foot">
        <span className="link-picker-selected">
          {picked
            ? <>已選：{LINK_KIND_LABEL[picked.kind]}「{picked.label}」<span className="m-mono m-dim"> ({picked.ref})</span></>
            : `點選上方任一${LINK_KIND_LABEL[selectedKind]}後加入`}
        </span>
        <button
          type="submit"
          className={`hair-btn sm ${tone}`}
          data-testid={`${testIdPrefix}-submit`}
          disabled={busy || !picked || already}
        >
          {submitLabel}
        </button>
      </div>
    </form>
  )
}


export function WayPage({ pw, code, todayIso, terrain, goals, goalsState, goalAi, judged, faces, principles, insights, ideas, onChanged, onRequestUnlock, onAsk }: WayData & {
  pw: string; code: string | null; todayIso: string; terrain: Terrain; onAsk: (prompt: string) => void
}) {
  const goal = code ? goals.find((g) => g.code === code) ?? null : goals.find((g) => g.status === 'active') ?? null
  // 剛新增的目標還不在清單裡：重抓一次，回來還沒有才說找不到
  const [asked, setAsked] = useState<{ code: string; at: number } | null>(null)
  useEffect(() => { if (code && !goal && goalsState.loadedAt !== null && asked?.code !== code) { setAsked({ code, at: Date.now() }); onChanged() } }, [code, goal, goalsState.loadedAt, asked, onChanged])
  const waiting = goalsState.loading || (!goalsState.error && !!code && !goal && !(asked?.code === code && (goalsState.loadedAt ?? 0) >= asked.at))

  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<{ title: string; detail: string; dims: GoalDimKey[] }>({ title: '', detail: '', dims: [] })
  const [linkKind, setLinkKind] = useState<GoalLinkKind>('view')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<ReadonlySet<string>>(() => new Set())
  /** 剛說「不對」的出處：重抓後別處都不再用，這一頁留著讓人看到已記下 */
  const [wrong, setWrong] = useState<ReadonlyMap<string, GoalEvidence>>(() => new Map())
  useEffect(() => { setEditing(false); setErr(null) }, [goal?.code])

  const run = async (what: string, job: () => Promise<unknown>): Promise<boolean> => {
    if (busy) return false
    setBusy(true); setErr(null)
    try { await job(); onChanged(); return true }
    catch (ex) { setErr(ex instanceof GoalApiError ? ex.message : `${what}失敗`); return false }
    finally { setBusy(false) }
  }
  const linked = useMemo(() => new Set((goal?.links ?? []).map((l) => `${l.kind}:${l.ref}`)), [goal?.links])
  const candidates = useMemo<LinkCandidate[]>(() => {
    const c = (kind: GoalLinkKind, ref: string, label: string, sub: string): LinkCandidate => ({ kind, ref, label, sub, alreadyLinked: linked.has(`${kind}:${ref}`) })
    if (linkKind === 'view') return faces.map((f) => c('view', f.id, f.name, f.claim))
    if (linkKind === 'principle') return principles.map((x) => c('principle', x.id, x.name, x.text))
    return insights.map((x) => c('insight', x.id, x.text, [x.date, x.thread || x.cluster].filter(Boolean).join('・')))
  }, [linkKind, faces, principles, insights, linked])
  const ideaCandidates = useMemo<LinkCandidate[]>(() => ideas.map((i) => ({ kind: 'idea', ref: i.id, label: i.title, sub: [i.category, STATUS_LABEL[i.status]].filter(Boolean).join('・'), alreadyLinked: linked.has(`idea:${i.id}`) })), [ideas, linked])

  const others = goals.filter((g) => g.code !== goal?.code && g.status === 'active')
  const manage = (
    <details className="hsk-fold" data-testid="way-manage" open={!goal || undefined}><summary>所有目標：新增、暫停、放下</summary><div className="hsk-embed"><GoalsPanel pw={pw} onRequestUnlock={onRequestUnlock} onChanged={onChanged} /></div></details>
  )
  const beliefs = (
    <section data-testid="way-beliefs">
      <h2>你相信的事</h2>
      <Rows items={faces.map((f) => ({ key: f.id, title: f.claim, sub: f.name, go: () => goto(viewHash(f.id)) }))} empty="人生觀還沒有整理出來。" />
      <nav className="hsk-doors" aria-label="想法與人生觀">{TAB_LIST.future.map((t) => <button key={t.id} type="button" className="hsk-link" onClick={() => goto(t.hash)}>{t.label}{t.id === 'principles' && principles.length > 0 ? `（${principles.length}）` : ''}</button>)}</nav>
    </section>
  )
  if (!goal) {
    const head = waiting ? '正在找…' : goalsState.error ? '目標暫時讀不到' : code ? `找不到目標 ${code}` : goals.length > 0 ? '現在沒有進行中的方向' : '還沒有方向'
    return (
      <>
        <section className="hsk-hero hsk-in" aria-label="往哪裡走"><div><BackToOrigin className="hsk-back" /><h1 data-testid="goal-title">{head}</h1>
          {!waiting && <p className="hsk-lead">{goalsState.error ? <button type="button" className="hsk-link" onClick={onChanged}>再試一次</button> : code ? <button type="button" className="hsk-link" onClick={() => goto('#future')}>看其他目標</button> : goals.length > 0 ? '暫停或放下的都收在下面，要接著走就把它改回進行中。' : '寫一句想往哪裡走，之後走得怎樣由知識庫回答。'}</p>}
        </div></section>
        <div className="hsk-body"><div className="hsk-in">{!waiting && manage}{beliefs}</div></div>
      </>
    )
  }

  const tel = compassTelemetry(goal.alignment), days = activeDaysSince(goal.createdAt, todayIso)
  const entry = goalAi?.goals.find((g) => g.code === goal.code) ?? null
  const live = evidenceForGoal(goal.code, goalAi), liveIds = new Set(live.map((e) => evidenceId(goal.code, e)))
  const evidence = [...live, ...[...wrong].filter(([id, e]) => !liveIds.has(id) && evidenceId(goal.code, e) === id).map(([, e]) => e)].sort((a, b) => b.date.localeCompare(a.date))
  const proposals = pendingProposalsForGoal(goal.code, goalAi, new Set([...judged, ...done]))
  const silent = goal.dims.filter((d) => !evidence.some((e) => e.dim === d))
  const roots = goal.links.filter((l) => l.kind !== 'idea'), pushing = goal.links.filter((l) => l.kind === 'idea')
  const say = (iso: string) => (dayIndex(iso, todayIso) === null ? iso : sayDate(iso, todayIso))
  const nameOf = (kind: GoalLinkKind, ref: string): { title: string; sub: string; href: string } => {
    if (kind === 'view') { const f = faces.find((x) => x.id === ref); return { title: f?.claim ?? ref, sub: f?.name ?? LINK_KIND_LABEL.view, href: viewHash(ref) } }
    if (kind === 'principle') { const x = principles.find((v) => v.id === ref); return { title: x?.text ?? ref, sub: x ? `判準，${x.name}` : LINK_KIND_LABEL.principle, href: '#past/principles' } }
    if (kind === 'insight') { const x = insights.find((v) => v.id === ref); return { title: x?.text ?? ref, sub: x ? `${say(x.date)}・心得` : LINK_KIND_LABEL.insight, href: thingHash('insight', ref) } }
    const x = ideas.find((v) => v.id === ref); return { title: x?.title ?? ref, sub: x ? `想法，${STATUS_LABEL[x.status]}` : LINK_KIND_LABEL.idea, href: thingHash('idea', ref) }
  }
  const judge = (id: string, verdict: 'yes' | 'no') => run('送出', async () => { await apiPostGoalVerdict(pw, { proposalId: id, goalCode: goal.code, verdict }); setDone((s) => new Set(s).add(id)) })
  const addLink = async (kind: GoalLinkKind, ref: string) => {
    if (!isValidLinkRef(kind, ref.trim())) { setErr(`編號格式不符（${LINK_KIND_LABEL[kind]}）`); return false }
    return run('新增關聯', () => apiAddGoalLink(pw, goal.code, { kind, ref: ref.trim() }))
  }
  const linkRow = (l: Goal['links'][number]) => {
    const x = nameOf(l.kind, l.ref)
    return (
      <li key={l.id}>
        <button type="button" onClick={() => goto(x.href)}><b>{x.title}</b><span>{x.sub}</span></button>
        <button type="button" className="hsk-no" aria-label={`移除 ${x.title}`} disabled={busy} onClick={() => void run('移除關聯', () => apiDeleteGoalLink(pw, goal.code, l.id))}>移除</button>
      </li>
    )
  }
  return (
    <>
      <section className="hsk-hero hsk-in" aria-label="往哪裡走" data-testid="goal-page" data-goal={goal.code}>
        <div>
          <BackToOrigin className="hsk-back" />
          <h1 data-testid="goal-title" className={goal.title.length > 26 ? 'hsk-long' : ''}>{goal.title}</h1>
          <p className="hsk-lead" data-testid="goal-band" data-band={tel.band}>{entry?.conclusion?.text ?? LOOK[tel.band]}</p>
          {others.length > 0 && <div className="hsk-chips" role="group" aria-label="另外的方向">{others.map((g) => <button key={g.code} type="button" onClick={() => gotoLateral(goalHash(g.code))}>{g.title}</button>)}</div>}
        </div>
        {evidence.some((e) => e.dim) && <p className="hsk-src hsk-evnote">每道光是知識庫找到的一件事，照在它發生的那一天</p>}
      </section>
      <div className="hsk-body">
        <div className="hsk-in">
          {err && <p role="alert" className="hsk-alert">{err}</p>}
          <div className="hsk-grid">
            <section id="hsk-see" data-testid="goal-col-now">
              <h2>知識庫怎麼看</h2>
              {entry?.conclusion && <p className="hsk-src">{say(entry.conclusion.date)}寫的結論，依據是下面這些。</p>}
              {evidence.map((e) => {
                const id = evidenceId(goal.code, e), said = done.has(id)
                return (
                  <article key={id} className="hsk-see" data-testid="goal-evidence">
                    <b>{e.text}</b>
                    <p>{e.stance === 'aligned' ? '往這個方向' : '往別的方向拉'}{e.dim ? `，${dimensionOf(e.dim)?.label ?? ''}` : ''}</p>
                    <div>
                      <button type="button" className="hsk-link" onClick={() => goto(sourceHref(e))}>{say(e.date)}的{EV_SOURCE_LABEL[e.source]}</button>
                      <button type="button" className="hsk-no" data-testid="evidence-wrong" disabled={busy || said} aria-label={`「${e.text}」不對，請知識庫重看`} onClick={() => void judge(id, 'no').then((ok) => { if (ok) setWrong((m) => new Map(m).set(id, e)) })}>{said ? '記下了，下次重看' : '不對'}</button>
                    </div>
                  </article>
                )
              })}
              {evidence.length === 0 && <article className="hsk-see is-none"><b>這兩週還沒寫到跟它有關的事</b><p>看不出來就不猜，也不扣分。</p></article>}
              {evidence.length > 0 && silent.length > 0 && <article className="hsk-see is-none"><b>{silent.map((d) => dimensionOf(d)?.label ?? d).join('、')}這一面還看不出來</b><p>最近沒寫到，不猜，也不扣分。</p></article>}
              {goal.dims.length > 0 && <div className="hsk-sec"><h2>推著它的面向<span className="hsk-src">近 30 天，跟兩週前比</span></h2><DimLines V={terrain.V} only={goal.dims} /></div>}
            </section>
            <div>
              <section data-testid="goal-col-past">
                <h2>為什麼往這裡走</h2>
                {goal.detail && <p className="hsk-src">{goal.detail}</p>}
                {roots.length === 0 ? <p className="hsk-src">還沒有連到人生觀、判準或心得。</p> : <ul className="hsk-do hsk-own">{roots.map(linkRow)}</ul>}
                {proposals.flatMap((x) => (x.type === 'root' ? [
                  <article key={x.id} className="hsk-see" data-testid={`proposal-${x.id}`}>
                    <p>知識庫覺得這也是根據</p><b>{nameOf(x.kind, x.ref).title}</b>{x.why && <p>{x.why}</p>}
                    <div><button type="button" className="hsk-link" disabled={busy} onClick={() => void judge(x.id, 'yes')}>收下</button><button type="button" className="hsk-no" disabled={busy} onClick={() => void judge(x.id, 'no')}>略過</button></div>
                  </article>] : []))}
                <details className="hsk-fold"><summary data-testid="past-link-open">加一個根據</summary>
                  <div className="hsk-embed"><GoalLinkPicker key={goal.code} kinds={['view', 'principle', 'insight']} selectedKind={linkKind} onKindChange={setLinkKind} candidates={candidates} loading={false} busy={busy} tone="violet" placeholder={`搜尋${LINK_KIND_LABEL[linkKind]}名稱或內容…`} submitLabel="加入根據" testIdPrefix="past-link" onAdd={addLink} /></div>
                </details>
              </section>
              <section className="hsk-sec" data-testid="goal-col-future">
                <h2>推著它走的想法</h2>
                {pushing.length === 0 ? <p className="hsk-src">還沒有掛上想法。</p> : <ul className="hsk-do hsk-own">{pushing.map(linkRow)}</ul>}
                <details className="hsk-fold"><summary data-testid="idea-link-open">掛上一個想法</summary>
                  <div className="hsk-embed"><GoalLinkPicker key={goal.code} kinds={['idea']} selectedKind="idea" candidates={ideaCandidates} loading={false} busy={busy} tone="gold" placeholder="搜尋想法名稱或分類…" submitLabel="掛上想法" testIdPrefix="idea-link" onAdd={addLink} /></div>
                </details>
              </section>
            </div>
          </div>
          <div className="hsk-grid hsk-sec">
            {beliefs}
            <section data-testid="goal-words">
              <h2>這句話</h2>
              {proposals.flatMap((x) => (x.type === 'retitle' ? [
                <article key={x.id} className="hsk-see" data-testid={`proposal-${x.id}`}>
                  <p>知識庫建議改成</p><b>{x.text}</b>{x.why && <p>{x.why}</p>}
                  <div><button type="button" className="hsk-link" disabled={busy} onClick={() => void judge(x.id, 'yes')}>收下改字</button><button type="button" className="hsk-no" disabled={busy} onClick={() => void judge(x.id, 'no')}>維持原句</button></div>
                </article>] : []))}
              {editing ? (
                <form className="hsk-form" onKeyDown={(e) => { if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.preventDefault(); setEditing(false) } }} onSubmit={(e) => {
                  e.preventDefault()
                  if (!draft.title.trim()) { setErr('方向句不能空白'); return }
                  void run('儲存', () => apiUpdateGoal(pw, goal.code, { title: draft.title.trim(), detail: draft.detail.trim(), dims: draft.dims })).then((ok) => { if (ok) setEditing(false) })
                }}>
                  <textarea aria-label="方向句" rows={2} maxLength={80} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} required />
                  <textarea aria-label="補充說明" rows={2} maxLength={300} value={draft.detail} placeholder="補充說明（選填）" onChange={(e) => setDraft({ ...draft, detail: e.target.value })} />
                  <div className="hsk-chips" role="group" aria-label="相關面向">
                    {DIMENSIONS.map((d) => { const k = d.key as GoalDimKey, on = draft.dims.includes(k); return <button key={k} type="button" aria-pressed={on} onClick={() => setDraft({ ...draft, dims: on ? draft.dims.filter((x) => x !== k) : [...draft.dims, k] })}>{d.label}</button> })}
                  </div>
                  <div className="hsk-doors"><button type="submit" className="hsk-link" disabled={busy}>儲存</button><button type="button" className="hsk-link" onClick={() => setEditing(false)}>取消</button></div>
                </form>
              ) : (
                <div className="hsk-doors">
                  <button type="button" className="hsk-link" data-testid="goal-edit-btn" onClick={() => { setDraft({ title: goal.title, detail: goal.detail, dims: [...goal.dims] }); setEditing(true) }}>改寫這句話</button>
                  <button type="button" className="hsk-link" onClick={() => onAsk(`請幫我複盤目標 ${goal.code}（${goal.title}），最近走得怎樣`)}>跟 HERMES 聊聊</button>
                  <label className="hsk-src">狀態 <select value={goal.status} disabled={busy} aria-label="目標狀態" onChange={(e) => { const status = e.target.value as GoalStatus; void run('切換狀態', () => apiUpdateGoal(pw, goal.code, { status })) }}>
                    {(['active', 'paused', 'done', 'dropped'] as const).map((x) => <option key={x} value={x}>{GOAL_STATUS_LABEL[x]}</option>)}
                  </select></label>
                </div>
              )}
              <details className="hsk-fold"><summary>改過 {Math.max(0, goal.titleHistory.length - 1)} 次{days !== null ? `，走了 ${days} 天` : ''}</summary>
                <ul className="hsk-tl">{goal.titleHistory.map((h) => <li key={h.id}><span>{h.createdAt ? say(h.createdAt) : '日期不明'}・{h.source === 'ai' ? '收下知識庫的建議' : '你寫的'}</span><b>{h.title}</b></li>)}</ul>
              </details>
            </section>
          </div>
          {manage}
        </div>
      </div>
    </>
  )
}
