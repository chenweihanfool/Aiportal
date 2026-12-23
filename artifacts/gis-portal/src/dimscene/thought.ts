// 思想脈絡：想法從六個方向開過來，每個方向一艘船；落地的比例越高就越靠近岸邊。換個看法：思考的習慣是踏腳石、做出來給誰用是島、想傳遞的話是瓶中信。
import { AUDIENCES, AUDIENCE_LABEL, effortFinding, OUTCOME_LABEL, repoFindings, type ClaimVerdict, type ThoughtIdea, type ThoughtPayload } from '../thoughtModel'
import { ideaHash } from '../ideaMap'
import { bottleSpot } from './bottles'
import { cut, dayIx, isoAt, md, room, sayMd, seaX, type Story, type Thing } from './types'

const MAX = 24
const EMPTY = '還沒有整理出思想脈絡。'

function fromStory(today: string, p: ThoughtPayload): Story {
  const fleet = p.sources.map((s) => ({ s, stat: p.byOrigin.find((o) => o.k === s.k), ideas: p.ideas.filter((x) => x.o === s.k).map((x) => ({ ...x, ix: dayIx(x.born, today) })).sort((a, b) => b.ix - a.ix) })).filter((f) => f.ideas.length > 0 && f.s.k !== '?').slice(0, 8)
  const things: Thing[] = fleet.map((f) => ({ id: f.s.k, name: cut(f.s.name, 10), shape: 'boat', cells: f.ideas.slice(0, MAX).map((x) => ({ icon: null, text: cut(x.t, 14), foot: `${md(isoAt(x.ix, today))} ${OUTCOME_LABEL[x.b]}`, strong: x.b !== 'drop' })) }))
  const seen = (i: number, day: number) => fleet[i]!.ideas.slice(0, MAX).filter((x) => x.ix <= day)
  /** 有結果的裡面，落地幾成；太少就不算 */
  const rate = (i: number, day: number): number | null => { const l = fleet[i]!.ideas.filter((x) => x.ix <= day), land = l.filter((x) => x.b === 'land').length, end = land + l.filter((x) => x.b === 'drop').length; return end < 2 ? null : land / end }
  const pct = (r: number) => `${Math.round(r * 100)}%`
  return room({
    things, wide: '看整片海', unit: '個想法', count: (day) => p.ideas.filter((x) => dayIx(x.born, today) <= day).length, rough: () => 0.3,
    put: (i, c) => {
      const l = seen(i, c.day), r = rate(i, c.day)
      if (l.length === 0) return null
      const D = r === null ? 20 : 6.5 + 15 * (1 - r), a = fleet.length < 2 ? 0 : (i / (fleet.length - 1)) * 2 - 1
      return { x: seaX(a * (c.narrow ? 0.85 : 1), D, c.narrow), y: 0.98, z: 3 - D, s: 0.55 + 0.3 * Math.sqrt(fleet[i]!.ideas.length / Math.max(...fleet.map((f) => f.ideas.length))), lit: 0.45 + 0.6 * 0.5 ** ((c.day - l[0]!.ix) / 20), fog: r === null ? 0.4 : 0, first: Math.min(MAX, fleet[i]!.ideas.length) - l.length, n: l.length, sub: r === null ? '還看不出來' : `落地 ${pct(r)}`, top: 0.95, zoom: 4.8 }
    },
    say: (c) => {
      const l = fleet.map((f, i) => ({ f, r: rate(i, c.day), n: f.ideas.filter((x) => x.ix <= c.day).length })), r = l.filter((x): x is typeof x & { r: number } => x.r !== null).sort((a, b) => b.r - a.r), big = [...l].sort((a, b) => b.n - a.n)[0]
      if (!r[0]) return { h: '還看不出哪一種想法會落地', p: '' }
      return { h: `從「${cut(r[0].f.s.name, 9)}」來的最常靠岸`, p: `有結果的裡面落地 ${pct(r[0].r)}${r.length > 1 ? `；最少的是「${cut(r[r.length - 1]!.f.s.name, 9)}」，${pct(r[r.length - 1]!.r)}` : ''}。${big ? `想法最多來自「${cut(big.f.s.name, 9)}」。` : ''}` }
    },
    card: (i, at, day) => {
      const f = fleet[i]!, l = seen(i, day), x: (ThoughtIdea & { ix: number }) | undefined = l[at], r = rate(i, day)
      return { title: f.s.name, state: `${f.s.d ? `${f.s.d.replace(/。$/, '')}。` : ''}${r === null ? '' : `有結果的裡面落地 ${pct(r)}。`}`, ...(x ? { now: x.t, nowSub: `${sayMd(isoAt(x.ix, today))}冒出來，${OUTCOME_LABEL[x.b]}${x.e ? `，要花的力氣 ${x.e} / 5` : ''}`, ...(x.w ? { say: x.w } : {}), ...(/^IDEA-\d{4,}$/.test(x.id) ? { link: { label: '看這盞天燈', hash: ideaHash(x.id) } } : {}) } : {}), rows: l.map((q) => ({ text: cut(q.t, 24), foot: OUTCOME_LABEL[q.b], ix: q.ix, dim: q.b === 'drop' })) }
    },
    note: (day) => { const l = p.ideas.filter((x) => dayIx(x.born, today) === day); return l[0] ? `冒出來：${cut(l[0].t, 22)}${l.length > 1 ? `，還有 ${l.length - 1} 個` : ''}` : '' },
    hint: '點一艘船，看帆上載的想法', turnHint: '左右拖動，換下一個想法', empty: EMPTY,
  })
}

