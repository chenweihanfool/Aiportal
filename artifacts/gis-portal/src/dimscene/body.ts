// 身體：夜裡的山。九層山稜是九個肌群（從腿往上到有氧），練得多就高、久沒練就塌下去；每次訓練在稜線上留下火光，做了什麼就刻在那天的山壁上；最近一次最大最亮，越久越像被風磨掉。
import type { DailyLife } from '../milestones'
import { crestAt, dayX, RIDGE_X, ridgeZ } from './ridge'
import type { IconKey } from './icons'
import { ago, clamp, cut, dayIx, isoAt, LAST, md, sayMd, type Ctx, type Say, type Story, type Thing } from './types'

export const MUSCLES = ['腿', '臀', '核心', '胸', '背', '肩', '二頭肌', '三頭肌', '有氧'] as const
type Muscle = (typeof MUSCLES)[number]
/** 動作名 → 肌群，前面的優先（「窄握臥推」是三頭、「臀推」是臀） */
const MAP: ReadonlyArray<[Muscle, RegExp]> = [
  ['有氧', /跑|有氧|單車|单车|腳踏車|自行車|飛輪|飞轮|游泳|快走|步行|健走|散步|划船機|划船机|跳繩|跳绳|橢圓|椭圆|登階|踏階|樓梯|爬山|登山(?!者)|籃球|羽球|桌球|網球|HIIT|cardio|swim|\brun|bike|walk|cycling/i],
  ['三頭肌', /三頭|三头|下壓|下压|臂屈伸|窄握|窄距|撐體|tricep|\bdips?\b/i],
  ['肩', /肩|側平舉|侧平举|前平舉|前平举|反向飛鳥|反向飞鸟|後三角|后三角|面拉|直立划船|阿諾|阿诺|軍推|shoulder|lateral raise/i],
  ['臀', /臀|橋式|桥式|髖|髋|hip|glute/i],
  ['腿', /腿|深蹲|弓步|弓箭步|分腿|保加利亞|保加利亚|小腿|提踵|蹲|squat|lunge|\bleg|calf/i],
  ['二頭肌', /二頭|二头|彎舉|弯举|bicep|curl/i],
  ['核心', /核心|平板|棒式|腹|捲|卷腹|俄羅斯|俄罗斯|死蟲|死虫|登山者|抬腿|plank|crunch|\babs?\b|core/i],
  ['背', /背|划船|引體|引体|下拉|硬舉|硬拉|pull|\brow|deadlift/i],
  ['胸', /胸|臥推|卧推|飛鳥|飞鸟|夾胸|夹胸|伏地挺身|俯臥撐|俯卧撑|bench|push.?up|chest/i],
]
export const muscleOf = (name: string): Muscle | null => MAP.find(([, re]) => re.test(name))?.[0] ?? null
const ICONS: ReadonlyArray<[RegExp, IconKey]> = [
  [/單車|单车|腳踏車|自行車|飛輪|飞轮|bike|cycling/i, 'bike'], [/游泳|swim/i, 'wave'], [/爬山|登山(?!者)|健行/, 'hill'], [/籃球|羽球|桌球|網球/, 'ball'],
  [/跑|走|散步|\brun|walk/i, 'run'], [/蹲|弓步|弓箭步|分腿|squat|lunge/i, 'squat'], [/臥推|卧推|bench/i, 'bench'], [/引體|引体|下拉|pull/i, 'pull'], [/平板|棒式|plank|登山者|伏地挺身|俯臥撐|俯卧撑/i, 'plank'],
  [/推|舉|举|划船|硬拉|飛鳥|飞鸟|彎|弯|啞鈴|哑铃|槓|杠|壶铃|壺鈴|下壓|下压|屈伸/, 'lift'],
]
export const moveIcon = (name: string): IconKey | null => ICONS.find(([re]) => re.test(name))?.[1] ?? null

