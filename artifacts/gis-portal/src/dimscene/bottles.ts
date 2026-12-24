// 報告庫：瓶中信。寫好一份就放一瓶下海，越久以前的漂得越遠；紙上寫著標題，打開就是那份報告。
import { reportFileHref, type ReportCatalog, type ReportCatalogItem } from '../statusAsideModel'
import { ago, cut, dayIx, md, room, sayMd, seaX, spread, type Put, type Story, type Thing } from './types'

const MAX = 18
/** 瓶子漂在離岸 D 的地方：半身在水裡、歪一點 */
export const bottleSpot = (i: number, n: number, D: number, narrow: boolean): Pick<Put, 'x' | 'y' | 'z' | 's' | 'tilt' | 'top' | 'zoom'> => ({ x: seaX(spread(i, n), D, narrow), y: 0.5, z: 3 - D, s: 0.74, tilt: i % 2 ? 0.2 : -0.17, top: 1.32, zoom: 4.4 })

export function reportsStory(today: string, cat: ReportCatalog | null, base: string): Story {
  const list = cat?.available ? cat.latest.map((r) => ({ r, ix: r.date ? dayIx(r.date, today) : -9999 })).sort((a, b) => b.ix - a.ix) : [], own = list.slice(0, MAX), total = cat?.available ? Math.max(cat.count, list.length) : 0
  const things: Thing[] = own.map(({ r }) => ({ id: r.path, name: cut(r.title, 12), shape: 'bottle', cells: [{ icon: null, text: cut(r.title, 24), foot: r.date ? md(r.date) : '', strong: true }] }))
  const count = new Map<string, number>()
  own.forEach(({ r }) => { if (r.project) count.set(r.project, (count.get(r.project) ?? 0) + 1) })
  const chips = [...count].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => ({ key: k, label: cut(k, 8), icon: null }))
  const seen = (day: number) => own.filter((x) => x.ix <= day), days = (ix: number, day: number) => (ix < -900 ? '日期不明' : ago(day - ix)), all = { label: `全部 ${total} 份`, href: reportFileHref(base, 'index.html') }
  const of = (r: ReportCatalogItem) => [r.project, r.date ? sayMd(r.date) : ''].filter(Boolean).join('，')
  return room({
    things, chips: chips.length > 1 ? chips : [], turn: 'things', unit: '份報告', wide: '看整片海', count: (day) => (day >= 89 ? total : seen(day).length), rough: () => 0.32,
    inChip: (i, chip) => (own[i]!.r.project === chip ? 0 : -1),
    put: (i, c) => { const d = c.day - own[i]!.ix; return d < 0 ? null : { ...bottleSpot(i, own.length, 4.6 + 17 * (1 - Math.exp(-d / 45)) + (i % 3) * 0.8, c.narrow), lit: 0.45 + 0.6 * 0.5 ** (d / 25), first: 0, n: 1, sub: days(own[i]!.ix, c.day) } },
    say: (c) => {
      const l = seen(c.day).filter((x) => !c.chip || x.r.project === c.chip), m = l.filter((x) => c.day - x.ix < 30).length
      if (!l[0]) return { h: '海上還沒有瓶子', p: '' }
      return { h: c.chip ? `${cut(c.chip, 10)}有 ${l.length} 份報告` : m > 0 ? `這三十天寫好 ${m} 份報告` : '這三十天沒有新報告', p: `最近一份是「${cut(l[0].r.title, 22)}」，${days(l[0].ix, c.day)}。${!c.chip && total > own.length && c.day >= 89 ? `海上看得到最近 ${own.length} 份。` : ''}` }
    },
    card: (i) => { const { r } = own[i]!; return { title: r.title, state: of(r), ...(r.summary ? { now: r.summary } : {}), rows: [], turn: ['下一瓶', '上一瓶'], link: { label: '打開瓶子讀報告', href: reportFileHref(base, r.path) }, links: [all] } },
    note: (day) => { const l = own.filter((x) => x.ix === day); return l[0] ? `寫好：${cut(l[0].r.title, 24)}${l.length > 1 ? `，還有 ${l.length - 1} 份` : ''}` : '' },
    find: (id) => { const i = own.findIndex((x) => x.r.path === id); return i < 0 ? null : [i, 0] },
    hint: '點一個瓶子，看裡面寫什麼', turnHint: '左右拖動，換下一瓶', empty: cat && !cat.available ? cat.reason : '海上還沒有瓶子：還沒有定稿的報告。',
  })
}
