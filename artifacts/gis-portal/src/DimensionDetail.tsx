// 面向頁（#dim/<key>）的「分數怎麼來」內容與相關連結。
import { type DimLink } from './DimensionPage'
import { CV, FONT } from './theme'
import { MindDetailBody, SUMMARY_BODIES, SocialDetailBody } from './DimensionCards'
import { dimensionOf } from './dimensions'
import { rawToScoreText } from './dimensionPageModel'
import { formatMinutesAgo } from './format'
import { parseRelation } from './relationView'
import { parsePlay } from './playView'
import { PlayPanel, RelationPanel } from './PlayRelationBodies'
import { type DashboardSummary, type SiteData } from './portalApi'

// ─────────────────────────────────────────────
// 面向頁（#dim/<key>）的「分數怎麼來」與相關連結。各面向的原始數據元件沿用首頁卡片展開用的同一批
// （*SummaryBody／MindDetailBody／SocialDetailBody），所以首頁卡片與面向頁不會各說各話。
// ─────────────────────────────────────────────
export function DimensionDetail({ dimKey, dashboard, pw = null }: { dimKey: string; dashboard: DashboardSummary[]; pw?: string | null }) {
  const hhiSummary = dashboard.find(d => d.subsystemId === 'hhi')
  const def = dimensionOf(dimKey)
  if (!def) return null
  if (def.detail === 'subsystem') {
    const subId = def.subsystemId
    const summary = dashboard.find(d => d.subsystemId === subId)
    const Body = SUMMARY_BODIES[subId]
    const data = summary?.data
    if (!summary || !data || !Body) return null
    const raw = def.rawField && typeof data[def.rawField] === 'number' ? data[def.rawField] as number : null
    const normalized = typeof hhiSummary?.data?.[def.scoreKey] === 'number' ? hhiSummary.data[def.scoreKey] as number : null
    return (
      <div>
        <div style={{ fontFamily: FONT.mono, fontSize: '0.64rem', color: CV.steelDim, marginBottom: '0.6rem', lineHeight: 1.6 }}>
          {rawToScoreText(raw, normalized)}
        </div>
        {data['stale'] === true && <div style={{ fontSize: '0.68rem', color: CV.warn, marginBottom: '0.5rem' }}>資料已超過 36 小時未更新</div>}
        <Body data={data} pw={pw} />
        <div style={{ fontFamily: FONT.mono, fontSize: '0.6rem', color: CV.steelDim, marginTop: '0.6rem' }}>{formatMinutesAgo(summary.fetchedAt)}</div>
      </div>
    )
  }
  if (def.detail === 'mind') {
    return (
      <div>
        <MindDetailBody hhiSummary={hhiSummary} />
        <div style={{ fontFamily: FONT.mono, fontSize: '0.6rem', color: CV.steelDim, marginTop: '0.6rem' }}>{formatMinutesAgo(hhiSummary?.fetchedAt ?? null)}</div>
      </div>
    )
  }
  if (def.detail === 'social') {
    const summary = dashboard.find(d => d.subsystemId === 'social-index')
    const data = summary?.data
    if (!summary || !data) return null
    const observed = typeof data['observedDayCount'] === 'number' ? data['observedDayCount'] as number : null
    const names = Array.isArray(data['personNames']) ? (data['personNames'] as unknown[]).filter((v): v is string => typeof v === 'string') : []
    const hasRelation = parseRelation(data) !== null
    if (!hasRelation && (observed === null || observed === 0)) return <p className="hm-note">近 14 天沒有日記可供觀測，所以還算不出關係分數。</p>
    return (
      <div>
        {data['stale'] === true && <div style={{ fontSize: '0.68rem', color: CV.warn, marginBottom: '0.5rem' }}>資料已超過 36 小時未更新</div>}
        {!hasRelation && names.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '0.7rem' }} aria-label="近 14 天互動的家人朋友">
            {names.map(n => <span key={n} style={{ fontSize: '0.68rem', color: CV.steel, background: CV.panelDeep, border: `1px solid ${CV.line}`, borderRadius: '999px', padding: '2px 9px' }}>{n}</span>)}
          </div>
        )}
        <SocialDetailBody summary={summary} hhiSummary={hhiSummary} pw={pw} />
        <div style={{ fontFamily: FONT.mono, fontSize: '0.6rem', color: CV.steelDim, marginTop: '0.6rem' }}>{formatMinutesAgo(summary.fetchedAt)}</div>
      </div>
    )
  }
  return null
}

/** 玩樂、關係面向頁直接看得到的操作區（登記、清單、核心圈）；其他面向、未解鎖、舊後端沒有資料＝null */
export function DimensionPanel({ dimKey, dashboard, pw }: { dimKey: string; dashboard: DashboardSummary[]; pw: string | null }) {
  if (!pw) return null
  if (dimKey === 'travel') {
    const play = parsePlay(dashboard.find(d => d.subsystemId === 'travel')?.data)
    return play ? <PlayPanel play={play} pw={pw} /> : null
  }
  if (dimKey === 'social') {
    const relation = parseRelation(dashboard.find(d => d.subsystemId === 'social-index')?.data)
    return relation ? <RelationPanel relation={relation} pw={pw} /> : null
  }
  return null
}

export function dimensionLinks(dimKey: string, sites: SiteData[], open: (s: SiteData) => void): DimLink[] {
  const out: DimLink[] = []
  const def = dimensionOf(dimKey)
  const site = def?.detail === 'subsystem' ? sites.find(s => s.subsystemId === def.subsystemId) : undefined
  if (site && site.links[0]?.url) out.push({ label: `前往 ${site.name} ↗`, onClick: () => open(site) })
  if (dimKey === 'travel') out.push({ label: '遊記 →', hash: 'trips' }, { label: '美食及旅遊地圖 →', hash: 'food' })
  if (dimKey === 'mind') out.push({ label: '時間軸（日報分數）→', hash: 'graph/timeline' })
  if (dimKey === 'social') out.push({ label: '卷宗 →', hash: 'dossier' })
  return out
}