function habitStory(today: string, p: ThoughtPayload): Story {
  const own = p.moves.slice(0, 12)
  const things: Thing[] = own.map((m) => ({ id: m.k, name: cut(m.k, 12), shape: 'stone', cells: [{ icon: null, text: cut(m.k, 10), strong: true }, ...m.q.map((q) => ({ icon: null, text: cut(q.text, 16), foot: q.date ? md(q.date) : '', strong: true }))] }))
  return room({
    things, wide: '看整片海', unit: '個思考習慣', count: () => own.length,
    // 一塊接一塊，從腳邊踏到海裡
    put: (i, c) => { const D = 4.6 + i * (c.narrow ? 2.6 : 2.2), top = 1.3 + (i % 2) * 0.12; return { x: seaX(Math.sin(i * 1.45) * (c.narrow ? 0.8 : 0.72), D, c.narrow), y: top - 3.2, z: 3 - D, s: 0.95, tall: 3.2, lit: 0.85, first: 0, n: things[i]!.cells.length, sub: `${own[i]!.q.length} 句原話`, top: 3.35, zoom: 5.4 } },
    say: () => ({ h: own[0] ? `你常從「${cut(own[0].k, 9)}」開始想` : '', p: effortFinding(p) ?? '' }),
    card: (i, at) => { const m = own[i]!, q = m.q[at - 1]; return { title: m.k, state: m.d, ...(q ? { now: q.text, nowSub: q.date ? `${sayMd(q.date)}說的` : '你說過的話' } : { now: m.q.length > 0 ? '轉過去看你說過的話' : '還沒有收到原話' }), rows: [], turn: ['下一句', '上一句'] } },
    hint: '點一塊踏腳石，聽你自己說過的話', empty: '還看不出思考的習慣。',
  })
}

