// 倉庫問題樹（#repos，4.8.0）的純邏輯：把 GitHub 清單＋分類樹（feed repo-tree）＋使用者覆寫合成一棵樹、排序、熱度、關聯、觀察、版面。
// 元件只負責畫（RepoTreePage.tsx）。契約見 docs/github-repo-tree.md。
import type { RepoItem } from './repoApi'

export type DepType = 'data' | 'deploy' | 'api' | 'db' | 'history'
export interface TreeDomain { id: string; name: string; problem: string; color: string; old?: boolean; subs: Array<{ id: string; name: string }> }
export interface TreeRepo { name: string; domain: string; sub: string; why: string; unsure?: boolean }
export interface TreeDep { from: string; to: string; type: DepType; label: string; sure: boolean }
export interface TreeFeed { domains: TreeDomain[]; repos: TreeRepo[]; deps: TreeDep[]; autoCommit?: string[] }
export interface TreeOverride { name: string; domain: string; sub: string; confirmed: boolean; updatedAt: string }
/** 4.9.0：伺服器請 AI 判斷的新倉庫；domain／sub 為 null＝放不進既有領域 */
export interface TreeAiPick { name: string; domain: string | null; sub: string | null; why: string; unsure: boolean; model: string; createdAt: string }

export const UNSORTED = '__unsorted'
export const UNSORTED_SUB = '__all'
export const WEEKS = 12
export const DEP_TYPE_LABEL: Record<DepType, string> = { data: '資料流', deploy: '部署', api: 'API', db: '共用資料庫', history: '舊歷史' }

export interface VRepo {
  repo: RepoItem
  domain: string
  sub: string
  why: string
  unsure: boolean
  /** 使用者按過 ✓ 或換過分類 */
  confirmed: boolean
  /** 分類從哪來：使用者歸類／feed（初始分類）／AI 自動判斷／沒有 */
  source: 'override' | 'feed' | 'ai' | 'none'
}
export interface VSub { id: string; name: string; repos: VRepo[] }
export interface VDomain { id: string; name: string; problem: string; color: string; old: boolean; synthetic: boolean; subs: VSub[] }
export interface TreeView { domains: VDomain[]; byName: Map<string, VRepo>; deps: TreeDep[]; auto: Set<string> }

const pushedMs = (r: RepoItem) => (r.pushedAt ? Date.parse(r.pushedAt) : -Infinity)
/** 最近推送在前；同時間依名稱，結果穩定 */
export const byRecent = (a: VRepo, b: VRepo) => pushedMs(b.repo) - pushedMs(a.repo) || a.repo.name.localeCompare(b.repo.name)

function hasSub(domains: TreeDomain[], d: string, s: string): boolean {
  return domains.some((x) => x.id === d && x.subs.some((y) => y.id === s))
}

/**
 * 合成：覆寫（領域／子問題還存在才算）＞ feed 的分類 ＞ AI 自動分類 ＞「待分類」（AI 放不進的帶著 AI 的說明留在這裡）。
 * fork 與「封存又沒分類」的不顯示；feed 列了但 GitHub 已經沒有的倉庫略過；空的子問題與領域不顯示。
 */
