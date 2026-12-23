// 六個面向的摘要內容與卡片（財務／身體／從容／旅遊的 *SummaryBody，心智、社交的明細與卡片）。#dim/<key> 面向頁也用這裡的明細元件。
import { useMemo, useState, type ReactNode } from 'react'
import { CV, FONT, themedColor } from './theme'
import { DIMENSIONS, dimensionOf, type DimensionDef } from './dimensions'
import { Gauge } from './Gauge'
import { rawToScoreText } from './dimensionPageModel'
import { bodyFacts, calmFacts, financeFacts, mindFacts, muscleAxes, playFacts, relationFacts, type DimFacts, type Fact } from './dimFacts'
import { MIND_SCORE_BANDS, SOCIAL_SCORE_BANDS, bandTone, formatMinutesAgo, heroTone } from './format'
import { FormulaPanel, FormulaToggle, LabeledRadarChart, LockedGaugeCard, SupportStats } from './panelUi'
import { type DashboardSummary, type SiteData } from './portalApi'
import { apiFetchCompanion, apiFetchPersonActions, taipeiDateOf, visibleQuietPeople } from './companion'
import { socialRecent, type CompareWindow, type SocialLevel } from './socialRecent'
import { useAsync } from './homeHooks'
import { parseRelation } from './relationView'

// ─────────────────────────────────────────────
// 幸福指數抽屜「六面向子系統」卡片展開後的內容；數字與算法文字都在 dimFacts.ts，跟面向頁共用。
// ─────────────────────────────────────────────
const toStat = (f: Fact) => ({ label: f.label, value: f.tier && f.pct === undefined ? `${f.value}（${f.tier}）` : f.value, color: f.tone === 'good' ? CV.ok : f.tone === 'bad' ? CV.crit : f.pct != null && f.tier ? themedColor(heroTone(f.pct, true).color) : undefined, ...(f.pct != null && f.tier ? { tier: f.tier } : {}) })

function FactsBody({ facts, children }: { facts: DimFacts; children?: ReactNode }) {
  return <><SupportStats items={facts.figs.map(toStat)} />{children}<FormulaPanel rows={facts.rules} /></>
}

function FitnessForgeSummaryBody({ data }: { data: Record<string, unknown> }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.6rem', alignItems: 'center' }}>
      <div style={{ flex: '1 1 260px', minWidth: 0 }}><FactsBody facts={bodyFacts(data)} /></div>
      <LabeledRadarChart axes={muscleAxes(data)} maxValue={150} baselineFraction={100 / 150} size={220} color={CV.amber} />
    </div>
  )
}

function VikunjaSummaryBody({ data }: { data: Record<string, unknown> }) {
  const f = calmFacts(data)
  return (
    <>
      {f.todo && <div style={{ marginBottom: '1rem' }}><SupportStats items={f.todo.map(toStat)} /></div>}
      <FactsBody facts={f} />
    </>
  )
}

export const SUMMARY_BODIES: Record<string, (props: { data: Record<string, unknown> }) => React.ReactElement> = {
  'pf-cwh': ({ data }) => <FactsBody facts={financeFacts(data)} />,
  'fitnessforge': FitnessForgeSummaryBody,
  'travel': ({ data }) => <FactsBody facts={playFacts(data)} />,
  'vikunja': VikunjaSummaryBody,
}

// 以下三張對照表都由面向註冊表（dimensions.ts）推導，key 是來源子系統 id；只含「detail === 'subsystem'」的四個面向。
const subsystemMap = (pick: (d: DimensionDef) => string | null): Record<string, string> =>
  Object.fromEntries(DIMENSIONS.filter(d => d.detail === 'subsystem' && pick(d) !== null).map(d => [d.subsystemId, pick(d)!]))

/** 子系統原始值欄位（只在詳細數據裡對照顯示；vikunja 的 busyIndex 是「越高越忙」） */
export const DIMENSION_HERO_FIELD: Record<string, string> = subsystemMap(d => d.rawField)

// HHI v3 (2026-09-01) — the six dimensions come from four independently
// designed formulas with wildly different shapes (see happinessIndex.ts's
// percentile normalization comment), so "80" meant something different in
// every dial. The gauges now show each dimension's percentile rank against
// its own trailing 90-day history (from the "hhi" summary, already
// normalized server-side), not the raw formula output — the raw number
// moves to the "詳細數據" panel below instead.
const DIMENSION_NORMALIZED_FIELD: Record<string, string> = subsystemMap(d => d.scoreKey)

const DIMENSION_SUB: Record<string, string> = subsystemMap(d => d.label)

