// 六個面向的關鍵數字與算法文字：首頁卡片（DimensionCards.tsx）與面向頁（DimStories.tsx、DimensionPage.tsx）共用，兩邊才不會各說各話。純函式。
import { formatPct, formatTWD, heroTone } from './format'
import { relationFormulaText } from './hhiV4Api'
import { parsePlay } from './playView'
import { parseRelation } from './relationView'

export interface Fact {
  label: string
  value: string
  /** 這個數字怎麼來（算法區用） */
  formula?: string
  tone?: 'good' | 'bad'
  /** 0–100 的程度值：面向頁畫成橫條，卡片用來上色 */
  pct?: number | null
  tier?: string
}
export interface DimFacts { figs: Fact[]; rules: Array<{ label: string; formula?: string }> }

type Data = Record<string, unknown> | null | undefined
const num = (d: Data, k: string): number | null => (typeof d?.[k] === 'number' ? d[k] as number : null)
const sign = (n: number | null): Fact['tone'] => (n === null ? undefined : n >= 0 ? 'good' : 'bad')
const facts = (rule: { label: string; formula: string }, figs: Fact[]): DimFacts => ({ figs, rules: [rule, ...figs] })

export function financeFacts(d: Data): DimFacts {
  const assets = num(d, 'totalAssetsTWD'), twrr = num(d, 'twrr'), mwrr = num(d, 'mwrr'), pacing = num(d, 'pacingIndex')
  return facts({ label: '財務自由（來源：人生自由指數）', formula: '資產分／報酬分／休假配速分，各自正規化到 0-100 後取平均（缺項就用剩下的取平均，不會整個是 0）' }, [
    { label: '總資產', value: assets !== null ? formatTWD(assets) : '—', formula: '目前資產總市值（最新一筆快照）' },
    { label: 'TWRR', value: formatPct(twrr), tone: sign(twrr), formula: '時間加權報酬率——排除加減碼時機影響，純看資產本身的報酬表現' },
    { label: 'MWRR', value: formatPct(mwrr), tone: sign(mwrr), formula: '金額加權報酬率——考慮加減碼金額與時機，反映實際到手的報酬' },
    { label: '休假配速', value: pacing !== null ? `${Math.round(pacing * 100)}%` : '—', formula: '休假進度 ÷ 年度時間進度，100% = 剛好照今年時間進度休假' },
  ])
}

export function bodyFacts(d: Data): DimFacts {
  const weekly = num(d, 'weeklyScore'), trend = num(d, 'trendPct'), balance = num(d, 'balanceScore'), coverage = num(d, 'coverageScore'), bonus = num(d, 'activityBonusPoints') ?? 0
  return facts({ label: '身體（來源：運動習慣指數）', formula: '訓練量分／覆蓋分／均衡分／趨勢分，各自正規化到 0-100 後取平均（缺項就用剩下的取平均）' }, [
    { label: '本週積分', value: weekly !== null ? weekly.toLocaleString('zh-TW') : '—', formula: '本週各筆訓練紀錄的加權分數總和（原始累積量，未經配速調整）' },
    { label: '趨勢', value: trend !== null ? `${trend >= 0 ? '+' : ''}${trend.toFixed(1)}%` : '—', tone: sign(trend), formula: '本週至今 vs 近 4 週同一段時間平均；平均基準太小或缺資料時，改比「目前配速 vs 個人平均配速」' },
    { label: '覆蓋率', value: coverage !== null ? `${coverage}%` : '—', ...(bonus > 0 ? { tier: `含活動量 +${bonus}%` } : {}), formula: '本週肌群雷達圖多邊形面積 ÷ 每軸都達 100% 維持量時的面積，越高代表整體訓練量越飽滿；活動量（例如步數）另外加成，封頂 +10%' },
    { label: '均衡度', value: balance !== null ? `${balance}%` : '—', formula: '最弱肌群複合分 ÷ 最強肌群複合分（複合分 = 組數 40% + 容量 60%），數字越低代表落差越大' },
  ])
}