const GROUPS: ReadonlyArray<{ key: string; label: string; icon: IconKey; has: readonly string[] }> = [
  { key: 'push', label: '推', icon: 'bench', has: ['胸', '肩', '三頭肌'] }, { key: 'pull', label: '拉', icon: 'pull', has: ['背', '二頭肌'] },
  { key: 'leg', label: '腿臀核心', icon: 'squat', has: ['腿', '臀', '核心'] }, { key: 'cardio', label: '有氧', icon: 'run', has: ['有氧'] },
]
interface Ses { ix: number; names: string[] }
const HALF = 12

export function bodyStory(today: string, life: DailyLife | null, axes: ReadonlyArray<{ label: string; value: number | null }>): Story {
  const names = [...MUSCLES, '其他'] as const
  const ses: Ses[][] = names.map(() => [])
  for (const d of Object.values(life ?? {})) {
    const ix = dayIx(d.date, today)
    if (ix > LAST || ix < -60) continue
    const by = new Map<number, string[]>()
    for (const w of d.workouts) { const m = muscleOf(w), k = m ? MUSCLES.indexOf(m) : 9; by.set(k, [...(by.get(k) ?? []), w]) }
    for (const [k, l] of by) ses[k]!.push({ ix, names: l })
  }
  for (const s of ses) s.sort((a, b) => b.ix - a.ix)
  const use = names.map((_, i) => i).filter((i) => i < 9 || ses[i]!.length > 0)
  const load = (k: number, day: number) => ses[k]!.reduce((s, x) => (x.ix > day ? s : s + Math.min(2.2, 0.9 + x.names.length * 0.35) * 0.5 ** ((day - x.ix) / HALF)), 0)
  // 前後幾天抹平，山才像山；高度仍是那陣子練了多少
  const soft = (k: number, d: number) => { let s = 0, w = 0; for (let j = -6; j <= 6; j++) { const g = Math.exp(-j * j / 14), e = clamp(d + j, 0, LAST); s += g * load(k, e); w += g } return s / w }
  const ridges = MUSCLES.map((_, k) => ({ height: Array.from({ length: LAST + 1 }, (_, d) => 0.05 + 1.8 * (1 - Math.exp(-soft(k, d) / 2.8))), ember: Array.from({ length: LAST + 1 }, (_, d) => (ses[k]!.some((x) => x.ix === d) ? 1 : 0)), marks: ses[k]!.slice(0, 34).map((x, cell) => ({ day: x.ix, thing: use.indexOf(k), cell })) }))
  const things: Thing[] = use.map((k) => ({ id: names[k]!, name: names[k]!, shape: 'carve', cells: ses[k]!.slice(0, 34).map((x) => ({ icon: moveIcon(x.names[0]!), text: moveIcon(x.names[0]!) ? cut(x.names[0]!, 6) : cut(x.names[0]!, 12), foot: md(isoAt(x.ix, today)), strong: true })) }))
  const seen = (i: number, day: number) => ses[use[i]!]!.filter((x) => x.ix <= day)
  const first = (i: number, day: number) => { const l = ses[use[i]!]!, k = l.findIndex((x) => x.ix <= day); return k < 0 ? l.length : k }
  const since = (i: number, day: number) => { const x = seen(i, day)[0]; return x ? day - x.ix : null }
  const now = (i: number) => axes.find((a) => a.label === names[use[i]!])?.value ?? null
  const missing = (day: number, pulled: number | null) => use.filter((k, i) => k < 9 && i !== pulled && (since(i, day) ?? 99) >= 7)
  const say = (c: Ctx): Say => {
    const miss = missing(c.day, null), old = use.map((_, i) => ({ i, d: since(i, c.day) })).filter((x) => use[x.i]! < 9).sort((a, b) => (b.d ?? 999) - (a.d ?? 999))
    if (c.pull !== null) {
      const n = things[c.pull]!.name, l = seen(c.pull, c.day)[0], a = miss.length, b = missing(c.day, c.pull).length
      return { h: a !== b ? `今天練${n}，七天沒練到的從 ${a} 個變 ${b} 個` : `今天再練一次${n}`, p: l ? `上次是 ${Math.round(c.day - l.ix)} 天前：${cut(l.names.join('、'), 26)}。` : '九十天裡還沒有練過。' }
    }
    const g = GROUPS.find((x) => x.key === c.chip), near = (i: number) => seen(i, c.day).filter((x) => x.ix > c.day - 28).length
    if (g) {
      const l = use.map((k, i) => ({ n: names[k]!, c: near(i) })).filter((x) => g.has.includes(x.n)).sort((a, b) => b.c - a.c)
      return { h: `${g.label}，四週練了 ${l.reduce((s, x) => s + x.c, 0)} 次`, p: `${l.map((x) => `${x.n} ${x.c} 次`).join('、')}。` }
    }
    const week = new Set(use.flatMap((_, i) => seen(i, c.day).filter((x) => x.ix > c.day - 7).map((x) => x.ix))).size, first0 = old[0]
    if (!use.some((_, i) => seen(i, c.day).length > 0)) return { h: '山裡還沒有火光', p: '這段時間沒有訓練紀錄。' }
    return miss.length === 0 ? { h: '九座山都有火光', p: `這七天動了 ${week} 天，每個部位都練到了。` } : { h: `${things[first0!.i]!.name}最久沒練`, p: `${first0!.d === null ? '這段時間都沒有練過' : `上次是 ${Math.round(first0!.d)} 天前`}。這七天動了 ${week} 天，還有 ${miss.length} 個部位沒練到。` }
  }
  return {
    scene: 'ridge', things, ridges, turn: 'cells', say,
    put: (i, c) => {
      const k = use[i]!, f = first(i, c.day), l = seen(i, c.day), d = since(i, c.day), r = Math.min(8, k === 9 ? 0 : k), at = c.sel === i ? c.at : 0
      // 刻在稜線底下，整個圖都要落在岩石裡
      const s = 0.42 + r * 0.035, x = clamp(dayX(l[at]?.ix ?? 0) - (k === 9 ? s * 1.7 : 0), -RIDGE_X + s, RIDGE_X - s * 0.6), h = crestAt(ridges[r]!.height, r, x), y = Math.min(...[-0.6, -0.3, 0, 0.3, 0.6].map((e) => crestAt(ridges[r]!.height, r, x + e * s))) - 0.05
      return { x, y, z: ridgeZ(r), s, tall: c.sel === i ? 1 : 0, lit: d === null ? 0.16 : clamp(1.05 - d / 26, 0.22, 1), ember: d === null ? 1 : clamp((d - 7) / 14, 0, 1), first: f, n: Math.min(things[i]!.cells.length - f, l.length), sub: d === null ? '沒練過' : ago(d), late: (d ?? 99) >= 14, top: h - y + 0.12, zoom: 2.6 }
    },
    chips: GROUPS.filter((g) => use.some((k) => g.has.includes(names[k]!) && ses[k]!.length > 0)).map(({ key, label, icon }) => ({ key, label, icon })),
    inChip: (i, chip, day) => (GROUPS.find((g) => g.key === chip)?.has.includes(things[i]!.name) && seen(i, day).length > 0 ? 0 : -1),
    canPull: (i, day) => use[i]! < 9 && (since(i, day) ?? 99) >= 1,
    card: (i, at, day) => {
      const l = seen(i, day), x = l[at], d = since(i, day), v = now(i)
      return { title: things[i]!.name, state: `${d === null ? '這段時間沒有練過。' : `${ago(d)}練的，四週內 ${l.filter((y) => y.ix > day - 28).length} 次。`}${day === LAST && v !== null ? `本週訓練量是維持量的 ${Math.round(v)}%。` : ''}`, ...(x ? { now: x.names.join('、'), nowSub: sayMd(isoAt(x.ix, today)) } : {}), rows: l.slice(0, 34).map((y) => ({ text: cut(y.names.join('、'), 24), foot: md(isoAt(y.ix, today)) })) }
    },
    note: (day) => { const l = ses.flatMap((s) => s.filter((x) => x.ix === day).flatMap((x) => x.names)); return l.length > 0 ? `這天練了${cut(l.join('、'), 34)}` : '' },
    hint: '把暗掉的刻痕拉到右邊的今天試試', turnHint: '左右拖動，沿著稜線往回走',
    empty: '還沒有訓練紀錄。在運動 APP 記一次，山就會長高。',
  }
}
