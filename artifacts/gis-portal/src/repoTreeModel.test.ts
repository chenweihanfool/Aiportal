import { describe, expect, it } from 'vitest'
import type { RepoItem } from './repoApi'
import { UNSORTED, buildTree, heatOf, insightsOf, layoutTree, listRepos, moveTargets, oldRepos, relationsOf, totalOf, type TreeFeed } from './repoTreeModel'

// fixture 全部是編的名字（公開 repo，不放真實倉庫名）
const repo = (name: string, pushedAt: string | null, extra: Partial<RepoItem> = {}): RepoItem => ({
  name, fullName: `someone/${name}`, description: null, url: `https://example.test/${name}`, homepage: null, private: false, fork: false,
  archived: false, language: null, topics: [], pushedAt, stars: 0, openIssues: 0, defaultBranch: 'main', ...extra,
})

const FEED: TreeFeed = {
  domains: [
    { id: 'work', name: '工作', problem: '把工作做快', color: '#112233', subs: [{ id: 'maps', name: '圖' }, { id: 'qc', name: '品管' }, { id: 'empty', name: '空的' }] },
    { id: 'old', name: '早期', problem: '練習', color: '#445566', old: true, subs: [{ id: 'all', name: '全部' }] },
    { id: 'life', name: '生活', problem: '看得見', color: '#778899', subs: [{ id: 'money', name: '錢' }] },
  ],
  repos: [
    { name: 'map-a', domain: 'work', sub: 'maps', why: '畫圖' },
    { name: 'map-b', domain: 'work', sub: 'maps', why: '修圖', unsure: true },
    { name: 'qc-c', domain: 'work', sub: 'qc', why: '品管' },
    { name: 'cash-d', domain: 'life', sub: 'money', why: '理財' },
    { name: 'relic-e', domain: 'old', sub: 'all', why: '' },
    { name: 'ghost-f', domain: 'work', sub: 'maps', why: 'GitHub 上已經沒有' },
    { name: 'bad-g', domain: 'nope', sub: 'x', why: '領域不存在' },
    { name: 'backup-h', domain: 'life', sub: 'money', why: '自動備份' },
  ],
  deps: [
    { from: 'map-a', to: 'map-b', type: 'data', label: 'a 給 b', sure: true },
    { from: 'hub-x', to: 'map-a', type: 'deploy', label: '不存在的倉庫', sure: true },
    { from: 'qc-c', to: 'map-a', type: 'api', label: 'c 呼叫 a', sure: false },
    { from: 'cash-d', to: 'map-a', type: 'db', label: '共用', sure: true },
    { from: 'map-a', to: 'map-a', type: 'data', label: '自己', sure: true },
  ],
  autoCommit: ['backup-h'],
}

const REPOS = [
  repo('map-a', '2026-06-10T00:00:00Z'),
  repo('map-b', '2026-06-12T00:00:00Z'),
  repo('qc-c', '2026-05-01T00:00:00Z'),
  repo('cash-d', '2026-06-14T00:00:00Z'),
  repo('relic-e', '2021-01-01T00:00:00Z'),
  repo('bad-g', '2026-06-01T00:00:00Z'),
  repo('new-i', '2026-06-13T00:00:00Z'),
  repo('fork-j', '2026-06-13T00:00:00Z', { fork: true }),
  repo('dusty-k', '2024-01-01T00:00:00Z', { archived: true }),
  repo('backup-h', '2026-06-15T00:00:00Z'),
]

