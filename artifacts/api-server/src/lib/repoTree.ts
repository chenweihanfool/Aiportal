// 倉庫問題樹（#repos，4.8.0）的純邏輯：使用者覆寫分類的驗證、近 12 週 commit 數（熱度）的抓取與解析。
// 契約見 docs/github-repo-tree.md。倉庫名稱屬個資，所有端點都要解鎖。
import type { RepoInfo } from "./githubRepos";

export const REPO_NAME = /^[A-Za-z0-9._-]{1,100}$/;
const TREE_ID = /^[a-z0-9-]{1,24}$/;
export const ACTIVITY_WEEKS = 12;

export interface OverrideInput { domain: string; sub: string; confirmed: boolean }
export interface TreeShape { domains: Array<{ id: string; subs: Array<{ id: string }> }> }

/** PUT /api/github/repo-tree/overrides/:name 的本文；回傳字串＝錯誤訊息（400）。tree 為 null（還沒 seed）時只「待分類」可用。 */
export function parseOverride(name: unknown, body: unknown, tree: TreeShape | null): OverrideInput | string {
  if (typeof name !== "string" || !REPO_NAME.test(name)) return "倉庫名稱不合法";
  if (!body || typeof body !== "object" || Array.isArray(body)) return "本文要是物件";
  const b = body as Record<string, unknown>;
  const { domain, sub, confirmed } = b;
  if (typeof domain !== "string" || !TREE_ID.test(domain)) return "domain 不合法";
  if (typeof sub !== "string" || !TREE_ID.test(sub)) return "sub 不合法";
  if (confirmed !== undefined && typeof confirmed !== "boolean") return "confirmed 要是布林值";
  if (!tree) return "還沒有分類樹（feed repo-tree 尚未推送）";
  const d = tree.domains.find((x) => x.id === domain);
  if (!d) return `沒有這個領域：${domain}`;
  if (!d.subs.some((s) => s.id === sub)) return `領域 ${domain} 沒有這個子問題：${sub}`;
  return { domain, sub, confirmed: confirmed ?? true };
}

/** GitHub stats/participation 的回應 → 最後 12 週（舊→新）；格式不符回 null。 */
export function parseParticipation(body: unknown): number[] | null {
  if (!body || typeof body !== "object") return null;
  const all = (body as Record<string, unknown>)["all"];
  if (!Array.isArray(all) || all.length < ACTIVITY_WEEKS) return null;
  const tail = all.slice(-ACTIVITY_WEEKS);
  if (!tail.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0)) return null;
  return tail as number[];
}

/** 只查 84 天內有推送、沒封存的倉庫；其他一定是 0，不浪費 API 次數。 */
export function needsActivity(r: Pick<RepoInfo, "archived" | "pushedAt">, nowMs: number): boolean {
  if (r.archived || !r.pushedAt) return false;
  const t = Date.parse(r.pushedAt);
  return Number.isFinite(t) && nowMs - t <= ACTIVITY_WEEKS * 7 * 86_400_000;
}

export type ActivityResult =
  | { status: "ok"; weeks: Record<string, number[]>; pending: string[]; fetchedAt: string }
  | { status: "unavailable"; message: string; weeks: Record<string, number[]>; pending: string[]; fetchedAt: string };

/**
 * 逐一呼叫 GET /repos/{owner}/{repo}/stats/participation（同時最多 4 個）。
 * 202＝GitHub 還在算，列進 pending（下次快取更新再抓）；全部都 401/403/404＝token 權限不夠，回 unavailable。
 */
export async function fetchActivity(
  repos: ReadonlyArray<Pick<RepoInfo, "name" | "fullName" | "archived" | "pushedAt">>,
  opts: { token?: string; nowMs: number },
  fetchImpl: typeof fetch = fetch,
): Promise<ActivityResult> {
  const fetchedAt = new Date(opts.nowMs).toISOString();
  const weeks: Record<string, number[]> = {};
  const pending: string[] = [];
  const zeros = () => Array.from({ length: ACTIVITY_WEEKS }, () => 0);
  const targets = repos.filter((r) => needsActivity(r, opts.nowMs));
  for (const r of repos) if (!targets.includes(r)) weeks[r.name] = zeros();
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "aiportal-repo-index",
  };
  const token = opts.token?.trim();
  if (token) headers["Authorization"] = `Bearer ${token}`;
  let denied = 0;
  let queue = 0;
  const worker = async () => {
    while (queue < targets.length) {
      const r = targets[queue++]!;
      try {
        const res = await fetchImpl(`https://api.github.com/repos/${r.fullName.split("/").map(encodeURIComponent).join("/")}/stats/participation`, {
          headers, signal: AbortSignal.timeout(10_000),
        });
        if (res.status === 202) { pending.push(r.name); continue }
        if (res.status === 401 || res.status === 403 || res.status === 404) { denied++; continue }
        if (!res.ok) { pending.push(r.name); continue }
        const parsed = parseParticipation(await res.json());
        if (parsed) weeks[r.name] = parsed;
        else pending.push(r.name);
      } catch {
        pending.push(r.name);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, targets.length) }, worker));
  pending.sort();
  if (targets.length > 0 && denied === targets.length) {
    return { status: "unavailable", message: "GitHub token 沒有讀取 commit 統計的權限（fine-grained token 要加 Contents: Read-only）", weeks, pending, fetchedAt };
  }
  return { status: "ok", weeks, pending, fetchedAt };
}
