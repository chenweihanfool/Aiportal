// 知識庫架構：一則日記的航線。來源是遠方開來的船，五層萃取是五座燈塔（出錯就轉紅），壞了要從這裡救回來的是兩座島，最後到你看的入口網。
// 拖時間軸不是看哪一天，是跟著一則日記一站一站走。拓撲在 architectureData.ts，健康與數字是即時的。
import type { ArchStats } from '../archStats'
import { formatValue, isStale } from '../archStats'
import { EDGES, NODES, RETIRED, neighbors, type ArchNode, type BandId } from '../architectureData'
import { formatMinutesAgo } from '../format'
import type { HermesPipelineData } from '../portalApi'
import { cut, room, seaX, type CardLink, type CardRow, type Put, type Shape, type Star, type Story, type Thing } from './types'

/** 每一站：軸上的字、走到這裡時說什麼 */
const LEGS: ReadonlyArray<{ label: string; h: string; p: string; ids: readonly string[] }> = [
  { label: '寫下來', h: '你跟 HERMES 說了一件事', p: '寫進當天的日記。文件、任務和舊檔案也從這裡出發。', ids: ['diary', 'raw', 'tasks', 'nas'] },
  { label: '抽出重點', h: 'L1 把新寫的那段讀一遍', p: '抽出事件和人。人名要一字不差出現在日記裡，不然整批不收。', ids: ['L1', 'L4', 'sidecar'] },
  { label: '認人', h: 'L2 弄清楚誰是誰', p: '同一個人的不同叫法、同一件事的不同說法，在這裡併起來。', ids: ['L2'] },
  { label: '寫成正式紀錄', h: 'L3 寫進事件、人物、案件', p: '只有這一層可以寫正式檔。', ids: ['L3'] },
  { label: '收進知識庫', h: '進了知識庫，才算真的記住', p: '別的東西壞了，都從這兩座島重建。', ids: ['vault', 'ledger'] },
  { label: '編成故事', h: 'L5 沿著關係編成故事', p: '同時每晚重做一份索引，之後才查得到。', ids: ['L5', 'kbindex'] },
  { label: '送出去', h: 'HERMES 把結果送往入口網', p: '每種資料各送各的。', ids: ['pushers'] },
  { label: '到你眼前', h: '到你眼前了', p: '入口網只負責給你看，不會改回去。', ids: ['portal'] },
]
const END = LEGS.length - 1
/** 白話版的職責；原本給工程看的那段收在下一面 */
const PLAIN: Record<string, string> = {
  diary: '你跟 HERMES 說的每件事，都先寫進當天的日記。最主要的來源就是它。', raw: 'PDF、名片、掃描件這些檔案，放進收件夾就會被讀。', tasks: '任務底下的留言會併進日記，案件結了沒也看這裡。', nas: '家裡存的舊檔案和相片，會定時拿出來整理。',
  L1: '把日記新寫的那段讀一遍，抽出發生了什麼、跟誰有關。', L2: '同一個人的不同叫法、同一件事的不同說法，在這裡併成一個。', L3: '寫成正式紀錄：事件、人物、案件、物品，並檢查以前有沒有寫過。', L4: '讀文件和掃描檔上的字，抽出裡面的事，再交給 L2 認人。', L5: '沿著人、事、案件的關係，把前後連起來寫成一段來龍去脈。', sidecar: '想法、遊記、地點這些格式固定的，不用 AI，程式直接從日記抄出來。',
  vault: '所有記得的事都在這裡，一篇篇的筆記。每次改動前後都有留底。', ledger: '把誰跟誰、哪件事有關，另外記成一本帳。現在是跟著抄，還沒有當正本用。', kbindex: '每晚重做的目錄，問「那時候是誰、哪件案子」就靠它。壞了重做就好。', pushers: '把整理好的結果一份份送到入口網，每種資料各送各的。', portal: '就是你現在看的這裡。只給你看，不會改回去。',
}
const CLOCK = (cron: string): string => { const m = /^(\d+) ([\d,]+) \* \* (\*|[\d,-]+)$/.exec(cron.trim()); return m ? `${m[3] === '*' ? '每天' : `每週${m[3]!.split(',').map((d) => '日一二三四五六日'[Number(d)] ?? d).join('、')}`} ${m[2]!.split(',').map((h) => `${h}:${m[1]!.padStart(2, '0')}`).join('、')}` : cron }
const SHAPE: Partial<Record<string, Shape>> = { sidecar: 'stone', vault: 'isle', ledger: 'isle', kbindex: 'isle', portal: 'isle', pushers: 'lantern' }
const LAND = { vault: 'peaks', ledger: 'mesa', kbindex: 'mesa', portal: 'harbour' } as const
/** [左右, 遠近, 大小]：寬螢幕、直式 */
const AT: Record<string, readonly [readonly [number, number, number], readonly [number, number, number]]> = {
  diary: [[-0.44, 25, 1], [-0.8, 24, 0.8]], tasks: [[0.06, 27, 1], [-0.25, 27, 0.8]], raw: [[0.5, 26, 1], [0.35, 25, 0.8]], nas: [[0.98, 27, 1], [0.95, 27, 0.8]],
  L1: [[-0.72, 16.5, 0.8], [-0.9, 15.5, 0.62]], sidecar: [[-0.98, 11, 0.7], [-0.92, 10.4, 0.5]], L4: [[0.74, 19, 0.8], [0.92, 17.5, 0.62]], L2: [[-0.12, 17, 0.8], [0, 16.8, 0.62]], L3: [[0.36, 13.5, 0.8], [0.02, 11.8, 0.62]], L5: [[1.02, 13.5, 0.8], [0.95, 11.6, 0.62]],
  vault: [[0.7, 8.6, 0.95], [0.66, 7.9, 0.46]], ledger: [[0.1, 9.4, 0.6], [0.02, 8.6, 0.34]], kbindex: [[1.02, 6.6, 0.42], [0.72, 5.3, 0.28]], pushers: [[-0.5, 9.6, 0.56], [-0.72, 7, 0.36]], portal: [[-0.22, 6, 0.55], [-0.35, 5, 0.38]],
}
const legOf = (id: string) => Math.max(0, LEGS.findIndex((l) => l.ids.includes(id)))
const KINDS: Record<BandId, string> = { source: '從哪來', pipeline: '誰在處理', store: '壞了從這裡救', derived: '可以重做', portal: '給你看' }