describe('buildTree', () => {
  const v = buildTree(REPOS, FEED, [])
  it('依 feed 分類，子問題內最近推送在上，空子問題不顯示', () => {
    const work = v.domains.find((d) => d.id === 'work')!
    expect(work.subs.map((s) => s.id)).toEqual(['maps', 'qc'])
    expect(work.subs[0]!.repos.map((r) => r.repo.name)).toEqual(['map-b', 'map-a'])
    expect(v.byName.get('map-b')!.unsure).toBe(true)
  })
  it('沒分類（含領域不存在）進待分類；fork 與封存未分類不顯示；GitHub 沒有的略過', () => {
    expect(v.byName.get('new-i')!.domain).toBe(UNSORTED)
    expect(v.byName.get('bad-g')!.domain).toBe(UNSORTED)
    expect(v.byName.has('fork-j')).toBe(false)
    expect(v.byName.has('dusty-k')).toBe(false)
    expect(v.byName.has('ghost-f')).toBe(false)
  })
  it('old 領域排最後、待分類在 old 前面', () => {
    expect(v.domains.map((d) => d.id)).toEqual(['work', 'life', UNSORTED, 'old'])
    expect(v.domains.find((d) => d.id === UNSORTED)!.subs[0]!.repos.map((r) => r.repo.name)).toEqual(['new-i', 'bad-g'])
  })
  it('依賴只留兩端都在、而且不是自己指自己的', () => {
    expect(v.deps.map((d) => d.label)).toEqual(['a 給 b', 'c 呼叫 a', '共用'])
  })
  it('覆寫優先；覆寫指到已不存在的子問題就退回 feed', () => {
    const t = buildTree(REPOS, FEED, [
      { name: 'new-i', domain: 'life', sub: 'money', confirmed: true, updatedAt: '2026-06-15T00:00:00Z' },
      { name: 'map-b', domain: 'work', sub: 'maps', confirmed: true, updatedAt: '2026-06-15T00:00:00Z' },
      { name: 'qc-c', domain: 'work', sub: 'gone', confirmed: true, updatedAt: '2026-06-15T00:00:00Z' },
    ])
    expect(t.byName.get('new-i')!.domain).toBe('life')
    expect(t.byName.get('map-b')).toMatchObject({ confirmed: true, unsure: false, why: '修圖' })
    expect(t.byName.get('qc-c')).toMatchObject({ domain: 'work', sub: 'qc', confirmed: false })
    expect(t.domains.some((d) => d.id === UNSORTED && d.subs[0]!.repos.some((r) => r.repo.name === 'new-i'))).toBe(false)
  })
  it('還沒有 feed：全部進待分類', () => {
    const t = buildTree(REPOS, null, [])
    expect(t.domains.map((d) => d.id)).toEqual([UNSORTED])
    expect(t.domains[0]!.problem).toMatch(/還沒推送/)
  })
})