export function buildTree(repos: readonly RepoItem[], feed: TreeFeed | null, overrides: readonly TreeOverride[], ai: readonly TreeAiPick[] = []): TreeView {
  const domains = feed?.domains ?? []
  const feedBy = new Map((feed?.repos ?? []).map((r) => [r.name, r]))
  const ovBy = new Map(overrides.map((o) => [o.name, o]))
  const aiBy = new Map(ai.map((a) => [a.name, a]))
  const byName = new Map<string, VRepo>()
  for (const repo of repos) {
    const ov = ovBy.get(repo.name)
    const fr = feedBy.get(repo.name)
    const ap = aiBy.get(repo.name)
    let v: VRepo | null = null
    if (ov && hasSub(domains, ov.domain, ov.sub)) {
      v = { repo, domain: ov.domain, sub: ov.sub, why: fr?.why ?? ap?.why ?? '', unsure: false, confirmed: ov.confirmed, source: 'override' }
    } else if (fr && hasSub(domains, fr.domain, fr.sub)) {
      v = { repo, domain: fr.domain, sub: fr.sub, why: fr.why, unsure: !!fr.unsure, confirmed: false, source: 'feed' }
    } else if (ap && ap.domain && ap.sub && hasSub(domains, ap.domain, ap.sub)) {
      v = { repo, domain: ap.domain, sub: ap.sub, why: ap.why, unsure: ap.unsure, confirmed: false, source: 'ai' }
    } else if (!repo.fork && !repo.archived) {
      v = { repo, domain: UNSORTED, sub: UNSORTED_SUB, why: ap?.why ?? '', unsure: false, confirmed: false, source: ap ? 'ai' : 'none' }
    }
    if (v) byName.set(repo.name, v)
  }
  const out: VDomain[] = []
  for (const d of domains) {
    const subs = d.subs
      .map((s) => ({ id: s.id, name: s.name, repos: [...byName.values()].filter((v) => v.domain === d.id && v.sub === s.id).sort(byRecent) }))
      .filter((s) => s.repos.length > 0)
    if (subs.length) out.push({ id: d.id, name: d.name, problem: d.problem, color: d.color, old: !!d.old, synthetic: false, subs })
  }
  const loose = [...byName.values()].filter((v) => v.domain === UNSORTED).sort(byRecent)
  if (loose.length) {
    out.push({ id: UNSORTED, name: '待分類', problem: feed ? '新倉庫：AI 放不進既有領域、或還沒輪到 AI 判斷' : '分類樹還沒推送', color: '#7a898f', old: false, synthetic: true, subs: [{ id: UNSORTED_SUB, name: `${loose.length} 個倉庫`, repos: loose }] })
  }
  // 早期練習一類的 old 領域永遠排最後
  out.sort((a, b) => Number(a.old) - Number(b.old))
  const deps = (feed?.deps ?? []).filter((e) => e.from !== e.to && byName.has(e.from) && byName.has(e.to))
  return { domains: out, byName, deps, auto: new Set(feed?.autoCommit ?? []) }
}

/** 12 週總 commit 數 */
export const totalOf = (w: readonly number[] | undefined): number => (w ?? []).reduce((a, b) => a + b, 0)
/** 熱度分數：越近的週權重越高（每往前一週 ×0.85），排序用 */
export function heatOf(w: readonly number[] | undefined): number {
  const arr = w ?? []
  return arr.reduce((s, c, i) => s + c * Math.pow(0.85, arr.length - 1 - i), 0)
}

export type ListMode = 'recent' | 'heat'
/** 平面清單：不含 old 領域。熱度排序時自動提交（autoCommit）的排最後，熱度相同再看最近推送。 */
export function listRepos(view: TreeView, mode: ListMode, weeks: Record<string, number[]> | null): VRepo[] {
  const oldIds = new Set(view.domains.filter((d) => d.old).map((d) => d.id))
  const items = [...view.byName.values()].filter((v) => !oldIds.has(v.domain))
  if (mode === 'recent' || !weeks) return items.sort(byRecent)
  return items.sort((a, b) =>
    Number(view.auto.has(a.repo.name)) - Number(view.auto.has(b.repo.name)) ||
    heatOf(weeks[b.repo.name]) - heatOf(weeks[a.repo.name]) || byRecent(a, b))
}
export function oldRepos(view: TreeView): VRepo[] {
  return view.domains.filter((d) => d.old).flatMap((d) => d.subs.flatMap((s) => s.repos))
}

export interface Relation { dep: TreeDep; other: string; dir: 'out' | 'in' }
/** out＝這個倉庫供給對方；in＝對方供給這個倉庫 */
export function relationsOf(name: string, deps: readonly TreeDep[]): Relation[] {
  const r: Relation[] = []
  for (const dep of deps) {
    if (dep.from === name) r.push({ dep, other: dep.to, dir: 'out' })
    else if (dep.to === name) r.push({ dep, other: dep.from, dir: 'in' })
  }
  return r
}

