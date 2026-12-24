// 財務自由：潮位與燈塔。水位就是這一面的分數，兩根水位樁刻著九十天的最高與最低；燈塔的光轉得多快是休假配速。資產沒有歷史，只立一塊寫著現在數字的石頭。
import type { Terrain } from '../horizonModel'
import { formatPct, formatTWD } from '../format'
import { financeFacts } from '../dimFacts'
import type { IconKey } from './icons'
import { clamp, cut, isoAt, LAST, md, sayMd, type Cell, type Ctx, type Say, type Shape, type Story, type Thing } from './types'

type Data = Record<string, unknown> | null | undefined
const num = (d: Data, k: string): number | null => { const v = d?.[k]; return typeof v === 'number' && Number.isFinite(v) ? v : null }
interface Rock { id: string; name: string; shape: Shape; cells: Cell[]; x: number; z: number; s: number; /** 水面以上要露出多少（跟著潮位動） */ top: number; group: 'money' | 'tide' | 'rest'; sub: string; how: string; now: string }
const short = (n: number): string => (n >= 1e8 ? `${(n / 1e8).toFixed(2)} 億` : n >= 1e4 ? `${Math.round(n / 1e4).toLocaleString('zh-TW')} 萬` : formatTWD(n))
const TIDE = 1.5

