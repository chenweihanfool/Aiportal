// 首頁「今天 ▲」的事件明細（幸福指數 v4，規格 §A2）：哪件事讓幸福值動了多少，加總等於今天的變化。純函式。
//   面向的影響＝0.85×權重×(今天面向分−前一筆面向分)；最弱面向修正的變化另列一項。
//   有事件池的面向（玩樂、關係、心智）再拆成：今天的每件事（依點數分攤「有今天的事」與「沒有」的差）＋餘韻消退與其他。
//   四捨五入與缺資料面向的權重重分配收進最後的「其他」，所以加總一定對得上。
import { DIMENSION_KEYS, type DimensionKey, type DimensionScores } from "./happinessDimensionHistory";

export interface TodayEvent { label: string; points: number }
/** 某個面向「拿掉今天的事」會是幾分，以及今天有哪些事 */
export interface DimensionToday { without: number | null; events: TodayEvent[] }
export interface TodayItem { dim: DimensionKey | null; label: string; value: number }

export interface TodayItemsInput {
  delta: number;
  now: DimensionScores;
  previous: DimensionScores;
  weights: Record<DimensionKey, number>;
  weakestLinkWeight: number;
  parts?: Partial<Record<DimensionKey, DimensionToday>>;
}

const round1 = (x: number) => Math.round(x * 10) / 10;
const DIM_LABEL: Record<DimensionKey, string> = { lifeFreedom: "財務自由", fitness: "身體", calm: "從容", mind: "心智", social: "關係", travel: "玩樂" };

const rest = (k: DimensionKey, d: number) => `${DIM_LABEL[k]}：${d < 0 ? "餘韻消退" : "其他變化"}`;

export function todayItemsOf(inp: TodayItemsInput): TodayItem[] {
  const keys = DIMENSION_KEYS.filter((k) => inp.now[k] !== null && inp.previous[k] !== null);
  const out: TodayItem[] = [];
  const push = (dim: DimensionKey | null, label: string, v: number) => {
    const value = round1(v);
    if (value !== 0) out.push({ dim, label, value });
  };
  if (keys.length > 0) {
    const total = keys.reduce((s, k) => s + inp.weights[k], 0);
    const k1 = (1 - inp.weakestLinkWeight) / total;
    for (const k of keys) {
      const scale = k1 * inp.weights[k];
      const now = inp.now[k]!;
      const prev = inp.previous[k]!;
      const part = inp.parts?.[k];
      const points = part?.events.reduce((s, e) => s + e.points, 0) ?? 0;
      if (part && part.without !== null && points > 0) {
        for (const e of part.events) push(k, e.label, (scale * (now - part.without) * e.points) / points);
        push(k, rest(k, part.without - prev), scale * (part.without - prev));
      } else {
        push(k, part ? rest(k, now - prev) : DIM_LABEL[k], scale * (now - prev));
      }
    }
    const min = (s: DimensionScores) => Math.min(...keys.map((k) => s[k]!));
    push(null, "最弱面向修正", inp.weakestLinkWeight * (min(inp.now) - min(inp.previous)));
  }
  out.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  push(null, "其他（四捨五入、資料增減）", inp.delta - out.reduce((s, i) => s + i.value, 0));
  return out;
}
