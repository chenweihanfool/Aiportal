// 目標分頁（5.0.0，對應 spec C5，掛在 #future 目標分頁）：
// 目標列表（進行中與其他狀態切換）、新增目標（含 409 上限 3 個處理）、狀態切換、點進 #goal/<code> 聚焦室。
import { useMemo, useState, type FormEvent } from 'react'
import { GoalCompassMini } from './GoalCompass'
import { StateFrame } from './StateFrame'
import { prefillHermesChat } from './chatView'
import { DIMENSIONS } from './dimensions'
import { apiCreateGoal, apiFetchGoals, apiUpdateGoal, GoalApiError } from './goalsApi'
import {
  activeDaysSince, checkpointStats, compassTelemetry, GOAL_STATUS_LABEL, goalHash, MAX_ACTIVE_GOALS, sortGoals,
  type Goal, type GoalDimKey, type GoalStatus,
} from './goalsModel'
import { useAsync, useNow } from './homeHooks'
import { blockState, taipeiDate } from './homeView'
import { goto } from './navBack'

type FilterKind = 'active' | 'all' | 'other'

export function GoalsPanel({
  pw,
  onRequestUnlock,
}: {
  pw: string | null
  onRequestUnlock: () => void
}) {
  const now = useNow()
  const nowMs = now.getTime()
  const todayIso = taipeiDate(now)

  const goalsRes = useAsync(pw, apiFetchGoals)
  const [filter, setFilter] = useState<FilterKind>('active')
  const [creating, setCreating] = useState(false)
  const [title, setTitle] = useState('')
  const [detail, setDetail] = useState('')
  const [dims, setDims] = useState<GoalDimKey[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const allGoals = useMemo(() => sortGoals(goalsRes.data ?? []), [goalsRes.data])
  const activeCount = useMemo(() => allGoals.filter((g) => g.status === 'active').length, [allGoals])
  const visibleGoals = useMemo(() => {
    if (filter === 'active') return allGoals.filter((g) => g.status === 'active')
    if (filter === 'other') return allGoals.filter((g) => g.status !== 'active')
    return allGoals
  }, [allGoals, filter])

  const st = blockState({
    unlocked: !!pw,
    loading: goalsRes.loading,
    error: goalsRes.error,
    hasData: goalsRes.data !== null,
    empty: false,
    nowMs,
  })

  const toggleDim = (k: GoalDimKey) => {
    setDims((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]))
  }

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    if (!pw || busy) return
    const t = title.trim()
    if (!t) { setErr('請輸入目標方向句（1～80 字）'); return }
    setBusy(true)
    setErr(null)
    try {
      const created = await apiCreateGoal(pw, { title: t, detail: detail.trim() || undefined, dims })
      setTitle('')
      setDetail('')
      setDims([])
      setCreating(false)
      goalsRes.reload()
      goto(goalHash(created.code))
    } catch (ex) {
      setErr(ex instanceof GoalApiError ? ex.message : '建立目標失敗')
    } finally {
      setBusy(false)
    }
  }

  const handleStatusChange = async (g: Goal, next: GoalStatus) => {
    if (!pw || busy || g.status === next) return
    setBusy(true)
    setErr(null)
    try {
      await apiUpdateGoal(pw, g.code, { status: next })
      goalsRes.reload()
    } catch (ex) {
      setErr(ex instanceof GoalApiError ? ex.message : '更新狀態失敗')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div data-testid="goals-panel">
      <div className="context-bar" style={{ borderTop: 'none' }}>
        <div className="context-bar-left">
          <span className="m-kicker m-kicker-future">
            GOALS // 總體方向（進行中 {activeCount}/{MAX_ACTIVE_GOALS}）
          </span>
          <div style={{ display: 'flex', gap: 6 }}>
            {([
              ['active', `進行中（${activeCount}）`],
              ['all', `全部（${allGoals.length}）`],
              ['other', `非進行中（${allGoals.length - activeCount}）`],
            ] as const).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                className={`hair-btn sm${filter === k ? ' gold' : ''}`}
                aria-pressed={filter === k}
                onClick={() => setFilter(k)}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
        {pw && (
          <button
            type="button"
            className={`hair-btn sm${creating ? '' : ' gold'}`}
            data-testid="goal-new-toggle"
            onClick={() => { setErr(null); setCreating((v) => !v) }}
          >
            {creating ? '取消新增' : '＋ 新增目標'}
          </button>
        )}
      </div>

      {err && (
        <div role="alert" style={{ padding: '10px 14px', margin: '12px 0', border: '1px solid rgba(255,119,107,0.45)', background: 'var(--crit-dim)', color: '#ffb3aa', fontSize: '0.82rem' }}>
          {err}
        </div>
      )}

      {creating && pw && (
        <form className="goal-create-form" onSubmit={handleCreate} data-testid="goal-create-form">
          <div className="m-kicker m-kicker-future">NEW GOAL // 設定新方向（同時進行中上限 {MAX_ACTIVE_GOALS} 個）</div>
          <input
            type="text"
            className="line-input"
            data-testid="goal-title-input"
            maxLength={80}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="方向句（1～80 字，例如：把時間自主權拉回自己手上）"
            required
          />
          <textarea
            className="line-textarea"
            data-testid="goal-detail-input"
            rows={2}
            maxLength={300}
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            placeholder="補充說明（選填，0～300 字）"
          />
          <div>
            <div className="m-kicker" style={{ marginBottom: 6 }}>相關生活面向（用來對準此刻遙測）</div>
            <div className="goal-dim-picks">
              {DIMENSIONS.map((d) => {
                const k = d.key as GoalDimKey
                const on = dims.includes(k)
                return (
                  <button
                    key={d.key}
                    type="button"
                    className="goal-dim-pick"
                    aria-pressed={on}
                    onClick={() => toggleDim(k)}
                  >
                    {d.icon} {d.label}
                  </button>
                )
              })}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" className="hair-btn gold" data-testid="goal-create-submit" disabled={busy}>
              {busy ? '建立中…' : '建立目標並進入聚焦室 ▸'}
            </button>
            <button type="button" className="hair-btn" onClick={() => setCreating(false)}>取消</button>
          </div>
        </form>
      )}

      <StateFrame status={st} source="目標清單" onRequestUnlock={onRequestUnlock} onRetry={goalsRes.reload}>
        {visibleGoals.length === 0 ? (
          <div style={{ padding: '28px 0' }}>
            <p className="m-muted" style={{ margin: '0 0 12px', fontSize: '0.86rem' }}>
              {filter === 'active' ? '目前沒有進行中的目標。點右上角「＋ 新增目標」開始設定你的總體方向。' : '這個分類下沒有目標。'}
            </p>
          </div>
        ) : (
          <section className="future-vectors" aria-label="目標清單">
            {visibleGoals.map((g) => {
              const tel = compassTelemetry(g.alignment)
              const cps = checkpointStats(g.checkpoints)
              const linkedIdeas = g.links.filter((l) => l.kind === 'idea').length
              const days = activeDaysSince(g.createdAt, todayIso)
              return (
                <article key={g.code} className="future-vec-col" data-testid={`goal-card-${g.code}`}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span className="m-kicker m-kicker-future">{g.code}</span>
                        <span className="vector-deg" style={{ color: tel.color }}>{tel.signStr}</span>
                        <span className={`tag-line ${tel.tagClass}`}>{tel.label}</span>
                        <span className="tag-line">{GOAL_STATUS_LABEL[g.status]}</span>
                      </div>
                      <h3 style={{ margin: '10px 0 6px', fontSize: '1.08rem', lineHeight: 1.42 }}>{g.title}</h3>
                      {g.detail && <p className="m-muted" style={{ margin: 0, fontSize: '0.82rem' }}>{g.detail}</p>}
                    </div>
                    <GoalCompassMini alignment={g.alignment} />
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', paddingTop: 10, borderTop: '1px dashed var(--hair)' }}>
                    <span className="m-mono m-dim" style={{ fontSize: '0.72rem' }}>
                      檢查點 {cps.done}/{cps.total} ・ 掛載想法 {linkedIdeas} 則{days !== null ? ` ・ D+${days}` : ''}
                    </span>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <select
                        aria-label={`${g.code} 狀態`}
                        className="line-select"
                        value={g.status}
                        disabled={busy}
                        onChange={(e) => void handleStatusChange(g, e.target.value as GoalStatus)}
                      >
                        {(['active', 'paused', 'done', 'dropped'] as const).map((s) => (
                          <option key={s} value={s}>{GOAL_STATUS_LABEL[s]}</option>
                        ))}
                      </select>
                      <button type="button" className="hair-btn sm gold" onClick={() => goto(goalHash(g.code))}>
                        進入聚焦室 ▸
                      </button>
                      <button
                        type="button"
                        className="hair-btn sm ghost"
                        onClick={() => prefillHermesChat(`請幫我檢視目標 ${g.code}（${g.title}）最近的對準與偏航證據`)}
                      >
                        ◈ 問 HERMES
                      </button>
                    </div>
                  </div>
                </article>
              )
            })}
          </section>
        )}
      </StateFrame>
    </div>
  )
}