export function financeStory(today: string, d: Data, values: Terrain['V'][number]): Story {
  const have = values.flatMap((v, i) => (v === null ? [] : [{ v, i }]))
  const hi = have.reduce<{ v: number; i: number } | null>((a, b) => (!a || b.v > a.v ? b : a), null), lo = have.reduce<{ v: number; i: number } | null>((a, b) => (!a || b.v < a.v ? b : a), null)
  /** 潮位 0～TIDE：九十天自己的最低到最高 */
  const tide = (v: number) => (hi && lo && hi.v - lo.v >= 1 ? ((v - lo.v) / (hi.v - lo.v)) * TIDE : TIDE / 2)
  const at = (day: number): number | null => { for (let i = clamp(Math.round(day), 0, LAST); i >= 0; i--) if (values[i] !== null && values[i] !== undefined) return values[i]!; return null }
  const facts = d ? financeFacts(d).figs : [], how = (label: string) => facts.find((f) => f.label === label)?.formula ?? ''
  const assets = num(d, 'totalAssetsTWD'), twrr = num(d, 'twrr'), mwrr = num(d, 'mwrr'), pace = num(d, 'pacingIndex')
  const rocks: Rock[] = []
  const add = (x: Omit<Rock, 'cells'> & { icon: IconKey | null; text: string; foot?: string }) => { const { icon, text, foot, ...r } = x; rocks.push({ ...r, cells: [{ icon, text, ...(foot ? { foot } : {}), strong: true }] }) }
  if (assets !== null) add({ id: 'assets', name: '總資產', shape: 'stone', x: 1.1, z: -3.4, s: 1.15, top: 3.4, group: 'money', sub: short(assets), how: how('總資產'), now: formatTWD(assets), icon: 'coin', text: short(assets), foot: '現在' })
  if (twrr !== null) add({ id: 'twrr', name: '資產本身的報酬', shape: 'stone', x: -2.6, z: -5.4, s: 0.95, top: 2.7, group: 'money', sub: formatPct(twrr), how: how('TWRR'), now: `TWRR ${formatPct(twrr)}`, icon: twrr >= 0 ? 'up' : null, text: formatPct(twrr), foot: 'TWRR' })
  if (mwrr !== null) add({ id: 'mwrr', name: '實際到手的報酬', shape: 'stone', x: 4.3, z: -6.2, s: 0.95, top: 2.7, group: 'money', sub: formatPct(mwrr), how: how('MWRR'), now: `MWRR ${formatPct(mwrr)}`, icon: mwrr >= 0 ? 'up' : null, text: formatPct(mwrr), foot: 'MWRR' })
  if (pace !== null) add({ id: 'pace', name: '休假配速', shape: 'tower', x: 6.4, z: -13, s: 1.5, top: 5.6, group: 'rest', sub: `${Math.round(pace * 100)}%`, how: how('休假配速'), now: pace >= 1 ? `比時間快 ${Math.round((pace - 1) * 100)}%` : `比時間慢 ${Math.round((1 - pace) * 100)}%`, icon: null, text: `${Math.round(pace * 100)}%` })
  if (hi) add({ id: 'hi', name: '九十天最高', shape: 'stone', x: -5.4, z: -8.6, s: 0.62, top: NaN, group: 'tide', sub: String(Math.round(hi.v)), how: `${sayMd(isoAt(hi.i, today))}漲到這裡。`, now: `${Math.round(hi.v)} 分`, icon: null, text: String(Math.round(hi.v)), foot: md(isoAt(hi.i, today)) })
  if (lo && hi && lo.i !== hi.i && lo.v !== hi.v) add({ id: 'lo', name: '九十天最低', shape: 'stone', x: -4, z: -6.6, s: 0.62, top: NaN, group: 'tide', sub: String(Math.round(lo.v)), how: `${sayMd(isoAt(lo.i, today))}退到這裡。`, now: `${Math.round(lo.v)} 分`, icon: null, text: String(Math.round(lo.v)), foot: md(isoAt(lo.i, today)) })
  // 每週的潮位刻在同一塊石頭上，轉著看
  const weeks: Array<{ v: number; i: number; n: number }> = []
  for (let end = LAST; end >= 6; end -= 7) { const w = values.slice(end - 6, end + 1).filter((v): v is number => v !== null); if (w.length > 0) weeks.push({ v: w.reduce((a, b) => a + b, 0) / w.length, i: end, n: w.length }) }
  if (weeks.length > 1) rocks.push({ id: 'weeks', name: '每週潮位', shape: 'stone', x: 2.9, z: -1.2, s: 0.62, top: 1.5, group: 'tide', sub: `這週 ${Math.round(weeks[0]!.v)}`, how: '一週平均的分數。', now: '', cells: weeks.map((w) => ({ icon: null, text: String(Math.round(w.v)), foot: `${md(isoAt(w.i - 6, today))} 起`, strong: true })) })
  const things: Thing[] = rocks.map((r) => ({ id: r.id, name: r.name, shape: r.shape, cells: r.cells }))
  const wFirst = (day: number) => { const k = weeks.findIndex((w) => w.i - 6 <= day); return k < 0 ? weeks.length : k }
  const CHIPS: ReadonlyArray<{ key: Rock['group']; label: string; icon: IconKey }> = [{ key: 'money', label: '資產與報酬', icon: 'coin' }, { key: 'tide', label: '潮位', icon: 'wave' }, { key: 'rest', label: '休假', icon: 'hill' }]
  const say = (c: Ctx): Say => {
    const v = at(c.day), was = at(c.day - 14), diff = v === null || was === null ? null : Math.round(v) - Math.round(was)
    if (c.chip === 'money') return { h: assets !== null ? `總資產 ${short(assets)}` : '還沒有資產數字', p: [twrr !== null ? `資產本身漲 ${formatPct(twrr)}` : '', mwrr !== null ? `實際到手 ${formatPct(mwrr)}` : ''].filter(Boolean).join('，') + (twrr !== null || mwrr !== null ? '。' : '') }
    if (c.chip === 'rest') return { h: pace === null ? '還沒有休假進度' : pace >= 1 ? '假休得比時間快' : pace >= 0.85 ? '假休得差不多剛好' : '假休得太慢了', p: pace === null ? '' : `今年的假用掉的進度，是時間進度的 ${Math.round(pace * 100)}%。` }
    if (c.chip === 'tide' && hi && lo) return { h: `潮水在 ${Math.round(lo.v)} 到 ${Math.round(hi.v)} 之間`, p: `最高在 ${sayMd(isoAt(hi.i, today))}，最低在 ${sayMd(isoAt(lo.i, today))}。` }
    if (v === null) return { h: '還沒有潮位', p: '這時候還沒有分數紀錄。' }
    const h = hi && Math.round(v) >= Math.round(hi.v) ? '潮水漲到九十天最高' : lo && Math.round(v) <= Math.round(lo.v) ? '潮水退到九十天最低' : diff === null || diff === 0 ? '潮位很穩' : diff > 0 ? '潮水正在漲' : '潮水正在退'
    return { h, p: `${diff === null ? '' : diff === 0 ? '跟兩週前一樣高。' : `比兩週前${diff > 0 ? '高' : '低'} ${Math.abs(diff)} 分。`}${c.day === LAST && assets !== null ? `總資產 ${short(assets)}。` : ''}` }
  }
  return {
    scene: 'sea', things, turn: 'cells', say,
    put: (i, c) => {
      const r = rocks[i]!, v = at(c.day), level = v === null ? TIDE / 2 : tide(v), mark = r.id === 'hi' ? TIDE : r.id === 'lo' ? 0 : null
      const f = r.id === 'weeks' ? wFirst(c.day) : 0, n = r.cells.length - f
      if (n <= 0) return null
      // 水面固定在 0，漲潮就是石頭往下沉；水位樁的頂端正好是那一天的水位
      const top = (mark === null ? r.top + TIDE / 2 : mark + 0.42) - level - (c.narrow && r.shape === 'tower' && c.sel === null ? 1.9 : 0), half = 3.2, tallHalf = r.shape === 'tower' ? 3.6 : half
      const X = c.narrow ? r.x * 0.46 : r.x + 0.9, Z = c.narrow ? r.z - 1.5 : r.z
      return { x: X, y: top - tallHalf, z: Z, s: r.s, tall: tallHalf, lit: 0.9, first: f, n, sub: r.id === 'weeks' ? `${n} 週` : mark !== null && top < 0.06 ? `${r.sub}，在水下` : r.sub, top: tallHalf + (r.shape === 'tower' ? 0.5 : 0.12), zoom: r.shape === 'tower' ? 12 : 5.4 }
    },
    chips: CHIPS.filter((k) => rocks.some((r) => r.group === k.key)),
    inChip: (i, chip) => (rocks[i]!.group === chip ? 0 : -1),
    ...(pace === null ? {} : { beam: () => clamp(pace, 0, 1.6) }),
    card: (i, k, day) => {
      const r = rocks[i]!
      if (r.id === 'weeks') { const f = wFirst(day), l = weeks.slice(f), w = l[k]; return { title: r.name, state: '一格是一週的平均分數。', ...(w ? { now: `${Math.round(w.v)} 分`, nowSub: `${sayMd(isoAt(w.i - 6, today))} 起的那一週` } : {}), rows: l.map((x) => ({ text: `${md(isoAt(x.i - 6, today))} 起`, foot: `${Math.round(x.v)} 分`, ix: x.i })) } }
      return { title: r.name, state: r.group === 'tide' ? '石頭頂端就是那天的水位。' : '現在的數字，沒有過去的紀錄。', now: r.now, rows: r.how ? [{ text: cut(r.how, 60) }] : [] }
    },
    note: (day) => { const v = values[Math.round(day)]; return v === null || v === undefined ? '這天沒有分數' : `水位 ${Math.round(v)}` },
    rough: () => 0.3, hint: '拖動時間，看潮水漲退', turnHint: '左右拖動，看前一週',
    empty: '還沒有財務資料。',
  }
}