const MUSCLES = ['胸', '背', '腿', '肩', '二头肌', '核心', '臀', '三头肌', '有氧']
/** 九個肌群的複合分（100＝維持量）；來源欄位是簡體，顯示用繁體 */
export function muscleAxes(d: Data): Array<{ label: string; value: number | null }> {
  const list = Array.isArray(d?.['muscleComposites']) ? d['muscleComposites'] as Array<{ name: string; composite: number }> : []
  return MUSCLES.map((name) => ({ label: name.replace('头', '頭'), value: list.find((m) => m.name === name)?.composite ?? null }))
}

/** todo＝今天要做什麼（舊資料列沒有就是 null）；figs＝忙碌指數的四個成分 */
export function calmFacts(d: Data): DimFacts & { todo: Fact[] | null } {
  const diag = (label: string, key: string, formula: string): Fact => {
    const pct = num(d, key)
    return { label, value: pct !== null ? String(pct) : '—', pct, formula, ...(pct !== null ? { tier: heroTone(pct, true).label } : {}) }
  }
  const figs = [
    diag('逾期壓力', 'overdueScore', '目前逾期任務的嚴重程度（數量、逾期天數），對比近三個月基準'),
    diag('近期負荷', 'loadScore', '近期任務負荷 ÷ 長期平均負荷（ACWR 概念），比值越高代表最近突然變忙'),
    diag('停滯程度', 'stagnationScore', '任務長期沒有進展、卡住不動的程度'),
    diag('拖延程度', 'completionScore', '過去 90 天準時完成率的反向指標（指數衰減加權，越近期權重越高），數字越高代表越常拖延'),
  ]
  const ta = d?.['taskActions'] && typeof d['taskActions'] === 'object' ? d['taskActions'] as Record<string, unknown> : null
  const overdue = num(ta, 'overdue'), dueToday = num(ta, 'dueToday'), dueNext7 = num(ta, 'dueNext7'), doneWeek = num(ta, 'doneWeek')
  const todo: Fact[] | null = overdue !== null && dueToday !== null && dueNext7 !== null && doneWeek !== null ? [
    { label: '已逾期', value: String(overdue), ...(overdue > 0 ? { tone: 'bad' as const } : {}), formula: '未完成、到期日早於今天的任務數' },
    { label: '今天到期', value: String(dueToday), formula: '未完成、到期日是今天（台北時間）的任務數' },
    { label: '7 天內到期', value: String(dueNext7), formula: '未完成、到期日在明天到 7 天後的任務數' },
    { label: '近 7 天完成', value: String(doneWeek), formula: '近 7 天（含今天）標記完成的任務數；沒有完成時間的不計' },
  ] : null
  return { todo, figs, rules: [...(todo ?? []), { label: '從容（來源：從容指數）', formula: '100 － 忙碌指數（忙碌指數 = 逾期壓力／近期負荷／停滯程度／拖延程度四項加權平均，每天由 Python 服務算一次）。數字越高代表越從容' }, ...figs] }
}