describe('熱度與排序', () => {
  const v = buildTree(REPOS, FEED, [])
  const weeks: Record<string, number[]> = {
    'map-a': [3, 3, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    'map-b': [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5],
    'cash-d': [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 3],
    'backup-h': Array(12).fill(50),
  }
  it('totalOf 與 heatOf：近的週權重高', () => {
    expect(totalOf(weeks['map-a'])).toBe(9)
    expect(totalOf(undefined)).toBe(0)
    expect(heatOf(weeks['map-b'])).toBeGreaterThan(heatOf(weeks['map-a']))
    expect(heatOf([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1])).toBe(1)
  })
  it('最近更新：不含 old 領域', () => {
    expect(listRepos(v, 'recent', null).map((r) => r.repo.name)).toEqual(['backup-h', 'cash-d', 'new-i', 'map-b', 'map-a', 'bad-g', 'qc-c'])
  })
  it('熱度：自動提交排最後', () => {
    const names = listRepos(v, 'heat', weeks).map((r) => r.repo.name)
    expect(names.slice(0, 3)).toEqual(['cash-d', 'map-b', 'map-a'])
    expect(names[names.length - 1]).toBe('backup-h')
  })
  it('沒有熱度資料時退回最近更新', () => {
    expect(listRepos(v, 'heat', null).map((r) => r.repo.name)).toEqual(listRepos(v, 'recent', null).map((r) => r.repo.name))
  })
  it('oldRepos 只回 old 領域', () => {
    expect(oldRepos(v).map((r) => r.repo.name)).toEqual(['relic-e'])
  })
})

describe('relationsOf', () => {
  it('分出供給（out）與接收（in）', () => {
    const v = buildTree(REPOS, FEED, [])
    const r = relationsOf('map-a', v.deps)
    expect(r.map((x) => `${x.dir}:${x.other}`)).toEqual(['out:map-b', 'in:qc-c', 'in:cash-d'])
    expect(relationsOf('relic-e', v.deps)).toEqual([])
  })
})

describe('insightsOf', () => {
  const v = buildTree(REPOS, FEED, [])
  it('有熱度：最熱（排除自動提交）、第一個領域、樞紐、可以整理的', () => {
    const weeks = { 'map-a': Array(12).fill(1), 'cash-d': Array(12).fill(2) }
    const ins = insightsOf(v, weeks)
    expect(ins.map((i) => i.title)).toEqual(['最近最熱', '工作：3 個倉庫', '樞紐：map-a', '可以整理的'])
    expect(ins[0]!.text).toContain('cash-d（24）、map-a（12）')
    expect(ins[0]!.text).not.toContain('backup-h（')
    expect(ins[3]!.text).toMatch(/1 個早期練習.*2 個新倉庫待分類/)
  })
  it('沒熱度：不出最熱，也不算沒動的', () => {
    const ins = insightsOf(v, null)
    expect(ins.map((i) => i.title)).not.toContain('最近最熱')
    expect(ins.find((i) => i.title === '可以整理的')!.text).not.toContain('沒動')
  })
})

describe('layoutTree', () => {
  const v = buildTree(REPOS, FEED, [])
  it('old 收起只佔一列、展開後每個倉庫一列', () => {
    const closed = layoutTree(v, false)
    const open = layoutTree(v, true)
    const oldClosed = closed.domains.find((d) => d.id === 'old')!.subs[0]!
    expect(oldClosed.collapsed).toBe(true)
    expect(oldClosed.repos).toEqual([])
    expect(open.domains.find((d) => d.id === 'old')!.subs[0]!.repos.map((r) => r.name)).toEqual(['relic-e'])
    expect(open.height).toBeGreaterThan(closed.height - 60)
  })
  it('子問題在自己倉庫的中間、倉庫不重疊', () => {
    const lay = layoutTree(v, false)
    const maps = lay.domains[0]!.subs[0]!
    expect(maps.y).toBe((maps.repos[0]!.y + maps.repos[1]!.y) / 2)
    const all = lay.domains.flatMap((d) => d.subs.flatMap((s) => s.repos))
    for (let i = 1; i < all.length; i++) expect(all[i]!.y - all[i]!.h / 2).toBeGreaterThanOrEqual(all[i - 1]!.y + all[i - 1]!.h / 2)
  })
})

describe('moveTargets', () => {
  it('列出所有領域›子問題，old 放最後', () => {
    const t = moveTargets(FEED)
    expect(t.map((x) => `${x.domain}/${x.sub}`)).toEqual(['work/maps', 'work/qc', 'work/empty', 'life/money', 'old/all'])
    expect(moveTargets(null)).toEqual([])
  })
})

describe('buildTree：AI 自動分類（4.9.0）', () => {
  const ai = (name: string, domain: string | null, sub: string | null, why = 'AI 說明', unsure = false) => ({ name, domain, sub, why, unsure, model: 'm', createdAt: '2026-06-15T00:00:00Z' })
  it('feed 沒列的新倉庫用 AI 分類，標 source ai', () => {
    const t = buildTree(REPOS, FEED, [], [ai('new-i', 'work', 'qc', '檢查品質', true)])
    expect(t.byName.get('new-i')).toMatchObject({ domain: 'work', sub: 'qc', why: '檢查品質', unsure: true, source: 'ai', confirmed: false })
  })
  it('AI 放不進（null）或子問題不存在：留在待分類，但帶 AI 說明', () => {
    const t = buildTree(REPOS, FEED, [], [ai('new-i', null, null, '像是個人網站'), ai('bad-g', 'work', 'gone')])
    expect(t.byName.get('new-i')).toMatchObject({ domain: UNSORTED, why: '像是個人網站', source: 'ai' })
    expect(t.byName.get('bad-g')).toMatchObject({ domain: UNSORTED, source: 'ai' })
  })
  it('優先序：覆寫 ＞ feed ＞ AI', () => {
    const t = buildTree(REPOS, FEED, [{ name: 'new-i', domain: 'life', sub: 'money', confirmed: true, updatedAt: '2026-06-15T00:00:00Z' }],
      [ai('new-i', 'work', 'qc', 'AI 的說明'), ai('map-a', 'life', 'money')])
    expect(t.byName.get('new-i')).toMatchObject({ domain: 'life', source: 'override', why: 'AI 的說明' })
    expect(t.byName.get('map-a')).toMatchObject({ domain: 'work', source: 'feed' })
  })
  it('沒有 AI 資料時來源是 feed／none', () => {
    const t = buildTree(REPOS, FEED, [])
    expect(t.byName.get('map-a')!.source).toBe('feed')
    expect(t.byName.get('new-i')!.source).toBe('none')
  })
})