export interface Insight { title: string; text: string }
/** 頂端觀察卡：全部由資料算，沒資料的那張不出。 */
export function insightsOf(view: TreeView, weeks: Record<string, number[]> | null): Insight[] {
  const out: Insight[] = []
  const active = listRepos(view, 'recent', null)
  if (weeks) {
    const hot = active.filter((v) => !view.auto.has(v.repo.name) && totalOf(weeks[v.repo.name]) > 0)
      .sort((a, b) => heatOf(weeks[b.repo.name]) - heatOf(weeks[a.repo.name])).slice(0, 3)
    if (hot.length) {
      const autoNote = view.auto.size ? `；${[...view.auto].join('、')} 是自動提交不算` : ''
      out.push({ title: '最近最熱', text: `${hot.map((v) => `${v.repo.name}（${totalOf(weeks[v.repo.name])}）`).join('、')}。近 12 週 commit 數${autoNote}。` })
    }
  }
  const first = view.domains.find((d) => !d.synthetic && !d.old)
  if (first) {
    const n = first.subs.reduce((a, s) => a + s.repos.length, 0)
    const sum = weeks ? first.subs.flatMap((s) => s.repos).reduce((a, v) => a + totalOf(weeks[v.repo.name]), 0) : null
    out.push({ title: `${first.name}：${n} 個倉庫`, text: `佔活躍倉庫 ${active.length} 個中的 ${n} 個${sum !== null ? `，近 12 週共 ${sum} 次 commit` : ''}。` })
  }
  const deg = new Map<string, number>()
  for (const d of view.deps) { deg.set(d.from, (deg.get(d.from) ?? 0) + 1); deg.set(d.to, (deg.get(d.to) ?? 0) + 1) }
  const hub = [...deg.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]
  if (hub && hub[1] >= 3) {
    const others = relationsOf(hub[0], view.deps).map((r) => r.other)
    out.push({ title: `樞紐：${hub[0]}`, text: `跟 ${hub[1]} 個倉庫有關聯（${others.slice(0, 5).join('、')}${others.length > 5 ? '…' : ''}），它出問題影響最大。` })
  }
  const old = oldRepos(view).length
  const cold = weeks ? active.filter((v) => totalOf(weeks[v.repo.name]) === 0).length : 0
  const unsorted = view.byName.size ? [...view.byName.values()].filter((v) => v.domain === UNSORTED).length : 0
  const parts = [
    weeks && cold ? `活躍區有 ${cold} 個近 12 週沒動` : '',
    old ? `${old} 個早期練習收在最下面` : '',
    unsorted ? `${unsorted} 個新倉庫待分類` : '',
  ].filter(Boolean)
  if (parts.length) out.push({ title: '可以整理的', text: parts.join('；') + '。' })
  return out
}

// ── 樹的版面（寬螢幕；窄螢幕改分組清單）──
export const LAYOUT = { rootW: 150, domX: 178, domW: 230, subX: 432, subW: 200, repoX: 664, repoW: 470, row: 66, mini: 36, gap: 22, width: 1150 }
export interface LaidRepo { name: string; y: number; h: number; mini: boolean }
export interface LaidSub { domain: string; id: string; name: string; y: number; collapsed: boolean; repos: LaidRepo[] }
export interface LaidDomain { id: string; y: number; subs: LaidSub[] }
export interface Layout { height: number; rootY: number; domains: LaidDomain[] }

/** y 都是中心點；old 領域收起時只佔一列 */
export function layoutTree(view: TreeView, showOld: boolean): Layout {
  const L = LAYOUT
  let y = 0
  const domains: LaidDomain[] = []
  for (const d of view.domains) {
    const subs: LaidSub[] = []
    for (const s of d.subs) {
      if (d.old && !showOld) { subs.push({ domain: d.id, id: s.id, name: s.name, y: y + 30, collapsed: true, repos: [] }); y += 60; continue }
      const repos: LaidRepo[] = []
      for (const v of s.repos) {
        const h = d.old ? L.mini : L.row
        repos.push({ name: v.repo.name, y: y + h / 2, h: h - 8, mini: d.old })
        y += h
      }
      subs.push({ domain: d.id, id: s.id, name: s.name, y: (repos[0]!.y + repos[repos.length - 1]!.y) / 2, collapsed: false, repos })
      y += 8
    }
    domains.push({ id: d.id, y: (subs[0]!.y + subs[subs.length - 1]!.y) / 2, subs })
    y += L.gap
  }
  const rootY = domains.length ? (domains[0]!.y + domains[domains.length - 1]!.y) / 2 : 0
  return { height: Math.max(y, 80), rootY, domains }
}

/** 換分類的選單：真正的領域（不含待分類），舊領域放最後 */
export function moveTargets(feed: TreeFeed | null): Array<{ domain: string; domainName: string; sub: string; subName: string }> {
  if (!feed) return []
  return [...feed.domains].sort((a, b) => Number(!!a.old) - Number(!!b.old))
    .flatMap((d) => d.subs.map((s) => ({ domain: d.id, domainName: d.name, sub: s.id, subName: s.name })))
}