export function playFacts(d: Data): DimFacts {
  const play = parsePlay(d)
  if (play) {
    return facts({ label: '玩樂（來源：遊記＋美食地圖＋作品紀錄＋放假）', formula: '玩樂分 ＝ 體驗池換算分 ＋ 期待加分（排定的旅行、30 天內上市的想玩作品，合計最多 +5）。旅行日 4 點（半衰期 10 天）、新店 1／收藏 2（5 天）、作品 3★ 0.5／4★ 2／5★ 4（5 天，5★ 10 天）、放假一天 0.5（5 天）；上班日照半衰期慢慢退，放假日只退三分之一，剩餘點數加總就是體驗池' }, [
      { label: '玩樂分', value: play.score !== null ? String(play.score) : '—', formula: '體驗池換算成 0–100 的分數，再加期待加分' },
      { label: '體驗池', value: String(Math.round(play.pool * 10) / 10), formula: '近期體驗（旅行、新店、作品、放假）剩餘點數的總和；每筆給點數後慢慢退（餘韻），放假日只退上班日的三分之一' },
      ...(play.rest ? [{ label: '放假', value: play.rest.today ? `今天${play.rest.today} +${play.rest.todayPoints}` : String(play.rest.remain), formula: `週六、週日、國定假日和個人請假，什麼都不做也算休息，一天加 0.5 點，請幾小時就照比例；近期放假還留著 ${play.rest.remain} 點，已含在體驗池裡` }] : []),
      { label: '期待加分', value: play.anticipation > 0 ? `+${play.anticipation}` : '無', formula: `有已排定但還沒發生的旅行、或 30 天內上市的想玩作品給期待加分，兩者合計最多 +5${play.upcomingWishes.length > 0 ? `（目前期待：${play.upcomingWishes.join('、')}）` : ''}` },
    ])
  }
  // 舊後端沒有體驗池：退回舊旅遊算法
  const days = num(d, 'daysSinceLastTrip'), recency = num(d, 'recencyScore'), frequency = num(d, 'frequencyScore'), days180 = num(d, 'tripDaysLast180')
  const food = num(d, 'foodScore'), visits = num(d, 'foodVisitsLast90')
  const last = typeof d?.['lastTripEndDate'] === 'string' ? d['lastTripEndDate'] : null
  return facts({ label: '玩樂（來源：遊記＋美食地圖，舊後端算法）', formula: visits !== null ? 'travelScore = clamp(round(0.4 × Recency + 0.4 × Frequency + 0.2 × 美食) + 期待加分, 0, 100)——旅行（遊記）與吃好料（美食地圖）一起算' : 'travelScore = clamp(round(0.5 × Recency + 0.5 × Frequency) + 期待加分, 0, 100)——要維持一定的整體旅遊頻率，不是只看距上次旅行天數' }, [
    { label: '距上次旅行', value: days !== null ? `${days} 天` : '尚無紀錄', formula: '距離最近一次已結束行程的天數（還沒發生的計畫中行程不算）——換算成 recency 子分數' },
    { label: '最近一次行程結束', value: last ? new Date(last).toLocaleDateString('zh-TW') : '—', formula: '旅遊紀錄裡最近一筆已結束行程的結束日期' },
    { label: 'Recency 子分數', value: recency !== null ? String(recency) : '—', formula: '3 天內剛玩回來 = 100 分，之後線性遞減，約 93 天沒出去玩 = 0 分' },
    { label: 'Frequency 子分數', value: frequency !== null ? String(frequency) : '—', formula: `min(100, round(近 180 天累積行程天數 ÷ 20 × 100))${days180 !== null ? `（目前近 180 天累積 ${days180} 天）` : ''}` },
    ...(visits !== null ? [{ label: '美食子分數', value: food !== null ? String(food) : '—', formula: `近 90 天吃過的美食地點 ÷ 6 × 100，上限 100（目前 ${visits} 間；來源：美食地圖，狀態為去過／愛店）` }] : []),
    { label: '期待加分', value: d?.['hasUpcomingTrip'] === true ? `+${num(d, 'anticipationBonus') ?? 0}` : '無', formula: '有已排定但還沒發生的行程 +5 分（開關預設開啟）' },
  ])
}

