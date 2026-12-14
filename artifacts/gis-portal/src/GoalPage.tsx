// 目標聚焦室（#goal/<code>，5.0.0，對應 spec C5／C6）：
// 大羅盤＋angle＋band、方向句＋本人改字＋改字歷程、AI 改寫提案 diff ✓／✕、
// 三段橋接：① 為什麼往這裡走（links＋AI root 提案 ✓／✕）② 近期有沒有往那裡走（dims 趨勢＋evidence 列表）
// ③ 檢查點（新增／勾選／刪除，操作後重抓 GET /api/goals 讓指針平滑旋轉）＋掛載想法（links kind=idea 可加可移）。
// 同層切換目標走 gotoLateral；回程走 <BackToOrigin> 與 useScrollRestore。
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { BackToOrigin } from './BackToOrigin'
import { GoalCompassLarge } from './GoalCompass'
import { StateFrame } from './StateFrame'
import { prefillHermesChat } from './chatView'
import { apiFetchIdeas } from './boardApi'
import { buildHhiBreakdown } from './boardView'
import { DIMENSIONS, dimensionOf } from './dimensions'
import { dimHash } from './dimensionPageModel'
import {
  apiAddCheckpoint, apiAddGoalLink, apiDeleteCheckpoint, apiDeleteGoalLink, apiFetchGoalAi, apiFetchGoals,
  apiFetchGoalVerdicts, apiPostGoalVerdict, apiUpdateCheckpoint, apiUpdateGoal, GoalApiError,
} from './goalsApi'
import {
  activeDaysSince, checkpointStats, compassTelemetry, evidenceForGoal, filterLinkCandidates, GOAL_STATUS_LABEL,
  goalHash, isValidLinkRef, LINK_KIND_LABEL, pendingProposalsForGoal, sortGoals,
  type GoalDimKey, type GoalLinkKind, type GoalStatus, type LinkCandidate,
} from './goalsModel'
import { fetchHhiHistoryStrict } from './homeApi'
import { useAsync, useNow } from './homeHooks'
import { blockState, dimensionSeries, taipeiDate } from './homeView'
import { apiFetchInsights } from './insightApi'
import { apiFetchLifeViews } from './lifeViewApi'
import { viewHash } from './lifeViewModel'
import { goBack, goto, gotoLateral, setNavNames, useScrollRestore } from './navBack'
import type { DashboardSummary } from './portalApi'
import { apiFetchPrinciples } from './principleApi'

const fetchHistory30 = (pw: string) => fetchHhiHistoryStrict(pw, 30)

const EV_SOURCE_LABEL: Record<string, string> = {
  diary: '日記',
  idea: '想法',
  trip: '遊記',
  insight: '心得',
}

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

  const filtered = useMemo(() => filterLinkCandidates(candidates, query, 25), [candidates, query])

  // 切換類型時清除舊選取
  useEffect(() => {
    setPicked(null)
    setQuery('')
  }, [selectedKind])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!picked || picked.alreadyLinked || busy) return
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
          disabled={busy || !picked || picked.alreadyLinked}
        >
          {submitLabel}
        </button>
      </div>
    </form>
  )
}