function leftStory(today: string, p: ThoughtPayload): Story {
  const own = AUDIENCES.map((a) => ({ a, list: p.repos.filter((r) => r.to === a).map((r) => ({ ...r, ix: r.date ? dayIx(r.date, today) : -9999 })).sort((x, y) => y.ix - x.ix).slice(0, MAX) })).filter((x) => x.list.length > 0), most = Math.max(1, ...own.map((x) => x.list.length))
  const things: Thing[] = own.map((x) => ({ id: x.a, name: AUDIENCE_LABEL[x.a], shape: 'isle', land: x.a === '自己' ? 'peaks' : 'harbour', cells: x.list.map(() => ({ icon: null, text: '', strong: true })) }))
  return room({
    things, wide: '看整片海', unit: '件做出來的東西', count: (day) => own.reduce((n, x) => n + x.list.filter((r) => r.ix <= day).length, 0),
    put: (i, c) => { const x = own[i]!, n = x.list.filter((r) => r.ix <= c.day).length; if (n === 0) return null; const D = 9 + (i % 2) * 6; return { x: seaX(own.length < 2 ? 0 : (i / (own.length - 1)) * 2 - 1, D, c.narrow) * (c.narrow ? 0.8 : 0.9), y: 0.9, z: 3 - D, s: 1 + 0.55 * Math.sqrt(x.list.length / most), lit: 0.25 + 0.75 * (n / most), first: x.list.length - n, n, sub: `${n} 件`, top: 2.3, zoom: 7.4 } },
    say: () => { const f = repoFindings(p.repos), big = [...own].sort((a, b) => b.list.length - a.list.length)[0]; return { h: big ? `留最多給${AUDIENCE_LABEL[big.a]}` : '', p: f[0] ?? '' } },
    card: (i, at, day) => { const x = own[i]!, l = x.list.filter((r) => r.ix <= day), r = l[at]; return { title: AUDIENCE_LABEL[x.a], state: `做了 ${l.length} 件給他們用。`, ...(r ? { now: r.name, nowSub: r.date ? sayMd(r.date) : '', say: r.d } : {}), rows: l.map((q) => ({ text: q.name, foot: q.date ? md(q.date) : '', ...(q.ix > -9999 ? { ix: q.ix } : {}) })), turn: ['下一件', '上一件'], link: { label: '在倉庫群島上看', hash: '#repos' } } },
    hint: '點一座島，看留了什麼給他們', turnHint: '左右拖動，換下一件', empty: '還沒有對外留下的東西。',
  })
}

function claimStory(p: ThoughtPayload, votes: ReadonlyMap<string, ClaimVerdict>): Story {
  const own = p.claims.filter((x) => votes.get(x.id) !== 'no').slice(0, 14), yes = (i: number) => votes.get(own[i]!.id) === 'yes'
  const things: Thing[] = own.map((x) => ({ id: x.id, name: cut(x.text, 10), shape: 'bottle', cells: [{ icon: null, text: cut(x.text, 26), strong: true }] }))
  return room({
    things, wide: '看整片海', unit: '句想傳遞的話', count: () => own.length, turn: 'things', rough: () => 0.3,
    put: (i, c) => ({ ...bottleSpot(i, own.length, 5 + (i / Math.max(1, own.length)) * 11, c.narrow), lit: yes(i) ? 1 : 0.55, first: 0, n: 1, sub: yes(i) ? '你說過對' : '從你做的事看出來的' }),
    say: () => ({ h: own[0] ? cut(own[0].text, 28) : '', p: `從你做過的事裡讀出 ${own.length} 句。` }),
    card: (i) => ({ title: '想傳遞的話', state: yes(i) ? '你說過這句是對的。' : '這是從你做過的事裡讀出來的。', now: own[i]!.text, ...(own[i]!.ev ? { say: own[i]!.ev } : {}), rows: [], turn: ['下一瓶', '上一瓶'], links: [{ label: '跟 HERMES 說對不對', ask: `你從我做的事裡讀出這句：「${own[i]!.text}」。我覺得：` }] }),
    hint: '點一個瓶子，讀裡面的話', turnHint: '左右拖動，換下一瓶', empty: '還沒有讀出想傳遞的話。',
  })
}

export function thoughtStory(today: string, p: ThoughtPayload | null, votes: ReadonlyMap<string, ClaimVerdict>): Story {
  if (!p) return room({ things: [], put: () => null, say: () => ({ h: '', p: '' }), card: () => ({ title: '', state: '', rows: [] }), hint: '', empty: EMPTY })
  const main = fromStory(today, p)
  return { ...main, views: [{ key: 'from', label: '從哪裡來', story: main }, { key: 'habit', label: '怎麼想', story: habitStory(today, p) }, { key: 'left', label: '留給誰', story: leftStory(today, p) }, { key: 'claim', label: '想傳遞的', story: claimStory(p, votes) }].filter((v) => v.key === 'from' || v.story.things.length > 0) }
}