export function relationFacts(d: Data): DimFacts {
  const r = parseRelation(d)
  const text = (n: number | null) => (n !== null ? String(n) : '—')
  if (r) {
    return facts({ label: r.retired ? '關係（退休模式，計入幸福指數）' : '關係（計入幸福指數）', formula: relationFormulaText(r.retired) }, [
      { label: '照顧率', value: text(r.careScore), formula: '核心圈裡有多少人在他們各自的節奏內被聯絡到（超過節奏就扣）' },
      { label: '好時光', value: text(r.goodTimeScore), formula: '最近有沒有好好相處：見面、通話等互動的累積，深聊、吃飯出遊、互相幫忙的點數加倍；同事看互動性質（社交算、公事不算）' },
    ])
  }
  const observed = num(d, 'observedDayCount')
  return facts({ label: '關係（舊後端算法，計入幸福指數）', formula: 'socialScore = round(0.35 × 廣度 + 0.35 × 互動強度 + 0.30 × 規律)' }, [
    { label: '廣度', value: text(num(d, 'breadthScore')), formula: '100 × (1 − e^(−人數/4))：近 14 天互動過的不重複家人朋友（不含同事）；4 人 ≈ 63、8 人 ≈ 86，不封頂' },
    { label: '互動強度', value: text(num(d, 'intensityScore')), formula: '100 × (1 − e^(−點數/20))：近 14 天見面 3 點／通話 2 點／訊息 1 點，同事與業務往來 × 0.25' },
    { label: '規律', value: text(num(d, 'connectionRateScore')), formula: 'round(近 14 天有和家人朋友互動的觀測日數 ÷ 觀測日數 × 100)' },
    { label: '觀測日／互動天數', value: observed !== null ? `${num(d, 'daysWithInteraction') ?? 0} / ${observed}` : '—', formula: '觀測日＝近 14 天當天有寫日記（≥1 篇）' },
  ])
}

export type MindKind = 'ideasNew' | 'ideasDone' | 'insights' | 'tasks'
export interface MindCombinedData {
  score: number | null
  /** 還有餘韻的件數（一件過 halfLife 天剩一半） */
  pool?: number
  /** 今天四項各幾件；讀不到或舊後端沒有＝null／undefined */
  counts?: Record<MindKind, number> | null
  /** 今天是哪幾件 */
  items?: Array<{ kind: MindKind; text: string }>
  halfLife?: number
  halfPool?: number
  /** 舊後端的日報自評；現在沒有 */
  report?: { date: string; total: number; parts: Array<{ label: string; value: number; note: string }> } | null
}
export const MIND_KIND_LABEL: Record<MindKind, string> = { ideasNew: '新想法', ideasDone: '已實現想法', insights: '心得', tasks: '完成任務' }
const MIND_KINDS = Object.keys(MIND_KIND_LABEL) as MindKind[]

/** d＝hhi 摘要的 data（心智的明細放在 mindCombined） */
export const mindOf = (d: Data): MindCombinedData | null => (d?.['mindCombined'] ?? null) as MindCombinedData | null

export function mindFacts(d: Data): DimFacts {
  const mc = mindOf(d), c = mc?.counts ?? null, life = mc?.halfLife ?? 3, half = mc?.halfPool ?? 12
  const total = c ? MIND_KINDS.reduce((n, k) => n + c[k], 0) : null
  return facts({ label: '心智指標（計入幸福指數）', formula: `新想法＋已實現想法＋心得＋完成任務，每件算 1；做完當天全算，每過 ${life} 天剩一半。還有餘韻的加起來 ${half} 件＝50 分，越多越慢` }, [
    { label: '今天', value: total !== null ? `${total} 件` : '—', formula: mc?.pool !== undefined ? `四項加起來；連同前幾天的餘韻現在有 ${mc.pool} 件` : '四項加起來' },
    ...MIND_KINDS.map((k): Fact => ({ label: MIND_KIND_LABEL[k], value: c ? String(c[k]) : '—' })),
  ])
}

/** 今天是哪幾件（海上點開心智時列出來） */
export const mindItems = (d: Data): Array<[string, string]> => (mindOf(d)?.items ?? []).map((x) => [MIND_KIND_LABEL[x.kind] ?? '', x.text])

/** 面向 key → 數字與算法；summary＝該子系統的 data，hhi＝幸福指數摘要的 data（心智用） */
export function factsOf(key: string, summary: Data, hhi: Data): DimFacts | null {
  if (key === 'mind') return hhi ? mindFacts(hhi) : null
  if (!summary) return null
  switch (key) {
    case 'lifeFreedom': return financeFacts(summary)
    case 'fitness': return bodyFacts(summary)
    case 'calm': return calmFacts(summary)
    case 'travel': return playFacts(summary)
    case 'social': return relationFacts(summary)
    default: return null
  }
}
