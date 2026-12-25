// 不是六個面向、但用同一種場景的頁（6.4.0）：名字、網址，與底下接著走的門。
import { TAB_LIST } from './timeRulerModel'

export type RoomKey = 'ideas' | 'views' | 'rules' | 'thought' | 'maybe' | 'hearts' | 'handbook' | 'topic' | 'desk' | 'reports' | 'repos' | 'year' | 'route' | 'around' | 'crew' | 'day' | 'tlWeek' | 'tlMonth' | 'tlQuarter' | 'tlYear'
type Side = 'future' | 'past' | 'present'
export const ROOMS: Record<RoomKey, { label: string; home: string; side: Side }> = {
  ideas: { label: '想法庫', home: '#ideas', side: 'future' }, views: { label: '人生觀', home: '#past/views', side: 'future' }, rules: { label: '判準', home: '#past/principles', side: 'future' },
  thought: { label: '思想脈絡', home: '#past/thought', side: 'future' }, maybe: { label: '可能的想法', home: '#future/maybe', side: 'future' },
  hearts: { label: '心得', home: '#past/islands', side: 'past' }, desk: { label: '案件與人', home: '#past/dossier', side: 'past' }, reports: { label: '報告', home: '#past/reports', side: 'past' },
  handbook: { label: '知識', home: '#knowledge', side: 'past' }, topic: { label: '知識', home: '#knowledge', side: 'past' }, repos: { label: '倉庫', home: '#repos', side: 'past' },
  crew: { label: '誰在一起', home: '#past/dossier', side: 'past' },
  year: { label: '年度回顧', home: '#year', side: 'present' }, around: { label: '附近美食', home: '#food/nearby', side: 'present' }, route: { label: '知識庫架構', home: '#architecture', side: 'past' },
  day: { label: '時間軸', home: '#past/timeline', side: 'past' },
  tlWeek: { label: '週報', home: '#past/timeline/week', side: 'past' },
  tlMonth: { label: '月報', home: '#past/timeline/month', side: 'past' },
  tlQuarter: { label: '季報', home: '#past/timeline/quarter', side: 'past' },
  tlYear: { label: '年報', home: '#past/timeline/year', side: 'past' },
}
export const isRoom = (k: string | null): k is RoomKey => k !== null && Object.prototype.hasOwnProperty.call(ROOMS, k)
/** 同一側的其他頁 */
export const doorsOf = (side: Side): ReadonlyArray<{ label: string; hash: string }> =>
  side === 'future' ? TAB_LIST.future : side === 'present' ? [{ label: '年度回顧', hash: '#year' }, { label: '附近美食', hash: '#food/nearby' }, { label: '玩樂', hash: '#dim/travel' }, { label: '過得怎樣', hash: '#present' }] : [TAB_LIST.past[0]!, { label: '知識', hash: '#knowledge' }, TAB_LIST.past[2]!, TAB_LIST.past[3]!, { label: '倉庫', hash: '#repos' }, TAB_LIST.past[1]!, { label: '架構', hash: '#architecture' }]