// Replaces GlassSummaryCard — one gauge tile per HHI-contributing subsystem
// that has a portal_sites row (pf-cwh/fitnessforge/vikunja/travel). Vikunja
// is special-cased: the API's busyIndex is "higher = busier", displayed
// inverted as a calm index so all six dials share "higher = better".
export function DimensionGauge({
  site,
  summary,
  hhiSummary,
  unlocked,
  onSelect,
}: {
  site: SiteData
  summary: DashboardSummary
  hhiSummary: DashboardSummary | undefined
  unlocked: boolean
  onSelect: (site: SiteData) => void
}) {
  const isLocked = site.isPrivate && !unlocked
  const [expanded, setExpanded] = useState(false)
  const Body = SUMMARY_BODIES[summary.subsystemId]
  const data = summary.data
  const rawHero = data && typeof data[DIMENSION_HERO_FIELD[summary.subsystemId] ?? ''] === 'number'
    ? data[DIMENSION_HERO_FIELD[summary.subsystemId]!] as number
    : null
  const hhiData = hhiSummary?.data
  const normalizedScore = hhiData && typeof hhiData[DIMENSION_NORMALIZED_FIELD[summary.subsystemId] ?? ''] === 'number'
    ? hhiData[DIMENSION_NORMALIZED_FIELD[summary.subsystemId]!] as number
    : null
  const tone = normalizedScore !== null ? heroTone(normalizedScore, false) : { color: CV.steelDim, label: '資料不足' }

  if (isLocked) {
    return <LockedGaugeCard label={site.name} sub={site.subtitle || DIMENSION_SUB[summary.subsystemId] || ''} onRequestUnlock={() => onSelect(site)} />
  }

  return (
    <div
      onClick={() => onSelect(site)}
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem', cursor: 'pointer',
        padding: '1rem 0.9rem 0.9rem', background: CV.panelRaised, border: `1px solid ${CV.line}`, borderRadius: '5px',
      }}
    >
      <Gauge value={normalizedScore} color={themedColor(tone.color)} />
      <div style={{ fontSize: '0.82rem', fontWeight: 600, color: CV.ink, textAlign: 'center' }}>{site.name}</div>
      <div style={{ fontFamily: FONT.mono, fontSize: '0.62rem', color: CV.steelDim, letterSpacing: '0.04em' }}>
        {normalizedScore !== null ? tone.label : (summary.status === 'pending' ? '資料準備中' : '暫時無法取得資料')}
      </div>
      {/* 目前只有 vikunja（從容指數）的資料會帶 stale 欄位——其餘三個維度
          每次開頁面都即時打原站 API，沒有「上次成功計算是多久以前」這個概
          念可言。跟 MindIndexCard／SocialIndexCard 同一套文案/樣式，通用寫
          在這裡而不是只寫在 VikunjaSummaryBody 裡，以後哪個維度也需要就不
          用再抄一次。 */}
      {data?.['stale'] === true && <div style={{ fontSize: '0.62rem', color: CV.warn }}>資料已超過 36 小時未更新</div>}
      {Body && data && (
        <div style={{ width: '100%', marginTop: '0.3rem' }} onClick={e => e.stopPropagation()}>
          <FormulaToggle expanded={expanded} onToggle={() => setExpanded(x => !x)} labelCollapsed="詳細數據 ▼" labelExpanded="收起 ▲" />
          {expanded && (
            <div style={{ marginTop: '0.5rem' }}>
              <div style={{ fontFamily: FONT.mono, fontSize: '0.6rem', color: CV.steelDim, marginBottom: '0.5rem', lineHeight: 1.5 }}>
                {rawToScoreText(rawHero, normalizedScore)}
              </div>
              <Body data={data} />
            </div>
          )}
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', paddingTop: '0.5rem', marginTop: '0.2rem', borderTop: `1px solid ${CV.line}`, fontFamily: FONT.mono, fontSize: '0.6rem' }}>
        <span style={{ color: CV.steelDim }}>{formatMinutesAgo(summary.fetchedAt)}</span>
        <span style={{ color: CV.amberDim, letterSpacing: '0.03em' }}>前往系統 ↗</span>
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────
// 心智指標（計入 HHI）— 2026-10-10 起＝0.8 × 想法分數 ＋ 0.2 × 最新一份日報 📊 分數
// （後端 lib/mindCombined.ts；資料在幸福指數摘要的 mindCombined）。取代原本的近 3 天日記篇數。
// 知識庫健康度另在 HERMES 戰情室當獨立面板，見 HermesKnowledgeHealthPanel。
// ─────────────────────────────────────────────
// 心智卡片展開的內容
function MindDetailBody({ hhiSummary }: { hhiSummary: DashboardSummary | undefined }) {
  return <FactsBody facts={mindFacts(hhiSummary?.data)} />
}

export function MindIndexCard({
  summary,
  hhiSummary,
  unlocked,
  onSelect,
}: {
  summary: DashboardSummary | undefined
  hhiSummary: DashboardSummary | undefined
  unlocked: boolean
  onSelect: () => void
}) {
  const isLocked = !unlocked
  const [expanded, setExpanded] = useState(false)
  const normalizedScore = typeof hhiSummary?.data?.['mindScore'] === 'number' ? hhiSummary.data['mindScore'] as number : null
  const tone = bandTone(normalizedScore, MIND_SCORE_BANDS)

  if (isLocked) {
    return <LockedGaugeCard label={dimensionOf('mind')!.label} sub="想法＋日報" onRequestUnlock={onSelect} />
  }

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem',
      padding: '1rem 0.9rem 0.9rem', background: CV.panelRaised, border: `1px solid ${CV.line}`, borderRadius: '5px',
    }}>
      <Gauge value={normalizedScore} color={themedColor(tone.color)} />
      <div style={{ fontSize: '0.82rem', fontWeight: 600, color: CV.ink }}>{dimensionOf('mind')!.label}</div>
      <div style={{ fontFamily: FONT.mono, fontSize: '0.62rem', color: CV.steelDim }}>
        {normalizedScore !== null ? tone.label : (hhiSummary?.status === 'error' ? '暫時無法取得資料' : '資料準備中')}
      </div>
      <div style={{ width: '100%', marginTop: '0.3rem' }}>
        <FormulaToggle expanded={expanded} onToggle={() => setExpanded(x => !x)} labelCollapsed="詳細數據 ▼" labelExpanded="收起 ▲" />
        {expanded && (
          <div style={{ marginTop: '0.5rem' }} data-testid="mind-card-detail">
            <MindDetailBody hhiSummary={hhiSummary} />
          </div>
        )}
      </div>
      <div style={{ fontFamily: FONT.mono, fontSize: '0.6rem', color: CV.steelDim, marginTop: '0.2rem' }}>
        {formatMinutesAgo(hhiSummary?.fetchedAt ?? summary?.fetchedAt ?? null)}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────
// 社交指標 (HHI v2) — 全被動日記萃取，資料來源是 social_interactions.jsonl。
// ─────────────────────────────────────────────
// 社交面向的明細（首頁卡片展開與 #dim/social 頁共用）：三個子分數、觀測日、算法
const LEVEL_LABEL: Record<SocialLevel, string> = { face: '見面', call: '通話', text: '訊息', none: '無' }

function Delta({ label, cur, prev, unit, approx }: { label: string; cur: number; prev: number; unit: string; approx?: boolean }) {
  const d = cur - prev
  return (
    <div className="hm-soc-cmp-item">
      <div className="hm-soc-cmp-label">{label}</div>
      <div className="hm-soc-cmp-num">{approx ? '約 ' : ''}{cur} {unit}</div>
      <div className={`hm-soc-delta ${d > 0 ? 'hm-soc-up' : d < 0 ? 'hm-soc-down' : ''}`}>{d > 0 ? `▲${d}` : d < 0 ? `▼${-d}` : '持平'}</div>
    </div>
  )
}

// 社交明細的「近 14 天」區：互動條、互動對象、與前 14 天比較、建議聯絡誰（資料來自 feed companion 與人物提醒動作）
function SocialRecentBlock({ pw }: { pw: string | null }) {
  const companion = useAsync(pw, apiFetchCompanion)
  const actions = useAsync(pw, apiFetchPersonActions)
  const today = taipeiDateOf(new Date().toISOString())
  const r = useMemo(() => socialRecent(companion.data, today), [companion.data, today])
  const next = useMemo(
    () => (companion.data ? visibleQuietPeople(companion.data.quietPeople, actions.data ?? [], today)[0] : undefined),
    [companion.data, actions.data, today],
  )
  if (!companion.data || !r.hasDetail) return <p className="hm-muted hm-soc-empty" data-testid="social-recent-empty">互動明細還沒推上來</p>
  const { current, previous, approx }: { current: CompareWindow; previous: CompareWindow; approx: boolean } = r.compare
  return (
    <div className="hm-soc-recent" data-testid="social-recent">
      <h3 className="hm-h3">近 14 天</h3>
      <div className="hm-soc-strip" aria-label="近 14 天互動條（今天在最右）">
        {r.strip.map((c) => (
          <span key={c.date} className={`hm-soc-cell hm-soc-${c.level}`} title={`${c.date}　${LEVEL_LABEL[c.level]}${c.names.length ? `　${c.names.join('、')}` : ''}`} />
        ))}
      </div>
      <div className="hm-soc-legend hm-muted">
        {(['face', 'call', 'text', 'none'] as const).map((k) => <span key={k}><i className={`hm-soc-cell hm-soc-${k}`} /> {LEVEL_LABEL[k]}</span>)}
      </div>
      {r.people.length > 0 && (
        <div className="hm-soc-people" aria-label="近 14 天互動對象">
          {r.people.map((p) => <span key={p.name} className="hm-soc-chip">{p.name} <b>{p.count}</b></span>)}
        </div>
      )}
      <div className="hm-soc-cmp" aria-label="與前 14 天比較">
        <Delta label="互動人數" cur={current.people} prev={previous.people} unit="人" approx={approx} />
        <Delta label="互動天數" cur={current.days} prev={previous.days} unit="天" />
        <Delta label="見面次數" cur={current.meets} prev={previous.meets} unit="次" />
      </div>
      {next && <p className="hm-soc-suggest">可以聯絡：{next.name}（{next.daysQuiet} 天沒聯絡）</p>}
    </div>
  )
}

function SocialDetailBody({ summary, pw = null }: { summary: DashboardSummary | undefined; pw?: string | null }) {
  // 舊後端沒有核心圈資料才需要近 14 天的互動
  return <FactsBody facts={relationFacts(summary?.data)}>{!parseRelation(summary?.data) && <SocialRecentBlock pw={pw} />}</FactsBody>
}

export function SocialIndexCard({
  summary,
  hhiSummary,
  unlocked,
  pw = null,
  onSelect,
}: {
  summary: DashboardSummary | undefined
  hhiSummary: DashboardSummary | undefined
  unlocked: boolean
  /** 社交明細「近 14 天」要讀 feed 與動作用的密碼 */
  pw?: string | null
  onSelect: () => void
}) {
  const isLocked = !unlocked
  const data = summary?.data
  const observedDayCount = typeof data?.['observedDayCount'] === 'number' ? data['observedDayCount'] as number : null
  const distinctPersonCount = typeof data?.['distinctPersonCount'] === 'number' ? data['distinctPersonCount'] as number : null
  const socialScore = typeof data?.['socialScore'] === 'number' ? data['socialScore'] as number : null
  const personNamesRaw = data?.['personNames']
  const personNames = Array.isArray(personNamesRaw) ? personNamesRaw.filter((v): v is string => typeof v === 'string') : null
  const stale = data?.['stale'] === true
  const [expanded, setExpanded] = useState(false)
  const normalizedScore = typeof hhiSummary?.data?.['socialScore'] === 'number' ? hhiSummary.data['socialScore'] as number : null
  const tone = bandTone(normalizedScore, SOCIAL_SCORE_BANDS)

  if (isLocked) {
    return <LockedGaugeCard label={dimensionOf('social')!.label} sub="核心圈與好時光" onRequestUnlock={onSelect} />
  }

  const showEmpty = parseRelation(data) === null && (observedDayCount === null || observedDayCount === 0 || socialScore === null)

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem',
      padding: '1rem 0.9rem 0.9rem', background: CV.panelRaised, border: `1px solid ${CV.line}`, borderRadius: '5px',
    }}>
      <Gauge value={normalizedScore} color={themedColor(tone.color)} />
      <div style={{ fontSize: '0.82rem', fontWeight: 600, color: CV.ink }}>{dimensionOf('social')!.label}</div>
      <div style={{ fontFamily: FONT.mono, fontSize: '0.62rem', color: CV.steelDim }}>
        {showEmpty ? (summary?.status === 'error' ? '暫時無法取得資料' : '近 14 天沒有日記可供觀測') : tone.label}
      </div>
      {stale && <div style={{ fontSize: '0.62rem', color: CV.warn }}>資料已超過 36 小時未更新</div>}
      {distinctPersonCount === 0 && !showEmpty && (
        <div style={{ fontSize: '0.62rem', color: CV.steel, textAlign: 'center' }}>這兩週有寫日記，但沒有和家人朋友的互動紀錄——真實的 0 分</div>
      )}
      {personNames && personNames.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', justifyContent: 'center', marginTop: '0.2rem' }}>
          {personNames.map(name => (
            <span key={name} style={{ fontSize: '0.62rem', color: CV.steel, background: CV.panelDeep, border: `1px solid ${CV.line}`, borderRadius: '999px', padding: '2px 8px' }}>{name}</span>
          ))}
        </div>
      )}
      {!showEmpty && (
        <div style={{ width: '100%', marginTop: '0.3rem' }}>
          <FormulaToggle expanded={expanded} onToggle={() => setExpanded(x => !x)} labelCollapsed="詳細數據 ▼" labelExpanded="收起 ▲" />
          {expanded && (
            <div style={{ marginTop: '0.5rem' }}>
              <SocialDetailBody summary={summary} pw={pw} />
            </div>
          )}
        </div>
      )}
      <div style={{ fontFamily: FONT.mono, fontSize: '0.6rem', color: CV.steelDim, marginTop: '0.2rem' }}>
        {formatMinutesAgo(summary?.fetchedAt ?? null)}
      </div>
    </div>
  )
}