export function routeStory(live: HermesPipelineData | null, stats: ArchStats | null, now: Date): Story {
  const old = stats ? isStale(stats.computedAt, now) : false, layer = (n: ArchNode) => (n.layer ? live?.layers?.[n.layer] ?? null : null)
  const lines = (n: ArchNode): Array<{ now: string; nowSub?: string; facts?: CardRow[] }> => {
    const l = layer(n), s = stats?.nodes[n.id], plan = l?.schedule?.length ? l.schedule.map(CLOCK).join('；') : null
    const facts: CardRow[] = [...(plan ? [{ text: '班表', foot: cut(plan, 30) }] : []), ...(s && !s.error ? s.metrics.slice(0, 6).map((m) => ({ text: m.label, foot: formatValue(m.value) })) : []), ...(s?.error ? [{ text: '數字算不出來', foot: cut(s.error, 24) }] : [])]
    return [
      { now: PLAIN[n.id] ?? n.what, ...(n.layer ? { nowSub: !l ? '現在的狀態讀不到' : `${l.health === 'ok' ? '現在正常' : l.health === 'crit' ? `出了狀況${l.errorSummary ? `：${cut(l.errorSummary, 40)}` : ''}` : '狀態不明'}${l.lastRun ? `，上次跑是 ${formatMinutesAgo(l.lastRun).replace('更新', '')}` : ''}` } : old && facts.length > 0 ? { nowSub: '這些數字超過半小時沒更新' } : {}), ...(facts.length > 0 ? { facts } : {}) },
      { now: n.what, nowSub: '實際做法' }, ...(n.note ? [{ now: n.note, nowSub: '要知道的事' }] : []), ...(n.scripts?.length ? [{ now: n.scripts.join('\n'), nowSub: '實際在跑的程式' }] : []),
    ]
  }
  const nodes = [...NODES].sort((a, b) => legOf(a.id) - legOf(b.id)), text = nodes.map(lines), sunk = RETIRED.slice(0, 2)
  const name = (n: ArchNode) => (n.id === 'vault' ? '知識庫' : n.id === 'ledger' ? '帳本' : n.id === 'kbindex' ? '搜尋索引' : n.id === 'sidecar' ? '程式萃取' : n.id === 'nas' ? '舊檔案' : n.id === 'raw' ? '文件' : n.id === 'tasks' ? '任務' : n.title)
  const things: Thing[] = [
    ...nodes.map((n, i): Thing => { const shape: Shape = n.band === 'source' ? 'boat' : SHAPE[n.id] ?? 'tower'; return { id: n.id, name: name(n), shape, ...(n.id in LAND ? { land: LAND[n.id as keyof typeof LAND] } : {}), cells: text[i]!.map(() => ({ icon: null, text: shape === 'isle' ? '' : n.id === 'pushers' ? '推送' : cut(name(n), 8), strong: true })) } }),
    ...sunk.map((r): Thing => ({ id: `gone:${r.name}`, name: '已經拿掉的', shape: 'stone', cells: [{ icon: null, text: '已拿掉', strong: false }, { icon: null, text: '什麼時候重來', strong: false }] })),
  ]
  const spot = (id: string, narrow: boolean): { x: number; z: number; s: number } => { const [a, D, s] = (AT[id] ?? [[0, 20, 0.7], [0, 20, 0.6]] as const)[narrow ? 1 : 0]!; return { x: seaX(a, D, narrow), z: 3 - D, s } }
  const near = (sel: number | null, id: string) => { const s = sel === null ? null : nodes[sel]; if (!s) return true; const k = neighbors(s.id); return s.id === id || [...k.up, ...k.down].some((x) => x.id === id) }
  const bad = nodes.filter((n) => layer(n)?.health === 'crit'), ok = nodes.filter((n) => layer(n)?.health === 'ok').length
  const top = (n: ArchNode, p: { x: number; z: number; s: number }, narrow: boolean): [number, number, number] => { const sh = things[nodes.indexOf(n)]!.shape; return [p.x, sh === 'tower' ? (narrow ? 1.95 : 3) : sh === 'isle' ? p.s * 1.1 : sh === 'lantern' ? 2.1 : sh === 'stone' ? 1.5 : 1.1, p.z] }
  return room({
    things, rough: () => 0.22, beam: () => 0.6, unit: live ? '層萃取正常' : '層，狀態讀不到', wide: '看整條航線', hint: '拖這條線，跟著一則日記走', turnHint: '左右拖動，看下一面', empty: '架構暫時畫不出來。',
    axis: { n: LEGS.length, home: END, label: (i) => `第 ${i + 1} 站，${LEGS[i]!.label}`, end: '到你眼前', back: '看整條航線', play: '跟著一則日記走', aria: '跟著一則日記走到哪一站' },
    count: () => (live ? ok : null),
    chips: (Object.keys(KINDS) as BandId[]).map((key) => ({ key, label: KINDS[key], icon: null })), inChip: (i, chip) => (nodes[i]?.band === chip ? 0 : -1),
    put: (i, c): Put => {
      const n = nodes[i]
      if (!n) { const D = c.narrow ? 13.2 : 7.2, x = seaX(c.narrow ? -0.46 : -1.02 + (i - nodes.length) * 0.3, D, c.narrow); return { x, y: 0.55 - 3.2, z: 3 - D, s: 0.62, tall: 3.2, lit: c.sel === i ? 0.8 : 0.2, ember: 1, fog: c.sel === i ? 0 : 0.5, first: 0, n: 2, sub: RETIRED[i - nodes.length]!.date, top: 3.3, zoom: 5 } }
      const p = spot(n.id, c.narrow), sh = things[i]!.shape, l = layer(n), leg = legOf(n.id), on = leg <= c.day, here = c.day < END && leg === c.day, m = stats?.nodes[n.id]?.metrics[0]
      const lit = (on ? (here ? 1.15 : c.day < END ? 0.6 : 0.9) : 0.08) * (near(c.sel, n.id) ? 1 : 0.35)
      const base = { x: p.x, z: p.z, s: p.s, lit, ember: l?.health === 'crit' ? 1 : 0, fog: n.role === 'derived' ? 0.3 : 0, first: 0, n: text[i]!.length, sub: l ? (l.health === 'ok' ? '正常' : l.health === 'crit' ? '出了狀況' : '狀態不明') : m && !old ? `${m.label} ${formatValue(m.value)}` : LEGS[leg]!.label, late: l?.health === 'crit' }, tip = c.narrow ? 1.75 : 2.8
      // 直式畫面東西擠，只留出狀況的那句
      if (c.narrow && c.sel === null && l?.health !== 'crit') base.sub = ''
      return sh === 'tower' ? { ...base, y: tip - 3.2, tall: 3.2, top: c.narrow ? 3.45 : 3.7, zoom: 8 } : sh === 'stone' ? { ...base, y: 1.4 - 3.2, tall: 3.2, top: 3.32, zoom: 5 } : sh === 'isle' ? { ...base, y: p.s * 0.8, top: p.s * 1.6, zoom: 4 + p.s * 3 } : sh === 'lantern' ? { ...base, y: 1.9, top: 1, zoom: 4.6 } : { ...base, y: 0.98, top: 0.95, zoom: 5 }
    },
    // 走過的水路是亮的；點了一個，只留它的上下游
    sky: (c) => {
      const stars: Star[] = [], lines: Array<[number, number]> = [], at = new Map<string, number>(), sel = c.sel === null ? null : nodes[c.sel]?.id ?? ''
      for (const n of nodes) { const [x, y, z] = top(n, spot(n.id, c.narrow), c.narrow), leg = legOf(n.id); if (leg > c.day || !near(c.sel, n.id) || sel === '') continue; at.set(n.id, stars.length); stars.push({ x, y, z, size: things[nodes.indexOf(n)]!.shape === 'tower' ? 44 : leg === c.day && c.day < END ? 40 : 14, lit: layer(n)?.health === 'crit' ? 0.5 : 0.85, cool: 0 }) }
      for (const e of EDGES) { const a = at.get(e.from), b = at.get(e.to); if (a !== undefined && b !== undefined && (sel === null || e.from === sel || e.to === sel)) { const s = c.sel === null ? null : spot(nodes[c.sel]!.id, c.narrow).z; /* 在鏡頭後面的不連，免得一條線劃過整個畫面 */ if (s === null || Math.max(stars[a]!.z, stars[b]!.z) < s + 2.5) lines.push([a, b]) } }
      return { stars, lines, notes: [] }
    },
    say: (c) => {
      if (c.chip) { const l = nodes.filter((n) => n.band === c.chip); return { h: KINDS[c.chip as BandId], p: `${l.map(name).join('、')}。` } }
      if (c.day < END) return LEGS[c.day]!
      return { h: bad[0] ? `${name(bad[0])}出了狀況` : live ? '一則日記，八站到你眼前' : '一則日記要走八站', p: bad[0] ? `${cut(layer(bad[0])!.errorSummary ?? '沒有留下原因', 50)}。後面幾站會跟著慢下來。` : `你只要跟 HERMES 說，後面都自動。${old ? '處理數字超過半小時沒更新了。' : ''}` }
    },
    find: (id) => { const i = nodes.findIndex((n) => n.id === id); return i < 0 ? null : [i, 0] },
    card: (i, at) => {
      const n = nodes[i]
      if (!n) { const r = RETIRED[i - nodes.length]!; return { title: r.name, state: `${r.date} 拿掉了。`, now: at === 0 ? r.why : r.restart, nowSub: at === 0 ? '為什麼拿掉' : '什麼情況會重來', rows: [], turn: ['下一面', '上一面'] } }
      const k = neighbors(n.id), to = (x: ArchNode, w: string): CardLink => ({ label: `${w}${/^[A-Z]/.test(name(x)) ? ' ' : ''}${name(x)}`, hash: `#architecture/${x.id}` }), l = text[i]!
      return { title: name(n), state: `第 ${legOf(n.id) + 1} 站，${LEGS[legOf(n.id)]!.label}${name(n) === n.title ? '' : `（${n.title}）`}`, ...(l[at] ?? l[0]!), rows: [], turn: ['下一面', '上一面'], links: [...k.up.map((x) => to(x, '來自')), ...k.down.map((x) => to(x, '送往'))] }
    },
  })
}