export function GoalPage({
  code,
  unlocked,
  unlockedPassword,
  dashboard,
  onRequestUnlock,
}: {
  code: string
  unlocked: boolean
  unlockedPassword: string | null
  dashboard: DashboardSummary[]
  onRequestUnlock: () => void
}) {
  const pw = unlocked && unlockedPassword ? unlockedPassword : null
  const now = useNow()
  const nowMs = now.getTime()
  const todayIso = taipeiDate(now)

  useScrollRestore(`goal-${code}`, () => document.getElementById('meridian-scroll'))

  const goalsRes = useAsync(pw, apiFetchGoals)
  const goalAiRes = useAsync(pw, apiFetchGoalAi)
  const verdictsRes = useAsync(pw, apiFetchGoalVerdicts)
  const lifeViewsRes = useAsync(pw, apiFetchLifeViews)
  const principlesRes = useAsync(pw, apiFetchPrinciples)
  const insightsRes = useAsync(pw, apiFetchInsights)
  const ideasRes = useAsync(pw, apiFetchIdeas)
  const history30 = useAsync(pw, fetchHistory30)

  const allGoals = useMemo(() => sortGoals(goalsRes.data ?? []), [goalsRes.data])
  const goal = useMemo(() => allGoals.find((g) => g.code === code) ?? null, [allGoals, code])

  // 登記名稱給「‹ 回到 目標：<標題>」
  useEffect(() => {
    setNavNames(() => ({ goal: (c) => allGoals.find((g) => g.code === c)?.title }))
    return () => setNavNames(() => ({}))
  }, [allGoals])

  // ── 編輯／互動狀態 ──
  const [editing, setEditing] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editDetail, setEditDetail] = useState('')
  const [editDims, setEditDims] = useState<GoalDimKey[]>([])
  const [newCpText, setNewCpText] = useState('')
  const [newCpDue, setNewCpDue] = useState('')
  const [newLinkKind, setNewLinkKind] = useState<GoalLinkKind>('view')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [localJudged, setLocalJudged] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    setEditing(false)
    setErr(null)
  }, [code])

  const startEdit = () => {
    if (!goal) return
    setEditTitle(goal.title)
    setEditDetail(goal.detail)
    setEditDims([...goal.dims])
    setEditing(true)
    setErr(null)
  }

  const saveEdit = async (e: FormEvent) => {
    e.preventDefault()
    if (!pw || !goal || busy) return
    const t = editTitle.trim()
    if (!t) { setErr('方向句不能空白'); return }
    setBusy(true)
    setErr(null)
    try {
      await apiUpdateGoal(pw, goal.code, { title: t, detail: editDetail.trim(), dims: editDims })
      setEditing(false)
      goalsRes.reload()
    } catch (ex) {
      setErr(ex instanceof GoalApiError ? ex.message : '儲存失敗')
    } finally {
      setBusy(false)
    }
  }

  const changeStatus = async (status: GoalStatus) => {
    if (!pw || !goal || busy || goal.status === status) return
    setBusy(true)
    setErr(null)
    try {
      await apiUpdateGoal(pw, goal.code, { status })
      goalsRes.reload()
    } catch (ex) {
      setErr(ex instanceof GoalApiError ? ex.message : '切換狀態失敗')
    } finally {
      setBusy(false)
    }
  }

  const toggleCheckpoint = async (cpId: number, currentlyDone: boolean) => {
    if (!pw || !goal || busy) return
    setBusy(true)
    setErr(null)
    try {
      await apiUpdateCheckpoint(pw, goal.code, cpId, { done: !currentlyDone })
      // 勾選後重新抓 GET /api/goals，讓指針平滑轉到新角度
      goalsRes.reload()
    } catch (ex) {
      setErr(ex instanceof GoalApiError ? ex.message : '更新檢查點失敗')
    } finally {
      setBusy(false)
    }
  }

  const addCheckpoint = async (e: FormEvent) => {
    e.preventDefault()
    if (!pw || !goal || busy) return
    const text = newCpText.trim()
    if (!text) return
    setBusy(true)
    setErr(null)
    try {
      await apiAddCheckpoint(pw, goal.code, { text, due: newCpDue || null })
      setNewCpText('')
      setNewCpDue('')
      goalsRes.reload()
    } catch (ex) {
      setErr(ex instanceof GoalApiError ? ex.message : '新增檢查點失敗')
    } finally {
      setBusy(false)
    }
  }

  const deleteCheckpoint = async (cpId: number) => {
    if (!pw || !goal || busy) return
    setBusy(true)
    setErr(null)
    try {
      await apiDeleteCheckpoint(pw, goal.code, cpId)
      goalsRes.reload()
    } catch (ex) {
      setErr(ex instanceof GoalApiError ? ex.message : '刪除檢查點失敗')
    } finally {
      setBusy(false)
    }
  }

  const addLink = async (kind: GoalLinkKind, rawRef: string): Promise<boolean> => {
    if (!pw || !goal || busy) return false
    const ref = rawRef.trim()
    if (!ref) return false
    if (!isValidLinkRef(kind, ref)) {
      setErr(`編號格式不符（${LINK_KIND_LABEL[kind]}）`)
      return false
    }
    setBusy(true)
    setErr(null)
    try {
      await apiAddGoalLink(pw, goal.code, { kind, ref })
      goalsRes.reload()
      return true
    } catch (ex) {
      setErr(ex instanceof GoalApiError ? ex.message : '新增關聯失敗')
      return false
    } finally {
      setBusy(false)
    }
  }

  const deleteLink = async (linkId: number) => {
    if (!pw || !goal || busy) return
    setBusy(true)
    setErr(null)
    try {
      await apiDeleteGoalLink(pw, goal.code, linkId)
      goalsRes.reload()
    } catch (ex) {
      setErr(ex instanceof GoalApiError ? ex.message : '移除關聯失敗')
    } finally {
      setBusy(false)
    }
  }

  const submitVerdict = async (proposalId: string, verdict: 'yes' | 'no') => {
    if (!pw || !goal || busy) return
    setBusy(true)
    setErr(null)
    try {
      await apiPostGoalVerdict(pw, { proposalId, goalCode: goal.code, verdict })
      setLocalJudged((prev) => new Set(prev).add(proposalId))
      goalsRes.reload()
      verdictsRes.reload()
    } catch (ex) {
      setErr(ex instanceof GoalApiError ? ex.message : '送出判決失敗')
    } finally {
      setBusy(false)
    }
  }

  // ── 索引輔助（把 V2 / P3 / INS-… / IDEA-… 轉成可讀文字） ──
  const viewById = useMemo(() => new Map((lifeViewsRes.data?.faces ?? []).map((f) => [f.id, f])), [lifeViewsRes.data])
  const prinById = useMemo(() => new Map((principlesRes.data?.items ?? []).map((p) => [p.id, p])), [principlesRes.data])
  const insById = useMemo(() => new Map((insightsRes.data?.insights ?? []).map((i) => [i.id, i])), [insightsRes.data])
  const ideaById = useMemo(() => new Map((ideasRes.data?.ideas ?? []).map((i) => [i.id, i])), [ideasRes.data])

  const hhiSummary = useMemo(() => dashboard.find((d) => d.subsystemId === 'hhi'), [dashboard])
  const breakdown = useMemo(() => buildHhiBreakdown(hhiSummary?.data ?? undefined), [hhiSummary])
  const dimDeltaMap = useMemo(() => {
    const m: Record<string, number | null> = {}
    const h = history30.data ?? []
    for (const d of DIMENSIONS) {
      const ser = dimensionSeries(h, d.key, todayIso)
      m[d.key] = ser?.delta ?? null
    }
    return m
  }, [history30.data, todayIso])

  const judgedIds = useMemo(() => {
    const s = new Set<string>(localJudged)
    for (const v of verdictsRes.data ?? []) s.add(v.proposalId)
    return s
  }, [verdictsRes.data, localJudged])

  const pendingProposals = useMemo(
    () => (goal ? pendingProposalsForGoal(goal.code, goalAiRes.data, judgedIds) : []),
    [goal, goalAiRes.data, judgedIds],
  )
  const retitleProposals = pendingProposals.filter((p) => p.type === 'retitle')
  const rootProposals = pendingProposals.filter((p) => p.type === 'root')
  const evidences = useMemo(() => (goal ? evidenceForGoal(goal.code, goalAiRes.data) : []), [goal, goalAiRes.data])

  const st = blockState({
    unlocked: !!pw,
    loading: goalsRes.loading && !goal,
    error: goalsRes.error && !goal,
    hasData: !!goal,
    empty: !goalsRes.loading && !goalsRes.error && goalsRes.data !== null && !goal,
    nowMs,
  })

  const openRef = (kind: GoalLinkKind, ref: string) => {
    if (kind === 'view') goto(viewHash(ref))
    else if (kind === 'principle') goto('#past/principles')
    else if (kind === 'insight') goto(`#insight/${encodeURIComponent(ref)}`)
    else goto(`#ideas/${encodeURIComponent(ref)}`)
  }

  const tel = goal ? compassTelemetry(goal.alignment) : null
  const cps = goal ? checkpointStats(goal.checkpoints) : { done: 0, total: 0 }
  const days = goal ? activeDaysSince(goal.createdAt, todayIso) : null
  const pastLinks = goal ? goal.links.filter((l) => l.kind !== 'idea') : []
  const ideaLinks = goal ? goal.links.filter((l) => l.kind === 'idea') : []

  // ── 根據挑選器候選清單（來自既有四支 API，依名稱與摘要顯示） ──
  const linkedKeys = useMemo(
    () => new Set((goal?.links ?? []).map((l) => `${l.kind}:${l.ref}`)),
    [goal?.links],
  )
  const pastCandidates = useMemo<LinkCandidate[]>(() => {
    if (newLinkKind === 'view') {
      return (lifeViewsRes.data?.faces ?? []).map((f) => ({
        kind: 'view',
        ref: f.id,
        label: f.name,
        sub: f.claim,
        alreadyLinked: linkedKeys.has(`view:${f.id}`),
      }))
    }
    if (newLinkKind === 'principle') {
      return (principlesRes.data?.items ?? []).map((p) => ({
        kind: 'principle',
        ref: p.id,
        label: p.name,
        sub: p.text,
        alreadyLinked: linkedKeys.has(`principle:${p.id}`),
      }))
    }
    return (insightsRes.data?.insights ?? []).map((ins) => ({
      kind: 'insight',
      ref: ins.id,
      label: ins.text,
      sub: [ins.date, ins.thread || ins.cluster].filter(Boolean).join(' · '),
      alreadyLinked: linkedKeys.has(`insight:${ins.id}`),
    }))
  }, [newLinkKind, lifeViewsRes.data, principlesRes.data, insightsRes.data, linkedKeys])

  const pastPickerLoading = newLinkKind === 'view'
    ? lifeViewsRes.loading
    : newLinkKind === 'principle'
      ? principlesRes.loading
      : insightsRes.loading

  const ideaCandidates = useMemo<LinkCandidate[]>(() => (
    (ideasRes.data?.ideas ?? []).map((i) => ({
      kind: 'idea',
      ref: i.id,
      label: i.title,
      sub: [i.category, i.status].filter(Boolean).join(' · '),
      alreadyLinked: linkedKeys.has(`idea:${i.id}`),
    }))
  ), [ideasRes.data, linkedKeys])

  return (
    <div className="goal-page-root" data-testid="goal-page" data-goal={code}>
      {/* 返回脈絡列＋同層目標平移切換（gotoLateral） */}
      <div className="context-bar">
        <div className="context-bar-left">
          <BackToOrigin
            fallback={
              <button type="button" className="nav-back" data-testid="back-origin" onClick={() => goBack('#future')}>
                ‹ 回到 未來
              </button>
            }
          />
          <span className="m-kicker m-kicker-future">GOAL CHAMBER // {code}</span>
        </div>

        <div className="submode-tabs" role="navigation" aria-label="同層目標切換">
          {allGoals.map((item) => (
            <button
              key={item.code}
              type="button"
              className={`submode-tab future${item.code === code ? ' active' : ''}`}
              aria-current={item.code === code ? 'page' : undefined}
              onClick={() => gotoLateral(goalHash(item.code))}
            >
              {item.code}
            </button>
          ))}
          {goal && tel && (
            <button
              type="button"
              className="hair-btn sm accent"
              onClick={() => prefillHermesChat(`請幫我複盤目標 ${goal.code}（${goal.title}），目前偏角 ${tel.signStr}`)}
            >
              ◈ 與 HERMES 複盤
            </button>
          )}
        </div>
      </div>

      {err && (
        <div role="alert" style={{ padding: '10px 14px', margin: '12px 0', border: '1px solid rgba(255,119,107,0.45)', background: 'var(--crit-dim)', color: '#ffb3aa', fontSize: '0.82rem' }}>
          {err}
        </div>
      )}

      <StateFrame
        status={st}
        source={`目標 ${code}`}
        onRequestUnlock={onRequestUnlock}
        onRetry={goalsRes.reload}
        empty={
          <div style={{ padding: '24px 0' }}>
            <p className="m-muted">找不到目標 {code}。</p>
            <button type="button" className="hair-btn gold" onClick={() => goto('#future')}>回到目標清單</button>
          </div>
        }
      >
        {goal && tel && (
          <>
            {/* ── Hero：大羅盤＋方向句＋改字歷程＋AI 改寫提案 ── */}
            <section className="goal-chamber-hero">
              <div className="azimuth-stage">
                <GoalCompassLarge alignment={goal.alignment} />
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="goal-deg-huge" data-testid="goal-angle" style={{ color: tel.color }}>
                    {tel.signStr}
                  </span>
                  <span className={`tag-line ${tel.tagClass}`} data-testid="goal-band">{tel.label}</span>
                </div>
                <span className="m-mono m-dim" style={{ fontSize: '0.69rem' }}>
                  安全航道 ±10° ・ 勾選下方檢查點即重算偏角
                </span>
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <span className="m-kicker m-kicker-future">
                    {goal.createdAt ? `設定於 ${goal.createdAt.slice(0, 10)}` : goal.code}
                    {days !== null ? ` · 航行 D+${days}` : ''}
                    {' · 換字權歸本人'}
                  </span>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <select
                      aria-label="目標狀態"
                      className="line-select"
                      value={goal.status}
                      disabled={busy}
                      onChange={(e) => void changeStatus(e.target.value as GoalStatus)}
                    >
                      {(['active', 'paused', 'done', 'dropped'] as const).map((s) => (
                        <option key={s} value={s}>{GOAL_STATUS_LABEL[s]}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="hair-btn sm"
                      data-testid="goal-edit-btn"
                      onClick={() => (editing ? setEditing(false) : startEdit())}
                    >
                      {editing ? '取消改字' : '✎ 本人改寫方向句'}
                    </button>
                  </div>
                </div>

                {editing ? (
                  <form onSubmit={saveEdit} style={{ margin: '12px 0 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <textarea
                      className="line-textarea"
                      rows={2}
                      maxLength={80}
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      required
                    />
                    <textarea
                      className="line-textarea"
                      rows={2}
                      maxLength={300}
                      value={editDetail}
                      onChange={(e) => setEditDetail(e.target.value)}
                      placeholder="補充說明（選填）"
                    />
                    <div className="goal-dim-picks">
                      {DIMENSIONS.map((d) => {
                        const k = d.key as GoalDimKey
                        const active = editDims.includes(k)
                        return (
                          <button
                            key={d.key}
                            type="button"
                            className="goal-dim-pick"
                            aria-pressed={active}
                            onClick={() => setEditDims((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]))}
                          >
                            {d.icon} {d.label}
                          </button>
                        )
                      })}
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="submit" className="hair-btn sm gold" disabled={busy}>儲存本人方向句</button>
                    </div>
                  </form>
                ) : (
                  <>
                    <h1 className="goal-statement-huge" data-testid="goal-title">{goal.title}</h1>
                    {goal.detail && <p className="m-muted" style={{ margin: '0 0 12px', fontSize: '0.88rem' }}>{goal.detail}</p>}
                  </>
                )}

                {/* 改字歷程 */}
                <details style={{ marginTop: 6 }}>
                  <summary className="m-mono m-dim" style={{ fontSize: '0.72rem', cursor: 'pointer' }}>
                    方向句修訂歷程：{goal.titleHistory.length} 版
                  </summary>
                  <ul style={{ listStyle: 'none', padding: '8px 0 0', margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {goal.titleHistory.map((h) => (
                      <li key={h.id} style={{ fontSize: '0.78rem', color: 'var(--ink-2)', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <span className="m-mono m-dim">{h.createdAt.slice(0, 10) || '—'}</span>
                        <span className={`tag-line ${h.source === 'ai' ? 'tag-future' : ''}`}>
                          {h.source === 'ai' ? '收下 AI 提案' : '本人'}
                        </span>
                        <span style={{ color: 'var(--ink-1)' }}>{h.title}</span>
                      </li>
                    ))}
                  </ul>
                </details>

                {/* AI 改寫提案（diff + ✓／✕） */}
                {retitleProposals.map((p) => (
                  <div key={p.id} className="proposal-rail" data-testid={`proposal-${p.id}`}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                      <span className="m-kicker m-kicker-future">HERMES 改寫提案</span>
                      <span className="tag-line tag-future">AI 只提案・你點 ✓ 才改字</span>
                    </div>
                    <div className="proposal-diff-old">{goal.title}</div>
                    <div className="proposal-diff-new">{p.text}</div>
                    {p.why && <p className="m-muted" style={{ margin: '0 0 10px', fontSize: '0.78rem' }}>理由：{p.why}</p>}
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="hair-btn sm gold"
                        disabled={busy}
                        onClick={() => void submitVerdict(p.id, 'yes')}
                      >
                        ✓ 收下改字
                      </button>
                      <button
                        type="button"
                        className="hair-btn sm"
                        disabled={busy}
                        onClick={() => void submitVerdict(p.id, 'no')}
                      >
                        ✕ 維持原句
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* ── 三段橋接：過去根據 → 此刻證據 → 檢查點與想法 ── */}
            <section className="tri-bridge-plane" aria-label="過去根據、此刻證據與未來行動橋接">
              {/* 段 1：為什麼往這裡走 */}
              <div className="bridge-col" data-testid="goal-col-past">
                <div className="m-kicker m-kicker-past" style={{ marginBottom: 12 }}>
                  ◂ 為什麼往這裡走 // PAST ROOTS
                </div>

                {pastLinks.length === 0 ? (
                  <p className="m-muted" style={{ fontSize: '0.8rem', margin: '0 0 12px' }}>還沒有連結過去的人生觀、判準或心得。</p>
                ) : (
                  pastLinks.map((l) => {
                    let subtitle = l.ref
                    if (l.kind === 'view') {
                      const f = viewById.get(l.ref)
                      if (f) subtitle = `${f.name}：「${f.claim}」`
                    } else if (l.kind === 'principle') {
                      const p = prinById.get(l.ref)
                      if (p) subtitle = `${p.name}：${p.text}`
                    } else if (l.kind === 'insight') {
                      const ins = insById.get(l.ref)
                      if (ins) subtitle = `${ins.date}「${ins.text}」`
                    }
                    return (
                      <div key={l.id} className="bridge-link-row">
                        <button type="button" className="bridge-link-btn" onClick={() => openRef(l.kind, l.ref)}>
                          <span className="m-kicker m-kicker-past">
                            {LINK_KIND_LABEL[l.kind]} · {l.ref} {l.source === 'ai' ? '· AI 採納' : ''} ▸
                          </span>
                          <span style={{ fontSize: '0.82rem', color: 'var(--ink-1)' }}>{subtitle}</span>
                        </button>
                        <button
                          type="button"
                          className="hair-btn sm ghost"
                          title="移除根據"
                          aria-label={`移除 ${l.ref}`}
                          disabled={busy}
                          onClick={() => void deleteLink(l.id)}
                        >
                          ✕
                        </button>
                      </div>
                    )
                  })
                )}

                {/* AI root 提案 */}
                {rootProposals.map((p) => (
                  <div key={p.id} className="proposal-rail proposal-rail--past" data-testid={`proposal-${p.id}`}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                      <span className="m-kicker m-kicker-past">AI 根據提案 · {LINK_KIND_LABEL[p.kind]} {p.ref}</span>
                    </div>
                    {p.why && <p className="m-muted" style={{ margin: '0 0 8px', fontSize: '0.78rem' }}>{p.why}</p>}
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="hair-btn sm violet"
                        disabled={busy}
                        onClick={() => void submitVerdict(p.id, 'yes')}
                      >
                        ✓ 收下根據
                      </button>
                      <button
                        type="button"
                        className="hair-btn sm"
                        disabled={busy}
                        onClick={() => void submitVerdict(p.id, 'no')}
                      >
                        ✕ 略過
                      </button>
                    </div>
                  </div>
                ))}

                {/* 可搜尋根據挑選器（人生觀／判準／心得，送出 {kind, ref}） */}
                <GoalLinkPicker
                  kinds={['view', 'principle', 'insight']}
                  selectedKind={newLinkKind}
                  onKindChange={setNewLinkKind}
                  candidates={pastCandidates}
                  loading={pastPickerLoading}
                  busy={busy}
                  tone="violet"
                  placeholder={`搜尋${LINK_KIND_LABEL[newLinkKind]}名稱或內容…`}
                  submitLabel="＋ 加入根據"
                  testIdPrefix="past-link"
                  onAdd={addLink}
                />
              </div>

              {/* 段 2：近期有沒有往那裡走 */}
              <div className="bridge-col" data-testid="goal-col-now">
                <div className="m-kicker m-kicker-now" style={{ marginBottom: 12 }}>
                  ● 近期有沒有往那裡走 // LIVE EVIDENCE
                </div>

                {goal.alignment.note && (
                  <p className="m-muted" style={{ margin: '0 0 12px', fontSize: '0.82rem' }}>{goal.alignment.note}</p>
                )}

                {goal.dims.length > 0 && (
                  <div style={{ marginBottom: 14 }}>
                    {goal.dims.map((dk) => {
                      const def = dimensionOf(dk)
                      const row = breakdown?.rows.find((r) => r.key === dk)
                      const val = row?.value !== null && row?.value !== undefined ? Math.round(row.value) : null
                      const delta = dimDeltaMap[dk]
                      const color = def?.color ?? '#83949c'
                      return (
                        <button
                          key={dk}
                          type="button"
                          className="dim-line-row"
                          onClick={() => goto(dimHash(dk))}
                        >
                          <span className="dim-swatch" style={{ background: color }} />
                          <span className="dim-name">{def?.label ?? dk}</span>
                          <span className="dim-val m-tnum">{val ?? '—'}</span>
                          <span className="dim-bar-track">
                            <span
                              className="dim-bar-fill"
                              style={{ width: '100%', transform: `scaleX(${val !== null ? val / 100 : 0})`, background: color }}
                            />
                          </span>
                          <span className={`dim-delta ${delta === null ? 'm-dim' : delta >= 0 ? 'hhi-delta-up' : 'hhi-delta-dn'}`}>
                            {delta === null ? '—' : `${delta >= 0 ? '▲' : '▼'}${Math.abs(delta)}`}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}

                {evidences.length === 0 ? (
                  <p className="m-muted" style={{ fontSize: '0.8rem', margin: 0 }}>
                    近 14 天還沒有 AI 整理的對準或偏航證據（待每日管線推送 goal-ai）。
                  </p>
                ) : (
                  evidences.map((ev, i) => (
                    <div key={`${ev.date}-${i}`} className={`ev-row${ev.stance === 'drift' ? ' drift' : ''}`}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 3 }}>
                        <span className="m-mono" style={{ fontSize: '0.72rem', color: ev.stance === 'drift' ? 'var(--warn)' : 'var(--ok)' }}>
                          {ev.stance === 'drift' ? '↘ 偏航訊號' : '↗ 對準證據'} · {ev.date} · {EV_SOURCE_LABEL[ev.source] ?? ev.source}
                        </span>
                        {ev.dim && (
                          <button type="button" className="hair-btn sm ghost" onClick={() => goto(dimHash(ev.dim!))}>
                            看遙測 →
                          </button>
                        )}
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--ink-1)' }}>{ev.text}</div>
                    </div>
                  ))
                )}
              </div>

              {/* 段 3：檢查點與掛載的想法 */}
              <div className="bridge-col" data-testid="goal-col-future">
                <div className="m-kicker m-kicker-future" style={{ marginBottom: 12 }}>
                  ▸ 檢查點（{cps.done}/{cps.total}）
                </div>

                {goal.checkpoints.length === 0 ? (
                  <p className="m-muted" style={{ fontSize: '0.8rem', margin: '0 0 10px' }}>還沒有設定檢查點。</p>
                ) : (
                  goal.checkpoints.map((cp) => {
                    const isDone = !!cp.doneAt
                    return (
                      <div key={cp.id} className={`cp-row${isDone ? ' done' : ''}`} data-testid={`cp-row-${cp.id}`}>
                        <button
                          type="button"
                          className="cp-toggle"
                          data-testid={`cp-toggle-${cp.id}`}
                          aria-pressed={isDone}
                          disabled={busy}
                          onClick={() => void toggleCheckpoint(cp.id, isDone)}
                        >
                          <span className="cp-box">{isDone ? '✓' : ''}</span>
                          <span style={{ flex: 1 }}>
                            <span className="cp-txt" style={{ fontSize: '0.85rem', display: 'block' }}>{cp.text}</span>
                            <span className="m-mono m-dim" style={{ fontSize: '0.68rem' }}>
                              {cp.due ? `期限 ${cp.due}` : '彈性期限'}
                              {cp.doneAt ? ` · 完成 ${cp.doneAt.slice(0, 10)}` : ''}
                            </span>
                          </span>
                        </button>
                        <button
                          type="button"
                          className="hair-btn sm ghost"
                          title="刪除檢查點"
                          aria-label={`刪除檢查點 ${cp.text}`}
                          disabled={busy}
                          onClick={() => void deleteCheckpoint(cp.id)}
                        >
                          ✕
                        </button>
                      </div>
                    )
                  })
                )}

                <form onSubmit={addCheckpoint} style={{ display: 'flex', gap: 6, margin: '14px 0 24px', flexWrap: 'wrap' }} data-testid="add-cp-form">
                  <input
                    type="text"
                    className="line-input"
                    data-testid="new-cp-input"
                    maxLength={80}
                    value={newCpText}
                    onChange={(e) => setNewCpText(e.target.value)}
                    placeholder="新增可驗證檢查點…"
                  />
                  <input
                    type="date"
                    aria-label="檢查點期限"
                    className="line-select"
                    value={newCpDue}
                    onChange={(e) => setNewCpDue(e.target.value)}
                  />
                  <button type="submit" className="hair-btn sm gold" data-testid="add-cp-submit" disabled={busy}>＋ 加入</button>
                </form>

                {/* 掛載的想法 */}
                <div className="m-kicker m-kicker-future" style={{ marginBottom: 8 }}>
                  掛載在此目標下的想法（{ideaLinks.length}）
                </div>
                {ideaLinks.length === 0 ? (
                  <p className="m-muted" style={{ fontSize: '0.8rem', margin: '0 0 10px' }}>尚未掛載想法。</p>
                ) : (
                  ideaLinks.map((l) => {
                    const idea = ideaById.get(l.ref)
                    return (
                      <div key={l.id} className="bridge-link-row">
                        <button type="button" className="bridge-link-btn" onClick={() => openRef('idea', l.ref)}>
                          <span className="m-mono" style={{ fontSize: '0.7rem', color: 'var(--future)' }}>
                            {l.ref}{idea ? ` · ${idea.status}` : ''}
                          </span>
                          <span style={{ fontSize: '0.82rem', color: 'var(--ink-1)' }}>{idea ? idea.title : l.ref}</span>
                        </button>
                        <button
                          type="button"
                          className="hair-btn sm ghost"
                          aria-label={`移除想法 ${l.ref}`}
                          disabled={busy}
                          onClick={() => void deleteLink(l.id)}
                        >
                          ✕
                        </button>
                      </div>
                    )
                  })
                )}

                <GoalLinkPicker
                  kinds={['idea']}
                  selectedKind="idea"
                  candidates={ideaCandidates}
                  loading={ideasRes.loading}
                  busy={busy}
                  tone="gold"
                  placeholder="搜尋想法名稱或分類…"
                  submitLabel="＋ 掛載想法"
                  testIdPrefix="idea-link"
                  onAdd={addLink}
                />
              </div>
            </section>
          </>
        )}
      </StateFrame>
    </div>
  )
}
