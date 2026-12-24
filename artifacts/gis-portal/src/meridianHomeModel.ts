// MERIDIAN 首頁純邏輯（5.0.0）：今天該看的最多 3 則挑選、目標跨時態 anchor 集合推導、首頁 30 天走勢點。
// 不碰 DOM、不發請求；元件在 MeridianHome.tsx。
import { compassTelemetry, goalHash, pendingProposalsForGoal, type Goal, type GoalAiFeed } from './goalsModel'
import { viewHash, type LifeViewsPayload } from './lifeViewModel'
import type { NowCard } from './nowCards'

export const MAX_TODAY_SIGNALS = 3

/** 沒有自己網址的內容，在首頁用抽屜打開：那天、某月精華 */
export type SignalDrawer = { day: string } | { month: string }

export interface NowPushSummary {
  id: string
  tag: string
  title: string
  body: string
  href: string
  ctaLabel: string
  drawer?: SignalDrawer
}

/** 推播卡 → 首頁那一行。每種卡都要去到它標題說的那件事；'#present' 會開到不相干的面向，只留給認不得的卡 */
export function nowCardToPushSummary(c: NowCard): NowPushSummary {
  const drawer: SignalDrawer | null = c.dayDate ? { day: c.dayDate } : c.digestYm ? { month: c.digestYm } : null
  return {
    id: c.key, tag: c.why || '此刻', title: c.title, body: c.lines[0] || c.point || c.why,
    href: c.href ?? '#present', ctaLabel: '前往查看 →', ...(drawer ? { drawer } : {}),
  }
}

export interface TodaySignal {
  id: string
  kind: 'drift' | 'proposal' | 'now'
  kicker: string
  tag: string
  tagClass: string
  title: string
  body: string
  href: string
  ctaLabel: string
  hermesPrompt?: string
  drawer?: SignalDrawer
}

export interface PickTodaySignalsInput {
  goals: readonly Goal[]
  goalAi: GoalAiFeed | null
  judgedGoalProposals: ReadonlySet<string>
  lifeViews: LifeViewsPayload | null
  judgedViewProposals: ReadonlySet<string>
  nowPushes: readonly NowPushSummary[]
}

/** 挑選首頁底部「今天該看的」（嚴格上限 3 則）：優先涵蓋 目標偏航提醒、待判 AI 提案、既有 NowSection 推播 */
export function pickTodaySignals(input: PickTodaySignalsInput): TodaySignal[] {
  const driftPool: TodaySignal[] = input.goals
    .filter((g) => g.status === 'active' && (g.alignment.band === 'off' || g.alignment.band === 'drift'))
    .sort((a, b) => Math.abs(b.alignment.angle) - Math.abs(a.alignment.angle))
    .map((g) => {
      const tel = compassTelemetry(g.alignment)
      return {
        id: `drift:${g.code}`,
        kind: 'drift',
        kicker: '航向偏離',
        tag: tel.label,
        tagClass: tel.tagClass,
        title: `${g.code} ${g.title}`,
        body: g.alignment.note || `${g.alignment.band === 'off' ? '最近離得有點遠' : '最近偏了一點'}，點進去看是哪些事。`,
        href: goalHash(g.code),
        ctaLabel: '打開目標校準 →',
        hermesPrompt: `請幫我複盤目標 ${g.code}（${g.title}），為什麼偏了`,
      }
    })

  const proposalPool: TodaySignal[] = []
  for (const g of input.goals) {
    if (g.status !== 'active') continue
    const pending = pendingProposalsForGoal(g.code, input.goalAi, input.judgedGoalProposals)
    if (pending.length > 0) {
      const first = pending[0]!
      proposalPool.push({
        id: `goal-prop:${g.code}:${first.id}`,
        kind: 'proposal',
        kicker: '目標 AI 提案',
        tag: `${pending.length} 則待審`,
        tagClass: 'tag-future',
        title: first.type === 'retitle' ? `${g.code} 有 1 則方向句改寫提案` : `${g.code} 有 ${pending.length} 則過去根據提案`,
        body: first.why || (first.type === 'retitle' ? `建議改寫：「${first.text}」` : `建議連結 ${first.ref}`),
        href: goalHash(g.code),
        ctaLabel: '前往審閱提案 →',
      })
    }
  }
  for (const f of input.lifeViews?.faces ?? []) {
    if (f.proposal && !input.judgedViewProposals.has(f.proposal.id)) {
      proposalPool.push({
        id: `lv-prop:${f.id}:${f.proposal.id}`,
        kind: 'proposal',
        kicker: '人生觀待審',
        tag: '需你點頭',
        tagClass: 'tag-past',
        title: `「${f.name}」有新版主張提案`,
        body: f.proposal.why || f.proposal.text,
        href: viewHash(f.id),
        ctaLabel: '前往審閱改字 →',
      })
    }
  }

  const nowPool: TodaySignal[] = input.nowPushes.map((p) => ({
    id: `now:${p.id}`,
    kind: 'now',
    kicker: '現在推播',
    tag: p.tag,
    tagClass: 'tag-now',
    title: p.title,
    body: p.body,
    href: p.href,
    ctaLabel: p.ctaLabel,
    ...(p.drawer ? { drawer: p.drawer } : {}),
  }))

  const picked: TodaySignal[] = []
  const take = (pool: TodaySignal[]) => {
    const next = pool.shift()
    if (next && picked.length < MAX_TODAY_SIGNALS) picked.push(next)
  }

  // 第一輪：三種來源各取 1 則，讓首頁同時看見偏航、待判提案與此刻推播
  take(driftPool)
  take(proposalPool)
  take(nowPool)

  // 第二輪：不足 3 則時依優先度補滿
  for (const pool of [driftPool, proposalPool, nowPool]) {
    while (picked.length < MAX_TODAY_SIGNALS && pool.length > 0) take(pool)
  }

  return picked
}

