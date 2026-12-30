// 日子的五個層級與摘要文字。畫法在 dayWaves.js。
import { shortSeaHeadline } from './seaTimeData';


/** 海上短標：取到第一個標點為止、上限 16 字，超過才加「…」，不停在半句或未關閉引號 */
export function smartCut(s, n = 16) {
  return shortSeaHeadline(s, n);
}

export const TIME_LEVELS = [
  { id: 'day', label: '一日' },
  { id: 'week', label: '一週' },
  { id: 'month', label: '一月' },
  { id: 'quarter', label: '一季' },
  { id: 'year', label: '一年' },
];
export const LEVEL_BY_ID = Object.fromEntries(TIME_LEVELS.map((l) => [l.id, l]));

/** 依層級與資料算出「日子」副標一句話 */
export function timeRiverSummary(periods, levelId) {
  if (!periods) return '越遠越久以前';
  const lv = levelId || 'day';
  if (lv === 'day') {
    const list = periods.day || [];
    if (!list.length) return '越遠越久以前';
    const scored = list.filter((d) => typeof d.score === 'number');
    // 只有在列表實際涵蓋的報告日期範圍內、確定沒有的才算「沒有報告」
    const none = (d) => d.missing || d.noted, reported = list.filter((d) => !none(d)), first = list.reduce((a, b) => ((a.start || a.id) < (b.start || b.id) ? a : b)).start;
    const earliestReport = reported.length
      ? reported.reduce((a, b) => ((a.start || a.id) < (b.start || b.id) ? a : b)).start
      : null;
    const latestDay = list.reduce((a, b) => ((a.start || a.id) > (b.start || b.id) ? a : b)).start;
    const missing = earliestReport
      ? list.filter((d) => none(d) && d.start >= earliestReport && d.start <= latestDay).length
      : 0;
    const avg = scored.length ? Math.round(scored.reduce((a, d) => a + d.score, 0) / scored.length) : null;
    const parts = [`走得到 ${+first.slice(0, 4)} 年 ${+first.slice(5, 7)} 月`, `${reported.length} 天有日報`];
    if (avg !== null) parts.push(`幸福指數平均 ${avg}`);
    if (missing > 0) parts.push(`${missing} 天沒有報告`);
    return parts.join('，');
  }
  if (lv === 'week' || lv === 'month' || lv === 'quarter') {
    const list = periods[lv] || [];
    if (!list.length) return '越遠越久以前';
    const scored = list.filter((p) => typeof p.score === 'number');
    const avg = scored.length ? Math.round(scored.reduce((a, p) => a + p.score, 0) / scored.length) : null;
    const best = scored.length ? scored.reduce((a, b) => (b.score > a.score ? b : a)) : null;
    const unit = lv === 'week' ? `近 ${list.length} 週` : lv === 'month' ? `近 ${list.length} 個月` : `今年 ${list.length} 季`;
    const parts = [unit];
    if (avg !== null) parts.push(`幸福指數平均 ${avg}`);
    if (best) parts.push(`最亮的是${best.label}`);
    const noRep = list.find((p) => p.noReportYet);
    const main = parts.join('，');
    if (noRep && (lv === 'month' || lv === 'quarter')) {
      return `${main}・${noRep.label}還沒有${lv === 'month' ? '月報' : '季報'}`;
    }
    return main;
  }
  if (lv === 'year') {
    const ds = periods.dailyScores || [];
    const yr = (periods.year?.[0]?.id) || '2026';
    const inYear = ds.filter((x) => x.d.startsWith(yr) && typeof x.score === 'number');
    const recorded = inYear.length || (periods.day || []).filter((d) => !d.missing && !d.noted).length;
    const avg = inYear.length ? Math.round(inYear.reduce((a, x) => a + x.score, 0) / inYear.length) : null;
    const months = (periods.month || []).filter((m) => typeof m.score === 'number');
    const bestM = months.length ? months.reduce((a, b) => (b.score > a.score ? b : a)) : null;
    const parts = [`今年 ${recorded} 天有紀錄`];
    if (avg !== null) parts.push(`幸福指數平均 ${avg}`);
    if (bestM) parts.push(`最亮的是 ${bestM.label}`);
    return parts.join('，');
  }
  return '越遠越久以前';
}

/** 依幸福指數（0–100）決定燈亮度與字色；有分數即使沒報告仍點燈，沒分數不點燈 */
export function scoreVisual(p) {
  if (typeof p.score === 'number') {
    if (p.score <= 62) return { col: [0.92, 0.64, 0.58], lamp: 0.38 };
    if (p.score >= 80) return { col: [1.0, 0.89, 0.56], lamp: 1.15 };
    return { col: [0.97, 0.95, 0.90], lamp: 0.72 };
  }
  return { col: p.missing ? [0.56, 0.60, 0.66] : [0.96, 0.94, 0.88], lamp: 0 };
}

/** 海上期別文字：缺報告不放字（只留淡漣漪），沒標題只寫期別名，有標題取 16 字內乾淨短標 */
export function formatPeriodSeaText(p) {
  if (p.missing) return '';
  if (p.noReportYet) return p.label;
  const short = shortSeaHeadline(p.title, 16);
  if (!short || short === p.label) return p.label;
  return `${p.label}　${short}`;
}