/** 推導某個目標在首頁對應的 過去（人生觀／判準）與 此刻（面向）anchor id 集合 */
export function goalAnchorSets(goal: Goal | null | undefined): {
  views: ReadonlySet<string>
  principles: ReadonlySet<string>
  dims: ReadonlySet<string>
} {
  if (!goal) return { views: new Set(), principles: new Set(), dims: new Set() }
  const views = new Set<string>()
  const principles = new Set<string>()
  for (const l of goal.links) {
    if (l.kind === 'view') views.add(l.ref)
    else if (l.kind === 'principle') principles.add(l.ref)
  }
  return { views, principles, dims: new Set(goal.dims) }
}

// ── 跨時態光束互動狀態機（純函式） ──
export interface BeamFocusState {
  locked: string | null
  hovered: string | null
  /** 剛按「✕ 解除關聯光束」解除的目標；在滑鼠離開該卡前忽略該卡 hover */
  suppressedHover: string | null
}

export const INITIAL_BEAM_FOCUS: BeamFocusState = {
  locked: null,
  hovered: null,
  suppressedHover: null,
}

/** 決定目前該畫哪個目標的跨時態光束 */
export function activeBeamGoalCode(s: BeamFocusState): string | null {
  if (s.locked !== null) return s.locked
  if (s.hovered !== null && s.hovered !== s.suppressedHover) return s.hovered
  return null
}

/** 點擊「⟡ 檢視跨時態關聯」／「✕ 解除關聯光束」：解除後立刻不畫，且抑止該卡 hover 直到滑鼠離開 */
export function toggleBeamLock(s: BeamFocusState, code: string): BeamFocusState {
  if (s.locked === code) {
    return {
      locked: null,
      hovered: s.hovered === code ? null : s.hovered,
      suppressedHover: code,
    }
  }
  return {
    locked: code,
    hovered: s.hovered,
    suppressedHover: null,
  }
}

/** 滑鼠進入目標卡：觸控裝置（canHover=false）或剛被解除的同卡不觸發 hover */
export function enterBeamHover(s: BeamFocusState, code: string, canHover: boolean): BeamFocusState {
  if (!canHover) return s
  if (s.suppressedHover === code) return s
  return {
    locked: s.locked,
    hovered: code,
    suppressedHover: null,
  }
}

/** 滑鼠離開目標卡：清除該卡 hover 與抑止狀態，下次再進入即恢復 hover 預覽 */
export function leaveBeamHover(s: BeamFocusState, code: string): BeamFocusState {
  return {
    locked: s.locked,
    hovered: s.hovered === code ? null : s.hovered,
    suppressedHover: s.suppressedHover === code ? null : s.suppressedHover,
  }
}
